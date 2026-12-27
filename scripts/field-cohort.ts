/** Run offline as the web service account with local, reviewed, non-overlapping exports. */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { observed } from "../src/outcomes.ts";
import { isoDay } from "../src/when.ts";
try {
  const [flag,...paths]=process.argv.slice(2);
  if(flag!=="--reviewed" || !paths.length || new Set(paths).size!==paths.length) throw Error();
  const rows:unknown[]=[];
  const seen=new Set<string>();
  for(const path of paths){
    const text=await readFile(path,"utf8");
    const part=JSON.parse(text);
    if(!Array.isArray(part) || part.length===0 || seen.has(text) || rows.length+part.length>10000) throw Error();
    seen.add(text);
    rows.push(...part);
  }
  const summary=observed(rows);
  if(!summary.published) throw Error();
  const folder=new URL("../data/",import.meta.url);
  await mkdir(folder,{recursive:true,mode:0o700});
  const draft=new URL("field-cohort-"+crypto.randomUUID()+".tmp",folder);
  await writeFile(draft,JSON.stringify({rows,reviewed:isoDay()}),{mode:0o600,flag:"wx",flush:true});
  await rename(draft,new URL("field-cohort.json",folder));
  console.log("Reviewed observations installed:",summary.attempts);
} catch {
  console.error("No update. Supply --reviewed and distinct consented JSON exports covering at least five participants.");
  process.exitCode=1;
}
