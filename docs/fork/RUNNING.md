# Running Helmline

Helmline has two parts. The Mac app runs the agents and holds every thread. The phone app is a window onto it. So **the Mac must be on and awake** for the phone to do anything; the phone shows the last known state when it cannot reach it.

## On the Mac

```
./fk mac --out ~/Desktop/helmline      # builds the app, unsigned, and starts it once to check it
```

It runs beside upstream's app without touching it: another app name, another data folder (`~/.helmline`), another command (`helmline`) and another port (14773). Your existing logins for Claude, Codex and the others are used as they are, because the agents' own programs keep them. The same goes for skills, plugins and MCP servers that those programs already have.

The first start of an unsigned app needs one step: right-click it and choose Open.

## Several accounts

Settings, Providers: add another account of the same kind and sign in to it. What is left on each account is at the bottom of the sidebar.

When an account runs out in the middle of a thread, the thread goes on with another account by itself. Settings, Threads, Usage limits has two switches for it, both on:

- **Switch to another account:** the same provider and the same model.
- **Switch to another provider:** only when no account of the same provider has room.

## On the phone

The phone reaches the Mac over your own Tailscale network. No server of ours or of anyone else is in between. Pair it from Settings, Connections on the Mac.

## What leaves the Mac

[PRIVACY.md](PRIVACY.md).
