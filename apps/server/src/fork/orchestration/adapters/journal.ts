// oxlint-disable effecttsgo/node-builtin-import -- the local revision check and atomic rename must run in one synchronous server turn.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeOS from "node:os";
import * as Schema from "effect/Schema";
import { schedule, scopes, type Task } from "@t3tools/fork-core/orchestration/schedule";

const short = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256));
const detail = Schema.String.check(Schema.isMaxLength(4000));
const count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const task = Schema.Struct({
  id: short,
  title: short,
  status: Schema.Literals(["pending", "running", "failed", "completed"]),
  paths: Schema.optionalKey(Schema.Array(short)),
  dependsOn: Schema.optionalKey(Schema.Array(short)),
  priority: Schema.optionalKey(Schema.Int),
  model: Schema.optionalKey(short),
  evidence: Schema.optionalKey(detail),
  owner: Schema.optionalKey(short),
  attempts: Schema.optionalKey(count),
});
const model = Schema.Struct({
  id: short,
  remaining: Schema.NullOr(
    Schema.Number.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(100)),
  ),
  contextWindow: Schema.optionalKey(count),
  slots: Schema.optionalKey(count),
});
const plan = Schema.Struct({
  goal: detail,
  decisions: detail,
  next: detail,
  paused: Schema.Boolean,
  tasks: Schema.Array(task).check(Schema.isMaxLength(1000)),
});
const snapshot = Schema.Struct({
  workspace: Schema.optionalKey(short),
  revision: count,
  plan: Schema.NullOr(plan),
});
type Snapshot = typeof snapshot.Type;
export const request = Schema.Struct({
  revision: Schema.optionalKey(count),
  plan: Schema.optionalKey(plan),
  models: Schema.optionalKey(Schema.Array(model).check(Schema.isMaxLength(100))),
});
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(snapshot));
function read(file: string): Snapshot {
  try {
    return decode(NodeFS.readFileSync(file, "utf8"));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return { revision: 0, plan: null };
    throw error;
  }
}
function save(folder: string, file: string, next: Snapshot) {
  const body = JSON.stringify(next);
  if (Buffer.byteLength(body) > 512_000) throw new Error("Checkpoint too large");
  NodeFS.mkdirSync(folder, { recursive: true, mode: 0o700 });
  const tmp = NodePath.join(folder, NodeCrypto.randomUUID());
  try {
    NodeFS.writeFileSync(tmp, body, { mode: 0o600, flag: "wx", flush: true });
    NodeFS.renameSync(tmp, file);
  } finally {
    NodeFS.rmSync(tmp, { force: true });
  }
}

export function capacity(cores: number, ram: number, free: number, load: number) {
  const gib = 1024 ** 3;
  const concurrency = Math.max(1, Math.min(8, Math.floor(cores / 2), Math.floor(ram / (4 * gib))));
  const availableSlots = Math.max(
    0,
    Math.min(concurrency, Math.ceil(cores - load), Math.floor(free / (512 * 1024 ** 2))),
  );
  return { concurrency, availableSlots };
}

const nameOf = (thread: string) =>
  NodeCrypto.createHash("sha256").update(thread).digest("hex") + ".json";
const live = (state: Snapshot) => state.plan?.tasks.filter((t) => t.status === "running") ?? [];
export function hasPlan(root: string, thread: string) {
  const state = read(NodePath.join(root, "orchestration", nameOf(thread)));
  return (
    state.plan !== null &&
    (state.plan.paused ||
      state.plan.tasks.some((t) => t.status !== "completed" || !t.evidence?.trim()))
  );
}

function neighbours(folder: string, name: string, workspace: string): Task[] {
  if (!NodeFS.existsSync(folder)) return [];
  return NodeFS.readdirSync(folder)
    .filter((n) => n !== name && /^[a-f0-9]{64}\.json$/.test(n))
    .flatMap((n) => {
      const state = read(NodePath.join(folder, n));
      return live(state).map((t) => (state.workspace === workspace ? t : { ...t, paths: [] }));
    });
}

function conflict(state: Snapshot, next: Snapshot, others: Task[], maximum: number) {
  const old = new Map(live(state).map((t) => [t.id, t]));
  const active = live(next);
  if (next.workspace !== state.workspace && old.size > 0) return true;
  const claims = others.flatMap(scopes);
  for (const t of active) {
    const before = old.get(t.id);
    if (!before && (next.plan?.paused || active.length + others.length > maximum)) return true;
    if (before && before.attempts !== t.attempts) return true;
    const paths = scopes(t);
    if (paths.some((a) => claims.some((b) => a.startsWith(b) || b.startsWith(a)))) return true;
    claims.push(...paths);
  }
  return false;
}

// A single server owns the directory. Recheck other threads before the atomic rename.
export function checkpoint(
  root: string,
  thread: string,
  input: typeof request.Type,
  workspace = "default",
) {
  const folder = NodePath.join(root, "orchestration");
  const name = nameOf(thread);
  const file = NodePath.join(folder, name);
  let state = read(file);
  const limits = capacity(
    NodeOS.availableParallelism(),
    NodeOS.totalmem(),
    NodeOS.freemem(),
    NodeOS.loadavg()[0] ?? 0,
  );
  const others = neighbours(folder, name, workspace);
  if (input.plan !== undefined) {
    if (input.revision !== state.revision) return { conflict: true, revision: state.revision };
    const ids = input.plan.tasks.map((t) => t.id);
    if (new Set(ids).size !== ids.length) throw new Error("Duplicate task");
    const next = { revision: state.revision + 1, plan: input.plan, workspace };
    if (conflict(state, next, others, limits.concurrency))
      return { conflict: true, revision: state.revision };
    save(folder, file, next);
    state = next;
  }
  const batch =
    state.plan && !state.plan.paused
      ? schedule({
          tasks: state.plan.tasks,
          models: input.models ?? [],
          otherWorkers: others,
          ...limits,
        })
      : null;
  return { revision: state.revision, plan: state.plan, limits, batch };
}
