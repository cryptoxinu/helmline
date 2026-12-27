// Which waiting messages join the turn that is running, and when.

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/**
 * People send one thought in several messages. They go together once nothing has followed for a
 * minute, which also leaves time to edit or delete one, but never later than three minutes.
 */
const PERSON_QUIET_MS = MINUTE;
const PERSON_LONGEST_MS = 3 * MINUTE;

/** Agents report often and none of it is urgent, so theirs arrive together and seldom. */
const AGENT_WAIT_MS = 3 * MINUTE;
export const AGENT_GAP_MS = 5 * MINUTE;
const MOST_AT_ONCE = 10;

export interface WaitingMessage {
  readonly runId: string;
  /** Whose messages must stay in order: the person, or one agent. */
  readonly sender: string;
  readonly isFromPerson: boolean;
  /** When it was sent, in epoch milliseconds. */
  readonly at: number;
  /** False for what needs a turn of its own: Queue, a command, a scheduled task, another model. */
  readonly canJoin: boolean;
}

/** Up to the first message of each sender that has to wait: nobody's words may overtake each other. */
function inOrder(waiting: ReadonlyArray<WaitingMessage>): ReadonlyArray<WaitingMessage> {
  const blocked = new Set<string>();
  return waiting.filter(({ sender, canJoin }) => {
    if (!canJoin) blocked.add(sender);
    return !blocked.has(sender);
  });
}

/**
 * @param waiting in the order of the queue
 * @param calmSince when the turn began or last got messages from agents, whichever is later
 * @returns the messages to hand over now, the person's first
 */
export function chooseJoining(input: {
  readonly waiting: ReadonlyArray<WaitingMessage>;
  readonly calmSince: number;
  readonly now: number;
}): ReadonlyArray<WaitingMessage> {
  const { waiting, calmSince, now } = input;
  const ready = inOrder(waiting);
  const people = ready.filter(({ isFromPerson }) => isFromPerson);
  // A turn that agents keep feeding never ends, and what needs its own turn waits for that end.
  const isEndAwaited = waiting.some(({ canJoin }) => !canJoin);
  const agents = isEndAwaited ? [] : ready.filter(({ isFromPerson }) => !isFromPerson);
  const waited = (messages: ReadonlyArray<WaitingMessage>) =>
    messages.length === 0 ? null : now - Math.min(...messages.map(({ at }) => at));
  const quiet = now - Math.max(...people.map(({ at }) => at));
  const personWaited = waited(people);
  const isPersonsTurn =
    personWaited !== null && (quiet >= PERSON_QUIET_MS || personWaited >= PERSON_LONGEST_MS);
  const isAgentsTurn = (waited(agents) ?? 0) >= AGENT_WAIT_MS && now - calmSince >= AGENT_GAP_MS;
  return [...(isPersonsTurn ? people : []), ...(isAgentsTurn ? agents : [])].slice(0, MOST_AT_ONCE);
}
