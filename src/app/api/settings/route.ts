import { NextRequest, NextResponse } from "next/server";
import { getAllSettings, setSetting } from "@/lib/settings";
import { keyPresence, isMocked } from "@/lib/env";
import { requirePermission } from "@/lib/session";

export async function GET() {
  const settings = await getAllSettings();
  return NextResponse.json({
    settings,
    // presence booleans only — raw keys never leave the server
    keys: keyPresence(),
    mock: {
      TAVILY: isMocked("TAVILY"),
      FIRECRAWL: isMocked("FIRECRAWL"),
      CLAY: isMocked("CLAY"),
      APOLLO: isMocked("APOLLO"),
      NIMBLE: isMocked("NIMBLE"),
    },
  });
}

export async function PUT(req: NextRequest) {
  // Settings include the scoring thresholds and every credit cap, so a change
  // here silently reclassifies the whole pipeline or unlocks spend.
  const denied = await requirePermission("settings:manage");
  if (denied) return denied;

  const body = await req.json();
  if (typeof body !== "object" || !body) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  for (const [key, value] of Object.entries(body)) {
    if (typeof value === "string") await setSetting(key, value);
  }
  return NextResponse.json({ ok: true });
}
