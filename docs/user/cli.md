# CLI reference (`helmline`)

The `helmline` command runs and manages Helmline servers, background services, remote access, threads, workflows, and diagnostics. Run `helmline --help` or `helmline <command> --help` for full flags.

See [Install Helmline](../fork/RUNNING.md) for installation (`curl -fsSL https://raw.githubusercontent.com/cryptoxinu/helmline/main/scripts/install.sh | sh`, `irm https://raw.githubusercontent.com/cryptoxinu/helmline/main/scripts/install.ps1 | iex`, or `helmline`).

## Running and connecting

| Command                              | Description                                                                                                                            |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `helmline [path]` / `helmline start` | Start a foreground server and open the web app (optionally in a project directory).                                                    |
| `helmline serve`                     | Start the server without opening a browser (`--lan`, `--tailscale-serve`, `--host`, `--port`, `--base-dir`).                           |
| `helmline app [path]`                | Open a directory as a project/thread in the running desktop app.                                                                       |
| `helmline up`                        | Interactive setup for remote access (Helmline Connect and/or LAN) plus background service (`--connect`, `--lan`, `--no-lan`, `--yes`). |
| `helmline connect`                   | Manage Helmline Connect (`helmline connect`, `--for <email>`, `request`, `status`, `login`, `logout`, `link`, `unlink`).               |
| `helmline status`                    | Show how other devices can reach this host (`--json`).                                                                                 |
| `helmline pair`                      | Generate a one-time pairing URL / QR code (`--tailscale`, `--scope <scope>`).                                                          |

## Background service and updates

| Command                     | Description                                                                                                                                         |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `helmline service`          | Manage the background service (`install`, `status`, `restart`, `uninstall`, `protect [--undo]`). See [Background service](./background-service.md). |
| `helmline update [version]` | Update `helmline` and the service (`--channel nightly`, `--allow-downgrade`, `--yes`).                                                              |
| `helmline install`          | Install this version as the `helmline` command. To install the background service, run `helmline service install`.                                  |
| `helmline uninstall`        | Remove the launcher, background service, and downloaded versions (keeps `~/.helmline/userdata` and `service.env`).                                  |

## Threads, projects, and workflows

| Command             | Description                                                                                                                                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `helmline thread`   | Script threads on the host (`start`, `send`, `show`, `configure`, `settle`, `unsettle`, `list`; supports `--wait`, `--json`, `--worktree`, `--provider`, `--model`, `--option`). See [Host scripts](./outside-agents.md#host-scripts-t3-thread). |
| `helmline project`  | Manage projects on the host (e.g. `helmline project add <path> --track <folder>`).                                                                                                                                                               |
| `helmline workflow` | Start and steer durable workflows (`start`, `list`, `show`, `resume`, `cancel`, `questions`, `signal`, `withdraw`, `hooks`, `store`). See [Workflows](./workflows.md).                                                                           |

## Environments, auth, themes, and policy

| Command                | Description                                                                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `helmline environment` | Name this environment on every device (`helmline environment name "Big Box"`, `--reset`), or link peer environments (`link <addr> --pairing-code <code> --access <mode>`, `--from <file>`). |
| `helmline auth`        | Manage pairing codes, sessions, and Helmline Connect device approvals (`pairing create`, `session list/revoke/issue`, `connect-device list/approve/revoke`).                                |
| `helmline theme`       | Manage server-published themes (`set <id>`, `clear`, `show`). See [Appearance](./appearance.md#environment-themes).                                                                         |
| `helmline policy`      | Validate, inspect, sign, and generate MDM/GPO templates for [managed policies](./managed-policy.md) (`check`, `show`, `settings`, `templates`, `sign`).                                     |

## Diagnostics and maintenance

| Command                  | Description                                                                                                |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `helmline doctor`        | Inspect database size and reclaim disk space (`--dry-run`, `--fix`); names a settings file it cannot read. |
| `helmline browser setup` | One-time Linux host setup (AppArmor sandbox profile, libraries, fonts) for the headless preview browser.   |
| `helmline browser open`  | Open a URL in the thread's built-in browser or the default browser; Linux terminals use it as `BROWSER`.   |
| `helmline trace summary` | Summarize local server trace latency and errors (`--since 30m`, `--limit 50`).                             |
| `helmline triage`        | Launch Claude Code, Codex, or Antigravity in your terminal with the Helmline triage playbook.              |
| `helmline feedback`      | Send or inspect agent feedback reports (`list [--json]`, `--kind`, `--subject`, `--expected`, `--actual`). |
