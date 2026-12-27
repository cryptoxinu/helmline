import { assert, it } from "@effect/vitest";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { Provider, Story, Thread } from "../../../../testkit/story/Story.ts";
import { NEVER_CAME_UP } from "./failure.ts";

const story = (name: string, continueThreadsAfterServerUpdate = true) =>
  Story.make({ name: `connection-${name}`, continueThreadsAfterServerUpdate });

const LOST = {
  message: "API Error: Unable to connect to API (ConnectionRefused)",
  code: "api_error",
};
const TRIES = ["1 minute", "5 minutes", "15 minutes", "1 hour", "3 hours"] as const;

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

it.effect("it tries five times and then stays failed, with the queue held", () => {
  const thread = Thread.ref("cap");
  return story("cap")(
    Story.runningTurn(thread, "refactor the parser"),
    Story.when(Thread.queue(thread, "then the docs")),
    Story.emit(Provider.turnFailed(thread, LOST)),
    ...TRIES.flatMap((wait) => [
      Story.advance(wait),
      Story.turnStarts(thread, /Continue where you left off/),
      Story.emit(Provider.turnFailed(thread, LOST)),
    ]),
    Story.advance("6 hours"),
    Story.runs(thread, ["failed", "queued:held", ...TRIES.map(() => "failed" as const)]),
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
    message: `${NEVER_CAME_UP}. Retry the turn.`,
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

it.effect("a try that a newer turn replaced does not hold back that turn's helper", () => {
  const parent = Thread.ref("replaced");
  const child = Thread.ref("replaced-child");
  return story("replaced")(
    Story.runningTurn(parent, "refactor the parser"),
    Story.emit(Provider.turnFailed(parent, LOST)),
    Story.when(Thread.send(parent, "check it instead")),
    Story.turnStarts(parent, /check it instead/),
    Story.when(Thread.delegate(parent, "run checks", { as: child, completionWake: "always" })),
    Story.turnStarts(child, /run checks/),
    Story.emit(Provider.turnCompleted(parent)),
    Story.emit(Provider.assistantMessage(child, "CHECKS_PASSED")),
    Story.emit(Provider.turnCompleted(child)),
    Story.turnStarts(parent, /CHECKS_PASSED/),
  );
});

it.effect("a message queued behind the turn runs once a try has ended well", () => {
  const thread = Thread.ref("queue");
  return story("queue")(
    Story.runningTurn(thread, "refactor the parser"),
    Story.when(Thread.queue(thread, "then the docs")),
    Story.emit(Provider.turnFailed(thread, LOST)),
    Story.runs(thread, ["failed", "queued"]),
    Story.advance("61 seconds"),
    Story.turnStarts(thread, /Continue where you left off/),
    Story.emit(Provider.turnCompleted(thread)),
    Story.turnStarts(thread, /then the docs/),
  );
});

it.effect("a message that the person's own Stop holds stays where it is", () => {
  const thread = Thread.ref("held");
  return story("held")(
    Story.runningTurn(thread, "refactor the parser"),
    Story.when(Thread.queue(thread, "then the docs")),
    Story.when(Thread.stop(thread)),
    Story.turnInterrupts(thread),
    Story.runs(thread, ["interrupted", "queued:held"]),
    // Another agent's message starts a turn without letting the queue go.
    Story.when(Thread.send(thread, "status?", { createdBy: "agent", creationSource: "mcp" })),
    Story.turnStarts(thread, /status\?/),
    Story.emit(Provider.turnFailed(thread, LOST)),
    Story.advance("61 seconds"),
    Story.turnStarts(thread, /Continue where you left off/),
    Story.emit(Provider.turnCompleted(thread)),
    Story.advance("2 hours"),
    Story.projection(thread, ({ runs }) => {
      const queued = runs.filter(({ status }) => status === "queued");
      assert.deepEqual(
        queued.map(({ queueHeld }) => queueHeld),
        [true],
      );
    }),
  );
});

it.effect("a Stop while the turn waits holds the queue", () => {
  const thread = Thread.ref("stop-queue");
  return story("stop-queue")(
    Story.runningTurn(thread, "refactor the parser"),
    Story.when(Thread.queue(thread, "then the docs")),
    Story.emit(Provider.turnFailed(thread, LOST)),
    Story.when(Thread.stop(thread)),
    Story.advance("2 hours"),
    Story.runs(thread, ["failed", "queued:held"]),
  );
});

it.effect("a try that is given up does not keep the queue waiting", () => {
  const thread = Thread.ref("given-up");
  const codex = { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" };
  const scenario = Story.make({
    name: "connection-given-up",
    providers: { claudeAgent: {}, codex: {} },
  });
  return scenario(
    Story.runningTurn(thread, "refactor the parser"),
    Story.when(Thread.queue(thread, "then the docs")),
    Story.emit(Provider.turnFailed(thread, LOST)),
    Story.when(Thread.switchProvider(thread, codex)),
    Story.runs(thread, ["failed", "queued"]),
    Story.advance("61 seconds"),
    Story.turnStarts(thread, /then the docs/, { provider: scenario.providers.codex }),
  );
});

it.effect("a parent hears at once when its helper is stopped while it waits", () => {
  const parent = Thread.ref("stopped-parent");
  const child = Thread.ref("stopped-child");
  return story("stopped-parent")(
    Story.runningTurn(parent, "delegate work"),
    Story.when(Thread.delegate(parent, "run checks", { as: child, completionWake: "always" })),
    Story.turnStarts(child, /run checks/),
    Story.emit(Provider.turnCompleted(parent)),
    Story.emit(Provider.turnFailed(child, LOST)),
    Story.when(Thread.stop(child)),
    Story.projection(parent, ({ subagents }) =>
      assert.include(["failed", "interrupted", "cancelled"], subagents[0]?.status),
    ),
    Story.turnStarts(parent, /run checks|Unable to connect/),
  );
});

it.effect("a parent hears at once when threads are not to go on by themselves", () => {
  const parent = Thread.ref("off-parent");
  const child = Thread.ref("off-child");
  return story("off-parent", false)(
    Story.runningTurn(parent, "delegate work"),
    Story.when(Thread.delegate(parent, "run checks", { as: child, completionWake: "always" })),
    Story.turnStarts(child, /run checks/),
    Story.emit(Provider.turnCompleted(parent)),
    Story.emit(Provider.turnFailed(child, LOST)),
    Story.turnStarts(parent, /Unable to connect to API/),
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
