import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// Sparse SQL history predates both publication and any merge. The labels
// deliberately differ from the text markers we check for during an outage.
export async function seedSubjects(db) {
  const createdAt = '2026-01-01T10:20:30.123456Z';
  function note(slug, label, kind, phrase) {
    const table = kind === 'project' ? 'intent' : 'entity';
    const subject = { table, kind, id: randomUUID(), createdAt };
    return { id: randomUUID(), slug, label, subject, purpose: 'subject-note', phrase };
  }
  const person = note('people/captain', 'Fictional captain', 'person', 'Watchword amber');
  const org = note('people/northport', 'Fictional north port', 'org', 'Pier sixteen');
  const project = note('projects/sailing', 'Fictional sailing', 'project', 'Channel seven');
  const spare = note('projects/lanterns', 'Fictional lanterns', 'project', 'Copper beacon');
  const notes = [person, org, spare, project];
  const keeper = randomUUID(), port = randomUUID(), task = randomUUID(), other = randomUUID();
  const kept = 'people/quay', own = 'tasks/landing';
  await db.begin(async tx => {
    const when = tx.typed(createdAt, 25);
    async function page(id, slug, body, entityId, intentId) {
      await tx`INSERT INTO page(id,slug,title,body,head_version,created_at,updated_at,entity_id,intent_id)
        VALUES (${id}, ${slug}, ${slug}, ${body}, 4, ${when}::timestamptz, ${when}::timestamptz,
                ${entityId}, ${intentId})`;
      for (const version of [1, 4]) await tx`INSERT INTO page_version(page_id,version,title,body,via,source_ref,note,created_at)
        VALUES (${id}, ${version}, ${slug}, ${version === 4 ? body : 'Earlier edition ☀\r\n'},
          'agent', 'fictional-crew', 'Retain this edition', ${when}::timestamptz)`;
    }
    for (const { id, subject, slug, label, phrase } of notes) {
      const contact = subject.table === 'entity';
      if (contact) await tx`INSERT INTO entity(id,kind,name,created_at)
        VALUES (${subject.id}, ${subject.kind}, ${label}, ${when}::timestamptz)`;
      else await tx`INSERT INTO intent(id,type,title,status,created_at)
        VALUES (${subject.id}, 'project', ${label}, 'active', ${when}::timestamptz)`;
      await page(id, slug, phrase + '\r\n\r\nIndependent copy 雪', contact ? subject.id : null, contact ? null : subject.id);
    }
    await tx`INSERT INTO entity(id,kind,name) VALUES
      (${keeper},'person','Fictional sailor'), (${port},'org','Fictional quay')`;
    await tx`INSERT INTO intent(id,type,title,status,waiting_on_entity_id) VALUES
      (${task},'task','Fictional landing','waiting',${person.subject.id}),
      (${other},'task','Fictional delivery','active',null)`;
    await tx`INSERT INTO intent_link(id,from_id,to_id,kind)
      VALUES (gen_random_uuid(),${task},${project.subject.id},'measures')`;
    await tx`INSERT INTO commitment(id,kind,intent_id,t,via)
      VALUES (gen_random_uuid(),'time_spent',${project.subject.id},${when}::timestamptz,'agent')`;
    await page(randomUUID(), kept, 'Existing port record', port, null);
    await page(randomUUID(), own, 'Task checklist', null, task);
  });
  const selections = notes.map(({ phrase, ...selection }) => selection);
  assert.deepEqual(selections.map(n => n.slug), [...selections.map(n => n.slug)].sort());
  return { person, org, spare, project, notes, selections, keeper, port, task, other, kept, own };
}
