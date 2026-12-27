// A snapshot in, one batch out. The caller persists its claims before launching any workers.
export interface Task {
  readonly id: string;
  readonly status: "pending" | "running" | "failed" | "completed";
  readonly dependsOn?: readonly string[];
  /** Repository-relative write scopes. [] is read-only, omitted claims the whole tree. */
  readonly paths?: readonly string[];
  /** All launches so far, including the first. */
  readonly attempts?: number;
  /** Reference to a successful check supplied by the caller after verification. */
  readonly evidence?: string;
  readonly priority?: number;
  readonly model?: string;
}

export interface Model {
  /** Unique across accounts. */
  readonly id: string;
  /** Percentage left in the tightest applicable window, null when unknown. */
  readonly remaining: number | null;
  readonly slots?: number;
  readonly contextWindow?: number;
}

export interface ScheduleInput {
  readonly tasks: readonly Task[];
  readonly models: readonly Model[];
  /** Includes existing workers. */
  readonly concurrency: number;
  /** Additional workers this machine can take now. */
  readonly availableSlots?: number;
  readonly maxRetries?: number;
  readonly otherWorkers?: readonly Task[];
}

export type BlockReason =
  | "duplicate"
  | "dependency"
  | "evidence"
  | "retries"
  | "ownership"
  | "capacity"
  | "model";
export interface Schedule {
  readonly assignments: ReadonlyArray<{ readonly id: string; readonly model: string }>;
  readonly blocked: ReadonlyArray<{ readonly id: string; readonly reason: BlockReason }>;
  readonly verified: readonly string[];
}

const count = (n: number) => (Number.isSafeInteger(n) && n > 0 ? n : 0);

function duplicates(tasks: readonly Task[]) {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const { id } of tasks) {
    if (seen.has(id)) repeated.add(id);
    seen.add(id);
  }
  return repeated;
}

// Include the trailing slash so app/ owns app/ui/ but not app2/. Unknown scopes claim everything.
export function scopes(task: Task) {
  return (task.paths ?? [""]).map((path) => {
    const parts = path.normalize().toLowerCase().replaceAll("\\", "/").split("/");
    if (!parts[0] || parts.includes("..") || /[*?[\]{}]/.test(path)) return "";
    return parts
      .filter((part) => part && part !== ".")
      .map((part) => part + "/")
      .join("");
  });
}

function rankedModels(models: readonly Model[]) {
  return models
    .filter(({ remaining }) => remaining === null || (remaining > 0 && remaining <= 100))
    .sort(
      (a, b) =>
        (b.remaining ?? 0) - (a.remaining ?? 0) || (b.contextWindow ?? 0) - (a.contextWindow ?? 0),
    );
}

// Walk from checked roots only. A stale check behind missing or cyclic work cannot release a task.
function checkedTasks(tasks: readonly Task[], repeated: Set<string>) {
  const ready: string[] = [];
  const needs = new Map<string, number>();
  const children = new Map<string, string[]>();
  for (const { id, status, evidence, dependsOn = [] } of tasks) {
    if (repeated.has(id) || status !== "completed" || !evidence?.trim()) continue;
    if (dependsOn.length === 0) ready.push(id);
    needs.set(id, dependsOn.length);
    for (const dependency of dependsOn) {
      const list = children.get(dependency) ?? [];
      list.push(id);
      children.set(dependency, list);
    }
  }
  for (const id of ready) {
    for (const child of children.get(id) ?? []) {
      const left = (needs.get(child) ?? 0) - 1;
      needs.set(child, left);
      if (left === 0) ready.push(child);
    }
  }
  return new Set(ready);
}

function waitingFor(task: Task, verified: Set<string>, retries: number): BlockReason | null {
  if (task.dependsOn?.some((id) => !verified.has(id))) return "dependency";
  if (task.status === "completed") return "evidence";
  const attempts = task.attempts ?? 0;
  if (task.status === "failed" && attempts === 0) return "retries";
  if (attempts !== count(attempts) || attempts > retries) return "retries";
  return null;
}

export function schedule(input: ScheduleInput): Schedule {
  const { tasks } = input;
  const repeated = duplicates(tasks);
  const verified = checkedTasks(tasks, repeated);
  const running = [
    ...tasks.filter((task) => task.status === "running"),
    ...(input.otherWorkers ?? []),
  ];
  const claimed = running.flatMap(scopes);
  const limit = Math.min(
    count(input.concurrency) - running.length,
    count(input.availableSlots ?? input.concurrency),
  );
  const models = rankedModels(input.models);
  const unknown = running.filter((t) => !t.model).length;
  const occupied = new Map<string, number>();
  const reserve = (id: string) => occupied.set(id, (occupied.get(id) ?? 0) + 1);
  for (const task of running) if (task.model !== undefined) reserve(task.model);

  const assignments: Array<{ id: string; model: string }> = [];
  const blocked: Array<{ id: string; reason: BlockReason }> = [];
  for (const id of repeated) blocked.push({ id, reason: "duplicate" });
  for (const task of [...tasks].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))) {
    const { id } = task;
    if (repeated.has(id) || verified.has(id) || task.status === "running") continue;
    const reason = waitingFor(task, verified, count(input.maxRetries ?? 1));
    const paths = scopes(task);
    const model = models.find(
      (m) =>
        (task.model === undefined || task.model === m.id) &&
        unknown + (occupied.get(m.id) ?? 0) < count(m.slots ?? input.concurrency),
    );
    if (reason) blocked.push({ id, reason });
    else if (paths.some((a) => claimed.some((b) => a.startsWith(b) || b.startsWith(a))))
      blocked.push({ id, reason: "ownership" });
    else if (assignments.length >= limit) blocked.push({ id, reason: "capacity" });
    else if (!model) blocked.push({ id, reason: "model" });
    else {
      reserve(model.id);
      claimed.push(...paths);
      assignments.push({ id, model: model.id });
    }
  }
  return { assignments, blocked, verified: [...verified] };
}
