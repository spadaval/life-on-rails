import { readFile, writeFile, mkdir } from "node:fs/promises";
import { InstalledTopicWriter as Topic, ADMISSION_CONFIRMATION } from "../../scripts/installed-topic-writer.js";
const approval=JSON.parse(await readFile(process.env.LOR_ADMISSION_APPROVAL!,"utf8"));
const boundary=async(point:string)=>{
  if(point==="after-ref" && process.env.LOR_ADMISSION_RACE==="1") {
    const file=process.env.LOR_ADMISSION_REPOSITORY!+"/Wiki/authored/projects/observatory.md";
    await mkdir(file.slice(0,file.lastIndexOf("/")),{recursive:true}); await writeFile(file,"Raced admission file\r\n");
  }
if(point===process.env.LOR_ADMISSION_POINT){process.send?.({point});await new Promise(()=>{});}};
await Topic.approveAdmission({databaseUrl:process.env.LOR_TOPIC_SOURCE_URL!,repository:process.env.LOR_ADMISSION_REPOSITORY!,prefix:"Wiki",boundary,fileBoundary:boundary},approval,ADMISSION_CONFIRMATION);
process.disconnect?.();
