/**
 * Tests for the Noema Resolution Desk.
 *
 * These test the APP's wiring — miner resolution in-process, evaluator
 * scoring of that resolution, Telegraph check handling, and the fail-closed
 * memo — not the miner/evaluator internals (those have their own 39 + 37
 * tests in ~/workspace/noema-telegraph-miner-evaluator/).
 *
 * No network, no paid asks, no keys. The live-probe path is tested only
 * through its pure mapping (checkFromAnjomanFile / sampleChecks), never
 * by calling the Engine.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildCaseCObject,
  defaultMandate,
  findFixturesPath,
  loadMinerRegistry,
  resolveInProcess,
  scoreResolution,
} from "../src/resolution.js";
import { buildMemo } from "../src/memo.js";
import { emitEconomicObject } from "../src/object.js";
import {
  checkFromAnjomanFile,
  loadLiveEvidence,
  sampleChecks,
} from "../src/telegraph.js";
import type { TelegraphCheck } from "../src/types.js";

const USDC = {
  contract: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  chain: "base-sepolia",
};
const OUSG = {
  contract: "0x1B19C19393e2d034D8Ff31ff34c81252FcBbee92",
  chain: "ethereum",
};
const USDY = {
  contract: "0x96F6eF951840721AdBF46Ac996b59E0235CB985C",
  chain: "ethereum",
};

function dryRunChecks(): TelegraphCheck[] {
  return sampleChecks(USDC, join(process.cwd(), "samples", "telegraph-sample-responses.json"));
}

function memoFor(resolution: ReturnType<typeof resolveInProcess>, checks: TelegraphCheck[], mode: "dry-run" | "live-probe" | "live-evidence" = "dry-run") {
  return buildMemo({
    resolution,
    checks,
    mode,
    asset: USDC,
    symbol: "USDC",
    minerSource: "in-process (test)",
  });
}

test("dry-run e2e: USDC resolves, miner lineage fixed (E7 passes), evaluator 100/VERIFIED, memo REVIEW", () => {
  // FIXED 2026-12-01 (miner-side): the miner's evidence records now
  // carry per-evidence snapshot ids (snap:<evidence-id>) instead of
  // sharing one source NAME ("blockscout"), and each claim's sourceRefs
  // name exactly the snapshot for its evidence. The evaluator's lineage
  // check (E7) passes, so the resolution scores 100/VERIFIED/ALLOW.
  // The memo itself is REVIEW, not ALLOW: dry-run Telegraph checks are
  // SAMPLEs, and the desk's fail-closed rule caps any memo without live
  // Telegraph intelligence at REVIEW ("Samples can never ALLOW" — see
  // the test below). An ALLOW memo needs live-evidence mode with
  // passing live-paid checks.
  const registry = loadMinerRegistry(findFixturesPath());
  const resolution = resolveInProcess(registry, USDC);
  assert.equal(resolution.known, true);
  assert.deepEqual(resolution.validationViolations, []);
  assert.equal(resolution.object.status, "RESOLVED");
  assert.equal(resolution.score.score, 100);
  assert.equal(resolution.score.overall, "VERIFIED");
  assert.equal(resolution.score.decision, "ALLOW");
  assert.deepEqual(resolution.score.metrics.failedCheckIds, []);
  const memo = memoFor(resolution, dryRunChecks());
  assert.equal(memo.verdict, "REVIEW");
  assert.equal(memo.mandate_decision, "CONDITIONAL");
  assert.equal(memo.total_cost_usd, 0);
  assert.ok(memo.reason_bits.includes("dry_run_sample_only"));
  assert.ok(!memo.reason_bits.includes("evaluator_failed"));
  assert.match(memo.memo_hash, /^0x[0-9a-f]{64}$/);
  assert.equal(memo.object_root, resolution.object.verification.objectRoot);
});

test("evaluator control: a well-formed answer (evaluator corpus token-holder-count-correct) scores 100/VERIFIED", () => {
  // Control test: the same wiring that scores the miner at 90 scores a
  // well-formed corpus answer at 100 — the E7 failure is in the miner's
  // lineage, not in the app's scoring.
  const corpus = JSON.parse(
    readFileSync(
      join(process.cwd(), "..", "noema-telegraph-miner-evaluator", "evaluator", "corpus", "token-holder-count-correct.json"),
      "utf-8",
    ),
  ) as {
    answer: {
      object: Parameters<typeof scoreResolution>[0]["object"];
      sources: Parameters<typeof scoreResolution>[0]["sources"];
      evidencePayloads: Record<string, unknown>;
      mandate: Parameters<typeof scoreResolution>[0]["mandate"];
      decisionReceipt: Parameters<typeof scoreResolution>[0]["decisionReceipt"];
      verificationReceipt: Parameters<typeof scoreResolution>[0]["verificationReceipt"];
    };
  };
  const scored = scoreResolution({
    object: corpus.answer.object,
    verificationReceipt: corpus.answer.verificationReceipt,
    decisionReceipt: corpus.answer.decisionReceipt,
    mandate: corpus.answer.mandate,
    known: true,
    validationViolations: [],
    evidencePayloads: corpus.answer.evidencePayloads,
    sources: corpus.answer.sources,
  });
  assert.equal(scored.score.score, 100);
  assert.equal(scored.score.overall, "VERIFIED");
  assert.equal(scored.score.decision, "ALLOW");
});

test("reproducibility: same inputs produce the same memo hash and object root", () => {
  const registry = loadMinerRegistry(findFixturesPath());
  const a = memoFor(resolveInProcess(registry, USDC), dryRunChecks());
  const b = memoFor(resolveInProcess(registry, USDC), dryRunChecks());
  assert.equal(a.memo_hash, b.memo_hash);
  assert.equal(a.object_root, b.object_root);
  assert.equal(a.evidence_root, b.evidence_root);
});

test("unknown contract: miner returns INSUFFICIENT_EVIDENCE, memo BLOCKs", () => {
  const registry = loadMinerRegistry(findFixturesPath());
  const resolution = resolveInProcess(registry, {
    contract: "0x0000000000000000000000000000000000000001",
    chain: "base-sepolia",
  });
  assert.equal(resolution.known, false);
  assert.equal(resolution.object.status, "INSUFFICIENT_EVIDENCE");
  const memo = memoFor(resolution, dryRunChecks());
  assert.equal(memo.verdict, "BLOCK");
  assert.ok(memo.reason_bits.includes("asset_unknown_to_miner"));
});

test("pair evaluation: OUSG vs USDY is ambiguous, memo BLOCKs (never guessed)", () => {
  const registry = loadMinerRegistry(findFixturesPath());
  const resolution = resolveInProcess(registry, { ...OUSG, compareWith: USDY });
  assert.equal(resolution.object.status, "INSUFFICIENT_EVIDENCE");
  assert.equal(resolution.score.decision, "BLOCK");
  const memo = memoFor(resolution, dryRunChecks());
  assert.equal(memo.verdict, "BLOCK");
});

test("failure case: tampered object (holders claim rewritten, roots not recomputed) scores FAILED and BLOCKs", () => {
  const registry = loadMinerRegistry(findFixturesPath());
  const good = resolveInProcess(registry, USDC);
  const tampered = structuredClone(good.object);
  const holdersClaim = tampered.claims.find((c) => c.property === "holders_count");
  assert.ok(holdersClaim);
  holdersClaim.value = 999999999;
  const scored = scoreResolution({
    object: tampered,
    verificationReceipt: good.verificationReceipt,
    decisionReceipt: good.decisionReceipt,
    mandate: defaultMandate(),
    known: true,
    validationViolations: [],
  });
  assert.equal(scored.score.overall, "FAILED");
  assert.ok(scored.score.score < 90, `tampered score should be low, got ${scored.score.score}`);
  assert.ok(scored.score.metrics.failedCheckIds.includes("E1"));
  const memo = memoFor(scored, dryRunChecks());
  assert.equal(memo.verdict, "BLOCK");
  assert.ok(memo.reason_bits.includes("evaluator_failed"));
});

test("failure case: tampered evidence payload is caught by the evaluator (E2) and BLOCKs", () => {
  const registry = loadMinerRegistry(findFixturesPath());
  const good = resolveInProcess(registry, USDC);
  const evidenceId = good.object.evidence[0].id;
  const scored = scoreResolution({
    object: good.object,
    verificationReceipt: good.verificationReceipt,
    decisionReceipt: good.decisionReceipt,
    mandate: defaultMandate(),
    known: true,
    validationViolations: [],
    evidencePayloads: { [evidenceId]: { kind: "tampered", rewritten: true } },
  });
  assert.equal(scored.score.overall, "FAILED");
  assert.ok(scored.score.metrics.failedCheckIds.includes("E2"));
  assert.equal(memoFor(scored, dryRunChecks()).verdict, "BLOCK");
});

test("failure case: a bad resolution (claim VERIFIED without evidence) scores low and BLOCKs", () => {
  const registry = loadMinerRegistry(findFixturesPath());
  const good = resolveInProcess(registry, USDC);
  const bad = structuredClone(good.object);
  const claim = bad.claims.find((c) => c.property === "holders_count");
  assert.ok(claim);
  claim.state = "VERIFIED";
  claim.evidenceRefs = [];
  const scored = scoreResolution({
    object: bad,
    verificationReceipt: good.verificationReceipt,
    decisionReceipt: good.decisionReceipt,
    mandate: defaultMandate(),
    known: true,
    validationViolations: [],
  });
  assert.ok(scored.score.score < 90, `bad-resolution score should be low, got ${scored.score.score}`);
  assert.equal(scored.score.overall, "FAILED");
  assert.equal(memoFor(scored, dryRunChecks()).verdict, "BLOCK");
});

test("failure case: semantic Case C (STALE NAV) scores BLOCK and the memo BLOCKs", () => {
  const { object, verificationReceipt, decisionReceipt } = buildCaseCObject();
  const scored = scoreResolution({
    object,
    verificationReceipt,
    decisionReceipt,
    known: true,
    validationViolations: [],
  });
  assert.equal(scored.score.decision, "BLOCK");
  assert.equal(scored.object.status, "STALE");
  const memo = memoFor(scored, dryRunChecks());
  assert.equal(memo.verdict, "BLOCK");
  assert.ok(memo.reason_bits.includes("object_status_stale"));
});

test("evaluator integration: live paid evidence files (2026-12-01) fold into a BLOCK memo", () => {
  const registry = loadMinerRegistry(findFixturesPath());
  const resolution = resolveInProcess(registry, USDC);
  const dir = mkdtempSync(join(tmpdir(), "noema-app-evidence-"));
  for (const name of ["live-ask-1-audit-2026-12-01.json", "live-ask-2-holders-2026-12-01.json", "live-ask-3-sanctions-2026-12-01.json"]) {
    const src = join(process.cwd(), "..", "noema-telegraph-hackathon", "evidence", name);
    writeFileSync(join(dir, name), readFileSync(src));
  }
  const checks = loadLiveEvidence(dir);
  assert.equal(checks.length, 3);
  assert.equal(checks[0].status, "live-paid-inconclusive");
  assert.equal(checks[1].status, "live-paid-missing");
  assert.equal(checks[2].status, "live-paid-pass");
  assert.equal(checks[0].cost_usd + checks[1].cost_usd + checks[2].cost_usd, 0.02);
  const memo = memoFor(resolution, checks, "live-evidence");
  assert.equal(memo.verdict, "BLOCK");
  assert.ok(memo.reason_bits.includes("audit_inconclusive"));
  assert.ok(memo.reason_bits.includes("holder_count_missing"));
  assert.equal(memo.total_cost_usd, 0.02);
});

test("Anjoman file mapping: sanctions match is a BLOCK, not a pass", () => {
  const check = checkFromAnjomanFile(
    {
      intent: "SANCTIONS_SCREENING_MATCH_GENERAL",
      answer: { name: "Bad Actor", matched: true, matches: ["OFAC SDN"], lists: ["OFAC SDN"], match_score: 0.95 },
      status: "answered",
      miner: "ChainSight — Universal Intelligence & Data Oracle (id 302)",
      costUsd: 0.01,
      receipt: "0xabc",
    },
    "SANCTIONS_SCREENING_MATCH_GENERAL",
  );
  assert.equal(check.status, "live-paid-match");
  const registry = loadMinerRegistry(findFixturesPath());
  const resolution = resolveInProcess(registry, USDC);
  const checks = dryRunChecks();
  checks[2] = check;
  assert.equal(memoFor(resolution, checks, "live-evidence").verdict, "BLOCK");
});

test("emits the Economic Object with all dimensions complete (USDC rights sourced)", () => {
  const registry = loadMinerRegistry(findFixturesPath());
  const resolution = resolveInProcess(registry, USDC);
  const emitted = emitEconomicObject(resolution);
  assert.equal(
    emitted.object_root,
    "0x6867d0b674309967553fca25f17b13b9335ec822828a75e5872928d85895a357",
  );
  assert.deepEqual(
    emitted.dimensions.map((d) => d.name),
    ["identity", "representation", "rights-obligations", "evidence-time"],
  );
  // USDC rights are now SOURCED from Circle's own docs (redemption,
  // backing, eligibility), so the object is complete — no missing
  // dimension, no claim without state or evidence ref. The claims stay
  // SOURCED, never VERIFIED: no dated attestation report was bundled,
  // so the object status is RESOLVED (deriveStatus: no UNKNOWN/INFERRED
  // claim), not PARTIALLY_RESOLVED.
  assert.equal(emitted.completeness.complete, true);
  assert.deepEqual(emitted.completeness.missing, []);
  for (const property of ["redemption", "backing", "restriction"]) {
    const rightsDim = emitted.dimensions.find((d) => d.name === "rights-obligations");
    assert.ok(rightsDim, "rights-obligations dimension present");
    const cl = rightsDim.claims.find((c) => c.property === property);
    assert.ok(cl, `missing ${property} claim in rights-obligations`);
    assert.equal(cl.state, "SOURCED", `${property} claim must be SOURCED`);
    assert.ok(cl.evidence_refs.length > 0, `${property} claim needs an evidence ref`);
  }
  assert.equal(emitted.object_status, "RESOLVED");
  // Review-focus pin (failure mode 2 — a stale snapshot presented as
  // current): every representation fact carries observed_at and a
  // snapshot/live label.
  const representation = emitted.dimensions.find((d) => d.name === "representation");
  assert.ok(representation, "representation dimension present");
  assert.ok(representation.claims.length > 0, "representation has facts");
  for (const fact of representation.claims) {
    assert.equal(typeof fact.observed_at, "number", `${fact.property} carries observed_at`);
    assert.ok(
      fact.label === "snapshot" || fact.label === "live",
      `${fact.property} carries a snapshot/live label, got ${fact.label}`,
    );
  }
  // The USDC representation facts are labelled snapshots, not live reads.
  assert.ok(representation.claims.every((f) => f.label === "snapshot"));
});

test("samples can never ALLOW, even when the evaluator decision is ALLOW", () => {
  // The corpus control above shows an ALLOW decision is possible for a
  // well-formed answer, and the miner's USDC resolution now also scores
  // 100/VERIFIED/ALLOW — but a sample Telegraph check still caps the
  // memo at REVIEW: no live Telegraph intelligence has established the
  // asset. (Before the miner E7 fix this same memo was BLOCK on the
  // evaluator; now it is REVIEW on the sample cap alone.)
  const registry = loadMinerRegistry(findFixturesPath());
  const resolution = resolveInProcess(registry, USDC);
  const memo = memoFor(resolution, dryRunChecks());
  assert.notEqual(memo.verdict, "ALLOW");
  assert.equal(memo.verdict, "REVIEW");
  assert.ok(memo.reason_bits.includes("dry_run_sample_only"));
});

