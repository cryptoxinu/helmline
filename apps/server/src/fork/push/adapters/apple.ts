// Apple's push service, which takes HTTP/2 only and a token signed with the key of a developer
// account. Nobody stands in between.
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect's Crypto cannot sign with a key file.
import * as NodeCrypto from "node:crypto";
import * as NodeHttp2 from "node:http2";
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

/** The app opens `deepLink` when the message is tapped. */
export const payload = (note: Note, environmentId: string) => ({
  aps: {
    alert: { title: note.title, body: note.body },
    sound: "default",
    "thread-id": note.threadId,
    "interruption-level": "time-sensitive",
  },
  body: {
    environmentId,
    threadId: note.threadId,
    deepLink: `/threads/${encodeURIComponent(environmentId)}/${encodeURIComponent(note.threadId)}`,
  },
});

interface Message {
  readonly phone: Phone;
  readonly token: string;
  readonly body: object;
  /** In epoch seconds. */
  readonly now: number;
  readonly host?: string;
}

export function send({ phone, token, body, now, host }: Message): Promise<"sent" | "gone"> {
  return new Promise((resolve, reject) => {
    const session = NodeHttp2.connect(host ?? (phone.sandbox ? HOSTS.sandbox : HOSTS.live));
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
      "apns-topic": phone.app,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-expiration": String(now + KEEP_FOR_SECONDS),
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
      else if (status === GONE || answer.includes("BadDeviceToken")) resolve("gone");
      else reject(new Error(`Apple answered ${status} ${answer.slice(0, 200)}`));
    });
    request.end(JSON.stringify(body));
  });
}
