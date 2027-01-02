# Starts

A turn that shows "Starting" either starts or ends with a reason. Upstream has no such limit: a helper on an account that was out of allowance waited for the reset, for days, with nothing on screen.

- **Waiting for an account** (`adapters/holds.ts`, hook `start-hold` in `fork/rules/restart.mjs`). Upstream keeps helpers back until the allowance is reset. After one minute that hold ends as if the reset had come. Upstream's own limits stay: one helper asks first. If the account is really out, the provider's refusal ends that turn: the thread shows the limit, the parent gets it as the result, upstream's resume after the reset applies, and the next helper asks in turn. If the limit was out of date, all of them go on.
- **Anything else** (`sweep.ts`, `adapters/runs.ts`, hook `start-watch`). Every 30 seconds we look at the turns that are starting. One that nothing works on any more ends after two minutes; one that hangs, waits behind a stuck step of its thread, or never gets its turn among other helpers, ends after 20. The time counts from the first look, so a restart begins it again, and the time that the Mac sleeps is left out.
- **What happens then.** The turn fails as any failed start does: the reason is in the thread and in the parent's result, and messages behind it stay in the queue. The step that hung is stopped, so the thread is free again.
- **When it fails.** A look that cannot read or write is logged and repeated, until the turn has ended and its step is stopped.

Take the two hooks out and starts are upstream's again.
