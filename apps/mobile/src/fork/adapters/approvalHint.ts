/** Upstream's sentences for the message box on an approval, cut off halfway on every phone. */
const TOO_LONG: ReadonlySet<string> = new Set([
  "Send a message to decline and redirect the agent",
  "Send feedback to decline this request",
]);

/** @param text upstream's words, which stay as they are in another language */
export const insteadOfApproval = (text: string): string =>
  TOO_LONG.has(text) ? "Or say what to do instead" : text;
