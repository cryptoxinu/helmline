# A drive that stops answering

Projects often live on an external drive. macOS can stop answering for such a drive while the drive itself is fine. Every command that touches it then hangs, the agents look busy, and nobody notices for an hour. Here Helmline notices after about a minute and tells your phone.

- **Which drives.** Those that hold a project or the folder for worktrees, by their path: `/Volumes/…` on a Mac, `/mnt/…` and `/media/…` on Linux. Not watched: the computer's own disk, a project behind a link, and a folder that only one thread uses.
- **How.** Every 30 seconds a small process of its own lists the top folder of the drive. The server never touches the drive for this: a file call that hangs would take one of its few threads with it.
- **When it counts as frozen.** No answer for 20 seconds, or "Interrupted system call", at two looks in a row, so that a busy Mac or a disk that wakes up is no alarm. While a process hangs, no second one is started; that it ends is the sign that the drive is back.
- **What you see.** A message on every phone that wants messages, one when the drive is back, and a line in the log for both. One that disappears while it hangs counts as "not answering" until it answers again.
- **What looks the same.** A question of macOS whether Helmline may use the drive, until you answer it, and a network drive whose server is away.
- **What it does not do.** It holds no work back and repairs nothing. What hangs goes on by itself when the drive answers.

`contract.ts` decides, `keeper.ts` looks, `adapters/listing.ts` answers `port.ts`. The words go to the phone as a notice of [push](../push/README.md), joined in `compose.ts`.
