// Grok's limits on their whole way: from the agent's answer to what the app is told.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import * as McpProviderSessions from "@t3tools/provider-core/server/McpProviderSessions";
import * as ProviderEventLoggers from "@t3tools/provider-core/server/ProviderEventLoggers";
import * as TestProviderHost from "@t3tools/provider-testing/TestProviderHost";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as HttpClient from "effect/http/HttpClient";

import * as AcpRegistrySupport from "../../../server/AcpRegistrySupport.ts";
import { AcpRegistryDriver } from "../../../server/driver.ts";
import { AcpRegistrySettings } from "../../../settings.ts";

const decodeSettings = Schema.decodeSync(AcpRegistrySettings);

/** Says that it is Grok, and reads how much is used from a file. */
const AGENT = `
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\\n");
const models = ["grok-a", "grok-b"].map((modelId) => ({ modelId, name: modelId }));
const answers = {
  initialize: () => ({ protocolVersion: 1, agentCapabilities: {}, authMethods: [], _meta: { grokShell: true } }),
  "session/new": () => ({ sessionId: "probe", models: { currentModelId: "grok-a", availableModels: models } }),
  "_x.ai/billing": () => ({
    config: {
      creditUsagePercent: Number(readFileSync(process.argv[2], "utf8")),
      currentPeriod: { type: "USAGE_PERIOD_TYPE_WEEKLY", end: "2096-01-01T00:00:00Z" },
    },
  }),
};
createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method } = JSON.parse(line);
  if (id === undefined) return;
  send({ id, result: answers[method]?.() ?? {} });
  if (method !== "session/new") return;
  const update = { sessionUpdate: "available_commands_update", availableCommands: [] };
  send({ method: "session/update", params: { sessionId: "probe", update } });
});
`;

const layerDriver = Layer.mergeAll(
  AcpRegistrySupport.layerFromHost,
  IdAllocator.layer,
  McpProviderSessions.layer,
  Layer.succeed(
    ProviderEventLoggers.ProviderEventLoggers,
    ProviderEventLoggers.NoOpProviderEventLoggers,
  ),
).pipe(
  Layer.provideMerge(TestProviderHost.layer({ runBackgroundWork: false })),
  // A program on this Mac needs nothing from the registry.
  Layer.provideMerge(
    Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make(() => Effect.die("no network here")),
    ),
  ),
  Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
);

const makeGrok = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const folder = yield* files.makeTempDirectoryScoped({ prefix: "grok-limits-" });
  const agent = path.join(folder, "agent.mjs");
  const used = path.join(folder, "used");
  yield* files.writeFileString(agent, AGENT);
  yield* files.writeFileString(used, "51");
  const { snapshot, invalidateCaches } = yield* AcpRegistryDriver.create({
    instanceId: ProviderInstanceId.make("grok"),
    displayName: "Grok",
    enabled: true,
    environment: [],
    config: decodeSettings({
      source: "local",
      commandPath: process.execPath,
      commandArgs: [agent, used],
    }),
  });
  /** Waits for the next time that the app is told of this percentage. */
  const isTold = (percent: number) =>
    snapshot.streamChanges.pipe(
      Stream.filter(({ usageLimits }) => usageLimits?.windows[0]?.usedPercent === percent),
      Stream.runHead,
      Effect.timeout("10 seconds"),
      Effect.forkScoped({ startImmediately: true }),
    );
  return {
    snapshot,
    isTold,
    use: (percent: number) => files.writeFileString(used, `${percent}`),
    forget: invalidateCaches ?? Effect.void,
  };
});

it.layer(layerDriver, { excludeTestServices: true })("Grok's limits", (it) => {
  it.effect("reach the app, stay through the next check, and are read again", () =>
    Effect.gen(function* () {
      const { snapshot, isTold, use, forget } = yield* makeGrok;
      const first = yield* isTold(51);
      yield* snapshot.refresh;
      yield* Fiber.join(first);

      // A check looks at the program first and asks the agent later; the reading stays meanwhile.
      const checked = yield* snapshot.refresh;
      expect(checked.usageLimits?.windows[0]?.usedPercent).toBe(51);

      yield* use(60);
      yield* forget;
      const second = yield* isTold(60);
      yield* snapshot.refresh;
      yield* Fiber.join(second);
    }),
  );
});
