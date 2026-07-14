import { NextResponse } from "next/server";
import { createDirectoryImport } from "@/services/directoryImport";
import { DIRECTORY_SOURCES } from "@/lib/constants";

// POST { source, name, csv?, searchDefinition?, importedBy? } → creates a
// directory import batch (records only — promotion to accounts is a separate step).
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const source = String(body.source ?? "");
    if (!(DIRECTORY_SOURCES as readonly string[]).includes(source)) {
      return NextResponse.json({ error: `Unknown directory source '${source}'.` }, { status: 400 });
    }
    if (!body.name) return NextResponse.json({ error: "An import name is required." }, { status: 400 });
    if (!body.csv && !body.rows) return NextResponse.json({ error: "Provide CSV text or rows to import." }, { status: 400 });

    const result = await createDirectoryImport({
      source,
      name: String(body.name),
      csv: body.csv ? String(body.csv) : undefined,
      searchDefinition: body.searchDefinition,
      importedBy: body.importedBy ? String(body.importedBy) : undefined,
    });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Import failed" }, { status: 500 });
  }
}
