# Live ask (real asset) 2 — TOKEN_HOLDER_COUNT_GENERAL — 2026-12-01

- **Asset:** USDC, token `0x036CbD53842c5426634e7929541eC2318f3dCF7e`, chain `base-sepolia`
- **Params:** `{"token": "0x036CbD53842c5426634e7929541eC2318f3dCF7e", "chain": "base-sepolia"}`
- **Miner:** ChainWire Sourced Token Holders (id 73102) — a real miner, not the general model
- **Result:** `holders_count: null`, `token_symbol: null`. The miner answered but established no holder count and no symbol — even though this is the real USDC contract on Base Sepolia, which the miner's own labelled snapshot says has 986,496 holders.
- **Cost:** $0.01
- **Receipt:** `0x87f3407ebad111f2f5844832b700f67a48bb31e32c5e213dbded7490c5022c17`
- **Warnings:** "The response does not include: Number of distinct addresses holding the token"; "The response does not include: The token's symbol"; "Sources returned conflicting information for: confidence"
- **Raw:** `live-ask-real-2-holders-2026-12-01.json` and `live-ask-real-2-holders-2026-12-01.txt` (verbatim)
- **Honest note:** Same failure shape as the SAMPLE run (there: PREFLIGHT Infrastructure Signals, also null). A real miner answering with null fields is a missing answer, not a zero. The desk treats it as missing and fails closed.
