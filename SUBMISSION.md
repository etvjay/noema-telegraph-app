# SUBMISSION DRAFT — Telegraph Hackathon Season II, Apps & Agents

> **DRAFT — not yet submitted.** Do not submit as-is without the items in
> "What is still missing".
> **Deadline:** Season II closes **3 Dec 2026** per Jason's confirmation
> (2026-12-02). The official timeline page still said **1 Dec 2026
> 23:59 UTC** at last check (2026-12-02 04:49 UTC) — treat the
> submission portal as the final check. Judging 2–8 Dec.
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
- **One line:** Noema, re-created natively in Telegraph terms — the
  app produces the Economic Object for a tokenised asset: identity,
  representation, rights and obligations, evidence and time, complete
  and checkable, assembled from existing Telegraph intents plus
  off-chain issuer evidence. The local Noema miner resolves the
  asset, the local Noema evaluator scores that resolution, and a
  signed decision memo is one consumer of the object — a mandate is
  one way to use it, not the product.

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
npm run object   # resolve + score, emit the Economic Object itself: out/object-USDC.json + .md ($0, no memo, no Telegraph checks)
npm run object -- --contract 0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE --chain ethereum  # NVDAON: out/object-NVDAON.json
npm test          # 13 tests pass
npm run live      # unpaid 402 probes only ($0.01/ask quoted) — never pays, no key; memo in out/memo-USDC-live-probe.json
npm run live-evidence  # + the 3 paid Anjoman receipts ($0.02) from ../noema-telegraph-hackathon/evidence; memo in out/memo-USDC-live-evidence.json
```

No key is needed for any of these. The app reads no credential.

## Evidence (real, labelled honestly)

- **Miner + evaluator (reused, tested 2026-12-02):** miner 66/66
  tests, evaluator 38/38, self-score 15/15. The miner IS registered
  on-chain (registration 6319, Sepolia Diamond) and ACTIVE (re-graded
  PASS after the Task 5 registry update, 2026-12-02). See
  `~/workspace/noema-telegraph-miner-evaluator/`.
- **App tests:** 13/13 pass (`npm test`).
- **Economic Objects emitted:** `out/object-USDC.json` — USDC,
  status RESOLVED, object root
  `0x6867d0b674309967553fca25f17b13b9335ec822828a75e5872928d85895a357`,
  evaluator 100/100 VERIFIED, decision ALLOW, complete — its
  rights-obligations dimension is SOURCED from Circle's transparency
  page and blog;
  `out/object-NVDAON.json` — NVDAON (Ondo tokenized NVIDIA), status
  PARTIALLY_RESOLVED, object root
  `0xaef5366774b51613f5d3315d7421dc1d2e0b8ff21a1c71b2f852653bdce17ad5`,
  evidence root
  `0xb44cca11ac016ff532bb17e7bb6742bc7bc2b2426abba96a568e31be47e696e3`,
  evaluator 100/100 VERIFIED, decision CONDITIONAL. Representation
  (7,665 holders, supply 131,301.421295) and rights (redemption,
  backing, eligibility) are SOURCED from Ondo's own documentation;
  the reserve attestation is UNKNOWN — Ondo publishes daily
  attestations by Ankura, but the product page was not retrievable
  from the build environment, so the object records the reason
  instead of claiming it. Both roots replay from the emitted object
  alone.
- **Dry-run memo:** `out/memo-USDC-dry-run.json` — verdict **REVIEW**
  (= Noema CONDITIONAL), $0.00, memo hash
  `0xb0a7c2829d4b910ba63df67e03c66d37793928cc0ee4b446f62c2e2d888b7615`,
  object root
  `0x6867d0b674309967553fca25f17b13b9335ec822828a75e5872928d85895a357`,
  evidence root
  `0x9f4f8914c4f55dad0ef0847fb264b358dcdb15c7559326a4444199cc7d01d53f`.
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
  USDC object `0x6867d0b6…`, OUSG `0x59011a0c…`, USDY `0x76cedbce…`),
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
  5. *Completed result:* the Economic Object itself — identity,
     representation, rights and obligations, evidence and time, with
     object and evidence roots a reviewer can replay — plus, as one
     consumer of it, a signed memo (hash + deterministic timestamp)
     with a mandate verdict (ALLOW, BLOCK, or REVIEW = Noema
     CONDITIONAL), reason bits, evaluator score, per-check evidence,
     miner IDs, receipts, and a total cost line. The mandate is one
     way to use the object, not the product.
  6. *How to try it:* `npm install && npm run dry-run` (2 minutes, no
     key, no payment).

## Demo

2–5 min video, script in `DEMO.md`. [LINK TO ADD once recorded.]

## Short public summary

Noema Resolution Desk: the app produces the Economic Object for a
tokenised asset — identity, representation, rights and obligations,
evidence and time — complete and checkable, from existing Telegraph
intents plus off-chain issuer evidence. The local Noema miner
resolves the asset, the local Noema evaluator scores that resolution,
and a signed decision memo is one consumer of the object. Built for
Telegraph Season II, Mission 01 Exchange. Live evidence: 3 paid
Anjoman asks, $0.02. The evaluator first caught a real lineage defect
in the miner (90/100, E7), the miner was fixed with per-evidence
snapshot ids, and the same resolution now scores 100/100 VERIFIED —
while the dry-run memo stays REVIEW by design, because samples can
never produce ALLOW. The NVDAON object shows the honest end state:
PARTIALLY_RESOLVED, rights SOURCED from Ondo's own documentation,
the reserve attestation UNKNOWN with the reason recorded.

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

- [ ] **Economic Objects emitted:** `out/object-USDC.json` (RESOLVED)
  and `out/object-NVDAON.json` (PARTIALLY_RESOLVED) are written and
  their roots replay — see "Evidence" above.
- [ ] **Demo video:** record the 2–5 min video from the script in
  `DEMO.md`; paste the link in "Demo" above.
- [ ] **GitHub repo link + reviewer-access link:** both repos are
  live since 2026-12-02 (https://github.com/etvjay/noema-telegraph-app
  and https://github.com/etvjay/noema-telegraph-miner-evaluator);
  paste the reviewer-access link in "Project details" above.
- [ ] **Bounties repo starred:** confirm the GitHub username that
  starred https://github.com/telegraphprotocol/bounties and fill it
  in under "Project details".
- [ ] **Real-asset re-run after the E7 fix:** DONE 2026-12-01
  21:11–21:12 UTC (USDC, Base Sepolia, $0.02 — see Evidence above
  and "What is still missing" item 4). The memo still BLOCKs (audit
  inconclusive + holders missing), so a non-BLOCK live memo would
  need a miner that actually answers the audit/holders intents —
  not a re-run of the same asks.
- [ ] **Live miner registration:** DONE 2026-12-02 — registered
  on-chain (registration 6319, Sepolia Diamond
  `0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b`, $1.10 test-USDC bond).
  Activation is pending devnode grading (fourth fix submitted
  2026-12-02; watch until 12:00 WAT). The submission does not depend
  on activation — the Economic Objects above are produced by the
  in-process miner + evaluator — but report the activation state
  honestly, whatever it is at submission time.
- [ ] **Submission via the official H2 website:** submit the final
  entry (project details, demo, how-to-run, evidence, summaries)
  through the official Season II submission form, not just GitHub.
- [ ] **Deadline:** Season II closes **3 Dec 2026** per Jason's
  confirmation (2026-12-02). The official timeline page still says
  **1 Dec 2026 23:59 UTC** (last checked 2026-12-02 04:49 UTC).
  Confirm the actual close on the submission portal before spending
  the bond.

## What is still missing for a real submission

1. ~~Push this repo to GitHub~~ — DONE 2026-12-02
   (https://github.com/etvjay/noema-telegraph-app); paste the
   reviewer-access link above.
2. Confirm the GitHub username that starred
   https://github.com/telegraphprotocol/bounties.
3. Record the 2–5 min demo video (script in `DEMO.md`); paste the link.
4. Real-asset paid asks: DONE 2026-12-01 21:11–21:12 UTC (USDC,
   Base Sepolia, $0.02 — see Evidence above). The memo still BLOCKs
   (audit inconclusive + holders missing), so a non-BLOCK live memo
   would need a miner that actually answers the audit/holders intents
   — not a re-run of the same asks. The current BLOCK memo is honest
   and submittable as a fail-closed demonstration.
5. Submit via the official H2 website before the deadline (3 Dec 2026
   per Jason's confirmation — see header).
