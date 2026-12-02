# Demo script — 2–5 minutes, Noema Resolution Desk

Record a screen capture following this script. The spine is the
Economic Object itself — not the memo. Do not run a paid ask on
camera — the paid run already happened (2026-12-01, $0.02); show its
receipts.

1. (0:00) "Noema produces the information surrounding an asset —
   here is one, complete, for a tokenized stock." Run
   `npm run object -- --contract
   0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE --chain ethereum` and
   open `out/object-NVDAON.md`. Walk the four dimensions: identity —
   NVIDIA (Ondo Tokenized Stock), issuer Ondo Global Markets (BVI)
   Limited; representation — 7,665 holders, supply 131,301.421295;
   rights — redeemable to USDon or USDC, backed 1:1 by shares with
   US custodians, restricted to non-US investors — all SOURCED from
   Ondo's own documentation, each with its evidence ref and
   observed_at. Point at the status line: PARTIALLY_RESOLVED, object
   root `0xaef53667…`, evaluator 100/100 VERIFIED, decision
   CONDITIONAL. "Partially resolved is the honest status: the reserve
   attestation is UNKNOWN — Ondo publishes daily attestations by
   Ankura, but the product page was not retrievable from our
   environment, so the object says so instead of claiming it." One
   line on the second object: the same command for USDC gives a
   RESOLVED object (`out/object-USDC.json`, root `0xfc470932…`),
   complete except its rights are unclaimed — it says that too.
2. (1:30) The impostor. "Three things are called NVDA. Only two are
   real." Show the finding: asking the live miner for the bare symbol
   "NVDA" returns an unrelated token (`0x62Ec03…`, supply
   21.861328). Show that resolving by contract address gives the
   right object, and that resolving the bare symbol as a contract
   returns INSUFFICIENT_EVIDENCE — the object refuses a name that
   does not identify an asset. Then the equivalence gate: the
   evaluator's corpus case (nvdaon-vs-nvdax-vs-impostor) scores
   FAILED/BLOCK, 90 — NVDAON and NVDAX are different issuers,
   different redemption, different backing; the impostor shares only
   a symbol. "Similar exposure is not equivalence, and a symbol is
   not an identity." Note honestly: the live symbol search still
   takes the first match today — the disambiguation fix ships after
   miner activation, as its own tested change.
3. (2:30) Show the E7 story, because it is the honest proof the
   wiring works: earlier today the evaluator scored this same
   resolution **90/100, FAILED, BLOCK — exactly one check failed, E7
   evidence lineage.** "The miner's three evidences shared one source
   name, blockscout, and the evaluator could not trace which snapshot
   backed which claim. The desk BLOCKed instead of faking a pass, the
   miner was fixed with per-evidence snapshot ids, and the same
   resolution now scores 100/VERIFIED." Show the tamper test: rewrite
   one holders claim without recomputing roots → E1 fails, score
   drops, memo BLOCKs. "Tampered evidence never silently passes."
4. (3:30) The memo appears last, for 30 seconds. Run
   `npm run dry-run` for USDC on Base Sepolia: evaluator 100/100,
   VERIFIED, decision ALLOW — object root `0xfc470932…`, evidence
   root `0x274858…`, memo hash `0xe89a398b…`, written to
   `out/memo-USDC-dry-run.json`. "And the memo verdict is still
   REVIEW — by design. The dry-run checks are labelled SAMPLEs, and
   the desk caps any sample-only memo at REVIEW. A sample can never
   produce ALLOW." Close: "A mandate is one way to use this object;
   the object is the product. The desk doesn't decide for the
   exchange — it produces the information the exchange decides on,
   with the evidence to check it."
