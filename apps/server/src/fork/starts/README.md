# Starts

A turn that shows "Starting" either starts or ends with a reason. Upstream has no such limit: a helper on an account that was out of allowance waited for the reset, for days, with nothing on screen.

- **Waiting for an account** (`adapters/admission.ts`, hook `start-wait` in `fork/rules/restart.mjs`). Upstream spaces the starts of helpers when a provider reports a limit. That stays. After one minute on an account that is out, or five minutes in any case, the helper starts anyway. If the account is really out, the provider's own refusal ends the turn: the thread shows the limit, the parent gets it as the result, and upstream's resume after the reset applies. If the limit was out of date, the helper simply works.
- **Anything else** (`sweep.ts`, `adapters/runs.ts`, hook `start-watch`). Every 30 seconds we look at the turns that are starting. One that nothing works on any more ends after two minutes; one that hangs, or waits behind a stuck step of its thread, ends after 20. The time counts from the first look, so a restart begins it again.
- **What happens then.** The turn fails as any failed start does: the reason is in the thread and in the parent's result, and messages behind it stay in the queue. The step that hung is stopped, so the thread is free again.
- **When it fails.** A look that cannot read or write is logged and repeated.

Take the two hooks out and starts are upstream's again.
