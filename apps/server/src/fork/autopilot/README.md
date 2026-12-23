# Autopilot

When an account reaches its limit in the middle of a thread, the thread carries on with another account by itself.

- **When.** A run ended at a usage limit that has not refilled, the thread is not settled, archived or snoozed, and nothing in it waits for an answer.
- **Which account.** `contract.ts`: first another account of the same vendor, so the model stays; then another vendor. It must report its limits and have more than 5% left. Among several, the one whose longest limit refills soonest.
- **How.** The same command as changing the account by hand and pressing Resume. A message that never reached the model is sent again, the queue goes on, and the thread shows one line that says what happened.
- **No room anywhere.** Nothing happens here. Upstream resumes the thread when its own limit refills.
- **Settings.** `switchAccountsAtLimit` and `switchProvidersAtLimit`, both on.
- **Undo.** Choose the other account in the message box. A run is moved once at most.

Port: `port.ts`, answered by `adapters/orchestrator.ts`. If a move is refused, the thread stays stopped and the log says why; it is tried again after five minutes.
