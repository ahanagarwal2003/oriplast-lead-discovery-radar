// Industry-code helpers: crosswalk resolution across classification systems and
// recomputing an Account's structural fit from its mapped industry codes.

import { prisma } from "@/lib/prisma";
import type { IndustrySystem } from "@/lib/constants";
import { scoreAccountFit, type AccountFitInputs } from "./accountFit";

// Resolve every code in `targetSystem` linked (directly or reverse) to `codeId`
// via the crosswalk graph. One hop — sufficient for NIC2025↔NIC2008↔ISIC↔NAICS↔SIC.
export async function crosswalk(codeId: string, targetSystem: IndustrySystem) {
  const edges = await prisma.industryCrosswalk.findMany({
    where: { OR: [{ fromCodeId: codeId }, { toCodeId: codeId }] },
    include: { fromCode: true, toCode: true },
  });
  const out: { code: (typeof edges)[number]["toCode"]; relationType: string; confidence: number }[] = [];
  for (const e of edges) {
    const other = e.fromCodeId === codeId ? e.toCode : e.fromCode;
    if (other.system === targetSystem) out.push({ code: other, relationType: e.relationType, confidence: e.confidence });
  }
  return out;
}

// Best ProductIndustryFit.fitScore across an Account's mapped industry codes.
export async function bestIndustryFitForAccount(companyId: string): Promise<{ best: number | null; codeCount: number }> {
  const links = await prisma.accountIndustryCode.findMany({
    where: { companyId },
    include: { industryCode: { include: { productFits: true } } },
  });
  let best: number | null = null;
  for (const l of links) {
    for (const pf of l.industryCode.productFits) {
      if (best == null || pf.fitScore > best) best = pf.fitScore;
    }
  }
  return { best, codeCount: links.length };
}

// Recompute and persist an Account's structural fit score + band + breakdown.
export async function recomputeAccountFit(companyId: string) {
  const company = await prisma.company.findUniqueOrThrow({ where: { id: companyId } });
  const { best, codeCount } = await bestIndustryFitForAccount(companyId);

  const inputs: AccountFitInputs = {
    bestIndustryFitScore: best,
    industryCodeCount: codeCount,
    country: company.country,
    state: company.state,
    leadType: company.country && company.country.toLowerCase() !== "india" ? "EXPORT" : "DOMESTIC",
    employeeBand: company.employeeBand,
    yearsOperating: company.yearsOperating,
    branchCount: company.branchCount,
    productsCarried: company.productsCarried ? (JSON.parse(company.productsCarried) as string[]) : null,
    brandsCarried: company.brandsCarried ? (JSON.parse(company.brandsCarried) as string[]) : null,
  };
  const fit = scoreAccountFit(inputs);

  await prisma.company.update({
    where: { id: companyId },
    data: {
      fitScore: fit.total,
      fitBand: fit.band,
      fitBreakdown: JSON.stringify({ subcomponents: fit.subcomponents, reasons: fit.reasons }),
      fitScoredAt: new Date(),
    },
  });
  return fit;
}
