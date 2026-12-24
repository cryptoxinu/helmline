// Why pairing with a Mac failed, in words.

/**
 * A Mac that gives no answer is by far the most common failure, and upstream reports it with the
 * request itself. Every other reason already is a sentence.
 */
export function pairingFailure(reason: string | null): string | null {
  if (reason === null || !reason.includes("HttpClientError: Transport")) return reason;
  return "Your Mac did not answer. Check that it is awake with Helmline open, and that Tailscale is on both there and on this phone.";
}

/**
 * The way to the code, as the Mac's own menus name it.
 *
 * @param text upstream's words, which stay as they are in another language
 */
export const whereToScan = (text: string): string =>
  text.startsWith("On desktop, open")
    ? "On your Mac, open Helmline, then Settings, and click Connect iPhone."
    : text;
