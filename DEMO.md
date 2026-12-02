# Demo script — 2–5 minutes, Noema Resolution Desk

Record a screen capture following this script. Use the dry-run first,
then the live-evidence memo. Do not run a paid ask on camera — the
paid run already happened (2026-12-01, $0.02); show its receipts.

1. (0:00) "Noema on Telegraph is three tracks. The miner resolves an
   asset into an Economic Object. The evaluator scores that resolution.
   This app — the Resolution Desk — is the consumer that closes the
   loop." Show the three workspaces: miner, evaluator, app.
2. (0:45) Run `npm run dry-run` for USDC on Base Sepolia. The miner
   resolves it in-process; the evaluator scores it. Point at the
   result: **evaluator 100/100, VERIFIED, decision ALLOW** — object
   root `0xfc470932…`, evidence root `0x274858…`, memo hash
   `0xe89a398b…`, written to `out/memo-USDC-dry-run.json`. "And the memo verdict is still REVIEW — by design.
   The dry-run checks are labelled SAMPLEs, and the desk caps any
   sample-only memo at REVIEW. A sample can never produce ALLOW."
3. (2:00) Show the E7 story, because it is the honest proof the
   wiring works: earlier today the evaluator scored this same
   resolution **90/100, FAILED, BLOCK — exactly one check failed, E7
   evidence lineage.** "The miner's three evidences shared one source
   name, blockscout, and the evaluator could not trace which snapshot
   backed which claim. The desk BLOCKed instead of faking a pass, the
   miner was fixed with per-evidence snapshot ids, and the same
   resolution now scores 100/VERIFIED." Show the tamper test: rewrite
   one holders claim without recomputing roots → E1 fails, score
   drops, memo BLOCKs. "Tampered evidence never silently passes."
4. (3:00) Run `npm run live-evidence`. Three paid Anjoman receipts,
   $0.02 total: audit inconclusive (no miner could answer), holders
   missing (the sample contract had no holders), sanctions no-match
   (ChainSight, matched false). The memo is written to
   `out/memo-USDC-live-evidence.json`. "Real miners, real receipts — and the
   memo is still BLOCK, but now on the paid receipts alone, audit
   inconclusive plus holders missing. The evaluator is no longer the
   reason: it scores the resolution 100/VERIFIED."
5. (4:00) Run `npm run live` — three unpaid 402 quotes at $0.01 each,
   $0 spent, memo written to `out/memo-USDC-live-probe.json`. "The desk
   probes before it pays, and it never pays on
   its own. A paid run is a manual, approved step." Close: "The desk
   doesn't decide for the exchange — it makes the decision auditable,
   including when the answer is no."
