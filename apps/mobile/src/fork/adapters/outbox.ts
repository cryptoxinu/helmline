// What becomes of messages that waited on the phone, for example without a connection.
import * as Dialog from "../../components/ui/Dialog";

export { dispatchModeNow } from "./dispatchMode";

// Loaded when it is needed: this file is read wherever messages are sent, the clipboard is not.
const copy = async (text: string) => (await import("expo-clipboard")).setStringAsync(text);

/** Its thread was deleted elsewhere while it waited. The text would be gone without a word. */
export function tellUnsendable(text: string): void {
  Dialog.alert("Your message was not sent", `Its thread was deleted. You wrote:\n\n${text}`, [
    { text: "Copy", onPress: () => void copy(text) },
    { text: "Close", style: "cancel" },
  ]);
}
