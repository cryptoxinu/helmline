import * as Dialog from "../../components/ui/Dialog";

/** A short message with an OK button. */
export const say = (title: string, body: string): void => Dialog.alert(title, body);
