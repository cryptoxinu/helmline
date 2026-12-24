import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ServerConfig from "../../../config.ts";
import * as ProcessRunner from "../../../processRunner.ts";
import * as Scheduler from "../../../scheduling/Scheduler.ts";
import * as ServerSettings from "../../../serverSettings.ts";
import * as NodeServices from "@effect/platform-node/NodeServices";
import type { InternetPort } from "../port.ts";
import { layerWithoutProcesses, toRoute } from "./tailscale.ts";

const AT = { servePort: 443, port: 14_773 };
const HOST = "mac.example.ts.net";
const OURS = "http://127.0.0.1:14773";
const routes = (
  handlers: Readonly<Record<string, string>>,
  { port = 443, funnel = false }: { port?: number; funnel?: boolean } = {},
) =>
  JSON.stringify({
    Web: {
      [`${HOST}:${port}`]: {
        Handlers: Object.fromEntries(
          Object.entries(handlers).map(([path, Proxy]) => [path, { Proxy }]),
        ),
      },
    },
    ...(funnel ? { AllowFunnel: { [`${HOST}:${port}`]: true } } : {}),
  });

it.effect("reads what Tailscale serves on this app's address", () =>
  Effect.gen(function* () {
    const closed = { target: OURS, isPublic: false, isShared: false };
    assert.deepStrictEqual(yield* toRoute(routes({ "/": OURS }), AT), closed);
    const open = yield* toRoute(routes({ "/": OURS }, { funnel: true }), AT);
    assert.deepStrictEqual(open, { ...closed, isPublic: true });
    const shared = yield* toRoute(routes({ "/": OURS, "/other": "http://127.0.0.1:9" }), AT);
    assert.isTrue(shared.isShared);
  }),
);

it.effect("keeps its hands off an address that another app has", () =>
  Effect.gen(function* () {
    const other = yield* toRoute(routes({ "/": "http://127.0.0.1:3773" }, { funnel: true }), AT);
    assert.isNull(other.target);
    const elsewhere = yield* toRoute(routes({ "/": OURS }, { port: 8443, funnel: true }), AT);
    assert.deepStrictEqual(elsewhere, { target: null, isPublic: false, isShared: false });
    // A Tailscale that serves nothing prints this.
    assert.isNull((yield* toRoute("null", AT)).target);
  }),
);

/** The port on a made-up Mac whose Tailscale does what it is told. */
const withPort = <A, E>(
  { canFunnel = true, isServing = true }: { canFunnel?: boolean; isServing?: boolean },
  use: (port: InternetPort, told: ReadonlyArray<string>) => Effect.Effect<A, E>,
) => {
  const ports: Array<InternetPort> = [];
  const told: Array<string> = [];
  let funnel = false;
  const answer = (args: ReadonlyArray<string>) => {
    if (args[0] === "status")
      return JSON.stringify({
        BackendState: "Running",
        Self: { CapMap: { https: null, ...(canFunnel ? { funnel: null } : {}) } },
      });
    if (args[1] === "status") return routes({ "/": OURS }, { funnel });
    told.push(args.join(" "));
    funnel = args[0] === "funnel";
    return "";
  };
  const layerConfig = Layer.effect(
    ServerConfig.ServerConfig,
    Effect.map(ServerConfig.ServerConfig, (config) => ({
      ...config,
      tailscaleServeEnabled: isServing,
      port: AT.port,
    })),
  ).pipe(Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "internet-" })));
  const layer = layerWithoutProcesses((port) => {
    ports.push(port);
    return () => Effect.void;
  }).pipe(
    Layer.provide(
      Layer.mergeAll(
        ServerSettings.layerTest(),
        layerConfig,
        Layer.succeed(ProcessRunner.ProcessRunner, {
          run: ({ args }) => Effect.sync(() => ({ code: 0, stdout: answer(args) }) as never),
        }),
        Layer.succeed(Scheduler.Scheduler, { register: () => Effect.void }),
      ),
    ),
    Layer.provide(NodeServices.layer),
  );
  return Effect.suspend(() => use(ports[0]!, told)).pipe(Effect.provide(layer));
};

it.effect("opens and shuts the address the phones already have", () =>
  withPort({}, (port, told) =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* port.door, { isOpen: false, blockedBy: null });
      yield* port.open;
      assert.isTrue((yield* port.door).isOpen);
      yield* port.close;
      assert.isFalse((yield* port.door).isOpen);
      assert.deepStrictEqual(told, [
        `funnel --bg --https=443 ${OURS}`,
        `serve --bg --https=443 ${OURS}`,
      ]);
    }),
  ),
);

it.effect("says why it cannot open", () =>
  Effect.gen(function* () {
    const reasonWith = (mac: Parameters<typeof withPort>[0]) =>
      withPort(mac, (port) => Effect.map(port.door, ({ blockedBy }) => blockedBy));
    assert.strictEqual(yield* reasonWith({ canFunnel: false }), "notAllowed");
    assert.strictEqual(yield* reasonWith({ isServing: false }), "noTailscale");
  }),
);

it.effect("a new Mac is shut, and remembers what was asked", () =>
  withPort({}, (port) =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* port.access, { until: null, state: "closed" });
      yield* port.save({ until: 5, state: "open" });
      yield* port.save({ until: null });
      assert.deepStrictEqual(yield* port.access, { until: null, state: "open" });
    }),
  ),
);
