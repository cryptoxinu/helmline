import { expect, it } from "vite-plus/test";
import { steerText } from "./steer.ts";

it("says that the message adds to the task, and leaves the message as it is", () => {
  const text = steerText("Also check the login page");
  expect(text).toMatch(/^\[Helmline: .*does not replace it.*\]\n\nAlso check the login page$/s);
});

it.each(["/opt/notes.md is the file", "$5 is the limit"])("explains %j too", (text) =>
  expect(steerText(text)).not.toBe(text),
);

it.each(["/compact", "  /review the diff", "$deploy to staging", "€deploy", ""])(
  "puts nothing before %j",
  (text) => expect(steerText(text)).toBe(text),
);

it("leaves the reports of helpers and background commands as they are", () => {
  expect(steerText("Done", { delegatedCompletion: {} })).toBe("Done");
  expect(steerText("Done", { notification: {} })).toBe("Done");
});
