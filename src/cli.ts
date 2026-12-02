#!/usr/bin/env node
/**
 * Noema Resolution Desk CLI.
 *
 *   npm run dry-run        # USDC/base-sepolia, in-process miner, SAMPLE Telegraph checks, $0
 *   npm run live           # same, but probes unpaid 402 quotes from the Engine — never pays
 *   npm run live-evidence  # same, plus paid Anjoman receipts from
 *                          #   ../noema-telegraph-hackathon/evidence (manual, approved run)
 *   npm run object         # resolve + score, then emit the Economic Object
 *                          #   itself (out/object-<ASSET>.json + .md) — no memo,
 *                          #   no Telegraph checks, $0. The object is the
 *                          #   product; the memo is one consumer of it.
 *
 * Flags: --contract 0x... --chain base-sepolia
 *        --compare-with 0x... --compare-chain ethereum
 *        --miner-url http://127.0.0.1:8080   (use a running miner service instead of in-process)
 *        --evidence-dir <path>                 (live-evidence mode)
 *        --out <dir>                           (default: out/)
 *
 * The app reads NO API key and NO wallet key. Live mode sends no auth
 * header. Paid asks are never executed here.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_ASSET,
  defaultMandate,
  findFixturesPath,
  loadMinerRegistry,
  resolveInProcess,
  resolveViaHttp,
  type ScoredResolution,
} from "./resolution.js";
import {
  ENGINE_URL,
  loadLiveEvidence,
  probeAll,
  sampleChecks,
} from "./telegraph.js";
import { buildMemo, memoToMarkdown } from "./memo.js";
import { emitEconomicObject, objectToMarkdown } from "./object.js";
import type { AssetInput, DeskMode, TelegraphCheck } from "./types.js";

/** CLI modes: the three memo modes plus `object`, which emits the
 *  Economic Object itself and writes no memo. */
export type CliMode = DeskMode | "object";

const HERE = dirname(fileURLToPath(import.meta.url));

function usage(): string {
  return [
    "Usage:",
    "  npm run dry-run [--contract 0x... --chain base-sepolia]",
    "  npm run live [--contract 0x... --chain base-sepolia]",
    "  npm run live-evidence [--evidence-dir <path>]",
    "  npm run object [--contract 0x... --chain base-sepolia]",
    "Modes: dry-run (SAMPLE checks, $0, no network),",
    "  live (unpaid 402 probes only, never pays),",
    "  live-evidence (paid Anjoman receipts from --evidence-dir, manual approved run only),",
    "  object (emit the Economic Object itself, no memo, no Telegraph checks, $0).",
  ].join("\n");
}

function flag(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : undefined;
}

function parseArgs(argv: string[]): {
  mode: CliMode;
  asset: AssetInput;
  minerUrl?: string;
  evidenceDir?: string;
  outDir: string;
} {
  const raw = argv[2] ?? "dry-run";
  const mode: CliMode =
    raw === "dry-run"
      ? "dry-run"
      : raw === "live"
        ? "live-probe"
        : raw === "live-evidence"
          ? "live-evidence"
          : raw === "object"
            ? "object"
            : "dry-run";
  if (!["dry-run", "live", "live-evidence", "object"].includes(raw)) {
    console.error(usage());
    process.exitCode = 2;
    throw new Error(`unknown mode ${raw}`);
  }
  const asset: AssetInput = {
    contract: flag(argv, "--contract") ?? DEFAULT_ASSET.contract,
    chain: flag(argv, "--chain") ?? DEFAULT_ASSET.chain,
  };
  const compareContract = flag(argv, "--compare-with");
  if (compareContract) {
    asset.compareWith = {
      contract: compareContract,
      chain: flag(argv, "--compare-chain") ?? asset.chain,
    };
  }
  return {
    mode,
    asset,
    minerUrl: flag(argv, "--miner-url"),
    evidenceDir: flag(argv, "--evidence-dir"),
    outDir: flag(argv, "--out") ?? join(process.cwd(), "out"),
  };
}

function samplePath(): string {
  const candidates = [
    join(process.cwd(), "samples", "telegraph-sample-responses.json"),
    join(HERE, "..", "..", "samples", "telegraph-sample-responses.json"),
    join(HERE, "..", "samples", "telegraph-sample-responses.json"),
  ];
  for (const c of candidates) {
    try {
      readFileSync(c);
      return c;
    } catch {
      /* try next */
    }
  }
  return candidates[0];
}

function symbolFor(resolution: ScoredResolution, asset: AssetInput): string | null {
  const rep = resolution.object.representations[0];
  const econ = resolution.object.economics.values as Record<string, unknown>;
  if (typeof econ.symbol === "string") return econ.symbol;
  void rep;
  void asset;
  return null;
}

async function main(): Promise<void> {
  const { mode, asset, minerUrl, evidenceDir, outDir } = parseArgs(process.argv);
  if (mode === "live-evidence" && !evidenceDir) {
    console.error("live-evidence mode needs --evidence-dir <path> with live-ask-*.json files.");
    console.error("Paid asks are a manual, user-approved step (Anjoman skill); this app never runs them.");
    process.exitCode = 2;
    return;
  }

  const fixturesPath = findFixturesPath();
  const registry = loadMinerRegistry(fixturesPath);
  const mandate = defaultMandate();
  console.log(
    `[miner] ${minerUrl ? `remote ${minerUrl}` : `in-process (fixtures ${fixturesPath})`} — resolving ${asset.contract} on ${asset.chain}`,
  );
  const resolution = minerUrl
    ? await resolveViaHttp(minerUrl, asset, mandate)
    : resolveInProcess(registry, asset, mandate);
  console.log(
    `[noema] object ${resolution.object.id} — status ${resolution.object.status} — known ${resolution.known} — object root ${resolution.object.verification.objectRoot}`,
  );
  console.log(
    `[evaluator] score ${resolution.score.score}/100 — ${resolution.score.overall} — decision ${resolution.score.decision}` +
      (resolution.score.metrics.failedCheckIds.length > 0
        ? ` — failed: ${resolution.score.metrics.failedCheckIds.join(", ")}`
        : ""),
  );
  if (resolution.validationViolations.length > 0) {
    console.log(`[noema] validation violations: ${resolution.validationViolations.join("; ")}`);
  }

  if (mode === "object") {
    // The Economic Object is the product: resolve + score, then emit it.
    // No memo, no Telegraph checks, $0. The memo is one consumer of the
    // object, not the other way round.
    console.log("[mode] OBJECT — emitting the Economic Object. No memo, no Telegraph checks, $0.");
    const emitted = emitEconomicObject(resolution);
    mkdirSync(outDir, { recursive: true });
    const slug = (symbolFor(resolution, asset) ?? "asset").replace(/[^A-Za-z0-9_-]/g, "_");
    const jsonPath = join(outDir, `object-${slug}.json`);
    const mdPath = join(outDir, `object-${slug}.md`);
    writeFileSync(jsonPath, JSON.stringify(emitted, null, 2) + "\n", "utf-8");
    writeFileSync(mdPath, objectToMarkdown(emitted), "utf-8");
    console.log(`[object] ${emitted.id} — status ${emitted.object_status} — object root ${emitted.object_root}`);
    console.log(
      `[object] complete: ${emitted.completeness.complete}` +
        (emitted.completeness.missing.length > 0
          ? ` — missing: ${emitted.completeness.missing.join("; ")}`
          : ""),
    );
    console.log(`[object] wrote ${jsonPath}`);
    console.log(`[object] wrote ${mdPath}`);
    return;
  }

  let checks: TelegraphCheck[];
  if (mode === "dry-run") {
    console.log("[mode] DRY-RUN — SAMPLE Telegraph checks only. No network, no payment, no purchase.");
    checks = sampleChecks(asset, samplePath());
  } else if (mode === "live-probe") {
    console.log("================================================================");
    console.log("LIVE PROBE — unpaid 402 quotes only. No key, no auth, no payment.");
    console.log("A paid run is a manual, user-approved step through the Anjoman");
    console.log("skill; its receipts are read back with live-evidence mode.");
    console.log("================================================================");
    const issuerName = resolution.object.parties.find((p) => p.role === "issuer")?.name;
    checks = await probeAll(asset, ENGINE_URL, issuerName);
    for (const c of checks) {
      console.log(`[live] ${c.intent}: ${c.status} — ${c.detail}`);
    }
    console.log("[live] STOP — no payment was made.");
  } else {
    console.log(`[mode] LIVE EVIDENCE — reading already-paid Anjoman receipts from ${evidenceDir}`);
    console.log("[mode] Note: these are Anjoman receipts. GET /engine/v1/signal/{receipt} returned 404 for them on 2026-12-01 — they are NOT claimed as Engine-verified signals.");
    checks = loadLiveEvidence(evidenceDir as string);
    for (const c of checks) {
      console.log(`[live] ${c.intent}: ${c.status} — ${c.detail} cost $${c.cost_usd.toFixed(4)}`);
    }
  }

  const memo = buildMemo({
    resolution,
    checks,
    mode,
    asset,
    symbol: symbolFor(resolution, asset),
    minerSource: minerUrl ?? "in-process: noema-telegraph-miner-evaluator/miner",
  });
  mkdirSync(outDir, { recursive: true });
  const slug = (memo.asset.symbol ?? "asset").replace(/[^A-Za-z0-9_-]/g, "_");
  // Mode-suffixed filenames: dry-run and live-evidence used to both
  // write memo-<symbol>.json and overwrite each other. Keep them apart.
  const jsonPath = join(outDir, `memo-${slug}-${mode}.json`);
  const mdPath = join(outDir, `memo-${slug}-${mode}.md`);
  writeFileSync(jsonPath, JSON.stringify(memo, null, 2) + "\n", "utf-8");
  writeFileSync(mdPath, memoToMarkdown(memo), "utf-8");
  console.log(`[memo] verdict ${memo.verdict} (${memo.mandate_decision}) — ${memo.total_cost_line}`);
  console.log(`[memo] hash ${memo.memo_hash}`);
  console.log(`[memo] wrote ${jsonPath}`);
  console.log(`[memo] wrote ${mdPath}`);
  if (memo.verdict === "BLOCK") console.log("[memo] BLOCK — do not rely on this asset on this evidence.");
  if (memo.verdict === "REVIEW") console.log("[memo] REVIEW (= Noema CONDITIONAL) — not an ALLOW.");
}

main().catch((err) => {
  console.error("[fatal]", err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
