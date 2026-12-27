# Open work

When a thread goes on with another model, or in a new session, upstream hands over the conversation, but neither the
agent's own task list nor the delegated tasks that are still running. The next model then plans again or starts a helper
twice. Here the turn that carries the handoff also carries both, from what upstream already stores: the open steps of the
newest task list, which is the list the plan bar counts, and the live delegated tasks with their IDs.

There is no tool, no instruction and no file of ours. An ordinary turn reads nothing and carries nothing.

- **Port:** `getThreadRecords` of upstream's projection store.
- **Hooks:** two in `ProviderTurnStartService.ts`, from `fork/rules/openWork.mjs`: one takes the note out of the room that
  upstream gives a handoff, one puts it in the prompt. Upstream repeats a handoff until a turn took it, and the note goes
  with it.
- **Size:** at most a quarter of that room, with fewer steps when it is small, and no note below 4,000 bytes.
- **How it fails:** when the read fails, the turn starts without the note and the log says so. The history then still
  names each delegated task at work, as it does for any that the note has no room for. A list with more than 30
  open steps is cut, with the call that reads the rest.
- **An old list:** only one from a turn that this handoff hands over counts, never one that was taken back or one
  that only shares its number with a turn of a merged fork. When later
  turns did not touch it, the note says so.
