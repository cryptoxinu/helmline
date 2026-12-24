# Shared by the Mac app and the phone app

What a row says and which bucket it is in, worked out once so that the two apps never disagree.

- `threads.ts`: the five buckets, a row's words, the headline, the strip of subagents.
- `limits.ts`: what is left on each account and when it refills.
- `steer.ts`: what an agent reads above a message that reaches it in the middle of its work.
- `adapters/`: upstream's threads and accounts as the plain facts the two files above read. Only these import upstream.
