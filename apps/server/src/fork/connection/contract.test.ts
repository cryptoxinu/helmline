import { assert, describe, it } from "@effect/vitest";
import { waitBeforeNext, WAITS_MS } from "./contract.ts";

describe("waitBeforeNext", () => {
  const chain = (...statuses: ReadonlyArray<string>) =>
    statuses.map((status, at) => ({
      id: `${at}`,
      status,
      restartContinuationOfRunId: at === 0 ? undefined : `${at - 1}`,
    }));
  const waitAfter = (...statuses: ReadonlyArray<string>) => {
    const turns = chain(...statuses);
    return waitBeforeNext(turns.at(-1)!, turns);
  };

  it("waits longer each time and then stops", () => {
    const failed = (count: number) => waitAfter(...Array.from({ length: count }, () => "failed"));
    assert.deepEqual([1, 2, 3, 4, 5].map(failed), [...WAITS_MS]);
    assert.isUndefined(failed(6));
    assert.isUndefined(failed(50));
  });

  it("does not count a restart, or a turn that ended well, as a try", () => {
    assert.equal(waitAfter("failed", "cancelled", "failed"), WAITS_MS[0]);
    assert.equal(waitAfter("failed", "completed", "failed"), WAITS_MS[0]);
  });
});
