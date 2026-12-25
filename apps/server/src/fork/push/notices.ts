// What other parts of the app want a person to know, among what the threads say.
import * as Effect from "effect/Effect";
import type { Notice } from "./contract.ts";
import type { PushPort } from "./port.ts";

const idsOf = (notices: ReadonlyArray<Notice>) => notices.map(({ id }) => id).join("\n");

/** @param notices those that count now */
export function withNotices(port: PushPort, notices: () => ReadonlyArray<Notice>): PushPort {
  // Those that were handed over, not only announced: a look that fails in between is made again.
  let seen = "";
  return {
    ...port,
    makeTakeChange: () =>
      Effect.map(port.makeTakeChange(), (hasChanged) => hasChanged || idsOf(notices()) !== seen),
    moments: Effect.map(port.moments, (moments) => {
      const now = notices();
      seen = idsOf(now);
      return [...moments, ...now.map((notice) => ({ ...notice, kind: "notice" as const }))];
    }),
  };
}
