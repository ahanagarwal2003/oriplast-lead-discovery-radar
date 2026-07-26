import { prisma } from "../src/lib/prisma";
import { assessSource } from "../src/lib/constants";
const NEW = ["PLB_DUCT","BOREWELL_SYSTEMS","SWR_DRAINAGE","HDPE_MDPE","EPC_CONTRACTOR"];
async function m(){
  console.log("total raw results:", await prisma.rawSearchResult.count());
  const byEngine = await prisma.rawSearchResult.groupBy({by:["engineType"],_count:{_all:true}});
  console.log("\nresults per engine:");
  for (const g of byEngine.sort((a,b)=>b._count._all-a._count._all))
    console.log(`  ${String(g._count._all).padStart(4)}  ${g.engineType ?? "(none)"}${NEW.includes(g.engineType??"")?"   <- new":""}`);

  const fresh = await prisma.rawSearchResult.findMany({ where:{engineType:{in:NEW}}, select:{url:true,engineType:true,title:true,prequalified:true,preScore:true,processingStatus:true} });
  const old = await prisma.rawSearchResult.findMany({ where:{engineType:{notIn:NEW}}, select:{url:true,prequalified:true} });
  const mix=(rows:{url:string}[])=>{const r:Record<string,number>={};for(const x of rows)r[assessSource(x.url).role]=(r[assessSource(x.url).role]??0)+1;return r;};
  const show=(label:string,rows:{url:string,prequalified?:boolean}[])=>{
    const r=mix(rows); const n=rows.length||1;
    console.log(`\n${label}: ${rows.length}`);
    for (const [k,v] of Object.entries(r).sort((a,b)=>b[1]-a[1]))
      console.log(`  ${String(v).padStart(4)} ${String(Math.round(v/n*1000)/10).padStart(5)}%  ${k}`);
    console.log(`  prequalified: ${rows.filter(x=>x.prequalified).length} (${Math.round(rows.filter(x=>x.prequalified).length/n*1000)/10}%)`);
  };
  show("NEW ENGINES", fresh); show("BASELINE (old generic queries)", old);
}
m().finally(()=>prisma.$disconnect());
