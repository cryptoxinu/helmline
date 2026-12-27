# Autopilot

When an account reaches its limit in the middle of a thread, the thread carries on with another account by itself.

- **When.** A run ended at a usage limit that has not refilled, the thread is not settled, archived or snoozed, and nothing in it waits for an answer.
- **Which account.** `accountChoice.ts` in fork-core: another account of the same vendor, so the model stays; by itself only for the vendors in fork-core's `adapters/vendors.ts`. Another vendor only when the person turned that on, and never while an own account that offers the model has room. It must report its limits and have more than 5% left. Among several, the one whose longest limit refills soonest.
- **How many.** At most three threads a minute move to one account, and each keeps 5% of its room for ten minutes, because the account's reading does not show them yet.
- **Auto.** Phones and the Mac see one more account, "Claude Auto", when a vendor of `HAS_AUTO` in that file has two or more. A message sent with it goes to the account that refills soonest and has room (`standIn` in `accountChoice.ts`). A thread stays on its account while that has room, because moving means reading the whole conversation again. With no room anywhere it takes the account that is back first. An account that just stopped a thread counts as used up, whatever its last reading says. Agents see the real accounts only. The rest of the server never sees the entry: `adapters/autoEntry.ts` adds it to the list on its way out, `adapters/autoRouting.ts` puts the real account in on the way in, or says that no account offers the model.
- **How.** The same command as changing the account by hand and pressing Resume. A message that never reached the model is sent again, messages that wait for the old account follow, and the thread shows one line that says what happened.
- **No room.** Upstream resumes the thread when its own limit refills. Until then a bar above the message box says so, with the first reset, and offers what has room: another account, else another vendor's model. It goes when the thread runs again, not on a guess about what the server will do (`limitOffer.ts` in fork-core, `LimitBar.tsx`).
- **Settings.** `switchAccountsAtLimit`, on. `switchProvidersAtLimit`, off: a switch on the Mac's Usage page and in Settings, and in the phone's Accounts tab.
- **Turned off just now.** Both are read again under the thread's lock, for the two accounts it is about. A move by hand does not ask them.
- **Undo.** Choose the other account in the message box. A run is moved once at most.

Port: `port.ts`, answered by `adapters/orchestrator.ts`. If a move is refused, the thread stays stopped and the log says why; it is tried again after five minutes.
