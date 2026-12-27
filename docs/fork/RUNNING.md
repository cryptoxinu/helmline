# Running Helmline

Helmline has two parts. The Mac app runs the agents and holds every thread. The phone app is a window onto it. So **the Mac must be on and awake** for the phone to do anything; the phone shows the last known state when it cannot reach it.

## Build the Mac app

You need a Mac with Apple silicon, Xcode 27, [Rust](https://rustup.rs), and the versions of Node and pnpm that `package.json` names. Already cloned your fork for the iPhone app? Skip the first line. Only the Mac app? Then you can clone this repository itself, without a fork.

```
git clone https://github.com/<you>/<your fork>.git helmline && cd helmline
npm install --global "$(node -p "require('./package.json').packageManager")"
./fk install                                  # the dependencies, exactly as locked
./fk mac --out ~/Desktop/helmline --sign      # builds the app, starts it once to check it, signs a copy
```

Copy `signed/Helmline.app` from that folder to Applications.

**What `--sign` needs.** A certificate on this Mac: `security find-identity -v -p codesigning` must list one before you build. If it lists none: Xcode, Settings, Accounts, Manage Certificates, +, Apple Development. The tool uses a Developer ID if there is one, else an Apple Development certificate. With certificates of several teams, look at the result with `codesign -dv`. A signed copy carries your name or your company's, so keep it to yourself.

**Without `--sign`** the app works, but macOS remembers what you allowed by signature, and an app without one is a new program after every build. Then macOS asks for the keychain again, and **Helmline waits, without a window, until you answer**. A signed copy asks once: enter your Mac's password and choose Always Allow.

**No Xcode or Rust?** In your fork on GitHub, start the workflow "Mac app". It leaves an unsigned app as a download for two weeks. The first start needs one step more: macOS stops it, and you allow it under System Settings, Privacy & Security.

Helmline runs beside upstream's app without touching it: another app name, another data folder (`~/.helmline`), another command (`helmline`) and another port (14773). Your existing logins for Claude, Codex and the others are used as they are, because the agents' own programs keep them. The same goes for skills, plugins and MCP servers that those programs already have.

## Connect the iPhone

First [put the app on it](APPLE-SETUP.md). The phone reaches the Mac over your own Tailscale network; no server of ours is in between.

1. Install [Tailscale](https://tailscale.com/download) on the Mac and the iPhone and sign in to the same network on both.
2. **Give the Mac a neutral name** in Tailscale's admin console, such as `studio`. The next step puts that name into a public list of certificates, where it stays.
3. In that console, under DNS, switch on MagicDNS and HTTPS certificates. Then, in Helmline on the Mac, open Settings, Sharing & access, and turn on Tailscale HTTPS.
4. On the Mac: Settings, **Connect iPhone**. On the phone: Settings, Environments, +, and scan the code. A code works once, for five minutes.

Helmline keeps the Mac awake while agents work. To reach it at other times too, prevent sleeping in System Settings, Battery or Energy. With the lid closed, a laptop sleeps anyway.

A phone that you paired can do what you can do in the app. To remove one: Settings, Sharing & access.

**Without Tailscale on the phone.** On a network where the phone cannot run Tailscale, the Mac can answer from the internet for a while. On the phone, while it is still connected: Settings, Environments, "Connect without Tailscale". On the Mac: Settings, Sharing & access, "Phone access without Tailscale". It is off until you turn it on, turns itself off after eight hours or the time you choose, and lets in only phones you paired before. The sign-in page and pairing stay closed. While it is open, someone who knows the address can read the name of the Mac, its system and the version of Helmline. The first time, Tailscale may ask you to allow Funnel for your account; the switch then says so. How it works: [In from the internet](../../apps/server/src/fork/internet/README.md).

## Messages when a thread needs you

This needs a paid Apple Developer membership, because Apple delivers the messages.

1. On developer.apple.com, under Certificates, Identifiers & Profiles, Keys, make a key with the Apple Push Notifications service switched on. Under Configure choose Production and Topic Specific, and tick only your own Helmline identifier: the key then works for no other app of your account. Download it, which works only once. It is a file named `AuthKey_XXXXXXXXXX.p8`.
2. Put it on the Mac in `~/.helmline/push/<your team id>/`, with the name it came with, and start the Mac app again.
3. On the phone: Settings, Notifications, switch on what you want to hear about. A finished plan counts as a question.

The phone also hears when an external drive with your projects stops answering, and when it is back. Every agent on it stands still meanwhile, and nothing else tells you: [Drives](../../apps/server/src/fork/drive/README.md).

The switch "Show work on the Lock Screen" adds a card with the threads at work. The phone puts it there when you open the app while something runs; after that the Mac keeps it current, and takes it away five minutes after the last work ends. The Home Screen widget shows the same list and is refreshed while the app is open. A card that you swipe away stays away until new work starts.

The key stays on the Mac as a plain file that your user can read. Leave that folder out of shared or synced folders. If somebody else may have got it, revoke it on the same page and make a new one.

## Several accounts

Helmline starts with one account of each kind: the one that the agent's own program is signed in to. It does not read the settings of upstream's app, so each further account is added once.

The quick way for Claude accounts that are already on the Mac: Settings, Providers, **Find accounts**. It looks for folders beside the usual one, such as `~/.claude-work`, and shows each with an Add button. It only looks when you press the button, and it lists folder names: it opens no file and reads no sign-in. An account whose folder has another name is added by hand.

Settings, Providers, Add provider: choose the kind and give it a name. For Claude, fill in **CLAUDE_CONFIG_DIR path**, the folder that holds that account's sign-in. For an account that upstream's app already uses, copy the path from its settings exactly as it is written there, and no new sign-in is needed. For a new one, name a new folder, such as `~/.claude-work`, and sign in. Each account needs a folder of its own.

What is left on each account is at the bottom of the sidebar and under Usage, Limits.

When an account runs out in the middle of a thread, two switches say what happens. On the Mac they are in Settings, Threads, Usage limits, on the phone on the Accounts tab.

- **Switch to another account at a limit** (on the phone "Use another account") is **on**. A Claude or Codex thread goes on by itself with another account of the same company and the same model, if one has room. With two accounts of any other company the thread waits, and the bar above the message box offers the second one.
- **Go on with another company's model** is **off**, because the other company then gets the conversation so far. While it is off, the thread waits for the refill, and a bar above the message box offers the other model: nothing goes there until you press the button. Switched on, this too happens by itself, once no account of the same company has room. Leave it off for work that only one company may see.

When the connection to the company breaks in the middle of a turn, the thread also goes on by itself: a bar above the message box says when, and **Stop** there ends that. This belongs to the setting that resumes interrupted threads after a restart; switched off, neither happens.

**Claude Auto.** Each account has its own place in the model list, under the name you gave it. With two or more Claude accounts there is one more, "Claude Auto". A new thread goes to the account whose limit refills soonest as long as something is left on it, then to the next. A thread stays on its account until that one is used up, because moving means reading the whole conversation again. How it chooses: [Autopilot](../../apps/server/src/fork/autopilot/README.md).

## Plan first

Turn on **Plan** in the message box (on the Mac also Shift+Tab, on the phone the checklist after "+"). The agent then reads, asks and proposes, and is told to change nothing. Its questions appear in a card above the message box.

When the plan is there, a bar above the message box says so. Answer the plan to have it changed, or choose **Build**: the thread then builds the whole plan. The arrow beside Build chooses who builds: the planner, or another model, which starts clean and gets the plan. **Effort** in the same menu says how hard the builder thinks, and a note for the builder can go along. Helmline remembers who planned and who built, so one model can always plan and another always build. **Open** (on the phone a tap on the bar's words) shows the plan alone, and what changed since the one before. While it is built, the bar on the phone counts the steps; on the Mac they are under Tasks.

Some agents cannot plan, Antigravity for one. While Plan is on they get no message, so nothing is built by surprise; they can build a plan that another one made. How it works: [Plan first](../../apps/web/src/fork/plan/README.md).

## Messages while an agent works

- **Steer** hands your message to the agent between two of its steps, at once.
- **Queue** keeps it until the running turn has ended, and gives it a turn of its own. Until then you can edit, reorder or delete it, or steer with it after all. Each queued message gets its own turn, so for one thought in several messages Steer is the better choice.

The button shows which of the two it does; Steer is the default. With Steer the agent reads that the message adds to its task and does not replace it, and that it must deal with both before it ends. To replace the task, say so: "stop that, do this instead". Which of the two Enter does: Settings, "Follow-up behavior", on the Mac and on the phone separately. Commands always wait for their own turn. A message that has to wait although you did not choose Queue joins the turn about a minute after your last one. Messages from other agents that had to wait come in small rounds, at most every five minutes, and not while something of yours is queued. How it decides: [Inbox](../../apps/server/src/fork/inbox/README.md).

## Going back

A new build may change the database so that the build before it no longer opens it. Helmline copies the database before that, and once a day. The copies are folders in `~/.helmline/userdata/backups/`, named by time (UTC) and reason: `…-upgrade-164-170` is from just before an upgrade.

1. Quit Helmline.
2. In `~/.helmline/userdata`, move `statev2.sqlite`, `statev2.sqlite-wal` and `statev2.sqlite-shm` to another folder. All that are there: an old `-wal` file beside another database damages it.
3. Copy the files named `statev2.sqlite` and `statev2.sqlite-wal` from the copy you chose to `~/.helmline/userdata`.
4. Start the build that belongs to it: the older one after an upgrade, the same one otherwise.
5. A phone or browser that you removed after that copy was made may connect again. Remove it once more: Settings, Sharing & access.

What the threads did after that copy is then missing from the app. Your projects' files are not touched. The copies are on the same disk, so they do not replace Time Machine. More: [Copies of the database](../../apps/server/src/fork/backup/README.md).

## What leaves the Mac

[PRIVACY.md](PRIVACY.md).
