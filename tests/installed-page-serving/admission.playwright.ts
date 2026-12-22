// Local dev browser verification only. No build, real settings, live data or outbound requests.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, rename, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { InstalledTopicWriter } from "../../scripts/installed-topic-writer.js";
import { checkedDatabase, clean, agent } from "../installed-topic-writer/fixture.js";
import { archiveGit } from "../../scripts/page-archive.js";
import { admissionBrowserFixture } from "./admission-browser-fixture.js";
const linked = process.env.LOR_ADMISSION_SUBJECT === "1";
const f=await admissionBrowserFixture(linked), origin="http://127.0.0.1:3985";
let output="";
let server:ReturnType<typeof spawn>|undefined, browser:Awaited<ReturnType<typeof chromium.launchPersistentContext>>|undefined, offline=false;
async function publicationEvidence() {
  const db=await checkedDatabase(f.environment.DATABASE_URL);
  try {
    const [row]=await db`SELECT p.head_version,c.projected FROM page p CROSS JOIN lor_topic_writer.control c WHERE p.slug='projects/observatory'`;
    const manifest=JSON.parse((await archiveGit(path.join(f.environment.LOR_TOPIC_REPOSITORY,".git"),["show","refs/lor/topic-pages:.lor/manifest.json"])).toString());
    return {sqlVersion:row!.head_version,gitVersion:manifest.pages.find((p:{slug:string})=>p.slug==='projects/observatory').head_version,
      receipts:manifest.receipts.length,projected:row!.projected,
      marker:await readFile(path.join(f.environment.LOR_TOPIC_REPOSITORY,".git/lor-topic-writer.json"),"utf8").then(text=>JSON.parse(text).heads,error=>{
        if(error.code === "ENOENT")return null;throw error;
      }),
      files:await readFile(path.join(f.environment.LOR_TOPIC_REPOSITORY,".git/lor-topic-files/state.json"),"utf8").then(text=>{
        const state=JSON.parse(text);return {revision:state.revision,pending:!!state.pending};
      })};
  } finally {await db.end();}
}
const marker=path.join(f.environment.LOR_TOPIC_REPOSITORY,".git/lor-topic-writer.json");
try {
  const home=path.join(f.root,"home"); await mkdir(home,{mode:0o700});
  const tracing=process.env.LOR_ADMISSION_TRACE === "1";
  const launch=`import {createServer} from 'vite';
    const trace={name:'admission-boundaries',enforce:'pre',transform(source,id){
      if(!id.split('?')[0].endsWith('/src/server/memory/pageServing.ts'))return;
      const log='boundary: async point => console.error(JSON.stringify({boundary:point,at:performance.now()})), ';
      return source.replaceAll('createDatedFiles({','createDatedFiles({'+log).replace('const opts: CoreOptions = {','const opts: CoreOptions = {'+log);
    }};
    // Test a fixed snapshot. An unrelated workspace edit must not reload the browser mid-save.
    const server=await createServer({envDir:false,plugins:${tracing ? "[trace]" : "[]"},server:{watch:null,hmr:false,host:'127.0.0.1',port:3985,strictPort:true}});
    await server.listen(); server.printUrls();`;

  server=spawn(process.execPath,["--input-type=module","--eval",launch],{env:{PATH:process.env.PATH,HOME:home,PGHOST:process.env.PGHOST,
    ...f.environment,LOR_VITE_CACHE_DIR:path.join(f.root,"vite-cache")},stdio:["ignore","pipe","pipe"]});
  await new Promise<void>((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error("synthetic Vite did not start: "+output)),30_000);
    const read=(bytes:Buffer)=>{output+=bytes.toString();if(output.includes(origin)){clearTimeout(timeout);resolve();}};
    server!.stdout!.on("data",read);server!.stderr!.on("data",read);
    server!.once("exit",code=>{clearTimeout(timeout);reject(Error(`synthetic Vite exited ${code}: ${output}`));});
    server!.once("error",error=>{clearTimeout(timeout);reject(error);});
  });
  browser=await chromium.launchPersistentContext(path.join(f.root,"browser-profile"),{executablePath:"/usr/bin/google-chrome",headless:true,serviceWorkers:"block",
    args:["--disable-background-networking","--disable-component-update","--no-first-run"]});
  await browser.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await browser.exposeBinding("setTopicOutage",async(_,off:boolean)=>{
    assert.equal(typeof off,"boolean");assert.notEqual(off,offline);
    await rename(off?marker:marker+".offline",off?marker+".offline":marker);offline=off;
  });
  await browser.exposeBinding("verifyPublication",async(_,version:number,receipts:number)=>{
    const evidence=await publicationEvidence(); assert.equal(evidence.sqlVersion,version);assert.equal(evidence.gitVersion,version);assert.equal(evidence.receipts,receipts);
  });
  const competing = process.env.LOR_ADMISSION_HISTORY === "conflict";
  if (competing) await browser.exposeBinding("publishCompeting",async()=>{
    const writer=await InstalledTopicWriter.open({databaseUrl:f.environment.DATABASE_URL,repository:f.environment.LOR_TOPIC_REPOSITORY,prefix:"Wiki"});
    try {
      await writer.update({slug:"projects/observatory",base:2,find:"Right open 雪",replace:"Other line 雪",...agent},"other-current-client");
    } finally {await writer.close();}
  });
  const page=await browser.newPage();
  page.on("pageerror",error=>console.error("browser error:",error.message));
  const evidence = process.env.LOR_ADMISSION_EVIDENCE;
  if (evidence) await mkdir(evidence, { mode: 0o700 });
  const record = async (name: string) => {
    if (evidence) await page.screenshot({ path: path.join(evidence, name + ".png"), fullPage: true, animations: "disabled" });
  };
  async function subjectScreens(phase: "initial" | "offline" | "recovered") {
    const online = phase !== "offline";
    assert(f.person && f.project);
    const subjectPage = async (route: string, label: string, title: string, slug: string) => {
      await page.goto(origin + route);
      await page.getByText(title, { exact: true }).first().waitFor();
      const link = page.getByRole("link", { name: label, exact: true });
      if (online) {
        await link.waitFor();
        assert.equal(new URL(await link.getAttribute("href") ?? "", origin).searchParams.get("slug"), slug);
        assert((await page.locator("body").innerText()).includes("Left open"));
      } else {
        if (route.startsWith("/people")) await page.getByText("Notes unavailable", {exact:true}).waitFor();
        assert.equal(await link.count(), 0);
        const body = await page.locator("body").innerText();
        for (const hidden of ["Left open", "Right open", "Retained browser draft", "Other line", "My line", slug]) {
          assert(!body.includes(hidden), "no missing publication text in " + route.split("?")[0]);
        }
      }
      await record(phase + "-" + route.split("?")[0]!.slice(1));
    };
    await subjectPage("/people?id=" + f.person, "Open in Notes", "Fictional walker", f.members[0]!);
    await subjectPage("/goals?id=" + f.project, "Open its page", "Fictional observatory", f.members[1]!);
    await page.goto(origin + "/notes?view=graph&slug=" + encodeURIComponent(f.members[0]!));
    const read = page.getByRole("link", { name: "Read", exact: true });
    if (online) {
      await read.waitFor();
      assert.equal(new URL(await read.getAttribute("href") ?? "", origin).searchParams.get("slug"), f.members[0]);
    } else {
      await page.getByText("Nothing selected", { exact: true }).waitFor();
      assert.equal(await read.count(), 0);
      for (const slug of f.members) assert(!(await page.locator("body").innerText()).includes(slug));
    }
    await record(phase + "-graph");
    // Text from a healthy note stays visible. Its links depend on
    // the destination, including when the page belongs to the journal.
    for (const [name, route] of [["sibling", "/people?id=" + f.friend], ["day", "/?date=" + f.recordDate]]) {
      await page.goto(origin + route);
      const safe = page.getByRole("link", { name: "Harbor facts", exact: true });
      await safe.waitFor();
      assert.equal(new URL(await safe.getAttribute("href") ?? "", origin).searchParams.get("slug"), "notes/control");
      const plan = page.getByRole("link", { name: "Ferry plan", exact: true });
      assert((await page.locator(".prose-lor").innerText()).includes("Ferry plan"));
      assert.equal(await plan.count(), Number(online), "wiki link availability on " + name);
      if (online) assert.equal(new URL(await plan.getAttribute("href") ?? "", origin).searchParams.get("slug"), f.members[1]);
      else assert.equal(await page.locator(".prose-lor a").evaluateAll((anchors, slug) =>
        anchors.filter(a => new URL(a.getAttribute("href") ?? "", location.href).searchParams.get("slug") === slug).length, f.members[1]), 0);
      await record(phase + "-" + name);
    }
  }
  if (linked) await subjectScreens("initial");
  // The History link to the head mounts the same live editor.
  const historyHead = competing || process.env.LOR_ADMISSION_HISTORY === "1";
  await page.goto(origin+"/notes?slug=projects%2Fobservatory"+(historyHead ? "&version=2" : ""));
  await page.locator(".cm-content").waitFor({timeout:60_000});
  const result=await page.evaluate(async(competing)=>{
    // @ts-expect-error browser-only module supplied by Vite
    const {admissionDraftTrial}=await import("/tests/installed-page-serving/admission.browser.mjs");
    return admissionDraftTrial(competing);
  }, competing);
  assert.equal(result.clashResolved===true,competing);
  await record("editor");
  await page.goto(origin+"/notes?slug="+encodeURIComponent(f.neighbor));
  await page.locator(".cm-content").waitFor();
  await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await rename(marker,marker+".offline");offline=true;
  await page.reload();await page.locator(".cm-content").waitFor();
  assert((await page.locator("body").innerText()).includes("Topic pages unavailable"));
  assert.equal(await page.locator('a[href*="projects%2Fobservatory"]').count(),0,"no stale link to the omitted member");
  assert.equal(await page.locator('button').filter({hasText:"Start projects/observatory"}).count(),0);
  await page.goto(origin+"/notes?slug=projects%2Fobservatory&version=1");
  await page.getByText("Topic pages unavailable.",{exact:false}).waitFor();
  assert.equal(await page.locator(".cm-content").count(),0,"fresh hidden history must not mount");
  await page.goto(origin+"/notes?slug="+encodeURIComponent(f.day));await page.locator(".cm-content").waitFor();
  if (linked) {
    await subjectScreens("offline");
    await rename(marker + ".offline", marker);
    offline = false;
    await subjectScreens("recovered");
  }
  if(tracing)console.log(output.split("\n").filter(line=>line.startsWith('{"boundary"')).join("\n"));
  console.log(JSON.stringify({...result,linked,healthySibling:true,healthyJournal:true,noStaleLink:true,noHiddenHistory:true}));
} catch(error) {
  console.error(JSON.stringify(await publicationEvidence()));
  console.error(output.split("\n").filter(line=>line.startsWith('{"boundary"')||line.startsWith("Error:")).join("\n")); throw error;
} finally {
  await browser?.close();
  if(server&&server.exitCode===null){server.kill("SIGTERM");await once(server,"exit");}
  if(offline)await rename(marker+".offline",marker);
  await f.close();
  const db=await checkedDatabase(f.environment.DATABASE_URL);
  try {
    await clean(db);
    if (f.person) await db`DELETE FROM entity WHERE id=${f.person}`;
    if (f.project) await db`DELETE FROM intent WHERE id=${f.project}`;
  } finally {await db.end();}
}
