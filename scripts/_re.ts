import { prisma } from "../src/lib/prisma";
import { prequalifyResult } from "../src/services/verification";
const NEW = ["PLB_DUCT","BOREWELL_SYSTEMS","SWR_DRAINAGE","HDPE_MDPE","EPC_CONTRACTOR"];
async function m(){
  const rows = await prisma.rawSearchResult.findMany({ where:{engineType:{in:NEW}}, select:{title:true,snippet:true,url:true,engineType:true,prequalified:true} });
  let before=0, after=0; const changed:string[]=[];
  for (const r of rows) {
    if (r.prequalified) before++;
    const v = prequalifyResult({ title:r.title, snippet:r.snippet, url:r.url, engineType:r.engineType! });
    const ok = v.disposition === "PREQUALIFIED";
    if (ok) after++;
    if (ok !== r.prequalified) changed.push(`${ok?"+":"-"} ${r.title.slice(0,52)}  [${v.reasons[0]?.slice(0,60)}]`);
  }
  console.log(`prequalified before: ${before}/${rows.length}   after: ${after}/${rows.length}`);
  console.log("\nchanges:"); for (const c of changed) console.log("  "+c);
}
m().finally(()=>prisma.$disconnect());
