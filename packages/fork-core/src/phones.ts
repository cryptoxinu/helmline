// The phones that a Mac tells. Each phone keeps its own entry in the settings of every Mac.

export interface TellPhone {
  readonly id: string;
  readonly name: string;
  readonly token: string;
  readonly app: string;
  readonly sandbox: boolean;
  readonly results: boolean;
}

const isSame = (one: TellPhone, other: TellPhone): boolean =>
  one.name === other.name &&
  one.token === other.token &&
  one.app === other.app &&
  one.sandbox === other.sandbox &&
  one.results === other.results;

/**
 * @param mine this phone, or only its id when it wants no messages
 * @returns the list to save, or null when it is right as it is
 */
export function withPhone(
  phones: ReadonlyArray<TellPhone>,
  mine: TellPhone | { readonly id: string },
): ReadonlyArray<TellPhone> | null {
  const [entry, ...copies] = phones.filter(({ id }) => id === mine.id);
  const others = phones.filter(({ id }) => id !== mine.id);
  if (!("token" in mine)) return entry === undefined ? null : others;
  if (entry !== undefined && copies.length === 0 && isSame(entry, mine)) return null;
  return [...others, mine];
}
