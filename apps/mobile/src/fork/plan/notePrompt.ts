// "Add a Note…": the phone's own prompt, which belongs to no part of the screen and stays open when the bar is gone.
import { useEffect, useRef, useState } from "react";

import type { Builders } from "../adapters/plan";

/** What Build does at this moment. */
export interface Offer {
  readonly planId: string;
  readonly builders: Builders;
  readonly canBuild: boolean;
  readonly label: string;
  readonly onBuild: (note?: string) => void;
}

interface Phone {
  readonly ask: (prompt: {
    readonly title: string;
    readonly message: string;
    readonly initialValue: string;
    readonly confirmText: string;
    readonly onConfirm: (written: string) => void;
  }) => unknown;
  readonly say: (title: string, body: string) => void;
}

/** By id, as two accounts can have a model of the same name. */
function isSame(shown: Offer, now: Offer): boolean {
  const [before, after] = [shown.builders.usual, now.builders.usual];
  return (
    now.canBuild &&
    now.planId === shown.planId &&
    after.key === before.key &&
    after.asked === before.asked
  );
}

/** Opens the prompt. Its answer builds only what was offered when it opened, while that is still offered. */
export function useNotePrompt(offer: Offer, { ask, say }: Phone): () => void {
  // What was written for a building that did not start.
  const [note, setNote] = useState("");
  const latest = useRef<Offer | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the phone's own prompt answers later, also after this is gone.
  useEffect(() => {
    latest.current = offer;
    return () => {
      latest.current = null;
    };
  });
  return () => {
    ask({
      title: "Note for the builder",
      message: "Anything to keep in mind, such as “use a crew”.",
      initialValue: note,
      confirmText: offer.label,
      onConfirm: (written) => {
        setNote(written);
        const now = latest.current;
        if (now !== null && isSame(offer, now)) now.onBuild(written);
        else
          say(
            "The plan is not being built",
            now === null
              ? "The thread went on while you wrote. Your note was not sent."
              : "Something changed while you wrote. Your note is kept.",
          );
      },
    });
  };
}
