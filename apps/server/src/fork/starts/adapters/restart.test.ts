import { it } from "@effect/vitest";
import { Provider, Story, Thread } from "../../../../testkit/story/Story.ts";

const story = Story.make({ name: "starts-restart", continueThreadsAfterServerUpdate: true });

it.effect("a restart does not leave a parent's follow-up behind in the helper's queue", () => {
  const parent = Thread.ref("restart-parent");
  const child = Thread.ref("restart-child");
  return story(
    Story.runningTurn(parent, "delegate work"),
    Story.when(Thread.delegate(parent, "run checks", { as: child, completionWake: "always" })),
    Story.turnStarts(child, /run checks/),
    Story.emit(
      Provider.backgroundTasks(child, [{ taskId: "build", kind: "command", awaited: true }]),
    ),
    Story.emit(Provider.turnCompleted(child)),
    // This one never starts, so the restart cancels it. The next waits behind it.
    Story.when(Thread.send(child, "never starts")),
    Story.call(Provider.startTurn, { threadId: child, text: /never starts/ }),
    Story.when(Thread.queue(child, "follow-up", { createdBy: "agent" })),
    Story.advance("5 minutes"),
    Story.reconcile("startup"),
    Story.turnStarts(child),
    Story.emit(Provider.turnCompleted(child)),
    Story.turnStarts(child, /follow-up/),
    Story.turnStarts(parent),
  );
});
