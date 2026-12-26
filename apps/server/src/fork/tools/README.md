# Tools at their first use

Codex keeps the list of a server's tools and starts the server only when an agent calls one, but only when every thread has the same settings for it. The thread's id in the environment spoils that: with 29 threads open, 29 copies each of a browser, Apple's documentation and Xcode's tools took 8.6 GB, and most were never used.

Upstream leaves the id out for the two browser servers when a package runner such as `npx` starts them. `contract.ts` adds Apple's two, and all four when Node starts them straight from a folder. None of the four reads the id.

- **Hook:** `isBrowserMcpServer` in `CodexAdapter.ts` (rule `codex-tools-on-demand`).
- **When it fails:** a server that is not recognised starts with every thread, as before. Nothing is lost but memory.
- **To check:** open two Codex threads in one folder. The second starts none of these programs until it uses one.
