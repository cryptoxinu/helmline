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
const receipt = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(2048));
const task = Schema.Struct({
  id: short,
  title: short,
  status: Schema.Literals(["pending", "running", "failed", "completed"]),
  paths: Schema.optionalKey(Schema.Array(short)),
  dependsOn: Schema.optionalKey(Schema.Array(short)),
  priority: Schema.optionalKey(Schema.Int),
  model: Schema.optionalKey(short),
  evidence: Schema.optionalKey(detail),
  owner: Schema.optionalKey(receipt),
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
  thread: Schema.String,
  retiredOwners: Schema.optionalKey(Schema.Array(receipt)),
  workspace: Schema.optionalKey(Schema.String),
  revision: count,
  plan: Schema.NullOr(plan),
});
type Snapshot = typeof snapshot.Type;
export const request = Schema.Struct({
  revision: Schema.optionalKey(count),
  plan: Schema.optionalKey(plan),
  offset: Schema.optionalKey(count),
  patch: Schema.optionalKey(
    Schema.Struct({
      tasks: Schema.optionalKey(Schema.Array(task).check(Schema.isMaxLength(100))),
      paused: Schema.optionalKey(Schema.Boolean),
      next: Schema.optionalKey(detail),
      decisions: Schema.optionalKey(detail),
    }),
  ),
  models: Schema.optionalKey(Schema.Array(model).check(Schema.isMaxLength(100))),
});
function unique(items: readonly { readonly id: string }[]) {
  return new Set(items.map((item) => item.id)).size === items.length;
}
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(snapshot));
function read(file: string): Snapshot {
  try {
    const state = decode(NodeFS.readFileSync(file, "utf8"));
    if (
      !state.thread.trim() ||
      nameOf(state.thread) !== NodePath.basename(file) ||
      !state.plan ||
      !state.revision ||
      !unique(state.plan.tasks)
    )
      throw new Error("Invalid checkpoint identity or task list");
    return state;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return { thread: "", revision: 0, plan: null };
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

export const nameOf = (thread: string) =>
  NodeCrypto.createHash("sha256").update(thread).digest("hex") + ".json";
const live = (state: Snapshot) => state.plan?.tasks.filter((t) => t.status === "running") ?? [];
const pageSize = 20;
export function planProgress(root: string, thread: string) {
  const { revision, plan } = read(NodePath.join(root, "orchestration", nameOf(thread)));
  if (!plan) return;
  const verified = schedule({ tasks: plan.tasks, models: [], concurrency: 0 }).verified.length;
  if (!plan.paused && verified === plan.tasks.length) return;
  const offsets = new Set<number>();
  plan.tasks.forEach((task, i) => {
    if (task.status === "running") offsets.add(i - (i % pageSize));
  });
  return {
    revision,
    paused: plan.paused,
    verified,
    total: plan.tasks.length,
    offsets: [...offsets],
  };
}

// Keep only live claim metadata hot in the single owning server. Rebuild on restart.
type Worker = Pick<typeof task.Type, "id" | "paths" | "status" | "model" | "owner">;
type Claims = Pick<Snapshot, "thread" | "revision" | "workspace"> & {
  readonly workers: readonly Worker[];
};
let index: { folder: string; entries: Map<string, Claims> } | undefined;
function remember(folder: string, name: string, state: Snapshot) {
  if (index?.folder !== folder) return;
  const workers = live(state).map(({ id, paths, status, model, owner }) => ({
    id,
    status,
    ...(paths ? { paths } : {}),
    ...(model ? { model } : {}),
    ...(owner ? { owner } : {}),
  }));
  if (!workers.length) index.entries.delete(name);
  else
    index.entries.set(name, {
      thread: state.thread,
      revision: state.revision,
      ...(state.workspace ? { workspace: state.workspace } : {}),
      workers,
    });
}
function activePlans(folder: string, name: string) {
  if (index?.folder !== folder) {
    const entries = new Map<string, Claims>();
    index = { folder, entries };
    try {
      if (NodeFS.existsSync(folder))
        for (const n of NodeFS.readdirSync(folder)) {
          if (/^[a-f0-9]{64}\.json$/.test(n)) remember(folder, n, read(NodePath.join(folder, n)));
        }
    } catch (error) {
      index = undefined;
      throw error;
    }
  }
  return [...index.entries].filter(([id]) => id !== name).map(([, record]) => record);
}
export function claimOwners(root: string, thread: string) {
  return activePlans(NodePath.join(root, "orchestration"), nameOf(thread)).map((s) => ({
    thread: s.thread,
    revision: s.revision,
  }));
}
function neighbours(
  folder: string,
  name: string,
  workspace: string,
  idle: ReadonlyMap<string, number>,
): Worker[] {
  return activePlans(folder, name).flatMap((state) => {
    if (idle.get(state.thread) === state.revision) return [];
    return state.workers.map((t) => (state.workspace === workspace ? t : { ...t, paths: [] }));
  });
}
function update(state: Snapshot, input: typeof request.Type) {
  if (!input.patch) return input.plan;
  if (input.plan || !state.plan) throw new Error("Patch requires an existing plan");
  const { tasks = [], ...fields } = input.patch;
  if (!unique(tasks)) throw new Error("Duplicate task");
  const byId = new Map(state.plan.tasks.map((t) => [t.id, t]));
  for (const t of tasks) byId.set(t.id, t);
  if (byId.size > 1000) throw new Error("Too many tasks");
  return { ...state.plan, ...fields, tasks: [...byId.values()] };
}

function same(a: readonly string[] = [], b: readonly string[] = []) {
  const left = [...a].sort();
  return left.length === b.length && [...b].sort().every((value, i) => left[i] === value);
}

function keepsClaims(state: Snapshot, next: Snapshot, others: Worker[]) {
  const reserved = others.flatMap(scopes);
  const tasks = new Map(next.plan?.tasks.map((t) => [t.id, t]));
  for (const before of state.plan?.tasks ?? []) {
    const after = tasks.get(before.id);
    if ((after?.attempts ?? 0) < (before.attempts ?? 0)) return false;
    if (before.status !== "running") continue;
    if (!after || after.status === "pending" || before.attempts !== after.attempts) return false;
    if (after.status !== "running") continue;
    if (
      state.workspace !== next.workspace ||
      before.model !== after.model ||
      (before.owner !== undefined && before.owner !== after.owner) ||
      scopes(after).some((a) => reserved.some((b) => a.startsWith(b) || b.startsWith(a))) ||
      !same(scopes(before), scopes(after)) ||
      !same(before.dependsOn, after.dependsOn)
    )
      return false;
  }
  return true;
}

// Check the proposed launches as candidates, before counting them as running. Include
// verified tasks and existing workers, but don't reserve resources for unrelated pending work.
function conflict(
  state: Snapshot,
  next: Snapshot,
  others: Worker[],
  limits: ReturnType<typeof capacity>,
  models: typeof request.Type.models,
) {
  if (!keepsClaims(state, next, others)) return true;
  const old = new Map(state.plan?.tasks.map((t) => [t.id, t]));
  const owners = new Set([...others.map((t) => t.owner), ...(next.retiredOwners ?? [])]);
  const tasks: Task[] = [];
  let launches = 0;
  for (const t of next.plan?.tasks ?? []) {
    if (t.status === "completed") tasks.push(t);
    if (t.status !== "running") continue;
    if (t.owner !== undefined) {
      if (owners.has(t.owner)) return true;
      owners.add(t.owner);
    }
    const before = old.get(t.id);
    if (before?.status === "running") {
      tasks.push(t);
      continue;
    }
    const attempts = before?.attempts ?? 0;
    if (
      next.plan?.paused ||
      (models !== undefined && !t.model) ||
      t.attempts !== attempts + 1 ||
      before?.status === "completed" ||
      (t.owner !== undefined && t.owner === before?.owner) ||
      (before && !same(before.dependsOn, t.dependsOn)) ||
      (before?.model !== undefined && before.model !== t.model)
    )
      return true;
    tasks.push({ ...t, attempts, status: before?.status ?? "pending" });
    launches++;
  }
  if (!launches) return false;
  // The MCP adapter always supplies a filtered list, even when no model is available.
  // Local snapshots without provider information can still record unknown workers.
  const batch = schedule({
    tasks,
    otherWorkers: others,
    concurrency: limits.concurrency,
    availableSlots: models ? limits.availableSlots : limits.concurrency,
    models: models ?? tasks.map((t) => ({ id: t.model ?? "unknown", remaining: null })),
  });
  return batch.assignments.length !== launches;
}

// A retry is reserved before its delegate returns an owner. Keep the previous receipt
// out of the editable plan so a later patch cannot accidentally attach it again.
function retiredOwners(state: Snapshot, tasks: readonly (typeof task.Type)[]) {
  const retired = new Set(state.retiredOwners);
  const active = new Map(tasks.map((t) => [t.id, t]));
  for (const t of state.plan?.tasks ?? []) {
    if (!t.owner) continue;
    const after = active.get(t.id);
    if (after?.owner !== t.owner || after.status !== "running" || after.attempts !== t.attempts)
      retired.add(t.owner);
  }
  return [...retired];
}

// Thread and attempt, deliberately independent of the provider or current page.
function launches(state: Snapshot, workspace: string, others: Worker[]) {
  if (
    !state.plan ||
    state.plan.paused ||
    workspace !== state.workspace ||
    !keepsClaims(state, state, others)
  )
    return [];
  return live(state).flatMap(({ id, attempts, model, owner }) => {
    if (owner || !model || !attempts) return [];
    const identity = JSON.stringify([state.thread, id, attempts]);
    const clientRequestId =
      "coord:" + NodeCrypto.createHash("sha256").update(identity).digest("hex");
    const slash = model.indexOf("/");
    if (slash < 1 || slash === model.length - 1) return [];
    const target = { providerInstanceId: model.slice(0, slash), model: model.slice(slash + 1) };
    return [{ id, target, clientRequestId }];
  });
}

export function currentLaunches(
  root: string,
  thread: string,
  workspace: string,
  idle: ReadonlyMap<string, number>,
) {
  const folder = NodePath.join(root, "orchestration");
  const name = nameOf(thread);
  const state = read(NodePath.join(folder, name));
  return launches(state, workspace, neighbours(folder, name, workspace, idle));
}

// A single server owns the directory. Recheck other threads before the atomic rename.
export function checkpoint(
  root: string,
  thread: string,
  input: typeof request.Type,
  workspace = "default",
  idle: ReadonlyMap<string, number> = new Map(),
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
  const others = neighbours(folder, name, workspace, idle);
  if (input.models && !unique(input.models)) throw new Error("Duplicate model");
  const proposed = update(state, input);
  if (proposed !== undefined) {
    if (input.revision !== state.revision) return { conflict: true, revision: state.revision };
    if (!unique(proposed.tasks)) throw new Error("Duplicate task");
    const next = {
      revision: state.revision + 1,
      thread,
      plan: proposed,
      workspace,
      retiredOwners: retiredOwners(state, proposed.tasks),
    };
    if (conflict(state, next, others, limits, input.models))
      return { conflict: true, revision: state.revision };
    save(folder, file, next);
    remember(folder, name, next);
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
  const offset = input.offset ?? 0;
  const total = state.plan?.tasks.length ?? 0;
  const page = state.plan?.tasks.slice(offset, offset + pageSize) ?? [];
  const ids = new Set(page.map((t) => t.id));
  return {
    revision: state.revision,
    total,
    launches: launches(state, workspace, others),
    nextOffset: offset + pageSize < total ? offset + pageSize : null,
    plan: state.plan ? { ...state.plan, tasks: page } : null,
    limits,
    batch: batch
      ? {
          assignments: batch.assignments,
          blocked: batch.blocked.filter((t) => ids.has(t.id)),
          verifiedCount: batch.verified.length,
        }
      : null,
  };
}
