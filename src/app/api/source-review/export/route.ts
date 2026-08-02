import { NextRequest, NextResponse } from "next/server";
import { buildSourceReviewExport } from "@/services/sourceReviewExport";
import { resolveSort, resolveView } from "@/lib/sourceReviewViews";
import { withPermission } from "@/lib/routeGuard";

// POST { format, view?, campaignId?, sort? } → the queue as a file.
//
// Reads only. Unlike /api/export this records no batch and moves no row, so it
// can be run repeatedly without changing what the queue contains.
async function postHandler(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const format = body.format === "XLSX" ? "XLSX" : "CSV";
  const view = resolveView(typeof body.view === "string" ? body.view : undefined);
  const sort = resolveSort(typeof body.sort === "string" ? body.sort : undefined);
  const campaignId =
    typeof body.campaignId === "string" && body.campaignId && body.campaignId !== "ALL" ? body.campaignId : null;

  try {
    const { buffer, fileName, rowCount } = await buildSourceReviewExport(format, { view, campaignId, sort });
    if (rowCount === 0) {
      return NextResponse.json({ error: "Nothing to export in this view." }, { status: 400 });
    }
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          format === "CSV"
            ? "text/csv; charset=utf-8"
            : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "X-Row-Count": String(rowCount),
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Export failed" }, { status: 500 });
  }
}

export const POST = withPermission("source-review/export", "POST", postHandler);
