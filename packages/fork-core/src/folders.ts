// Further accounts of a command-line program, told by the names of their folders. A second account
// lives beside the usual folder: `.tool` and then `.tool-work`, `.tool_2`.

export interface Folder {
  readonly name: string;
  readonly path: string;
}

export interface FoundAccount {
  /** What to call it: "Work" for `.tool-work`. */
  readonly label: string;
  readonly path: string;
}

const SEPARATORS = /[-_. ]+/;

const asPath = (path: string, home: string) =>
  path
    .trim()
    .replace(/^~(?=\/|$)/, home)
    .replace(/\/+$/, "");

function labelOf(rest: string): string {
  const words = rest.split(SEPARATORS).filter((word) => word !== "");
  const label = words.map((word) => word[0]!.toUpperCase() + word.slice(1)).join(" ");
  return /^\d+$/.test(label) ? `Account ${label}` : label;
}

/** @param taken the folders that accounts already use, as the person wrote them */
export function furtherAccounts(input: {
  readonly usual: string;
  readonly home: string;
  readonly folders: ReadonlyArray<Folder>;
  readonly taken: ReadonlyArray<string>;
}): ReadonlyArray<FoundAccount> {
  const { usual, home, folders } = input;
  const taken = new Set(input.taken.map((path) => asPath(path, home)));
  return folders
    .filter(({ name }) => name.startsWith(usual) && SEPARATORS.test(name.charAt(usual.length)))
    .filter(({ path }) => !taken.has(asPath(path, home)))
    .map(({ name, path }) => ({ label: labelOf(name.slice(usual.length)), path }))
    .filter(({ label }) => label !== "");
}
