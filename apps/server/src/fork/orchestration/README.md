# Plan coordination

An eligible parent gets a short brief before history is budgeted. Chat questions,
scheduled work, slash commands, child agents and Plan mode keep their existing behavior.
An explicit Build directly choice asks the model to work alone. It does not change MCP permissions.

The parent uses `orchestration_plan` to save a goal, decisions, next action and tasks.
Each thread has one local checkpoint in the server state directory, retained until removed.
The tool returns 20 tasks at a time. A patch replaces just the listed tasks by ID.
A stale revision or conflicting write scope requires a fresh read.
The server checks current parent and child activity before releasing old claims.
A single server owns the state directory. Its in-memory index contains running claims only.

The scheduler suggests assignments based on available memory, CPU load, task dependencies,
project settings and quota windows for each candidate. The model supplies candidates,
check evidence and priorities. Independent delegations continue to follow the normal tool rules.
The agent records claims before launching through the existing delegation service.
The server issues a local launch key for each unowned running claim. The key is scoped
to the thread, task and attempt. Before dispatch the server checks the current pause,
ownership, project and resolved model. An accepted key retrieves its existing task
across provider changes. Remote work uses ordinary delegation without these keys.
A pause blocks new coordinated launches and leaves running children alone. A new launch attempt needs a distinct ID.

Ask for plan status, pause, resume or a priority change in the thread. The agent applies
these requests when it reads them. Normal queue and steering rules still apply.
