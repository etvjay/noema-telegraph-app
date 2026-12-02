# SUBMISSION DRAFT — Telegraph Hackathon Season II, Apps & Agents

> **DRAFT — not yet submitted.** Do not submit as-is without the items in
> "What is still missing".
> **Deadline:** official Season II close is **1 Dec 2026 23:59 UTC**
> (00:59 WAT 2 Dec), judging 2–8 Dec. A Dec 3 extension is NOT confirmed
> on the official timeline page (last checked 2026-12-01 15:56 UTC);
> Jason says the competition closes 3 Dec and to work to that date.
> Apps & Agents prize: **$3,000**; pass mark **≥70/100**, technical
> **≥24/35**. Star required:
> https://github.com/telegraphprotocol/bounties.

## Project details

- **Project:** Noema Resolution Desk
- **Track:** Apps & Agents
- **Mission:** 01 Exchange
- **Team / contact:** Jason (Victory Etumonu, victoryetj@gmail.com)
- **Repo / reviewer-access link:** [TO ADD — push
  `~/workspace/noema-telegraph-app/` to GitHub and paste the link]
- **GitHub username that starred the bounties repo:** [TO CONFIRM]
- **One line:** Noema, re-created natively in Telegraph terms — the local
  Noema miner resolves an asset into an Evidence-Bounded Economic Object,
  the local Noema evaluator scores that resolution, and this app combines
  resolution + score + live Telegraph intelligence into a signed decision
  memo. Miner and evaluator are the other two tracks; this app is the
  consumer that closes the loop.

## Missions / Intents used

| Intent | Role in this app | Live status, 1 Dec 2026 |
|---|---|---|
| `TOKEN_HOLDER_COUNT_GENERAL` | Miner serves it; app's holder-breadth check | Active, 25 miners |
| `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` | Miner serves it; concentration input | Active, 31 miners |
| `SMART_CONTRACT_AUDIT_GENERAL` | App's audit check (live evidence) | Registered, not active, 21 miners, no response schema |
| `SANCTIONS_SCREENING_MATCH_GENERAL` | App's sanctions check (live evidence) | Active, 33 miners |

No dedicated `HOLDER_CONCENTRATION` intent exists — never claimed.
No canonical intent fits "resolve an RWA Economic Object" as a whole
(RWA: 0 hits in the 136-intent catalogue) — see the miner's
`NEW-INTENT-PROPOSAL.md` (proposal only).

## How to run (reviewer)

```bash
cd noema-telegraph-app
npm install
npm run dry-run   # USDC/base-sepolia, in-process miner, SAMPLE checks, $0 — memo in out/memo-USDC-dry-run.json
npm test          # 12 tests pass
npm run live      # unpaid 402 probes only ($0.01/ask quoted) — never pays, no key; memo in out/memo-USDC-live-probe.json
npm run live-evidence  # + the 3 paid Anjoman receipts ($0.02) from ../noema-telegraph-hackathon/evidence; memo in out/memo-USDC-live-evidence.json
```

No key is needed for any of these. The app reads no credential.

## Evidence (real, labelled honestly)

- **Miner + evaluator (reused, tested 2026-12-01):** miner 40/40
  tests, evaluator 37/37, self-score 14/14, local only, NOT registered
  on-chain. See `~/workspace/noema-telegraph-miner-evaluator/`.
- **App tests:** 12/12 pass (`npm test`).
- **Dry-run memo:** `out/memo-USDC-dry-run.json` — verdict **REVIEW**
  (= Noema CONDITIONAL), $0.00, memo hash
  `0xe89a398b94564a0d4a60bcde3f6e6bdf485f38dd0c0d2e202daa936f0d31dee1`,
  object root
  `0xfc470932072c5302836f6032dd76715355e2c75d2b1fa90b59a9366c858cbf78`,
  evidence root
  `0x274858a49ae00438b2ce169a5530c32e95f0a0aecf41f83977284ac6dcd33269`.
  The evaluator scores the miner's USDC resolution **100/100,
  VERIFIED, decision ALLOW** — and the memo is still REVIEW, by
  design: dry-run checks are labelled SAMPLEs, and `memo.ts` caps
  sample-only memos at REVIEW (reason `dry_run_sample_only`). A
  sample can never produce ALLOW; that rule was not weakened.
- **Live probe, 2026-12-01:** all 3 intents 402 at $0.01/ask, $0 spent.
  Memo `out/memo-USDC-live-probe.json`, hash `0x1672609ef100c724c4634c0e1d4046847d6b74d0a42351a4ae5b5bc92dfb3a23`
  (re-derived after the E7 fix — the pre-fix hash was `0x5f94a9…`).
- **Live paid asks via Anjoman, 2026-12-01 ~15:40 WAT (approved,
  $0.02):** audit inconclusive ($0.00, general model refused, receipt
  `0x5edab9…5286a4`); holders missing ($0.01, PREFLIGHT, receipt
  `0x46ad05…08a6fd`); sanctions no-match ($0.01, ChainSight, receipt
  `0xbd02ca…33b9`). Raw files in
  `../noema-telegraph-hackathon/evidence/live-ask-*.json`. Live-evidence
  memo `out/memo-USDC-live-evidence.json`, hash
  `0x4e480258c1ae83caf2ba2af70b082eb7cf6adb40219438844e3f7447a179e7b7`
  (re-derived after the E7 fix — the pre-fix hash was
  `0x96bc85…`),
  verdict BLOCK — on the paid receipts alone (audit inconclusive +
  holders missing), **no longer on the evaluator**: the evaluator now
  scores the miner's USDC resolution 100/VERIFIED (see below).
- **Real-asset live paid asks via Anjoman, 2026-12-01 21:11–21:12 UTC
  ($0.02):** the same 3 asks re-run on the real USDC contract on Base
  Sepolia — audit inconclusive ($0.00, general model refused, receipt
  `0x76f3db…a1ad6b`); holders missing ($0.01, ChainWire id 73102,
  holders_count null, receipt `0x87f340…5022c17`); sanctions no-match
  ($0.01, PREFLIGHT id 20260828, matched false, score 0, receipt
  `0xdf585a…630ae1`). Raw files in `evidence/live-ask-real-*.json`.
  Live-evidence memo (run with `--evidence-dir evidence`), hash
  `0x09b58d1c867169052765a573715e04a4a65bf3e96456603d2ceec77210a4587e`,
  verdict BLOCK — same grounds, now on a real asset. Finding: live
  miners still cannot establish a holder count for this token; the
  Noema miner's labelled snapshot (986,496 holders) is what
  establishes it.
- **Signal verification limit (honest):** `GET
  /engine/v1/signal/{receipt}` returned 404 for all three receipts —
  they are Anjoman receipts, not Engine signal hashes. Engine signal
  verification is NOT claimed.
- **The E7 lineage story — caught, fixed, re-verified:** the evaluator
  first scored the miner's USDC resolution **90/100, FAILED/BLOCK**,
  with exactly one failed check, **E7 evidence lineage** — the miner's
  evidence records shared one source NAME (`blockscout`) across three
  evidences, while the evaluator resolves a source by exact id to a
  single snapshot. The app did not rewrite the miner's object to fake
  a pass; it reported 90 and BLOCKed. The fix is in the miner
  (per-evidence snapshot ids, `snap:<evidence-id>`, re-derived roots:
  USDC object `0xfc470932…`, OUSG `0x59011a0c…`, USDY `0x76cedbce…`),
  committed in `~/workspace/noema-telegraph-miner-evaluator/`. After
  the fix the same resolution scores **100/100, VERIFIED** through the
  same evaluator code, and the dry-run memo's evaluator section is
  ALLOW. The evaluator's own corpus case also scores 100/VERIFIED
  through the same code, as a control.

## Commercial summary

- **Who is the user / buyer:** an exchange listing team — and behind
  it, any autonomous agent that must decide whether it can rely on a
  tokenised asset. The buyer is the desk operator deciding whether an
  asset may be relied on, with the evidence to show why.
- **How often:** every listing / reliance decision, and again on every
  material change (new share class, new chain representation, NAV
  restatement, sanctions-list update) — per asset per version.
- **Flow:** Problem → Telegraph request → Intelligence / provider
  evidence → Observed cost → Completed result → How to try it.
  1. *Problem:* an agent can fetch a token's price and holders and
     still not know what economic object it is, which claims support
     it, or what changed.
  2. *Telegraph request:* the local Noema miner resolves the asset;
     the desk buys audit, holder breadth, and sanctions intelligence
     in parallel for the same object.
  3. *Intelligence / provider evidence:* miner signals plus the
     object's own evidence records, each hash-verified (Keccak-256,
     domain as a JSON field); the evaluator replays roots, lineage,
     and the equivalence gate — and fails closed.
  4. *Observed cost:* $0.02 for 3 live asks ($0.01 + $0.01 + $0.00),
     under the $0.10/memo hard stop; dry-run and probe $0.00.
  5. *Completed result:* a signed memo (hash + deterministic
     timestamp) — ALLOW, BLOCK, or REVIEW (= Noema CONDITIONAL) —
     with reason bits, evaluator score, per-check evidence, miner IDs,
     receipts, and a total cost line.
  6. *How to try it:* `npm install && npm run dry-run` (2 minutes, no
     key, no payment).

## Demo

2–5 min video, script in `DEMO.md`. [LINK TO ADD once recorded.]

## Short public summary

Noema Resolution Desk: the local Noema miner resolves a tokenised
asset into an Evidence-Bounded Economic Object, the local Noema
evaluator scores that resolution, and the desk combines it with live
Telegraph intelligence into a signed decision memo. Built for
Telegraph Season II, Mission 01 Exchange. Live evidence: 3 paid
Anjoman asks, $0.02. The evaluator first caught a real lineage defect
in the miner (90/100, E7), the miner was fixed with per-evidence
snapshot ids, and the same resolution now scores 100/100 VERIFIED —
while the dry-run memo stays REVIEW by design, because samples can
never produce ALLOW.

## Growth plan — 3 public updates (DRAFTS, do not post)

1. **"Our evaluator caught our own miner"** — the E7 lineage story:
   what the defect was, why the desk BLOCKed instead of faking a pass,
   the per-evidence snapshot-id fix, and the re-verified 100/VERIFIED.
   Audience: Telegraph builders + judges.
2. **"Noema on Telegraph is three tracks, not one app"** — miner,
   evaluator, app; what each one is and how they fit. Audience: RWA /
   agent builders.
3. **"Our first real Telegraph purchase: what 3 intents actually
   cost"** — the $0.02 live run, receipts, what broke (audit intent
   has no schema; Anjoman receipts are not Engine signals). Audience:
   Telegraph builders + hackathon judges.

## Pre-submission checklist — do NOT submit until every box is ticked

Prepared only — nothing here has been executed (no repo created, no
push, no video recorded, no registration, no paid run). The full
numbered blockers list (1–10) is in
`~/workspace/noema-telegraph-miner-evaluator/BLOCKERS.md` (written
2026-12-01 ~22:15 WAT while Jason sleeps); the push commands are in
each workspace's PUSH-READY.md.

- [ ] **Demo video:** record the 2–5 min video from the script in
  `DEMO.md`; paste the link in "Demo" above.
- [ ] **GitHub repo link + reviewer-access link:** push
  `~/workspace/noema-telegraph-app/` (and the miner/evaluator repos
  it reuses) to GitHub; paste the reviewer-access link in "Project
  details" above. The repos are local only today — no remote exists.
- [ ] **Bounties repo starred:** confirm the GitHub username that
  starred https://github.com/telegraphprotocol/bounties and fill it
  in under "Project details".
- [ ] **Real-asset re-run after the E7 fix:** the current live
  evidence is against the fake SAMPLE-RWA contract from the 2026-12-01
  paid run (audit inconclusive, holders missing → BLOCK). For a
  non-BLOCK live memo, run fresh paid asks for a real asset (manual,
  user-approved Anjoman step) and re-run `npm run live-evidence`
  so the memo reflects the fixed miner.
- [ ] **Live miner registration:** the miner/evaluator are local only,
  NOT registered on-chain. Register the miner (public HTTPS host,
  IPFS pin, Ethereum Sepolia Diamond
  `0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b`, ~$1.10 test-USDC bond)
  per `miner/REGISTER-CHECKLIST.md` — host + wallet + bond need
  Jason's approval first.
- [ ] **Submission via the official H2 website:** submit the final
  entry (project details, demo, how-to-run, evidence, summaries)
  through the official Season II submission form, not just GitHub.
- [ ] **Deadline:** Jason's working target is **3 Dec 2026** — but the
  official timeline page still says **1 Dec 2026 23:59 UTC** (last
  checked 2026-12-01 15:56 UTC). Confirm the actual close on the
  submission portal before spending the bond; treat 1 Dec 23:59 UTC
  as the deadline until the portal itself says otherwise.

## What is still missing for a real submission

1. Push this repo to GitHub; paste the reviewer-access link above.
2. Confirm the GitHub username that starred
   https://github.com/telegraphprotocol/bounties.
3. Record the 2–5 min demo video (script in `DEMO.md`); paste the link.
4. Real-asset paid asks: DONE 2026-12-01 21:11–21:12 UTC (USDC,
   Base Sepolia, $0.02 — see Evidence above). The memo still BLOCKs
   (audit inconclusive + holders missing), so a non-BLOCK live memo
   would need a miner that actually answers the audit/holders intents
   — not a re-run of the same asks. The current BLOCK memo is honest
   and submittable as a fail-closed demonstration.
5. Submit via the official H2 website before the deadline (officially
   1 Dec 23:59 UTC; Jason's working target 3 Dec — see header).
