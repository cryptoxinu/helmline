# Agents at work in the chat

- **"9 active agents"** beside "Working for" opens a list of them on the spot: name, what each does now, its state and time. A click opens that agent. T3 puts their rows where they were started, which is far above once a message was sent meanwhile.
- **Details**, at the end of the chat, scrolls what it opens to above the message box. T3 does that only while the chat follows the newest message.

The agents come from the thread itself (`adapters/agents.ts`), so those started in an earlier turn count too. T3's parts are in `adapters/workingRow.tsx`. Without an agent at work, or where the thread is unknown, T3's own line shows. Hook: `MessagesTimeline.tsx`.
