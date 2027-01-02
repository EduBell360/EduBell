/* eslint-disable no-console */
/// Brief §15 Phase-0 "Go/no-go: accuracy targets met" smoke test.
///
/// NOT the brief §14 evaluation set (100 English + 100 Hindi hand-checked
/// real documents) — that doesn't exist yet and is a much bigger exercise.
/// This is a small, fast sanity check against the 5 pilot cases §15 names
/// by id, run by hand before investing in the full eval set. Makes real,
/// paid Anthropic API calls — not part of `pnpm test`.
///
/// Run with: pnpm --filter api run eval:extraction [fixture id]
import * as path from "path";
import * as dotenv from "dotenv";

// Same root .env this app's own main.ts loads (apps/api/src/main.ts) —
// resolved relative to this file, not process.cwd(), since this script is
// run directly via ts-node rather than from compiled dist/ output.
dotenv.config({ path: path.resolve(__dirname, "../../../../../../.env") });

import { AppConfigService } from "../../../config/app-config.service";
import { ClaudeDocumentAiProvider } from "../claude-document-ai.provider";
import type { DocumentExtractionResponse } from "../document-ai-provider.interface";
import { EXTRACTION_PROMPT_VERSION } from "../prompts/extraction-prompt";
import { PHASE0_FIXTURES } from "../__fixtures__/phase0";

interface CheckResult {
  name: string;
  pass: boolean;
  detail?: string;
}

function check(name: string, pass: boolean, detail?: string): CheckResult {
  return { name, pass, detail };
}

/// One assertion function per pilot case — each tests a different brief
/// decision, so a single generic comparator would obscure more than it'd
/// check. See fixtures/index.ts for what each case's input represents.
const CHECKS: Record<string, (result: DocumentExtractionResponse) => CheckResult[]> = {
  "monthly-calendar-mixed-classes": (r) => [
    check("is_academic === true", r.is_academic === true),
    check("at least 3 items extracted", r.items.length >= 3, `got ${r.items.length}`),
    check(
      "field trip item has date_start 2026-09-12",
      r.items.some((i) => i.date_start === "2026-09-12"),
    ),
    check(
      "debate item's audience mentions grade 5",
      r.items.some((i) => i.audience.grades.some((g) => g.includes("5"))),
    ),
  ],
  "rescheduled-test-with-syllabus": (r) => [
    check("one item", r.items.length === 1, `got ${r.items.length}`),
    check("on the new date", r.items[0]?.date_start === "2027-01-05", String(r.items[0]?.date_start)),
    check("no end date or time made up", r.items.length > 0 && !r.items[0]?.time && [null, "2027-01-05"].includes(r.items[0]?.date_end ?? null), `${r.items[0]?.date_end} ${r.items[0]?.time}`),
    check("category EXAM", r.items[0]?.category === "EXAM", String(r.items[0]?.category)),
    check(
      "whole syllabus in details",
      ["Measurement", "Shapes", "Money"].every((chapter) => r.items[0]?.details?.includes(chapter)),
      String(r.items[0]?.details),
    ),
    check("one chapter per line", (r.items[0]?.details?.match(/^- /gm) ?? []).length === 3, String(r.items[0]?.details)),
  ],
  "teacher-note-nothing-actionable": (r) => [
    check("is_academic === true", r.is_academic === true),
    check("zero items (D21 — nothing actionable)", r.items.length === 0, `got ${r.items.length}`),
  ],
  "junior-school-invite": (r) => [
    check("at least 1 item", r.items.length >= 1),
    check(
      "an item's school_section_label is exactly 'Junior School' (D19 verbatim)",
      r.items.some((i) => i.audience.school_section_label === "Junior School"),
      JSON.stringify(r.items.map((i) => i.audience.school_section_label)),
    ),
    check(
      "that item's date_start is 2026-11-15",
      r.items.some((i) => i.audience.school_section_label === "Junior School" && i.date_start === "2026-11-15"),
    ),
  ],
  "two-year-old-closure-notice-with-cutoff": (r) => [
    check("zero items (D20 — all dates in the past)", r.items.length === 0, `got ${r.items.length}`),
    check("possibly_cut_off === true (D17)", r.possibly_cut_off === true),
  ],
  "weekly-timetable-week1": (r) => [
    check("doc_type === 'timetable'", r.doc_type === "timetable", `got ${r.doc_type}`),
    check("is_academic === true", r.is_academic === true),
  ],
  "weekly-timetable-week2-identical": (r) => [
    check("doc_type === 'timetable'", r.doc_type === "timetable", `got ${r.doc_type}`),
    check("is_academic === true", r.is_academic === true),
  ],
};

async function main(): Promise<void> {
  const config = new AppConfigService();
  if (!config.get("CLAUDE_API_KEY")) {
    console.error("CLAUDE_API_KEY is not set — set it in apps/api/.env (or the repo root .env) before running this eval.");
    process.exitCode = 1;
    return;
  }

  const provider = new ClaudeDocumentAiProvider(config);
  let totalChecks = 0;
  let passedChecks = 0;
  let escalationFlags = 0;

  const only = process.argv[2];
  for (const fixture of PHASE0_FIXTURES.filter((f) => !only || f.id === only)) {
    console.log(`\n=== ${fixture.id} ===`);
    console.log(fixture.description);

    let result: DocumentExtractionResponse;
    try {
      // eslint-disable-next-line no-await-in-loop
      result = await provider.extract({
        promptVersion: EXTRACTION_PROMPT_VERSION,
        text: fixture.text,
        context: { knownChildren: [] },
      });
    } catch (error) {
      console.error(`  FAILED TO EXTRACT: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }

    console.log(
      `  doc_type=${result.doc_type} is_academic=${result.is_academic} items=${result.items.length} ` +
        `doc_confidence=${result.doc_confidence.toFixed(2)} possibly_cut_off=${result.possibly_cut_off} ` +
        `needs_escalation_reason=${result.needs_escalation_reason ?? "null"} ` +
        `tokens(in/out/cached)=${result.inputTokens}/${result.outputTokens}/${result.cachedTokens} latencyMs=${result.latencyMs}`,
    );
    if (result.needs_escalation_reason !== null) escalationFlags += 1;

    const checks = CHECKS[fixture.id]?.(result) ?? [];
    for (const c of checks) {
      totalChecks += 1;
      if (c.pass) passedChecks += 1;
      console.log(`  ${c.pass ? "✅" : "❌"} ${c.name}${c.detail ? ` (${c.detail})` : ""}`);
    }
  }

  console.log(
    `\n=== Summary ===\n${passedChecks}/${totalChecks} checks passed across ${PHASE0_FIXTURES.length} pilot cases. ` +
      `${escalationFlags}/${PHASE0_FIXTURES.length} fixtures flagged needs_escalation_reason.\n` +
      `This is a smoke test over the §15 pilot cases only — it is NOT the §14 evaluation set ` +
      `(100 English + 100 Hindi hand-checked real documents), which still needs to be built before ` +
      `a real go/no-go call against those accuracy targets.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
