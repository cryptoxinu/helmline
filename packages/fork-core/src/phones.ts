// The phones that a Mac tells. Each phone keeps its own entry in the settings of every Mac.

export interface TellPhone {
  readonly id: string;
  readonly name: string;
  readonly token: string;
  readonly app: string;
  readonly sandbox: boolean;
  readonly results: boolean;
  /** Where Apple finds this Mac's card on the phone's Lock Screen, while there is one. */
  readonly card?: string;
}

const isSame = (one: TellPhone, other: TellPhone): boolean =>
  one.name === other.name &&
  one.token === other.token &&
  one.app === other.app &&
  one.sandbox === other.sandbox &&
  one.results === other.results &&
  one.card === other.card;

/**
 * @param mine this phone, or only its id when it wants no messages
 * @returns the list to save, or null when it is right as it is
 */
export function withPhone(
  phones: ReadonlyArray<TellPhone>,
  mine: TellPhone | { readonly id: string },
): ReadonlyArray<TellPhone> | null {
  const [entry, ...copies] = phones.filter(({ id }) => id === mine.id);
  // A reinstalled app may have another id and the same place at Apple.
  const others = phones.filter(
    ({ id, token }) => id !== mine.id && !("token" in mine && token === mine.token),
  );
  if (!("token" in mine)) return entry === undefined ? null : others;
  const isAlone = copies.length === 0 && others.length === phones.length - 1;
  if (entry !== undefined && isAlone && isSame(entry, mine)) return null;
  return [...others, mine];
}
