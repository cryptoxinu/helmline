// What a handoff should say first. Upstream's selection fills its budget in the order given here.

interface Message {
  readonly kind: string;
  readonly status: string;
  readonly text: string;
  readonly runId: string | null;
  /** An agent or a scheduled task sent it. */
  readonly automatedPrompt?: boolean | undefined;
}

/** IDs and labels printed with each message, in bytes. */
const LABELS = 250;
/** Largest part of the budget each group may take before the next one has its turn. */
const SHARE = { children: 1 / 8, current: 1 / 8, requests: 2 / 5, answers: 1 / 4, reports: 1 / 10 };

/** Indexes of `messages` (oldest first), most useful first. Groups that met their share come again. */
export function handoffOrder<M extends Message>(
  messages: ReadonlyArray<M>,
  budget: number,
  isInstruction: (message: M) => boolean,
): ReadonlyArray<number> {
  const order = new Set<number>();
  const newest = messages.map((_, index) => messages.length - 1 - index);
  const pick = (matches: (message: M, index: number) => boolean, share = Infinity) => {
    let room = share * budget;
    for (const index of newest) {
      const message = messages[index]!;
      if (order.has(index) || !matches(message, index)) continue;
      const size = Buffer.byteLength(message.text) + LABELS;
      if (size > room) continue;
      room -= size;
      order.add(index);
    }
  };
  const one = (index: number) => index >= 0 && order.add(index);
  const isSaid = (message: M) => message.kind === "assistant_message";
  const isRequest = (message: M) => isInstruction(message) && !message.automatedPrompt;

  const answers = new Set<number>();
  const answered = new Set<string | null>();
  for (const index of newest) {
    const message = messages[index]!;
    if (message.kind === "proposed_plan") answers.add(index);
    if (!isSaid(message) || answered.has(message.runId)) continue;
    answered.add(message.runId);
    answers.add(index);
  }
  const lastRequest = messages.findLastIndex(isRequest);

  one(lastRequest);
  one(messages.findIndex(isRequest));
  one(messages.findLastIndex(isInstruction));
  one(messages.findIndex(isInstruction));
  one(messages.findLastIndex(isSaid));
  // An interrupted run ends in an update; the outcome to build on is the answer before it.
  one(messages.findLastIndex((m, index) => index < lastRequest && isSaid(m)));
  pick((m) => m.kind === "subagent" && m.status !== "completed", SHARE.children);
  pick(isRequest, SHARE.requests);
  pick((_, index) => answers.has(index), SHARE.answers);
  pick((m) => m.kind === "subagent", SHARE.reports);
  pick((m, index) => index > lastRequest && (isSaid(m) || m.kind === "error"), SHARE.current);
  // The newest outcome. Tool and web references carry only a name.
  one(messages.findLastIndex((m) => m.kind === "command_execution" || m.kind === "file_change"));
  one(messages.findLastIndex((m) => m.kind === "file_change"));
  pick(isRequest);
  pick((m, index) => answers.has(index) || m.kind === "subagent");
  pick((m) => isSaid(m) || m.kind === "error" || m.kind === "user_message");
  pick((m) => m.kind !== "command_execution");
  pick(() => true);
  return [...order];
}

const CHILD_CHARS = 1_000;

/** How a delegated task is named here and in the open work note, so that only one of them carries it. */
export const taskLabel = (id: string) => `(taskId ${id})`;
/** A delegated task is a thread of its own and goes on. A provider's own ended with its session. */
const isLiveDelegate = (child: { readonly origin: string; readonly status: string }) =>
  child.origin === "app_owned" && ["pending", "running", "waiting"].includes(child.status);

interface Child {
  readonly prompt: string;
  readonly result: string | null;
}
const CUT = "\n[middle left out]\n";
// A copy, because a slice keeps the whole text in memory.
const copied = (text: string) => Buffer.from(text.toWellFormed()).toString();

/** The start of a subagent's task and both ends of its report, where findings and verdicts are. */
export function shortChild({ prompt, result }: Child): Child {
  const isLong = result !== null && result.length > 2 * CHILD_CHARS + CUT.length;
  return {
    prompt: copied(prompt.slice(0, 200)),
    result: isLong
      ? copied(`${result.slice(0, CHILD_CHARS)}${CUT}${result.slice(-CHILD_CHARS)}`)
      : result,
  };
}

/** A subagent's task and how it ended, or that it is still at work. */
export function childSummary(
  child: Child & {
    readonly title: string | null;
    readonly childThreadId: string | null;
    readonly subagentId: string;
    readonly origin: string;
    readonly status: string;
  },
): string {
  const { prompt, result } = shortChild(child);
  if (isLiveDelegate(child)) {
    const task = (child.title?.trim() || prompt).replace(/\s+/gu, " ").slice(0, 120).toWellFormed();
    return `Subagent: ${task} ${taskLabel(child.subagentId)}\nAt work when this was recorded. Its result comes to the thread that started it; do not start it again.`;
  }
  const thread = child.childThreadId === null ? "" : ` (thread ${child.childThreadId})`;
  const report = result?.trim() ? `Result: ${result.trim()}` : "No result yet.";
  return `Subagent: ${child.title?.trim() || prompt}${thread}\n${report}`;
}

const FILES_CHARS = 1_000;

interface FileChange {
  readonly fileName: string;
  readonly changes?: ReadonlyArray<{ readonly path: string }> | undefined;
}
const isFileChange = (item: object): item is FileChange =>
  "type" in item && item.type === "file_change";

/** At most one line, naming the files changed in `items` (oldest first), newest first. */
export function changedFiles(items: ReadonlyArray<object>): ReadonlyArray<string> {
  const paths = new Set<string>();
  for (const item of items.toReversed()) {
    if (!isFileChange(item)) continue;
    for (const path of item.changes?.map((change) => change.path) ?? [item.fileName])
      paths.add(path);
  }
  const all = [...paths];
  if (all.length === 0) return [];
  const parts = all[0]!.split("/").slice(0, -1);
  while (parts.length > 0 && !all.every((path) => path.startsWith(`${parts.join("/")}/`)))
    parts.pop();
  const folder = parts.length === 0 ? "" : `${parts.join("/")}/`;
  const listed: string[] = [];
  let room = FILES_CHARS - folder.length;
  for (const path of all) {
    const name = path.slice(folder.length);
    room -= name.length + 2;
    if (room < 0) break;
    listed.push(name);
  }
  if (listed.length === 0) return [];
  const more = all.length - listed.length;
  const where = folder === "" ? "" : `, in ${folder}`;
  const rest = more === 0 ? "" : ` and ${more} more`;
  return [
    `Files changed, newest first${where}: ${listed.join(", ")}${rest}. Git shows which are uncommitted.`,
  ];
}
