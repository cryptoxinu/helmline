# An agent's own subagents

Claude and Codex start children of their own inside their session. This folder closes two gaps T3 leaves.

- `adapters/lost.ts`: such children end when another provider or account takes over the thread. The next model is told which ones did not finish, by name and thread. T3 tells it only after a restart or a crash.
- `adapters/stop.ts`: one Codex child can be stopped on its own, as one of Claude's can, also by `task_cancel`.
- **Hooks:** `fork/rules/children.mjs`.
- **Names:** Codex reports a path such as `/root/launch_review`. It is stored as it is, because Codex addresses its children by it; T3's screens show "Launch Review".
- **Tasks:** Codex encrypts what it tells a child, so no screen can show it. A `delegate_task` child shows its task.
- **When it fails:** a stop Codex does not confirm is reported as failed and the child stays shown as running. If the children cannot be read, the turn does not start, as with T3's own notes.
