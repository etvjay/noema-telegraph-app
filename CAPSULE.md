# Evidence Capsule — the sealed record around an Economic Object

The capsule is the 2026-11-16 TapeOut Evidence Capsules design
(`~/workspace/noema-tapeout/tapeout/docs/superpowers/specs/2026-11-16-tapeout-evidence-capsules-design.md`),
re-created in Telegraph terms. The design binds, as distinct records:
the Noema object/version and its object/evidence roots, a policy/input
snapshot, one evaluation result, a predecessor reference, and an
identity tuple. For Telegraph the identity tuple is the miner +
devnode registration (miner id, slug, registrationId, Sepolia
Diamond) instead of a TapeOut processor/container — there is no
circuit or container here, and none is claimed.

The object is the information. The capsule is what lets anyone else
check it: one content-rooted record with its own canonical capsule
root, verifiable offline in a second session from the capsule file
alone.

## What a capsule binds

| Field | What it is |
|---|---|
| `object` | The emitted Economic Object, sealed verbatim (`out/object-<ASSET>.json`) — all four dimensions, roots, status, completeness |
| `evaluation` | The full evaluator result as evaluated: score, overall, decision, failed/unresolved check ids, scorer + rule versions, asOf |
| `policy` | The policy snapshot: the mandate as evaluated, evaluator versions + check weights, verifier + policy-engine versions, the evaluator corpus manifest hash |
| `predecessor` | Previous capsule root in the desk's chain; `null` for the first capsule |
| `identity` | Miner id 91007, slug `noema-economic-object`, registrationId 6319, chain ethereum-sepolia (11155111), Diamond `0x72a70e94…`, YAML URL + sha256 of `telegraph.yaml` at seal time |
| `sealed_at` | Deterministic: the object's `generated_at` (newest evidence fetchedAt), never wall clock — sealing the same inputs with the same predecessor gives the same root |
| `capsule_root` | JCS + Keccak-256 over the capsule projection, domain `noema:evidence-capsule:v1` embedded as a JSON field (HASHING_SPEC.md construction, new domain following the same pattern) |

Sealing first replays the evaluation from the sealed inputs and
refuses to seal (throws) unless the replay matches the file's own
roots and evaluator summary — a capsule never seals an internally
inconsistent object. Incompleteness is preserved, not hidden: a
capsule around an incomplete object seals `complete: false` with the
missing claims named.

## How to seal

```bash
npm run seal -- --object out/object-NVDAON.json
npm run seal -- --object out/object-USDC.json --predecessor <NVDAON capsule root>
npm run seal -- --object out/object-NVDAX.json --predecessor <USDC capsule root>
```

Writes `out/capsule-<ASSET>.json` + `.md`. No network, no miner, $0.
`--predecessor` defaults to null (first capsule in the chain).
`--yaml-hash` overrides the YAML hash binding; otherwise it is the
sha256 of the miner's `telegraph.yaml` as found locally, or null when
the file is not available — never guessed.

Current chain (sealed 2026-12-02):

| Capsule | Root | Predecessor |
|---|---|---|
| NVDAON (PARTIALLY_RESOLVED, complete) | `0xbe965524…4044e07` | null |
| USDC (RESOLVED, complete) | `0xef8013cf…755e63` | NVDAON root |
| NVDAX (RESOLVED, complete) | `0x5ba0730d…bf39b` | USDC root |

## How to verify offline (second session)

```bash
npm run verify -- --capsule out/capsule-NVDAON.json
npm run verify -- --capsules-dir out
```

No network, no miner, no fixtures. Exit code 0 when every check
passes, 1 otherwise. Seven checks per capsule:

1. **schema** — version 1, domain `noema:evidence-capsule:v1`,
   capsule id matches the object, required fields present.
2. **object-root** — recompute the object root from the sealed
   object and compare it with the sealed `object_root`.
3. **evidence-root** — recompute the sorted-Merkle evidence root
   and compare it with the sealed `evidence_root`.
4. **evaluation** — re-derive the verification + decision receipts
   (both are deterministic functions of object + mandate) and
   re-run the evaluator from the sealed inputs; score, overall,
   decision, failed/unresolved checks, and versions must match the
   sealed evaluation and the sealed object summary.
5. **emission** — re-emit the Economic Object from the replayed
   inputs and compare it byte-for-byte (canonical JSON) with the
   sealed object. This catches tampering in dimensions,
   completeness, or the evaluator summary — fields the root replay
   alone does not cover.
6. **capsule-root** — recompute the capsule root and compare it
   with the sealed `capsule_root`. This covers every sealed field,
   including the predecessor reference and the policy snapshot.
7. **predecessor** — null, or a well-formed root. In `--capsules-dir`
   mode the chain is also walked: each non-null predecessor must be
   the root of another capsule in the directory.

Tampering with any sealed field fails the replay: a flipped
`holders_count` (7665 → 7666) in the NVDAON capsule fails
object-root, emission, and capsule-root (4/7 checks pass, overall
FAIL, exit 1). The same holds for a flipped evidence contentHash
(evidence-root), a flipped sealed score (evaluation + capsule-root),
and a flipped predecessor (capsule-root).

### One mechanism, stated plainly

The anchor is the **sealed root comparison**, not the evaluator's
own hash replay. Replay re-derives the verification summary from
the (possibly tampered) object, so the evaluator's internal E1 is
self-consistent after re-derivation — a tampered object scores fine
on its own terms. What catches the tampering is the capsule-level
check: the recomputed root is compared against the root sealed in
the capsule, which the tamperer did not (and cannot, without the
root changing) update. That is why the capsule root exists.

## What this does NOT prove

- It seals the object and its evaluation; it does not make issuer
  claims true. The evaluator scores supplied inputs — it does not
  establish that an issuer's claims are true. Evidence
  interpretation stays off-chain, same boundary as the design doc.
- It does not prove the miner's live answers, the devnode grading,
  or anything on-chain beyond the recorded registration.
- A capsule around an incomplete object proves the incompleteness
  was recorded, not that the object is complete.
- `sealed_at` is the object's evidence time, not the sealing time:
  it says nothing about when the capsule was sealed or about chain
  order — the predecessor links are the chain order.
