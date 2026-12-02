/**
 * Telegraph intelligence for the Resolution Desk.
 *
 * Three modes, in increasing order of reality — and the app NEVER pays:
 *
 * 1. SAMPLE (dry-run, default): no network. Fresh, clearly-labelled
 *    SAMPLE checks from samples/telegraph-sample-responses.json. A sample
 *    is not a Telegraph response and can never produce an ALLOW memo.
 *
 * 2. PROBE (live mode): POST an unpaid ask to the public Engine
 *    (https://devnode.telegraphprotocol.com/engine/v1/ask) with NO auth
 *    header and NO key — the app reads no credential, ever. A 402 returns
 *    the price quote (`accepts`); the app records it and STOPS. It never
 *    completes an x402 payment and never signs an escrow authorisation.
 *    A paid ask is a manual, user-approved step run through the Anjoman
 *    skill (see README); its receipts are read back in mode 3.
 *
 * 3. LIVE EVIDENCE (--evidence-dir): read Anjoman ask receipts already
 *    produced by a manual, approved paid run (e.g. the three files in
 *    ~/workspace/noema-telegraph-hackathon/evidence/live-ask-*.json).
 *    Each file is parsed for intent, miner, cost, receipt and answer
 *    fields, and folded into the memo. The app does NOT verify the
 *    receipts against the Engine: GET /engine/v1/signal/{receipt}
 *    returned 404 for all three of those receipts on 2026-12-01, so they
 *    are Anjoman receipts, not Engine signal hashes — the memo says so.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { AssetInput, TelegraphCheck } from "./types.js";

export const ENGINE_URL = "https://devnode.telegraphprotocol.com/engine/v1";

export const INTENTS = [
  {
    intent: "SMART_CONTRACT_AUDIT_GENERAL",
    check: "contract-audit",
    note: "Registered, not active (21 miners); no request/response schema. A paid ask may return no miner answer.",
  },
  {
    intent: "TOKEN_HOLDER_COUNT_GENERAL",
    check: "holder-breadth",
    note: "Active, 25 miners. Holder-address count (breadth, not concentration).",
  },
  {
    intent: "SANCTIONS_SCREENING_MATCH_GENERAL",
    check: "sanctions-screen",
    note: "Active, 33 miners. A non-match is not clearance; a match is an alert.",
  },
] as const;

export const SPEND_CAPS = {
  /** Hard stop per memo — the desk refuses to present a memo whose live
   *  Telegraph cost exceeds this, even with paid evidence files. */
  maxPerMemoUsd: 0.1,
  maxPerAskUsd: 0.5,
} as const;

function parseMiner(miner: unknown): { id: string | null; name: string | null } {
  if (typeof miner !== "string") return { id: null, name: null };
  const m = miner.match(/^(.*?)\s*\(id\s+(\d+)\)\s*$/);
  if (m) return { name: m[1].trim(), id: m[2] };
  return { name: miner, id: null };
}

function asNumber(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** The three asks the desk makes for an asset, in the intents' own terms.
 *  Params are plain-language / the intent's documented fields; the audit
 *  intent has no schema, so its params are the contract + chain only. */
export function defaultAsks(
  asset: AssetInput,
  issuerName?: string,
): { intent: string; params: Record<string, unknown> }[] {
  return [
    {
      intent: "SMART_CONTRACT_AUDIT_GENERAL",
      params: { contract_address: asset.contract, chain: asset.chain },
    },
    {
      intent: "TOKEN_HOLDER_COUNT_GENERAL",
      params: { token: asset.contract, chain: asset.chain },
    },
    {
      intent: "SANCTIONS_SCREENING_MATCH_GENERAL",
      // Sanctions screening is by NAME (a person / issuer), never by
      // contract address. The issuer name comes from the resolved
      // Economic Object's issuer party; without a resolution it is
      // unknown and the ask must say so, not invent a name.
      params: { name: issuerName ?? "unknown-issuer" },
    },
  ];
}

// ---------------------------------------------------------------------------
// 1. SAMPLE checks (dry-run)
// ---------------------------------------------------------------------------

export interface SampleResponses {
  responses: Record<string, { miner_id: string; miner_name: string; result: unknown; note: string }>;
}

export function sampleChecks(asset: AssetInput, samplePath: string): TelegraphCheck[] {
  const parsed = JSON.parse(readFileSync(samplePath, "utf-8")) as SampleResponses;
  return INTENTS.map(({ intent, check }) => {
    const s = parsed.responses[intent];
    return {
      check,
      intent,
      status: "sample",
      detail: s
        ? `SAMPLE — not a Telegraph response. ${s.note}`
        : "SAMPLE — no sample response recorded for this intent.",
      miner_id: s?.miner_id ?? null,
      miner_name: s?.miner_name ?? null,
      receipt: null,
      cost_usd: 0,
      warnings: ["SAMPLE response only — no live Telegraph intelligence was bought."],
    };
  });
}

// ---------------------------------------------------------------------------
// 2. LIVE PROBE — unpaid 402 quotes only, never pays
// ---------------------------------------------------------------------------

export async function probeAsk(
  intent: string,
  params: Record<string, unknown>,
  engineUrl: string = ENGINE_URL,
): Promise<TelegraphCheck> {
  const spec = INTENTS.find((i) => i.intent === intent);
  const check = spec?.check ?? intent;
  const base: Omit<TelegraphCheck, "status" | "detail"> = {
    check,
    intent,
    miner_id: null,
    miner_name: null,
    receipt: null,
    cost_usd: 0,
    warnings: [],
  };
  let res: Response;
  try {
    res = await fetch(`${engineUrl.replace(/\/$/, "")}/ask`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ intent, params }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    return {
      ...base,
      status: "error",
      detail: `live probe failed before any payment: ${err instanceof Error ? err.message : String(err)}`,
      warnings: ["Probe failed — no live quote obtained; memo cannot claim live intelligence."],
    };
  }
  if (res.status === 402) {
    let raw: unknown = null;
    try {
      raw = await res.json();
    } catch {
      raw = await res.text().catch(() => null);
    }
    const accepts = (raw as { accepts?: unknown } | null)?.accepts;
    const prices: number[] = [];
    if (Array.isArray(accepts)) {
      for (const a of accepts as { price?: unknown }[]) {
        const p = typeof a?.price === "string" ? Number(a.price.replace(/[^0-9.]/g, "")) : asNumber(a?.price);
        if (p !== null && Number.isFinite(p)) prices.push(p);
      }
    }
    const quote = prices.length > 0 ? Math.min(...prices) : null;
    return {
      ...base,
      status: "probe-402",
      detail:
        quote !== null
          ? `Unpaid 402 quote: $${quote.toFixed(2)} per ask. No payment made — a paid run needs explicit human approval.`
          : "Unpaid 402 with no parseable price. No payment made.",
      cost_usd: 0,
      accepts: accepts ?? null,
      warnings:
        quote !== null && quote > SPEND_CAPS.maxPerAskUsd
          ? [`Quoted $${quote} exceeds the per-ask cap $${SPEND_CAPS.maxPerAskUsd}.`]
          : [],
    };
  }
  if (!res.ok) {
    return {
      ...base,
      status: "error",
      detail: `live probe HTTP ${res.status} — no payment attempted.`,
      warnings: ["Probe failed — no live quote obtained."],
    };
  }
  const body = (await res.json().catch(() => null)) as {
    miner_id?: string;
    miner_name?: string;
    signal_hash?: string;
  } | null;
  return {
    ...base,
    status: "free-response",
    detail: "HTTP 200 free response (no payment observed).",
    miner_id: body?.miner_id ?? null,
    miner_name: body?.miner_name ?? null,
    receipt: body?.signal_hash ?? null,
    warnings: ["Free response — cost derived from receipt/ledger, $0 recorded here."],
  };
}

export async function probeAll(
  asset: AssetInput,
  engineUrl: string = ENGINE_URL,
  issuerName?: string,
): Promise<TelegraphCheck[]> {
  const out: TelegraphCheck[] = [];
  for (const ask of defaultAsks(asset, issuerName)) {
    out.push(await probeAsk(ask.intent, ask.params, engineUrl));
  }
  return out;
}

// ---------------------------------------------------------------------------
// 3. LIVE EVIDENCE — read already-paid Anjoman receipts from files
// ---------------------------------------------------------------------------

export interface AnjomanAskFile {
  kind?: string;
  answer?: unknown;
  status?: string;
  intent?: string;
  miner?: string;
  costUsd?: number;
  receipt?: string;
  resultShape?: string;
  fieldStatus?: Record<string, string>;
  warnings?: string[];
}

/** Map one Anjoman ask file to a desk check. The mapping is deliberately
 *  conservative: an answer that does not contain the required field is
 *  "missing", a refusal / general-model fallback is "inconclusive", and
 *  conflicting source lists are recorded as warnings, never smoothed over. */
export function checkFromAnjomanFile(file: AnjomanAskFile, intent: string): TelegraphCheck {
  const spec = INTENTS.find((i) => i.intent === intent);
  const check = spec?.check ?? intent;
  const { id, name } = parseMiner(file.miner);
  const cost = asNumber(file.costUsd) ?? 0;
  const warnings = [...(file.warnings ?? [])];
  const base: Omit<TelegraphCheck, "status" | "detail"> = {
    check,
    intent,
    miner_id: id,
    miner_name: name,
    receipt: typeof file.receipt === "string" ? file.receipt : null,
    cost_usd: cost,
    warnings,
  };
  const answer = file.answer as Record<string, unknown> | string | null;

  if (intent === "SMART_CONTRACT_AUDIT_GENERAL") {
    if (typeof answer === "string" && /cannot audit/i.test(answer)) {
      return {
        ...base,
        status: "live-paid-inconclusive",
        detail: "Paid ask answered by a general model, which refused to audit — no miner could answer this intent for this contract.",
      };
    }
    return { ...base, status: "live-paid-inconclusive", detail: "Paid audit ask returned no usable audit result." };
  }
  if (intent === "TOKEN_HOLDER_COUNT_GENERAL") {
    const holders = answer && typeof answer === "object" ? (answer as Record<string, unknown>).holders_count : undefined;
    if (typeof holders === "number") {
      return { ...base, status: "live-paid-pass", detail: `Paid miner answer: holders_count ${holders}.` };
    }
    return {
      ...base,
      status: "live-paid-missing",
      detail: "Paid miner answer has holders_count null/missing — no holder count was established.",
    };
  }
  if (intent === "SANCTIONS_SCREENING_MATCH_GENERAL") {
    const matched = answer && typeof answer === "object" ? (answer as Record<string, unknown>).matched : undefined;
    if (matched === true) {
      return { ...base, status: "live-paid-match", detail: "Paid miner answer: matched === true — sanctions match, an alert, not clearance." };
    }
    if (matched === false) {
      return {
        ...base,
        status: "live-paid-pass",
        detail: "Paid miner answer: matched === false, match_score 0. A non-match is not clearance; lists checked are recorded in the raw file.",
      };
    }
    return { ...base, status: "live-paid-missing", detail: "Paid sanctions ask returned no matched field." };
  }
  return { ...base, status: "error", detail: `Unknown intent ${intent} in evidence file.` };
}

/** Load paid Anjoman evidence from a directory. Files are expected to be
 *  named live-ask-*.json and to carry an `intent` field (the hackathon
 *  evidence files do). Files that cannot be parsed are reported as
 *  error checks, never silently skipped. */
export function loadLiveEvidence(dir: string): TelegraphCheck[] {
  if (!existsSync(dir)) {
    throw new Error(`evidence directory not found: ${dir}`);
  }
  const files = readdirSync(dir)
    .filter((f) => f.startsWith("live-ask-") && f.endsWith(".json"))
    .sort();
  if (files.length === 0) {
    throw new Error(`no live-ask-*.json files in ${dir} — no paid evidence to load`);
  }
  const checks: TelegraphCheck[] = [];
  for (const f of files) {
    const path = join(dir, f);
    try {
      const parsed = JSON.parse(readFileSync(path, "utf-8")) as AnjomanAskFile;
      const intent = parsed.intent ?? "";
      if (!INTENTS.some((i) => i.intent === intent)) {
        checks.push({
          check: f,
          intent: intent || f,
          status: "error",
          detail: `Evidence file ${f} has no recognised intent.`,
          miner_id: null,
          miner_name: null,
          receipt: null,
          cost_usd: 0,
          warnings: [],
        });
        continue;
      }
      checks.push(checkFromAnjomanFile(parsed, intent));
    } catch (err) {
      checks.push({
        check: f,
        intent: f,
        status: "error",
        detail: `Evidence file ${f} could not be parsed: ${err instanceof Error ? err.message : String(err)}`,
        miner_id: null,
        miner_name: null,
        receipt: null,
        cost_usd: 0,
        warnings: [],
      });
    }
  }
  // Keep the canonical intent order (audit, holders, sanctions).
  const order: string[] = INTENTS.map((i) => i.intent);
  checks.sort((a, b) => order.indexOf(a.intent) - order.indexOf(b.intent));
  return checks;
}

export function totalCost(checks: TelegraphCheck[]): number {
  return checks.reduce((sum, c) => sum + c.cost_usd, 0);
}
