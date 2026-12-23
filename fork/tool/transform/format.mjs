// Formats changed files with the pinned formatter and static settings.
import { spawnSync } from "node:child_process";
import * as path from "node:path";

const FILES_PER_RUN = 400;

const SETTINGS = ".fork-format.json";
const EDITOR_SETTINGS = ".editorconfig";

/**
 * `formatter` is `{ command: string[], version, extensions, config }`. The tree's own configuration
 * is never read. The settings file is in the tree while formatting, because the ignored paths in it
 * count from its folder.
 */
export function formatFiles(tree, report, { formatter, files }) {
  const extensions = new Set(formatter.extensions);
  const targets = files.filter(
    (file) =>
      extensions.has(path.extname(file).slice(1)) && tree.exists(file) && !tree.isSymlink(file),
  );
  if (targets.length === 0) return;
  // The formatter reads .editorconfig files upwards until one says it is the root. Say so in the
  // tree, or a file in a parent folder of this machine would change the result.
  const editor = tree.exists(EDITOR_SETTINGS) ? tree.read(EDITOR_SETTINGS) : undefined;
  tree.write(SETTINGS, JSON.stringify(formatter.config));
  tree.write(EDITOR_SETTINGS, `root = true\n${editor ?? ""}`);
  try {
    runFormatter(tree, report, formatter, targets);
  } finally {
    tree.remove(SETTINGS);
    if (editor === undefined) tree.remove(EDITOR_SETTINGS);
    else tree.write(EDITOR_SETTINGS, editor);
  }
}

function runFormatter(tree, report, formatter, targets) {
  const [command, ...args] = formatter.command;
  const options = ["-c", SETTINGS, "--disable-nested-config", "--write"];
  for (let i = 0; i < targets.length; i += FILES_PER_RUN) {
    const batch = targets.slice(i, i + FILES_PER_RUN).map((file) => `./${file}`);
    const run = spawnSync(
      command,
      [...args, ...options, "--no-error-on-unmatched-pattern", ...batch],
      { cwd: tree.root, encoding: "utf8", maxBuffer: 1 << 28 },
    );
    if (run.status !== 0) {
      const detail = run.error?.message ?? (run.stderr || run.stdout);
      report.fail("format", `the formatter failed: ${detail.trim().slice(0, 2000)}`);
      return;
    }
  }
}
