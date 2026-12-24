// What an agent reads above a message that reaches it in the middle of its work.

/** A provider reads commands and skills from the start of a prompt, so nothing may stand before them. */
const COMMAND = /^\s*(?:\/[^\s/]+(?:\s|$)|\p{Sc}[\w:-]*[a-zA-Z])/u;

const NOTE = `[Helmline: this arrived while you are working. It adds to your current task and does not replace it, unless it says to stop or to change direction. If it changes the step you are on, act on it now. Otherwise put it on your task list, finish that step, and carry on. Before you end the turn, deal with both: what you were doing and this.]`;

/** The message as the agent gets it. The thread shows it as it was typed. */
export function steerText(text: string): string {
  return text === "" || COMMAND.test(text) ? text : `${NOTE}\n\n${text}`;
}
