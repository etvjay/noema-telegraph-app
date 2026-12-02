# Push-ready — noema-telegraph-app (Noema Resolution Desk)

Status: prepared 2026-12-01 ~22:15 WAT. **NOT pushed.** The GitHub repo
`etvjay/noema-telegraph-app` does not exist yet — the GitHub connector
cannot create repositories (POST /user/repos → 403 "Resource not
accessible by integration", verified twice). Jason must create the repo
first (Blocker 1 in
`~/workspace/noema-telegraph-miner-evaluator/BLOCKERS.md`).

## Manifest (verified)

- File: `/tmp/noema-app-paths` (NUL-delimited, ends in NUL)
- Files: **25** (limit 2,000)
- Total size: **103,768 bytes** (limit 16 MiB UTF-8)
- All files UTF-8. No secret in the selection: no `.env` (only
  `.env.example`, which contains the placeholder `ANJOMAN_API_KEY=<redacted>`
  and states the app reads no key), no private keys. Includes
  `evidence/live-ask-real-*.json/.md/.txt` — the real-asset paid
  Anjoman receipts (USDC Base Sepolia, 2026-12-01 21:11–21:12 UTC,
  $0.02), which contain only public receipts and miner answers.
- Excluded on purpose: `out/` (generated memos), `node_modules/`, `dist/`.

## Command to run once the repo exists

```bash
/opt/hatch/bin/github push-files \
  --owner etvjay \
  --repo noema-telegraph-app \
  --branch main \
  --message "Noema Resolution Desk: app track, E7-fixed, memo files split" \
  --source-dir /home/hatch/workspace/noema-telegraph-app \
  --paths-file /tmp/noema-app-paths
```

Before running: re-check the repo is empty (no commits/refs have appeared)
per the snapshot-push procedure, and re-run the manifest build
(`git ls-files --cached --others --exclude-standard -z`) if any file
changed since this was written. After a confirmed push, record the
commit SHA in the sync record
`/home/hatch/workspace/noema-telegraph-app.muse-github-snapshot-sync.json`.

## Contents (local commit)

- `f887fdf` Noema Resolution Desk: app track, E7-fixed, memo files split
  (12/12 tests; dry-run memo REVIEW, evaluator 100/VERIFIED;
  live-evidence memo BLOCK at $0.02)
