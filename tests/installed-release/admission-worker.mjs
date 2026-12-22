// Fixture-only process death at the publisher's existing deterministic boundaries.
import { readFile } from 'node:fs/promises';
import { InstalledTopicWriter as Topic, ADMISSION_CONFIRMATION, SUBJECT_CONFIRMATION } from '../../scripts/installed-topic-writer.ts';
const [repository, approvalFile, stop, action] = process.argv.slice(2);
const approval = JSON.parse(await readFile(approvalFile, 'utf8'));
const boundary = async point => {
  if (point === stop) {
    process.send({ point });
    await new Promise(() => {});
  }
};
const options = { databaseUrl: process.env.DATABASE_URL, repository, prefix: 'Wiki', boundary };
if (action === 'approve') {
  const confirmation = approval.kind === 'lor-subject-admission-1' ? SUBJECT_CONFIRMATION : ADMISSION_CONFIRMATION;
  await Topic.approveAdmission(options, approval, confirmation);
} else if (action === 'save') {
  const writer = await Topic.open(options);
  const { operation_id, ...request } = approval;
  try { await writer.update({ ...request, via: 'agent', sourceRef: process.env.LOR_THREAD }, operation_id); }
  finally { await writer.close(); }
} else if (action === 'resume') await Topic.resumeAdmission(options, approval);
else throw Error('Unknown fixture operation');
throw Error('The requested interruption boundary was never reached');
