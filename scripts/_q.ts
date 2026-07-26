import { buildQueriesForEngine } from "../src/services/queryBuilder";
for (const [e,g] of [["PLB_DUCT","West Bengal"],["BOREWELL_SYSTEMS","Bihar"],["HDPE_MDPE","Odisha"],["EPC_CONTRACTOR","West Bengal"],["SWR_DRAINAGE","Odisha"],["SIPHONIC_DRAINAGE","West Bengal"]] as const) {
  console.log(`\n=== ${e} / ${g} ===`);
  for (const q of buildQueriesForEngine(e,g).slice(0,4)) console.log(`  [${q.variantClass}#${q.slot}] ${q.query.slice(0,150)}`);
}
