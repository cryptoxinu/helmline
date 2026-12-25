// Apple's push service, which takes HTTP/2 only and a token signed with the key of a developer
// account. Nobody stands in between.
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect's Crypto cannot sign with a key file.
import * as NodeCrypto from "node:crypto";
import * as NodeHttp2 from "node:http2";
import type { Card } from "@t3tools/fork-core/card";
import type { Note, Phone } from "../contract.ts";

export interface AppleKey {
  readonly teamId: string;
  readonly keyId: string;
  /** The text of the `.p8` file. */
  readonly pem: string;
}

const HOSTS = {
  live: "https://api.push.apple.com",
  sandbox: "https://api.sandbox.push.apple.com",
} as const;

const TIMEOUT_MS = 10_000;
/** A phone that is off gets the message when it is back within the hour, or not at all. */
const KEEP_FOR_SECONDS = 3600;
const GONE = 410;
/** What Apple says of a phone that belongs to its other address. */
const ELSEWHERE = "BadDeviceToken";
/** What Apple says when the key was made for its other address only. */
const NOT_THIS_KEY = "BadEnvironmentKeyInToken";

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** The signed token. Apple accepts one for an hour and refuses a new one for every message. */
export function signedToken({ teamId, keyId, pem }: AppleKey, seconds: number): string {
  const text = `${encode({ alg: "ES256", kid: keyId })}.${encode({ iss: teamId, iat: seconds })}`;
  const signature = NodeCrypto.sign("sha256", Buffer.from(text), {
    key: pem,
    dsaEncoding: "ieee-p1363",
  });
  return `${text}.${signature.toString("base64url")}`;
}

/** Whether the file holds a key that Apple's kind of signature can be made with. */
export function isUsable(pem: string): boolean {
  try {
    return NodeCrypto.createPrivateKey(pem).asymmetricKeyDetails?.namedCurve === "prime256v1";
  } catch {
    return false;
  }
}

/** The app opens `deepLink` when the message is tapped, or just itself without one. */
export const payload = (note: Note, environmentId: string) => ({
  aps: {
    alert: { title: note.title, body: note.body },
    sound: "default",
    "thread-id": note.threadId ?? "computer",
    "interruption-level": "time-sensitive",
  },
  ...(note.threadId === null
    ? {}
    : {
        body: {
          environmentId,
          threadId: note.threadId,
          deepLink: `/threads/${encodeURIComponent(environmentId)}/${encodeURIComponent(note.threadId)}`,
        },
      }),
});

/** The name under which the app registered the layout of its card. */
const CARD_LAYOUT = "AgentActivity";
const CARD_GREYS_OUT_AFTER_SECONDS = 10 * 60;

/** @param card null takes it off the Lock Screen */
export const cardPayload = (card: Card | null, now: number) => ({
  aps:
    card === null
      ? { timestamp: now, event: "end", "dismissal-date": now }
      : {
          timestamp: now,
          event: "update",
          "content-state": { name: CARD_LAYOUT, props: JSON.stringify(card) },
          "stale-date": now + CARD_GREYS_OUT_AFTER_SECONDS,
        },
});

interface Message {
  readonly phone: Pick<Phone, "token" | "app" | "sandbox">;
  /** A card has an address of its own, which goes in place of the phone's. */
  readonly kind: "alert" | "liveactivity";
  readonly token: string;
  readonly body: object;
  /** Apple allows only so many of these for a card. */
  readonly isUrgent: boolean;
  /** Two messages with the same text here show as one, so one that may have arrived can go again. */
  readonly sameAs: string | null;
  /** In epoch seconds. */
  readonly now: number;
}

/** Both addresses in turn: which one knows the phone depends on how its app was signed. */
export async function send(
  message: Message,
  hosts: { readonly live: string; readonly sandbox: string } = HOSTS,
): Promise<"sent" | "gone"> {
  const { live, sandbox } = hosts;
  let isUnknown = false;
  for (const host of message.phone.sandbox ? [sandbox, live] : [live, sandbox]) {
    const answer = await sendTo(host, message);
    if (answer === "sent" || answer === "gone") return answer;
    isUnknown ||= answer === "elsewhere";
  }
  if (!isUnknown) throw new Error(`Apple answered ${NOT_THIS_KEY} at both addresses`);
  return "gone";
}

/** Apple takes 64 bytes. */
const shortened = (id: string) => NodeCrypto.createHash("sha256").update(id).digest("base64url");

function sendTo(
  host: string,
  { phone, kind, token, body, isUrgent, sameAs, now }: Message,
): Promise<"sent" | "gone" | "elsewhere" | "not this key"> {
  return new Promise((resolve, reject) => {
    const session = NodeHttp2.connect(host);
    const fail = (error: Error) => {
      session.destroy();
      reject(error);
    };
    session.on("error", fail);
    session.setTimeout(TIMEOUT_MS, () => fail(new Error("Apple did not answer in time")));
    const request = session.request({
      ":method": "POST",
      ":path": `/3/device/${encodeURIComponent(phone.token)}`,
      authorization: `bearer ${token}`,
      "apns-topic": kind === "alert" ? phone.app : `${phone.app}.push-type.liveactivity`,
      "apns-push-type": kind,
      "apns-priority": isUrgent ? "10" : "5",
      "apns-expiration": String(now + KEEP_FOR_SECONDS),
      ...(sameAs === null ? {} : { "apns-collapse-id": shortened(sameAs) }),
    });
    let status = 0;
    let answer = "";
    request.setEncoding("utf8");
    request.on("response", (headers) => (status = headers[":status"] ?? 0));
    request.on("data", (chunk: string) => (answer += chunk));
    request.on("error", fail);
    request.on("end", () => {
      session.close();
      if (status === 200) resolve("sent");
      else if (status === GONE) resolve("gone");
      else if (answer.includes(ELSEWHERE)) resolve("elsewhere");
      else if (answer.includes(NOT_THIS_KEY)) resolve("not this key");
      else reject(new Error(`Apple answered ${status} ${answer.slice(0, 200)}`));
    });
    request.end(JSON.stringify(body));
  });
}
