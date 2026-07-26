// Populate blocking keys and opportunity keys for rows created before those
// columns existed.
//
//   npx tsx scripts/backfill-keys.ts
//
// Until an account has a nameKey it is invisible to every duplicate check — the
// blocking query looks for rows sharing a key, and NULL shares nothing. Run this
// once after migrating, and it is safe to re-run (it only touches null keys).

import { backfillAccountKeys, backfillOpportunityKeys } from "../src/services/entityResolution";
import { prisma } from "../src/lib/prisma";

async function main() {
  const before = await prisma.company.count({ where: { nameKey: null } });
  console.log(`Accounts without blocking keys: ${before}`);

  const accounts = await backfillAccountKeys();
  console.log(`  backfilled ${accounts.updated} account(s)`);

  const opportunities = await backfillOpportunityKeys();
  console.log(`  backfilled ${opportunities.updated} opportunity key(s)`);

  const remaining = await prisma.company.count({ where: { nameKey: null } });
  if (remaining > 0) {
    // A name that normalises to nothing (punctuation only) legitimately has no
    // key; anything else here is worth looking at.
    console.log(`\n${remaining} account(s) still have no name key — their names normalise to an empty string.`);
  }
  console.log("\nDone.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
