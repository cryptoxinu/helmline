// A model that came out after this version was built has no name yet, only its id.

/** A maker, a family and a version: "maker-family-5-6". */
const PLAIN_ID = /^([a-z]+)-([a-z]+)-(\d{1,2})(?:-(\d{1,2}))?$/;

const capital = (word: string) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`;

/** "maker-family-5-6" as "Maker Family 5.6". Anything that is not such an id stays as it is. */
export function modelName(name: string): string {
  const [, maker, family, major, minor] = PLAIN_ID.exec(name) ?? [];
  if (!maker || !family) return name;
  return `${capital(maker)} ${capital(family)} ${minor === undefined ? major : `${major}.${minor}`}`;
}
