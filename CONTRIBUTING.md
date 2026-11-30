# Contributing to tfopt-vis

Thank you for helping. By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ground rules
- Open an issue before larger changes, so the design can be agreed first.
- One topic per pull request; keep PRs small and focused.
- `main` is protected: all changes go through pull requests, and CI must pass.
- The viewer must stay **offline** (no network calls at runtime) and build into **one HTML file**.

## Development setup (once the app exists)
```bash
npm ci
npm run dev      # local development server
npm run build    # single-file offline build
npm test
```

## The bundle contract
- The contract in `contracts/tfopt/<version>/` mirrors the one published by TFOpt.
- Any change to it needs a version bump (minor: added optional columns/files; major: anything breaking)
  and a matching change in TFOpt.

## Commits and pull requests
- Use clear, imperative commit messages (e.g. "Add knockout heatmap view").
- Fill in the pull-request template; include screenshots for UI changes.
- Link the issue the PR resolves ("Closes #123").

## Reporting bugs
Use the bug-report form; include the bundle's producer version and `bundle_schema`, your browser and OS.
Do not attach bundles containing unpublished data to public issues.
