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
check evidence and priorities. The scheduler cannot police independent tool calls.
The agent records claims before launching through the existing delegation service.
A coordinated request ID is scoped to the parent thread so retrying the same attempt
can retrieve its receipt after a provider change. A pause stops suggested assignments
and leaves running children alone. A new launch attempt needs a distinct ID.

Ask for plan status, pause, resume or a priority change in the thread. The agent applies
these requests when it reads them. Normal queue and steering rules still apply.
