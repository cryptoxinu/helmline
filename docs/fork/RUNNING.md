# Running Helmline

Helmline has two parts. The Mac app runs the agents and holds every thread. The phone app is a window onto it. So **the Mac must be on and awake** for the phone to do anything; the phone shows the last known state when it cannot reach it.

## On the Mac

```
./fk mac --out ~/Desktop/helmline --sign      # builds the app, starts it once to check it, and signs a copy
```

Copy `signed/Helmline.app` from that folder to Applications. `--sign` uses the certificate that Xcode made for your Apple account. It matters when you update: macOS remembers what you allowed by signature, and an app without one is a new program after every build. Then macOS asks for the keychain again, and **Helmline waits, without a window, until you answer**. A signed copy asks once: enter your Mac's password and choose Always Allow. It also carries your name, so keep it to yourself; without `--sign` nothing is signed.

It runs beside upstream's app without touching it: another app name, another data folder (`~/.helmline`), another command (`helmline`) and another port (14773). Your existing logins for Claude, Codex and the others are used as they are, because the agents' own programs keep them. The same goes for skills, plugins and MCP servers that those programs already have.

The first start of a downloaded copy needs one step, because the app is not signed: right-click it and choose Open. A copy that you built yourself just opens.

## Several accounts

Helmline starts with one account of each kind: the one that the agent's own program is signed in to. It does not read the settings of upstream's app, so each further account is added once.

The quick way for Claude accounts that are already on the Mac: Settings, Providers, **Find accounts**. It looks for folders beside the usual one, such as `~/.claude-work`, and shows each with an Add button. It only looks when you press the button, and it lists folder names: it opens no file and reads no sign-in. An account whose folder has another name is added by hand.

Settings, Providers, Add provider: choose the kind and give it a name. For Claude, fill in **CLAUDE_CONFIG_DIR path**, the folder that holds that account's sign-in. For an account that upstream's app already uses, copy the path from its settings exactly as it is written there, and no new sign-in is needed. For a new one, name a new folder, such as `~/.claude_work`, and sign in. Each account needs a folder of its own.

What is left on each account is at the bottom of the sidebar and under Usage, Limits.

When an account runs out in the middle of a thread, the thread goes on with another account by itself. Settings, Threads, Usage limits has two switches for it, both on:

- **Switch to another account:** the same provider and the same model.
- **Switch to another provider:** only when no account of the same provider has room.

On the phone the same two switches are on the Accounts tab.

## On the phone

The phone reaches the Mac over your own Tailscale network. No server of ours is in between. To connect it, click **Connect iPhone** at the top of the Mac's Settings and scan the code with the app: Settings, Environments, +.

**Several accounts of one vendor.** Each account has its own place in the model list, under the name you gave it in Settings, Providers. With two or more Claude accounts there is one more, "Claude Auto". It uses the account whose limit refills soonest as long as something is left on it, and then the next. How it chooses: [Autopilot](../../apps/server/src/fork/autopilot/README.md).

**Without Tailscale on the phone.** On a network where the phone cannot run Tailscale, the Mac can answer from the internet for a while. On the phone, while it is still connected: Settings, Environments, "Connect without Tailscale". On the Mac: Settings, Sharing & access, "Phone access without Tailscale". It is off until you turn it on, turns itself off after eight hours or the time you choose, and lets in only phones you paired before. The sign-in page and pairing stay closed. The first time, Tailscale may ask you to allow Funnel for your account; the switch then says so. How it works: [In from the internet](../../apps/server/src/fork/internet/README.md).

To put the app on your iPhone through TestFlight, follow [APPLE-SETUP.md](APPLE-SETUP.md).

### Messages when a thread needs you

This needs a paid Apple Developer membership, because Apple delivers the messages.

1. On developer.apple.com, under Certificates, Identifiers & Profiles, Keys, make a key with the Apple Push Notifications service switched on. Under Configure choose Production and Topic Specific, and tick only your own Helmline identifier: the key then works for no other app of your account. Download it, which works only once. It is a file named `AuthKey_XXXXXXXXXX.p8`.
2. Put it on the Mac in `~/.helmline/push/<your team id>/`, with the name it came with, and start the Mac app again.
3. On the phone: Settings, Notifications, switch on what you want to hear about.

The switch "Show work on the Lock Screen" adds a card with the threads at work. The phone puts it there when you open the app while something runs; after that the Mac keeps it current, and takes it away five minutes after the last work ends. The Home Screen widget shows the same list and is refreshed while the app is open. A card that you swipe away stays away until new work starts.

The key stays on the Mac. It is never in this repository, on the phone or on GitHub.

## What leaves the Mac

[PRIVACY.md](PRIVACY.md).
