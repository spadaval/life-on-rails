import { beforeAll, beforeEach, afterEach, afterAll, it, expect } from "vitest";
import { appendFile, writeFile, readFile, mkdir, rm, cp, rename, lstat, readdir } from "node:fs/promises";
import { fork, execFile } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import path from "node:path";
import type postgres from "postgres";
import { checkedDatabase, clean, fixture, topicSlug, daySlug, agent } from "./fixture.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION, ADMISSION_CONFIRMATION, FILE_RESOLUTION, topicPath } from "../../scripts/installed-topic-writer.js";
import { PageWriter } from "../../scripts/page-writer-core.js";
import { makeAdmission } from "../../scripts/topic-admission.js";
import { archiveGit as git, readSnapshot } from "../../scripts/page-archive.js";
import { captureTopicVault } from "../../scripts/installed-topic-writer.js";
import { verifyHistory } from "../../scripts/page-backup-history.js";
import { createPage, updatePage, updatePageInTransaction, readPage } from "../../src/server/memory/pages.js";
import { installPageServing } from "../../src/server/memory/pageServing.js";
import { registerPageWriter } from "../../src/server/memory/client.js";
import { getNotes } from "../../src/server/memory/notes.js";
const exec = promisify(execFile), source = process.env.LOR_TOPIC_SOURCE_URL!;
let boundEntity=false, boundIntent: string | undefined;
let db:postgres.Sql, peer:postgres.Sql, target:postgres.Sql, f:Awaited<ReturnType<typeof fixture>>, w:PageWriter;
const project="projects/observatory", draft="drafts/walks/coast";
const file=(slug:string)=>path.join(f.options.repository,topicPath("Wiki",slug));
async function select(slug=project) {
  const [p]=await db`SELECT id,slug FROM public.page WHERE slug=${slug}`;
  return [{id:p!.id as string,slug:p!.slug as string,purpose:slug===draft?"working-draft" as const:"authored-note" as const}];
}
async function inspect(id="admit-project",slug=project) { return Topic.inspectAdmission(f.options,await select(slug),id); }
async function record() { return db.begin(tx=>readSnapshot(tx)); }
beforeAll(async()=>{ db=await checkedDatabase(source); peer=await checkedDatabase(source); target=await checkedDatabase(process.env.LOR_TOPIC_TARGET_URL!); });
beforeEach(async()=>{
  boundEntity=false; boundIntent=undefined; await clean(db); await clean(target); f=await fixture(db,source,true);
  const plan=await Topic.inspect(f.options); w=await Topic.activate(f.options,plan.members,plan.pin,TOPIC_CONFIRMATION);
  await appendFile(path.join(f.options.repository,".git/info/exclude"),"/Wiki/authored/\n");
  for(const slug of [project,draft,"projects/neighbor"]) {
    await createPage(db,{slug,title:slug,body:"Fictional 雪\r\n".repeat(500),...agent});
    const [p]=await db`SELECT id FROM public.page WHERE slug=${slug}`;
    await db`UPDATE public.page SET head_version=4, updated_at='2026-01-02T04:05:06.654321Z' WHERE id=${p!.id}`;
    await db`INSERT INTO public.page_version(page_id,version,title,body,via,source_ref,note,created_at)
      SELECT id,4,title,body,'agent','fictional-origin','','2026-01-02T04:05:06.654321Z' FROM public.page WHERE id=${p!.id}`;
  }
});
afterEach(async()=>{ await w?.close(); await f?.close(); await clean(db); await clean(target); if(boundIntent) await db`DELETE FROM intent WHERE id=${boundIntent}`; if(boundEntity) await db`DELETE FROM entity WHERE id='00000000-0000-4000-8000-000000009999' AND name='Fictional admission binding'`; });
afterAll(async()=>{ await db?.end(); await peer?.end(); await target?.end(); });
it("adds disjoint reviewed lists without an edit and preserves journal, a topic session, a separate draft and dirty index",async()=>{
  await Topic.importReviewed(f.options,await Topic.reviewFile(f.options,topicSlug),"original-topic-receipt");
  await w.beginSession(topicSlug,4,"original-session"); await writeFile(file(topicSlug),"Original unpublished topic draft\r\n");
  await f.dated.beginSession(daySlug,4,"journal-session");
  const journal=path.join(f.options.repository,"Journal",daySlug+".md"); await writeFile(journal,"Journal draft\r\n");
  await writeFile(path.join(f.options.repository,"unrelated.md"),"Unrelated staged work");
  await git(f.options.repository+"/.git",["--work-tree="+f.options.repository,"add","unrelated.md"]);
  const index=await readFile(f.options.repository+"/.git/index"),before=await record(),journalMarker=await readFile(f.options.repository+"/.git/lor-dated-writer.json");
  const approval=await inspect(), result=await Topic.approveAdmission(f.options,approval,ADMISSION_CONFIRMATION);
  expect(await record()).toEqual(before);
  expect(await Topic.resumeAdmission(f.options,approval)).toEqual(result);
  expect(await Topic.approveAdmission(f.options,approval,ADMISSION_CONFIRMATION)).toEqual(result);
  await expect(Topic.resumeAdmission(f.options,{...approval,operationId:"changed"})).rejects.toThrow();
  const second=await inspect("admit-draft",draft); await Topic.approveAdmission(f.options,second,ADMISSION_CONFIRMATION);
  // A late receipt still describes A even when B has grown the installation.
  expect(await Topic.resumeAdmission(f.options,approval)).toEqual(result);
  expect(await Topic.approveAdmission(f.options,approval,ADMISSION_CONFIRMATION)).toEqual(result);
  expect(await record()).toEqual(before);
  expect(await readFile(file(project),"utf8")).toBe(before.pages.find(p=>p.slug===project)!.body);
  expect(await readFile(file(topicSlug),"utf8")).toBe("Original unpublished topic draft\r\n");
  expect(await readFile(journal,"utf8")).toBe("Journal draft\r\n");
  expect(await readFile(f.options.repository+"/.git/lor-dated-writer.json")).toEqual(journalMarker);
  expect(await readFile(f.options.repository+"/.git/index")).toEqual(index);
  const opened=await Topic.open(f.options);
  try {
    expect((await opened.status()).sessions).toHaveLength(1);
    const page=await opened.read(tx=>readPage(tx,draft)); expect(page.body).toBe(before.pages.find(p=>p.slug===draft)!.body);
    await opened.beginSession(draft,4,"draft-session"); await opened.endSession(draft,"draft-session");
    await opened.beginSession(draft,4,"draft-import"); await writeFile(file(draft),"Reviewed nested draft 雪\r\n");
    const review=await Topic.reviewFile(f.options,draft); await Topic.importReviewed(f.options,review,"nested-import");
    await expect(Topic.importReviewed(f.options,review,"nested-import")).rejects.toMatchObject({code:"already-published"});
    expect((await Topic.filesStatus(f.options)).notes.find(n=>n.slug===draft)?.status).toBe("clean");
  } finally { await opened.close(); }
  const capture=await captureTopicVault(f.options),[control]=await db`SELECT * FROM lor_topic_writer.control`,[e]=await db`SELECT evidence FROM lor_topic_writer.admission`;
  expect(capture.manifest.receipts.some((r:{id:string})=>r.id==="original-topic-receipt")).toBe(true);
  await verifyHistory(f.options.repository,"Wiki",capture,control as never,true,e!.evidence);
  const neighbor="projects/neighbor", body="Neighbor stays an ordinary SQL page";
  await peer.begin(tx=>updatePageInTransaction(tx,{slug:neighbor,base:4,body,...agent}));
  expect((await peer`SELECT body FROM public.page WHERE slug=${neighbor}`)[0]?.body).toBe(body);
  expect((await peer`SELECT 1 FROM lor_topic_writer.member WHERE slug=${neighbor}`)).toHaveLength(0);
});
it("leaves a pending journal alone during inspection and approval",async()=>{
  const approval=await inspect();
  const { DatedWriter }=await import("../../scripts/dated-writer.js");
  const writer=await DatedWriter.open({...f.datedOptions,boundary:async point=>{
    if (point==="after-journal") throw Error("interrupted journal");
  }});
  try {
    await expect(writer.update({slug:daySlug,base:4,body:"Interrupted journal save",...agent},"pending-journal"))
      .rejects.toMatchObject({code:"publication-pending"});
  } finally { await writer.close(); }
  const repo=f.options.repository;
  const saved=async()=>({
    journal:await readFile(path.join(repo,".git/lor-dated-writer.json"),"utf8"),
    ref:await git(repo+"/.git",["rev-parse","refs/lor/dated-pages"]),
    file:await readFile(path.join(repo,"Journal",daySlug+".md"),"utf8"),
    sql:await record(),
  });
  const before=await saved();
  expect(JSON.parse(before.journal).heads).toHaveLength(2);
  await expect(inspect()).rejects.toThrow();
  await expect(Topic.approveAdmission(f.options,approval,ADMISSION_CONFIRMATION)).rejects.toThrow();
  expect(await saved()).toEqual(before);
  expect((await db`SELECT format FROM lor_topic_writer.control`)[0]?.format).toBe(2);
});
it("invalidates a reviewed history after a competing default-isolation save and reserves neither page",async()=>{
  const approval=await inspect();
  await updatePage(peer,{slug:project,base:4,body:"Earlier ordinary save",...agent});
  await expect(Topic.approveAdmission(f.options,approval,ADMISSION_CONFIRMATION)).rejects.toThrow();
  expect((await db`SELECT format FROM lor_topic_writer.control`)[0]!.format).toBe(2);
  expect((await db`SELECT * FROM lor_topic_writer.member WHERE slug=${project}`)).toHaveLength(0);
});
it.each(["in_digest","intent_id","entity_id","missing","occupied","symlink","exclusion","index"])("rejects a changed or unsafe %s input before reservation",async kind=>{
  const approval=await inspect();
  if(kind==="in_digest") await db`UPDATE public.page SET in_digest=true WHERE slug=${project}`;
  if(kind==="intent_id") {
    const [intent]=await db<{id:string}[]>`INSERT INTO intent (id,type,title) VALUES (gen_random_uuid(),'project','Fictional admission binding') RETURNING id`;
    boundIntent=intent!.id;
    await db`UPDATE public.page SET intent_id=${boundIntent} WHERE slug=${project}`;
  }
  if(kind==="entity_id") {
    const id="00000000-0000-4000-8000-000000009999";
    await db`INSERT INTO entity(id,kind,name) VALUES (${id},'person','Fictional admission binding')`; boundEntity=true;
    await db`UPDATE public.page SET entity_id=${id} WHERE slug=${project}`;
  }
  if(kind==="missing") await db`DELETE FROM public.page_version WHERE page_id=${approval.additions[0]!.id}`;
  if(kind==="occupied" || kind==="index") { await mkdir(path.dirname(file(project)),{recursive:true}); await writeFile(file(project),"Occupied");
    if(kind==="index") await git(f.options.repository+"/.git",["--work-tree="+f.options.repository,"add","-f",topicPath("Wiki",project)]); }
  if(kind==="symlink") { const {symlink}=await import("node:fs/promises"); await symlink(f.root,path.join(f.options.repository,"Wiki/authored")); }
  if(kind==="exclusion") await writeFile(f.options.repository+"/.git/info/exclude","/Wiki/topics/\n");
  await expect(Topic.approveAdmission(f.options,approval,ADMISSION_CONFIRMATION)).rejects.toThrow();
  expect((await db`SELECT format FROM lor_topic_writer.control`)[0]!.format).toBe(2);
});
it("drains a pre-existing repeatable-read snapshot before allowing reservation",async()=>{
  const approval=await inspect(); let ready!:()=>void,release!:()=>void;
  const held=new Promise<void>(resolve=>release=resolve),started=new Promise<void>(resolve=>ready=resolve);
  const old=peer.begin("isolation level repeatable read",async tx=>{ await tx`SELECT * FROM public.page WHERE slug=${project}`; ready(); await held; });
  await started;
  try { await expect(Topic.approveAdmission(f.options,approval,ADMISSION_CONFIRMATION)).rejects.toThrow("drain all older transactions"); }
  finally { release(); await old; }
  await Topic.approveAdmission(f.options,approval,ADMISSION_CONFIRMATION);
});
it("cancels only a pristine reservation, keeps format 3 and rejects stale resume and changed retry",async()=>{
  const approval=await inspect();
  await expect(Topic.approveAdmission({...f.options,boundary:async p=>{if(p==="after-reservation") throw Error("stopped");}},approval,ADMISSION_CONFIRMATION)).rejects.toThrow("stopped");
  await expect(updatePage(peer,{slug:project,base:4,body:"Blocked competing save",...agent})).rejects.toThrow();
  await expect(peer`UPDATE public.page SET slug='notes/renamed' WHERE id=${approval.additions[0]!.id}`).rejects.toMatchObject({code:"55000"});
  await expect(peer`INSERT INTO public.page(id,slug,title,body,head_version) VALUES ('00000000-0000-4000-8000-000000001111',${project},'Collision','Body',1)`).rejects.toMatchObject({code:"55000"});
  await expect(peer`UPDATE public.page_version SET body='changed' WHERE page_id=${approval.additions[0]!.id}`).rejects.toMatchObject({code:"55000"});
  await Topic.cancelAdmission(f.options,approval);
  expect((await Topic.admissionStatus(f.options)).format).toBe(3);
  await expect(Topic.resumeAdmission(f.options,approval)).rejects.toThrow();
  await expect(Topic.approveAdmission(f.options,approval,ADMISSION_CONFIRMATION)).rejects.toThrow();
  await peer`UPDATE public.page SET body=body WHERE slug=${project}`;
  const again=await inspect("fresh-approval"); await Topic.approveAdmission(f.options,again,ADMISSION_CONFIRMATION);
});
it.each(["before-reservation","after-reservation","before-ref","after-journal","after-ref","after-prepare","before-displace","after-displace","before-link","after-link","after-unlink","after-file-state","after-files","after-projection","after-commit"])("recovers in a fresh process after %s without ordinary observation advancing admission",async point=>{
  const approval=await inspect(),approvalFile=path.join(f.root,"approval.json"); await writeFile(approvalFile,JSON.stringify(approval));
  const child=fork(path.resolve("tests/installed-topic-writer/admission-worker.ts"),[],{execArgv:["--import",import.meta.resolve("tsx")],
    env:{...process.env,LOR_ADMISSION_REPOSITORY:f.options.repository,LOR_ADMISSION_APPROVAL:approvalFile,LOR_ADMISSION_POINT:point,LOR_ADMISSION_RACE:["before-displace","after-displace"].includes(point)?"1":"0"},stdio:["ignore","pipe","pipe","ipc"]});
  const outcome=await Promise.race([once(child,"message"),once(child,"exit").then(([code])=>{throw Error("worker exited "+code);})]); expect(outcome[0]).toEqual({point});
  child.kill("SIGKILL"); await once(child,"exit");
  const status=await Topic.admissionStatus(f.options);
  if(point==="before-reservation") { expect(status.format).toBe(2); await Topic.approveAdmission(f.options,approval,ADMISSION_CONFIRMATION); }
  else if(point!=="after-commit") {
    const marker=await readFile(f.options.repository+"/.git/lor-topic-writer.json");
    await expect(Topic.open(f.options)).rejects.toThrow(); await expect(Topic.filesStatus(f.options)).rejects.toThrow();
    expect(await readFile(f.options.repository+"/.git/lor-topic-writer.json")).toEqual(marker);
    if(["after-journal","after-ref","after-files","after-projection"].includes(point)) await expect(Topic.cancelAdmission(f.options,approval)).rejects.toThrow();
    if(["before-displace","after-displace"].includes(point)) {
      await expect(Topic.resumeAdmission(f.options,approval)).rejects.toThrow();
      const recovery=await Topic.admissionFilesStatus(f.options,approval);
      await Topic.resolveAdmissionFiles(f.options,approval,recovery.observed,FILE_RESOLUTION);
    }
    await exec(process.execPath,["--import",import.meta.resolve("tsx"),path.resolve("scripts/topic-pages.ts"),"resume-admission","--database-url",source,"--repository",f.options.repository,"--prefix","Wiki","--approval",approvalFile],{env:process.env,cwd:f.root});
  }
  expect((await Topic.admissionStatus(f.options)).evidence?.pending).toBeNull();
  const opened=await Topic.open(f.options); await opened.close();
  expect(await readFile(file(project),"utf8")).toBe(approval.snapshot.pages[0]!.body);
});
it("resumes only the reserved admission while its journal sibling is offline",async()=>{
  const approval=await inspect();
  await expect(Topic.approveAdmission({...f.options,boundary:async p=>{if(p==="after-reservation") throw Error("stopped");}},approval,ADMISSION_CONFIRMATION)).rejects.toThrow();
  const journalMarker=f.options.repository+"/.git/lor-dated-writer.json", bytes=await readFile(journalMarker);
  await rm(journalMarker);
  try { await Topic.resumeAdmission(f.options,approval); } finally {await writeFile(journalMarker,bytes);}
  await f.dated.update({slug:daySlug,base:4,body:"Independent journal edit",...agent},"journal-independent");
});
it("retains raced files, refuses cancellation after preparation and resolves only the exact observed draft",async()=>{
  const approval=await inspect(); let raced=false;
  await expect(Topic.approveAdmission({...f.options,fileBoundary:async point=>{
    if(point==="before-link"&&!raced) {raced=true;await writeFile(file(project),"Raced external draft 雪\r\n");}
  }},approval,ADMISSION_CONFIRMATION)).rejects.toThrow();
  await expect(Topic.cancelAdmission(f.options,approval)).rejects.toThrow();
  // First resume captures the raced destination and then refuses it until explicitly reviewed.
  await expect(Topic.resumeAdmission(f.options,approval)).rejects.toThrow();
  const observed=await Topic.admissionFilesStatus(f.options,approval);
  expect(observed.recovery.some(r=>r.body==="Raced external draft 雪\r\n")).toBe(true);
  await expect(Topic.resolveAdmissionFiles(f.options,approval,"0".repeat(64),FILE_RESOLUTION)).rejects.toThrow();
  await Topic.resolveAdmissionFiles(f.options,approval,observed.observed,FILE_RESOLUTION);
  await Topic.resumeAdmission(f.options,approval);
  expect((await Topic.filesStatus(f.options)).recovery.some(r=>r.body==="Raced external draft 雪\r\n")).toBe(true);
});
it.each(["pending","settled","cancelled"])("handles pending, settled and cancelled admission evidence: %s",async state=>{
  const settings={DATABASE_URL:source,LOR_TOPIC_MODE:"git",LOR_TOPIC_REPOSITORY:f.options.repository,LOR_TOPIC_PREFIX:"Wiki",
    LOR_DATED_MODE:"git",LOR_DATED_REPOSITORY:f.options.repository,LOR_DATED_PREFIX:"Journal"} as const;
  // Exercise both commands with the same valid configuration on each side of the upgrade.
  const options={cwd:f.root,env:{...process.env,...settings,HOME:f.root,LOR_TEST_DATABASE_URL:source}};
  const config=path.join(f.root,"topic-test.json");
  await writeFile(config,JSON.stringify({synthetic:true,...settings}),{mode:0o600,flag:"wx"});
  const author=()=>exec(process.execPath,[path.resolve("scripts/lor-topic.mjs"),"--test-config",config,"status"],options);
  const capture=()=>exec("bash",[path.resolve("scripts/backup-postgres.sh")],options);
  expect((await author()).stdout).toContain(topicSlug+"\tbase=");
  expect((await capture()).stdout).toContain("backup ok: matched set");
  const out=path.join(f.root,".local/share/life-on-rails/backup");
  const [set]=await readdir(out);
  expect(set).toMatch(/\.pages$/);
  const complete=path.join(out,set!,"COMPLETE.json"), before=await readFile(complete);
  for(let n=0;n<8;n++) await writeFile(path.join(out,`lor-20260101T00000${n}.dump`),"old dump");
  const entries=(await readdir(out)).sort();
  const approval=await inspect();
  if(state==="settled") await Topic.approveAdmission(f.options,approval,ADMISSION_CONFIRMATION);
  else { await expect(Topic.approveAdmission({...f.options,boundary:async p=>{if(p==="after-reservation") throw Error("stopped");}},approval,ADMISSION_CONFIRMATION)).rejects.toThrow();
    if(state==="cancelled") await Topic.cancelAdmission(f.options,approval); }
  const serving=installPageServing(db,settings);
  try {
    if(state==="pending") {
      await expect(readPage(db,project)).rejects.toMatchObject({code:"topic-writer-unavailable"});
      expect(await getNotes(db,{slug:project})).toMatchObject({page:null});
      await expect(serving.writer.notesScope!.read(async tx=>readPage(tx,project),{topics:true,dated:false})).rejects.toMatchObject({code:"topic-writer-unavailable"});
    } else {
      expect((await readPage(db,project)).version).toBe(4);
      expect((await getNotes(db,{slug:project})).page).toMatchObject({
        destination:state==="settled"?"Wiki/authored/projects/observatory.md":null,
        fileCommand:state==="settled"?"lor-topic review projects/observatory":null,
      });
    }
    expect((await readPage(db,"projects/neighbor")).version).toBe(4);
    expect((await readPage(db,daySlug)).version).toBe(4);
  } finally {await serving.close();}
  const unregister=registerPageWriter(db,{read:reader=>db.begin(reader) as never,update:async()=>{throw Error("old bypass");}},[project]);
  try { await expect(readPage(db,project)).rejects.toMatchObject({code:"installed-topic-serving-unavailable"}); }
  finally {unregister();}
  if(state==="pending") await expect(author()).rejects.toMatchObject({code:1,stderr:expect.stringContaining("admission is pending")});
  else expect((await author()).stdout).toContain(topicSlug+"\tbase=");
  if(state==="pending") {
    await expect(capture()).rejects.toMatchObject({code:1,stderr:expect.stringContaining("backup refused")});
    expect((await readdir(out)).sort()).toEqual(entries);
  } else {
    expect((await capture()).stdout).toContain("backup ok: matched set");
    const after=(await readdir(out)).sort();
    expect(entries.every(name=>after.includes(name))).toBe(true);
    const [added]=after.filter(name=>!entries.includes(name));
    expect(after.length).toBe(entries.length+1);
    expect(JSON.parse(await readFile(path.join(out,added!,"COMPLETE.json"),"utf8")).format).toBe("lor-page-backup-2");
  }
  expect(await readFile(complete)).toEqual(before);
});
it("rebuilds completed admissions on a new copy, repairs guards and reverses the whole group without replaying newer SQL",async()=>{
  const approval=await inspect(); await Topic.approveAdmission(f.options,approval,ADMISSION_CONFIRMATION);
  const status=await Topic.admissionStatus(f.options),repository=path.join(f.root,"restored"); await cp(f.options.repository,repository,{recursive:true});
  const { DatedWriter, DATED_CONFIRMATION }=await import("../../scripts/dated-writer.js");
  const { createDatedFiles }=await import("../../scripts/dated-files.js");
  const targetUrl=process.env.LOR_TOPIC_TARGET_URL!, datedBaseline=(await f.dated.status()).baseline!;
  const dates=await DatedWriter.rebuild({databaseUrl:targetUrl,repository,prefix:"Journal",files:createDatedFiles({repository,prefix:"Journal"})},datedBaseline,DATED_CONFIRMATION);
  await dates.close();
  const rebuilt=await Topic.rebuild({databaseUrl:targetUrl,repository,prefix:"Wiki"},status.baseline!,TOPIC_CONFIRMATION,{databaseUrl:source,repository:f.options.repository});
  try { await rebuilt.ensureFresh(); expect((await rebuilt.status()).members.some(p=>p.slug===project)).toBe(true); }
  finally {await rebuilt.close();}
  expect((await Topic.admissionStatus({databaseUrl:targetUrl,repository,prefix:"Wiki"})).format).toBe(3);
  const opened=await Topic.open(f.options);
  try {
    await opened.reverse();
    const {updatePageInTransaction}=await import("../../src/server/memory/pages.js");
    await peer.begin(tx=>updatePageInTransaction(tx,{slug:project,base:4,body:"Newer SQL after reversal",...agent}));
    await expect(opened.ensureFresh()).rejects.toThrow();
  } finally {await opened.close();}
  const markerFile=f.options.repository+"/.git/lor-topic-writer.json",markerBytes=await readFile(markerFile,"utf8"),marker=JSON.parse(markerBytes);
  await writeFile(markerFile,JSON.stringify({...marker,heads:[approval.parent,marker.heads[0]]}));
  await expect(Topic.removeGuards(f.options,TOPIC_CONFIRMATION)).rejects.toThrow("inactive publication");
  await expect(Topic.restoreGuards(f.options,TOPIC_CONFIRMATION)).rejects.toThrow("inactive publication");
  await writeFile(markerFile,markerBytes);
  await Topic.removeGuards(f.options,TOPIC_CONFIRMATION);
  await Topic.restoreGuards(f.options,TOPIC_CONFIRMATION);
  await Topic.removeGuards(f.options,TOPIC_CONFIRMATION);
  expect((await Topic.admissionStatus(f.options)).evidence?.records).toHaveLength(1);
  expect((await db`SELECT body FROM public.page WHERE slug=${project}`)[0]!.body).toBe("Newer SQL after reversal");
  await f.dated.update({slug:daySlug,base:4,body:"Journal after reversal",...agent},"journal-after-reversal");
});

it.each(["member","row","digest","constraint","guards"])("refuses damaged %s evidence without healing it",async damage=>{
  await Topic.approveAdmission(f.options,await inspect(),ADMISSION_CONFIRMATION);
  if(damage==="member") await db`DELETE FROM lor_topic_writer.member WHERE slug=${project}`;
  if(damage==="row") await db`DELETE FROM lor_topic_writer.admission`;
  if(damage==="digest") await db`UPDATE lor_topic_writer.control SET admission_digest=repeat('0',64)`;
  if(damage==="constraint") await db`ALTER TABLE lor_topic_writer.control DROP CONSTRAINT control_format_check`;
  if(damage==="guards") await db`ALTER TABLE public.page DISABLE TRIGGER lor_topic_guard`;
  const marker=await readFile(f.options.repository+"/.git/lor-topic-writer.json");
  await expect(Topic.open(f.options)).rejects.toThrow();
  if(damage!=="guards") await expect(Topic.restoreGuards(f.options,TOPIC_CONFIRMATION)).rejects.toThrow();
  expect(await readFile(f.options.repository+"/.git/lor-topic-writer.json")).toEqual(marker);
});

it("rejects a self-consistent forged admission without its independent SQL approval",async()=>{
  const approval=await inspect(),result=await Topic.approveAdmission(f.options,approval,ADMISSION_CONFIRMATION);
  const {WriterGit}=await import("../../scripts/writer-git.js"), repo=f.options.repository+"/.git",store=new WriterGit(repo);
  const files=await store.files(result.revision),manifest=JSON.parse(files.get(".lor/manifest.json")!);
  const {pin,...inputs}=approval;
  manifest.admission=makeAdmission({...inputs,additions:approval.additions.map(p=>({...p,purpose:"working-draft"}))});
  files.set(".lor/manifest.json",JSON.stringify(manifest));
  const forged=(await git(repo,["commit-tree",await store.tree(files),"-p",approval.parent],"Fictional altered admission\n")).toString().trim();
  await git(repo,["update-ref","refs/lor/topic-pages",forged,result.revision]);
  const markerFile=repo+"/lor-topic-writer.json",marker=JSON.parse(await readFile(markerFile,"utf8"));
  await writeFile(markerFile,JSON.stringify({...marker,heads:[forged]}));
  const stateFile=repo+"/lor-topic-files/state.json",state=JSON.parse(await readFile(stateFile,"utf8"));
  await writeFile(stateFile,JSON.stringify({...state,revision:forged}));
  await db`UPDATE lor_topic_writer.control SET projected=${forged}`;
  await expect(Topic.open(f.options)).rejects.toThrow("independent SQL authority");
  const capture=await captureTopicVault(f.options),[control]=await db`SELECT * FROM lor_topic_writer.control`,[e]=await db`SELECT evidence FROM lor_topic_writer.admission`;
  await expect(verifyHistory(f.options.repository,"Wiki",capture,control as never,true,e!.evidence)).rejects.toThrow("independent admission authority");
});
it("retains both exclusions after cancellation and captures unrecognized files and empty directories",async()=>{
  const approval=await inspect();
  await expect(Topic.approveAdmission({...f.options,boundary:async p=>{if(p==="after-reservation") throw Error("stopped");}},approval,ADMISSION_CONFIRMATION)).rejects.toThrow();
  await Topic.cancelAdmission(f.options,approval);
  const exclude=f.options.repository+"/.git/info/exclude",rules=await readFile(exclude,"utf8");
  await writeFile(exclude,rules.replace("/Wiki/authored/\n",""));
  await expect(Topic.open(f.options)).rejects.toThrow("exclusions"); await writeFile(exclude,rules);
  const directory=f.options.repository+"/Wiki/authored/unrecognized/empty";
  await mkdir(directory,{recursive:true}); await writeFile(path.dirname(directory)+"/saved.txt","Unrecognized saved file\r\n");
  const capture=await captureTopicVault({...f.options,expanded:true});
  expect(capture.directories).toContain("Wiki/authored/unrecognized/empty");
  expect(capture.files.get("Wiki/authored/unrecognized/saved.txt")?.toString()).toBe("Unrecognized saved file\r\n");
});
it("blocks a competing default-isolation SQL save until the reservation commits, then refuses it",async()=>{
  const approval=await inspect(),[backend]=await peer`SELECT pg_backend_pid() AS pid`;
  let competing:Promise<{saved?:boolean;code?:string}>|undefined;
  await Topic.approveAdmission({...f.options,boundary:async(point,tx)=>{
    if(point!=="before-reservation") return;
    competing=peer`UPDATE public.page SET body='Competing default-isolation save' WHERE slug=${project}`
      .then(()=>({saved:true}),error=>({code:error.code}));
    // Synchronize on the actual PostgreSQL table lock, rather than a delay.
    const deadline=Date.now()+5000;
    while(Date.now()<deadline) {
      const [state]=await tx!`SELECT cardinality(pg_blocking_pids(${backend!.pid})) > 0 AS blocked`;
      if(state!.blocked) return;
    }
    throw Error("competing writer did not reach the held table lock");
  }},approval,ADMISSION_CONFIRMATION);
  expect(await competing).toEqual({code:"55000"});
  expect((await record()).pages.find(p=>p.slug===project)!.body).toBe(approval.snapshot.pages[0]!.body);
});

it("keeps a legacy topic capture inside its original tree",async()=>{
  const directory=f.options.repository+"/Wiki/authored/unselected";
  await mkdir(directory,{recursive:true}); await writeFile(directory+"/private.txt","Not part of this legacy publisher");
  const capture=await captureTopicVault(f.options);
  expect([...capture.files.keys()].some(p=>p.startsWith("Wiki/authored/"))).toBe(false);
  expect(capture.directories).not.toContain("Wiki/authored/unselected");
});
it.each(["cancelled", "nested"])("resolves an ordinary file race with an authored-tree observation (%s)",async state=>{
  const slug = state==="nested" ? draft : topicSlug;
  if (state==="nested") {
    await Topic.approveAdmission(f.options,await inspect("nested-race",draft),ADMISSION_CONFIRMATION);
  } else {
    const approval=await inspect();
    await expect(Topic.approveAdmission({...f.options,boundary:async p=>{if(p==="after-reservation") throw Error("stopped");}},approval,ADMISSION_CONFIRMATION)).rejects.toThrow();
    await Topic.cancelAdmission(f.options,approval);
  }
  const directory=f.options.repository+"/Wiki/authored/unselected";
  await mkdir(directory,{recursive:true}); await writeFile(directory+"/saved.txt","Retain this authored-tree file");
  let raced=false;
  const writer=await Topic.open({...f.options,fileBoundary:async point=>{
    if(point==="before-displace"&&!raced) {raced=true; await writeFile(file(slug),"Ordinary raced draft");}
  }});
  try {
    await expect(writer.update({slug,base:4,body:"Next ordinary publication",...agent},"ordinary-file-race")).rejects.toMatchObject({code:"publication-pending"});
    const status=await Topic.filesStatus(f.options);
    expect(status.untracked.some(n=>n.file==="Wiki/authored/unselected/saved.txt")).toBe(true);
    await Topic.resolveFiles(f.options,status.installation,status.observed,FILE_RESOLUTION);
    await writer.ensureFresh();
    expect((await Topic.filesStatus(f.options)).recovery.some(r=>r.body==="Ordinary raced draft")).toBe(true);
    expect(await readFile(file(slug),"utf8")).toBe("Next ordinary publication");
    expect(await readFile(directory+"/saved.txt","utf8")).toBe("Retain this authored-tree file");
  } finally {await writer.close();}
});

it.each([false, true])("keeps a prepared admission untouched when only SQL is restored to its prior state (expanded %s)", async expanded => {
  if (expanded) await Topic.approveAdmission(f.options, await inspect(), ADMISSION_CONFIRMATION);
  const [prior] = await db`SELECT * FROM lor_topic_writer.control`;
  const evidence = expanded ? (await db`SELECT evidence FROM lor_topic_writer.admission`)[0]!.evidence : undefined;
  const approval = await inspect("next-admission", draft);
  await expect(Topic.approveAdmission({ ...f.options, boundary: async point => {
    if (point === "after-journal") throw Error("stop before ref");
  } }, approval, ADMISSION_CONFIRMATION)).rejects.toThrow("stop before ref");
  const repo = f.options.repository + "/.git", marker = repo + "/lor-topic-writer.json";
  const expected = await readFile(marker);
  expect(JSON.parse(expected.toString()).heads).toHaveLength(2);
  // Model an older SQL-only restore by rolling back exactly the reservation.
  await db.begin(async tx => {
    await tx`DELETE FROM lor_topic_writer.member WHERE slug = ${draft}`;
    if (expanded) {
      await tx`UPDATE lor_topic_writer.admission SET evidence = ${tx.json(evidence!)}`;
      await tx`UPDATE lor_topic_writer.control SET admission_digest = ${prior!.admission_digest}`;
    } else {
      await tx`DROP TABLE lor_topic_writer.admission`;
      await tx`ALTER TABLE lor_topic_writer.control DROP CONSTRAINT control_format_check, DROP COLUMN admission_digest`;
      await tx`UPDATE lor_topic_writer.control SET format = 2`;
      await tx`ALTER TABLE lor_topic_writer.control ADD CHECK (format = 2)`;
    }
  });
  for (const operation of [() => Topic.open(f.options), () => Topic.filesStatus(f.options)]) {
    await expect(operation()).rejects.toThrow();
    expect(await readFile(marker)).toEqual(expected);
    expect((await git(repo, ["rev-parse", "refs/lor/topic-pages"])).toString().trim()).toBe(approval.parent);
    await expect(readFile(file(draft))).rejects.toMatchObject({code:"ENOENT"});
  }
});
it("checks the enrollment pin before the first reservation", async () => {
  const approval = await inspect();
  await db`UPDATE lor_topic_writer.control SET enrollment_pin = repeat('b', 64)`;
  await expect(inspect()).rejects.toThrow();
  await expect(Topic.approveAdmission(f.options, approval, ADMISSION_CONFIRMATION)).rejects.toThrow();
  const [row] = await db`SELECT format, to_regclass('lor_topic_writer.admission') AS admission FROM lor_topic_writer.control`;
  expect(row).toEqual({format:2, admission:null});
  expect(await db`SELECT 1 FROM lor_topic_writer.member WHERE slug = ${project}`).toHaveLength(0);
});
it("does not recreate a missing recorded directory to publish its next note", async () => {
  await Topic.approveAdmission(f.options, await inspect(), ADMISSION_CONFIRMATION);
  const next = await inspect("second-project","projects/neighbor");
  const parent = path.dirname(file(project)), moved = path.join(f.root,"held-aside");
  const marker = f.options.repository + "/.git/lor-topic-writer.json";
  const before = await readFile(marker);
  await rename(parent, moved);
  try {
    await expect(Topic.approveAdmission(f.options, next, ADMISSION_CONFIRMATION)).rejects.toThrow();
    expect(await readFile(marker)).toEqual(before);
    await expect(lstat(parent)).rejects.toMatchObject({code:"ENOENT"});
    const [row] = await db`SELECT evidence->'pending' AS pending FROM lor_topic_writer.admission`;
    expect(row!.pending).toBeNull();
  } finally { await rename(moved, parent); }
  expect((await Topic.approveAdmission(f.options, next, ADMISSION_CONFIRMATION)).operationId).toBe("second-project");
});

it.each(["after-reservation", "after-journal", "after-ref"] as const)("refuses a mismatched baseline on exact resume at %s", async stop => {
  const approval = await inspect(), repo = f.options.repository+"/.git";
  let stopped = false;
  await expect(Topic.approveAdmission({...f.options, boundary:async point=>{
    if(point === stop) { stopped=true; throw Error("stopped"); }
  }},approval,ADMISSION_CONFIRMATION)).rejects.toThrow();
  expect(stopped).toBe(true);
  const marker = path.join(repo,"lor-topic-writer.json"), original = await readFile(marker);
  const changed = JSON.stringify({...JSON.parse(original.toString()),baseline:"a".repeat(40)});
  await writeFile(marker,changed);
  const ref = () => git(repo,["rev-parse","refs/lor/topic-pages"]);
  const before = await ref();
  const state = path.join(repo,"lor-topic-files/state.json"), saved = await readFile(state);
  await expect(Topic.resumeAdmission(f.options,approval)).rejects.toThrow();
  await expect(Topic.cancelAdmission(f.options,approval)).rejects.toThrow();
  expect(await ref()).toEqual(before);
  expect(await readFile(marker,"utf8")).toBe(changed);
  expect(await readFile(state)).toEqual(saved);
  expect((await db`SELECT projected FROM lor_topic_writer.control`)[0]?.projected).toBe(approval.parent);
  expect((await db`SELECT evidence->'pending' AS pending FROM lor_topic_writer.admission`)[0]?.pending).toEqual(approval);
  await writeFile(marker,original);
  const accepted = await Topic.resumeAdmission(f.options,approval);
  expect((await Topic.admissionStatus(f.options)).projected).toBe(accepted.revision);
});

it.each(["admission","edit"])("leaves a moved private directory absent on recovery of a pending %s",async kind=>{
  const stop = {...f.options, boundary:async (point:string)=>{ if (point==="after-ref") throw Error("stopped"); }};
  const approval = await inspect();
  if (kind==="admission") {
    await expect(Topic.approveAdmission(stop,approval,ADMISSION_CONFIRMATION)).rejects.toThrow();
  } else {
    const editor = await Topic.open(stop);
    try {
      await expect(editor.update({slug:topicSlug,base:4,body:"Edit before losing state",...agent},"missing-private"))
        .rejects.toMatchObject({code:"publication-pending"});
    } finally { await editor.close(); }
  }
  const directory = f.options.repository+"/.git/lor-topic-files", moved = path.join(f.root,"original-files");
  const published = (await git(f.options.repository+"/.git",["rev-parse","refs/lor/topic-pages"])).toString().trim();
  expect(published).not.toBe(approval.parent);
  await rename(directory,moved);
  const resume = async () => {
    if (kind==="admission") await Topic.resumeAdmission(f.options,approval);
    else { const editor=await Topic.open(f.options); await editor.close(); }
  };
  await expect(resume()).rejects.toThrow();
  await expect(lstat(directory)).rejects.toMatchObject({code:"ENOENT"});
  expect((await db`SELECT projected FROM lor_topic_writer.control`)[0]?.projected).toBe(approval.parent);
  await rename(moved,directory);
  await resume();
  expect((await db`SELECT projected FROM lor_topic_writer.control`)[0]?.projected).toBe(published);
});

it.each(["after-reservation", "after-journal", "after-ref", "after-files"] as const)(
  "replays a prior approval without advancing the next admission at %s", async stop => {
    const first = await inspect(), receipt = await Topic.approveAdmission(f.options, first, ADMISSION_CONFIRMATION);
    const next = await inspect("pending-followup", draft);
    await expect(Topic.approveAdmission({ ...f.options, boundary: async point => {
      if (point === stop) throw Error("interrupted");
    } }, next, ADMISSION_CONFIRMATION)).rejects.toThrow("interrupted");
    const pending = await Topic.admissionStatus(f.options);
    expect(pending.evidence?.pending).toEqual(next);
    expect(pending.projected).toEqual(receipt.revision);
    const state = f.options.repository + "/.git/lor-topic-files/state.json";
    const before = await readFile(state);
    expect(await Topic.resumeAdmission(f.options, first)).toEqual(receipt);
    expect(await Topic.approveAdmission(f.options, first, ADMISSION_CONFIRMATION)).toEqual(receipt);
    expect(await Topic.admissionStatus(f.options)).toEqual(pending);
    expect(await readFile(state)).toEqual(before);
    const completed = await Topic.resumeAdmission(f.options, next);
    expect(completed.members.length).toBe(receipt.members.length + 1);
    expect(await Topic.resumeAdmission(f.options, first)).toEqual(receipt);
  });

it("does not serve an older approval or repair a rewound ref under a settled candidate marker", async () => {
  const first = await inspect();
  const receipt = await Topic.approveAdmission(f.options, first, ADMISSION_CONFIRMATION);
  const next = await inspect("pending-followup", draft);
  await expect(Topic.approveAdmission({ ...f.options, boundary: async point => {
    if (point === "after-ref") throw Error("interrupted");
  } }, next, ADMISSION_CONFIRMATION)).rejects.toThrow("interrupted");
  const repo = path.join(f.options.repository, ".git"), ref = "refs/lor/topic-pages";
  const published = (await git(repo, ["rev-parse", ref])).toString().trim();
  const pending = await Topic.admissionStatus(f.options);
  expect(pending.heads).toEqual([published]);
  await git(repo, ["update-ref", ref, next.parent, published]);
  for (const approval of [first, next]) {
    await expect(Topic.resumeAdmission(f.options, approval)).rejects.toThrow("admission publication candidates differ");
    expect((await Topic.admissionStatus(f.options)).revision).toBe(next.parent);
  }
  await git(repo, ["update-ref", ref, published, next.parent]);
  expect(await Topic.resumeAdmission(f.options, first)).toEqual(receipt);
  expect(await Topic.admissionStatus(f.options)).toEqual(pending);
  expect((await Topic.resumeAdmission(f.options, next)).revision).toBe(published);
});
