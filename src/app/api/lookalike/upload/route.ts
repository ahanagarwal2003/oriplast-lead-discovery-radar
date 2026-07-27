import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withPermission } from "@/lib/routeGuard";

// Lookalike seed upload (stub per spec): accepts pasted CSV rows
// (name,domain,geography,products,accountType,notes) and stores them for
// future lookalike campaign generation. No matching logic in v1.
async function postHandler(req: Request) {
  try {
    const body = await req.json();
    const csv = String(body.csv ?? "").trim();
    if (!csv) return NextResponse.json({ error: "csv is required" }, { status: 400 });

    const lines = csv.split(/\r?\n/).filter((l) => l.trim());
    const first = lines[0]?.toLowerCase() ?? "";
    const hasHeader = first.includes("name") && (first.includes("domain") || first.includes("geograph"));
    const rows = hasHeader ? lines.slice(1) : lines;

    let created = 0;
    for (const line of rows.slice(0, 500)) {
      const [name, domain, geography, products, accountType, notes] = line.split(",").map((c) => c.trim());
      if (!name) continue;
      await prisma.lookalikeSeedAccount.create({
        data: {
          name: name.slice(0, 160),
          domain: domain || null,
          geography: geography || null,
          products: products ? JSON.stringify(products.split(/[;|]/).map((p) => p.trim()).filter(Boolean)) : null,
          accountType: accountType || null,
          notes: notes || null,
        },
      });
      created++;
    }
    return NextResponse.json({ created });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export const POST = withPermission("lookalike/upload", "POST", postHandler);
