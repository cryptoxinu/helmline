# In from the internet

Tailscale is the usual way in. This switch opens a second one, for when a phone cannot run Tailscale. It is off until somebody turns it on, on the phone (Settings, Environments) or on the Mac (Settings, Sharing & access).

- **For how long.** Eight hours unless you choose otherwise, a week at most. Then the Mac shuts it by itself, and open connections end within seconds. It survives a restart of the Mac until that time.
- **How.** Tailscale Funnel, on the address the phone already uses, so nothing is paired again. Tailscale passes the encrypted connection on and cannot read it. `keeper.ts` compares the wish with what Tailscale really does, every quarter of a minute while it is open.
- **Who gets in.** Only a phone that was paired before, and it signs each request with a key that never leaves it. A browser's cookie or a copied token gets nowhere from the internet. The same goes for a ticket for the live connection (`internet-socket-needs-key`). `guard.ts` lists the few addresses such a phone needs. Everything else answers "Not Found": the web app, its sign-in, the tools for agents, previews of local pages.
- **No pairing.** A pairing code from the internet is refused, even a right one (`internet-pairs-nobody` in `fork/rules/internet.mjs`).
- **What a stranger can learn.** Who knows the address can read what the Mac is called, its system and Helmline's version, and that something wants a key.
- **After a crash.** Quitting shuts Funnel. A Helmline that was killed cannot; the address then leads to a port where nothing answers until Helmline starts again and shuts it.
- **When it is off,** a request from the internet gets "Not Found" whatever Tailscale does.

Who is a stranger: Tailscale marks each request from the internet (`Tailscale-Funnel-Request`) and removes that mark, and the names of Tailscale users, from what strangers send. While the switch is on, a request through any other proxy without a Tailscale name counts as one too.

It does not open when Tailscale HTTPS is off, when the Tailscale account does not allow Funnel, or when another app shares the port, because Funnel opens the whole port. The switch then says why.

Not over the internet: voice through the Mac, simulators, and previews of local pages. They need Tailscale.

Port: `port.ts`, answered by `adapters/tailscale.ts`. `adapters/door.ts` is the guard in front of the server. `adapters/wholeServer.test.ts` starts the real server and tries upstream's whole described API and one address of each other kind, so a server that is put together in another way is noticed.
