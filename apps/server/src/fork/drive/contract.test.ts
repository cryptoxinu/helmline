import { assert, it } from "@effect/vitest";
import { drivesOf, noticeOf } from "./contract.ts";

it("other drives are known by their path, each once", () => {
  assert.deepStrictEqual(
    drivesOf([
      "/Volumes/Work/app",
      "/Volumes/Work",
      "/Volumes/Two words/x",
      "/srv/app",
      "/Volumesque/x",
      "/mnt/data/app",
      "/media/ada/stick/app",
      "/run/media/ada/stick/app",
      "",
      "C:\\code",
    ]),
    [
      "/Volumes/Work",
      "/Volumes/Two words",
      "/mnt/data",
      "/media/ada/stick",
      "/run/media/ada/stick",
    ],
  );
});

it("a person reads the drive's name and how long it was away", () => {
  const minute = 60_000;
  const watched = { askedAt: 0, misses: 0, frozenSince: null, back: { at: 0, after: 71 * minute } };
  assert.deepStrictEqual(noticeOf("/Volumes/Work", watched, minute), {
    id: "drive /Volumes/Work back 0",
    title: "The drive “Work” is back",
    body: "It did not answer for 71 minutes.",
  });
  assert.isNull(noticeOf("/Volumes/Work", watched, 11 * minute));
});
