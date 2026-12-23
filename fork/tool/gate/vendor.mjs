// No upstream name, domain, id, key or artwork survives, except at listed places.
import { globToRegExp } from "../transform/paths.mjs";
import { isBinary, sha256 } from "../transform/tree.mjs";

const SHOWN_LENGTH = 160;

/**
 * `vendor.json`: `rules` are `{ id, pattern, flags? }`; `allow` entries are `{ rule, path, why }`.
 * An entry covering more than one file must also say which text it allows, in `match`, so a whole
 * test or tool folder can never be exempt.
 */
export function compileVendorRules(config) {
  const allow = config.allow.map((entry) => {
    if (!entry.why) throw new Error(`vendor.json: the entry for ${entry.path} gives no reason`);
    if (/[*]|\/$/.test(entry.path) && !entry.match) {
      throw new Error(
        `vendor.json: ${entry.path} covers many files; add the exact text as "match"`,
      );
    }
    const match = entry.match && new RegExp(entry.match, "gu");
    return { ...entry, covers: globToRegExp(entry.path), match, used: false };
  });
  const rules = config.rules.map((rule) => ({
    id: rule.id,
    find: new RegExp(rule.pattern, `g${rule.flags ?? ""}`),
  }));
  return { rules, allow };
}

/** True when the found text itself, not just its line, lies inside an allowed text. */
function isAllowed(allow, rule, file, { line, column, found }) {
  const entry = allow.find((e) => {
    if (e.rule !== rule || !e.covers.test(file)) return false;
    if (!e.match) return true;
    return [...line.matchAll(e.match)].some(
      (m) => m.index <= column && column + found.length <= m.index + m[0].length,
    );
  });
  if (entry) entry.used = true;
  return entry !== undefined;
}

function* occurrences(text, find) {
  for (const match of text.matchAll(find)) {
    const start = text.lastIndexOf("\n", match.index) + 1;
    const end = text.indexOf("\n", match.index);
    const line = text.slice(start, end === -1 ? undefined : end);
    yield { start, line, column: match.index - start, found: match[0] };
  }
}

/** One hit per rule and line, at the first text there that is not allowed. */
function scanText(text, file, compiled, binary) {
  const hits = [];
  for (const rule of compiled.rules) {
    let reported = -1;
    for (const occurrence of occurrences(text, rule.find)) {
      const { start, line, found } = occurrence;
      if (isAllowed(compiled.allow, rule.id, file, occurrence) || start === reported) continue;
      reported = start;
      hits.push({
        rule: rule.id,
        file,
        line: binary ? 0 : text.slice(0, start).split("\n").length,
        text: (binary ? found : line.trim()).slice(0, SHOWN_LENGTH),
      });
    }
  }
  return hits;
}

/** Scans names and contents of every file, binaries included. */
export function checkVendor(files, config, artworkHashes = new Set()) {
  const compiled = compileVendorRules(config);
  const hits = [];
  for (const file of files) {
    hits.push(...scanText(file.path, file.path, compiled, true));
    if (artworkHashes.has(sha256(file.data))) {
      hits.push({ rule: "upstream-artwork", file: file.path, line: 0, text: "same bytes" });
      continue;
    }
    const binary = isBinary(file.data);
    const text = file.data.toString(binary ? "latin1" : "utf8");
    hits.push(...scanText(text, file.path, compiled, binary));
  }
  const unused = compiled.allow.filter((entry) => !entry.used).map((e) => `${e.rule} ${e.path}`);
  return { hits, unused };
}
