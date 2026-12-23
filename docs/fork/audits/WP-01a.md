# Audit: WP-01a, transform, rules and gate

Auditor: Astra 6.3. Author: Opus 5.6. The auditor read the diff, the tests and the package text.

**First pass: NO-GO, 15 findings.** The important ones: the gate read its own rules from the tree it was judging; a rule could follow a symlink out of the tree; a rule that matched nothing could pass; a catalog key that could not be recomputed was lost without a word; the isolated runner left processes behind.

**Second pass (`5dfdde7`):** each finding was tried again against the code and is closed by a test that failed before the fix.

**GO**
