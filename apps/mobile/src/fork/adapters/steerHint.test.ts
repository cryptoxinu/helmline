import { expect, it } from "vite-plus/test";
import { steerInWords } from "./steerHint";

it("does not call Steer an interruption, and leaves every other text alone", () => {
  expect(steerInWords("Interrupt what the agent is doing")).toBe("Joins the work under way");
  expect(steerInWords("Run after the current turn")).toBe("Run after the current turn");
  expect(steerInWords("Unterbricht den Agenten")).toBe("Unterbricht den Agenten");
});
