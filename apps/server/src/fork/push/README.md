# Telling the phone

When a thread needs you, fails or finishes, your Mac tells your phone through Apple's push service. No server of anyone else is involved.

- **When.** A permission, a question, a finished plan, an account that ran out, an error, or a result that is still there a few seconds later. The same question or result never buzzes twice. Archived threads stay quiet, and so does everything that was already there when the Mac started. A thread that was put off speaks up early only for what Home also shows then: a permission, a new question or a new error.
- **Subagents.** One that needs you, at any depth, speaks through the thread you see (`adapters/telling.ts`), and that thread is not finished until it has its answer. Their own results never buzz.
- **Offline.** A question goes out when the Mac is online again, as long as it still waits. A result older than ten minutes does not.
- **What it says.** The thread's name and a few fixed words, never a command, code or a message. Apple sees this text while it delivers it.
- **About the computer.** Another part of the app can add a notice in its own words, such as a [drive that hangs](../drive/README.md); Apple sees the drive's name then. `notices.ts` puts it among what the threads say.
- **The Lock Screen card.** With work under way, the phone shows one card for each Mac and tells it where Apple finds it (`phonesToTell[].card`). From then on `cards.ts` keeps it current, also while the app is closed: up to four threads, each with its name and one of Approve, Answer, Failed, Working or Done. Five minutes after the last work the card goes away. iOS lets an app start a card only while it is open.
- **Which phones.** `phonesToTell` in the server settings. The phone writes itself there and takes itself out; one that Apple reports as gone is removed. When no phone is signed in any more (Settings, Sharing & access), nothing is sent; with two phones, one that you remove there hears on until it is gone from the setting.
- **The key.** `push/<team id>/AuthKey_<key id>.p8` in the app's folder, as downloaded from Apple. Without it nothing is sent, and `canTellPhones` tells the phone so.

Port: `port.ts`, answered by `adapters/server.ts`; `adapters/apple.ts` speaks to Apple. A message that fails goes again every 30 seconds, and after ten minutes every five; a card that fails is tried again within a minute.
