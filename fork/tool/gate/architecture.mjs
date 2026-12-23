// ARCHITECTURE.md sections 1 to 4 and 8, over every file we own.
import * as path from "node:path";
import { matchesAny } from "../transform/paths.mjs";
import { checkFunctions } from "./functions.mjs";
import { checkImports, findCycles, layerFinder } from "./imports.mjs";
import { withoutComments } from "./lex.mjs";
import { createResolver } from "./resolve.mjs";

const lineCount = (text) => text.split("\n").length - (text.endsWith("\n") ? 1 : 0);

function checkFileSize(source, limits) {
  const screen = source.layer === "screen" && /\.[jt]sx$/.test(source.path);
  const max = screen ? limits.screenLines : limits.fileLines;
  const lines = lineCount(source.text);
  if (lines <= max) return [];
  const kind = screen ? "a screen" : "a source file";
  return [{ rule: "file-size", text: `${lines} lines; ${kind} may have ${max}` }];
}

function checkName(source, layers) {
  const names = source.path.split("/").map((part) => part.replace(/\..*$/, "").toLowerCase());
  const banned = names.find((name) => layers.bannedNames.includes(name));
  if (!banned) return [];
  return [{ rule: "names", text: `"${banned}" says nothing; name the file after what it does` }];
}

function firstMatch(code, pattern) {
  const match = new RegExp(pattern).exec(code);
  if (!match) return undefined;
  return { found: match[0], line: code.slice(0, match.index).split("\n").length };
}

/** The first provider name in code. `encodeXml` holds none; `claudeAgent` and "codex" do. */
function findProvider(code, names) {
  for (const word of code.matchAll(/[A-Za-z]+/g)) {
    const parts = word[0]
      .replaceAll("OpenAI", "Openai")
      .split(/(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/);
    if ([word[0], ...parts].some((part) => names.includes(part.toLowerCase()))) {
      return { found: word[0], line: code.slice(0, word.index).split("\n").length };
    }
  }
  return undefined;
}

/** Provider names and direct network calls, looked for in code and not in comments. */
function checkWords(source, layers) {
  if (source.test || source.layer === "tool") return [];
  const code = withoutComments(source.text);
  const problems = [];
  if (!matchesAny(source.path, layers.providerNamesAllowed)) {
    const hit = findProvider(code, layers.providerNames);
    if (hit) {
      const text = `"${hit.found}": ask for a capability, not a provider`;
      problems.push({ rule: "provider-name", line: hit.line, text });
    }
  }
  if (layers.withoutIo.includes(source.layer)) {
    const hit = firstMatch(code, layers.ioCalls);
    if (hit) {
      const text = `a ${source.layer} file must not call ${hit.found.replace(/\W+$/, "")}`;
      problems.push({ rule: "no-io", line: hit.line, text });
    }
  }
  return problems;
}

function checkReadmes(files, layers) {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const folders = new Set();
  for (const file of files) {
    const root = layers.readmeRoots.find((r) => file.path.startsWith(r));
    const [folder, ...rest] = root ? file.path.slice(root.length).split("/") : [];
    if (rest.length > 0 && !layers.sharedFolders.includes(folder)) folders.add(root + folder);
  }
  return [...folders].flatMap((folder) => {
    const readme = byPath.get(`${folder}/README.md`);
    const max = layers.limits.readmeLines;
    if (!readme) return [{ rule: "readme", file: folder, line: 0, text: "no README.md" }];
    const lines = lineCount(readme.data.toString("utf8"));
    if (lines <= max) return [];
    return [{ rule: "readme", file: readme.path, line: 0, text: `${lines} lines; ${max} at most` }];
  });
}

function ownedSources(files, { classify, layers, layerOf }) {
  return files
    .filter(
      (file) =>
        matchesAny(file.path, layers.sources) &&
        !matchesAny(file.path, layers.exempt) &&
        classify(file.path) === "owned",
    )
    .map((file) => ({
      path: file.path,
      text: file.data.toString("utf8"),
      layer: layerOf(file.path),
      test: matchesAny(file.path, layers.tests),
    }));
}

/** @param linter the command of the pinned linter */
export function checkArchitecture(files, { classify, layers, linter }) {
  const layerOf = layerFinder(layers);
  const sources = ownedSources(files, { classify, layers, layerOf });
  const [known, unknown] = [sources.filter((s) => s.layer), sources.filter((s) => !s.layer)];
  const context = { classify, layers, layerOf, resolve: createResolver(files, layers.aliases) };
  const { problems, graph } = checkImports(known, context);
  const local = known.flatMap((source) =>
    [
      ...checkFileSize(source, layers.limits),
      ...checkName(source, layers),
      ...checkWords(source, layers),
    ].map((problem) => ({ file: source.path, line: 0, ...problem })),
  );
  return [
    ...unknown.map((s) => ({ rule: "layers", file: s.path, line: 0, text: "belongs to no layer" })),
    ...problems,
    ...findCycles(graph),
    ...local,
    ...checkReadmes(
      files.filter((file) => path.posix.basename(file.path) && classify(file.path) === "owned"),
      layers,
    ),
    ...checkFunctions(known, layers.limits.functionLines, linter),
  ];
}
