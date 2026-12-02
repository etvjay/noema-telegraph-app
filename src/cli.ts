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
 *   npm run seal           # seal an emitted object into an Evidence Capsule
 *                          #   (out/capsule-<ASSET>.json + .md) — no network,
 *                          #   no miner, $0. The capsule binds the object,
 *                          #   its evaluation, the policy snapshot, the
 *                          #   predecessor link, and the miner identity,
 *                          #   with its own canonical capsule root.
 *   npm run verify         # offline replay verification of a capsule file
 *                          #   (second session: no network, no miner) —
 *                          #   recomputes every root, re-runs the
 *                          #   evaluator, checks the predecessor chain.
 *
 * Flags: --contract 0x... --chain base-sepolia
 *        --compare-with 0x... --compare-chain ethereum
 *        --miner-url http://127.0.0.1:8080   (use a running miner service instead of in-process)
 *        --evidence-dir <path>                 (live-evidence mode)
 *        --out <dir>                           (default: out/)
 *        --object <path>                       (seal mode: emitted object file)
 *        --capsule <path>                      (verify mode: capsule file)
 *        --capsules-dir <path>                 (verify mode: directory of capsules, chain walk)
 *        --predecessor <root>                  (seal mode: previous capsule root; null = first)
 *        --yaml-hash <sha256>                  (seal mode: override the miner YAML hash binding)
 *
 * The app reads NO API key and NO wallet key. Live mode sends no auth
 * header. Paid asks are never executed here.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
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
import {
  TELEGRAPH_IDENTITY,
  capsuleToMarkdown,
  checkCapsuleChain,
  replayCapsule,
  sealCapsule,
  type EvidenceCapsule,
  type ReplayReport,
} from "./capsule.js";
import type { AssetInput, DeskMode, TelegraphCheck } from "./types.js";

/** CLI modes: the three memo modes, `object` (emit the Economic Object),
 *  `seal` (seal an emitted object into an Evidence Capsule), and
 *  `verify` (offline replay verification of a capsule). */
export type CliMode = DeskMode | "object" | "seal" | "verify";

const HERE = dirname(fileURLToPath(import.meta.url));

function usage(): string {
  return [
    "Usage:",
    "  npm run dry-run [--contract 0x... --chain base-sepolia]",
    "  npm run live [--contract 0x... --chain base-sepolia]",
    "  npm run live-evidence [--evidence-dir <path>]",
    "  npm run object [--contract 0x... --chain base-sepolia]",
    "  npm run seal -- --object out/object-<ASSET>.json [--predecessor <root>]",
    "  npm run verify -- --capsule out/capsule-<ASSET>.json",
    "  npm run verify -- --capsules-dir out",
    "Modes: dry-run (SAMPLE checks, $0, no network),",
    "  live (unpaid 402 probes only, never pays),",
    "  live-evidence (paid Anjoman receipts from --evidence-dir, manual approved run only),",
    "  object (emit the Economic Object itself, no memo, no Telegraph checks, $0),",
    "  seal (seal an emitted object into an Evidence Capsule, no network, $0),",
    "  verify (offline replay verification of a capsule, no network, no miner).",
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
  objectPath?: string;
  capsulePath?: string;
  capsulesDir?: string;
  predecessor?: string;
  yamlHash?: string;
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
            : raw === "seal"
              ? "seal"
              : raw === "verify"
                ? "verify"
                : "dry-run";
  if (!["dry-run", "live", "live-evidence", "object", "seal", "verify"].includes(raw)) {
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
    objectPath: flag(argv, "--object"),
    capsulePath: flag(argv, "--capsule"),
    capsulesDir: flag(argv, "--capsules-dir"),
    predecessor: flag(argv, "--predecessor"),
    yamlHash: flag(argv, "--yaml-hash"),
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

/** sha256 of a file's bytes, or null when the file is not there. Used
 *  to bind the miner's telegraph.yaml and the evaluator corpus
 *  manifest at seal time. A missing file binds null — never guessed. */
function sha256File(path: string): string | null {
  try {
    return createHash("sha256").update(readFileSync(path)).digest("hex");
  } catch {
    return null;
  }
}

function firstExisting(candidates: string[]): string | null {
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return null;
}

/** The miner's telegraph.yaml, resolved like the fixtures path in
 *  resolution.ts (cwd-relative, then relative to this file). */
function resolveMinerYamlPath(): string | null {
  return firstExisting([
    join(process.cwd(), "..", "noema-telegraph-miner-evaluator", "miner", "telegraph.yaml"),
    join(HERE, "..", "..", "noema-telegraph-miner-evaluator", "miner", "telegraph.yaml"),
    join(HERE, "..", "..", "..", "noema-telegraph-miner-evaluator", "miner", "telegraph.yaml"),
  ]);
}

/** The evaluator corpus manifest, resolved the same way. */
function resolveCorpusManifestPath(): string | null {
  return firstExisting([
    join(process.cwd(), "..", "noema-telegraph-miner-evaluator", "evaluator", "corpus", "pairs-manifest.json"),
    join(HERE, "..", "..", "noema-telegraph-miner-evaluator", "evaluator", "corpus", "pairs-manifest.json"),
    join(HERE, "..", "..", "..", "noema-telegraph-miner-evaluator", "evaluator", "corpus", "pairs-manifest.json"),
  ]);
}

function capsuleSlug(capsule: EvidenceCapsule): string {
  const symbol = capsule.object.economics.values.symbol;
  return (typeof symbol === "string" ? symbol : "asset").replace(/[^A-Za-z0-9_-]/g, "_");
}

function printReplayReport(report: ReplayReport): void {
  console.log(`[capsule] ${report.capsule_id} — root ${report.capsule_root}`);
  for (const check of report.checks) {
    console.log(`[verify] ${check.id}: ${check.result} — ${check.details.join("; ")}`);
  }
  const passed = report.checks.filter((c) => c.result === "PASS").length;
  console.log(
    `[verify] OVERALL: ${report.pass ? "PASS" : "FAIL"} (${passed}/${report.checks.length} checks passed)`,
  );
}

function runSeal(
  objectPath: string | undefined,
  predecessor: string | undefined,
  yamlHashFlag: string | undefined,
  outDir: string,
): void {
  if (!objectPath) {
    console.error("seal mode needs --object <path> to an emitted object file (out/object-<ASSET>.json).");
    process.exitCode = 2;
    return;
  }
  console.log("[mode] SEAL — sealing an emitted Economic Object into an Evidence Capsule. No network, no miner, $0.");
  const emitted = JSON.parse(readFileSync(objectPath, "utf-8")) as Parameters<typeof sealCapsule>[0];
  const yamlPath = resolveMinerYamlPath();
  const yamlHash = yamlHashFlag ?? (yamlPath ? sha256File(yamlPath) : null);
  const manifestPath = resolveCorpusManifestPath();
  const corpusManifestHash = manifestPath ? sha256File(manifestPath) : null;
  const capsule = sealCapsule(emitted, {
    predecessor: predecessor ?? null,
    yamlHash,
    corpusManifestHash,
  });
  mkdirSync(outDir, { recursive: true });
  const slug = capsuleSlug(capsule);
  const jsonPath = join(outDir, `capsule-${slug}.json`);
  const mdPath = join(outDir, `capsule-${slug}.md`);
  writeFileSync(jsonPath, JSON.stringify(capsule, null, 2) + "\n", "utf-8");
  writeFileSync(mdPath, capsuleToMarkdown(capsule), "utf-8");
  console.log(`[capsule] ${capsule.capsule_id} — status ${capsule.object.object_status} — capsule root ${capsule.capsule_root}`);
  console.log(
    `[capsule] complete: ${capsule.object.completeness.complete}` +
      (capsule.object.completeness.missing.length > 0
        ? ` — missing (sealed, not hidden): ${capsule.object.completeness.missing.join("; ")}`
        : ""),
  );
  console.log(`[capsule] predecessor: ${capsule.predecessor ?? "null (first capsule in the chain)"}`);
  console.log(`[capsule] identity: miner ${TELEGRAPH_IDENTITY.minerId}, registration ${TELEGRAPH_IDENTITY.registrationId}, yamlHash ${yamlHash ?? "not recorded"}`);
  console.log(`[capsule] wrote ${jsonPath}`);
  console.log(`[capsule] wrote ${mdPath}`);
}

function runVerify(capsulePath: string | undefined, capsulesDir: string | undefined): void {
  if (capsulePath) {
    console.log("[mode] VERIFY — offline replay of one capsule. No network, no miner.");
    const capsule = JSON.parse(readFileSync(capsulePath, "utf-8")) as EvidenceCapsule;
    const report = replayCapsule(capsule);
    printReplayReport(report);
    if (!report.pass) process.exitCode = 1;
    return;
  }
  if (capsulesDir) {
    console.log("[mode] VERIFY — offline replay of every capsule in a directory, plus the chain walk. No network, no miner.");
    const files = readdirSync(capsulesDir)
      .filter((f) => f.startsWith("capsule-") && f.endsWith(".json"))
      .sort();
    if (files.length === 0) {
      console.error(`no capsule-*.json files in ${capsulesDir}`);
      process.exitCode = 2;
      return;
    }
    const capsules: EvidenceCapsule[] = files.map((f) =>
      JSON.parse(readFileSync(join(capsulesDir, f), "utf-8")) as EvidenceCapsule,
    );
    let allPass = true;
    for (const capsule of capsules) {
      const report = replayCapsule(capsule);
      printReplayReport(report);
      if (!report.pass) allPass = false;
    }
    console.log("[chain] predecessor links:");
    for (const link of checkCapsuleChain(capsules)) {
      console.log(`[chain] ${link.capsule_id}: ${link.result} — ${link.details.join("; ")}`);
      if (link.result !== "PASS") allPass = false;
    }
    if (capsules.every((c) => c.predecessor === null)) {
      console.log("[chain] no links — every capsule in this directory is a chain head");
    }
    console.log(`[verify] OVERALL: ${allPass ? "PASS" : "FAIL"}`);
    if (!allPass) process.exitCode = 1;
    return;
  }
  console.error("verify mode needs --capsule <path> or --capsules-dir <path>.");
  process.exitCode = 2;
}

async function main(): Promise<void> {
  const { mode, asset, minerUrl, evidenceDir, outDir, objectPath, capsulePath, capsulesDir, predecessor, yamlHash } = parseArgs(process.argv);

  // Seal / verify need no miner, no resolution, no network.
  if (mode === "seal") {
    runSeal(objectPath, predecessor, yamlHash, outDir);
    return;
  }
  if (mode === "verify") {
    runVerify(capsulePath, capsulesDir);
    return;
  }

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
