import { NextResponse } from "next/server";
import { createDirectoryImport, normalizeRow, type NormalizedDirectoryRow } from "@/services/directoryImport";
import { DIRECTORY_SOURCES } from "@/lib/constants";
import { withPermission } from "@/lib/routeGuard";

// POST { source, name, csv?, searchDefinition?, importedBy? } → creates a
// directory import batch (records only — promotion to accounts is a separate step).
async function postHandler(req: Request) {
  try {
    const body = await req.json();
    const source = String(body.source ?? "");
    if (!(DIRECTORY_SOURCES as readonly string[]).includes(source)) {
      return NextResponse.json({ error: `Unknown directory source '${source}'.` }, { status: 400 });
    }
    if (!body.name) return NextResponse.json({ error: "An import name is required." }, { status: 400 });
    if (!body.csv && !body.rows) return NextResponse.json({ error: "Provide CSV text or rows to import." }, { status: 400 });

    // `rows` was validated above but never forwarded, so a rows-only import
    // reported success and created an empty batch. Inbound rows carry arbitrary
    // header keys, so they go through the same normaliser as CSV rows; rows with
    // no resolvable company name are dropped rather than stored as blanks.
    let rows: NormalizedDirectoryRow[] | undefined;
    if (Array.isArray(body.rows)) {
      rows = body.rows
        .map((r: Record<string, string>) => normalizeRow(r))
        .filter((r: NormalizedDirectoryRow | null): r is NormalizedDirectoryRow => r !== null);
      if (rows!.length === 0) {
        return NextResponse.json({ error: "No importable rows — every row is missing a company name." }, { status: 400 });
      }
    }

    const result = await createDirectoryImport({
      source,
      name: String(body.name),
      csv: body.csv ? String(body.csv) : undefined,
      rows,
      searchDefinition: body.searchDefinition,
      importedBy: body.importedBy ? String(body.importedBy) : undefined,
    });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Import failed" }, { status: 500 });
  }
}

export const POST = withPermission("directories/import", "POST", postHandler);
