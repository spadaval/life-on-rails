// Fixture-only process death at the publisher's existing deterministic boundaries.
import { readFile } from 'node:fs/promises';
import { InstalledTopicWriter as Topic, ADMISSION_CONFIRMATION } from '../../scripts/installed-topic-writer.ts';
const [repository, approvalFile, stop, action] = process.argv.slice(2);
const approval = JSON.parse(await readFile(approvalFile, 'utf8'));
const boundary = async point => {
  if (point === stop) {
    process.send({ point });
    await new Promise(() => {});
  }
};
const options = { databaseUrl: process.env.DATABASE_URL, repository, prefix: 'Wiki', boundary };
if (action === 'approve') await Topic.approveAdmission(options, approval, ADMISSION_CONFIRMATION);
else if (action === 'resume') await Topic.resumeAdmission(options, approval);
else throw Error('Unknown fixture operation');
throw Error('The requested interruption boundary was never reached');
