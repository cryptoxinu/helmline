// `./fk egress`: starts the app in an empty home, uses it, and fails when it tries to reach a host
// that `fork/gates/egress-allow.json` does not name.
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { runIsolated } from "../run.mjs";
import { visit } from "./visit.mjs";

const HOOK = path.join(import.meta.dirname, "hook.cjs");
const START_LIMIT_MS = 120_000;
const PAIRING_URL = /http:\/\/127\.0\.0\.1:\d+\/pair#token=\w+/;

export function readLog(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

/** Attempts per host, split by whether the list names the host. */
export function judge(attempts, allow) {
  const allowed = {};
  const refused = {};
  for (const { host, from, page } of attempts) {
    const target = allow.some((entry) => entry.host === host) ? allowed : refused;
    target[host] ??= { times: 0, from: page ?? from };
    target[host].times += 1;
  }
  return { allowed, refused };
}

async function pairingUrl(log, stopped) {
  const deadline = performance.now() + START_LIMIT_MS;
  while (performance.now() < deadline) {
    const found = fs.existsSync(log) && fs.readFileSync(log, "utf8").match(PAIRING_URL);
    if (found) return found[0];
    if (stopped.aborted) break;
    await sleep(250);
  }
  throw new Error(`the app did not start:\n${fs.readFileSync(log, "utf8").slice(-2000)}`);
}

/** @param seconds how long the app is left alone after it was used */
export async function egress({ repo, port, cli, allow, seconds }) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "fork-egress-"));
  const log = path.join(folder, "app.log");
  const attempts = path.join(folder, "attempts.jsonl");
  const stop = new AbortController();
  const ended = new AbortController();
  const app = runIsolated({
    argv: [
      `NODE_OPTIONS=--require ${HOOK}`,
      `FK_EGRESS_LOG=${attempts}`,
      // As on a person's computer: nothing here may be silent only because it was asked to be.
      "DO_NOT_TRACK=0",
      "node_modules/.bin/vp",
      "run",
      "dev",
      // The checkout may hold the home of an earlier run, with choices that keep a feature silent.
      "--home-dir",
      path.join(folder, "home"),
    ],
    port,
    cli,
    log,
    cwd: repo,
    signal: stop.signal,
  }).finally(() => ended.abort());
  try {
    const asked = await visit(repo, await pairingUrl(log, ended.signal), seconds);
    return judge([...readLog(attempts), ...asked], allow);
  } finally {
    stop.abort();
    await app;
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
