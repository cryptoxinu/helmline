// Upstream keeps every helper of an account back until its allowance is reset, days if need be, and
// shows only "Starting". Here such a hold ends after a while, as if the reset had come: upstream lets
// one helper ask, and an account that is really out says so itself and is held again.
import { LIMITED_WAIT_MS } from "../contract.ts";

/** What we need of an account in upstream's `DelegateLaunches`. */
interface Held<Job> {
  quota?: object;
  readonly modelResets: { readonly clear: () => void };
  readonly pending: Iterable<Job>;
}

const heldSince = new WeakMap<object, number>();

/** @returns when to look again; `now` when the hold just ended, and Infinity when nobody waits for one */
export function endLongHold<Job extends object>(
  account: Held<Job>,
  now: number,
  isHeld: (job: Job) => boolean,
): number {
  let lookAt = Infinity;
  for (const job of account.pending) {
    if (!isHeld(job)) continue;
    const since = heldSince.get(job) ?? now;
    heldSince.set(job, since);
    lookAt = Math.min(lookAt, Math.max(now, since + LIMITED_WAIT_MS));
  }
  if (lookAt > now) return lookAt;
  delete account.quota;
  account.modelResets.clear();
  return now;
}
