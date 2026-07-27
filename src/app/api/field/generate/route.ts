import { NextResponse } from "next/server";
import { generateFieldCampaign } from "@/services/fieldPlanning";
import { FIELD_CLUSTER_TYPES, type FieldClusterType } from "@/lib/constants";
import { withPermission } from "@/lib/routeGuard";

// POST { geography, clusterType, product?, owner? } → build a ranked field
// canvassing plan (cluster score + visit cards) for a geography.
async function postHandler(req: Request) {
  try {
    const body = await req.json();
    const geography = String(body.geography ?? "").trim();
    const clusterType = String(body.clusterType ?? "");
    if (!geography) return NextResponse.json({ error: "Geography is required." }, { status: 400 });
    if (!(FIELD_CLUSTER_TYPES as readonly string[]).includes(clusterType)) {
      return NextResponse.json({ error: `Unknown cluster type '${clusterType}'.` }, { status: 400 });
    }
    const result = await generateFieldCampaign({
      geography,
      clusterType: clusterType as FieldClusterType,
      product: body.product ? String(body.product) : undefined,
      owner: body.owner ? String(body.owner) : undefined,
    });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Plan generation failed" }, { status: 500 });
  }
}

export const POST = withPermission("field/generate", "POST", postHandler);
