// The steps of a plan, to build some of them first.

export interface Step {
  /** The number it has in the plan. */
  readonly id: string;
  readonly title: string;
}

const FENCE = /^\s*(```|~~~)/;
const ITEM = /^(\d+)[.)]\s+(\S.*)$/;
/** "## Phase 2: the phone". Plans in parts number the items of every part from 1 again. */
const PART = /^(#{2,4})\s+((?:phase|step|stage|slice|part|milestone)\s+(\d+(?:\.\d+)*)\b.*)$/i;

const plain = (text: string) =>
  text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|`)/g, "")
    .replace(/[\s:.]+$/, "")
    .trim();

function outsideCode(markdown: string): ReadonlyArray<string> {
  let isCode = false;
  return markdown.split(/\r\n?|\n/).filter((line) => {
    if (!FENCE.test(line)) return !isCode;
    isCode = !isCode;
    return false;
  });
}

/** The outermost headings of which there are several, or null; a phase may hold steps of its own. */
function partsIn(lines: ReadonlyArray<string>): ReadonlyArray<Step> | null {
  const levels = new Map<string, Array<Step>>();
  for (const line of lines) {
    const [, level, title, id] = PART.exec(line) ?? [];
    if (level && title && id)
      levels.set(level, [...(levels.get(level) ?? []), { id, title: plain(title) }]);
  }
  const outermost = [...levels].sort(([left], [right]) => left.length - right.length);
  return outermost.find(([, parts]) => parts.length > 1)?.[1] ?? null;
}

/**
 * Its numbered parts, or else the longest numbered list; one step alone is no choice.
 * None when two parts have one number, since a step is known by it.
 */
export function planSteps(markdown: string): ReadonlyArray<Step> {
  const lines = outsideCode(markdown);
  const parts = partsIn(lines);
  if (parts !== null) return new Set(parts.map(({ id }) => id)).size === parts.length ? parts : [];
  const lists: Array<Array<Step>> = [];
  for (const line of lines) {
    const [, id, title] = ITEM.exec(line) ?? [];
    if (!id || !title) continue;
    const list = lists.at(-1);
    const step = { id, title: plain(title) };
    if (list === undefined || Number(id) <= Number(list.at(-1)?.id)) lists.push([step]);
    else list.push(step);
  }
  const longest = lists.reduce<ReadonlyArray<Step>>(
    (best, list) => (list.length > best.length ? list : best),
    [],
  );
  return longest.length > 1 ? longest : [];
}
