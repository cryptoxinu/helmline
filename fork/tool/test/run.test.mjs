import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { FORK, scratch } from "./fixture.mjs";

const PRINT = `process.stdout.write(JSON.stringify({ env: process.env, home: require("os").homedir() }))`;

function fk(args, env, tmp) {
  return spawnSync(process.execPath, [path.join(FORK, "tool/cli.mjs"), "run", ...args], {
    encoding: "utf8",
    env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: tmp, ...env },
  });
}

test("a run sees a temporary home and none of the caller's variables", (t) => {
  const tmp = fs.realpathSync(scratch(t));
  const secrets = { ANTHROPIC_API_KEY: "x", T3CODE_HOME: "/x", T3CODE_RELAY_URL: "y", CI: "1" };
  const result = fk(["PLANTED=yes", process.execPath, "-e", PRINT], secrets, tmp);
  assert.equal(result.status, 0, result.stderr);
  const { env, home } = JSON.parse(result.stdout);
  for (const name of Object.keys(secrets)) assert.equal(env[name], undefined, name);
  assert.equal(env.PLANTED, "yes");
  assert.equal(env.HELMLINE_PORT, "14773");
  assert.ok(home.startsWith(tmp + path.sep));
  assert.ok(env.TMPDIR.startsWith(home));
  assert.deepEqual(fs.readdirSync(tmp), [], "the home is removed");
});

test("a process the command left behind is ended", (t) => {
  const tmp = fs.realpathSync(scratch(t));
  const file = path.join(scratch(t), "pid");
  const child = `require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" })`;
  const script = `const c = ${child}; require("node:fs").writeFileSync(${JSON.stringify(file)}, String(c.pid)); c.unref()`;
  assert.equal(fk([process.execPath, "-e", script], {}, tmp).status, 0);
  const pid = Number(fs.readFileSync(file, "utf8"));
  assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
});

test("the exit code is passed on and the home is removed after a failure", (t) => {
  const tmp = scratch(t);
  assert.equal(fk([process.execPath, "-e", "process.exit(7)"], {}, tmp).status, 7);
  assert.equal(fk(["/nonexistent/command"], {}, tmp).status, 1);
  assert.equal(fk([], {}, tmp).status, 1);
  assert.deepEqual(fs.readdirSync(tmp), []);
});
