// What one run did. A run with a failure is never used.
export class Report {
  failures = [];
  notices = [];
  hits = {};
  changed = new Set();

  fail(rule, reason, file) {
    this.failures.push({ rule, reason, ...(file && { file }) });
  }

  notice(rule, reason, file) {
    this.notices.push({ rule, reason, ...(file && { file }) });
  }

  hit(rule, count) {
    this.hits[rule] = (this.hits[rule] ?? 0) + count;
  }

  get ok() {
    return this.failures.length === 0;
  }

  toJSON() {
    const hits = Object.fromEntries(Object.entries(this.hits).sort(([a], [b]) => (a < b ? -1 : 1)));
    return {
      ok: this.ok,
      failures: this.failures,
      notices: this.notices,
      hits,
      changed: [...this.changed].sort(),
    };
  }
}
