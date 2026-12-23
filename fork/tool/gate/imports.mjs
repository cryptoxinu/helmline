// The import direction between layers, features and upstream, and no cycles.
import { matchesAny } from "../transform/paths.mjs";
import { findImports } from "./lex.mjs";

/** First folder below a feature root, or undefined for shared folders and files at the root. */
export function featureOf(file, layers) {
  const root = layers.featureRoots.find((r) => file.startsWith(r));
  if (!root) return undefined;
  const [folder, ...rest] = file.slice(root.length).split("/");
  return rest.length > 0 && !layers.sharedFolders.includes(folder) ? folder : undefined;
}

const targetLayer = (target, context) =>
  context.classify(target) === "owned" ? context.layerOf(target) : "upstream";

function checkBuiltin(source, target, layers) {
  if (!layers.withoutIo.includes(source.layer)) return undefined;
  if (!layers.ioBuiltins.includes(target.name)) return undefined;
  return ["no-io", `a ${source.layer} file must not import ${target.name}`];
}

/** Why this import is not allowed, as `[rule, reason]`, or undefined. */
function problemWith(source, found, target, context) {
  const { layers } = context;
  if (found.specifier === undefined) {
    return source.test || source.layer === "tool"
      ? undefined
      : ["imports", "a computed import cannot be checked; write the path out"];
  }
  if (target.kind === "missing") return ["imports", `cannot find ${found.specifier}`];
  if (target.kind === "builtin") return checkBuiltin(source, target, layers);
  if (target.kind === "outside") {
    return source.layer === "tool"
      ? ["layers", `the fork tool imports only Node and its own files, not ${target.name}`]
      : undefined;
  }
  const to = targetLayer(target.path, context);
  if (source.test) return undefined;
  const typeAllowed = found.typeOnly && layers.typesOnly[source.layer]?.includes(to);
  if (!typeAllowed && !layers.mayImport[source.layer].includes(to)) {
    return ["layers", `a ${source.layer} file must not import ${to} code (${target.path})`];
  }
  const scope = layers.compositionScopes.find((s) => source.path.startsWith(s.root));
  if (source.layer === "composition" && !matchesAny(target.path, scope?.imports ?? [])) {
    return ["layers", `a composition root binds only its own app, not ${target.path}`];
  }
  const [from, other] = [featureOf(source.path, layers), featureOf(target.path, layers)];
  if (from && other && from !== other && source.layer === to && to !== "contract") {
    return ["features", `feature "${from}" reaches into "${other}"; go through its port`];
  }
  return undefined;
}

/** Checks every import of the owned sources and returns the graph between them. */
export function checkImports(sources, context) {
  const problems = [];
  const graph = new Map();
  for (const source of sources) {
    const edges = new Map();
    for (const found of findImports(source.text)) {
      const target = found.specifier ? context.resolve(source.path, found.specifier) : {};
      const problem = problemWith(source, found, target, context);
      if (problem) {
        problems.push({ rule: problem[0], file: source.path, line: found.line, text: problem[1] });
      }
      if (target.kind === "file" && !edges.has(target.path)) edges.set(target.path, found.line);
    }
    graph.set(source.path, edges);
  }
  return { problems, graph };
}

/** One entry per cycle, named at the file that closes it. */
export function findCycles(graph) {
  const problems = [];
  const state = new Map();
  const stack = [];
  const visit = (file) => {
    state.set(file, "open");
    stack.push(file);
    for (const [next, line] of graph.get(file) ?? []) {
      if (!graph.has(next)) continue;
      if (state.get(next) === "open") {
        const loop = [...stack.slice(stack.indexOf(next)), next].join(" -> ");
        problems.push({ rule: "cycles", file, line, text: loop });
      } else if (!state.has(next)) visit(next);
    }
    stack.pop();
    state.set(file, "closed");
  };
  for (const file of graph.keys()) if (!state.has(file)) visit(file);
  return problems;
}

export const layerFinder = (layers) => (file) =>
  layers.layers.find((layer) => matchesAny(file, layer.paths))?.name;
