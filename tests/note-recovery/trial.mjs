import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createInterface } from "node:readline/promises";
import { noteDigest } from "../../src/server/noteProtocol.ts";
import { provision, inspect, interruptCommit, backup, takeOffline, restore, confirmOffline } from "./storage.mjs";
import { endpoint, PhoneProxy, words } from "./proxy.mjs";

const mode = process.argv[2];
assert(["device", "self-test"].includes(mode));
const manual = mode === "device";
const input = manual && createInterface({ input: process.stdin, output: process.stdout });
const proxy = new PhoneProxy();
const calls = proxy.calls;
const ids = words.map(() => randomUUID());
let url;

async function command(name, instructions, automatic) {
  if (!manual) {
    if (automatic) await automatic();
    return;
  }
  const line = await input.question(instructions + " Then enter " + name + ".\n");
  assert.equal(line.trim(), name);
}
function save(operation_id, text, { instance_id, inbox_id }) {
  return { protocol: 1, action: "save", operation_id, instance_id, inbox_id, text, device: "fictional-phone" };
}
function check(operation_id) { return { protocol: 1, action: "check", operation_id }; }

// Deterministic loopback driver for CI or a reviewer without an emulator.
// Each step is also run against the separate APK in device mode.
async function send(body, signal) {
  return fetch(url + endpoint, { method: "POST", body: JSON.stringify(body), signal,
    headers: { "Content-Type": "application/json" }, redirect: "error" });
}
async function probe(i) { return (await send(check(ids[i]))).json(); }
async function submit(i, loss) {
  const checked = await probe(i);
  assert.equal(checked.receipt, null);
  const body = save(ids[i], words[i], checked);
  if (loss === "drop") return assert.rejects(send(body), TypeError);
  if (loss === "hold") {
    const controller = new AbortController();
    const response = await send(body, controller.signal);
    assert.equal(response.status, 200);
    const disconnected = once(proxy, "disconnected", { signal: AbortSignal.timeout(5000) });
    controller.abort();
    await disconnected;
    return;
  }
  await (await send(body)).json();
}

function expectCheck(number, op, status = 200, fault = null) {
  const call = calls[number - 1];
  assert.deepEqual(call.body, check(op));
  assert.equal(call.status, status);
  assert.equal(call.fault, fault);
  if (status === 200) {
    assert.equal(call.data.protocol, 1);
    assert.equal(call.data.operation_id, op);
    assert.equal(call.data.inbox_id, initial.inbox.id);
    assert(call.data.instance_id);
  }
  return call.data;
}
function expectSave(number, op, i, status = 200, fault = null) {
  const prev = expectCheck(number - 1, op);
  assert.equal(prev.receipt, null);
  const call = calls[number - 1];
  assert.deepEqual(call.body, save(op, words[i], prev));
  assert.equal(call.status, status);
  assert.equal(call.fault, fault);
  return call;
}

let initial;
async function verifyRows(accepted) {
  const state = await inspect(proxy.key);
  const { inbox, receipts, versions } = state;
  assert.equal(inbox.id, initial.inbox.id);
  assert.equal(inbox.head_version, accepted.length + 1);
  assert.equal(receipts.length, accepted.length);
  assert.equal(versions.length, accepted.length + 1);
  assert.deepEqual(versions[0], initial.versions[0]);
  let body = "Opening\n";
  for (const [i, call] of accepted.entries()) {
    const r = receipts[i];
    body += "\n" + words[i] + "\n";
    assert.deepEqual(versions[i + 1], { version: i + 2, body, via: "ui", source_ref: "fictional-phone" });
    assert.equal(r.inbox_id, inbox.id);
    assert.equal(r.operation_id, call.body.operation_id);
    assert.equal(r.request_digest, noteDigest(call.body));
    assert.equal(r.accepted_version, i + 2);
    assert.deepEqual(call.data, { protocol: 1, receipt: r });
  }
  assert.equal(inbox.body, body);
  for (const [table, rows] of Object.entries(initial.rows)) {
    if (["public.page", "public.page_version", "public.note_receipt"].includes(table)) continue;
    assert.deepEqual(state.rows[table], rows, table);
  }
  return state;
}

async function trial() {
  await provision();
  initial = await inspect("source");
  await proxy.start("source", true);
  await verifyRows([]);
  url = await proxy.listen(manual ? 42869 : 0);
  await command("quiet", "Configure " + url + ", open Quick Capture, select Note, type Ferry radio but do not send.");
  proxy.verify(0);
  await command("upgrade", "Tap Save note. Confirm the original stays after the old server refuses.", () => probe(0));
  proxy.verify(1);
  const a = calls[0].body.operation_id;
  assert.equal(expectCheck(1, a, 404).error.code, "no-such-endpoint");
  const old = await proxy.direct(save(a, words[0], { inbox_id: initial.inbox.id, instance_id: randomUUID() }));
  assert.equal(old.status, 404);
  assert.equal(old.data.error.code, "no-such-endpoint");
  assert.deepEqual(await inspect("source"), initial);
  await proxy.start("source");
  proxy.arm("drop");
  await command("dropped", "Tap Retry submitted Note. After the lost reply, replace the draft with Signal buoy.",
    () => submit(0, "drop"));
  proxy.verify(3);
  const first = expectSave(3, a, 0, 200, "drop");
  const afterA = await verifyRows([first]);
  for (const [i, fault] of ["generic", "altered", "wrong-inbox"].entries()) {
    proxy.arm(fault);
    await command(fault, "Tap Check status. Confirm both texts survive the " + fault + " reply.", () => probe(0));
    proxy.verify(4 + i);
    assert.deepEqual(expectCheck(4 + i, a, 200, fault).receipt, first.data.receipt);
    assert.deepEqual(await inspect("source"), afterA);
  }
  await command("rollback", "Tap Retry submitted Note. Confirm saved with Signal buoy still visible.", () => probe(0));
  proxy.verify(7);
  assert.deepEqual(expectCheck(7, a).receipt, first.data.receipt);
  assert.deepEqual(await inspect("source"), afterA);
  await interruptCommit(true);
  await command("failed", "Save Signal buoy. Confirm the phone keeps the failed attempt.", () => submit(1));
  proxy.verify(9);
  const b = calls[7].body.operation_id;
  assert.notEqual(a, b);
  const failed = expectSave(9, b, 1, 500);
  assert.equal(failed.data.error.code, "server-error");
  await interruptCommit(false);
  assert.deepEqual(await inspect("source"), afterA);
  proxy.arm("destination");
  await command("destination", "Tap Retry submitted Note. Confirm the changed inbox blocks the save.", () => probe(1));
  proxy.verify(10);
  assert.equal(expectCheck(10, b, 200, "destination").receipt, null);
  proxy.arm("redirect");
  await command("redirect", "Tap Check status. Confirm the redirect leaves the submission pending.", async () => {
    const refused = await send(check(ids[1])).then(() => false, e => e instanceof TypeError);
    assert(refused);
  });
  proxy.verify(11);
  assert.equal(expectCheck(11, b, 200, "redirect").receipt, null);
  assert.deepEqual(await inspect("source"), afterA);
  await proxy.start("source");
  await command("change", "Check status. Tap I reviewed the inbox once, without retrying.", () => probe(1));
  proxy.verify(12);
  const checkedOnce = expectCheck(12, b);
  assert.equal(checkedOnce.receipt, null);
  assert.notEqual(checkedOnce.instance_id, failed.body.instance_id);
  await proxy.start("source");
  await command("confirm", "Check status again. Confirm that the previous retry confirmation has cleared.", () => probe(1));
  proxy.verify(13);
  const checkedTwice = expectCheck(13, b);
  assert.equal(checkedTwice.receipt, null);
  assert.notEqual(checkedTwice.instance_id, checkedOnce.instance_id);
  assert.deepEqual(await inspect("source"), afterA);
  await command("earlier", "Review again and tap Retry after inbox review. Confirm saved.", () => submit(1));
  proxy.verify(15);
  const second = expectSave(15, b, 1);
  assert.deepEqual(second.body, { ...failed.body, instance_id: checkedTwice.instance_id });
  const afterB = await verifyRows([first, second]);
  await proxy.stop();
  const earlier = await backup();
  assert.deepEqual(earlier.snapshot, afterB);
  await proxy.start("source");
  proxy.arm("hold");
  await command("stopped", "Save Ferry radio a second time. Wait for hold. Type Later draft. Stop only the rehearsal app.",
    () => submit(2, "hold"));
  proxy.verify(17);
  const c = calls[15].body.operation_id;
  assert.equal(new Set([a, b, c]).size, 3);
  const third = expectSave(17, c, 2, 200, "hold");
  assert.equal(first.data.receipt.request_digest, third.data.receipt.request_digest);
  const afterC = await verifyRows([first, second, third]);
  await command("silent", "Reopen the app and select Note. Confirm the original and Later draft. Do not send.");
  proxy.verify(17);
  await command("blocked", "Dismiss the sheet, configure port 42870, reopen Note and try Retry submitted Note and Check status. Confirm the address warning.");
  proxy.verify(17);
  await command("offline", "Dismiss again. Restore port 42869, reopen Note and confirm both texts. Do not send.");
  proxy.verify(17);
  await proxy.stop();
  const later = await backup();
  assert.deepEqual(later.snapshot, afterC);
  assert.notEqual(earlier.set, later.set);
  await takeOffline();
  await restore("recovery", earlier);
  await restore("backup", later);
  await proxy.start("recovery");
  const stale = await proxy.direct(third.body);
  assert.equal(stale.status, 409);
  assert.equal(stale.data.error.code, "instance-changed");
  assert.deepEqual(await inspect("recovery"), afterB);
  proxy.verify(17);
  await command("current", "Check status against the older backup. Confirm review is required. Do not retry.", () => probe(2));
  proxy.verify(18);
  const missing = expectCheck(18, c);
  assert.equal(missing.receipt, null);
  assert.notEqual(missing.instance_id, third.body.instance_id);
  assert.deepEqual(await inspect("recovery"), afterB);
  await proxy.start("backup");
  await command("finish", "Check status against the later backup. Confirm saved with Later draft still visible.", () => probe(2));
  proxy.verify(19);
  const recovered = expectCheck(19, c);
  assert.notEqual(recovered.instance_id, missing.instance_id);
  assert.notEqual(recovered.instance_id, third.body.instance_id);
  assert.deepEqual(recovered.receipt, third.data.receipt);
  const replay = await proxy.direct(third.body);
  assert.equal(replay.status, 200);
  assert.deepEqual(replay.data, third.data);
  assert.deepEqual(await verifyRows([first, second, third]), afterC);
  assert.deepEqual(await inspect("recovery"), afterB);
  await confirmOffline();
  proxy.verify(19);
  console.log(JSON.stringify({ mode, calls: calls.length, checks: calls.filter(c => c.body.action === "check").length,
    saves: calls.filter(c => c.body.action === "save").length, operations: new Set(calls.map(c => c.body.operation_id)).size,
    committed: afterC.receipts.length, versions: afterC.versions.length, tablesCompared: Object.keys(afterC.rows).length,
    restoredReceipts: [afterB.receipts.length, afterC.receipts.length], restoredVersion: recovered.receipt.accepted_version }));
}

try { await trial(); }
finally { if (input) input.close(); await proxy.close(); }
