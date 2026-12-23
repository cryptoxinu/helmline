import { Cause } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vite-plus/test";

import { failureInWords } from "./failures";

describe("what a person hears about something they did", () => {
  it("is nothing when it worked or was called off", () => {
    expect(failureInWords(AsyncResult.success(1))).toBeNull();
    expect(failureInWords(AsyncResult.failure(Cause.interrupt(1)))).toBeNull();
  });

  it("is the reason when their Mac refused it", () => {
    const words = failureInWords(AsyncResult.failure(Cause.fail(new Error("Already answered"))));
    expect(words?.title).toBe("That did not reach your thread");
    expect(words?.body).toContain("Already answered");
  });
});
