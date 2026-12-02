/**
 * App-level types for the Noema Resolution Desk.
 *
 * Noema canonical types (EconomicObject, MinerAnswer, ScoreReport, …) are
 * NOT re-declared here. They come from the miner / evaluator modules this
 * app reuses — see resolution.ts imports. This file holds only the desk's
 * own shapes: asset inputs, Telegraph check records, and the decision memo.
 */

export type MemoVerdict = "ALLOW" | "BLOCK" | "REVIEW";
/** REVIEW is the desk's display name for Noema CONDITIONAL. The miner and
 *  evaluator have no REVIEW verdict; mandate decisions are
 *  ALLOW | BLOCK | CONDITIONAL only. */

export type DeskMode = "dry-run" | "live-probe" | "live-evidence";

export interface AssetInput {
  contract: string;
  chain: string;
  /** Optional second asset for a pair (equivalence) evaluation. */
  compareWith?: { contract: string; chain: string };
}

export type TelegraphCheckStatus =
  | "sample" // dry-run only: labelled SAMPLE, not a Telegraph response
  | "probe-402" // live probe: unpaid 402 quote, no payment, no answer
  | "free-response" // live probe returned HTTP 200 (no payment observed)
  | "live-paid-pass" // paid Anjoman ask, answer satisfies the check
  | "live-paid-missing" // paid ask, required field missing in the answer
  | "live-paid-inconclusive" // paid ask, no miner could answer / refusal
  | "live-paid-match" // paid sanctions ask, matched === true
  | "error"; // probe / evidence read failed; no answer

export interface TelegraphCheck {
  check: string;
  intent: string;
  status: TelegraphCheckStatus;
  detail: string;
  miner_id: string | null;
  miner_name: string | null;
  /** Anjoman receipt (paid asks) or Engine signal hash when one exists. */
  receipt: string | null;
  /** Billed USD, from the receipt. $0 for samples and probes. */
  cost_usd: number;
  /** Warnings carried verbatim from the miner / Anjoman report. */
  warnings: string[];
  /** Raw 402 `accepts` array, for probe-402 checks only. */
  accepts?: unknown;
}

export interface EvaluatorSummary {
  score: number;
  overall: string;
  decision: string;
  failed_check_ids: string[];
  unresolved_check_ids: string[];
  scorer_version: string;
  rule_version: string;
}

export interface DecisionMemo {
  memo_version: string;
  mode: DeskMode;
  asset: AssetInput & { symbol: string | null };
  object_id: string;
  object_root: string | null;
  evidence_root: string | null;
  object_status: string;
  miner_known: boolean;
  miner: { id: number; slug: string; source: string };
  evaluator: EvaluatorSummary;
  telegraph: TelegraphCheck[];
  verdict: MemoVerdict;
  /** Noema mandate decision this verdict maps to. */
  mandate_decision: "ALLOW" | "BLOCK" | "CONDITIONAL";
  reason_bits: string[];
  total_cost_usd: number;
  total_cost_line: string;
  /** Deterministic timestamp: newest evidence fetchedAt, never wall clock,
   *  so the same inputs always produce the same memo hash. */
  generated_at: number;
  memo_hash: string;
  warnings: string[];
}
