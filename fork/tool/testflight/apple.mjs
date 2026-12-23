// App Store Connect: whether the app exists there, which build numbers are taken, and what becomes
// of an upload.
import * as crypto from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

const API = "https://api.appstoreconnect.apple.com/v1";
const TOKEN_LASTS_SECONDS = 10 * 60;
const LOOK_AGAIN_MS = 30_000;
const PATIENCE_MS = 45 * 60_000;

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** @param key `{ keyId, issuer, pem }` of an App Store Connect key */
export function signedToken({ keyId, issuer, pem }, seconds) {
  const claims = {
    iss: issuer,
    iat: seconds,
    exp: seconds + TOKEN_LASTS_SECONDS,
    aud: "appstoreconnect-v1",
  };
  const text = `${encode({ alg: "ES256", kid: keyId, typ: "JWT" })}.${encode(claims)}`;
  const how = { key: pem, dsaEncoding: "ieee-p1363" };
  const signature = crypto.sign("sha256", Buffer.from(text), how).toString("base64url");
  return `${text}.${signature}`;
}

export function connect(key, { request = fetch, now = Date.now } = {}) {
  async function get(where, query) {
    const token = signedToken(key, Math.floor(now() / 1000));
    const headers = { authorization: `Bearer ${token}`, accept: "application/json" };
    const answer = await request(`${API}/${where}?${new URLSearchParams(query)}`, { headers });
    if (answer.ok) return (await answer.json()).data;
    const text = (await answer.text()).slice(0, 300);
    if (answer.status === 401) throw new Error(`Apple does not accept this key: ${text}`);
    throw new Error(`App Store Connect answered ${answer.status} for ${where}: ${text}`);
  }

  /** @returns Apple's id of the app */
  async function appId(bundleId) {
    // Apple's filter also finds ids that only begin the same way.
    const apps = await get("apps", { "filter[bundleId]": bundleId });
    const app = apps.find(({ attributes }) => attributes.bundleId === bundleId);
    if (!app) {
      throw new Error(
        `App Store Connect has no app ${bundleId}. Make it there once: Apps, +, New App; ` +
          `docs/fork/APPLE-SETUP.md has the steps`,
      );
    }
    return app.id;
  }

  async function nextBuild(app) {
    const query = { "filter[app]": app, sort: "-uploadedDate", limit: "200" };
    const taken = (await get("builds", query)).map(({ attributes }) => Number(attributes.version));
    return Math.max(0, ...taken.filter(Number.isSafeInteger)) + 1;
  }

  /** Apple looks through an upload for some minutes before a phone can install it. */
  async function untilReady(app, build) {
    const deadline = now() + PATIENCE_MS;
    while (now() < deadline) {
      const query = { "filter[app]": app, "filter[version]": String(build) };
      const state = (await get("builds", query))[0]?.attributes.processingState;
      if (state === "VALID") return;
      if (state === "INVALID" || state === "FAILED")
        throw new Error(`Apple refused build ${build}; the reason is in the email it sent`);
      await sleep(LOOK_AGAIN_MS);
    }
    throw new Error(`Apple is still looking through build ${build}; see TestFlight later`);
  }

  return { appId, nextBuild, untilReady };
}
