// What an unknown computer on the internet may ask for: only what a paired phone needs. Everything
// here checks a key by itself. Without one, two answer: which Mac this is, and "not signed in".
// The web app, its sign-in, pairing, the preview of local pages and the tools for agents are not here.

const ALLOWED: ReadonlyArray<readonly [method: string, path: RegExp]> = [
  ["GET", /^\/\.well-known\/t3\/environment$/],
  // Only to renew a phone's key. The sign-in itself refuses a pairing code from the internet.
  ["POST", /^\/oauth\/token$/],
  ["GET", /^\/api\/auth\/session$/],
  // Only the kind that is bound to the phone's key; the path without a use gives one that is not.
  ["POST", /^\/api\/auth\/websocket-ticket\/rpc$/],
  ["GET", /^\/ws$/],
  ["GET", /^\/api\/orchestration\/shell$/],
  ["GET", /^\/api\/orchestration\/threads\/[^/]+(\/(transcript|bounded|history))?$/],
  ["POST", /^\/api\/pull-requests\/diff$/],
  // Their addresses carry a signature that only this Mac can make, and that runs out.
  ["GET", /^\/api\/assets\/[^/]+\/.+$/],
  ["POST", /^\/api\/attachments\/upload\/[^/]+$/],
];

/** @param url as it came in: a path, with or without a query */
export function isForPairedPhones(method: string, url: string): boolean {
  const [path = ""] = url.split("?", 1);
  return ALLOWED.some(([allowed, pattern]) => allowed === method && pattern.test(path));
}

/**
 * A key that somebody copied must be worth nothing on the internet. A paired phone signs each
 * request with a key that never leaves it (DPoP); a browser's cookie and a bare token do without.
 */
export function mayBeSigned(headers: Readonly<Record<string, string | undefined>>): boolean {
  const { authorization, cookie } = headers;
  return cookie === undefined && (authorization === undefined || /^dpop /i.test(authorization));
}

/**
 * Tailscale marks what comes from the internet, and removes that mark and the name of a Tailscale
 * user when a stranger sends them along.
 *
 * @param isOpen whether this Mac is open to the internet; then whoever comes through a proxy
 *   without a Tailscale name counts as a stranger too
 */
export function isFromInternet(
  headers: Readonly<Record<string, string | undefined>>,
  isOpen: boolean,
): boolean {
  if (headers["tailscale-funnel-request"] !== undefined) return true;
  const isForwarded = headers["x-forwarded-for"] !== undefined;
  return isOpen && isForwarded && headers["tailscale-user-login"] === undefined;
}
