import { assert, it } from "@effect/vitest";
import { startsOnDemand } from "./contract.ts";

const FOLDER = "/opt/mcp/node_modules";

it("knows Apple's tools through a package runner", () => {
  assert.isTrue(startsOnDemand({ command: "npx", args: ["-y", "xcodebuildmcp@latest", "mcp"] }));
  assert.isTrue(
    startsOnDemand({ command: "/usr/local/bin/npx", args: ["@kimsungwhee/apple-docs-mcp"] }),
  );
});

it("knows all four when Node starts them from a folder", () => {
  for (const file of [
    "@playwright/mcp/cli.js",
    "@kimsungwhee/apple-docs-mcp/dist/index.js",
    "xcodebuildmcp/build/cli.js",
    "chrome-devtools-mcp/build/src/bin/chrome-devtools-mcp.js",
  ])
    assert.isTrue(
      startsOnDemand({ command: "/opt/node/bin/node", args: [`${FOLDER}/${file}`, "mcp"] }),
      file,
    );
});

it("leaves every other server its thread", () => {
  for (const [command, ...args] of [
    ["node", `${FOLDER}/other-mcp/index.js`],
    ["node", "./gateway.mjs", `${FOLDER}/xcodebuildmcp/build/cli.js`],
    ["npx", "-p", "xcodebuildmcp", "gateway"],
    ["npx", "xcodebuildmcp-extra"],
    ["deno", `${FOLDER}/xcodebuildmcp/build/cli.js`],
  ])
    assert.isFalse(startsOnDemand({ command, args }), args.join(" "));
  assert.isFalse(startsOnDemand({ command: "npx" }));
  assert.isFalse(startsOnDemand({ args: ["xcodebuildmcp"] }));
});
