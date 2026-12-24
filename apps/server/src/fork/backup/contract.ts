// Which copies of the database there should be. Pure: names and times come in, decisions come out.
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";

const DAY_MS = 24 * 60 * 60 * 1000;

const KEEP_DAILY = 3;
const KEEP_UPGRADES = 2;

/** The step from one database version to the next that a new build is about to take. */
export interface Upgrade {
  readonly from: number;
  readonly to: number;
}

export interface Copy {
  /** The name of its folder. */
  readonly name: string;
  readonly at: number;
  /** null for the daily copy. */
  readonly upgrade: Upgrade | null;
}

/** Readable, sorted by time, and allowed as a folder name: `2026-01-31T08-15-00Z-daily`. */
export function nameOf(at: number, upgrade: Upgrade | null): string {
  const time = DateTime.formatIso(DateTime.makeUnsafe(at)).slice(0, 19).replaceAll(":", "-");
  return `${time}Z-${upgrade === null ? "daily" : `upgrade-${upgrade.from}-${upgrade.to}`}`;
}

const NAME = /^(\d{4}-\d\d-\d\dT)(\d\d)-(\d\d)-(\d\d)Z-(?:daily|upgrade-(\d+)-(\d+))$/;

/** @returns the copies among `names`; a folder that is not ours is never touched */
export const readNames = (names: ReadonlyArray<string>): ReadonlyArray<Copy> =>
  names.flatMap((name) => {
    const [, day, hour, minute, second, from, to] = NAME.exec(name) ?? [];
    const time = DateTime.make(`${day}${hour}:${minute}:${second}Z`);
    if (Option.isNone(time)) return [];
    const upgrade = to === undefined ? null : { from: Number(from), to: Number(to) };
    return [{ name, at: DateTime.toEpochMillis(time.value), upgrade }];
  });

/** A copy from the future comes from a clock that was wrong, and proves nothing. */
export const isDailyDue = (copies: ReadonlyArray<Copy>, now: number): boolean =>
  !copies.some(({ upgrade, at }) => upgrade === null && at <= now && now - at < DAY_MS);

/** Newest first. One from the future comes from a clock that was wrong, so it goes before others. */
const byAge = (copies: ReadonlyArray<Copy>, now: number) => {
  const time = ({ at }: Copy) => (at > now ? 0 : at);
  return copies.toSorted((a, b) => time(b) - time(a));
};

/**
 * An upgrade that broke off is taken up at a later start, perhaps by a newer build, with the
 * database half changed. The copy from before the first attempt is the one to keep, so no other
 * joins it.
 */
export function isUpgradeDue(copies: ReadonlyArray<Copy>, upgrade: Upgrade, now: number): boolean {
  const last = byAge(copies, now).find((copy) => copy.upgrade !== null)?.upgrade;
  return !(last && last.from < upgrade.from && upgrade.from < last.to);
}

/** @returns the copies that newer ones replace; never `made`, the one that was just taken */
export function toRemove(copies: ReadonlyArray<Copy>, made: string, now: number) {
  const others = byAge(copies, now).filter(({ name }) => name !== made);
  const isUpgrade = readNames([made]).some(({ upgrade }) => upgrade !== null);
  const daily = others.filter(({ upgrade }) => upgrade === null);
  const upgrades = others.filter(({ upgrade }) => upgrade !== null);
  return [
    ...daily.slice(isUpgrade ? KEEP_DAILY : KEEP_DAILY - 1),
    ...upgrades.slice(isUpgrade ? KEEP_UPGRADES - 1 : KEEP_UPGRADES),
  ].map(({ name }) => name);
}
