// Just enough reading of JavaScript and TypeScript to find imports and words in code. Text in JSX
// may hold a lone quote, so a plain string ends with its line.

const REGEX_BEFORE = /(?:^|[=(,:;!&|?{}[\]+\-*%~^<>]|\breturn|\bcase|\btypeof)\s*$/;
const LOOK_BACK = 20;

function endOfString(source, start) {
  for (let i = start + 1; i < source.length && source[i] !== "\n"; i++) {
    if (source[i] === "\\") i++;
    else if (source[i] === source[start]) return i + 1;
  }
  return start + 1;
}

/** The index of the brace that closes a template's `${`, given the index after it. */
function endOfExpression(source, start) {
  let depth = 1;
  for (let i = start; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}" && --depth === 0) return i;
    else if (source[i] === "`") i = endOfTemplate(source, i) - 1;
    else if (source[i] === '"' || source[i] === "'") i = endOfString(source, i) - 1;
  }
  return source.length;
}

/** A template may hold `${...}` with more templates inside. */
function endOfTemplate(source, start) {
  for (let i = start + 1; i < source.length; i++) {
    if (source[i] === "\\") i++;
    else if (source[i] === "`") return i + 1;
    else if (source.startsWith("${", i)) i = endOfExpression(source, i + 2);
  }
  return start + 1;
}

function endOfRegExp(source, start) {
  let inClass = false;
  for (let i = start + 1; i < source.length && source[i] !== "\n"; i++) {
    if (source[i] === "\\") i++;
    else if (source[i] === "[") inClass = true;
    else if (source[i] === "]") inClass = false;
    else if (source[i] === "/" && !inClass) return i + 1;
  }
  return start + 1;
}

function endOfComment(source, start) {
  const block = source.startsWith("/*", start);
  const end = source.indexOf(block ? "*/" : "\n", start + 2);
  if (end === -1) return source.length;
  return block ? end + 2 : end;
}

/** The piece that starts at `i`: `[kind, end]`. */
function pieceAt(source, i, before) {
  const char = source[i];
  if (source.startsWith("//", i) || source.startsWith("/*", i)) {
    return ["comment", endOfComment(source, i)];
  }
  if (char === '"' || char === "'") return ["string", endOfString(source, i)];
  if (char === "`") return ["string", endOfTemplate(source, i)];
  if (char === "/" && REGEX_BEFORE.test(before)) return ["string", endOfRegExp(source, i)];
  return ["code", i + 1];
}

const blank = (text) => text.replace(/[^\n]/g, " ");
const hide = (text) => text.replace(/[^\n]/g, "_");

/** Hides the words of a string. The code inside `${...}` of a template stays readable. */
function mask(text) {
  if (text.length < 2) return text;
  if (text[0] !== "`") return text[0] + hide(text.slice(1, -1)) + text.at(-1);
  let out = "`";
  let i = 1;
  while (i < text.length - 1) {
    if (text.startsWith("${", i)) {
      const end = endOfExpression(text, i + 2);
      out += `  ${rewrite(text.slice(i + 2, end), mask)} `;
      i = end + 1;
    } else {
      const length = text[i] === "\\" ? 2 : 1;
      out += hide(text.slice(i, i + length));
      i += length;
    }
  }
  return `${out}\``;
}

/** Rewrites comments and strings; the result keeps its length and its lines. */
function rewrite(source, onString) {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const [kind, end] = pieceAt(source, i, out.slice(-LOOK_BACK));
    const piece = source.slice(i, end);
    out += kind === "comment" ? blank(piece) : kind === "string" ? onString(piece) : piece;
    i = end;
  }
  return out;
}

export const withoutComments = (source) => rewrite(source, (text) => text);

const STATIC =
  /(?<![\w$.])(?:import|export)(\s+type)?(?:\s*[\w$*{][^;"'`()=]*?\bfrom)?\s*(["'])(_+)\2/g;
const DYNAMIC = /(?<![\w$.])(?:import|require)\s*\(\s*(?:(["'])(_+)\1\s*[,)])?/g;

/** `[{ specifier, typeOnly, line }]`; a computed dynamic import has no specifier. */
export function findImports(source) {
  const code = rewrite(source, mask);
  const lineAt = (index) => code.slice(0, index).split("\n").length;
  const textOf = (match, group) => {
    if (match[group] === undefined) return undefined;
    const start = match.index + match[0].lastIndexOf(match[group]);
    return source.slice(start, start + match[group].length);
  };
  const statics = [...code.matchAll(STATIC)].map((match) => ({
    specifier: textOf(match, 3),
    typeOnly: match[1] !== undefined,
    line: lineAt(match.index),
  }));
  const dynamics = [...code.matchAll(DYNAMIC)].map((match) => ({
    specifier: textOf(match, 2),
    typeOnly: false,
    line: lineAt(match.index),
  }));
  return [...statics, ...dynamics];
}
