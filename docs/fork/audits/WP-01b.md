# Audit: WP-01b, base commits, patch capture, verify and promotion

Auditor: Astra 6.3. Author: Opus 5.6. The auditor read the diff, the tests and the package text.

**First pass (`53a73ad`): NO-GO, 12 findings.** All closed in `ee7162a`.

**Second pass: NO-GO, 2 findings.** Capture could delete a file it had not written, and promotion went through `git merge`, which could move from the wrong tip. Promotion is now one compare-and-swap of the ref with `main` not checked out anywhere (`71d298e`). A flaky test led to a real fault: a copied Git index looked newer than it was and hid an edit made in the same second.

**Third pass: one point left**, a hand-placed `*.patch` file that capture replaces. Settled by the managing session, not by the auditor: the patch folder is generated, so capture keeps replacing it, prints the command that shows each old version, and refuses any other kind of file (`9eab8fe`). The WP-02 audit covers that diff again.

**GO**, on that ruling.
