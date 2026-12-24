import { expect, it } from "vite-plus/test";
import { insteadOfApproval } from "./approvalHint";

it("shortens upstream's English and keeps every translation", () => {
  expect(insteadOfApproval("Send feedback to decline this request")).toBe(
    "Or say what to do instead",
  );
  expect(insteadOfApproval("Rückmeldung senden, um abzulehnen")).toBe(
    "Rückmeldung senden, um abzulehnen",
  );
});
