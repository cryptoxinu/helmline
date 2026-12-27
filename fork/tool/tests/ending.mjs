// How a run of the test runner ended. Its JSON report leaves out an error outside every test, such as a
// promise nobody waited for, so the runner also loads this file as a reporter, which writes it to the log.
const MARK = "@run-end ";
const TESTS_FAILED = 1;

export default class EndReporter {
  onTestRunEnd(_modules, unhandled, reason) {
    const errors = unhandled.map(({ message }) => String(message).split("\n")[0]);
    console.log(`${MARK}${JSON.stringify({ reason, errors })}`);
  }
}

/** What went wrong besides failed tests, or `undefined` when they explain the exit code. */
export function describeEnd(code, files, log) {
  const line = log.split("\n").findLast((text) => text.startsWith(MARK));
  if (!line) return `ended with ${code} before its tests were done`;
  const { reason, errors } = JSON.parse(line.slice(MARK.length));
  if (errors.length > 0) return `had an error outside every test: ${errors.join("; ")}`;
  if (reason === "interrupted") return "was interrupted";
  if (code === 0) return undefined;
  if (code !== TESTS_FAILED) return `ended with ${code}`;
  const failed = Object.values(files).some((file) => file.failed.length > 0);
  return failed ? undefined : `ended with ${code} although no test failed`;
}
