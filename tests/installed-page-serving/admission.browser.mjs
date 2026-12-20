import { EditorView } from '@codemirror/view';
const assert = (ok, message) => { if (!ok) throw Error(message); };
async function until(check, message) {
  const deadline=Date.now()+20_000;
  while (Date.now()<deadline) { if (await check()) return; await new Promise(resolve=>setTimeout(resolve,25)); }
  throw Error(message+": "+(document.querySelector('[aria-live="polite"]')?.textContent??""));
}
export async function admissionDraftTrial(competing=false) {
  assert(location.origin==='http://127.0.0.1:3985','synthetic loopback fixture only');
  const editor=()=>EditorView.findFromDOM(document.querySelector('.cm-content'));
  const mounted=editor(), initial=mounted.state.doc.toString();
  const draft=competing ? initial.replace('Right open 雪','My line 雪') : initial+'\nRetained browser draft 雪\n';
  const status=()=>document.querySelector('[aria-live="polite"]')?.textContent??'';
  assert(document.body.innerText.includes('Wiki/authored/projects/observatory.md'),'first healthy destination');
  assert(document.body.innerText.includes('lor-topic review projects/observatory'),'first healthy edit command');
  const realFetch=window.fetch.bind(window), writes=[], writeMilliseconds=[];
  window.fetch=async(input,init)=>{
    const request=new Request(input instanceof Request?input:new URL(input,location.href),init);
    assert(new URL(request.url).origin===location.origin,'external request refused');
    const encoded=new URL(request.url).pathname.split('/_serverFn/')[1];
    const save=encoded&&JSON.parse(atob(encoded)).export.startsWith('savePageFn_');
    const started=performance.now(), response=await realFetch(input,init);
    if(save){writes.push(await response.clone().text());writeMilliseconds.push(Math.round(performance.now()-started));}
    return response;
  };
  const show=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='History (2)');
  if (show) show.click();
  else assert(document.querySelector('a[href*="version=1"]'),'history should already be open');
  await until(()=>document.querySelector('a[href*="version="]'),'healthy history links');
  mounted.focus();
  assert(mounted.hasFocus,'editor is focused before the outage');
  await window.setTopicOutage(true);
  mounted.dispatch({changes:{from:0,to:mounted.state.doc.length,insert:draft}});
  // Stay on the focused editor. The refusal itself has to remove stale links.
  await until(()=>document.body.innerText.includes('Topic pages unavailable') && status().includes('Not saved.') && writes.some(reply=>reply.includes('topic-writer-unavailable')),'real storage refusal must finish');
  assert(editor()===mounted && mounted.state.doc.toString()===draft,'same editor and exact draft after autosave refusal without focus');
  await window.verifyPublication(2,0);
  assert(!document.body.innerText.includes('Wiki/authored/'),'no stale destination');
  assert(!document.body.innerText.includes('lor-topic review projects/observatory'),'no stale file command');
  assert(!document.querySelector('a[href*="version="]'),'no stale history navigation');
  assert(!document.body.innerText.includes('Could not find'),'hidden page cannot be recreated');
  window.dispatchEvent(new Event('focus'));
  await until(()=>status().includes('Not saved.') && !document.body.innerText.includes('Wiki/authored/'),'refusal survives refocus');
  assert(editor()===mounted && mounted.state.doc.toString()===draft,'focus preserved the mounted draft');
  const retry=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Try saving again');
  assert(retry&&!retry.disabled,'explicit retry available');
  await window.setTopicOutage(false);
  if(competing) {
    await window.publishCompeting();
    await window.verifyPublication(3,1);
    window.dispatchEvent(new Event('focus'));
    const clash=()=>document.querySelector('section[aria-label="Settle the clash"]');
    await until(()=>clash() && document.body.innerText.includes('version 3 of 3'),'conflict fetched on focus with a later published head');
    assert(editor()===mounted && mounted.state.doc.toString()===draft,'same typed draft survives the newer head');
    assert(clash().innerText.includes('My line 雪') && clash().innerText.includes('Other line 雪'),'each version is available');
    assert(writes.length===1,'no unsolicited write while resolving conflict');
    const pick=label=>[...clash().querySelectorAll('button')].find(b=>b.textContent.trim()===label);
    pick('Keep both').click();
    await until(()=>!pick('Done').disabled,'choice enabled');
    pick('Done').click();
    await until(()=>status().includes('Saved')&&!status().includes('Not saved')&&writes.length===2,'one explicit resolution');
    await window.verifyPublication(4,2);
    assert(editor()===mounted && ['My line 雪','Other line 雪'].every(x=>mounted.state.doc.toString().includes(x)), 'both edits visible in the same editor');
    assert(writes.length===2,'one refused autosave and one resolved save');
    window.fetch=realFetch;
    return {writeMilliseconds,writes:writes.length,publishedVersions:2,receipts:2,sameEditor:true,retainedDraft:true,clashResolved:true};
  }
  [...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Try saving again').click();
  await until(()=>status().includes('Saved')&&!status().includes('Not saved'),'same draft saves after identical marker returns');
  assert(editor()===mounted && mounted.state.doc.toString()===draft,'same editor survives recovery');
  await window.verifyPublication(3,1);
  await until(()=>document.body.innerText.includes('version 3 of 3') && !new URL(location.href).searchParams.has('version'),'continue editing the new head');
  assert(editor()===mounted && mounted.state.doc.toString()===draft,'editor keeps new head after history refresh');
  assert(writes.length===2,'one refused save and one completed retry, without a duplicate submission');
  window.fetch=realFetch;
  return {writeMilliseconds,writes:writes.length,publishedVersions:1,receipts:1,retainedDraft:true,sameEditor:true,refusedSave:true,clearedDestination:true,clearedHistory:true,recoveredSave:true};
}
