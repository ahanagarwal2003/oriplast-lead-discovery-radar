import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { promoteDirectoryRecord } from "@/services/directoryImport";
import { withPermission } from "@/lib/routeGuard";

// POST → promote a directory record (or all UNREVIEWED records in an import) to
// Account Universe Records. No paid enrichment is spent. `id` is a record id, or
// an import id when { all: true }.
async function postHandler(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const body = await req.json().catch(() => ({}));
    if (body?.all) {
      const records = await prisma.directoryRecord.findMany({
        where: { importId: id, qualificationStatus: "UNREVIEWED", duplicateRisk: { not: "HIGH" } },
        select: { id: true },
      });
      let promoted = 0;
      for (const r of records) {
        const res = await promoteDirectoryRecord(r.id);
        if (res.ok) promoted++;
      }
      return NextResponse.json({ ok: true, promoted, considered: records.length });
    }
    const result = await promoteDirectoryRecord(id);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Promotion failed" }, { status: 500 });
  }
}

export const POST = withPermission("directories/[id]/promote", "POST", postHandler);
