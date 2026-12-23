# Telling the phone

When a thread needs you, fails or finishes, your Mac tells your phone through Apple's push service. No server of anyone else is involved.

- **When.** A permission, a question, an error, or a result that is still there a few seconds later. The same question or result never buzzes twice. Snoozed and archived threads stay quiet, and so does everything that was already there when the Mac started.
- **What it says.** The thread's name and a few fixed words, never a command, code or a message. Apple sees this text while it delivers it.
- **Which phones.** `phones` in the server settings. The phone writes itself there and takes itself out; one that Apple reports as gone is removed.
- **The key.** `push/<team id>/AuthKey_<key id>.p8` in the app's folder, as downloaded from Apple. Without it nothing is sent, and `canTellPhones` tells the phone so.

Port: `port.ts`, answered by `adapters/server.ts`; `adapters/apple.ts` speaks to Apple. A message that fails is logged and not repeated.
