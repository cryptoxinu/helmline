# Helmline

Run the coding agents on your Mac, and follow and steer them from your iPhone.

Helmline is a Mac app and an iPhone app for the agents you already have installed: Claude Code, Codex, Antigravity and others. The Mac does the work and holds every thread. The phone shows the same threads, and from it you can send, queue and steer messages, answer questions and approvals, and look at subagents and checks.

It is an unofficial fork of [T3 Code](https://github.com/pingdotgg/t3code) that sends no usage data and has no account and no servers of its own. **It is not affiliated with, endorsed by or maintained by T3 Tools Inc.** For the original, supported app, use T3 Code. Report problems with this fork here, never to upstream.

What it adds:

- **Plan first:** an agent reads, asks and proposes before anything changes. You change the plan by answering, then choose which model builds it and how hard it thinks.
- **Several accounts:** a thread carries on with another account when one reaches its limit.
- **Messages that arrive:** what you send while an agent works joins the running task instead of waiting for its end.
- **On the iPhone:** messages when a thread needs you, and a Lock Screen card, through your own Apple key.

## Before you start

This is a personal project, shared as it is. There is no ready download and no App Store entry: you build both apps yourself. Issues are welcome; answers are not promised.

**The quickest try, on the Mac only:** fork this repository, switch on the workflows on your fork's Actions page and run "Mac app" there. When it is green, download `mac-arm64-dmg` from that run and open the app. macOS stops an unsigned app the first time; allow it under System Settings, Privacy & Security. You need a Mac with Apple silicon and one agent that is installed and signed in, and no Apple membership.

| For            | You need                                                                                                                                                                           |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The Mac app    | A Mac with Apple silicon that stays awake while agents work, Xcode 27, Node, pnpm and Rust (or GitHub builds it, unsigned), and at least one agent that is installed and signed in |
| The iPhone app | An iPhone with iOS 18 or newer, a paid Apple Developer membership (yearly fee), a GitHub account, and a Mac with Xcode, Node and GitHub's command-line tool                        |
| Connecting     | [Tailscale](https://tailscale.com), free for personal use, on the Mac and the iPhone                                                                                               |

## Set it up

1. **[Fork this repository and set your own identifiers](docs/fork/APPLE-SETUP.md#first-your-own-identifiers)**, before you build anything. Without the iPhone app you can skip this.
2. **[Build the Mac app](docs/fork/RUNNING.md#build-the-mac-app)** and open it.
3. **[Put the iPhone app on your phone](docs/fork/APPLE-SETUP.md)** through your own TestFlight. GitHub builds it for free in your fork; your Mac signs it.
4. **[Connect the two](docs/fork/RUNNING.md#connect-the-iphone):** set up Tailscale on both; then on the Mac, Settings, Connect iPhone, and scan the code with the phone.

## Know this first

- **Agents do not ask first.** New threads start with full access: an agent reads and changes files and runs commands as you, without approval. To change that: Settings, Threads, New threads, Permissions.
- **A paired phone can do the same.** Pair only phones that are yours, and remove a lost one under Settings, Sharing & access.
- **A thread can move to another account.** When a Claude or Codex account reaches its limit, the thread goes on by itself with another account of the same company, if one has room. Going on with **another company's agent, which then gets the conversation**, is off until you switch it on. Both switches: Settings, Threads, Usage limits.
- **Your computer's name can become public.** Tailscale HTTPS puts it into a public list of certificates. Give the Mac a neutral name in Tailscale before you turn that on.
- **Keys stay with you.** Apple keys are read from your Mac when you sign or send a message to your phone. None is in this repository or on GitHub, and no build here uses a secret.

[What Helmline sends, and to whom](docs/fork/PRIVACY.md) is the full list.

## Work on it

Upstream's code is not edited by hand. A tool takes a T3 Code release, applies the rules in [`fork/rules`](fork/rules/README.md) and commits the result; our own features live in folders of their own. That keeps upstream's updates cheap.

- [Developing](docs/fork/DEVELOPING.md): setup, how to change something, tests
- [Architecture](docs/fork/ARCHITECTURE.md): the rules our code follows
- [CI](docs/fork/CI.md): what GitHub builds and checks
- [All guides](docs/README.md)

## Licence

MIT, as upstream. [`LICENSE`](LICENSE) is upstream's, unchanged; [`NOTICE`](NOTICE) says what is changed and by whom.
