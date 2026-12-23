// Loaded into every Node process of a run (`NODE_OPTIONS=--require`). Writes down each attempt to
// reach something outside this computer, with the code that made it, and refuses it.
const dns = require("node:dns");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");

const log = process.env.FK_EGRESS_LOG;

/** This computer under its other names: the app asks whether a port is free on each of them. */
const own = new Set([
  os.hostname(),
  ...Object.values(os.networkInterfaces())
    .flat()
    .map((entry) => entry.address),
]);

const isLocal = (host) =>
  !host ||
  own.has(host.split("%")[0]) ||
  host === "localhost" ||
  host.endsWith(".localhost") ||
  host === "::1" ||
  host === "::" ||
  host === "0.0.0.0" ||
  /^(?:::ffff:)?127\./.test(host);

/** The first frames that are neither Node's nor this file's: who asked. */
function caller() {
  const frames = (new Error().stack ?? "").split("\n").slice(1);
  return frames
    .filter((frame) => !frame.includes("node:") && !frame.includes(__filename))
    .slice(0, 4)
    .map((frame) => frame.trim());
}

function refuse(host, kind) {
  fs.appendFileSync(log, `${JSON.stringify({ host, kind, pid: process.pid, from: caller() })}\n`);
  const error = new Error(`${host} is outside this computer (./fk egress)`);
  return Object.assign(error, { code: "ENOTFOUND", hostname: host });
}

if (log) {
  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    const [options] = Array.isArray(args[0]) ? args[0] : args;
    const host = typeof options === "object" && options ? options.host : args[1];
    const isPath = typeof options === "string" || Boolean(options?.path);
    if (isPath || typeof host !== "string" || isLocal(host)) return connect.apply(this, args);
    const error = refuse(host, "connect");
    process.nextTick(() => this.destroy(error));
    return this;
  };

  const lookup = dns.lookup;
  dns.lookup = function (host, options, callback = options) {
    if (isLocal(host) || net.isIP(host)) return lookup.call(this, host, options, callback);
    const error = refuse(host, "lookup");
    process.nextTick(() => callback(error));
    return {};
  };
  const lookupAsync = dns.promises.lookup;
  dns.promises.lookup = async (host, options) => {
    if (isLocal(host) || net.isIP(host)) return lookupAsync(host, options);
    throw refuse(host, "lookup");
  };
}
