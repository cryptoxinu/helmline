# An agent's own subagents

Claude and Codex start children of their own inside their session. This folder closes two gaps T3 leaves.

- `adapters/lost.ts`: Claude's children end when its session closes for another provider or account. When Claude comes back, it is told which of its own were stopped, by name and thread; the handoff covers only what the other model did. The other model reads about them in the handoff itself, so this note stays out of it. T3 tells either only after a restart or a crash.
- `adapters/stop.ts`: one Codex child can be stopped on its own, as one of Claude's can, also by `task_cancel`.
- **Hooks:** `fork/rules/children.mjs`.
- **Codex children go on:** its process is shared by all threads, and T3 leaves a child at work loaded at a switch. Nothing here calls such a child stopped.
- **Names:** Codex reports a path such as `/root/launch_review`. It is stored as it is, because Codex addresses its children by it; T3's screens show "Launch Review".
- **Tasks:** Codex encrypts what it tells a child, so no screen can show it. A `delegate_task` child shows its task.
- **When it fails:** a stop Codex does not confirm is reported as failed and the child stays shown as running. If the children cannot be read, the turn does not start, as with T3's own notes.
