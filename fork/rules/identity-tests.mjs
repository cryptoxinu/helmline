// Tests that depend on how upstream's name is spelled, not only on the name: its length, a typo in
// it, the words it is made of.
import { anchored } from "./identity-edits.mjs";

const swapEnd = (word) => `${word.slice(0, -2)}${word.at(-1)}${word.at(-2)}`;
const halves = (word) => `${word.slice(0, word.length / 2)} ${word.slice(word.length / 2)}`;

const FILESYSTEM = "packages/client-runtime/src/state/filesystem.test.ts";

const spellings = (n) => [
  // The folder name leaves less room for the rest of a socket's path.
  anchored(
    "test-socket-length",
    "packages/shared/src/desktopAppControl.test.ts",
    `"x".repeat(56)`,
    `"x".repeat(${56 + "t3code".length - n.cli.length})`,
    2,
  ),
  anchored("test-browse-folder", FILESYSTEM, `filterQuery: "t3"`, `filterQuery: "${n.cli}"`),
  anchored("test-browse-start", FILESYSTEM, `names("t3c")`, `names("${n.cli.slice(0, 3)}")`),
  anchored(
    "test-browse-letters",
    FILESYSTEM,
    `names("tcd")`,
    `names("${n.cli[0]}${n.cli[2]}${n.cli.at(-1)}")`,
  ),
  anchored("test-browse-end", FILESYSTEM, `names("code")`, `names("${n.cli.slice(-4)}")`),
  anchored(
    "test-search-typo",
    "packages/shared/src/paletteSearch.test.ts",
    `rankTitles("t3coed"`,
    `rankTitles("${swapEnd(n.cli)}"`,
  ),
  anchored(
    "test-speech-hint",
    "packages/shared/src/speech.test.ts",
    /"  T3   Code "(.*)"t3 code"/,
    `"  ${n.name} "$1"${n.cli}"`,
  ),
  anchored(
    "test-speech-words",
    "apps/server/src/speech/SpeechService.test.ts",
    `"Open T 3 code and`,
    `"Open ${halves(n.name)} and`,
  ),
  anchored(
    "test-pair-advice",
    "apps/server/src/cli/pair.test.ts",
    "`t3@0.0.45 pair --base-dir",
    `\`${n.cli} pair --base-dir`,
  ),
  anchored(
    "test-release-name",
    "apps/desktop/src/app/DesktopAppIdentity.test.ts",
    "?.applicationName, `T3 Code (${stage})`)",
    `?.applicationName, "${n.name}")`,
  ),
  // Linux only: the name that the server gives its own process.
  anchored(
    "test-process-name",
    "apps/server/src/entrypoint.test.ts",
    `expect(proc.comm).toBe("t3")`,
    `expect(proc.comm).toBe("${n.cli}")`,
  ),
  // `no-npm-advice-global` in privacy.mjs takes out the command that these lines expect.
  anchored(
    "test-npm-advice",
    "apps/web/src/versionSkew.test.ts",
    /^ {4}expect\(\n? *manualServerUpdateCommand\("0\.0\.45", \{ kind: "npm-global"[^;]*;\n/gm,
    "",
    2,
  ),
  // The words come from `detectCliRunner`, which these tests are about.
  anchored(
    "test-npx",
    "apps/server/src/cli/invocation.test.ts",
    /(sudo|"PATH=\$PATH") npx t3 browser setup/g,
    `$1 npx ${n.cli} browser setup`,
    2,
  ),
];

/** Texts that upstream's tests got with v0.1.18. */
const newer = (n) => [
  anchored(
    "test-branch-name",
    "apps/server/src/orchestration-v2/ThreadLaunchService.test.ts",
    /"t3(?=\/(?:expired-sessions|session-length))/g,
    `"${n.cli}`,
    3,
  ),
  anchored(
    "test-install-binary",
    "scripts/install.test.ts",
    `"install.sh" ? "t3" :`,
    `"install.sh" ? "${n.cli}" :`,
  ),
  // Both are about a folder with a space in it, which our name has not.
  ...["DesktopLinuxUrlHandler", "DesktopPreReadyPlatform"].map((name) =>
    anchored(
      `test-spaced-folder-${name}`,
      `apps/desktop/src/app/${name}.test.ts`,
      "/opt/T3 Code (Beta)/",
      `/opt/${n.name} Beta/`,
    ),
  ),
  anchored(
    "test-longest-words",
    "apps/server/src/speech/customWords.test.ts",
    `correct(["T3", "T3 Code"], "t 3 codex")).toBe("T3 codex")`,
    `correct(["R2", "R2 Code"], "r 2 codex")).toBe("R2 codex")`,
  ),
];

export const edits = (n) => [...spellings(n), ...newer(n)];
