import { describe, it, expect } from "vitest";
import { admissionDigest, makeAdmission, validateAdmission, validateSelection, validateTopicEvidence, validateTopicTransition, topicPath, validAdditionSlug, possibleTopicMember } from "../scripts/topic-admission.js";
import { fingerprint } from "../scripts/dated-contract.js";
import { verifyTopicHistory } from "../scripts/page-writer-core.js";
import type { Snapshot } from "../scripts/page-archive.js";
const installation = "00000000-0000-4000-8000-000000000001", parent = "1".repeat(40), child = "2".repeat(40);
function snapshot(slug:string,id:string): Snapshot {
  const body = "Snow 雪\r\n".repeat(100), time = "2026-01-01T01:02:03.123456Z";
  return {pages:[{id,slug,title:slug,body,head_version:4,entity_id:null,intent_id:null,in_digest:false,created_at:time,updated_at:time}],
    versions:[1,4].map(version => ({page_id:id,version,title:slug,body:version === 4 ? body : "old\r\n",via:"agent",source_ref:"fictional",note:null,created_at:time}))};
}
const before = snapshot("topics/airship",installation), added = snapshot("projects/observatory","00000000-0000-4000-8000-000000000002");
const initial = before.pages.map(({id,slug}) => ({id,slug}));
const approval = () => makeAdmission({kind:"lor-note-admission-1",installation,operationId:"fictional-1",parent,prefix:"Wiki",
  additions:added.pages.map(({id,slug}) => ({id,slug,purpose:"authored-note"})), snapshot:added,additionDigest:admissionDigest(added),
  priorMembers:initial,priorInventoryDigest:admissionDigest(initial),destinations:[{slug:added.pages[0]!.slug,path:"Wiki/authored/projects/observatory.md",state:"absent"}]});
function evidence(pending = false, cancelled = false) {
  const a=approval(), settled = pending || cancelled ? initial : [...added.pages.map(({id,slug}) => ({id,slug})),...initial];
  return {format:1 as const,installation,baseline:parent,enrollmentPin:fingerprint(before),initial,settled,
    records:pending ? [] : [{approval:a,child:cancelled ? null : child}],pending:pending ? a : null};
}
const control = {format:3,marker:installation,baseline:parent,enrollment_pin:fingerprint(before)};
describe("topic admission wire contracts", () => {
  it("keeps both trees and possible-member discovery independent of authority",()=>{
    expect(topicPath("Wiki","topics/maps/harbor")).toBe("Wiki/topics/maps/harbor.md");
    expect(topicPath("Wiki","drafts/walks/coast")).toBe("Wiki/authored/drafts/walks/coast.md");
    expect(possibleTopicMember("projects/observatory")).toBe(true);
    expect(possibleTopicMember("topics/invalid.dot")).toBe(true);
  });
  it.each(["agent","inbox/new","me/notes","messaging-rules/extra","generated/day","days/nested","weeks/draft","briefs/foo","topics/foo","notes/../draft","Notes/draft","notes/"+"a".repeat(241)])("excludes %s",slug=>expect(validAdditionSlug(slug)).toBe(false));
  it("requires canonical, unique, deliberately classified selections",()=>{
    const a=approval().additions[0]!;
    for(const selection of [[],[a,a],[{...a,purpose:"unknown"}],[{...a,slug:"notes/z"},{...a,id:installation,slug:"notes/a"}]]) expect(()=>validateSelection(selection)).toThrow();
    expect(()=>validateAdmission({...approval(),snapshot:{...added,pages:[{...added.pages[0]!,in_digest:true}]}})).toThrow();
  });
  it.each([false,true])("accepts settled and pending format 3 SQL with disk format 2 (%s)",pending=>{
    const e=evidence(pending), members=pending ? [...approval().additions.map(({id,slug})=>({id,slug})),...initial] : e.settled;
    expect(validateTopicEvidence({control:{...control,admission_digest:admissionDigest(e)},members,admission:e,
      marker:{format:2,id:installation,baseline:parent},fileState:{format:2}}).format).toBe(3);
  });
  it.each(["", 0])("rejects a present but invalid backup format %j", recoveryFormat => {
    const e = evidence();
    expect(() => validateTopicEvidence({control:{format:2, marker:installation, baseline:parent},
      members:initial, recoveryFormat})).toThrow();
    expect(() => validateTopicEvidence({control:{...control, admission_digest:admissionDigest(e)},
      members:e.settled, admission:e, recoveryFormat})).toThrow();
  });
  it("refuses a pending reservation even with the expanded backup format",()=>{
    const e=evidence(true), members=[...approval().additions.map(({id,slug})=>({id,slug})),...initial];
    const input={control:{...control,admission_digest:admissionDigest(e)},members,admission:e};
    expect(validateTopicEvidence(input).pending).toEqual(e.pending);
    for (const recoveryFormat of ["lor-page-backup-2", "", 0]) {
      expect(()=>validateTopicEvidence({...input,recoveryFormat})).toThrow();
    }
  });
  it("retains format 3 after cancellation and requires recovery set 2",()=>{
    const e=evidence(false,true), input={control:{...control,admission_digest:admissionDigest(e)},members:initial,admission:e};
    expect(validateTopicEvidence({...input,recoveryFormat:"lor-page-backup-2"}).settled).toEqual(initial);
    expect(()=>validateTopicEvidence({...input,recoveryFormat:"lor-page-backup-1"})).toThrow();
  });
  it("accepts journal SQL/disk format 1 independently of either matched recovery set",()=>{
    const c={format:1,marker:installation,baseline:parent}, members=[{id:installation,slug:"days/2026-12-01"}];
    for(const recoveryFormat of [1,"lor-page-backup-1","lor-page-backup-2"]) expect(validateTopicEvidence({group:"dated",control:c,members,marker:{format:1,id:installation,baseline:parent},fileState:{format:1},recoveryFormat}).format).toBe(1);
    expect(validateTopicEvidence({group:"dated",control:c,members:[]}).settled).toEqual([]);
    expect(()=>validateTopicEvidence({control:{...c,format:2},members:[]})).toThrow();
    expect(()=>validateTopicEvidence({group:"dated",control:c,members,fileState:{format:2}})).toThrow();
    expect(()=>validateTopicEvidence({group:"dated",control:{...c,format:3},members})).toThrow();
  });
  it("accepts original format 2 without any admission traces",()=>{
    const c={format:2,marker:installation,baseline:parent};
    expect(validateTopicEvidence({control:c,members:initial,marker:{format:2,id:installation,baseline:parent},fileState:{format:2},recoveryFormat:"lor-page-backup-1"}).format).toBe(2);
    for(const input of [{admission:evidence()},{control:{...c,admission_digest:null}},{fileState:{format:3}},{marker:{format:3,id:installation,baseline:parent}},{recoveryFormat:"lor-page-backup-2"}]) expect(()=>validateTopicEvidence({control:c,members:initial,...input})).toThrow();
  });
  it("rejects missing proof, changed digests, unknown SQL versions and invalid disk pairs",()=>{
    const e=evidence(), input={control:{...control,admission_digest:admissionDigest(e)},members:e.settled,admission:e};
    for(const bad of [{admission:undefined},{members:initial},{control:{...control,format:4}},{control:{...control,admission_digest:"0".repeat(64)}},{marker:{format:1,id:installation,baseline:parent}},{fileState:{format:1}}]) expect(()=>validateTopicEvidence({...input,...bad})).toThrow();
  });
  it("marks one exact direct child and preserves sparse versions, receipts and sessions",()=>{
    const a=approval(), b={snapshot:before,receipts:[{fictional:1}],sessions:[{fictional:2}],parent:null};
    const next={snapshot:{pages:[...added.pages,...before.pages],versions:[...before.versions,...added.versions]},receipts:b.receipts,sessions:b.sessions,parent,admission:a};
    expect(()=>validateTopicTransition(b,next,installation,verifyTopicHistory)).not.toThrow();
    expect(()=>validateTopicTransition(b,{...next,admission:undefined},installation,verifyTopicHistory)).toThrow();
    expect(()=>validateTopicTransition(b,{...next,receipts:[]},installation,verifyTopicHistory)).toThrow();
    expect(()=>validateTopicTransition(b,{...next,sessions:[]},installation,verifyTopicHistory)).toThrow();
    expect(()=>validateTopicTransition(b,{...next,parent:child},installation,verifyTopicHistory)).toThrow();
  });
});
