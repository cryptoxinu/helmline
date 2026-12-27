/** Upstream's words for Steer. The turn is not stopped: the agent reads the message between two steps. */
const MISLEADING = "Interrupt what the agent is doing";

/** @param text upstream's words, which stay as they are in another language */
export const steerInWords = (text: string): string =>
  text === MISLEADING ? "Joins the work under way" : text;
