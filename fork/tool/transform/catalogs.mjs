// Translation catalogs. Upstream keys each message by a hash of its English source, so changing a
// name in the English text changes the key. Re-key every language, or it falls back to English.
import { createHash } from "node:crypto";
import { replaceLiterals } from "./literals.mjs";

const KEY_LENGTH = 16;
const FORMATS = ["MESSAGE_TREE", "JSX"];
const CONTEXT = /\$?context[=:]\s*\{?\s*(["'`])((?:\\.|(?!\1).)*)\1/g;

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  const entries = Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`);
  return `{${entries.join(",")}}`;
}

// Same result as sanitizeJsxChildren in generaltranslation: the hash ignores tag names and ids.
const withoutTags = (children) =>
  Array.isArray(children) ? children.map(withoutTagsOne) : withoutTagsOne(children);

function withoutTagsOne(child) {
  if (!child || typeof child !== "object") return child;
  if (typeof child.v === "string") return { ...(child.k && { k: child.k }), v: child.v };
  const branches = child.d?.b;
  const transformation = child.d?.t;
  return {
    ...(child.c && { c: withoutTags(child.c) }),
    ...(branches && {
      b: Object.fromEntries(Object.entries(branches).map(([k, v]) => [k, withoutTags(v)])),
    }),
    ...(transformation && { t: transformation }),
  };
}

export function catalogKey(source, context, dataFormat) {
  const message = {
    source: dataFormat === "JSX" ? withoutTags(source) : source,
    ...(context !== undefined && { context }),
    dataFormat,
  };
  return createHash("sha256").update(stable(message), "utf8").digest("hex").slice(0, KEY_LENGTH);
}

/** Every translation context written in the sources, needed to reproduce a key. */
export function collectContexts(tree, files) {
  const contexts = new Set();
  for (const file of files) {
    if (!/\.tsx?$/.test(file)) continue;
    for (const match of (tree.readText(file) ?? "").matchAll(CONTEXT)) contexts.add(match[2]);
  }
  return [...contexts];
}

function identify(key, source, contexts) {
  for (const format of FORMATS) {
    for (const context of [undefined, ...contexts]) {
      if (catalogKey(source, context, format) === key) return { context, format };
    }
  }
  return undefined;
}

/** `["in", " ", {…}]` becomes `["in ", {…}]`. */
function joinText(message) {
  if (!Array.isArray(message)) return message;
  const parts = [];
  for (const part of message) {
    if (typeof part === "string" && typeof parts.at(-1) === "string")
      parts.push(parts.pop() + part);
    else parts.push(part);
  }
  return parts;
}

function renamedKeys(english, { contexts, rename, joins }) {
  const keys = new Map();
  const unmatched = [];
  const joined = new Set();
  const renamedContexts = contexts.filter((context) => rename(context) !== context);
  for (const [key, source] of Object.entries(english)) {
    const before = JSON.stringify(source);
    const after = rename(before);
    if (after === before) {
      // The text stays, but its key changes when the context in the source was renamed.
      const found = renamedContexts.length > 0 && identify(key, source, renamedContexts);
      if (found?.context !== undefined) {
        keys.set(key, catalogKey(source, rename(found.context), found.format));
      }
      continue;
    }
    const found = identify(key, source, contexts);
    if (!found) unmatched.push(key);
    else {
      const context = found.context === undefined ? undefined : rename(found.context);
      const join = joins.some((find) => before.includes(find));
      if (join) joined.add(key);
      const message = join ? joinText(JSON.parse(after)) : JSON.parse(after);
      keys.set(key, catalogKey(message, context, found.format));
    }
  }
  return { keys, unmatched, joined };
}

/** An entry whose key cannot be reproduced is dropped, so that language shows English there. */
function rekey(catalog, { keys, unmatched, joined }) {
  const entries = Object.entries(catalog)
    .filter(([key]) => !unmatched.includes(key))
    .map(([key, message]) => [keys.get(key) ?? key, joined.has(key) ? joinText(message) : message]);
  return Object.fromEntries(entries);
}

/**
 * @param joins English text of messages whose source line the formatter wraps differently once a
 * name in it is shorter or longer, which joins a separate space to the words before it
 */
export function applyCatalogs(tree, report, { directories, literals, contexts, joins = [] }) {
  let joinedMessages = 0;
  for (const directory of directories) {
    const files = tree.list().filter((f) => f.startsWith(`${directory}/`) && f.endsWith(".json"));
    const englishFile = `${directory}/en.json`;
    if (!files.includes(englishFile)) {
      report.fail("catalogs", "no English catalog", englishFile);
      continue;
    }
    const count = (id, hits) => report.hit(id, hits);
    const rename = (text) => replaceLiterals(text, literals);
    const english = JSON.parse(tree.readText(englishFile));
    const plan = renamedKeys(english, { contexts, rename, joins });
    if (plan.unmatched.length > 0) {
      const reason = `${plan.unmatched.length} message(s) fall back to English: key not reproducible`;
      report.notice("catalogs", reason, englishFile);
    }
    for (const file of files) {
      const catalog = rekey(JSON.parse(tree.readText(file)), plan);
      const text = replaceLiterals(JSON.stringify(catalog, null, 2), literals, count);
      tree.write(file, `${text}\n`);
      report.changed.add(file);
    }
    report.hit(`rekeyed ${directory}`, plan.keys.size);
    joinedMessages += plan.joined.size;
  }
  if (joinedMessages !== joins.length) {
    report.fail("joins", `${joinedMessages} messages match ${joins.length} rules`);
  }
}
