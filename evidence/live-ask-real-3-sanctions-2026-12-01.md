# Live ask (real asset) 3 — SANCTIONS_SCREENING_MATCH_GENERAL — 2026-12-01

- **Subject:** "Circle Internet Financial" (USDC issuer, real name — not the SAMPLE "Sample Issuer Ltd")
- **Params:** `{"name": "Circle Internet Financial"}`
- **Miner:** PREFLIGHT Infrastructure Signals (id 20260828)
- **Result:** `matched: false`, `match_score: 0`, `matches: null`. Lists checked: OFAC SDN, OFAC Consolidated, UN Security Council.
- **Cost:** $0.01
- **Receipt:** `0xdf585a5bb078caa85a17e9a77ef3712f7ae7b2103a59b1e771baad159d630ae1`
- **Warnings:** "Sources returned conflicting information for: lists ([OFAC SDN OFAC Consolidated UN Security Council], [OFAC SDN (2026-11-23) US Consolidated Screening List (2026-11-30) UK Sanctions List (2026-11-26) EU Financial Sanctions (2026-11-27) UN Security Council Consolidated List (2026-11-29)], [OFAC SDN])"; "The response does not include: Matching sanctions-list entries"
- **Raw:** `live-ask-real-3-sanctions-2026-12-01.json` and `live-ask-real-3-sanctions-2026-12-01.txt` (verbatim)
- **Honest note:** A non-match is not clearance, and the list snapshots conflict with each other (different lists, different dates). The desk records the no-match and the warnings; it does not treat this as a pass on its own.
