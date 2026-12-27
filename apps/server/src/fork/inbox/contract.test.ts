import { assert, it } from "@effect/vitest";
import { chooseJoining, type WaitingMessage } from "./contract.ts";

const MINUTE = 60_000;
const NOW = 100 * MINUTE;

/** Written as "sender:minutes waited", with "!" behind one that needs its own turn. */
const parse = (text: string): WaitingMessage => {
  const [sender = "", minutes = ""] = text.replace("!", "").split(":");
  return {
    runId: text,
    sender,
    isFromPerson: sender === "me",
    at: NOW - Number(minutes) * MINUTE,
    canJoin: !text.endsWith("!"),
  };
};

const joining = (waiting: ReadonlyArray<string>, calmMinutes = 60) =>
  chooseJoining({
    waiting: waiting.map(parse),
    calmSince: NOW - calmMinutes * MINUTE,
    now: NOW,
  }).map(({ runId }) => runId);

it.each([
  { about: "a new message can still be edited", waiting: ["me:0.5"], expected: [] },
  { about: "a minute later it joins", waiting: ["me:1"], expected: ["me:1"] },
  { about: "a burst waits for its last message", waiting: ["me:2", "me:0.5"], expected: [] },
  {
    about: "but not for ever",
    waiting: ["me:3", "me:0.1"],
    expected: ["me:3", "me:0.1"],
  },
  { about: "agents' messages wait longer", waiting: ["a:2", "b:1"], expected: [] },
  {
    about: "and then come together",
    waiting: ["a:3", "b:1"],
    expected: ["a:3", "b:1"],
  },
  {
    about: "the person's go first",
    waiting: ["a:900", "b:800", "me:5"],
    expected: ["me:5", "a:900", "b:800"],
  },
  { about: "nobody overtakes their own message", waiting: ["me:9!", "me:8"], expected: [] },
  {
    about: "agents do not prolong a turn that another message waits behind",
    waiting: ["me:9!", "a:8", "b:7"],
    expected: [],
  },
  { about: "the person still can", waiting: ["a:9!", "b:8", "me:7"], expected: ["me:7"] },
  { about: "an empty queue", waiting: [], expected: [] },
])("$about", ({ waiting, expected }) => assert.deepEqual(joining(waiting), expected));

it("leaves an agent five minutes between two rounds of reports, but not between yours", () => {
  assert.deepEqual(joining(["a:30", "me:2"], 4), ["me:2"]);
  assert.deepEqual(joining(["a:30", "me:2"], 5), ["me:2", "a:30"]);
});

it("hands over ten at most", () => {
  const many = Array.from({ length: 14 }, (_, index) => `a:${30 - index}`);
  assert.deepEqual(joining(many), many.slice(0, 10));
});
