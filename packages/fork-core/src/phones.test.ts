import { expect, it } from "vite-plus/test";
import { phoneChange, type PhoneEntry } from "./phones.ts";

const phone = (more: Partial<PhoneEntry> = {}): PhoneEntry => ({
  name: "Phone",
  token: "aa",
  app: "com.example.helmline",
  sandbox: false,
  results: true,
  card: null,
  ...more,
});
const other = phone({ token: "cc" });

it("a phone adds itself once and names only its own entry", () => {
  expect(phoneChange({ other }, "mine", phone())).toEqual({ mine: phone() });
  expect(phoneChange({ other, mine: phone() }, "mine", phone())).toBeNull();
  const withCard = phone({ card: "c1" });
  expect(phoneChange({ other, mine: phone() }, "mine", withCard)).toEqual({ mine: withCard });
  expect(phoneChange({ mine: withCard }, "mine", phone())).toEqual({ mine: phone() });
});

it("an app installed again takes the place it had under another id", () => {
  const before = phone();
  expect(phoneChange({ before }, "mine", phone())).toEqual({ before: null, mine: phone() });
  expect(phoneChange({ before, mine: phone() }, "mine", phone())).toEqual({ before: null });
});

it("a phone that wants no messages takes itself out", () => {
  expect(phoneChange({ other, mine: phone() }, "mine", null)).toEqual({ mine: null });
  expect(phoneChange({ other, mine: null }, "mine", null)).toBeNull();
  expect(phoneChange({ mine: null }, "mine", phone())).toEqual({ mine: phone() });
});
