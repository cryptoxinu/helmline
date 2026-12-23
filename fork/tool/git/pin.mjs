// `fork/UPSTREAM`: which upstream commit we are built on, and the base made from it.
export const PIN_FILE = "fork/UPSTREAM";
export const BASE_TAG_LENGTH = 16;

const FIELDS = ["tag", "commit", "digest", "base"];
const SHAPES = {
  tag: /^v\d+\.\d+\.\d+$/,
  commit: /^[0-9a-f]{40}$/,
  digest: /^[0-9a-f]{64}$/,
  base: /^[0-9a-f]{40}$/,
};

export function formatPin(pin) {
  const lines = FIELDS.map((field) => `${field}: ${pin[field]}`);
  return `# Written by ./fk sync and ./fk rebase. Do not edit.\n${lines.join("\n")}\n`;
}

export function parsePin(text) {
  const pairs = text
    .split("\n")
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split(": "));
  const pin = Object.fromEntries(pairs);
  for (const field of FIELDS) {
    if (!SHAPES[field].test(pin[field] ?? "")) throw new Error(`${PIN_FILE}: bad "${field}"`);
  }
  return pin;
}

/** The pin of a tree, or undefined before the first base. */
export function readPin(git, entries) {
  const entry = entries.get(PIN_FILE);
  if (entry && entry.mode !== "100644") throw new Error(`${PIN_FILE} must be a plain file`);
  return entry && parsePin(git.blob(entry.id).toString("utf8"));
}

export const isStableTag = (tag) => SHAPES.tag.test(tag);
export const baseRef = (digest) => `refs/tags/base/${digest.slice(0, BASE_TAG_LENGTH)}`;
