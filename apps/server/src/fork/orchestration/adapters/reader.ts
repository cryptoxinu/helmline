// oxlint-disable effecttsgo/node-builtin-import -- called from the same synchronous step that reads the checkpoint in journal.ts.
// Which model last received the saved plan. Turns that carry no plan note (Plan mode, commands, notices)
// leave the record alone, so the note stays owed until a turn delivers it.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as Schema from "effect/Schema";
import { nameOf } from "./journal.ts";

export interface Turn {
  readonly id: string;
  readonly providerThreadId: string | null;
  readonly modelSelection: { readonly model: string };
  readonly freshContext?: boolean | undefined;
  readonly status?: string;
}
const record = Schema.fromJsonString(
  Schema.Struct({
    run: Schema.String,
    session: Schema.NullOr(Schema.String),
    model: Schema.String,
  }),
);
const decode = Schema.decodeUnknownSync(record);
const encode = Schema.encodeSync(record);
const lost = new Set(["failed", "cancelled", "rolled_back"]);
const fileOf = (root: string, thread: string) =>
  NodePath.join(root, "orchestration", nameOf(thread).replace(/json$/, "reader"));

/** An unreadable or missing record only costs one repeated note. */
export function informed(root: string, thread: string, run: Turn, runs: readonly Turn[]) {
  try {
    const last = decode(NodeFS.readFileSync(fileOf(root, thread), "utf8"));
    return (
      last.session === run.providerThreadId &&
      last.model === run.modelSelection.model &&
      !lost.has(runs.find((r) => r.id === last.run)?.status ?? "")
    );
  } catch {
    return false;
  }
}

export function inform(root: string, thread: string, run: Turn) {
  const file = fileOf(root, thread);
  NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true, mode: 0o700 });
  const body = { run: run.id, session: run.providerThreadId, model: run.modelSelection.model };
  NodeFS.writeFileSync(file, encode(body), { mode: 0o600 });
}
