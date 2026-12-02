/**
 * Decision memo: resolution + evaluator score + Telegraph checks, combined
 * into one signed ALLOW / BLOCK / REVIEW memo.
 *
 * REVIEW is the desk's name for Noema CONDITIONAL. The miner/evaluator
 * never produce REVIEW; the memo maps CONDITIONAL → REVIEW and says so.
 *
 * FAIL-CLOSED decision order (first match wins):
 *   1. Unknown asset, object validation violations, or an object state of
 *      STALE / REVOKED / CONFLICTING / INSUFFICIENT_EVIDENCE → BLOCK.
 *   2. Evaluator overall FAILED, or evaluator decision BLOCK → BLOCK.
 *   3. Any Telegraph check that is a sanctions match, missing, or an
 *      error → BLOCK. (An inconclusive audit caps at BLOCK when the
 *      resolution itself cannot be relied on without it — see below.)
 *   4. Any Telegraph check that is a sample, a probe-402, a free
 *      response, or live-paid-inconclusive → at most REVIEW: no live
 *      Telegraph intelligence has established the asset.
 *   5. Live-paid evidence, all checks pass, evaluator VERIFIED and
 *      decision ALLOW → ALLOW.
 *   6. Otherwise → REVIEW.
 *
 * Rule 3/4 note: a live-paid-inconclusive audit on its own caps at
 * REVIEW — the audit intent is registered-not-active and may return no
 * miner answer for any contract. A missing holder count BLOCKs on its
 * own: the desk cannot establish the asset's holders. In the 2026-12-01
 * live evidence both fired (audit inconclusive AND holders missing), so
 * the memo is BLOCK; both reason bits are recorded so a reviewer can
 * see which rule fired.
 *
 * The memo hash is the Keccak-256 of the canonical JSON of the memo body
 * with the domain embedded as a JSON field
 * ({domain: "noema:resolution-desk:memo:v1", ...body}) — the same
 * domain-as-field construction as the miner's canonical core, reused
 * from it (hashCanonical). It is a desk memo hash, NOT a Noema object
 * root; it is never presented as one.
 */
import { hashCanonical } from "../../noema-telegraph-miner-evaluator/miner/src/canonical.js";
import type { ScoredResolution } from "./resolution.js";
import type {
  DecisionMemo,
  DeskMode,
  MemoVerdict,
  TelegraphCheck,
} from "./types.js";
import { SPEND_CAPS, totalCost } from "./telegraph.js";

export const MEMO_VERSION = "1.0.0";
export const MEMO_DOMAIN = "noema:resolution-desk:memo:v1";

const BLOCKING_OBJECT_STATES = ["STALE", "REVOKED", "CONFLICTING", "INSUFFICIENT_EVIDENCE"];

export function decideVerdict(input: {
  resolution: ScoredResolution;
  checks: TelegraphCheck[];
  mode: DeskMode;
}): { verdict: MemoVerdict; reasonBits: string[] } {
  const { resolution, checks, mode } = input;
  const bits: string[] = [];
  const obj = resolution.object;

  if (!resolution.known) bits.push("asset_unknown_to_miner");
  if (resolution.validationViolations.length > 0) bits.push("object_validation_failed");
  if (BLOCKING_OBJECT_STATES.includes(obj.status)) bits.push(`object_status_${obj.status.toLowerCase()}`);
  if (bits.length > 0) return { verdict: "BLOCK", reasonBits: bits };

  // Telegraph bits are collected BEFORE any early BLOCK return, so a
  // memo that BLOCKs on the evaluator still records why the live
  // intelligence did or did not establish the asset.
  const byCheck = new Map(checks.map((c) => [c.check, c]));
  const sanctions = byCheck.get("sanctions-screen");
  const holders = byCheck.get("holder-breadth");
  const audit = byCheck.get("contract-audit");
  // Canonical reason bits for Telegraph failures. A missing holder count
  // or a sanctions error BLOCKs: the asset cannot be established without
  // them. An inconclusive audit on its own caps at REVIEW (rule 4 below)
  // — the audit intent is registered-not-active and may return no miner
  // answer for any contract — unless the holder count is missing too,
  // in which case the asset cannot be established at all (BLOCK).
  const telegraphBits: string[] = [];
  if (sanctions?.status === "live-paid-match") telegraphBits.push("sanctions_match");
  for (const c of checks) {
    if (c.status === "error") telegraphBits.push(`${c.check}_error`);
    if (c.status === "live-paid-missing") {
      telegraphBits.push(c.check === "holder-breadth" ? "holder_count_missing" : `${c.check}_missing`);
    }
    if (c.status === "live-paid-inconclusive") telegraphBits.push("audit_inconclusive");
  }
  bits.push(...telegraphBits);

  if (resolution.score.overall === "FAILED") {
    bits.push("evaluator_failed");
    bits.push(...resolution.score.metrics.failedCheckIds.map((id) => `evaluator_${id.toLowerCase()}_failed`));
    return { verdict: "BLOCK", reasonBits: bits };
  }
  if (resolution.score.decision === "BLOCK") {
    bits.push("evaluator_decision_block");
    return { verdict: "BLOCK", reasonBits: bits };
  }
  if (telegraphBits.includes("sanctions_match")) {
    return { verdict: "BLOCK", reasonBits: bits };
  }
  if (telegraphBits.some((b) => b === "holder_count_missing" || b.endsWith("_error") || b.endsWith("_missing"))) {
    return { verdict: "BLOCK", reasonBits: bits };
  }
  if (telegraphBits.length > 0) {
    // Only audit_inconclusive remains: cap at REVIEW, do not BLOCK.
    return { verdict: "REVIEW", reasonBits: [...bits, "live_intelligence_incomplete"] };
  }

  const noLiveIntelligence = checks.some((c) =>
    ["sample", "probe-402", "free-response", "live-paid-inconclusive"].includes(c.status),
  );
  if (mode !== "live-evidence" || noLiveIntelligence) {
    if (mode === "dry-run") bits.push("dry_run_sample_only");
    else if (mode === "live-probe") bits.push("live_probe_only_no_paid_intelligence");
    else bits.push("live_intelligence_incomplete");
    if (audit?.status === "live-paid-inconclusive") bits.push("audit_inconclusive");
    if (resolution.score.overall === "CONDITIONALLY_VERIFIED") bits.push("evaluator_conditionally_verified");
    else if (resolution.score.decision === "CONDITIONAL") bits.push("evaluator_conditional");
    return { verdict: "REVIEW", reasonBits: bits };
  }

  // Live evidence, all checks passed.
  if (resolution.score.overall === "VERIFIED" && resolution.score.decision === "ALLOW") {
    bits.push("resolution_verified", "live_intelligence_passed");
    return { verdict: "ALLOW", reasonBits: bits };
  }
  bits.push("evaluator_not_fully_verified");
  return { verdict: "REVIEW", reasonBits: bits };
}

export function buildMemo(input: {
  resolution: ScoredResolution;
  checks: TelegraphCheck[];
  mode: DeskMode;
  asset: { contract: string; chain: string; compareWith?: { contract: string; chain: string } };
  symbol: string | null;
  minerSource: string;
}): DecisionMemo {
  const { resolution, checks, mode } = input;
  const { verdict, reasonBits } = decideVerdict({ resolution, checks, mode });
  const cost = totalCost(checks);
  const warnings: string[] = [];
  if (cost > SPEND_CAPS.maxPerMemoUsd) {
    warnings.push(
      `Total live Telegraph cost $${cost.toFixed(2)} exceeds the $${SPEND_CAPS.maxPerMemoUsd}/memo hard stop — treat this memo as over-budget, not as a clean ALLOW.`,
    );
  }
  for (const c of checks) {
    for (const w of c.warnings) warnings.push(`${c.check}: ${w}`);
  }
  if (mode === "dry-run") {
    warnings.push(
      "Dry-run: the miner resolution uses labelled snapshots (2026-12-01), not live on-chain reads; re-observe before relying on the numbers.",
    );
  }
  const body = {
    memo_version: MEMO_VERSION,
    mode,
    asset: { ...input.asset, symbol: input.symbol },
    object_id: resolution.object.id,
    object_root: resolution.object.verification.objectRoot ?? null,
    evidence_root: resolution.object.verification.evidenceRoot ?? null,
    object_status: resolution.object.status,
    miner_known: resolution.known,
    miner: { id: 91007, slug: "noema-economic-object", source: input.minerSource },
    evaluator: {
      score: resolution.score.score,
      overall: resolution.score.overall,
      decision: resolution.score.decision,
      failed_check_ids: resolution.score.metrics.failedCheckIds,
      unresolved_check_ids: resolution.score.metrics.unresolvedCheckIds,
      scorer_version: resolution.score.scorerVersion,
      rule_version: resolution.score.ruleVersion,
    },
    telegraph: checks,
    verdict,
    mandate_decision: verdict === "ALLOW" ? "ALLOW" : verdict === "BLOCK" ? "BLOCK" : "CONDITIONAL",
    reason_bits: reasonBits,
    total_cost_usd: cost,
    total_cost_line: `Total Telegraph intelligence cost: $${cost.toFixed(4)} USD`,
    generated_at: resolution.asOf,
    warnings,
  } as const;
  const memoHash = hashCanonical({ domain: MEMO_DOMAIN, ...body });
  return { ...body, memo_hash: memoHash } as DecisionMemo;
}

export function memoToMarkdown(memo: DecisionMemo): string {
  const lines: string[] = [
    `# Noema Resolution Desk — Decision Memo`,
    ``,
    `- **Verdict: ${memo.verdict}** (Noema mandate decision: ${memo.mandate_decision})`,
    `- Mode: ${memo.mode} · Asset: ${memo.asset.symbol ?? memo.asset.contract} (${memo.asset.chain})`,
    `- Object: ${memo.object_id} · status ${memo.object_status} · known to miner: ${memo.miner_known}`,
    `- Object root: ${memo.object_root ?? "n/a"}`,
    `- Evidence root: ${memo.evidence_root ?? "n/a"}`,
    `- Evaluator: score ${memo.evaluator.score}/100, ${memo.evaluator.overall}, decision ${memo.evaluator.decision}`,
    `- Reason bits: ${memo.reason_bits.join(", ") || "none"}`,
    `- ${memo.total_cost_line}`,
    `- Memo hash: ${memo.memo_hash}`,
    ``,
    `## Telegraph checks`,
    ``,
  ];
  for (const c of memo.telegraph) {
    lines.push(
      `- **${c.check}** (${c.intent}): ${c.status} — ${c.detail} Miner: ${c.miner_name ?? "n/a"}${c.receipt ? ` · receipt ${c.receipt}` : ""} · cost $${c.cost_usd.toFixed(4)}`,
    );
  }
  if (memo.warnings.length > 0) {
    lines.push(``, `## Warnings`, ``);
    for (const w of memo.warnings) lines.push(`- ${w}`);
  }
  lines.push(``);
  return lines.join("\n");
}
