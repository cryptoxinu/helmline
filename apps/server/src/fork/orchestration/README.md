# Plan coordination

The server adds a coordination brief only to eligible top-level work. The parent uses
`orchestration_plan` to read its thread's latest private checkpoint, save a revision and
get suggested assignments. A stale save must be reconciled. Each claim should be saved
before delegation. Only the existing delegation service can start work.
The agent reports evidence and model availability. The scheduler is advisory.
Pausing stops proposed assignments. It leaves running children alone.
Each thread has one local file in the server state directory, retained until removed.
