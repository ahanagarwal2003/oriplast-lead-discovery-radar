import { NextResponse } from "next/server";
import { parseCsv } from "@/services/directoryImport";
import {
  fetchDataGovTenders,
  rowsToTenderNotices,
  xmlToTenderNotices,
  ingestTenderNotices,
  tenderSource,
  effectiveAcquisition,
} from "@/services/tenderPortal";
import { requirePermission } from "@/lib/session";

// POST { sourceKey, resourceId?, limit?, csv?, xml? }
//
// LIVE_API sources fetch; IMPORTED sources take a pasted CSV or XML export.
// The two are deliberately different shapes so the UI cannot present an import
// as a live sync.
export async function POST(req: Request) {
  const denied = await requirePermission("campaign:manage");
  if (denied) return denied;

  try {
    const body = await req.json();
    const sourceKey = String(body.sourceKey ?? "");
    const source = tenderSource(sourceKey);
    if (!source) return NextResponse.json({ error: `Unknown tender source '${sourceKey}'.` }, { status: 400 });

    const mode = effectiveAcquisition(source);

    if (mode === "NOT_CONFIGURED") {
      return NextResponse.json(
        { error: `${source.label} needs ${source.envVar}. Register free at ${source.homepage} and add the key to .env.` },
        { status: 400 }
      );
    }

    if (mode === "LIVE_API") {
      const resourceId = String(body.resourceId ?? "").trim();
      if (!resourceId) {
        return NextResponse.json(
          { error: "resourceId is required. Find a procurement dataset on data.gov.in and copy its resource id." },
          { status: 400 }
        );
      }
      const fetched = await fetchDataGovTenders({ resourceId, limit: Number(body.limit) || 100 });
      if (!fetched.ok) return NextResponse.json({ error: fetched.error }, { status: fetched.notConfigured ? 400 : 502 });
      const result = await ingestTenderNotices(sourceKey, fetched.notices, { acquisition: "LIVE_API" });
      return NextResponse.json({ ...result, mode, totalAvailable: fetched.total });
    }

    // IMPORTED
    const csv = typeof body.csv === "string" ? body.csv.trim() : "";
    const xml = typeof body.xml === "string" ? body.xml.trim() : "";
    if (!csv && !xml) {
      return NextResponse.json({ error: "Provide `csv` or `xml` exported from the portal." }, { status: 400 });
    }

    const notices = xml ? xmlToTenderNotices(xml) : rowsToTenderNotices(parseCsv(csv));
    if (notices.length === 0) {
      return NextResponse.json(
        { error: "No tenders found in the input. Expected columns such as Tender Reference Number, Tender Title, Bid Submission End Date." },
        { status: 400 }
      );
    }

    const result = await ingestTenderNotices(sourceKey, notices, { acquisition: "IMPORTED" });
    return NextResponse.json({ ...result, mode });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Tender sync failed" }, { status: 500 });
  }
}
