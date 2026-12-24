// What went wrong with something a person did to a thread, in words.
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandOutcomeUnknown,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";

/**
 * A reply that was lost with the connection counts as interrupted, and nothing else interrupts what
 * these commands do: they have no way to be called off.
 * @returns what to say, or null when it worked
 */
export function failureInWords(
  result: AtomCommandResult<unknown, unknown>,
): { readonly title: string; readonly body: string } | null {
  if (result._tag !== "Failure") return null;
  if (isAtomCommandOutcomeUnknown(result)) {
    return {
      title: "Your Mac may not have got that",
      body: "The connection dropped. When it is back, look at the thread and do it again if nothing changed.",
    };
  }
  const reason = errorDisplayMessage(squashAtomCommandFailure(result));
  return { title: "That did not reach your thread", body: reason ?? "Try again in a moment." };
}
