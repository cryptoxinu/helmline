import { assert, it } from "@effect/vitest";
import { Provider, Story, Thread } from "../../../../testkit/story/Story.ts";
import { CLAUDE_NEVER_CAME_UP } from "../contract.ts";

const story = (name: string, continueThreadsAfterServerUpdate = true) =>
  Story.make({ name: `connection-${name}`, continueThreadsAfterServerUpdate });

const LOST = {
  message: "API Error: Unable to connect to API (ConnectionRefused)",
  code: "api_error",
};
const TRIES = ["1 minute", "5 minutes", "15 minutes", "30 minutes"] as const;

it.effect("a turn that lost its connection goes on, without the first prompt again", () => {
  const thread = Thread.ref("lost");
  return story("goes-on")(
    Story.runningTurn(thread, "refactor the parser"),
    Story.emit(Provider.turnFailed(thread, LOST)),
    Story.runs(thread, ["failed"]),
    Story.advance("61 seconds"),
    Story.turnStarts(thread, /^Continue where you left off.*confirm it did not take effect/s),
    Story.emit(Provider.turnCompleted(thread)),
    Story.runs(thread, ["failed", "completed"]),
  );
});

it.effect("it tries four times and then stays failed", () => {
  const thread = Thread.ref("cap");
  return story("cap")(
    Story.runningTurn(thread, "refactor the parser"),
    Story.emit(Provider.turnFailed(thread, LOST)),
    ...TRIES.flatMap((wait) => [
      Story.advance(wait),
      Story.turnStarts(thread, /Continue where you left off/),
      Story.emit(Provider.turnFailed(thread, LOST)),
    ]),
    Story.advance("3 hours"),
    Story.runs(thread, ["failed", "failed", "failed", "failed", "failed"]),
  );
});

it.effect("a parent hears from its helper once: when it is done after all", () => {
  const parent = Thread.ref("parent");
  const child = Thread.ref("child");
  return story("parent")(
    Story.runningTurn(parent, "delegate work"),
    Story.when(Thread.delegate(parent, "run checks", { as: child, completionWake: "always" })),
    Story.turnStarts(child, /run checks/),
    Story.emit(Provider.turnCompleted(parent)),
    Story.emit(Provider.turnFailed(child, LOST)),
    Story.projection(parent, ({ runs, subagents }) => {
      assert.lengthOf(runs, 1);
      assert.equal(subagents[0]?.status, "running");
    }),
    Story.advance("61 seconds"),
    Story.turnStarts(child, /Continue where you left off/),
    Story.emit(Provider.assistantMessage(child, "CHECKS_PASSED")),
    Story.emit(Provider.turnCompleted(child)),
    Story.turnStarts(parent, /CHECKS_PASSED/),
  );
});

it.effect("a parent hears the reason when the helper had all its tries", () => {
  const parent = Thread.ref("told-parent");
  const child = Thread.ref("told-child");
  return story("told")(
    Story.runningTurn(parent, "delegate work"),
    Story.when(Thread.delegate(parent, "run checks", { as: child, completionWake: "always" })),
    Story.turnStarts(child, /run checks/),
    Story.emit(Provider.turnCompleted(parent)),
    Story.emit(Provider.turnFailed(child, LOST)),
    ...TRIES.flatMap((wait) => [
      Story.advance(wait),
      Story.turnStarts(child, /Continue where you left off/),
      Story.emit(Provider.turnFailed(child, LOST)),
    ]),
    Story.turnStarts(parent, /Unable to connect to API/),
  );
});

it.effect("a message sent meanwhile starts at once and takes the place of the try", () => {
  const thread = Thread.ref("newer");
  return story("newer")(
    Story.runningTurn(thread, "refactor the parser"),
    Story.emit(Provider.turnFailed(thread, LOST)),
    Story.when(Thread.send(thread, "do something else")),
    Story.turnStarts(thread, /do something else/),
    Story.emit(Provider.turnCompleted(thread)),
    Story.advance("2 hours"),
    Story.runs(thread, ["failed", "completed"]),
  );
});

it.effect("a turn whose thread is stopped while it waits does not come back", () => {
  const thread = Thread.ref("ended");
  return story("ended")(
    Story.runningTurn(thread, "refactor the parser"),
    Story.emit(
      Provider.turnFailed(thread, {
        message: "Claude sent nothing for 10 minutes.",
        code: "claude_request_unanswered",
        class: "transport_error",
      }),
    ),
    Story.when(Thread.stop(thread)),
    Story.advance("2 hours"),
    Story.projection(thread, ({ runs }) => assert.lengthOf(runs, 1)),
  );
});

it.effect("a turn that a person stopped does not come back", () => {
  const thread = Thread.ref("stopped");
  return story("stopped")(
    Story.runningTurn(thread, "refactor the parser"),
    Story.when(Thread.stop(thread)),
    Story.turnInterrupts(thread),
    Story.advance("2 hours"),
    Story.runs(thread, ["interrupted"]),
  );
});

it.effect("a Claude that never came up gets the message with the next try", () => {
  const thread = Thread.ref("boot");
  const neverCameUp = {
    _tag: "ClaudeMcpRegistrationTimeoutError",
    message: `${CLAUDE_NEVER_CAME_UP}. Retry the turn.`,
  };
  return story("boot")(
    Story.when(Thread.create(thread), Thread.send(thread, "refactor the parser")),
    Story.call(Provider.startTurn, { threadId: thread, text: /refactor the parser/ }),
    Story.fail(Provider.startTurn, Provider.startError(neverCameUp)),
    Story.runs(thread, ["failed"]),
    Story.advance("61 seconds"),
    Story.turnStarts(thread, /refactor the parser/),
  );
});

it.effect.each([
  { name: "crash", message: "Claude Code exited with code 1.", code: "process_exited_nonzero" },
  { name: "refusal", message: "API Error: 400 invalid request", code: "api_error_400" },
])("a $name stays failed", ({ name, message, code }) => {
  const thread = Thread.ref(name);
  return story(name)(
    Story.runningTurn(thread, "refactor the parser"),
    Story.emit(Provider.turnFailed(thread, { message, code, class: "provider_error" })),
    Story.advance("2 hours"),
    Story.runs(thread, ["failed"]),
  );
});

it.effect("it stays failed when threads are not to go on by themselves", () => {
  const thread = Thread.ref("off");
  return story("off", false)(
    Story.runningTurn(thread, "refactor the parser"),
    Story.emit(Provider.turnFailed(thread, LOST)),
    Story.advance("2 hours"),
    Story.runs(thread, ["failed"]),
  );
});
