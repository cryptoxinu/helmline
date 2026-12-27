# What Helmline sends, and to whom

Helmline has no servers and collects nothing. Your threads, settings and logins stay on your computer. The app talks to other people's servers only for the things in this table.

| What for                             | Who is asked                                                                                                                                                             | When                                                                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Your agents                          | The company behind each agent, through its own command-line tool                                                                                                         | When an agent works                                                                                                                     |
| Account limits                       | The same companies, with the login of that agent                                                                                                                         | While the app is open and that agent is signed in                                                                                       |
| Agent updates                        | Where each agent publishes its versions, such as npm or Homebrew                                                                                                         | Regularly. Off: Settings → Maintenance → Provider update checks                                                                         |
| Issues, pull requests, CI            | GitHub or the host of your repository, with your own login                                                                                                               | When a project uses it                                                                                                                  |
| New models                           | The list in this project on GitHub, `fork/models/models.json`                                                                                                            | About once an hour. Off: Settings → Maintenance → Provider update checks                                                                |
| App updates                          | The releases page of this project on GitHub                                                                                                                              | Only in a released build                                                                                                                |
| Cost estimates                       | A public price list on GitHub                                                                                                                                            | When you open Usage                                                                                                                     |
| Pictures and link icons in a message | The website the link names                                                                                                                                               | When the message is shown                                                                                                               |
| Voice input                          | Hugging Face, once, for the speech model; ElevenLabs or OpenAI only with your key                                                                                        | When you turn voice on                                                                                                                  |
| Messages and the card on your phone  | Apple, with your own key: the names and ids of threads, the name of a drive that hangs, and a few fixed words, never a command, code or a message                        | When a thread needs you, fails or finishes, when a drive hangs or is back, and while the Lock Screen shows a card. Without a key: never |
| Your phone                           | Your own computer, over your network or Tailscale. While you let the phone in without Tailscale, Tailscale's servers pass the encrypted connection on and cannot read it | While the phone app is used                                                                                                             |

**When an account runs out,** Helmline goes on with another one, and if no other account of the same company can take over, with another company's agent. That company then gets the conversation so far. Both switches are on from the start: Settings, Threads, Usage limits.

**Tailscale HTTPS** makes a certificate for your computer's name, and every certificate is in a public list for good. Give the computer a neutral name first. While the phone is let in without Tailscale, somebody who knows the address can also read that name, the system and the version of Helmline; [the guide](RUNNING.md#connect-the-iphone) says how to switch it on and off.

**A signed copy of the app** carries the name of the certificate's owner.

Apple gets a thread's name only when the agent or you gave it. Until then the app calls a thread after the beginning of your message, and Apple gets "New thread".

## What was taken out of upstream

Helmline is made from T3 Code, which does more. The rules that change it are in `fork/rules/`; an update from upstream stops when one of them no longer fits.

| In upstream                                                                       | Here                                                                            | Rule                                                      |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Product usage data is sent, on by default                                         | Off, no address, and without an address nothing is sent whatever a setting says | `telemetry-off`, `telemetry-host`, `telemetry-needs-host` |
| Phone crash reports and connection traces                                         | No address                                                                      | `phone-traces`                                            |
| Phone code updates over the air                                                   | Off, no address                                                                 | `phone-updates-off`, `phone-updates-url`                  |
| A hosted relay and sign-in                                                        | No relay address and no sign-in key, so those screens stay hidden               | `env-relay`, `env-sign-in-key`, `nitro-sign-in-key`       |
| The model list is fetched from upstream's repository                              | It is fetched from this project's                                               | `model-list-ours`                                         |
| Google is asked for the icon of every linked site                                 | The site itself is asked                                                        | `link-icon`                                               |
| The phone asks Apple's store for a newer version every hour, and you for a rating | Neither; the app is in no store                                                 | `no-store-lookup`, `no-rating`                            |
| New versions are looked up on npm                                                 | Not looked up; nobody of ours publishes there                                   | `no-npm-lookup`, `no-npm-advice`                          |
| Agents can send upstream's team feedback, with the conversation if you allow it    | No tool and no setting for it                                                   | `no-feedback-tool`, `no-feedback-setting`                 |
| Pairing links over HTTPS and prompt links lead through upstream's website         | A pairing link leads to your computer; there are no prompt links                | `pair-without-website`, `no-prompt-link`                  |
| Install, download and legal links lead to upstream                                | They lead to this project                                                       | `links.mjs`                                               |

If you set `HELMLINE_OTLP_*` or the standard `OTEL_*` variables, the app sends its own traces to the address you gave. That is for people who debug it.
