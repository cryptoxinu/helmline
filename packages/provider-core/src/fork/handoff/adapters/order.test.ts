import { assert, describe, it } from "@effect/vitest";
import {
  handoffCoverage,
  historicalMessage,
  historyCost,
  limitCommandOutput,
  renderHistory,
  selectHistory,
} from "../../../server/handoffBudget.ts";
import { changedFiles, childSummary, handoffOrder } from "./order.ts";
import { longThread, type Shape } from "../fixtures/longThread.ts";

const FULL = 64_000;
const NEARLY_FULL_SESSION = 24_000;
const talkative: Shape = { runs: 120, request: 150, updates: 22, commands: 24, answer: 1200 };
const longRequests: Shape = { runs: 120, request: 2500, updates: 8, commands: 10, answer: 800 };
const longAnswers: Shape = { runs: 40, request: 300, updates: 60, commands: 60, answer: 5000 };

function handOver(shape: Shape, budget: number) {
  const { items, facts, threadId } = longThread(shape);
  const selected = selectHistory({
    messages: items.flatMap((item) => historicalMessage(limitCommandOutput(item)) ?? []),
    coverage: handoffCoverage({
      threadId,
      coveredRunOrdinals: { from: 1, to: shape.runs },
      items,
    }),
    budget,
  });
  const text = renderHistory(selected.messages, selected.context);
  return {
    cost: historyCost(selected.messages, selected.context),
    reached: facts.filter((fact) => text.includes(fact.text)),
    facts,
  };
}

describe("facts planted in a long thread", () => {
  // `t3` is what the unmodified selection of v0.1.18 carried on the same thread.
  it.each([
    { name: "talkative agent", shape: talkative, budget: FULL, t3: 9, least: 38 },
    { name: "talkative agent", shape: talkative, budget: NEARLY_FULL_SESSION, t3: 3, least: 24 },
    { name: "long requests", shape: longRequests, budget: FULL, t3: 11, least: 24 },
    { name: "long requests", shape: longRequests, budget: NEARLY_FULL_SESSION, t3: 3, least: 15 },
    { name: "long answers", shape: longAnswers, budget: FULL, t3: 3, least: 60 },
    { name: "long answers", shape: longAnswers, budget: NEARLY_FULL_SESSION, t3: 1, least: 40 },
  ])("$name at $budget: more than the $t3 that T3 carries", ({ shape, budget, least }) => {
    const { cost, reached } = handOver(shape, budget);
    assert.isAtLeast(reached.length, least);
    assert.isAtMost(cost, budget);
    assert.isAbove(cost, budget * 0.9);
  });

  it("carries the stopped children, the latest findings, results, open tasks and files", () => {
    const { reached, facts } = handOver(talkative, FULL);
    for (const fact of facts)
      if (["child", "last result", "open task", "path"].includes(fact.kind))
        assert.include(reached, fact);
  });
});

const at = (kind: string, text: string, runId: string, automatedPrompt = false) => ({
  kind,
  text,
  runId,
  status: "completed",
  automatedPrompt,
});
const isMessage = (message: { readonly kind: string }) => message.kind === "user_message";

it("puts the first and the latest request before any answer or notice", () => {
  const messages = [
    at("user_message", "notice at the start", "0", true),
    at("user_message", "the brief", "1"),
    at("assistant_message", "a long report", "1"),
    at("user_message", "continue", "2"),
    at("assistant_message", "a short update", "2"),
    at("user_message", "notice at the end", "3", true),
  ];
  const said = (list: typeof messages) =>
    handoffOrder(list, FULL, isMessage).map((index) => list[index]!.text);
  assert.deepEqual(said(messages).slice(0, 4), [
    "continue",
    "the brief",
    "notice at the end",
    "notice at the start",
  ]);
  // A delegated thread has only prompts of agents.
  const delegated = messages.map((message) => ({
    ...message,
    automatedPrompt: isMessage(message),
  }));
  assert.deepEqual(said(delegated).slice(0, 2), ["notice at the end", "notice at the start"]);
});

it("puts a person's requests before notices, answers before updates, and command output last", () => {
  const messages = [
    at("user_message", "first request", "1"),
    at("command_execution", "old output", "1"),
    at("assistant_message", "old update", "1"),
    at("assistant_message", "old answer", "1"),
    at("user_message", "second request", "2"),
    at("assistant_message", "answer", "2"),
    at("user_message", "from another agent", "3", true),
    at("assistant_message", "done", "3"),
    at("command_execution", "new output", "3"),
  ];
  const order = handoffOrder(messages, FULL, isMessage);
  assert.deepEqual(
    [...order].toSorted((a, b) => a - b),
    [...messages.keys()],
  );
  const place = (text: string) => order.indexOf(messages.findIndex((m) => m.text === text));
  assert.isBelow(place("second request"), place("old answer"));
  assert.isBelow(place("old answer"), place("old update"));
  assert.isBelow(place("old update"), place("old output"));
  assert.isBelow(place("new output"), place("old update"));
});

it("keeps both ends of a long report", () => {
  const child = {
    title: "Review",
    prompt: "",
    childThreadId: "thread:child",
    subagentId: "node:child",
    origin: "app_owned",
    status: "completed",
  };
  const text = childSummary({ ...child, result: `Start ${"x".repeat(5_000)} NO-GO` });
  assert.match(text, /^Subagent: Review \(thread thread:child\)\nResult: Start /u);
  assert.match(text, /NO-GO$/u);
  assert.isBelow(text.length, 2_200);
  assert.include(childSummary({ ...child, result: null }), "No result yet.");
});

it("names each delegated task at work, also with little room", () => {
  const { items } = longThread({ ...longAnswers, runs: 1 });
  const live = items.flatMap((item) =>
    item.type === "subagent" && item.origin === "app_owned"
      ? [historicalMessage({ ...item, status: "running" })!]
      : [],
  );
  assert.lengthOf(live, 2);
  for (const { text } of live)
    assert.match(text, /^Subagent: Migrate store \w+ \(taskId node:\d+\)\nAt work when/u);
  const messages = [...items.flatMap((item) => historicalMessage(item) ?? []), ...live];
  const selected = selectHistory({ messages, coverage: "", budget: 3_900 });
  assert.includeMembers(selected.messages, live);
});

it("names changed files once, newest first, below their common folder", () => {
  const change = (...paths: string[]) => ({
    type: "file_change",
    fileName: paths[0],
    changes: paths.map((path) => ({ path })),
  });
  assert.deepEqual(changedFiles([{ type: "assistant_message" }]), []);
  assert.deepEqual(
    changedFiles([
      change("/w/src/a.ts"),
      change("/w/src/b.ts", "/w/docs/c.md"),
      change("/w/src/a.ts"),
    ]),
    [
      "Files changed, newest first, in /w/: src/a.ts, src/b.ts, docs/c.md. Git shows which are uncommitted.",
    ],
  );
  const [many] = changedFiles(Array.from({ length: 500 }, (_, n) => change(`src/file${n}.ts`)));
  assert.isBelow(many!.length, 1_150);
  assert.match(many!, /file499\.ts.* and \d+ more\./u);
});
