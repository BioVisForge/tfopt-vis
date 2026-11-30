# Security Policy

## Supported versions
Only the latest release receives fixes. Before the first release, only `main` is supported.

## Reporting a vulnerability
Please **do not** open a public issue. Use GitHub's private vulnerability reporting:
**Security → Report a vulnerability** on this repository
(https://github.com/BioVisForge/tfopt-vis/security/advisories/new).

You will get an acknowledgement within 7 days. Please include steps to reproduce and, if possible, a minimal bundle.

## Scope
tfopt-vis opens run bundles (folders or .zip files) locally in the browser. Relevant issues include unsafe handling of
untrusted bundles (zip bombs, path handling, script injection via table content) and any unintended network access.
