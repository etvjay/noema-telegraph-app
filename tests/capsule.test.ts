/**
 * Tests for the Evidence Capsule (src/capsule.ts).
 *
 * The capsule is the sealed, verifiable record around an Economic
 * Object. These tests cover: sealing (roots, identity, determinism),
 * offline replay (all checks PASS on a fresh capsule), tamper
 * detection (a flipped byte in the object, the evidence, the score,
 * or the predecessor must fail the replay), the predecessor chain,
 * and honest incompleteness (USDC/NVDAX seal with complete: false,
 * never hidden).
 *
 * No network, no miner service, no keys: resolution runs in-process
 * against the labelled fixtures, exactly like the app tests.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { isKeccak256Hex } from "../../noema-telegraph-miner-evaluator/miner/src/canonical.js";
import {
  defaultMandate,
  findFixturesPath,
  loadMinerRegistry,
  resolveInProcess,
} from "../src/resolution.js";
import { emitEconomicObject, type EmittedEconomicObject } from "../src/object.js";
import {
  checkCapsuleChain,
  replayCapsule,
  sealCapsule,
  type EvidenceCapsule,
} from "../src/capsule.js";

const NVDAON = {
  contract: "0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE",
  chain: "ethereum",
};
const NVDAX = {
  contract: "0xc845b2894dBddd03858fd2D643B4eF725fE0849d",
  chain: "ethereum",
};
const USDC = {
  contract: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  chain: "base-sepolia",
};
/** The impostor "NVDA" token — a real resolution that fails closed
 *  (INSUFFICIENT_EVIDENCE, complete: false). It is the honest-
 *  incompleteness case: the capsule seals the gaps, never hides them. */
const IMPOSTOR = {
  contract: "0x62Ec03C917FaCE0E6841AFdAfC166bF571E55E4F",
  chain: "ethereum",
};

/** The NVDAON object root, pinned from the 2026-12-02 build — guards
 *  against silent drift in the object the capsule seals. */
const NVDAON_OBJECT_ROOT =
  "0xaef5366774b51613f5d3315d7421dc1d2e0b8ff21a1c71b2f852653bdce17ad5";

const registry = loadMinerRegistry(findFixturesPath());

function emittedFor(asset: { contract: string; chain: string }): EmittedEconomicObject {
  const resolution = resolveInProcess(registry, asset, defaultMandate());
  return emitEconomicObject(resolution);
}

function seal(asset: { contract: string; chain: string }, predecessor: string | null = null): EvidenceCapsule {
  return sealCapsule(emittedFor(asset), { predecessor, yamlHash: null, corpusManifestHash: null });
}

function checkById(report: ReturnType<typeof replayCapsule>, id: string) {
  const check = report.checks.find((c) => c.id === id);
  assert.ok(check, `replay has a ${id} check`);
  return check;
}

test("seal: NVDAON capsule carries the known object root, the sealed evaluation, and the miner identity", () => {
  const capsule = seal(NVDAON);
  assert.equal(capsule.version, 1);
  assert.equal(capsule.domain, "noema:evidence-capsule:v1");
  assert.equal(capsule.object.object_root, NVDAON_OBJECT_ROOT);
  assert.ok(isKeccak256Hex(capsule.capsule_root));
  assert.equal(capsule.evaluation.score, 100);
  assert.equal(capsule.evaluation.overall, "VERIFIED");
  assert.equal(capsule.evaluation.decision, "CONDITIONAL");
  assert.deepEqual(capsule.evaluation.failedCheckIds, []);
  assert.deepEqual(capsule.evaluation.unresolvedCheckIds, []);
  assert.equal(capsule.predecessor, null);
  assert.equal(capsule.identity.minerId, 91007);
  assert.equal(capsule.identity.registrationId, 6319);
  assert.equal(capsule.identity.chainId, 11155111);
  assert.equal(capsule.identity.diamond, "0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b");
  assert.equal(capsule.object.object_status, "PARTIALLY_RESOLVED");
  assert.equal(capsule.object.completeness.complete, true);
});

test("seal: sealing is deterministic — same object + same predecessor = same root", () => {
  const first = seal(NVDAON);
  const second = seal(NVDAON);
  assert.equal(first.capsule_root, second.capsule_root);
  const chained = seal(USDC, first.capsule_root);
  const chainedAgain = seal(USDC, first.capsule_root);
  assert.equal(chained.capsule_root, chainedAgain.capsule_root);
  assert.notEqual(chained.capsule_root, first.capsule_root);
});

test("replay: a fresh NVDAON capsule verifies offline, all checks PASS", () => {
  const capsule = seal(NVDAON);
  const report = replayCapsule(capsule);
  assert.equal(report.pass, true);
  assert.deepEqual(
    report.checks.map((c) => c.id),
    ["schema", "object-root", "evidence-root", "evaluation", "emission", "capsule-root", "predecessor"],
  );
  for (const check of report.checks) {
    assert.equal(check.result, "PASS", `${check.id}: ${check.details.join("; ")}`);
  }
});

test("tamper: a flipped holders_count fails the object-root replay", () => {
  const capsule = seal(NVDAON);
  const claim = capsule.object.claims.find((c) => c.property === "holders_count");
  assert.ok(claim, "holders_count claim present");
  claim.value = 7666;
  const report = replayCapsule(capsule);
  assert.equal(report.pass, false);
  assert.equal(checkById(report, "object-root").result, "FAIL");
  assert.equal(checkById(report, "emission").result, "FAIL");
});

test("tamper: a flipped evidence contentHash fails the evidence-root replay", () => {
  const capsule = seal(NVDAON);
  capsule.object.evidence[0].contentHash = `0x${"0".repeat(64)}`;
  const report = replayCapsule(capsule);
  assert.equal(report.pass, false);
  assert.equal(checkById(report, "evidence-root").result, "FAIL");
});

test("tamper: a flipped sealed score fails the evaluator replay", () => {
  const capsule = seal(NVDAON);
  capsule.evaluation.score = 99;
  const report = replayCapsule(capsule);
  assert.equal(report.pass, false);
  assert.equal(checkById(report, "evaluation").result, "FAIL");
  // The capsule root covers the evaluation, so it fails too.
  assert.equal(checkById(report, "capsule-root").result, "FAIL");
});

test("tamper: a flipped predecessor fails the capsule-root replay", () => {
  const first = seal(NVDAON);
  const second = seal(USDC, first.capsule_root);
  assert.equal(replayCapsule(second).pass, true);
  second.predecessor = `0x${"a".repeat(64)}`;
  const report = replayCapsule(second);
  assert.equal(report.pass, false);
  assert.equal(checkById(report, "capsule-root").result, "FAIL");
  // The reference itself is still well-formed — the root is what binds it.
  assert.equal(checkById(report, "predecessor").result, "PASS");
});

test("chain: NVDAON → USDC → NVDAX links verify; a broken link fails", () => {
  const nvdaon = seal(NVDAON);
  const usdc = seal(USDC, nvdaon.capsule_root);
  const nvdax = seal(NVDAX, usdc.capsule_root);
  const chain = checkCapsuleChain([nvdaon, usdc, nvdax]);
  assert.equal(chain.length, 2);
  for (const link of chain) assert.equal(link.result, "PASS", link.details.join("; "));
  const broken = seal(NVDAX, `0x${"b".repeat(64)}`);
  const brokenChain = checkCapsuleChain([nvdaon, usdc, broken]);
  assert.equal(brokenChain.length, 2);
  assert.equal(brokenChain[1].result, "FAIL");
});

test("incompleteness seals honestly: complete objects replay PASS, and the impostor object seals its gaps", () => {
  // USDC and NVDAX are complete now (rights sourced) — the capsule
  // seals that fact, and the replay still passes.
  for (const asset of [USDC, NVDAX]) {
    const capsule = seal(asset);
    assert.equal(capsule.object.completeness.complete, true);
    const report = replayCapsule(capsule);
    assert.equal(report.pass, true, `replay of ${asset.contract} must pass`);
  }
  // The impostor resolves to INSUFFICIENT_EVIDENCE with empty
  // dimensions. Sealing it must preserve the gaps, not hide them —
  // and the replay must still pass, because the capsule records the
  // honest state, not a complete one.
  const impostor = seal(IMPOSTOR);
  assert.equal(impostor.object.object_status, "INSUFFICIENT_EVIDENCE");
  assert.equal(impostor.object.completeness.complete, false);
  assert.ok(
    impostor.object.completeness.missing.some((m) => m.includes("representation")),
    `missing names the representation gap: ${impostor.object.completeness.missing.join("; ")}`,
  );
  assert.ok(
    impostor.object.completeness.missing.some((m) => m.includes("rights-obligations")),
    `missing names the rights gap: ${impostor.object.completeness.missing.join("; ")}`,
  );
  const report = replayCapsule(impostor);
  assert.equal(report.pass, true, "replay of the incomplete impostor capsule must pass");
  assert.equal(checkById(report, "emission").result, "PASS");
});

test("seal refuses an internally inconsistent object (evaluator summary does not match the replay)", () => {
  const emitted = emittedFor(NVDAON);
  emitted.evaluator.score = 99;
  assert.throws(() => sealCapsule(emitted, {}), /evaluation mismatch/);
  const emitted2 = emittedFor(NVDAON);
  emitted2.object_root = `0x${"c".repeat(64)}`;
  assert.throws(() => sealCapsule(emitted2, {}), /object root mismatch/);
});
