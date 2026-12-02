/**
 * Evidence Capsule — the sealed, verifiable record around an Economic
 * Object, re-created in Telegraph terms from the 2026-11-16 TapeOut
 * Evidence Capsules design
 * (~/workspace/noema-tapeout/tapeout/docs/superpowers/specs/2026-11-16-tapeout-evidence-capsules-design.md).
 *
 * The design binds, as distinct records: the Noema object/version and
 * its object/evidence roots, a policy/input snapshot, one evaluation
 * result, a predecessor reference, and an identity tuple. For Telegraph
 * the identity tuple is the miner + devnode registration (miner id,
 * slug, registrationId, Sepolia Diamond) instead of a TapeOut
 * processor/container — there is no circuit or container here, and none
 * is claimed.
 *
 * What the capsule is: one content-rooted record — the emitted Economic
 * Object sealed verbatim, the full evaluator result as evaluated, the
 * policy snapshot the evaluation ran under, the predecessor capsule
 * root (null for the first capsule), and the miner/registration
 * identity — with its own canonical capsule root (JCS + Keccak-256,
 * domain embedded as a JSON field, per HASHING_SPEC.md). A second
 * session can verify it offline from the capsule file alone: recompute
 * the object root, the evidence root, and the capsule root, re-run the
 * evaluator from the sealed inputs, and check the predecessor chain.
 * Tampering with any sealed field fails the replay.
 *
 * What it is NOT: it seals the object and its evaluation; it does not
 * make issuer claims true. Evidence interpretation stays off-chain —
 * the evaluator scores supplied inputs, it does not establish that an
 * issuer's claims are true (same boundary as the design doc). A capsule
 * around an incomplete object seals the honest incompleteness
 * (complete: false, missing claims named) — it never hides it.
 *
 * REUSE, NOT RE-IMPLEMENTATION. Roots, receipts, mandate evaluation
 * and scoring are the miner's/evaluator's, imported here:
 *   ../noema-telegraph-miner-evaluator/miner/src/{canonical,noema}.ts
 *   ../noema-telegraph-miner-evaluator/evaluator/src/{canonical,scorer}.ts
 *   ./resolution.ts (buildSources, defaultMandate, scoreResolution)
 *   ./object.ts (emitEconomicObject)
 * This module adds only the capsule schema, the builder, the canonical
 * capsule root, and the offline replay. No hashing, no status
 * derivation, no mandate logic is implemented here.
 */
import {
  POLICY_ENGINE_VERSION,
  VERIFIER_VERSION,
  computeEvidenceRoot,
  computeObjectRoot,
  evaluateMandate,
  finalizeObject,
  type DecisionReceipt,
  type EconomicObject,
  type Mandate,
  type VerificationReceipt,
} from "../../noema-telegraph-miner-evaluator/miner/src/noema.js";
import {
  canonicalStringify,
  hashWithDomainField,
  isKeccak256Hex,
} from "../../noema-telegraph-miner-evaluator/miner/src/canonical.js";
import {
  RULE_VERSION,
  SCORER_VERSION,
} from "../../noema-telegraph-miner-evaluator/evaluator/src/canonical.js";
import {
  CHECK_WEIGHTS,
} from "../../noema-telegraph-miner-evaluator/evaluator/src/scorer.js";
import {
  defaultMandate,
  deterministicAsOf,
  scoreResolution,
  type ScoredResolution,
} from "./resolution.js";
import {
  emitEconomicObject,
  type EmittedEconomicObject,
} from "./object.js";

export const CAPSULE_VERSION = 1 as const;
export const CAPSULE_DOMAIN = "noema:evidence-capsule:v1" as const;

/** Telegraph identity tuple: the miner + devnode registration that
 *  produced the object, in place of the design's TapeOut
 *  (chainId, processorAddress, circuitId, containerAddress). */
export const TELEGRAPH_IDENTITY = {
  minerId: 91007,
  minerSlug: "noema-economic-object",
  registrationId: 6319,
  chain: "ethereum-sepolia",
  chainId: 11155111,
  diamond: "0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b",
  yamlUrl: "https://64-177-224-185.sslip.io/telegraph.yaml",
} as const;

export interface CapsulePolicy {
  /** The mandate the decision was evaluated under, as evaluated. The
   *  mandate is one consumer of the object, not the product — it is
   *  recorded so the evaluation replays, not so the capsule becomes a
   *  gate. */
  mandate: Mandate;
  evaluator: {
    scorerVersion: string;
    ruleVersion: string;
    checkWeights: Record<string, number>;
  };
  verifierVersion: string;
  policyEngineVersion: string;
  /** Ground-truth corpus the evaluator scores against, pinned by the
   *  sha256 of its manifest file when available at seal time. The
   *  corpus files themselves are not hashed into the capsule; the
   *  scorer/rule versions pin the evaluation semantics. */
  corpus: { name: string; manifestHash: string | null };
}

export interface CapsuleEvaluation {
  score: number;
  overall: string;
  decision: string;
  failedCheckIds: string[];
  unresolvedCheckIds: string[];
  scorerVersion: string;
  ruleVersion: string;
  asOf: number;
}

export interface CapsuleIdentity {
  minerId: number;
  minerSlug: string;
  registrationId: number;
  chain: string;
  chainId: number;
  diamond: string;
  yamlUrl: string;
  /** sha256 of the miner's telegraph.yaml as it stood at seal time,
   *  when the file was available locally; null when it was not
   *  recorded — never guessed. */
  yamlHash: string | null;
}

export interface EvidenceCapsule {
  version: number;
  domain: string;
  capsule_id: string;
  object: EmittedEconomicObject;
  evaluation: CapsuleEvaluation;
  policy: CapsulePolicy;
  /** Previous capsule root in the desk's chain; null for the first. */
  predecessor: string | null;
  identity: CapsuleIdentity;
  /** Deterministic: the object's generated_at (newest evidence
   *  fetchedAt), never wall clock — sealing the same inputs with the
   *  same predecessor gives the same root. */
  sealed_at: number;
  capsule_root: string;
}

/** Emitted-only keys: everything the app's object emission adds on top
 *  of the miner's EconomicObject. Stripping them recovers the raw
 *  object for root replay. */
const EMITTED_ONLY_KEYS = new Set([
  "object_root",
  "evidence_root",
  "object_status",
  "dimensions",
  "completeness",
  "evaluator",
  "generated_at",
]);

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Recover the miner's raw EconomicObject from an emitted object. */
export function recoverRawObject(
  emitted: EmittedEconomicObject,
): EconomicObject {
  const raw: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(emitted)) {
    if (!EMITTED_ONLY_KEYS.has(key)) raw[key] = value;
  }
  return raw as unknown as EconomicObject;
}

export interface ReplayOutcome {
  object: EconomicObject;
  verificationReceipt: VerificationReceipt;
  decisionReceipt: DecisionReceipt;
  score: ScoredResolution["score"];
  asOf: number;
}

/**
 * Replay the evaluation from a raw object + mandate, using only the
 * miner's/evaluator's deterministic functions. The verification
 * receipt and the decision receipt are both re-derived exactly as the
 * miner derived them (finalizeObject; evaluateMandate with the
 * deterministic asOf), so a capsule sealed from an emitted object
 * replays to the same receipts and the same score — provided the
 * object was genuinely produced under that mandate. `known` is passed
 * as true for registry assets; no evaluator check reads it.
 */
export function replayEvaluation(
  object: EconomicObject,
  mandate: Mandate,
): ReplayOutcome {
  const raw = cloneJson(object);
  const { object: finalized, verificationReceipt } = finalizeObject(raw);
  const asOf = deterministicAsOf(finalized);
  const decisionReceipt = evaluateMandate(
    finalized,
    verificationReceipt,
    mandate,
    asOf,
  );
  const scored = scoreResolution({
    object: finalized,
    verificationReceipt,
    decisionReceipt,
    mandate,
    known: true,
    validationViolations: [],
  });
  return {
    object: finalized,
    verificationReceipt,
    decisionReceipt,
    score: scored.score,
    asOf: scored.asOf,
  };
}

/** The policy snapshot the evaluation ran under, as evaluated. */
export function buildPolicySnapshot(
  corpusManifestHash: string | null,
): CapsulePolicy {
  return {
    mandate: defaultMandate(),
    evaluator: {
      scorerVersion: SCORER_VERSION,
      ruleVersion: RULE_VERSION,
      checkWeights: { ...CHECK_WEIGHTS },
    },
    verifierVersion: VERIFIER_VERSION,
    policyEngineVersion: POLICY_ENGINE_VERSION,
    corpus: {
      name: "noema-evaluator-truth-corpus",
      manifestHash: corpusManifestHash,
    },
  };
}

/** The hashed capsule projection: every field except capsule_root.
 *  The domain is already a field of the record; hashWithDomainField
 *  re-asserts it, per HASHING_SPEC.md (domain embedded as a JSON
 *  field, never a string prefix). */
export function capsuleProjection(
  capsule: EvidenceCapsule,
): Record<string, unknown> {
  const { capsule_root: _root, ...rest } = capsule;
  void _root;
  return rest as unknown as Record<string, unknown>;
}

export function computeCapsuleRoot(capsule: EvidenceCapsule): string {
  return hashWithDomainField(CAPSULE_DOMAIN, capsuleProjection(capsule));
}

export function capsuleIdFor(object: EconomicObject): string {
  return `capsule:${object.id}:v${object.version}`;
}

export interface SealOptions {
  /** Previous capsule root in the chain; null (default) for the first. */
  predecessor?: string | null;
  /** sha256 of the miner's telegraph.yaml at seal time; null if not recorded. */
  yamlHash?: string | null;
  /** sha256 of the evaluator corpus manifest at seal time; null if not recorded. */
  corpusManifestHash?: string | null;
  /** Override the mandate (tests only); default is the desk's mandate. */
  mandate?: Mandate;
}

/**
 * Seal an emitted Economic Object into a capsule. The seal first
 * replays the evaluation from the sealed inputs and refuses to seal
 * (throws) unless the replay matches the file's own roots and
 * evaluator summary — a capsule never seals an internally
 * inconsistent object. Incompleteness is preserved, not hidden: the
 * emitted object's completeness (complete: false, missing claims
 * named) is sealed verbatim.
 */
export function sealCapsule(
  emitted: EmittedEconomicObject,
  opts: SealOptions = {},
): EvidenceCapsule {
  if (!isKeccak256Hex(emitted.object_root) || !isKeccak256Hex(emitted.evidence_root)) {
    throw new Error(
      "sealCapsule: emitted object carries no valid object_root/evidence_root — refusing to seal",
    );
  }
  if (opts.predecessor !== undefined && opts.predecessor !== null && !isKeccak256Hex(opts.predecessor)) {
    throw new Error("sealCapsule: predecessor is not a valid capsule root");
  }
  const mandate = opts.mandate ?? defaultMandate();
  const raw = recoverRawObject(emitted);
  const replay = replayEvaluation(raw, mandate);
  const recomputedObjectRoot = computeObjectRoot(replay.object);
  const recomputedEvidenceRoot = computeEvidenceRoot(replay.object.evidence);
  if (recomputedObjectRoot !== emitted.object_root) {
    throw new Error(
      `sealCapsule: object root mismatch — file ${emitted.object_root} != replay ${recomputedObjectRoot}; refusing to seal`,
    );
  }
  if (recomputedEvidenceRoot !== emitted.evidence_root) {
    throw new Error(
      `sealCapsule: evidence root mismatch — file ${emitted.evidence_root} != replay ${recomputedEvidenceRoot}; refusing to seal`,
    );
  }
  if (
    replay.score.score !== emitted.evaluator.score ||
    replay.score.overall !== emitted.evaluator.overall ||
    replay.score.decision !== emitted.evaluator.decision
  ) {
    throw new Error(
      `sealCapsule: evaluation mismatch — file ${emitted.evaluator.score}/${emitted.evaluator.overall}/${emitted.evaluator.decision} != replay ${replay.score.score}/${replay.score.overall}/${replay.score.decision}; refusing to seal`,
    );
  }
  const capsule: EvidenceCapsule = {
    version: CAPSULE_VERSION,
    domain: CAPSULE_DOMAIN,
    capsule_id: capsuleIdFor(replay.object),
    object: emitted,
    evaluation: {
      score: replay.score.score,
      overall: replay.score.overall,
      decision: replay.score.decision,
      failedCheckIds: replay.score.metrics.failedCheckIds,
      unresolvedCheckIds: replay.score.metrics.unresolvedCheckIds,
      scorerVersion: replay.score.scorerVersion,
      ruleVersion: replay.score.ruleVersion,
      asOf: replay.asOf,
    },
    policy: buildPolicySnapshot(opts.corpusManifestHash ?? null),
    predecessor: opts.predecessor ?? null,
    identity: {
      ...TELEGRAPH_IDENTITY,
      yamlHash: opts.yamlHash ?? null,
    },
    sealed_at: emitted.generated_at,
    capsule_root: "",
  };
  capsule.capsule_root = computeCapsuleRoot(capsule);
  return capsule;
}

export type ReplayCheckResult = "PASS" | "FAIL";

export interface ReplayCheck {
  id: string;
  name: string;
  result: ReplayCheckResult;
  details: string[];
}

export interface ReplayReport {
  capsule_id: string;
  capsule_root: string;
  pass: boolean;
  checks: ReplayCheck[];
}

function checkResult(
  id: string,
  name: string,
  result: ReplayCheckResult,
  details: string[],
): ReplayCheck {
  return { id, name, result, details };
}

/**
 * Offline replay verification of one capsule, from the capsule file
 * alone: no network, no miner, no fixtures. Recomputes the object
 * root, the evidence root, and the capsule root from the sealed
 * contents, re-runs the evaluator from the sealed inputs, re-emits
 * the object and compares it with the sealed one (which catches
 * tampering in dimensions/completeness/evaluator summary), and
 * checks the predecessor reference. Tampering with any sealed field
 * fails at least one check.
 */
export function replayCapsule(capsule: EvidenceCapsule): ReplayReport {
  const checks: ReplayCheck[] = [];
  const fail = (id: string, name: string, details: string[]): void => {
    checks.push(checkResult(id, name, "FAIL", details));
  };
  const pass = (id: string, name: string, details: string[]): void => {
    checks.push(checkResult(id, name, "PASS", details));
  };

  // 1. Schema: version, domain, required fields, id shape.
  const schemaDetails: string[] = [];
  if (capsule.version !== CAPSULE_VERSION) {
    schemaDetails.push(`version ${capsule.version} != ${CAPSULE_VERSION}`);
  }
  if (capsule.domain !== CAPSULE_DOMAIN) {
    schemaDetails.push(`domain ${capsule.domain} != ${CAPSULE_DOMAIN}`);
  }
  if (!capsule.object || typeof capsule.object !== "object") {
    schemaDetails.push("object missing");
  } else if (capsule.capsule_id !== capsuleIdFor(capsule.object as unknown as EconomicObject)) {
    schemaDetails.push(
      `capsule_id ${capsule.capsule_id} != expected ${capsuleIdFor(capsule.object as unknown as EconomicObject)}`,
    );
  }
  if (!capsule.evaluation || typeof capsule.evaluation !== "object") {
    schemaDetails.push("evaluation missing");
  }
  if (!capsule.policy?.mandate) schemaDetails.push("policy.mandate missing");
  if (!capsule.identity || capsule.identity.registrationId !== TELEGRAPH_IDENTITY.registrationId) {
    schemaDetails.push("identity missing or not this miner's registration");
  }
  if (!Number.isFinite(capsule.sealed_at)) schemaDetails.push("sealed_at not a finite number");
  if (!isKeccak256Hex(capsule.capsule_root)) {
    schemaDetails.push("capsule_root is not a Keccak-256 hex");
  }
  if (schemaDetails.length > 0) fail("schema", "capsule schema + version", schemaDetails);
  else pass("schema", "capsule schema + version", ["version 1, domain noema:evidence-capsule:v1, id matches object"]);

  if (!capsule.object || typeof capsule.object !== "object") {
    // Nothing further can run without the object; report the rest as failed.
    for (const [id, name] of [
      ["object-root", "object root replay"],
      ["evidence-root", "evidence root replay"],
      ["evaluation", "evaluator replay"],
      ["emission", "object re-emission"],
      ["capsule-root", "capsule root replay"],
      ["predecessor", "predecessor reference"],
    ] as const) {
      fail(id, name, ["cannot run: capsule object missing"]);
    }
    return { capsule_id: capsule.capsule_id ?? "unknown", capsule_root: capsule.capsule_root ?? "", pass: false, checks };
  }

  // 2–3. Root replay from the sealed object.
  let replay: ReplayOutcome | null = null;
  let replayError: string | null = null;
  try {
    replay = replayEvaluation(recoverRawObject(capsule.object), capsule.policy?.mandate ?? defaultMandate());
  } catch (err) {
    replayError = err instanceof Error ? err.message : String(err);
  }
  if (replayError !== null || replay === null) {
    fail("object-root", "object root replay", [`replay failed: ${replayError}`]);
    fail("evidence-root", "evidence root replay", [`replay failed: ${replayError}`]);
    fail("evaluation", "evaluator replay", [`replay failed: ${replayError}`]);
    fail("emission", "object re-emission", [`replay failed: ${replayError}`]);
  } else {
    const recomputedObjectRoot = computeObjectRoot(replay.object);
    if (recomputedObjectRoot === capsule.object.object_root) {
      pass("object-root", "object root replay", [
        `recomputed ${recomputedObjectRoot} == sealed object_root`,
      ]);
    } else {
      fail("object-root", "object root replay", [
        `recomputed ${recomputedObjectRoot} != sealed object_root ${capsule.object.object_root}`,
      ]);
    }
    const recomputedEvidenceRoot = computeEvidenceRoot(replay.object.evidence);
    if (recomputedEvidenceRoot === capsule.object.evidence_root) {
      pass("evidence-root", "evidence root replay", [
        `recomputed ${recomputedEvidenceRoot} == sealed evidence_root`,
      ]);
    } else {
      fail("evidence-root", "evidence root replay", [
        `recomputed ${recomputedEvidenceRoot} != sealed evidence_root ${capsule.object.evidence_root}`,
      ]);
    }

    // 4. Evaluator replay vs the sealed evaluation and the sealed summary.
    const evalDetails: string[] = [];
    const sealed = capsule.evaluation;
    if (sealed) {
      if (replay.score.score !== sealed.score) {
        evalDetails.push(`score ${replay.score.score} != sealed ${sealed.score}`);
      }
      if (replay.score.overall !== sealed.overall) {
        evalDetails.push(`overall ${replay.score.overall} != sealed ${sealed.overall}`);
      }
      if (replay.score.decision !== sealed.decision) {
        evalDetails.push(`decision ${replay.score.decision} != sealed ${sealed.decision}`);
      }
      const failed = [...replay.score.metrics.failedCheckIds].sort().join(",");
      const sealedFailed = [...(sealed.failedCheckIds ?? [])].sort().join(",");
      if (failed !== sealedFailed) {
        evalDetails.push(`failed checks [${failed}] != sealed [${sealedFailed}]`);
      }
      const unresolved = [...replay.score.metrics.unresolvedCheckIds].sort().join(",");
      const sealedUnresolved = [...(sealed.unresolvedCheckIds ?? [])].sort().join(",");
      if (unresolved !== sealedUnresolved) {
        evalDetails.push(`unresolved checks [${unresolved}] != sealed [${sealedUnresolved}]`);
      }
      if (replay.score.scorerVersion !== sealed.scorerVersion) {
        evalDetails.push(`scorerVersion ${replay.score.scorerVersion} != sealed ${sealed.scorerVersion}`);
      }
      if (replay.score.ruleVersion !== sealed.ruleVersion) {
        evalDetails.push(`ruleVersion ${replay.score.ruleVersion} != sealed ${sealed.ruleVersion}`);
      }
    } else {
      evalDetails.push("sealed evaluation missing");
    }
    const summary = capsule.object.evaluator;
    if (summary) {
      if (replay.score.score !== summary.score) evalDetails.push(`score ${replay.score.score} != object summary ${summary.score}`);
      if (replay.score.overall !== summary.overall) evalDetails.push(`overall ${replay.score.overall} != object summary ${summary.overall}`);
      if (replay.score.decision !== summary.decision) evalDetails.push(`decision ${replay.score.decision} != object summary ${summary.decision}`);
    }
    if (evalDetails.length > 0) fail("evaluation", "evaluator replay", evalDetails);
    else {
      pass("evaluation", "evaluator replay", [
        `score ${replay.score.score}/100, ${replay.score.overall}, decision ${replay.score.decision} — matches sealed evaluation`,
      ]);
    }

    // 5. Re-emission: the same inputs must re-emit the same object,
    // which catches tampering in dimensions, completeness, or the
    // evaluator summary (fields the root replay does not cover).
    try {
      const reEmitted = emitEconomicObject({
        object: replay.object,
        verificationReceipt: replay.verificationReceipt,
        decisionReceipt: replay.decisionReceipt,
        known: true,
        validationViolations: [],
        mandate: capsule.policy?.mandate ?? defaultMandate(),
        score: replay.score,
        asOf: replay.asOf,
      });
      const sealedJson = canonicalStringify(capsule.object);
      const reEmittedJson = canonicalStringify(reEmitted);
      if (sealedJson === reEmittedJson) {
        pass("emission", "object re-emission", [
          "re-emitted object is byte-identical (canonical JSON) to the sealed object, including dimensions and completeness",
        ]);
      } else {
        // Find the first differing top-level field for a useful reason.
        const differing: string[] = [];
        const sealedObj = capsule.object as unknown as Record<string, unknown>;
        const reObj = reEmitted as unknown as Record<string, unknown>;
        for (const key of new Set([...Object.keys(sealedObj), ...Object.keys(reObj)])) {
          if (canonicalStringify(sealedObj[key]) !== canonicalStringify(reObj[key])) {
            differing.push(key);
          }
        }
        fail("emission", "object re-emission", [
          `re-emitted object differs from the sealed object in: ${differing.join(", ") || "unknown fields"}`,
        ]);
      }
    } catch (err) {
      fail("emission", "object re-emission", [
        `re-emission failed: ${err instanceof Error ? err.message : String(err)}`,
      ]);
    }
  }

  // 6. Capsule root replay — covers every sealed field, including the
  // predecessor reference and the policy snapshot.
  try {
    const recomputed = computeCapsuleRoot(capsule);
    if (recomputed === capsule.capsule_root) {
      pass("capsule-root", "capsule root replay", [
        `recomputed ${recomputed} == sealed capsule_root`,
      ]);
    } else {
      fail("capsule-root", "capsule root replay", [
        `recomputed ${recomputed} != sealed capsule_root ${capsule.capsule_root}`,
      ]);
    }
  } catch (err) {
    fail("capsule-root", "capsule root replay", [
      `capsule root cannot be recomputed: ${err instanceof Error ? err.message : String(err)}`,
    ]);
  }

  // 7. Predecessor reference: null, or a well-formed root. The
  // capsule-root check above binds the value, so a flipped
  // predecessor byte fails there too; this check reports the
  // reference itself.
  if (capsule.predecessor === null) {
    pass("predecessor", "predecessor reference", ["null — first capsule in the chain"]);
  } else if (isKeccak256Hex(capsule.predecessor)) {
    pass("predecessor", "predecessor reference", [
      `references ${capsule.predecessor}`,
    ]);
  } else {
    fail("predecessor", "predecessor reference", [
      `predecessor ${capsule.predecessor} is not null or a Keccak-256 hex`,
    ]);
  }

  return {
    capsule_id: capsule.capsule_id,
    capsule_root: capsule.capsule_root,
    pass: checks.every((c) => c.result === "PASS"),
    checks,
  };
}

/**
 * Chain check over a set of capsules (e.g. every capsule-*.json in a
 * directory): each non-null predecessor must be the root of another
 * capsule in the set. The link itself is the ordering — sealed_at is
 * the object's deterministic evidence time, not the sealing time, so
 * it says nothing about chain order and is not compared here.
 */
export function checkCapsuleChain(
  capsules: EvidenceCapsule[],
): { capsule_id: string; predecessor: string; result: ReplayCheckResult; details: string[] }[] {
  const byRoot = new Map(capsules.map((c) => [c.capsule_root, c]));
  const out: { capsule_id: string; predecessor: string; result: ReplayCheckResult; details: string[] }[] = [];
  for (const capsule of capsules) {
    if (capsule.predecessor === null) continue;
    const prev = byRoot.get(capsule.predecessor);
    if (!prev) {
      out.push({
        capsule_id: capsule.capsule_id,
        predecessor: capsule.predecessor,
        result: "FAIL",
        details: [`predecessor ${capsule.predecessor} is not present in this set`],
      });
    } else {
      out.push({
        capsule_id: capsule.capsule_id,
        predecessor: capsule.predecessor,
        result: "PASS",
        details: [`links to ${prev.capsule_id} (${prev.capsule_root})`],
      });
    }
  }
  return out;
}

/** Human-readable capsule: what it binds, the roots, the chain link,
 *  and how to verify it offline. No verdict language beyond the
 *  sealed evaluation — the capsule is a record, not a gate. */
export function capsuleToMarkdown(capsule: EvidenceCapsule): string {
  const lines: string[] = [
    `# Evidence Capsule — ${capsule.object.economics.values.symbol ?? capsule.object.id}`,
    ``,
    `- Capsule: ${capsule.capsule_id} · version ${capsule.version} · domain \`${capsule.domain}\``,
    `- Capsule root: ${capsule.capsule_root}`,
    `- Sealed at: ${new Date(capsule.sealed_at).toISOString()} (deterministic: the object's generated_at, not wall clock)`,
    `- Predecessor: ${capsule.predecessor ?? "null — first capsule in the chain"}`,
    ``,
    `## What this capsule binds`,
    ``,
    `- Economic Object: ${capsule.object.id} · version ${capsule.object.version} · status **${capsule.object.object_status}**`,
    `- Object root: ${capsule.object.object_root}`,
    `- Evidence root: ${capsule.object.evidence_root}`,
    `- Evaluation: score ${capsule.evaluation.score}/100, ${capsule.evaluation.overall}, decision ${capsule.evaluation.decision} (scorer ${capsule.evaluation.scorerVersion}, rules ${capsule.evaluation.ruleVersion})`,
    `- Failed checks: ${capsule.evaluation.failedCheckIds.join(", ") || "none"}`,
    `- Unresolved checks: ${capsule.evaluation.unresolvedCheckIds.join(", ") || "none"}`,
    `- Policy: mandate \`${capsule.policy.mandate.id}\` v${capsule.policy.mandate.version} (verifier ${capsule.policy.verifierVersion}, policy engine ${capsule.policy.policyEngineVersion})`,
    `- Corpus: ${capsule.policy.corpus.name}${capsule.policy.corpus.manifestHash ? ` (manifest sha256 ${capsule.policy.corpus.manifestHash})` : " (manifest hash not recorded)"}`,
    `- Miner: id ${capsule.identity.minerId} (${capsule.identity.minerSlug}), registration ${capsule.identity.registrationId}, chain ${capsule.identity.chain} (${capsule.identity.chainId}), Diamond ${capsule.identity.diamond}`,
    `- YAML: ${capsule.identity.yamlUrl}${capsule.identity.yamlHash ? ` (sha256 ${capsule.identity.yamlHash})` : " (hash not recorded at seal time)"}`,
    ``,
  ];
  if (!capsule.object.completeness.complete) {
    lines.push(`## Honest incompleteness — sealed, not hidden`, ``);
    for (const m of capsule.object.completeness.missing) lines.push(`- ${m}`);
    lines.push(``);
  }
  lines.push(
    `## Verify offline (second session, no network, no miner)`,
    ``,
    "```",
    `npm run verify -- --capsule out/capsule-<ASSET>.json`,
    "```",
    ``,
    `Recomputes the object root, the evidence root, and the capsule root from the sealed contents, re-runs the evaluator from the sealed inputs, re-emits the object and compares it with the sealed one, and checks the predecessor reference. Every check reports PASS/FAIL with reasons.`,
    ``,
    `## What this does NOT prove`,
    ``,
    `- It seals the object and its evaluation; it does not make issuer claims true. The evaluator scores supplied inputs — it does not establish that an issuer's claims are true.`,
    `- It does not prove the miner's live answers, the devnode grading, or anything on-chain beyond the recorded registration.`,
    `- A capsule around an incomplete object proves the incompleteness was recorded, not that the object is complete.`,
    ``,
  );
  return lines.join("\n");
}
