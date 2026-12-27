// Which signed-in phone an entry in `phonesToTell` belongs to.
import type { AuthSessionId } from "@t3tools/contracts/baseSchemas";
import type { ServerSettingsPatch } from "@t3tools/contracts/settings";

interface Session {
  readonly sessionId: AuthSessionId;
  readonly proofKeyThumbprint?: string | null;
}

/** A phone's own key stays the same when it gets a new session. */
export const nameOf = ({ sessionId, proofKeyThumbprint }: Session): string =>
  proofKeyThumbprint ?? sessionId;

/** The entries as the server keeps them: with who wrote them, which no phone says for itself. */
export function phonesFrom(patch: ServerSettingsPatch, session: Session): ServerSettingsPatch {
  if (patch.phonesToTell === undefined) return patch;
  const entries = Object.entries(patch.phonesToTell).map(
    ([id, phone]) => [id, phone && { ...phone, session: nameOf(session) }] as const,
  );
  return { ...patch, phonesToTell: Object.fromEntries(entries) };
}
