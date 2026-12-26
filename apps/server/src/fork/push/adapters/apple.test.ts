// oxlint-disable-next-line effecttsgo/node-builtin-import -- Apple's side of the test.
import * as NodeCrypto from "node:crypto";
import * as NodeHttp2 from "node:http2";
import type * as NodeNet from "node:net";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import type { Phone } from "../contract.ts";
import { cardPayload, payload, send, signedToken } from "./apple.ts";

const PHONE: Phone = {
  id: "p1",
  name: "Phone",
  token: "aabb",
  app: "com.example.helmline",
  sandbox: false,
  results: true,
  card: null,
};
const NOTE = {
  id: "t 1 question q1",
  title: "Fix the login",
  body: "Has a question for you",
  threadId: "t 1",
};

/** Apple, as far as one message can tell: it keeps what it was asked and gives `status`. */
const apple = (status: number, reason: string) =>
  Effect.acquireRelease(
    Effect.promise(async () => {
      const seen: Array<{ headers: NodeHttp2.IncomingHttpHeaders; body: string }> = [];
      const server = NodeHttp2.createServer();
      server.on("stream", (stream, headers) => {
        let body = "";
        stream.setEncoding("utf8");
        stream.on("data", (chunk: string) => (body += chunk));
        stream.on("end", () => {
          seen.push({ headers, body });
          stream.respond({ ":status": status });
          stream.end(reason === "" ? "" : JSON.stringify({ reason }));
        });
      });
      await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
      const host = `http://127.0.0.1:${(server.address() as NodeNet.AddressInfo).port}`;
      return { seen, host, server };
    }),
    ({ server }) => Effect.promise(() => new Promise((done) => server.close(done))),
  );

const message = {
  kind: "alert" as const,
  phone: PHONE,
  token: "signed",
  body: payload(NOTE, "mac"),
  isUrgent: true,
  sameAs: NOTE.id,
  now: 1000,
};
const only = (host: string) => ({ live: host, sandbox: host });

it("a message about no thread names none, so that a tap just opens the app", () => {
  assert.deepStrictEqual(payload({ ...NOTE, threadId: null }, "mac"), {
    aps: {
      alert: { title: NOTE.title, body: NOTE.body },
      sound: "default",
      "thread-id": "computer",
      "interruption-level": "time-sensitive",
    },
  });
});

it("signs with the key so that Apple can check it", () => {
  const { privateKey, publicKey } = NodeCrypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
  const [header, claims, signature] = signedToken(
    { teamId: "TEAM000000", keyId: "KEY0000000", pem },
    1000,
  ).split(".");
  const read = (part = "") => JSON.parse(Buffer.from(part, "base64url").toString());
  assert.deepStrictEqual(read(header), { alg: "ES256", kid: "KEY0000000" });
  assert.deepStrictEqual(read(claims), { iss: "TEAM000000", iat: 1000 });
  const isGenuine = NodeCrypto.verify(
    "sha256",
    Buffer.from(`${header}.${claims}`),
    { key: publicKey, dsaEncoding: "ieee-p1363" },
    Buffer.from(signature ?? "", "base64url"),
  );
  assert.isTrue(isGenuine);
});

it.live("one message goes to one phone and opens its thread", () =>
  Effect.gen(function* () {
    const { seen, host } = yield* apple(200, "");
    assert.strictEqual(yield* Effect.promise(() => send(message, only(host))), "sent");
    const [{ headers, body } = { headers: {}, body: "{}" }] = seen;
    assert.strictEqual(headers[":path"], "/3/device/aabb");
    assert.strictEqual(headers["apns-topic"], PHONE.app);
    // A SHA-256; Apple takes up to 64 characters.
    assert.match(String(headers["apns-collapse-id"]), /^[\w-]{43}$/);
    assert.strictEqual(headers.authorization, "bearer signed");
    const { aps, body: data } = JSON.parse(body);
    assert.deepStrictEqual(aps.alert, { title: NOTE.title, body: NOTE.body });
    assert.strictEqual(data.deepLink, "/threads/mac/t%201");
  }).pipe(Effect.scoped),
);

it.live("a card goes to its own address, in the shape that the app reads", () =>
  Effect.gen(function* () {
    const { seen, host } = yield* apple(200, "");
    const card = {
      title: "App",
      subtitle: "1 working or waiting",
      activeCount: 1,
      updatedAt: "2026-01-01T12:00:00.000Z",
      activities: [],
    };
    const phone = { ...PHONE, token: "ccdd" };
    const body = cardPayload(card, 1000);
    const show = {
      ...message,
      phone,
      kind: "liveactivity" as const,
      body,
      isUrgent: false,
      sameAs: null,
    };
    assert.strictEqual(yield* Effect.promise(() => send(show, only(host))), "sent");
    const [{ headers, body: text } = { headers: {}, body: "{}" }] = seen;
    assert.strictEqual(headers[":path"], "/3/device/ccdd");
    assert.strictEqual(headers["apns-topic"], `${PHONE.app}.push-type.liveactivity`);
    assert.strictEqual(headers["apns-push-type"], "liveactivity");
    assert.isUndefined(headers["apns-collapse-id"]);
    assert.strictEqual(headers["apns-priority"], "5");
    const { aps } = JSON.parse(text);
    assert.strictEqual(aps.event, "update");
    assert.strictEqual(aps["stale-date"], 1600);
    assert.deepStrictEqual(JSON.parse(aps["content-state"].props), card);
    assert.deepStrictEqual(cardPayload(null, 1000), {
      aps: { timestamp: 1000, event: "end", "dismissal-date": 1000 },
    });
  }).pipe(Effect.scoped),
);

it.live("a phone that one address does not know is tried at the other", () =>
  Effect.gen(function* () {
    const unknown = yield* apple(400, "BadDeviceToken");
    const known = yield* apple(200, "");
    const hosts = { live: unknown.host, sandbox: known.host };
    assert.strictEqual(yield* Effect.promise(() => send(message, hosts)), "sent");
    assert.strictEqual(yield* Effect.promise(() => send(message, only(unknown.host))), "gone");
  }).pipe(Effect.scoped),
);

it.live("a key that is for one address only does not hide what the other says", () =>
  Effect.gen(function* () {
    const refused = yield* apple(403, "BadEnvironmentKeyInToken");
    const known = yield* apple(200, "");
    const unknown = yield* apple(400, "BadDeviceToken");
    const sandbox = refused.host;
    const first = { ...message, phone: { ...PHONE, sandbox: true } };
    const sent = yield* Effect.promise(() => send(first, { live: known.host, sandbox }));
    assert.strictEqual(sent, "sent");
    const gone = yield* Effect.promise(() => send(message, { live: unknown.host, sandbox }));
    assert.strictEqual(gone, "gone");
    const error = yield* Effect.promise(() => send(message, only(sandbox)).catch(String));
    assert.include(error, "BadEnvironmentKeyInToken");
  }).pipe(Effect.scoped),
);

it.live("a phone without the app is gone, and any other refusal is an error", () =>
  Effect.gen(function* () {
    const gone = yield* apple(410, "Unregistered");
    assert.strictEqual(yield* Effect.promise(() => send(message, only(gone.host))), "gone");
    const refused = yield* apple(403, "InvalidProviderToken");
    const error = yield* Effect.promise(() => send(message, only(refused.host)).catch(String));
    assert.include(error, "403");
  }).pipe(Effect.scoped),
);
