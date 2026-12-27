// Which failures mean that the network cut a turn off, in each provider's own codes and words.
import { PROVIDER_PROCESS_EXIT_CODES } from "@t3tools/provider-core/server/failure";

/** Upstream's wording for a Claude that never came up; a test keeps it the same as upstream's. */
export const NEVER_CAME_UP = "Claude timed out while starting up";

export interface Failure {
  readonly class: string;
  readonly code?: string | null | undefined;
  readonly message: string;
}

/** The agent's program ended by itself, or the provider refused the account: no network trouble. */
const OTHER_CODES = new Set([...PROVIDER_PROCESS_EXIT_CODES, "api_error_429"]);

/** What the providers call a request that got no answer. */
const LOST_CODES = new Set([
  "claude_request_unanswered",
  "httpConnectionFailed",
  "responseStreamConnectionFailed",
  "responseStreamDisconnected",
  "NETWORK_ERROR",
  "STREAM_IDLE_TIMEOUT",
  "provider.connection_error",
]);

/** The same in words, where there is no such code. */
const NO_ANSWER =
  /\b(?:connect|connection|network|socket|timed out|fetch failed|ECONN[A-Z]+|ENOTFOUND|EAI_AGAIN|ETIMEDOUT)\b/iu;

export function isLostConnection(failure: Failure | null | undefined): boolean {
  if (failure == null || OTHER_CODES.has(failure.code ?? "")) return false;
  if (failure.message.startsWith(NEVER_CAME_UP)) return true;
  // Upstream says `transport_error` of a program that crashed too, so the class alone proves nothing.
  // Claude gives a status whenever the API answered, and then the code carries it.
  const mayBeLost =
    failure.class === "transport_error" ||
    (failure.class === "provider_error" && failure.code === "api_error");
  return mayBeLost && (LOST_CODES.has(failure.code ?? "") || NO_ANSWER.test(failure.message));
}
