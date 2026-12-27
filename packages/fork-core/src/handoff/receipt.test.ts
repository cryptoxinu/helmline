import { expect, it } from "vite-plus/test";
import { handoffPreview, receiptFor } from "./receipt.ts";

it("distinguishes a future switch from a provider receipt", () => {
  expect(handoffPreview("Context handoff pending")).toBe("Handoff on next message");
  const read = receiptFor("switch");
  expect(read(null)).toBeUndefined();
  expect(
    read({ contextHandoffs: [{ id: "other", status: "ready", delivery: { status: "inline" } }] }),
  ).toBeUndefined();
  const label = (status: string, omittedCount?: number) =>
    read({
      contextHandoffs: [{ id: "switch", status: "ready", delivery: { status, omittedCount } }],
    });
  expect(label("pending")).toBe("Handoff unconfirmed");
  expect(label("inline", 1)).toBe("Context sent · 1 item omitted");
  expect(label("injected", 0)).toBe("Context inserted");
  expect(label("inline", 17)).toBe("Context sent · 17 items omitted");
  expect(label("future")).toBeUndefined();
});

it("does not present failure or supersession as acceptance", () => {
  const read = receiptFor("switch");
  for (const status of ["failed", "superseded"]) {
    expect(
      read({ contextHandoffs: [{ id: "switch", status, delivery: { status: "inline" } }] }),
    ).toBe("Handoff " + status);
  }
});
