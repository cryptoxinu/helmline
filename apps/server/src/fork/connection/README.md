# Connection

A turn that the network cut off goes on by itself. Upstream leaves it failed: nothing resumes it when the connection is back, there is no Resume button for it, and a parent is told at once that its helper failed.

- **Which turns** (`adapters/failure.ts`). The provider got no answer at all, or Claude's program did not come up in time. It needs proof, a code or the words for it: upstream gives a program that crashed the same class. Not a limit, a refusal or a sign-in either.
- **How.** Upstream already has a step that continues a turn after a restart: durable, stopped by Stop, by a newer message, by Settle, Snooze and Archive, and with a prompt that tells the agent to check what took effect before it repeats anything. The rules in `fork/rules/connection.mjs` let that step take these turns too. While it waits, a helper's task stays open for its parent, so the parent does not start the same work a second time.
- **How often** (`contract.ts`). After 1, 5, 15, 60 and 180 minutes, and then no more: the thread stays failed and the parent gets the reason. The waits grow so that an outage of about four hours is covered without watching the network. The other side of that: after a long outage it can take up to three hours to go on. A message starts the thread at once.
- **A message sent meanwhile** starts at once and replaces the waiting try, also for a helper's result that waited for it.
- **On screen.** A bar above the message box on the Mac and the phone says when the turn goes on, with a Stop (`fork/connection/WaitBar.tsx` in both apps). The time is in the thread's `limitRecovery`, upstream's field for the same thing at a usage limit; it is written together with the try, and upstream's Stop takes it back. Home, the Lock Screen and every thread list count such a thread as waiting, not failed. With the setting off there is no bar.
- **Stop** ends the waiting try at once, and a parent hears of it then.
- **Order.** The failure and the try are written apart. The try is decided under the thread's lock and is not made once a newer turn has started; who asks in between gets the try written first (`hasTry`).
- **Queued messages** wait for the try and run after it. If no try succeeds they are held, as after any failure. What the person's own Stop holds is never touched.
- **A message the agent never got** (Claude did not come up) is in the next try as missed history.
- It follows the setting that continues threads after an update. With that off there is no try, and a parent hears of the failure at once.

Take the rules out and a lost connection is upstream's again.
