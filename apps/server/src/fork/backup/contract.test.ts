import { assert, it } from "@effect/vitest";
import { isDailyDue, isUpgradeDue, nameOf, readNames, toRemove } from "./contract.ts";

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 0, 31, 8, 15);
const daily = (hoursAgo: number) => nameOf(NOW - hoursAgo * HOUR, null);

it("a name says when and why, and reads back the same", () => {
  assert.strictEqual(nameOf(NOW, null), "2026-01-31T08-15-00Z-daily");
  const upgrade = { from: 164, to: 170 };
  const name = nameOf(NOW, upgrade);
  assert.strictEqual(name, "2026-01-31T08-15-00Z-upgrade-164-170");
  assert.deepEqual(readNames([name]), [{ name, at: NOW, upgrade }]);
});

it("a folder that is not ours is not a copy", () => {
  assert.deepEqual(
    readNames(["partial", ".DS_Store", "my notes", "2026-99-99T99-99-99Z-daily"]),
    [],
  );
});

it("one daily copy a day, whatever upgrades were copied", () => {
  assert.isTrue(isDailyDue([], NOW));
  assert.isFalse(isDailyDue(readNames([daily(23)]), NOW));
  assert.isTrue(isDailyDue(readNames([daily(25)]), NOW));
  assert.isTrue(isDailyDue(readNames([nameOf(NOW, { from: 1, to: 2 })]), NOW));
  // From a clock that ran ahead.
  assert.isTrue(isDailyDue(readNames([daily(-500)]), NOW));
});

const before = (hoursAgo: number, from: number, to: number) =>
  nameOf(NOW - hoursAgo * HOUR, { from, to });

it("an upgrade that broke off does not replace the copy from before it began", () => {
  const copies = readNames([before(1, 164, 170)]);
  assert.isFalse(isUpgradeDue(copies, { from: 167, to: 170 }, NOW));
  // Taken up by a build that is newer still.
  assert.isFalse(isUpgradeDue(copies, { from: 167, to: 172 }, NOW));
  // Gone back to the old copy, and on again; and an upgrade after one that worked.
  assert.isTrue(isUpgradeDue(copies, { from: 164, to: 170 }, NOW));
  assert.isTrue(isUpgradeDue(copies, { from: 170, to: 175 }, NOW));
});

it("copies again when a build in between was used after going back", () => {
  const copies = readNames([before(500, 164, 170), before(400, 164, 167)]);
  assert.isTrue(isUpgradeDue(copies, { from: 167, to: 170 }, NOW));
});

it("keeps three daily copies and two from before upgrades", () => {
  const made = daily(0);
  const upgrades = [before(30, 1, 2), before(20, 2, 3), before(10, 3, 4)];
  const names = [...upgrades, daily(72), daily(48), daily(24), made];
  assert.deepEqual(toRemove(readNames(names), made, NOW), [daily(72), upgrades[0]!]);
});

it("never removes the copy just made, and first those from a clock that ran ahead", () => {
  const late = [before(-900, 1, 2), before(-800, 2, 3)];
  const made = before(0, 3, 4);
  assert.deepEqual(toRemove(readNames([...late, made]), made, NOW), [late[1]!]);
  const ahead = [daily(-900), daily(-800), daily(-700)];
  const names = [daily(24), daily(0), ...ahead];
  assert.deepEqual(toRemove(readNames(names), daily(0), NOW), ahead.slice(1));
});
