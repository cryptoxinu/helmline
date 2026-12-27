// Which failures mean that the network cut a turn off, in each provider's own codes and words.

/** Upstream's wording for a Claude that never came up; our rule makes upstream write it from here. */
export const CLAUDE_NEVER_CAME_UP = "Claude timed out while starting up";

export interface Failure {
  readonly class: string;
  readonly code?: string | null | undefined;
  readonly message: string;
}

/** The agent's program ended by itself, or the provider refused the account: no network trouble. */
const OTHER_CODES = new Set([
  "process_killed_by_signal",
  "process_exited_nonzero",
  "process_exited",
  "api_error_429",
]);

/** How Claude Code words a request that got no answer at all. */
const NO_ANSWER =
  /\b(?:connect|connection|network|socket|timed out|fetch failed|ECONN[A-Z]+|ENOTFOUND|EAI_AGAIN|ETIMEDOUT)\b/iu;

export function isLostConnection(failure: Failure | null | undefined): boolean {
  if (failure == null || OTHER_CODES.has(failure.code ?? "")) return false;
  if (failure.class === "transport_error") return true;
  if (failure.message.startsWith(CLAUDE_NEVER_CAME_UP)) return true;
  // Claude gives a status whenever the API answered, and then the code carries it.
  return (
    failure.class === "provider_error" &&
    failure.code === "api_error" &&
    NO_ANSWER.test(failure.message)
  );
}
