/**
 * Resolution + evaluation, reusing the finished Miner and Evaluator.
 *
 * REUSE, NOT RE-IMPLEMENTATION. The canonical Noema core — RFC 8785 JCS +
 * Keccak-256 with the domain as a JSON field, the 20-field object
 * projection, the sorted-Merkle evidence root, deriveStatus, mandate
 * evaluation — lives in:
 *   ../noema-telegraph-miner-evaluator/miner/src/{canonical,noema,miner}.ts
 *   ../noema-telegraph-miner-evaluator/evaluator/src/{canonical,checks,scorer,types}.ts
 * This file only wires them together: resolve an asset with the miner,
 * build the evaluator's MinerAnswer (including the SourceSnapshot
 * construction below), and score it. No hashing, no status derivation,
 * no mandate logic is implemented here.
 *
 * Default mode is IN-PROCESS: the miner's resolve() runs in this process
 * against its labelled fixture registry. Pass a miner URL to use a
 * running miner service instead (POST /resolve on
 * http://127.0.0.1:8080 by default in the miner's README).
 *
 * SourceSnapshot construction (E7 lineage): the miner's claims carry
 * sourceRefs that are per-evidence snapshot ids (snap:<evidence-id>),
 * and each evidence record's `source` is that same snapshot id — one
 * snapshot per evidence record, so the evaluator's exact-id lookup
 * resolves each claim to exactly its own snapshot, with a matching
 * content hash. One snapshot is built per evidence record with:
 *   id         = the evidence id   (so claim sourceRefs resolve to it
 *                via snapshot.sourceId as well)
 *   sourceId   = the evidence source name (snap:<evidence-id>, so
 *                ev.source resolves to it)
 *   contentHash = the evidence contentHash (so the hash comparison passes)
 *   uri        = the evidence locator, fetchedAt = the evidence fetchedAt
 * This is a snapshot construction for lineage replay, documented here —
 * it invents no evidence and changes no hash.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildCaseCObject,
  loadRegistry,
  resolve as minerResolve,
  type Registry,
  type ResolveResult,
} from "../../noema-telegraph-miner-evaluator/miner/src/miner.js";
import type {
  EconomicObject,
  Mandate,
  VerificationReceipt,
} from "../../noema-telegraph-miner-evaluator/miner/src/noema.js";
import { scoreAnswer } from "../../noema-telegraph-miner-evaluator/evaluator/src/scorer.js";
import type {
  MinerAnswer,
  ScoreReport,
  SourceSnapshot,
} from "../../noema-telegraph-miner-evaluator/evaluator/src/types.js";
import type { AssetInput } from "./types.js";

export { buildCaseCObject };
export type { EconomicObject, Mandate, ResolveResult, ScoreReport, VerificationReceipt };

export const MINER_ID = 91007;
export const MINER_SLUG = "noema-economic-object";

/** Default asset: USDC on Base Sepolia — the miner's registry asset with
 *  a full, labelled snapshot (986,496 holders). */
export const DEFAULT_ASSET: AssetInput = {
  contract: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  chain: "base-sepolia",
};

export const MINER_FIXTURES_FILENAME = "assets.json";

/** Locate the miner's fixture registry without assuming a cwd. Tries, in
 *  order: MINER_FIXTURES_PATH, a path relative to the working directory,
 *  then paths relative to this file (source tree and compiled dist tree). */
export function findFixturesPath(): string {
  const fromEnv = process.env.MINER_FIXTURES_PATH;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    join(process.cwd(), "..", "noema-telegraph-miner-evaluator", "miner", "fixtures", MINER_FIXTURES_FILENAME),
    join(here, "..", "..", "noema-telegraph-miner-evaluator", "miner", "fixtures", MINER_FIXTURES_FILENAME),
    join(here, "..", "..", "..", "noema-telegraph-miner-evaluator", "miner", "fixtures", MINER_FIXTURES_FILENAME),
    join(here, "..", "..", "..", "..", "noema-telegraph-miner-evaluator", "miner", "fixtures", MINER_FIXTURES_FILENAME),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  throw new Error(
    `miner fixtures not found (tried ${candidates.join(", ")}). ` +
      `Set MINER_FIXTURES_PATH to ~/workspace/noema-telegraph-miner-evaluator/miner/fixtures/assets.json`,
  );
}

export function loadMinerRegistry(path?: string): Registry {
  return loadRegistry(path ?? findFixturesPath());
}

/** The desk's default mandate (policy engine noema-policy-v1, as
 *  implemented by the miner). It asks for what the miner actually
 *  evidences: sourced holder-count and total-supply claims backed by
 *  API_RESPONSE evidence. No maxEvidenceAgeMs: the miner's registry
 *  values are labelled snapshots, and age is a snapshot property the
 *  memo states explicitly rather than a mandate failure. */
export function defaultMandate(): Mandate {
  return {
    id: "mandate:resolution-desk:default",
    version: 1,
    principal: "noema-resolution-desk",
    objective:
      "Resolve an RWA Economic Object and decide whether it can be relied on, with sourced holder and supply evidence",
    allowedAssetClasses: ["OTHER", "TOKENIZED_TREASURY", "STABLECOIN", "TOKENIZED_BOND", "FUND_SHARE",
      // Added 2026-12-02 (Task 3): the registry now holds tokenized
      // equities (NVDAON/NVDAX). This is a policy-scope update — the desk
      // resolves these classes now — not a weakening: the required claims
      // and evidence are unchanged, and a PARTIALLY_RESOLVED object still
      // yields CONDITIONAL via the policy engine's object-state rule.
      "TOKENIZED_EQUITY", "TOKENIZED_STOCK", "STRUCTURED_NOTE"],
    prohibitedAssetClasses: [],
    jurisdictions: [],
    requiredClaims: [
      { property: "holders_count", requiredState: "SOURCED" },
      { property: "total_supply", requiredState: "SOURCED" },
    ],
    requiredEvidence: [{ type: "API_RESPONSE" }],
  };
}

/** Deterministic "now" for scoring: the newest evidence fetchedAt, or
 *  createdAt when there is no evidence. Wall-clock time is never used —
 *  it would make mandate replay and memo hashes unreproducible. */
export function deterministicAsOf(object: EconomicObject): number {
  if (object.evidence.length === 0) return object.createdAt;
  return Math.max(...object.evidence.map((e) => e.fetchedAt));
}

export function buildSources(object: EconomicObject): SourceSnapshot[] {
  return object.evidence.map((ev) => ({
    id: ev.id,
    sourceId: ev.source,
    uri: ev.locator ?? "",
    contentType: "application/json",
    contentHash: ev.contentHash,
    fetchedAt: ev.fetchedAt,
    bodyStorageRef: ev.id,
  }));
}

export interface ScoredResolution {
  object: EconomicObject;
  verificationReceipt: VerificationReceipt;
  decisionReceipt: ResolveResult["decisionReceipt"];
  known: boolean;
  validationViolations: string[];
  /** The mandate the decisionReceipt was evaluated under (if any). */
  mandate?: Mandate;
  score: ScoreReport;
  asOf: number;
}

/** Score a miner resolution (object + receipts) with the evaluator.
 *  `mandate`/`decisionReceipt` may be omitted (e.g. the Case C fixture,
 *  which carries its own mandate): E10 then reports UNRESOLVED and the
 *  score reflects that. */
export function scoreResolution(input: {
  object: EconomicObject;
  verificationReceipt: VerificationReceipt;
  decisionReceipt?: ResolveResult["decisionReceipt"];
  mandate?: Mandate;
  known: boolean;
  validationViolations: string[];
  evidencePayloads?: Record<string, unknown>;
  equivalence?: MinerAnswer["equivalence"];
  /** Override the built SourceSnapshots (used only by tests scoring the
   *  evaluator's own corpus cases, which carry their own sources). */
  sources?: SourceSnapshot[];
}): ScoredResolution {
  const asOf = deterministicAsOf(input.object);
  const answer: MinerAnswer = {
    object: input.object as unknown as MinerAnswer["object"],
    sources: input.sources ?? buildSources(input.object),
    ...(input.evidencePayloads ? { evidencePayloads: input.evidencePayloads } : {}),
    ...(input.equivalence ? { equivalence: input.equivalence } : {}),
    ...(input.mandate ? { mandate: input.mandate as unknown as MinerAnswer["mandate"] } : {}),
    ...(input.decisionReceipt
      ? { decisionReceipt: input.decisionReceipt as unknown as MinerAnswer["decisionReceipt"] }
      : {}),
    verificationReceipt: input.verificationReceipt as unknown as MinerAnswer["verificationReceipt"],
    asOf,
  };
  const score = scoreAnswer(answer);
  return {
    object: input.object,
    verificationReceipt: input.verificationReceipt,
    decisionReceipt: input.decisionReceipt,
    known: input.known,
    validationViolations: input.validationViolations,
    mandate: input.mandate,
    score,
    asOf,
  };
}

/** Resolve + score an asset in-process with the local miner. */
export function resolveInProcess(
  registry: Registry,
  asset: AssetInput,
  mandate: Mandate = defaultMandate(),
): ScoredResolution {
  const result = minerResolve(registry, {
    contract: asset.contract,
    chain: asset.chain,
    ...(asset.compareWith ? { compareWith: asset.compareWith } : {}),
    mandate,
  });
  return scoreResolution({
    object: result.object,
    verificationReceipt: result.verificationReceipt,
    decisionReceipt: result.decisionReceipt,
    mandate,
    known: result.known,
    validationViolations: result.validationViolations,
  });
}

/** Resolve + score an asset through a running miner service
 *  (POST /resolve). The service returns the same canonical object and
 *  receipts; scoring still happens locally with the evaluator. */
export async function resolveViaHttp(
  minerUrl: string,
  asset: AssetInput,
  mandate: Mandate = defaultMandate(),
): Promise<ScoredResolution> {
  const url = minerUrl.replace(/\/$/, "") + "/resolve";
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      contract: asset.contract,
      chain: asset.chain,
      ...(asset.compareWith ? { compareWith: asset.compareWith } : {}),
      mandate,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`miner service ${url} returned HTTP ${res.status}`);
  }
  const body = (await res.json()) as {
    object: EconomicObject;
    verificationReceipt: VerificationReceipt;
    decisionReceipt?: ResolveResult["decisionReceipt"];
    known: boolean;
    validationViolations: string[];
  };
  return scoreResolution({
    object: body.object,
    verificationReceipt: body.verificationReceipt,
    decisionReceipt: body.decisionReceipt,
    mandate,
    known: body.known,
    validationViolations: body.validationViolations ?? [],
  });
}

/** Read a JSON file (evidence / sample / fixture) without ever touching
 *  credentials. Used by the CLI and the tests for evidence files. */
export function readJsonFile<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf-8")) as T;
}
