import { homeRow, type ThreadFacts } from "@t3tools/fork-core/threads";
import { expect, it } from "vite-plus/test";
import type { RowTargets, Thread } from "../adapters/threads";
import { menuFor, runMenu } from "./rowMenu";

const facts: ThreadFacts = {
  key: "t",
  title: "Fix the login",
  project: null,
  ask: null,
  status: "idle",
  settled: false,
  snoozedUntil: null,
  unseen: false,
  error: null,
  refillsAt: null,
  askedAt: null,
  startedAt: null,
  finishedAt: 0,
};
const thread = { settledOverride: null } as Thread;
const offers = (snoozedUntil: number | null, mayAct = true) =>
  menuFor(homeRow({ ...facts, snoozedUntil }, 0), thread, { mayAct, laterTimes: [] }).map(
    ({ id }) => id,
  );

it("only a thread that was put off can be brought back", () => {
  expect(offers(null)).not.toContain("now");
  expect(offers(1)).toContain("now");
  expect(offers(1, false)).toEqual([]);
  const broughtBack: Array<Thread> = [];
  const targets = { onUnsnoozeThread: (one: Thread) => broughtBack.push(one) };
  runMenu("now", thread, targets as unknown as RowTargets);
  expect(broughtBack).toEqual([thread]);
});
