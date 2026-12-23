// What a person does to a thread, with a word when it did not reach their Mac.
import type { AtomCommand, AtomCommandResult } from "@t3tools/client-runtime/state/runtime";

import * as Dialog from "../../components/ui/Dialog";
import { useAtomCommand } from "../../state/use-atom-command";
import { failureInWords } from "./failures";

/** Upstream only logs when an approval, an answer or Stop is lost on the way. */
export function useToldCommand<A, E, W>(command: AtomCommand<W, A, E>, label: string) {
  const run = useAtomCommand(command, label);
  return async (value: W): Promise<AtomCommandResult<A, E>> => {
    const result = await run(value);
    const words = failureInWords(result);
    if (words !== null) Dialog.alert(words.title, words.body);
    return result;
  };
}
