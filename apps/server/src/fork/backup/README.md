# Copies of the database

Every thread is in one file, and a new build may change that file so that the build before it cannot open it any more. So there are copies, beside it, in `~/.helmline/userdata/backups/`.

- **Before an upgrade.** When a build is about to change the database, it first copies it as it is (`upgrade-164-170` in the name: from which version to which). The last two stay. An upgrade that broke off and is tried again, by this build or a newer one, keeps the copy from before the first attempt.
- **Once a day**, while the app runs. The last three stay.
- **What is in a copy.** The database with its log, the settings and the keyboard shortcuts. Not in it: pictures in messages, sign-ins and keys. They stay where they are, and an upgrade does not touch them.
- **Room.** On a Mac a copy shares its blocks with the original, so it is made at once and grows only as the original changes. With less than 2 GB free, or a database that cannot be read, there is no copy, and the log says so; the app starts all the same.
- **What it does not help against:** a broken disk or a lost Mac. The copies are on the same disk; Time Machine takes them along.
- **Going back:** [Running Helmline](../../../../../docs/fork/RUNNING.md#going-back).

`contract.ts` decides, `keeper.ts` acts, `adapters/` copies. Hook: `backup-before-upgrade` in `fork/rules/server.mjs`. Not on Windows, which has no `cp`.
