# The app before its agents

Forty agents that build and test want more processor than a Mac has. macOS then treats the app's server like any one of their processes, so the Mac window and the phone wait although the server has little to do. Here the server asks macOS, once at its start, for the place of an app that is open.

- **What it changes.** On a 16-core Mac at a load of 450, a timer in Node was up to 41 ms late (99th percentile) before and 1.4 ms after; the slowest tenth of the answers of a real server went from 250-690 ms to 20-28 ms.
- **What it does not change.** The agents. A process does not hand this place on to those it starts, so agents, terminals and builds run as before. The whole server moves up, and nothing limits it there; a busy one uses part of one core.
- **How it fails.** With a line in the log; the app starts all the same.
- **Elsewhere.** On Linux upstream does the same with systemd (`process/agentScope.ts`). Windows is left alone.

`adapters/mac.ts` is all of it. Take `Priority.layer()` out of `compose.ts` to undo it.
