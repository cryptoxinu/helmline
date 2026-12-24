// The way in from the internet, on Tailscale Funnel, upstream's settings and its scheduler.
import type { InternetAccess } from "@t3tools/fork-core/internet";
import { parseTailscaleServeRootHolders } from "@t3tools/tailscale";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as ServerConfig from "../../../config.ts";
import * as ProcessRunner from "../../../processRunner.ts";
import * as Scheduler from "../../../scheduling/Scheduler.ts";
import * as ServerSettings from "../../../serverSettings.ts";
import { type Door, InternetError, type InternetPort } from "../port.ts";

const Handlers = Schema.Record(
  Schema.String,
  Schema.Struct({ Proxy: Schema.optionalKey(Schema.String) }),
);
const Routes = Schema.NullOr(
  Schema.Struct({
    Web: Schema.optionalKey(
      Schema.Record(Schema.String, Schema.Struct({ Handlers: Schema.optionalKey(Handlers) })),
    ),
    AllowFunnel: Schema.optionalKey(Schema.Record(Schema.String, Schema.Boolean)),
  }),
);
const Status = Schema.Struct({
  BackendState: Schema.optionalKey(Schema.String),
  Self: Schema.optionalKey(
    Schema.Struct({ CapMap: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)) }),
  ),
});
const readRoutes = Schema.decodeUnknownEffect(Schema.fromJsonString(Routes));
const readStatus = Schema.decodeUnknownEffect(Schema.fromJsonString(Status));

/** Tailscale opens only these to the internet. */
const PORTS: ReadonlySet<number> = new Set([443, 8443, 10_000]);

/** Where this app listens inside the Mac. */
const LOOPBACKS = ["127.0.0.1", "::1"];

const portOf = (address: string) => Number(address.slice(address.lastIndexOf(":") + 1));

/** @returns the address of this app inside the Mac as Tailscale has it, and who else shares its port */
export const toRoute = Effect.fnUntraced(function* (
  raw: string,
  at: { readonly servePort: number; readonly port: number },
) {
  const routes = yield* readRoutes(raw);
  const sites = Object.entries(routes?.Web ?? {}).filter(
    ([address]) => portOf(address) === at.servePort,
  );
  const handlers = sites.flatMap(([, site]) => Object.entries(site.Handlers ?? {}));
  const isOurs = LOOPBACKS.some((host) => {
    const holders = parseTailscaleServeRootHolders(raw, at.servePort, { host, port: at.port });
    return holders !== undefined && holders.length > 0 && holders.every(({ ours }) => ours);
  });
  const target = handlers.find(([path]) => path === "/")?.[1].Proxy;
  const isPublic = Object.entries(routes?.AllowFunnel ?? {}).some(
    ([address, isAllowed]) => isAllowed && portOf(address) === at.servePort,
  );
  return {
    target: isOurs ? (target ?? null) : null,
    isPublic,
    // The internet would reach everything on the port, not only this app.
    isShared: handlers.length > 1,
  };
});

const inOurWords = Effect.mapError((cause: unknown) => new InternetError({ cause }));

const makePort = Effect.gen(function* () {
  const { tailscaleServeEnabled, tailscaleServePort, port } = yield* ServerConfig.ServerConfig;
  const settings = yield* ServerSettings.ServerSettingsService;
  const processes = yield* ProcessRunner.ProcessRunner;

  const tailscale = Effect.fnUntraced(function* (...args: ReadonlyArray<string>) {
    const { code, stdout } = yield* processes.run({
      command: "tailscale",
      args,
      timeout: "10 seconds",
    });
    // What it prints names the machine and its owner, which no log needs.
    if (code !== 0) return yield* Effect.fail(`tailscale ${args[0]} ended with ${code}`);
    return stdout;
  });

  const route = tailscale("serve", "status", "--json").pipe(
    Effect.flatMap((raw) => toRoute(raw, { servePort: tailscaleServePort, port })),
  );
  const publish = Effect.fnUntraced(function* (command: "serve" | "funnel") {
    const { target } = yield* route;
    if (target === null) return yield* Effect.fail("the address belongs to another app");
    yield* tailscale(command, "--bg", `--https=${tailscaleServePort}`, target);
  }, inOurWords);

  const door = Effect.gen(function* () {
    if (!tailscaleServeEnabled) return { isOpen: false, blockedBy: "noTailscale" } satisfies Door;
    const { target, isPublic, isShared } = yield* route;
    if (target === null) return { isOpen: false, blockedBy: "noTailscale" } satisfies Door;
    if (!PORTS.has(tailscaleServePort))
      return { isOpen: isPublic, blockedBy: "otherPort" } satisfies Door;
    if (isShared) return { isOpen: isPublic, blockedBy: "shared" } satisfies Door;
    const { BackendState, Self } = yield* tailscale("status", "--json", "--peers=false").pipe(
      Effect.flatMap(readStatus),
    );
    if (BackendState !== undefined && BackendState !== "Running")
      return { isOpen: isPublic, blockedBy: "noTailscale" } satisfies Door;
    const isAllowed = Self?.CapMap === undefined || Object.hasOwn(Self.CapMap, "funnel");
    const blockedBy = isAllowed ? null : "notAllowed";
    return { isOpen: isPublic, blockedBy } satisfies Door;
  }).pipe(inOurWords);

  return {
    access: settings.getSettings.pipe(
      Effect.map(({ openToInternetUntil, internetDoor }) => ({
        until: openToInternetUntil,
        state: internetDoor,
      })),
      inOurWords,
    ),
    save: ({ until, state }: Partial<InternetAccess>) =>
      settings
        .updateSettings({
          ...(until === undefined ? {} : { openToInternetUntil: until }),
          ...(state === undefined ? {} : { internetDoor: state }),
        })
        .pipe(Effect.asVoid, inOurWords),
    door,
    // On the address the phones already know, so nothing has to be paired again.
    open: publish("funnel"),
    // Serving it again inside Tailscale only is what ends it for the internet, in one step.
    close: publish("serve"),
  } satisfies InternetPort;
});

/** @param start makes the look that the scheduler repeats every few seconds */
export const layerWithoutProcesses = <E>(
  start: (port: InternetPort) => () => Effect.Effect<void, E>,
) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const scheduler = yield* Scheduler.Scheduler;
      const look = start(yield* makePort);
      yield* scheduler.register("internet", Effect.suspend(look));
    }),
  );

export const layer = <E>(start: (port: InternetPort) => () => Effect.Effect<void, E>) =>
  layerWithoutProcesses(start).pipe(Layer.provide(ProcessRunner.layer));
