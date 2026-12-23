# iPhone design

Version 4, 2026-12-23. Version 1 was too busy, version 2 too plain, version 3 had odd colours and a messy accounts screen. Screens: [mockups/index.html](mockups/index.html) (add `?t=dark` for dark mode). "Helmline" is a working name.

**The job:** in ten seconds, see what needs you, what every agent is doing, and what is done. Answer, steer or start something without going back to the Mac.

## Rules

1. **Bucket by state, always in this order:** Needs you, Failed, Working, Waiting, Done. The same order on every screen.
2. **Black, white and grey, plus three signals.** Orange means it needs you. Red means failed or used up. Green appears only on ticks, switches and the connected dot. No brand tint, gradients, coloured tiles or coloured message bubbles. Added and removed lines in a diff keep their usual pale tints. Colour never appears without words.
3. **The subagent strip is the signature.** One segment per subagent: orange, red, dark for working, pale for done. The words beside it say the same ("2 working, 1 done"). It looks the same on Home, in a project, in a thread and on the Lock Screen. Above 12 subagents it becomes proportional.
4. **A row says who, what and where:** title, current action, project. A button appears in a row only when the row is waiting on the person or has failed.
5. **High-stakes buttons say exactly what they do.** Nothing that deletes, publishes or stops several agents is preselected or ambiguous.
6. **Screens never disagree.** Every status and count comes from one shared selector.
7. **Plain words.** No addresses, internal IDs, "environment", "operator" or "stale".
8. **Speaking is as easy as typing.** The microphone is on every place that takes text.

## Structure

| Tab      | Shows                                                                                                                                                                                    |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home     | A headline ("2 need you"), then the buckets. Done is a single row that expands.                                                                                                          |
| Projects | Each project with one line of status. One project: threads, what is running on the Mac, main branch checks.                                                                              |
| GitHub   | Every pull request by what it needs: has conflicts, checks failing, checks running, waiting for review, ready to merge. Then issues, each with Start. Merge asks once before it happens. |
| Accounts | One table: what is left now and this week, and when each refills. Then the switching rules and today's moves.                                                                            |

**Start something new** sits above the tabs on Home and Projects. Inside a project it starts there. Search is on Home and GitHub. Tools, Settings and paired Macs open from the Mac button at the top left.

## A thread

Four sections in one fixed row: **Chat, Agents, Changes, Checks**. Counts and a state dot show where to look.

**Chat.** Messages, with routine tool work folded into one line. Live subagents appear as a card: the strip, then the ones needing attention, then the most recently active.

**Agents.** If the thread runs a crew, one line shows its stage: Plan, Build, Audit. Then every subagent, bucketed, each with its current action, model and time. Answer and Retry sit on the row. Nested subagents show "Under Navigation" in their second line.

**One subagent.** Its job, the steps so far with times, the files it changed, Stop, and a message box. If the provider does not let a subagent take messages, the box becomes "Message the main agent about this" and opens the main chat with its name filled in.

**Changes.** Files, additions and removals, the edits, and a box to ask for a change. Create Pull Request asks once before anything becomes public; once it exists the button is View Pull Request.

**Context** (from the thread menu). How full the window is and what fills it, the facts that must always be kept, the last compaction with its summary, and Compact Now. If the provider does not report a figure, say so instead of estimating.

**Checks.** Failed first, with a plain reason, the key lines and Full Log. It says whether an agent is already fixing it; if not, the button is Fix This. Logs are untrusted text: the person sees exactly what will be sent before it goes to an agent.

## Talking to a running agent

- The bar shows what the agent is doing now and Stop.
- Once there is text, two buttons replace the microphone's place: **Send Now** reaches the agent while it works; **Queue** waits until it finishes. If the agent cannot take a message mid-run, only Queue is shown.
- Queued messages sit above the bar and can be edited, reordered, sent now or removed.
- **Stop** with subagents running asks which: "Stop this agent, 5 subagents keep going" or "Stop all 6". Finished and failed subagents are not counted. The first is offered only if the provider really supports it. With no subagents it stops at once.

## Answering

**Question.** The choices with their consequences, and room to say something else. A suggestion is labelled but never preselected. Send Answer is disabled until something is chosen.

**Approval.** A plain question, the effect, the exact command, what kind of change it is, and which Mac. If the command runs a file, "See what the file does" opens it. Allow Once or Don't Allow. Wider permissions are set on the Mac. Face ID follows Allow Once when that setting is on. If the result cannot be confirmed, show "Outcome unknown" and Check Again, never a blind retry.

## Starting something

| Mode          | For                                               | Asks                                                                                                                                                           |
| ------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New thread    | A fresh task, or an open issue                    | What to do, project, crew or single model, account                                                                                                             |
| From a thread | Building on earlier work                          | Which thread, what next, which files to start from. The original thread is unchanged. It works in its own copy of the files unless you choose the same folder. |
| New project   | From scratch, from GitHub, or a folder on the Mac | Name or source, an optional first task, Mac, account                                                                                                           |

Choices are remembered. "Automatic" account means the switching rules decide. The picker shows what is left, and an empty account cannot be picked by accident.

**Crew.** Saved steps with a model for each, how many times to fix and check again, what to do then, and whether the auditor must come from another company.

## Accounts

- One row per account: name, then "Used next", how many threads use it, or "Out until 2:00 PM" in red.
- Two numbers, always what is **left**: now and this week. The refill time or day sits under each. Never mix used and left. An account that reports another window (a month, or one model) shows it under its own name; a window that is not reported is a dash.
- Order is the order of use. An empty account goes last.
- Switching has its own screen: on or off, which account first, how much to keep in reserve, whether the model must stay the same, and what to do when nothing is left.
- Work can move between Claude accounts and to another company; both are on by default and each has a switch.
- Every move is listed with its time and Undo. Undo applies from the next turn.
- Using a banked limit reset stays on the Mac.

## Tools

Skills, plugins, connections and hooks for all agents in one place, split into all projects and this project. Each says which agents can use it. When a tool changes what it contains or what it can reach, it waits under Needs you.

## Connecting, settings, search

- **Connect a Mac.** Scan the code the Mac shows, or type it. The Mac decides whether this phone can control or only watch.
- **Settings** opens from the Mac button: Macs, this phone (Face ID, notifications, dictation language), then what lives on that Mac (Tools, Crews, account rules).
- **Search** covers every thread on every Mac. Results use the same buckets, then matches inside conversations.
- **Full Log** opens at the first failure. If an agent is already on it, it says so. If not, Fix This says how many lines it will send, and those lines are marked.
- **Dictation** replaces the message box: live words, time, Cancel and Use Text. Use Text puts the words in the box; it does not send them. Stop stays visible.

## Lock Screen

The push itself carries no names or content. The phone then asks the Mac directly for the thread name and the question. If it cannot reach the Mac it shows "A thread needs you". Commands and code are never shown. Names can be turned off.

## States every screen must handle

- **Mac unreachable:** the Mac label turns grey with the last update time. Lists stay readable, sending waits and says so, approving is unavailable.
- **View-only phone:** no message box, Stop or Allow. One line says "This phone can only watch."
- **Nothing needs you:** the headline becomes "All clear".
- **Loading:** the last known state at once, never a blank screen.
- **Limit unavailable:** "Can't read this limit", with the time last read. Never a guess.
- **Dictating:** live text in the field, a clear recording state, and a way to cancel.

## Look

System font that follows the person's text size: headline 32 pt bold, row titles 17 pt semibold, details 15 pt, small notes 13 pt, monospace for code only. Cards have 22 pt corners and 16 pt side margins. Every control has at least a 44 pt tap area, even when drawn smaller. Standard iOS navigation, sheets, menus and swipe back.

| Role                     | Light                       | Dark                        |
| ------------------------ | --------------------------- | --------------------------- |
| Background / card / fill | #F5F5F7 / #FFFFFF / #ECECEF | #0B0B0C / #18181A / #27272A |
| Text / secondary         | #111113 / #68686E           | #F4F4F6 / #A0A0A7           |
| Main button / its text   | #111113 / #FFFFFF           | #F4F4F6 / #111113           |
| Needs you, text / mark   | #B04A00 / #DA6A00           | #FFA866 / #FF9340           |
| Failed, text / mark      | #C4192D / #D92F42           | #FF8A93 / #FF6472           |
| Tick and switch          | #2C9A57                     | #4CC07A                     |
| Working / done segment   | #3A3A40 / #C4C4CA           | #D6D6DB / #4C4C52           |

Text colours measure at least 4.5:1 on background, card and fill. Marks measure at least 3:1 on background and card. Pale done segments do not, so the words beside them carry the meaning.

The working ring turns slowly. A row that changes state moves to its new bucket. Reduce Motion turns both off. One haptic on Allow, and one when something starts needing you while the app is open.

## Done means

- A person new to the app can say what needs them, what is working and what is done within ten seconds.
- One fixture shows matching states and counts on Home, Projects, Accounts, Agents and the Lock Screen.
- Every screen passes at the largest text size, in dark mode, with VoiceOver, with 60-character titles, 100 threads, 30 subagents and a view-only phone.
- Someone who did not build it reviews the running app before each release.

## Not proven yet

- These are drawings, not a running app.
- Fetching names for a notification while the phone is locked needs a real device test.
- Stopping a parent while its subagents continue, and messaging a subagent directly, must be checked for each provider.
- The Plugins, Connections and Hooks lists have no drawing of their own; they reuse the Skills layout.
- Some providers may not report limits or context size. The app must say so.
