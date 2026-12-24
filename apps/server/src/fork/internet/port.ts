// What opening this Mac to the internet needs from outside. `adapters/` answers.
import type * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { DoorState, InternetAccess } from "@t3tools/fork-core/internet";

/** The settings or Tailscale could not be read or changed. */
export class InternetError extends Schema.TaggedError<InternetError>()("InternetError", {
  cause: Schema.Defect(),
}) {}

export interface Door {
  /** The internet reaches this app right now. */
  readonly isOpen: boolean;
  /** Why it must not be opened, or must be closed. */
  readonly blockedBy: Exclude<DoorState, "closed" | "open" | "failed"> | null;
}

export interface InternetPort {
  /** What the person asked for, and what this Mac last answered. */
  readonly access: Effect.Effect<InternetAccess, InternetError>;
  readonly save: (change: Partial<InternetAccess>) => Effect.Effect<void, InternetError>;
  readonly door: Effect.Effect<Door, InternetError>;
  readonly open: Effect.Effect<void, InternetError>;
  /** Tailscale itself keeps working; only the internet is shut out. */
  readonly close: Effect.Effect<void, InternetError>;
}

/** Who a request is from, and what a stranger may ask for. */
export interface Guard {
  readonly isFromInternet: (
    headers: Readonly<Record<string, string | undefined>>,
    isOpen: boolean,
  ) => boolean;
  readonly isForPairedPhones: (method: string, url: string) => boolean;
  readonly mayBeSigned: (headers: Readonly<Record<string, string | undefined>>) => boolean;
}
