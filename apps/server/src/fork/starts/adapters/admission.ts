// Upstream lets a helper wait for its account's reset, days if need be, and shows only "Starting".
// Here the wait ends: the helper starts, and an account that is really out says so itself.
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Scope from "effect/Scope";
import type * as DelegateLaunches from "../../../orchestration-v2/DelegateLaunches.ts";
import { LIMITED_WAIT_MS, LONGEST_WAIT_MS } from "../contract.ts";

type Launches = DelegateLaunches.DelegateLaunches["Service"];

const LOOK_EVERY_MS = 15 * 1000;

/** Ends when the account has been out for a while, or when the wait is long in any case. */
const patience = Effect.fnUntraced(function* (
  { quotaBlocks }: Launches,
  [instanceId, , , , model]: Parameters<Launches["acquire"]>,
) {
  let limitedMs = 0;
  for (let waitedMs = 0; waitedMs < LONGEST_WAIT_MS; waitedMs += LOOK_EVERY_MS) {
    yield* Effect.sleep(LOOK_EVERY_MS);
    const isLimited = (yield* quotaBlocks).some(
      ([id, blocked]) => id === instanceId && (blocked === null || blocked === model),
    );
    limitedMs = isLimited ? limitedMs + LOOK_EVERY_MS : 0;
    if (limitedMs >= LIMITED_WAIT_MS) return;
  }
});

/** Upstream's `acquire`, which gives up its place in the row when the wait gets too long. */
export const acquireInTime = Effect.fnUntraced(function* (
  launches: Launches,
  ...request: Parameters<Launches["acquire"]>
) {
  const [instanceId, parent, attemptId, slot, model, checkout] = request;
  const place = yield* Scope.fork(yield* Effect.scope);
  const { setResendWaiting } = slot;
  let isMarkedWaiting = false;
  let isWaitOver = false;
  const marked: DelegateLaunches.LaunchSlot =
    setResendWaiting === undefined
      ? slot
      : {
          ...slot,
          setResendWaiting: (waiting) =>
            Effect.tap(setResendWaiting(waiting), () =>
              Effect.sync(() => {
                isMarkedWaiting = waiting;
              }),
            ),
        };

  const inTime = Effect.fnUntraced(function* <A, E, R>(wait: Effect.Effect<A, E, R>) {
    const granted = yield* Effect.raceFirst(
      Effect.asSome(wait),
      Effect.as(patience(launches, request), Option.none<A>()),
    );
    if (Option.isNone(granted)) {
      isWaitOver = true;
      yield* Scope.close(place, Exit.void);
      if (isMarkedWaiting && setResendWaiting) yield* setResendWaiting(false);
      yield* Effect.logInfo("a helper starts without waiting for its account any longer", {
        instanceId,
        attemptId,
      });
    }
    return granted;
  });

  const granted = yield* inTime(
    launches
      .acquire(instanceId, parent, attemptId, marked, model, checkout)
      .pipe(Scope.provide(place)),
  );
  if (Option.isNone(granted)) return { valid: Effect.succeed(true), retry: Effect.void };
  const { valid, retry } = granted.value;
  return {
    valid: Effect.suspend(() => (isWaitOver ? Effect.succeed(true) : valid)),
    retry: Effect.asVoid(inTime(retry)),
  };
});
