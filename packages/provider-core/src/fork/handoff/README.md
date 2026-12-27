# What a handoff says first

A thread that goes on with another model hands over at most 64 KB, less when the target session is nearly full.
Upstream fills that newest first, so a long thread arrives as a run of short progress updates. Here the order is:

1. the person's newest request and first request, the newest and first prompt of any kind, then the newest reply and the
   answer before it;
2. subagents that did not finish;
3. a person's requests, then the answer that ended each run and the plans, then finished subagents' reports, newest first;
4. updates since the last request, and the newest command and file change;
5. what is left of 3, then other updates, then notices and tool names, and command output last.

The groups in 2 to 4 each have a share of the budget, so one long group cannot push out the next. The changed files
are named in one line, labels that repeat are left out, and the room this saves is filled as well.

- **Port:** `handoffOrder`, `childSummary` and `changedFiles`; plain values in and out.
- **Hooks:** `fork/rules/handoff.mjs`. Upstream still does the budget, the delivery and the retries.
  Who sent a prompt comes from upstream's `automatedPrompt`, taken early in `fork/taken/`.
- **Delegated tasks at work** have one short line each, left out only when the note of `apps/server/src/fork/openWork`
  names the same task. Open steps are only in that note.
- **How it fails:** a message is carried whole or not at all, so rules inside many very long requests are still lost.
  The omitted items stay readable with `t3_thread_read`.

`adapters/order.test.ts` counts which planted facts reach the next model, beside what upstream carried.
