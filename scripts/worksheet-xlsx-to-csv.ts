// Converts a reviewed labelling worksheet saved as .xlsx back into the CSV the
// importer reads. Excel is the natural place to do the review, and "Save As"
// there produces a workbook rather than the CSV the round trip expects.
//
//   npx tsx scripts/worksheet-xlsx-to-csv.ts <reviewed.xlsx> [out.csv]
//
// Column ORDER is not trusted — the header row is matched by name, so a
// reordered or extra column in Excel cannot silently shift a value into the
// wrong field. Missing expected columns are reported rather than defaulted.

import { writeFileSync } from "node:fs";
import { readWorkbook, readTable } from "./lib/xlsx";

const EXPECTED = [
  "caseId", "workbook", "sheet", "row", "market", "entityName", "opportunityCategory",
  "productText", "geography", "sourceDomain", "sourceUrl", "triggerText", "deadline",
  "deadlineStatus", "evidenceDate", "hasContact", "routeText", "oldScore",
  "model_prediction_NOT_A_LABEL", "|REVIEWER FILLS BELOW|",
  "correctClass", "liveBuyingEvent", "productFit", "evidenceAuthority", "freshness",
  "actionableRoute", "rejectionReason", "reviewer", "reviewDate", "notes",
];

function csvCell(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function main() {
  const input = process.argv[2];
  const output = process.argv[3] ?? "benchmarks/labelling-worksheet.csv";
  if (!input) throw new Error("Usage: worksheet-xlsx-to-csv.ts <reviewed.xlsx> [out.csv]");

  const wb = readWorkbook(input);
  if (wb.sheets.length === 0) throw new Error(`${input}: no sheets found.`);

  // The review sheet is the one carrying the header, not necessarily the first.
  let table: ReturnType<typeof readTable> | null = null;
  let sheetName = "";
  for (const sheet of wb.sheets) {
    const t = readTable(sheet, { minColumns: 10 });
    if (t.headers.includes("caseId") && t.headers.includes("correctClass")) {
      table = t;
      sheetName = sheet.name;
      break;
    }
  }
  if (!table) {
    const seen = wb.sheets.map((s) => s.name).join(", ");
    throw new Error(`No sheet with a caseId + correctClass header. Sheets: ${seen}`);
  }

  const missing = EXPECTED.filter((c) => !table!.headers.includes(c));
  if (missing.length) throw new Error(`${sheetName}: missing column(s) ${missing.join(", ")}`);

  const lines = [EXPECTED.map(csvCell).join(",")];
  let filled = 0;

  for (const record of table.records) {
    const get = (col: string) => (record.values[col] ?? "").trim();
    if (!get("caseId")) continue;
    if (get("correctClass")) filled++;
    lines.push(EXPECTED.map((c) => csvCell(get(c))).join(","));
  }

  writeFileSync(output, lines.join("\n") + "\n");
  console.log(`Read sheet "${sheetName}" from ${input}`);
  console.log(`Wrote ${output} — ${lines.length - 1} case row(s), ${filled} with correctClass filled.`);
}

main();
