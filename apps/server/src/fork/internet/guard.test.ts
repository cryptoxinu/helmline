import { assert, it } from "vite-plus/test";
import { isForPairedPhones, isFromInternet, mayBeSigned } from "./guard.ts";

it("lets through what a paired phone needs", () => {
  const needed = [
    "GET /.well-known/t3/environment",
    "POST /oauth/token",
    "POST /api/auth/websocket-ticket/rpc",
    "GET /ws?wsTicket=abc",
    "GET /api/orchestration/shell?limit=5",
    "GET /api/orchestration/threads/thread-1",
    "GET /api/orchestration/threads/thread-1/bounded?turns=3",
    "GET /api/assets/token/picture.png",
    "POST /api/attachments/upload/token",
  ];
  for (const one of needed) {
    const [method = "", url = ""] = one.split(" ");
    assert.isTrue(isForPairedPhones(method, url), one);
  }
});

it("refuses everything else, however it is written", () => {
  const refused = [
    "GET /",
    "GET /pair",
    "GET /index.html",
    "GET /settings/connections",
    "HEAD /.well-known/t3/environment",
    "GET /oauth/token",
    "POST /oauth/token/",
    "POST //oauth/token",
    "POST /OAUTH/token",
    "OPTIONS /oauth/token",
    "POST /api/auth/browser-session",
    "POST /api/auth/pairing-token",
    "POST /api/auth/websocket-ticket",
    "POST /api/auth/websocket-ticket/media",
    "GET /oauth/mcp/authorize",
    "POST /oauth/mcp/token",
    "GET /.well-known/oauth-authorization-server",
    "POST /mcp",
    "POST /mcp-gateway/anything",
    "POST /api/hooks/id/token",
    "GET /api/projects",
    "GET /api/device-hub/x",
    "GET /api/preview/tunnel",
    "GET /api/orchestration/threads/a/b/c",
    "GET /ws/",
    "GET http://mac.example/ws",
    "GET /x?/ws",
  ];
  for (const one of refused) {
    const [method = "", url = ""] = one.split(" ");
    assert.isFalse(isForPairedPhones(method, url), one);
  }
});

it("takes no cookie and no bare token, which work for whoever copied them", () => {
  assert.isTrue(mayBeSigned({}));
  assert.isTrue(mayBeSigned({ authorization: "DPoP abc", dpop: "proof" }));
  assert.isFalse(mayBeSigned({ authorization: "Bearer abc" }));
  assert.isFalse(mayBeSigned({ authorization: "abc" }));
  assert.isFalse(mayBeSigned({ authorization: "DPoP abc", cookie: "session=abc" }));
});

it("knows a stranger by Tailscale's mark, and without it by the missing name", () => {
  const forwarded = { "x-forwarded-for": "203.0.113.9" };
  const member = { ...forwarded, "tailscale-user-login": "someone" };
  assert.isTrue(isFromInternet({ "tailscale-funnel-request": "?1" }, false));
  assert.isTrue(isFromInternet({ ...member, "tailscale-funnel-request": "?1" }, true));
  assert.isTrue(isFromInternet(forwarded, true));
  assert.isFalse(isFromInternet(forwarded, false));
  assert.isFalse(isFromInternet(member, true));
  assert.isFalse(isFromInternet({}, true));
});
