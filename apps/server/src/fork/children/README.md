# Codex's helpers

Codex starts its own children with `spawn_agent`. It reports only a path for each, never the task, and they stop when the thread changes model. So Codex is told to use `delegate_task` for anything but a quick lookup: such a child is a thread of its own, with its task, progress and result, and it keeps running.

- **Hooks:** `codex-durable-*` (what Codex is told) and `codex-child-title*` in `fork/rules/crew.mjs`.
- `title.ts` turns the path of a child that Codex did start itself into a name.
- **When it fails:** the title is the path again, as upstream shows it. Codex may still choose `spawn_agent`; nothing blocks it.
