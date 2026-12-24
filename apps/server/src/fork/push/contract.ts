// When a phone buzzes, and what it then says.

/** A phone that asked to be told. It keeps itself current in the settings of each Mac. */
export interface Phone {
  readonly id: string;
  readonly name: string;
  /** Where Apple finds the app on that phone. Useless without this Mac's Apple key. */
  readonly token: string;
  /** The app's bundle id. */
  readonly app: string;
  /** Installed from Xcode, which Apple serves from another address. */
  readonly sandbox: boolean;
  /** Also when a thread finishes, not only when it needs the person. */
  readonly results: boolean;
  /** Where Apple finds this Mac's card on the phone's Lock Screen, while there is one. */
  readonly card: string | null;
}

export type Kind = "permission" | "question" | "failed" | "finished";

/** Something in a thread that a person would want to know. */
export interface Moment {
  /** One question, one result: the same id never buzzes twice. */
  readonly id: string;
  readonly kind: Kind;
  readonly threadId: string;
  readonly title: string;
}

export interface Note {
  /** The moment it is about. */
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly threadId: string;
}

const WORDS: Readonly<Record<Kind, string>> = {
  permission: "Needs your permission",
  question: "Has a question for you",
  failed: "Stopped with an error",
  finished: "Finished",
};

/** Answers are wanted now; a result may still turn out to be a pause between two steps. */
export const isResult = ({ kind }: Moment): boolean => kind === "failed" || kind === "finished";

export const wants = (phone: Phone, moment: Moment): boolean =>
  phone.results || moment.kind !== "finished";

export const noteFor = ({ id, kind, threadId, title }: Moment): Note => ({
  id,
  title,
  body: WORDS[kind],
  threadId,
});
