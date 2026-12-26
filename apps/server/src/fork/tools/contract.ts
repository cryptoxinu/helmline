// Which tool servers Codex may start at their first use; see README.md.
import * as Predicate from "effect/Predicate";

/** Only flags without a value stand before the package; a gateway that gets one as an argument is another server. */
const RUNNER = String.raw`(?:npx|bunx|(?:pnpm|yarn)\ndlx|npm\nexec)\n(?:(?:-y|--yes|-q|--quiet|--bun|--)\n)*`;
const APPLE = String.raw`xcodebuildmcp|@kimsungwhee[\\/]apple-docs-mcp`;
const BROWSERS = String.raw`@playwright[\\/]mcp|chrome-devtools-mcp`;

const BY_RUNNER = String.raw`${RUNNER}(?:${APPLE})(?:@[\w.^~-]+)?`;
const FROM_FOLDER = String.raw`node\n(?:.*[\\/])?node_modules[\\/](?:${APPLE}|${BROWSERS})[\\/].*`;
const START = new RegExp(String.raw`^(?:.*[\\/])?(?:${BY_RUNNER}|${FROM_FOLDER})(?:\n|$)`);

/** One of the known servers, none of which reads the thread's id. The browsers through a runner are upstream's own case. */
export const startsOnDemand = (server: { readonly command?: unknown; readonly args?: unknown }) =>
  Predicate.isString(server.command) &&
  Array.isArray(server.args) &&
  START.test([server.command.replace(/\.(?:cmd|exe)$/, ""), ...server.args].join("\n"));
