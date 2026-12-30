import {test} from "node:test";
import assert from "node:assert/strict";
import {emptyAlerts,revisionAlert,updateAlerts} from "../src/proposal-alerts.ts";
import {driveScript} from "../src/drive-script.ts";
import {runInNewContext} from "node:vm";
import {createHash} from "node:crypto";

test("revisi resmi digabung, tidak berulang atau memberi notifikasi untuk kiriman sendiri",()=>{
  const start=revisionAlert(emptyAlerts(),{previous:0,revision:8});
  assert.equal(start.items.length,0);
  const next=revisionAlert(start,{previous:8,revision:11});
  assert.match(next.items[0].body,/3 revisi/);
  const polled=updateAlerts(next,[],"owner").state;
  assert.equal(revisionAlert(polled,{previous:8,revision:11}),polled);
  assert.equal(revisionAlert(polled,{previous:11,revision:12,own:true}).items.length,1);
});

test("skrip harian membuat satu pemicu dan satu ZIP untuk revisi yang sama",()=>{
  const props=new Map<string,string>();
  const files:string[]=[];
  const triggers:unknown[]=[];
  const trigger={timeBased:()=>trigger,atHour:()=>trigger,everyDays:()=>trigger,inTimezone:()=>trigger,
    create:()=>triggers.push(trigger),getHandlerFunction:()=>"cadangkanKeluarga"};
  const bytes=Buffer.from("archive");
  const sha=createHash("sha256").update(bytes).digest();
  const folder={getId:()=>"testFolderId",isTrashed:()=>false,
    getFilesByName:(name:string)=>({hasNext:()=>files.includes(name)}),
    createFile:(name:string)=>({setDescription:()=>files.push(name)})};
  let saved=0;
  const script=driveScript("https://example.org","test");
  runInNewContext(script+"\npasangCadangan(); pasangCadangan(); cadangkanKeluarga();",{
    PropertiesService:{getUserProperties:()=>({getProperty:(k:string)=>props.get(k),
      setProperty:(k:string,v:string)=>props.set(k,v),setProperties:(values:Record<string,string>)=>Object.entries(values).forEach(([k,v])=>props.set(k,v))})},
    DriveApp:{createFolder:()=>folder,getFolderById:()=>folder},
    LockService:{getUserLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
    ScriptApp:{getProjectTriggers:()=>triggers,newTrigger:()=>trigger},
    Utilities:{DigestAlgorithm:{SHA_256:1},computeDigest:()=>Array.from(sha)},
    UrlFetchApp:{fetch:(_:string,options:{payload:string})=>{
      const payload=JSON.parse(options.payload);
      if(payload.action==="saved")saved++;
      return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({token:"token",space:"main",unchanged:true}),
        getHeaders:()=>payload.revision===5?{}:{"X-Family-Revision":"5","X-Archive-Sha256":sha.toString("hex")},
        getBlob:()=>({getBytes:()=>bytes,setName:(name:string)=>name})};
    }}
  },{timeout:1500});
  assert.deepEqual(files,["Silsilah-r5.zip"]);
  assert.equal(saved,1);
  assert.equal(triggers.length,1);
});
