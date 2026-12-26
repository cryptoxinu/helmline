import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  AuthAccessTokenType,
  AuthEnvironmentBootstrapTokenType,
  AuthTokenExchangeGrantType,
} from "@t3tools/contracts/auth";
import { EnvironmentHttpApi } from "@t3tools/contracts/environmentHttp";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as EnvironmentAuth from "../../../auth/EnvironmentAuth.ts";
import * as AuthHttp from "../../../auth/http.ts";
import * as ServerSecretStore from "../../../auth/ServerSecretStore.ts";
import * as ServerConfig from "../../../config.ts";
import * as ServerEnvironment from "../../../environment/ServerEnvironment.ts";
import * as ServerHttp from "../../../http.ts";
import * as SqlitePersistence from "../../../persistence/Sqlite.ts";
import * as ManagedPolicy from "../../../policy/ManagedPolicy.ts";
import * as ServerSettings from "../../../serverSettings.ts";
import * as guard from "../guard.ts";
import { layer as layerDoor } from "./door.ts";

const STRANGER = { "tailscale-funnel-request": "?1", "x-forwarded-for": "203.0.113.9" };
const MEMBER = { "x-forwarded-for": "198.51.100.9", "tailscale-user-login": "someone" };

class SignInApi extends HttpApi.make("environment").add(EnvironmentHttpApi.groups.auth) {}

const layerConfig = ServerConfig.layerTest(process.cwd(), { prefix: "internet-door-" });
const layerAuth = EnvironmentAuth.layer.pipe(
  Layer.provide(ManagedPolicy.layerTest()),
  Layer.provide(SqlitePersistence.layerMemory),
  Layer.provide(ServerSecretStore.layer),
  Layer.provide(ServerEnvironment.layerIdentity),
  Layer.provide(layerConfig),
);

/** Listens as long as the connection lives. */
const socketRoute = HttpRouter.add(
  "GET",
  "/ws",
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const socket = yield* request.upgrade;
    const { pull } = yield* socket.reader;
    yield* Effect.forever(pull).pipe(Effect.ignore);
    return HttpServerResponse.empty();
  }).pipe(Effect.scoped),
);
const page = HttpRouter.add("GET", "*", HttpServerResponse.text("the web app"));

const layerServer = HttpRouter.serve(
  Layer.mergeAll(
    page,
    socketRoute,
    HttpApiBuilder.layer(SignInApi).pipe(
      Layer.provide(AuthHttp.layer),
      Layer.provide(AuthHttp.layerAuthenticatedAuth),
    ),
  ).pipe(Layer.provide(ServerHttp.layerBrowserApiCors), Layer.provide(layerDoor(guard))),
  { disableListenLog: true, disableLogger: true },
).pipe(
  Layer.provideMerge(layerAuth),
  Layer.provide(ServerSecretStore.layer.pipe(Layer.provide(layerConfig))),
  Layer.provideMerge(ServerSettings.layerTest()),
  Layer.provide(layerConfig),
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
);

const address = Effect.map(HttpServer.HttpServer, (server) =>
  "port" in server.address ? `127.0.0.1:${server.address.port}` : "",
);
const ask = Effect.fnUntraced(function* (
  method: string,
  path: string,
  headers: Readonly<Record<string, string>>,
  body?: string,
) {
  const request = HttpClientRequest.make(method as "GET")(path, { headers }).pipe(
    body === undefined
      ? (same) => same
      : HttpClientRequest.bodyText(body, "application/x-www-form-urlencoded"),
  );
  const response = yield* HttpClient.execute(request);
  return { status: response.status, text: yield* response.text };
});
const setOpen = Effect.fnUntraced(function* (isOpen: boolean) {
  const settings = yield* ServerSettings.ServerSettingsService;
  const until = isOpen ? (yield* Clock.currentTimeMillis) + 60_000 : null;
  yield* settings.updateSettings({ openToInternetUntil: until });
});
const redeem = Effect.fnUntraced(function* (headers: Readonly<Record<string, string>>) {
  const auth = yield* EnvironmentAuth.EnvironmentAuth;
  const { credential } = yield* auth.issuePairingCredential();
  const body = new URLSearchParams({
    grant_type: AuthTokenExchangeGrantType,
    subject_token: credential,
    subject_token_type: AuthEnvironmentBootstrapTokenType,
    requested_token_type: AuthAccessTokenType,
  });
  return (yield* ask("POST", "/oauth/token", headers, body.toString())).status;
});

it.live("while it is off, nothing answers the internet, and everybody else as before", () =>
  Effect.gen(function* () {
    for (const path of ["/", "/pair", "/ws", "/api/auth/session"])
      assert.strictEqual((yield* ask("GET", path, STRANGER)).status, 404, path);
    assert.strictEqual((yield* ask("OPTIONS", "/oauth/token", STRANGER)).status, 404);
    assert.strictEqual((yield* ask("GET", "/", MEMBER)).text, "the web app");
    assert.strictEqual((yield* ask("GET", "/", {})).text, "the web app");
    assert.strictEqual(yield* redeem(MEMBER), 200);
  }).pipe(Effect.provide(layerServer)),
);

it.live("while it is on, a stranger finds no page, no sign-in and no way to pair", () =>
  Effect.gen(function* () {
    yield* setOpen(true);
    for (const path of ["/", "/pair", "/index.html"])
      assert.strictEqual((yield* ask("GET", path, STRANGER)).status, 404, path);
    // Without Tailscale's mark, but through a proxy and without a name.
    assert.strictEqual((yield* ask("GET", "/", { "x-forwarded-for": "1.2.3.4" })).status, 404);
    assert.strictEqual((yield* ask("GET", "/api/auth/session", STRANGER)).status, 200);
    const ticket = "/api/auth/websocket-ticket";
    assert.strictEqual((yield* ask("POST", `${ticket}/rpc`, STRANGER)).status, 401);
    // The kind of ticket that anybody can use who holds it.
    assert.strictEqual((yield* ask("POST", ticket, STRANGER)).status, 404);
    // Even with a pairing code that is right.
    assert.strictEqual(yield* redeem(STRANGER), 401);
    assert.strictEqual(yield* redeem(MEMBER), 200);
  }).pipe(Effect.provide(layerServer)),
);

it.live("a copied token works inside Tailscale and not on the internet", () =>
  Effect.gen(function* () {
    yield* setOpen(true);
    const { token } = yield* (yield* EnvironmentAuth.EnvironmentAuth).issueSession();
    const path = "/api/auth/websocket-ticket/rpc";
    const askWith = (from: Readonly<Record<string, string>>, scheme: string) =>
      Effect.map(
        ask("POST", path, { ...from, authorization: `${scheme} ${token}` }),
        ({ status }) => status,
      );
    assert.strictEqual(yield* askWith(MEMBER, "Bearer"), 200);
    assert.strictEqual(yield* askWith(STRANGER, "Bearer"), 404);
    // Called what the phone calls its own, it still lacks the key behind it.
    assert.strictEqual(yield* askWith(STRANGER, "DPoP"), 401);
  }).pipe(Effect.provide(layerServer)),
);

it.live("headers that could push out Tailscale's mark get no answer", () =>
  Effect.gen(function* () {
    const filler = Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`a${i}`, "1"]));
    assert.strictEqual((yield* ask("GET", "/pair", { ...filler })).status, 431);
  }).pipe(Effect.provide(layerServer)),
);

it.live("an open connection from the internet ends when it is turned off", () =>
  Effect.gen(function* () {
    yield* setOpen(true);
    const url = `ws://${yield* address}/ws`;
    const connect = (headers: Readonly<Record<string, string>>) =>
      Effect.callback<WebSocket>((resume) => {
        const socket = new WebSocket(url, { headers } as never);
        socket.addEventListener("open", () => resume(Effect.succeed(socket)));
        socket.addEventListener("error", (event) => resume(Effect.die(event)));
      });
    const stranger = yield* connect(STRANGER);
    const member = yield* connect(MEMBER);
    const ended = Effect.callback<string>((resume) => {
      stranger.addEventListener("close", () => resume(Effect.succeed("ended")));
    });
    yield* setOpen(false);
    assert.strictEqual(yield* ended.pipe(Effect.timeout("5 seconds")), "ended");
    assert.strictEqual(member.readyState, WebSocket.OPEN);
    member.close();
  }).pipe(Effect.provide(layerServer)),
);
