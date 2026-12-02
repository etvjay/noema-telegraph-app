/**
 * The Economic Object as the app's primary output.
 *
 * The product is the Economic Object. The memo (src/memo.ts) is one
 * consumer of it — a mandate verdict derived from it — not the product.
 * This module assembles the object for presentation from a
 * ScoredResolution and adds NOTHING of its own derivation: roots,
 * status, claim states and evidence all come from the miner/evaluator
 * (reused, not re-implemented). No hashing, no status derivation, no
 * mandate logic lives here; the memo is never called from this path.
 *
 * Completeness follows the plan §1.2: a dimension is missing if it has
 * no claims; a claim is missing if it has no state or no evidence ref;
 * a fact with no source or timestamp is missing. Completeness does NOT
 * mean every claim is VERIFIED — a complete object may be
 * PARTIALLY_RESOLVED and say so. What it forbids is a silent gap: a
 * missing dimension, a claim with no state, a fact with no source or
 * timestamp, or a silent promotion.
 *
 * Every representation fact carries its observed_at and a snapshot/live
 * label, read off its evidence record (metadata.snapshot === true, or
 * source snap:<evidence-id>, means a labelled snapshot;
 * metadata.live === true means a live read). A fact with neither is
 * labelled "unknown" and counts as missing — a stale snapshot is never
 * presented as current without saying so.
 */
import type {
  Claim,
  ClaimState,
  EconomicObject,
  EconomicObjectState,
  Evidence,
  JsonValue,
} from "../../noema-telegraph-miner-evaluator/miner/src/noema.js";
import type { ScoredResolution } from "./resolution.js";

export type DimensionName =
  | "identity"
  | "representation"
  | "rights-obligations"
  | "evidence-time";

export const DIMENSION_NAMES: DimensionName[] = [
  "identity",
  "representation",
  "rights-obligations",
  "evidence-time",
];

export type FactLabel = "snapshot" | "live" | "unknown";

export interface EmittedClaim {
  id: string;
  property: string;
  value: JsonValue;
  state: ClaimState;
  evidence_refs: string[];
  observed_at: number | null;
  /** "snapshot" = labelled snapshot, "live" = fresh live read. */
  label: FactLabel;
}

export interface EvidenceEntry {
  id: string;
  type: string;
  source: string;
  authority: string;
  observed_at: number;
  fetched_at: number;
  freshness: string | null;
  label: FactLabel;
}

export interface Dimension {
  name: DimensionName;
  claims: EmittedClaim[];
  /** evidence-time only: the evidence records behind the object. */
  evidence?: EvidenceEntry[];
}

export interface Completeness {
  complete: boolean;
  missing: string[];
}

/**
 * The emitted Economic Object: the miner's full object, reused verbatim,
 * plus the checkable top-level fields (roots, status, dimensions,
 * completeness, evaluator summary, deterministic generated_at).
 * generated_at is the resolution's deterministic asOf (newest evidence
 * fetchedAt), never wall clock, so the same inputs emit the same object.
 */
export type EmittedEconomicObject = EconomicObject & {
  object_root: string;
  evidence_root: string;
  object_status: EconomicObjectState;
  dimensions: Dimension[];
  completeness: Completeness;
  evaluator: { score: number; overall: string; decision: string };
  generated_at: number;
};

const IDENTITY_PROPERTIES = new Set(["identity", "issuer"]);
const REPRESENTATION_PROPERTIES = new Set(["holders_count", "total_supply"]);
const RIGHTS_PROPERTIES = new Set([
  "redemption",
  "redemption_terms",
  "backing",
  "reserve_attestation",
  "restriction",
  "obligation",
  "right",
]);

/** Snapshot/live label for one evidence record, off the record itself. */
export function evidenceLabel(ev: Evidence): FactLabel {
  const meta = ev.metadata as Record<string, unknown> | undefined;
  if (meta?.snapshot === true) return "snapshot";
  if (meta?.live === true) return "live";
  if (ev.source.startsWith("snap:")) return "snapshot";
  return "unknown";
}

function emitClaim(
  claim: Claim,
  evidenceById: Map<string, Evidence>,
): EmittedClaim {
  const refs = claim.evidenceRefs.map((id) => evidenceById.get(id)).filter((e): e is Evidence => e !== undefined);
  // A claim's label is the label of its first evidence record; a claim
  // with no resolvable evidence has no label and is "unknown".
  const label = refs.length > 0 ? evidenceLabel(refs[0]) : "unknown";
  return {
    id: claim.id,
    property: claim.property,
    value: claim.value,
    state: claim.state,
    evidence_refs: claim.evidenceRefs,
    observed_at: claim.observedAt ?? null,
    label,
  };
}

/**
 * Assemble the Economic Object from a ScoredResolution. Roots and status
 * are taken from the miner/evaluator as-is; nothing is re-hashed or
 * re-derived. The memo is not called from this path.
 */
export function emitEconomicObject(resolution: ScoredResolution): EmittedEconomicObject {
  const object = resolution.object;
  const evidenceById = new Map(object.evidence.map((e) => [e.id, e]));

  // Rights / obligations / restrictions, and the claims that back them.
  const rightsClaimIds = new Set<string>();
  for (const r of object.rights) for (const id of r.claimRefs) rightsClaimIds.add(id);
  for (const o of object.obligations) for (const id of o.claimRefs) rightsClaimIds.add(id);
  for (const r of object.restrictions) for (const id of r.claimRefs) rightsClaimIds.add(id);

  const identity: EmittedClaim[] = [];
  const representation: EmittedClaim[] = [];
  const rightsObligations: EmittedClaim[] = [];
  const evidenceTime: EmittedClaim[] = [];
  for (const claim of object.claims) {
    const emitted = emitClaim(claim, evidenceById);
    if (IDENTITY_PROPERTIES.has(claim.property)) identity.push(emitted);
    else if (REPRESENTATION_PROPERTIES.has(claim.property)) representation.push(emitted);
    else if (rightsClaimIds.has(claim.id) || RIGHTS_PROPERTIES.has(claim.property)) rightsObligations.push(emitted);
    else evidenceTime.push(emitted); // never silently drop a claim
  }

  const evidenceEntries: EvidenceEntry[] = object.evidence.map((ev) => ({
    id: ev.id,
    type: ev.type,
    source: ev.source,
    authority: ev.authority,
    observed_at: ev.observedAt,
    fetched_at: ev.fetchedAt,
    freshness: ev.freshness ?? null,
    label: evidenceLabel(ev),
  }));

  const dimensions: Dimension[] = [
    { name: "identity", claims: identity },
    { name: "representation", claims: representation },
    { name: "rights-obligations", claims: rightsObligations },
    { name: "evidence-time", claims: evidenceTime, evidence: evidenceEntries },
  ];

  // Completeness, plan §1.2. A dimension is missing if it has no claims
  // (evidence-time's content is its evidence records); a claim is
  // missing if it has no state or no evidence ref; a representation fact
  // with no observed_at or no snapshot/live label is missing.
  const missing: string[] = [];
  if (identity.length === 0) missing.push("dimension identity: no claims");
  if (representation.length === 0) missing.push("dimension representation: no claims");
  if (rightsObligations.length === 0) {
    missing.push("dimension rights-obligations: no claims");
    // Name what is unclaimed, so the gap is checkable, not silent.
    for (const r of object.rights) {
      if (r.claimRefs.length === 0) {
        missing.push(
          `rights-obligations: redemption right ${r.id} has no claim (terms not evaluated)`,
        );
      }
    }
    for (const o of object.obligations) {
      if (o.claimRefs.length === 0) {
        missing.push(
          `rights-obligations: backing obligation ${o.id} has no claim (terms not evaluated)`,
        );
      }
    }
    for (const r of object.restrictions) {
      if (r.claimRefs.length === 0) {
        missing.push(
          `rights-obligations: ${r.type.toLowerCase()} restriction ${r.id} has no claim`,
        );
      }
    }
  }
  if (object.evidence.length === 0) missing.push("dimension evidence-time: no evidence records");
  for (const claim of object.claims) {
    if (!claim.state) missing.push(`claim ${claim.id}: no state`);
    if (claim.evidenceRefs.length === 0) missing.push(`claim ${claim.id}: no evidence ref`);
  }
  for (const fact of representation) {
    if (fact.observed_at === null) missing.push(`representation fact ${fact.property}: no observed_at`);
    if (fact.label === "unknown") missing.push(`representation fact ${fact.property}: no snapshot/live label`);
  }

  const completeness: Completeness = { complete: missing.length === 0, missing };

  return {
    ...object,
    object_root: resolution.verificationReceipt.objectRoot,
    evidence_root: resolution.verificationReceipt.evidenceRoot,
    object_status: object.status,
    dimensions,
    completeness,
    evaluator: {
      score: resolution.score.score,
      overall: resolution.score.overall,
      decision: resolution.score.decision,
    },
    generated_at: resolution.asOf,
  };
}

function iso(ms: number | null): string {
  return ms === null ? "n/a" : new Date(ms).toISOString();
}

/** Human-readable Economic Object: the four dimensions as sections with
 *  each claim, its state, its evidence ref, and its observed_at. A
 *  human-readable object, not a verdict — no ALLOW/BLOCK/REVIEW here. */
export function objectToMarkdown(emitted: EmittedEconomicObject): string {
  const lines: string[] = [
    `# Economic Object — ${emitted.economics.values.symbol ?? emitted.id}`,
    ``,
    `- Object: ${emitted.id} · version ${emitted.version} · status **${emitted.object_status}**`,
    `- Object root: ${emitted.object_root}`,
    `- Evidence root: ${emitted.evidence_root}`,
    `- Evaluator: score ${emitted.evaluator.score}/100, ${emitted.evaluator.overall}, decision ${emitted.evaluator.decision}`,
    `- Classification: ${emitted.classification.primary} (secondary: ${emitted.classification.secondary.join(", ") || "none"}, confidence ${emitted.classification.confidence})`,
    `- Complete: ${emitted.completeness.complete ? "yes" : "no"}`,
    `- Generated at: ${iso(emitted.generated_at)} (deterministic: newest evidence fetchedAt)`,
    ``,
  ];
  if (emitted.completeness.missing.length > 0) {
    lines.push(`## Honest incompleteness`, ``);
    for (const m of emitted.completeness.missing) lines.push(`- ${m}`);
    lines.push(``);
  }
  const titles: Record<DimensionName, string> = {
    identity: "Identity — what is this asset?",
    representation: "Representation — how is it represented?",
    "rights-obligations": "Rights / obligations — what attaches to holding it?",
    "evidence-time": "Evidence + time — what is known, when, what is stale?",
  };
  for (const dim of emitted.dimensions) {
    lines.push(`## ${titles[dim.name]}`, ``);
    if (dim.claims.length === 0 && !dim.evidence) {
      lines.push(`_No claims in this dimension._`, ``);
    }
    for (const claim of dim.claims) {
      lines.push(
        `- **${claim.property}** — \`${JSON.stringify(claim.value)}\` · state ${claim.state} · evidence ${claim.evidence_refs.join(", ") || "none"} · observed ${iso(claim.observed_at)} · ${claim.label}`,
      );
    }
    if (dim.name === "rights-obligations") {
      for (const r of emitted.rights) {
        lines.push(
          `- Right **${r.type}** (${r.id}): claims ${r.claimRefs.join(", ") || "none"}${r.terms && typeof r.terms === "object" && "note" in r.terms ? ` — ${(r.terms as Record<string, unknown>).note}` : ""}`,
        );
      }
      for (const o of emitted.obligations) {
        lines.push(
          `- Obligation **${o.type}** (${o.id}): claims ${o.claimRefs.join(", ") || "none"}${o.terms && typeof o.terms === "object" && "note" in o.terms ? ` — ${(o.terms as Record<string, unknown>).note}` : ""}`,
        );
      }
      for (const r of emitted.restrictions) {
        lines.push(
          `- Restriction **${r.type}** (${r.id}): scope ${r.scope} · claims ${r.claimRefs.join(", ") || "none"}`,
        );
      }
    }
    if (dim.evidence) {
      for (const ev of dim.evidence) {
        lines.push(
          `- Evidence **${ev.id}** (${ev.type}, ${ev.authority}) · source ${ev.source} · observed ${iso(ev.observed_at)} · fetched ${iso(ev.fetched_at)} · freshness ${ev.freshness ?? "n/a"} · ${ev.label}`,
        );
      }
    }
    lines.push(``);
  }
  return lines.join("\n");
}
