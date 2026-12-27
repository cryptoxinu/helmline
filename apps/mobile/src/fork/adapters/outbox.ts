// What becomes of messages that waited on the phone, for example without a connection.
import { threadRuntimeIsActive } from "@t3tools/client-runtime/state/models";

import * as Dialog from "../../components/ui/Dialog";
import { appAtomRegistry } from "../../state/atom-registry";
import type { QueuedThreadMessage } from "../../state/thread-outbox-model";
import { environmentThreadShells } from "../../state/threads";
import { modeFor } from "./followUp";

// Loaded when it is needed: this file is read wherever messages are sent, the clipboard is not.
const copy = async (text: string) => (await import("expo-clipboard")).setStringAsync(text);

/** Its thread was deleted elsewhere while it waited. The text would be gone without a word. */
export function tellUnsendable(text: string): void {
  Dialog.alert("Your message was not sent", `Its thread was deleted. You wrote:\n\n${text}`, [
    { text: "Copy", onPress: () => void copy(text) },
    { text: "Close", style: "cancel" },
  ]);
}

/** Asked when it leaves, after its attachments: the turn may have ended while they uploaded. */
export function modeNow(message: QueuedThreadMessage) {
  if (message.steerRunId === undefined) return modeFor(message, null);
  const runtime = appAtomRegistry
    .get(environmentThreadShells.threadShellsAtom)
    .find(
      ({ environmentId, id }) => environmentId === message.environmentId && id === message.threadId,
    )?.runtime;
  return modeFor(message, threadRuntimeIsActive(runtime) ? (runtime?.activeRunId ?? null) : null);
}
