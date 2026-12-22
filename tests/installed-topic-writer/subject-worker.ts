// Only launched from the checked, disposable installed publisher suite.
import { readFile } from "node:fs/promises";
import { PageWriter } from "../../scripts/page-writer-core.js";
import { SUBJECT_CONFIRMATION, SubjectAdmission } from "../../scripts/topic-admission.js";
import { checkedDatabase } from "./fixture.js";
import { subjectCore } from "./subject-fixture.js";

const databaseUrl = process.env.LOR_TOPIC_SOURCE_URL!;
const db = await checkedDatabase(databaseUrl);
await db.end();
const repository = process.env.LOR_ADMISSION_REPOSITORY!;
const approval = SubjectAdmission.parse(JSON.parse(await readFile(process.env.LOR_ADMISSION_APPROVAL!, "utf8")));
const boundary = async (point: string) => {
  if (point !== process.env.LOR_ADMISSION_POINT) return;
  process.send?.({ point });
  await new Promise<never>(() => {});
};
const core = subjectCore({ databaseUrl, repository, prefix: "Wiki", boundary, fileBoundary: boundary });
if (process.argv[2] === "resume") await PageWriter.resumeAdmission(core, approval);
else await PageWriter.approveAdmission(core, approval, SUBJECT_CONFIRMATION);
process.disconnect?.();
