// Whether a Mac answers from the internet, for how long, and what its switch says.
import { clockTime } from "./threads.ts";

/** What the Mac made of the wish. Each reason why it cannot has words of its own. */
export const DOOR_STATES = [
  "closed",
  "open",
  "noTailscale",
  "notAllowed",
  "otherPort",
  "shared",
  "failed",
] as const;
export type DoorState = (typeof DOOR_STATES)[number];

export interface InternetAccess {
  /** Epoch milliseconds when it turns itself off; null while it is off. */
  readonly until: number | null;
  readonly state: DoorState;
}

const HOUR = 3_600_000;

/** No Mac stays open longer than this after the last time somebody said so. */
export const LONGEST_MS = 7 * 24 * HOUR;

export const DURATIONS = [
  { id: "1", label: "1 hour from now", ms: HOUR },
  { id: "8", label: "8 hours from now", ms: 8 * HOUR },
  { id: "24", label: "1 day from now", ms: 24 * HOUR },
  { id: "168", label: "1 week from now", ms: LONGEST_MS },
] as const;

export const USUAL_MS = 8 * HOUR;

/** @param chosen the id of one of the durations */
export const lengthOf = (chosen: string): number =>
  DURATIONS.find(({ id }) => id === chosen)?.ms ?? USUAL_MS;

export const isWanted = ({ until }: Pick<InternetAccess, "until">, now: number): boolean =>
  until !== null && until > now;

const TROUBLE: Readonly<Record<Exclude<DoorState, "closed" | "open">, string>> = {
  noTailscale: "Tailscale is not running on that Mac, or Tailscale HTTPS is off in its settings.",
  notAllowed: "Your Tailscale account does not allow Funnel for that Mac yet.",
  otherPort: "Funnel needs Tailscale HTTPS on port 443, 8443 or 10000.",
  shared: "Another app on that Mac uses the same Tailscale address, so it stays closed.",
  failed: "Tailscale did not open it. Your Mac keeps trying.",
};

/** The Mac refuses every request from the internet from the moment the switch is off. */
const STILL_OPEN =
  "Off, but Tailscale has not confirmed it. Your Mac answers nobody from the internet and keeps trying.";

/** Nearly a week away, the day of the week alone could also mean today. */
function untilWhen(until: number, now: number): string {
  if (until - now < 6 * 24 * HOUR) return clockTime(until, now);
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(until);
}

/** What the switch says below its name. */
export function doorInWords(access: InternetAccess, now: number): string {
  const { until, state } = access;
  if (until === null || until <= now)
    return state === "failed" ? STILL_OPEN : "Off. Needs the Tailscale app.";
  if (state === "open") return `On until ${untilWhen(until, now)}`;
  return state === "closed" ? "Opening…" : TROUBLE[state];
}

/** The address Tailscale gives a Mac is the same inside Tailscale and on the internet. */
export function isTailscaleAddress(address: string | undefined): boolean {
  if (address === undefined || !URL.canParse(address)) return false;
  const { protocol, hostname } = new URL(address);
  return protocol === "https:" && hostname.endsWith(".ts.net");
}
