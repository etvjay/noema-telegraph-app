# Noema Resolution Desk — Telegraph Hackathon Season II, Apps & Agents

**Track:** Apps & Agents · **Mission:** 01 Exchange

> **The product is the Economic Object. The memo is one consumer of it.**
> This app resolves an asset into a Noema Economic Object — multidimensional,
> evidence-bounded information about the asset that anyone can use — and
> emits that object itself as the primary deliverable
> (`out/object-<ASSET>.json` + `.md`). A decision memo (ALLOW / BLOCK /
> REVIEW, where REVIEW is the desk's display name for Noema **CONDITIONAL**)
> is one optional consumer of the object: a mandate verdict derived from
> it, not the product. The mandate is NOT necessary and is not the point;
> the deliverable is the Economic Object, complete and checkable.

This is the third track of Noema on Telegraph. Miner and Evaluator are
DONE and are reused here, not rebuilt. The old listing desk in
`~/workspace/noema-telegraph-hackathon/` is PAUSED and must not be
submitted — see "How this differs from the paused listing desk" below.

> **Deadline — read this first.** Season II closes **3 Dec 2026**, per
> Jason's confirmation (2026-12-02). The official timeline page still
> said **1 Dec 2026 23:59 UTC** at last check (2026-12-02 04:49 UTC),
> so treat the submission portal as the final check. Judging 2–8 Dec
> (per the official timeline).

## How it works

```
asset (contract + chain)
  → [Miner, in-process] resolve() → canonical EconomicObject
        + VerificationReceipt + DecisionReceipt (default mandate)
  → [Evaluator, in-process] scoreAnswer() → 0–100, VERIFIED /
        CONDITIONALLY_VERIFIED / UNVERIFIED / FAILED, decision
  → [Object] emitEconomicObject() → the Economic Object itself:
        object_root, evidence_root, object_status, four dimensions
        (identity / representation / rights-obligations / evidence-time),
        completeness (honest incompleteness, never a silent gap)
        → out/object-<ASSET>.json + .md  ← the primary deliverable
  → [Capsule] sealCapsule() → the sealed record around the object:
        object + full evaluation + policy snapshot + predecessor link
        + miner/registration identity, with its own canonical capsule
        root → out/capsule-<ASSET>.json + .md; `npm run verify`
        replays it offline in a second session (see CAPSULE.md)
  → [Memo, one consumer] resolution + evaluator score + live Telegraph
        intelligence (SAMPLE checks / unpaid 402 probes / paid Anjoman
        receipts) → ALLOW / BLOCK / REVIEW + reason bits + memo hash
```

- **Miner (reused):** `../noema-telegraph-miner-evaluator/miner/` —
  `resolve()` against a labelled 5-asset registry (USDC Base Sepolia,
  OUSG + USDY + NVDAON + NVDAX Ethereum; snapshots observed 2026-12-01/02, not live values).
  Serves `TOKEN_HOLDER_COUNT_GENERAL` and
  `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL`; sanctions/reserve/audit fail
  closed. Miner id 91007, slug `noema-economic-object`, registered
  on-chain as 6319 on Sepolia and **active** (both intents approved,
  2026-12-02).
- **Evaluator (reused):** `../noema-telegraph-miner-evaluator/evaluator/`
  — `scoreAnswer()`, 14 checks (E1–E15), rubric 0–100, overall
  VERIFIED / CONDITIONALLY_VERIFIED / UNVERIFIED / FAILED. Reference
  scorer only; it cannot ship as code to the Telegraph node (the
  submittable evaluator artifact is a LoRA adapter — see the evaluator
  README).
- **Telegraph (this app):** dry-run SAMPLE checks ($0, no network);
  live mode probes unpaid 402 quotes only ($0.01/ask quoted, $0 spent);
  live-evidence mode reads already-paid Anjoman receipts from files.

## What is reused, and what is NOT re-implemented

The canonical Noema core — RFC 8785 JCS + Keccak-256 with the domain
embedded as a **JSON field**, the 20-field object projection, the
sorted-Merkle evidence root, `deriveStatus`, mandate evaluation
(`noema-policy-v1`) — is imported from the miner/evaluator sources and
compiled together with this app (see `tsconfig.json` `include`). This
app implements NO hashing, NO status derivation, and NO mandate logic
of its own. The memo hash reuses the miner's `hashCanonical` with a
desk memo domain (`noema:resolution-desk:memo:v1`, domain as a field);
it is a memo hash, never presented as a Noema object root.

Attribution: miner + evaluator by the Noema-on-Telegraph miner/evaluator
build, 2026-12-01, `~/workspace/noema-telegraph-miner-evaluator/`
(miner 39/39 tests, evaluator 37/37, self-score 14/14, local only).

## How this differs from the paused listing desk

| | Paused listing desk (`noema-telegraph-hackathon/`) | This desk |
|---|---|---|
| Noema | Modelled in its own simplified shapes | Reuses the miner's canonical object (20 fields, typed) |
| Hashing | Domain as a string prefix (`domain + "\n" + JSON`) — **non-conformant**, different digests | Domain as a JSON field, per HASHING_SPEC.md — the miner's code |
| Evidence root | None computed | Sorted-Merkle evidence root, replayed by the evaluator |
| Scoring | None — memo logic only | Local evaluator, 14 checks, 0–100 |
| Verdicts | ALLOW / BLOCK / REVIEW | ALLOW / BLOCK / REVIEW (= CONDITIONAL); miner/evaluator use ALLOW / BLOCK / CONDITIONAL only |
| Paid asks | Run outside the desk (Anjoman skill script) | Same manual step, but read back through `--evidence-dir` into a memo the desk generates |

## Quick start

```bash
cd ~/workspace/noema-telegraph-app
npm install
npm run object    # USDC/base-sepolia — emit the Economic Object itself:
                  #   out/object-USDC.json + .md (no memo, no Telegraph checks, $0)
npm run dry-run    # USDC/base-sepolia, in-process miner, SAMPLE checks — memo in out/memo-USDC-dry-run.json
npm test           # 13 tests, node:test
npm run live       # same, but probes unpaid 402 quotes ($0.01/ask) — never pays; memo in out/memo-USDC-live-probe.json
npm run live-evidence  # dry-run + the 3 paid Anjoman receipts from
                        #   ../noema-telegraph-hackathon/evidence ($0.02 total)
                        #   memo in out/memo-USDC-live-evidence.json
```

Other assets / options:

```bash
node dist/noema-telegraph-app/src/cli.js dry-run --contract 0x1B19C19393e2d034D8Ff31ff34c81252FcBbee92 --chain ethereum
node dist/noema-telegraph-app/src/cli.js dry-run --contract 0x1B19C19393e2d034D8Ff31ff34c81252FcBbee92 --chain ethereum --compare-with 0x96F6eF951840721AdBF46Ac996b59E0235CB985C --compare-chain ethereum
# Remote miner service instead of in-process (note: port 8080 is already
# in use on this VM — start the miner with PORT=8081):
node dist/noema-telegraph-app/src/cli.js dry-run --miner-url http://127.0.0.1:8081
```

## Current results (verified 2026-12-01, object reframed 2026-12-02)

- `npm run object` (USDC): emits the Economic Object, object root
  `0x6867d0b674309967553fca25f17b13b9335ec822828a75e5872928d85895a357`,
  evidence root
  `0x9f4f8914c4f55dad0ef0847fb264b358dcdb15c7559326a4444199cc7d01d53f`,
  status RESOLVED, evaluator 100/VERIFIED/ALLOW — and
  `completeness.complete === true`: the rights-obligations dimension
  now carries SOURCED redemption, backing and eligibility claims from
  Circle's own transparency page and blog (no dated attestation report
  was bundled, so the claims stay SOURCED, never VERIFIED).
  Every representation fact carries `observed_at` and a `snapshot`
  label (labelled 2026-12-01 snapshots, not live reads). Written to
  `out/object-USDC.json` / `.md`.
- `npm test`: **13/13 pass** — dry-run e2e, reproducibility, unknown
  asset, OUSG-vs-USDY pair, tampered object (E1), tampered payload
  (E2), bad resolution (VERIFIED without evidence), Case C STALE NAV,
  live-evidence folding, sanctions-match BLOCK, samples-never-ALLOW,
  evaluator corpus control (100/VERIFIED), Economic Object emission
  (all four dimensions complete, snapshot-labelled
  representation facts).
- `npm run dry-run` (USDC): evaluator **100/100, VERIFIED, decision
  ALLOW** — the miner E7 lineage defect is fixed (see below). Memo
  **REVIEW** (= CONDITIONAL, $0.00): dry-run Telegraph checks are
  SAMPLEs, and samples can never ALLOW — an ALLOW memo needs
  live-evidence mode with passing live-paid checks. Memo hash
  `0xb0a7c2829d4b910ba63df67e03c66d37793928cc0ee4b446f62c2e2d888b7615`
  (reproducible across runs), written to
  `out/memo-USDC-dry-run.json` / `.md`.
- `npm run live` (USDC): all 3 intents probe-402 at **$0.01/ask**,
  $0 spent, no payment. Memo REVIEW (probe checks cap at REVIEW),
  hash `0x1672609ef100c724c4634c0e1d4046847d6b74d0a42351a4ae5b5bc92dfb3a23`,
  written to `out/memo-USDC-live-probe.json` / `.md`.
- `npm run live-evidence` (USDC + the 2026-12-01 paid receipts from
  `../noema-telegraph-hackathon/evidence`, against the fake SAMPLE-RWA
  contract): audit inconclusive ($0.00, general model refused), holders
  missing ($0.01, PREFLIGHT), sanctions no-match ($0.01, ChainSight) —
  **total $0.02**, memo BLOCK, hash
  `0x4e480258c1ae83caf2ba2af70b082eb7cf6adb40219438844e3f7447a179e7b7`.
  (BLOCK is on the live evidence alone now — the evaluator no longer
  BLOCKs: it scores 100/VERIFIED.)
- **Real-asset live evidence (new, 2026-12-01 21:11–21:12 UTC):** the
  same 3 asks re-run on the real USDC contract on Base Sepolia
  (`0x036CbD53842c5426634e7929541eC2318f3dCF7e`), receipts in
  `evidence/live-ask-real-*.json` — audit inconclusive ($0.00, general
  model refused, no miner could answer), holders missing ($0.01,
  ChainWire Sourced Token Holders id 73102, holders_count null,
  conflicting sources), sanctions no-match ($0.01, PREFLIGHT id
  20260828, matched false, score 0, conflicting list snapshots) —
  **total $0.02**, memo BLOCK, hash
  `0x09b58d1c867169052765a573715e04a4a65bf3e96456603d2ceec77210a4587e`.
  Run it with `node dist/noema-telegraph-app/src/cli.js live-evidence
  --evidence-dir evidence` (the npm script defaults to the SAMPLE
  evidence dir). Finding: live miners still cannot establish a holder
  count for this token — the Noema miner's labelled snapshot
  (986,496 holders) is what actually establishes it.

## Known integration gap — FIXED 2026-12-01 (miner E7 lineage)

Scoring the miner's USDC resolution used to give **90/100, FAILED,
BLOCK**, with exactly one failed check: **E7 evidence lineage**. The
miner's evidence records shared one source NAME (`blockscout`) across
three evidences (token, holders, supply), while the evaluator's lineage
check resolves a source by exact name to a single snapshot — the token
snapshot won the lookup, so the holders/supply claims failed
`SOURCE_CONTENT_HASH_MISMATCH` and `CLAIM_SOURCE_REFERENCE_MISMATCH`.

**Fixed in the miner** (`miner/src/miner.ts`, `ev()` + claim
`sourceRefs`): each evidence record's `source` is now a per-evidence
snapshot id, `snap:<evidence-id>`, each claim's `sourceRefs` name
exactly the snapshot for its evidence, and the source name is preserved
in `metadata.source_name`. No evaluator change, no object rewriting, no
hashing change — roots re-derived honestly (USDC object root
`0x6867d0b674309967553fca25f17b13b9335ec822828a75e5872928d85895a357`,
evidence root
`0x9f4f8914c4f55dad0ef0847fb264b358dcdb15c7559326a4444199cc7d01d53f`).
The USDC resolution now scores **100/VERIFIED/ALLOW**; the dry-run memo
is REVIEW only because its Telegraph checks are SAMPLEs (see "Memo
rules" — samples can never ALLOW). The live-evidence memo is still
BLOCK on the 2026-12-01 paid receipts (audit inconclusive + holders
missing), which the fix does not change.

## Memo rules (fail-closed)

The memo is one consumer of the Economic Object: it combines the
object with an evaluator score and Telegraph intelligence into a
verdict. It never changes the object, and no memo verdict is ever
presented as the object itself.

- BLOCK on: unknown asset, object validation violations, object state
  STALE / REVOKED / CONFLICTING / INSUFFICIENT_EVIDENCE, evaluator
  FAILED or decision BLOCK, sanctions match, missing holder count or
  other missing/error Telegraph check.
- REVIEW (= CONDITIONAL) on: dry-run samples, live probes only, an
  inconclusive audit alone, or an evaluator CONDITIONALLY_VERIFIED /
  CONDITIONAL result. Samples can never ALLOW.
- ALLOW only when: live-paid evidence, all checks pass, evaluator
  VERIFIED and decision ALLOW. (Not reachable with the 2026-12-01
  receipts: the paid holders answer is missing and the audit is
  inconclusive, so live-evidence BLOCKs on those grounds.)

## Live mode rules (read before running anything live)

- This app reads **NO API key and NO wallet key**. Live mode sends no
  auth header. `.env.example` is empty on purpose.
- Live probe: unpaid 402 quotes only. It never completes an x402
  payment and never signs an escrow authorisation.
- A paid ask is a **manual, user-approved step** through the Anjoman
  skill (`node vendor-anjoman-skill/scripts/anjoman.mjs auto --intent
  <INTENT> --params '<json>'` in the paused desk's folder, or the
  Anjoman dashboard). Its receipts are read back with
  `--evidence-dir`. The app never runs a paid ask itself.
- The paid receipts in `../noema-telegraph-hackathon/evidence/` are
  **Anjoman receipts, not Engine signal hashes**: `GET
  /engine/v1/signal/{receipt}` returned 404 for all three on
  2026-12-01. The memo says so; Engine signal verification is NOT
  claimed.
- Spend caps: $0.50/ask, $0.10/memo hard stop. The 2026-12-01 paid run
  cost $0.02 total.

## Layout

```
src/
  resolution.ts  Miner resolve (in-process / HTTP) + evaluator scoring
                 + SourceSnapshot construction + default mandate
  object.ts      emitEconomicObject(): the Economic Object as the primary
                 output — dimensions, completeness, human-readable .md.
                 Reuses roots/status from the miner/evaluator; no
                 re-hashing, no re-derivation, no memo on this path.
  telegraph.ts   SAMPLE checks / live 402 probe / Anjoman evidence loader
  memo.ts        Fail-closed decision memo (ALLOW/BLOCK/REVIEW) + memo hash
                 — one consumer of the Economic Object, not the product
  cli.ts         dry-run / live / live-evidence / object CLI
  types.ts       Desk-only types (memo, checks, modes)
samples/         Fresh SAMPLE Telegraph responses (labelled, never real)
tests/           13 node:test tests
out/             Generated objects and memos (gitignored), one file per
                 mode so runs never overwrite each other:
                 object-<SYMBOL>.json/.md,
                 memo-<SYMBOL>-dry-run.json/.md,
                 memo-<SYMBOL>-live-probe.json/.md,
                 memo-<SYMBOL>-live-evidence.json/.md
```

## What is still missing for a real submission

See `SUBMISSION.md` for the full list. In short: a demo video (script
in `DEMO.md`), a GitHub repo link (live since 2026-12-02:
https://github.com/etvjay/noema-telegraph-app),
confirmation that the bounties repo was starred, a real-asset re-run
with fresh paid asks after the E7 fix, and submission via the official
H2 website before the deadline.
