// The guard on the server as it really starts. The other tests put it before a few routes of their
// own; this one notices when it no longer stands before all of upstream's.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  ORCHESTRATION_PROTOCOL_QUERY_PARAM,
  ORCHESTRATION_PROTOCOL_VERSION,
} from "@t3tools/contracts/environment";
import { EnvironmentHttpApi } from "@t3tools/contracts/environmentHttp";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as NetService from "@t3tools/shared/Net";
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpApi from "effect/http-api/HttpApi";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import { isForPairedPhones } from "../guard.ts";

type Headers = Readonly<Record<string, string>>;

const STRANGER = { "tailscale-funnel-request": "?1", "x-forwarded-for": "203.0.113.9" };
const WHICH_MAC = "/.well-known/t3/environment";
/** What the README says a stranger can learn. Everything else needs a key. */
const FOR_ANYBODY = new Set([WHICH_MAC, "/api/auth/session"]);

/** One of each kind of route that upstream has beside its described API, and one it has not. */
const OTHERS = [
  ["GET", "/"],
  ["GET", "/index.html"],
  ["GET", "/pair"],
  ["GET", "/connect-agent"],
  ["GET", "/approve-agent"],
  ["POST", "/mcp"],
  ["GET", "/mcp"],
  ["POST", "/mcp/up/any"],
  ["POST", "/api/observability/v1/traces"],
  ["GET", "/api/voice/cloud/openrouter/callback"],
  ["GET", "/.well-known/t3/desktop-readiness"],
  ["GET", "/api/voice/synthesis/audio"],
  ["GET", "/ws/voice"],
  ["GET", "/api/guest/any"],
  ["POST", "/api/guest/redeem"],
  ["GET", "/api/links/thread/any"],
  ["GET", "/api/device-hub/any"],
  ["POST", "/api/device-hub/any"],
  ["GET", "/api/preview/tunnel"],
  ["GET", "/api/preview-stream/any"],
  ["POST", "/api/preview-stream/upload"],
  ["GET", "/no/such/address"],
  ["GET", "/api/assets/any/file.png"],
  ["POST", "/api/attachments/upload/any"],
  ["GET", "/ws"],
] as const;

const readTicket = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Struct({ ticket: Schema.String })),
);

const described = () => {
  const found: Array<readonly [string, string]> = [];
  HttpApi.reflect(EnvironmentHttpApi, {
    onGroup: () => {},
    onEndpoint: ({ endpoint }) => {
      found.push([endpoint.method, endpoint.path.replaceAll(/:\w+\??|\*/g, "x")]);
    },
  });
  return found;
};

/** The server in a home of its own, open to the internet, with no way out of this computer. */
const start = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const node = yield* HostProcess.ExecutablePath;
  const home = yield* fs.makeTempDirectoryScoped({ prefix: "whole-server-" });
  const userdata = path.join(home, "userdata");
  yield* fs.makeDirectory(userdata);
  const until = (yield* Clock.currentTimeMillis) + 60 * 60 * 1000;
  yield* fs.writeFileString(
    path.join(userdata, "settings.json"),
    `{"openToInternetUntil":${until}}`,
  );
  const port = yield* (yield* NetService.NetService).reserveLoopbackPort();
  const command = (...args: ReadonlyArray<string>) =>
    ChildProcess.make(node, ["src/bin.ts", ...args, "--base-dir", home], {
      cwd: path.resolve(import.meta.dirname, "../../../.."),
      env: {
        HOME: home,
        PATH: `${path.dirname(node)}:/usr/bin:/bin`,
        DO_NOT_TRACK: "1",
        NODE_USE_ENV_PROXY: "1",
        HTTPS_PROXY: "http://127.0.0.1:9",
        HTTP_PROXY: "http://127.0.0.1:9",
      },
      extendEnv: false,
      stdin: "ignore",
      stderr: "ignore",
    });
  const server = command("serve", home, "--port", `${port}`, "--host", "127.0.0.1");
  const { stdout } = yield* spawner.spawn(server);
  const isUp = yield* Deferred.make<void>();
  // Read to the end, because a program whose output nobody reads stops at some point.
  yield* stdout.pipe(
    Stream.decodeText(),
    Stream.splitLines,
    Stream.runForEach((line) =>
      line.includes("Pairing URL") ? Deferred.succeed(isUp, undefined) : Effect.void,
    ),
    Effect.andThen(Deferred.die(isUp, new Error("the server ended before it was up"))),
    Effect.forkScoped,
  );
  yield* Deferred.await(isUp);
  const ask = Effect.fnUntraced(function* (method: string, at: string, headers: Headers) {
    const address = `http://127.0.0.1:${port}${at}`;
    const request = HttpClientRequest.make(method as "GET")(address, { headers });
    const response = yield* HttpClient.execute(request);
    return { status: response.status, text: yield* response.text };
  }, Effect.scoped);
  /** Whether the live connection opens with this ticket. */
  const connects = (ticket: string, headers: Headers) =>
    Effect.callback<boolean>((resume) => {
      const protocol = `${ORCHESTRATION_PROTOCOL_QUERY_PARAM}=${ORCHESTRATION_PROTOCOL_VERSION}`;
      const address = `ws://127.0.0.1:${port}/ws?${protocol}&wsTicket=${encodeURIComponent(ticket)}`;
      const socket = new WebSocket(address, { headers } as never);
      const end = (isOpen: boolean) => () => {
        resume(Effect.succeed(isOpen));
        socket.close();
      };
      socket.addEventListener("open", end(true));
      socket.addEventListener("error", end(false));
    });
  const tokenOf = spawner.string(command("auth", "session", "issue", "--token-only"));
  return { ask, connects, tokenOf };
});

const layer = Layer.mergeAll(NetService.layer, FetchHttpClient.layer).pipe(
  Layer.provideMerge(NodeServices.layer),
);

it.live("a stranger finds on the whole server only the few addresses of a paired phone", () =>
  Effect.gen(function* () {
    const { ask } = yield* start;
    // Without the mark the server does answer here, so "Not Found" below is the guard's.
    assert.notStrictEqual((yield* ask("GET", "/pair", {})).text, "Not Found");
    const addresses = [...described(), ...OTHERS];
    assert.isAbove(addresses.length, 40);
    yield* Effect.forEach(
      addresses,
      Effect.fnUntraced(function* ([method, at]) {
        const { status, text } = yield* ask(method, at, STRANGER);
        const says = `${method} ${at} says ${status}`;
        if (!isForPairedPhones(method, at)) {
          assert.strictEqual(status, 404, says);
          assert.strictEqual(text, "Not Found", says);
        } else if (FOR_ANYBODY.has(at)) assert.strictEqual(status, 200, says);
        else assert.isTrue(status >= 400 && status < 500, says);
      }),
      { concurrency: 8, discard: true },
    );
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.live("a ticket made without a phone's key opens the live connection inside Tailscale only", () =>
  Effect.gen(function* () {
    const { ask, connects, tokenOf } = yield* start;
    const authorization = `Bearer ${(yield* tokenOf).trim()}`;
    const made = yield* ask("POST", "/api/auth/websocket-ticket/rpc", { authorization });
    assert.strictEqual(made.status, 200, made.text);
    const { ticket } = yield* readTicket(made.text);
    assert.isTrue(yield* connects(ticket, {}));
    assert.isFalse(yield* connects(ticket, STRANGER));
  }).pipe(Effect.scoped, Effect.provide(layer)),
);
