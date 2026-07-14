// Competitor & channel mapping (v3, Phase 6). For an account, detect the
// competing brands it carries, the Ori-Plast categories relevant to its
// industry that it does NOT yet carry (the gap), and frame a switch/complement
// pitch. Deterministic — pure functions over persisted rows.

import { prisma } from "@/lib/prisma";
import { COMPETITOR_BRANDS } from "@/lib/constants";
import { matchOriPlastCategories } from "./accountFit";

// Detect competing brands mentioned in free text or a carried-brands list.
export function detectCompetitorBrands(sources: (string | null | undefined)[]): string[] {
  const hay = sources.filter(Boolean).join(" ").toLowerCase();
  const hits = new Set<string>();
  for (const brand of COMPETITOR_BRANDS) {
    if (brand.toLowerCase() === "ori-plast") continue;
    // word-ish boundary match to avoid partials
    const re = new RegExp(`(^|[^a-z])${brand.toLowerCase().replace(/[-]/g, "\\-")}([^a-z]|$)`);
    if (re.test(hay)) hits.add(brand);
  }
  return [...hits];
}

export interface GapResult {
  carriedCategories: string[];
  relevantCategories: string[];
  missingCategories: string[];
  competitorBrands: string[];
  gapOpportunity: string;
  switchPitch: string | null;
}

// Compute the Ori-Plast gap for an account from its industry-relevant products,
// what it carries, and the competitor brands present.
export function computeGap(params: {
  relevantCategories: string[];
  productsCarried: string[];
  competitorBrands: string[];
}): GapResult {
  const carried = matchOriPlastCategories(params.productsCarried);
  const relevant = params.relevantCategories.length ? params.relevantCategories : carried;
  const missing = relevant.filter((c) => !carried.includes(c));

  const gapOpportunity = missing.length
    ? `Carries ${carried.length ? carried.join(", ") : "no mapped Ori-Plast lines"}; gap in ${missing.slice(0, 5).join(", ")}.`
    : carried.length
      ? `Already carries ${carried.length} relevant line(s); focus on conversion/share.`
      : "No product overlap mapped yet.";

  const switchPitch = params.competitorBrands.length
    ? `Convert from ${params.competitorBrands.slice(0, 3).join(", ")}: lead with ${(missing[0] ?? carried[0] ?? "CPVC pipes and fittings")}${missing.length > 1 ? ` + ${missing[1]}` : ""}.`
    : missing.length
      ? `Complementary add-on: introduce ${missing.slice(0, 2).join(" and ")}.`
      : null;

  return {
    carriedCategories: carried,
    relevantCategories: relevant,
    missingCategories: missing,
    competitorBrands: params.competitorBrands,
    gapOpportunity,
    switchPitch,
  };
}

// Ori-Plast categories relevant to an account's industry codes (via ProductIndustryFit).
export async function relevantCategoriesForAccount(companyId: string): Promise<string[]> {
  const links = await prisma.accountIndustryCode.findMany({
    where: { companyId },
    include: { industryCode: { include: { productFits: true } } },
  });
  const set = new Set<string>();
  for (const l of links) for (const pf of l.industryCode.productFits) set.add(pf.product);
  return [...set];
}

// Recompute + persist an account's competitor/gap profile.
export async function updateAccountCompetitorProfile(companyId: string, input?: { competitorBrands?: string[]; productsCarried?: string[] }): Promise<GapResult> {
  const account = await prisma.company.findUniqueOrThrow({ where: { id: companyId } });
  const productsCarried = input?.productsCarried ?? (account.productsCarried ? (JSON.parse(account.productsCarried) as string[]) : []);
  const detected = detectCompetitorBrands([...(productsCarried ?? []), account.brandsCarried, account.description]);
  const competitorBrands = Array.from(new Set([...(input?.competitorBrands ?? []), ...(account.competitorBrands ? (JSON.parse(account.competitorBrands) as string[]) : []), ...detected]));

  const relevant = await relevantCategoriesForAccount(companyId);
  const gap = computeGap({ relevantCategories: relevant, productsCarried: productsCarried ?? [], competitorBrands });

  await prisma.company.update({
    where: { id: companyId },
    data: {
      productsCarried: JSON.stringify(productsCarried ?? []),
      competitorBrands: JSON.stringify(competitorBrands),
      missingCategories: JSON.stringify(gap.missingCategories),
      gapOpportunity: gap.gapOpportunity,
      switchPitch: gap.switchPitch,
    },
  });
  return gap;
}
