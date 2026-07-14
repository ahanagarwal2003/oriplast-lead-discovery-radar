// Lookalike scoring (v3, Phase 7). Builds an aggregate profile from seed
// accounts (best customers / repeat dealers / successful project or export
// accounts uploaded as LookalikeSeedAccount) and ranks the account universe by
// similarity — a compliant way to expand toward accounts that resemble winners.

import { prisma } from "@/lib/prisma";
import { matchOriPlastCategories } from "./accountFit";

export interface SeedProfile {
  products: Set<string>;
  geographies: Set<string>;
  accountTypes: Set<string>;
  seedCount: number;
}

export function buildSeedProfile(seeds: { products: string | null; geography: string | null; accountType: string | null }[]): SeedProfile {
  const products = new Set<string>();
  const geographies = new Set<string>();
  const accountTypes = new Set<string>();
  for (const s of seeds) {
    const raw: string[] = s.products ? JSON.parse(s.products) : [];
    for (const c of matchOriPlastCategories(raw)) products.add(c);
    if (s.geography) geographies.add(s.geography.toLowerCase());
    if (s.accountType) accountTypes.add(s.accountType);
  }
  return { products, geographies, accountTypes, seedCount: seeds.length };
}

export interface LookalikeCandidate {
  products: string[];
  geography: string | null;
  accountType: string | null;
  fitScore: number;
}

// Similarity 0–100: product overlap (Jaccard /50) + geography (/25) + account
// type (/15) + structural fit bonus (/10).
export function scoreLookalike(candidate: LookalikeCandidate, profile: SeedProfile): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  const candProducts = new Set(matchOriPlastCategories(candidate.products));
  let inter = 0;
  for (const p of candProducts) if (profile.products.has(p)) inter++;
  const union = new Set([...candProducts, ...profile.products]).size;
  const jaccard = union ? inter / union : 0;
  const productPts = Math.round(50 * jaccard);
  if (productPts) reasons.push(`${inter} shared product line(s)`);

  const geoPts = candidate.geography && profile.geographies.has(candidate.geography.toLowerCase()) ? 25 : 0;
  if (geoPts) reasons.push(`geography match (${candidate.geography})`);

  const typePts = candidate.accountType && profile.accountTypes.has(candidate.accountType) ? 15 : 0;
  if (typePts) reasons.push(`account type ${candidate.accountType}`);

  const fitPts = Math.round(10 * (Math.max(0, Math.min(100, candidate.fitScore)) / 100));

  const score = Math.min(100, productPts + geoPts + typePts + fitPts);
  return { score, reasons };
}

// Rank the account universe against the seed profile. Excludes accounts already
// exported (won) — those are seeds, not targets.
export async function findLookalikes(limit = 50): Promise<{ profile: SeedProfile; ranked: { id: string; name: string; score: number; reasons: string[]; fitScore: number }[] }> {
  const seeds = await prisma.lookalikeSeedAccount.findMany({ select: { products: true, geography: true, accountType: true } });
  const profile = buildSeedProfile(seeds);
  if (!profile.seedCount) return { profile, ranked: [] };

  const candidates = await prisma.company.findMany({
    where: { lifecycleStage: { notIn: ["EXPORTED", "REJECTED"] } },
    select: { id: true, name: true, state: true, country: true, accountType: true, fitScore: true, productsCarried: true },
    take: 1000,
  });

  const ranked = candidates
    .map((c) => {
      const products: string[] = c.productsCarried ? JSON.parse(c.productsCarried) : [];
      const { score, reasons } = scoreLookalike({ products, geography: c.state ?? c.country, accountType: c.accountType, fitScore: c.fitScore }, profile);
      return { id: c.id, name: c.name, score, reasons, fitScore: c.fitScore };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return { profile, ranked };
}
