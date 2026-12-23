// The phones that a Mac tells, by their id. Each phone changes only its own entry in the settings
// of every Mac, so two of them never undo each other.

export interface PhoneEntry {
  readonly name: string;
  readonly token: string;
  readonly app: string;
  readonly sandbox: boolean;
  readonly results: boolean;
  /** Where Apple finds this Mac's card on the phone's Lock Screen, while there is one. */
  readonly card: string | null;
}

/** Null is a phone that left. */
export type Phones = Readonly<Record<string, PhoneEntry | null>>;

const isSame = (one: PhoneEntry, other: PhoneEntry): boolean =>
  one.name === other.name &&
  one.token === other.token &&
  one.app === other.app &&
  one.sandbox === other.sandbox &&
  one.results === other.results &&
  one.card === other.card;

/**
 * @param mine this phone, or null when it wants no messages
 * @returns what to change, or null when all is right as it is
 */
export function phoneChange(phones: Phones, id: string, mine: PhoneEntry | null): Phones | null {
  const entry = phones[id] ?? null;
  const isRight = mine === null || entry === null ? mine === entry : isSame(entry, mine);
  // A reinstalled app may have another id and the same place at Apple.
  const copies = Object.entries(phones).filter(
    ([other, phone]) => other !== id && phone !== null && phone.token === mine?.token,
  );
  if (isRight && copies.length === 0) return null;
  return Object.fromEntries([
    ...copies.map(([other]) => [other, null] as const),
    ...(isRight ? [] : [[id, mine] as const]),
  ]);
}
