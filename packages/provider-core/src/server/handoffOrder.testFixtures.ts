// A made-up long thread with planted facts, to measure what a handoff carries at a given budget.
import {
  NodeId,
  ProviderThreadId,
  RunId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import { MessageId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as DateTime from "effect/DateTime";

export type FactKind = "rule" | "decision" | "open task" | "path" | "last result" | "child";
export interface Shape {
  readonly runs: number;
  /** Length of an ordinary request. */
  readonly request: number;
  /** Assistant updates in a run before its answer. */
  readonly updates: number;
  readonly commands: number;
  readonly answer: number;
}

const at = DateTime.makeUnsafe("2026-01-01T00:00:00Z");
const threadId = ThreadId.make("6f1c2b1e-0c55-4d53-9a59-0f6b7f3c1d20");
const providerThreadId = ProviderThreadId.make("provider-thread:4b1f0c9d2e7a4431a6d5");
const words =
  "check the parser again and compare what changed with the earlier run before moving on ";
const prose = (length: number) => words.repeat(Math.ceil(length / words.length)).slice(0, length);

type Body<T = OrchestrationV2TurnItem> = T extends OrchestrationV2TurnItem
  ? Omit<
      T,
      | "id"
      | "threadId"
      | "runId"
      | "nodeId"
      | "providerThreadId"
      | "providerTurnId"
      | "ordinal"
      | "nativeItemRef"
      | "parentItemId"
      | "title"
      | "startedAt"
      | "completedAt"
      | "updatedAt"
    >
  : never;

export function longThread(shape: Shape) {
  const items: OrchestrationV2TurnItem[] = [];
  const facts: { readonly kind: FactKind; readonly text: string }[] = [];
  const plant = (kind: FactKind, text: string) => {
    facts.push({ kind, text });
    return text;
  };
  const add = (run: number, body: Body, title: string | null = null) => {
    const ordinal = items.length + 1;
    const digits = String(ordinal).padStart(12, "0");
    items.push({
      ...body,
      title,
      id: TurnItemId.make(`turn-item:codex:0199a3f2-7c1e-7d10-b0a4-${digits}`),
      threadId,
      runId: RunId.make(`run:0199a3f2-5b7d-7ac1-8e02-${String(run).padStart(12, "0")}`),
      nodeId: null,
      providerThreadId,
      providerTurnId: null,
      nativeItemRef: null,
      parentItemId: null,
      ordinal,
      startedAt: at,
      completedAt: at,
      updatedAt: at,
    } as OrchestrationV2TurnItem);
  };
  const user = (run: number, text: string, sender?: ThreadId) =>
    add(run, {
      type: "user_message",
      status: "completed",
      createdBy: sender === undefined ? "user" : "agent",
      creationSource: sender === undefined ? "web" : "mcp",
      ...(sender === undefined ? {} : { senderThreadId: sender }),
      messageId: MessageId.make(`message:${items.length}`),
      inputIntent: "turn_start",
      text,
      attachments: [],
    });
  const say = (run: number, text: string) =>
    add(run, {
      type: "assistant_message",
      status: "completed",
      messageId: MessageId.make(`message:${items.length}`),
      text,
      streaming: false,
    });
  const child = (
    run: number,
    title: string,
    status: "running" | "interrupted" | "completed",
    result: string | null,
  ) =>
    add(
      run,
      {
        type: "subagent",
        status,
        subagentId: NodeId.make(`node:${items.length}`),
        origin: status === "running" ? "provider_native" : "app_owned",
        driver: ProviderDriverKind.make("codex"),
        providerInstanceId: ProviderInstanceId.make("codex"),
        childThreadId: ThreadId.make(`thread:subagent:${items.length}`),
        prompt: `${title}. ${prose(900)}`,
        result,
      },
      title,
    );

  const { runs } = shape;
  for (let run = 1; run <= runs; run++) {
    const fromEnd = runs - run;
    const rule = run % Math.ceil(runs / 12) === 2;
    const decision = run % Math.ceil(runs / 8) === 3;
    user(
      run,
      [
        `Request ${run}: ${prose(shape.request / 2)}`,
        rule ? plant("rule", `Rule R${run}: never touch module ${run}.`) : "",
        decision ? plant("decision", `Decision D${run}: we use option ${run}.`) : "",
        prose(shape.request / 2),
      ].join("\n"),
    );
    for (let n = 0; n < Math.max(shape.updates, shape.commands); n++) {
      if (n < shape.updates) say(run, `Update ${run}.${n}: ${prose(60 + ((n * 37) % 160))}`);
      if (n < shape.commands)
        add(run, {
          type: "command_execution",
          status: "completed",
          input: `rg -n "name${n}" src`,
          output: `src/line ${n}\n`.repeat(20 + ((n * 53) % 300)),
          exitCode: 0,
        });
      if (n % 6 === 1) {
        const fileName = `src/area${run}/file${n}.ts`;
        if (fromEnd < 3) plant("path", fileName.slice("src/".length));
        add(run, {
          type: "file_change",
          status: "completed",
          fileName,
          diffStat: undefined,
        } as never);
      }
    }
    if (run % 10 === 0) {
      const finding = `Finding F${run}: the lock in part ${run} is released twice.`;
      if (fromEnd < 25) plant("child", finding);
      child(run, `Review part ${run}`, "completed", `${prose(1500)} ${finding}`);
    }
    if (run % 7 === 0)
      user(
        run,
        `Progress note ${run} from another agent. ${prose(300)}`,
        ThreadId.make("thread:peer"),
      );
    if (fromEnd > 0) {
      const task = fromEnd <= 8 ? plant("open task", `Still open T${run}: port part ${run}.`) : "";
      const result =
        fromEnd <= 4 ? plant("last result", `Result ${run}: ${run * 7} tests pass.`) : "";
      say(run, `${result} ${prose(shape.answer)} ${task}`);
    }
  }
  // The person stopped the last run to switch, with children at work.
  for (const name of ["Alpha", "Beta"])
    child(runs, plant("child", `Migrate store ${name}`), "interrupted", null);
  child(runs, plant("child", "Audit the wire format"), "running", null);
  for (let n = 0; n < 6; n++) say(runs, `Late update ${n}: ${prose(120)}`);
  add(runs, {
    type: "command_execution",
    status: "completed",
    input: "ls -la",
    output: "drwxr-xr-x  5 user staff 160 folder\n".repeat(80),
    exitCode: 0,
  });
  return { items, facts, threadId };
}
