# Inbox

Upstream sends a waiting message when the turn ends. A turn can last all day, and once a message has waited five minutes, no agent's message joins the turn any more either, so the queue only grows. Here waiting messages join the turn that is running, between two of its steps. Nothing is cut off.

- **Your messages.** Once you have sent nothing more for a minute, all of them together; three minutes after the first at the latest. Until then you can edit, reorder or delete them.
- **Messages from other agents.** After three minutes, up to ten together, and at most every five minutes, so that reports do not pull the agent out of its work.
- **Order.** Yours go first. A sender's messages never overtake each other: behind one that has to wait, that sender's others wait too.
- **What still waits for its own turn.** Commands such as `/review`, skills, scheduled tasks, a fresh session, a request for data as a result, and a message for another model or account.
- **When nothing joins.** The turn waits for your answer, compacts, or runs in an agent that would have to stop for a message. Also after Stop, while the queue is held.
- **Not losing the thread.** Above every message that joins, also one you send with Steer, the agent reads that it adds to the current task and does not replace it, unless it says so. The text is in `packages/fork-core/src/steer.ts`; the thread shows only what you typed.

`contract.ts` decides, `sweep.ts` acts, `adapters/orchestrator.ts` answers `port.ts` with upstream's own careful command for scheduled tasks, which refuses rather than stop, reorder or restart anything. Refused messages stay queued and are offered again after a minute. Hook for the text: `steer-adds` in `fork/rules/server.mjs`. Take `Inbox.layer` out of `compose.ts` and the queue is upstream's again.
