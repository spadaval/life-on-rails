import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// The production loopback listener handles the phone's real request shape.
export function phoneClient(origin, read) {
  async function note(body, status = 200) {
    const response = await fetch(origin + '/device/notes/v1', { method: 'POST', redirect: 'error',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const value = await response.json();
    assert.equal(response.status, status, JSON.stringify(value));
    return value;
  }
  async function capture() {
    const check = { protocol: 1, action: 'check', operation_id: randomUUID() };
    const first = await note(check);
    assert(first.inbox_id && first.instance_id && !first.receipt);
    const request = { ...check, action: 'save', inbox_id: first.inbox_id, instance_id: first.instance_id,
      device: 'fixture', text: 'Fresh rope for the fictional landing ☀' };
    const before = await read('inbox');
    const { receipt } = await note(request);
    assert.equal(receipt.accepted_version, before.version + 1);
    assert.equal(receipt.inbox_id, first.inbox_id);
    assert.equal(receipt.operation_id, check.operation_id);
    return { check, request, receipt };
  }
  async function repeat({ check, request, receipt }) {
    assert.deepEqual((await note(check)).receipt, receipt);
    assert.deepEqual((await note(request)).receipt, receipt);
    const conflict = await note({ ...request, text: 'Different cargo' }, 409);
    assert.equal(conflict.error.code, 'operation-conflict');
    const head = await read('inbox');
    assert.equal(head.version, receipt.accepted_version);
    assert.equal(head.body.split(request.text).length, 2);
  }
  return { capture, repeat };
}
