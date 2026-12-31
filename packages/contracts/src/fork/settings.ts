// The shapes of our own settings, which `../settings.ts` lists beside upstream's.
import * as Schema from "effect/Schema";

/**
 * The phones that a Mac tells when a thread needs its person, by their id; see `fork/push` in the
 * server. A patch names only the phones it changes, and null is one that left.
 */
export const PhonesToTell = Schema.Record(
  Schema.String,
  Schema.NullOr(
    Schema.Struct({
      name: Schema.String,
      token: Schema.String,
      app: Schema.String,
      sandbox: Schema.Boolean,
      results: Schema.Boolean,
      card: Schema.NullOr(Schema.String),
      session: Schema.optionalKey(Schema.String),
    }),
  ),
);

/** Whether the internet reaches this Mac; see `fork/internet` in the server, which alone writes it. */
export const InternetDoor = Schema.Literals([
  "closed",
  "open",
  "noTailscale",
  "notAllowed",
  "otherPort",
  "shared",
  "failed",
]);
