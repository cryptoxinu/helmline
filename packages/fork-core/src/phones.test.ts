import { expect, it } from "vite-plus/test";
import { type TellPhone, withPhone } from "./phones.ts";

const phone = (more: Partial<TellPhone> = {}): TellPhone => ({
  id: "mine",
  name: "Phone",
  token: "aa",
  app: "com.example.helmline",
  sandbox: false,
  results: true,
  ...more,
});
const other = phone({ id: "other" });

it("a phone adds itself once and changes only its own entry", () => {
  expect(withPhone([other], phone())).toEqual([other, phone()]);
  expect(withPhone([other, phone()], phone())).toBeNull();
  expect(withPhone([phone(), other], phone({ token: "bb" }))).toEqual([
    other,
    phone({ token: "bb" }),
  ]);
});

it("a phone that wants no messages takes itself out", () => {
  expect(withPhone([other, phone()], { id: "mine" })).toEqual([other]);
  expect(withPhone([other], { id: "mine" })).toBeNull();
});
