// What went wrong with something a person did to a thread, in words.
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  isAtomCommandOutcomeUnknown,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";

/** @returns what to say, or null when it worked or was called off */
export function failureInWords(
  result: AtomCommandResult<unknown, unknown>,
): { readonly title: string; readonly body: string } | null {
  if (result._tag !== "Failure" || isAtomCommandInterrupted(result)) return null;
  if (isAtomCommandOutcomeUnknown(result)) {
    return {
      title: "Your Mac may not have got that",
      body: "The connection dropped. When it is back, look at the thread and do it again if nothing changed.",
    };
  }
  const reason = errorDisplayMessage(squashAtomCommandFailure(result));
  return { title: "That did not reach your thread", body: reason ?? "Try again in a moment." };
}
