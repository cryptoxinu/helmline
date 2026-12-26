import * as Cause from "effect/Cause";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { describe, expect, it } from "vite-plus/test";

import { failureInWords } from "./failures";

describe("what a person hears about something they did", () => {
  it("is nothing when it worked", () => {
    expect(failureInWords(AsyncResult.success(1))).toBeNull();
  });

  it("is that nobody knows when the connection dropped before the answer", () => {
    const words = failureInWords(AsyncResult.failure(Cause.interrupt(1)));
    expect(words?.title).toBe("Your Mac may not have got that");
  });

  it("is the reason when their Mac refused it", () => {
    const words = failureInWords(AsyncResult.failure(Cause.fail(new Error("Already answered"))));
    expect(words?.title).toBe("That did not reach your thread");
    expect(words?.body).toContain("Already answered");
  });
});
