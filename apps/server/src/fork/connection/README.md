# Connection

A turn that the network cut off goes on by itself. Upstream leaves it failed: nothing resumes it when the connection is back, there is no Resume button for it, and a parent is told at once that its helper failed.

- **Which turns** (`contract.ts`). The provider got no answer at all, or Claude's program did not come up in time. Not a limit, a refusal, a sign-in or a program that crashed.
- **How.** Upstream already has a step that continues a turn after a restart: durable, stopped by Stop, by a newer message, by Settle, Snooze and Archive, and with a prompt that tells the agent to check what took effect before it repeats anything. The rules in `fork/rules/connection.mjs` let that step take these turns too. While it waits, a helper's task stays open for its parent, so the parent does not start the same work a second time.
- **How often.** After 1, 5, 15 and 30 minutes, and then no more: the thread stays failed and the parent gets the reason. The agents retry by themselves for some minutes before each failure, so this covers about an hour. A try without a connection reaches no model and costs nothing.
- **A message sent meanwhile** starts at once and replaces the waiting try.
- **A message the agent never got** (Claude did not come up) is in the next try as missed history.
- It follows the setting that continues threads after an update.

Take the rules out and a lost connection is upstream's again.
