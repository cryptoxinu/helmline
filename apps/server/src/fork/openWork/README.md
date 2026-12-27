# Open work

When a thread goes on with another model, or in a new session, upstream hands over the conversation, but neither the
agent's own task list nor the delegated tasks that are still running. The next model then plans again or starts a helper
twice. Here the turn that carries the handoff also carries both, from what upstream already stores: the open steps of the
newest task list, which is the list the plan bar counts, and the live delegated tasks with their IDs.

There is no tool, no instruction and no file of ours. An ordinary turn reads nothing and carries nothing.

- **Port:** `getThreadRecords` of upstream's projection store.
- **Hook:** one line in `ProviderTurnStartService.ts`, from `fork/rules/openWork.mjs`. Upstream repeats a handoff until a
  turn took it, and the note goes with it.
- **How it fails:** when the read fails, the turn starts without the note and the log says so. A list with more than 30
  open steps is cut, with the call that reads the rest.
- **An old list:** only one from a turn that this handoff hands over counts, never one that was taken back. When later
  turns did not touch it, the note says so.
