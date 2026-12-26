// The guard at the server's own door: every request passes it before any route sees it.
import * as NodeHttpServerRequest from "@effect/platform-node/NodeHttpServerRequest";
import { isWanted } from "@t3tools/fork-core/internet";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as ServerSettings from "../../../serverSettings.ts";
import type { Guard } from "../port.ts";

/** True while a request from the internet is answered. The sign-in asks, and pairs nobody then. */
export const FromInternet = Context.Reference<boolean>("helmline/FromInternet", {
  defaultValue: () => false,
});

/** An open connection ends this soon after the switch is turned off. */
const LOOKS_EVERY = "1 second";

/**
 * Some versions of Node drop every header after the thousandth without a word. Tailscale's mark
 * could be among them, so a request that comes anywhere near is answered by nobody.
 */
const MOST_HEADERS = 200;

const tooManyHeaders = HttpServerResponse.empty({ status: 431 });
const nothingHere = HttpServerResponse.text("Not Found", { status: 404 });

export const layer = (guard: Guard) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const settings = yield* ServerSettings.ServerSettingsService;
      // Settings that cannot be read keep it shut.
      const isOpen = Effect.gen(function* () {
        const { openToInternetUntil: until } = yield* settings.getSettings;
        return isWanted({ until }, yield* Clock.currentTimeMillis);
      }).pipe(Effect.orElseSucceed(() => false));
      const shut = isOpen.pipe(
        Effect.delay(LOOKS_EVERY),
        Effect.repeat({ while: (open) => open }),
        Effect.as(HttpServerResponse.empty()),
      );
      return HttpRouter.middleware(
        (answer) =>
          Effect.gen(function* () {
            const request = yield* HttpServerRequest.HttpServerRequest;
            const { rawHeaders } = NodeHttpServerRequest.toIncomingMessage(request);
            if (rawHeaders.length / 2 > MOST_HEADERS) return tooManyHeaders;
            const open = yield* isOpen;
            if (!guard.isFromInternet(request.headers, open)) return yield* answer;
            const isAllowed =
              guard.isForPairedPhones(request.method, request.url) &&
              guard.mayBeSigned(request.headers);
            if (!open || !isAllowed) return nothingHere;
            return yield* answer.pipe(
              Effect.provideService(FromInternet, true),
              Effect.raceFirst(shut),
            );
          }),
        { global: true },
      );
    }),
  );
