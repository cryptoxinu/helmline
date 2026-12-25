// What a new version of a plan changed, line by line.

export interface Line {
  readonly kind: "same" | "added" | "removed";
  readonly text: string;
}

/** Longer texts are not compared: it would take a noticeable moment on a phone. */
const MOST_LINES = 2000;

const linesOf = (text: string) => text.trimEnd().split(/\r\n?|\n/);
const asLines = (kind: Line["kind"], texts: ReadonlyArray<string>): ReadonlyArray<Line> =>
  texts.map((text) => ({ kind, text }));

/** How many lines `left` from i and `right` from j have in common, for every i and j. */
function commonTable(left: ReadonlyArray<string>, right: ReadonlyArray<string>) {
  const width = right.length + 1;
  const table = new Uint16Array((left.length + 1) * width);
  const at = (i: number, j: number) => table[i * width + j] ?? 0;
  for (let i = left.length - 1; i >= 0; i--)
    for (let j = right.length - 1; j >= 0; j--)
      table[i * width + j] =
        left[i] === right[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
  return at;
}

/** The newer version, with the lines it lost where they were; null when it is too long to compare. */
export function planChanges(older: string, newer: string): ReadonlyArray<Line> | null {
  const now = linesOf(newer);
  if (older.trim() === "") return asLines("added", now);
  const before = linesOf(older);
  if (Math.max(before.length, now.length) > MOST_LINES) return null;
  const left = before.map((line) => line.trimEnd());
  const right = now.map((line) => line.trimEnd());
  const common = commonTable(left, right);
  const lines: Array<Line> = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      lines.push({ kind: "same", text: now[j] ?? "" });
      i++;
      j++;
    } else if (common(i + 1, j) >= common(i, j + 1))
      lines.push({ kind: "removed", text: left[i++] ?? "" });
    else lines.push({ kind: "added", text: now[j++] ?? "" });
  }
  return [...lines, ...asLines("removed", left.slice(i)), ...asLines("added", now.slice(j))];
}

const isChange = ({ kind, text }: Line) => kind !== "same" && text.trim() !== "";

export const hasChanges = (lines: ReadonlyArray<Line>): boolean => lines.some(isChange);

/** A line of Markdown as words, since a line on its own cannot be laid out. */
export function readable(line: string): { readonly text: string; readonly isHeading: boolean } {
  const heading = /^#{1,6}\s+/.exec(line)?.[0] ?? "";
  const text = line.slice(heading.length).replace(/^(\s*)[-*+]\s+/, "$1• ");
  return { text: text.replace(/\*\*|__|`/g, ""), isHeading: heading !== "" };
}
