import { expect, it } from "vite-plus/test";
import { askOf, type Thread } from "./threads.ts";

// A built plan and the versions before it stay open on the server.
const thread = (interactionMode: "plan" | "default") =>
  ({ interactionMode, hasActionableProposedPlan: true, runtime: null }) as unknown as Thread;

it("asks for a look at the plan only while the thread plans", () => {
  expect(askOf(thread("plan"))).toBe("plan");
  expect(askOf(thread("default"))).toBeNull();
});
