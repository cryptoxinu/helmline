// The test suites of a tree, each started the way upstream's CI starts it.
import * as path from "node:path";

const END_REPORTER = path.join(import.meta.dirname, "ending.mjs");
const FROM_ROOT = ["test", "run"];
const SERVER_SHARDS = 8;

const project = (cwd, args = []) => ({ name: cwd.split("/").at(-1), cwd, args });

/** Upstream runs server files one at a time, so each part is a process with a home of its own. */
const serverPart = (part) => ({
  ...project("apps/server", ["--shard", `${part}/${SERVER_SHARDS}`]),
  name: `server-${part}`,
});

export const SUITES = [
  ...Array.from({ length: SERVER_SHARDS }, (_, i) => serverPart(i + 1)),
  project("apps/desktop"),
  project("apps/mobile", ["--project", "unit", "--project", "react"]),
  project("apps/mobile-nitro"),
  { ...project("apps/web", ["--project", "unit"]), name: "web-unit" },
  { ...project("apps/web", ["--project", "browser"]), name: "web-browser" },
  project("packages/client-runtime"),
  { name: "root", cwd: ".", args: ["--project", "root"] },
];

/** @param files run only these, relative to the suite's folder */
export const commandOf = (suite, { vp, output, files = [] }) => [
  process.execPath,
  vp,
  ...FROM_ROOT,
  ...suite.args.filter((_, i) => files.length === 0 || !isShard(suite.args, i)),
  "--reporter=json",
  `--reporter=${END_REPORTER}`,
  `--outputFile=${output}`,
  ...files,
];

const isShard = (args, i) => args[i] === "--shard" || args[i - 1] === "--shard";
