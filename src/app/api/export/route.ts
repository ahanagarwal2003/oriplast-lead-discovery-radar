import { NextRequest, NextResponse } from "next/server";
import { buildExport } from "@/services/export";
import { withPermission } from "@/lib/routeGuard";

async function postHandler(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const format = body.format === "XLSX" ? "XLSX" : "CSV";
  const leadIds: string[] | undefined = Array.isArray(body.leadIds) && body.leadIds.length ? body.leadIds : undefined;

  try {
    const { buffer, fileName, leadCount } = await buildExport(format, leadIds);
    if (leadCount === 0) return NextResponse.json({ error: "No approved leads to export." }, { status: 400 });
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": format === "CSV" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Export failed" }, { status: 500 });
  }
}

export const POST = withPermission("export", "POST", postHandler);
