import { once } from "node:events";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createFamilyServer } from "../server/app.ts";
import { bridgeRequest } from "../server/netlify-bridge.ts";
import { createBackup, inspectBackup } from "../src/backup.ts";
import { treeFixture } from "./fixtures/tree.ts";

test("ruang keluarga privat, undangan sekali pakai, dan direktori Super Admin", {skip: !process.env.TEST_SPACES_DATABASE_URL}, async () => {
  const origin = "http://localhost";
  const app = await createFamilyServer({
    database: process.env.TEST_SPACES_DATABASE_URL!,
    origin, bootstrapToken:"test-activation-only", staticDir:"dist", enableFamilyRegistration:true,
  });
  app.listen(0,"127.0.0.1");
  await once(app,"listening");
  type Session = { cookie:string; id:string; familyCode?:string; platformAdmin?:boolean };
  const request = (path:string,data?:unknown, who?:Session, method?:string) => {
    const upload=data instanceof Uint8Array;
    return bridgeRequest(new Request(origin+"/api/"+path,{
      method:method || (data===undefined?"GET":"POST"),
      headers:{Origin:origin,...who?{Cookie:who.cookie,"X-Silsilah-Account":who.id}:{},...data===undefined?{}:{"Content-Type":upload?"application/zip":"application/json"}},
      body:data===undefined?undefined:upload?Buffer.from(data):JSON.stringify(data),
    }),"203.0.113.12",app.handleRequest);
  };
  async function account(r:Response, status:number):Promise<Session> {
    const raw=await r.json();
    assert.equal(r.status,status,JSON.stringify(raw));
    assert.match(r.headers.get("set-cookie")!,/HttpOnly/);
    const {id,familyCode,platformAdmin}=raw.user;
    return {cookie:r.headers.get("set-cookie")!.split(";")[0],id,familyCode,platformAdmin};
  }
  async function write(owner:Session, personName:string) {
    const sample=treeFixture();
    sample.persons[0].name=personName;
    sample.familyName=personName+" - Pohon";
    const zip=await createBackup(sample,async()=>"");
    const result=await request("snapshot?baseRevision=0",zip,owner,"PUT");
    assert.equal(result.status,200,await result.text());
  }
  async function read(owner:Session) {
    const r=await request("snapshot",undefined,owner);
    assert.equal(r.status,200);
    return (await inspectBackup(new Uint8Array(await r.arrayBuffer()))).state.persons.map(p=>p.name);
  }
  try{
    const pass="kata-sandi-data-uji-saja";
    assert.equal((await (await request("status")).json()).registrationOpen,false);
    const legacy=await account(await request("setup",{name:"Pemilik Lama",login:"admin",password:pass,code:"test-activation-only"}),201);
    await write(legacy,"Profil-Lama-Fiktif");
    assert.equal((await (await request("status")).json()).registrationOpen,true);
    const a=await account(await request("register-family",{name:"Admin Mawar",familyName:"Ruang Mawar",login:"admin",password:pass}),201);
    const b=await account(await request("register-family",{name:"Admin Melati",familyName:"Ruang Melati",login:"admin",password:"kata-sandi-melati-uji"}),201);
    assert.notEqual(a.familyCode,b.familyCode);
    assert.notEqual(a.id,b.id);
    assert.equal(a.platformAdmin,undefined);
    await write(a,"Profil-Mawar-Fiktif");
    await write(b,"Profil-Melati-Fiktif");
    assert.ok((await read(a)).includes("Profil-Mawar-Fiktif"));
    assert.ok(!(await read(a)).includes("Profil-Melati-Fiktif"));
    assert.ok((await read(b)).includes("Profil-Melati-Fiktif"));
    assert.ok(!(await read(b)).includes("Profil-Mawar-Fiktif"));
    assert.ok((await read(legacy)).includes("Profil-Lama-Fiktif"));
    assert.ok(!(await read(legacy)).includes("Profil-Mawar-Fiktif"));
    assert.equal((await request("snapshot")).status,401);
    assert.equal((await request("snapshot",undefined,{...a,cookie:b.cookie})).status,401);
    assert.equal((await request("snapshot",undefined,{...legacy,cookie:a.cookie})).status,401);
    assert.equal((await request("public/snapshot",undefined,a)).status,403);
    const publicLegacy=await request("public/snapshot");
    assert.equal(publicLegacy.status,200);
    const names=(await inspectBackup(new Uint8Array(await publicLegacy.arrayBuffer()))).state.persons.map(p=>p.name);
    assert.ok(!names.includes("Profil-Mawar-Fiktif") && !names.includes("Profil-Melati-Fiktif"));
    assert.equal((await request("privacy",{enabled:true,nicknames:true,photos:true},a)).status,403);
    assert.equal((await request("platform/families",undefined,a)).status,403);
    assert.equal((await request("platform/families")).status,401);
    const directory=await (await request("platform/families",undefined,legacy)).json();
    assert.equal(directory.rows.length,2);
    assert.deepEqual(directory.rows.map((row:Record<string,unknown>)=>Object.keys(row).sort()),Array(2).fill(["code","created_at","name","owner_name","share_allowed","share_nicknames","share_photos"]));
    assert.ok(!JSON.stringify(directory).includes("Profil-"));
    const modern=await account(await request("login",{familyCode:a.familyCode,login:"admin",password:pass}),200);
    assert.equal(modern.id,a.id);
    const old=await account(await request("login",{login:"admin",password:pass}),200);
    assert.equal(old.id,legacy.id);
    assert.equal(old.platformAdmin,true);
    assert.equal((await request("login",{familyCode:b.familyCode,login:"admin",password:pass})).status,401);
    const invitation=await request("invites",{},a);
    assert.equal(invitation.status,201);
    const {code}=await invitation.json();
    const join={familyCode:a.familyCode,code,name:"Anggota Uji",login:"anggota-uji",password:pass};
    assert.equal((await request("join-family",{...join,familyCode:b.familyCode})).status,400);
    const pending=await request("join-family",join);
    assert.equal(pending.status,202);
    assert.equal(pending.headers.get("set-cookie"),null);
    const credentials={familyCode:a.familyCode,login:join.login,password:pass};
    assert.equal((await request("login",credentials)).status,401);
    const stats=await (await request("platform/stats",undefined,legacy)).json();
    assert.equal(stats.pending,1);
    assert.equal((await request("platform/stats",undefined,a)).status,403);
    const {rows}=await (await request("member-requests",undefined,a)).json();
    assert.equal(rows.length,1);
    assert.ok(!("password" in rows[0]));
    const decision={id:rows[0].id,action:"approve"};
    assert.equal((await request("member-requests",decision,b)).status,409);
    assert.equal((await request("member-requests",decision,a)).status,200);
    assert.equal((await request("member-requests",decision,a)).status,409);
    const editor=await account(await request("login",credentials),200);
    assert.equal((await request("member-requests",undefined,editor)).status,403);
    const again=await (await request("invites",{},a)).json();
    assert.equal((await request("join-family",{...join,login:"ditolak",code:again.code})).status,202);
    const queue=await (await request("member-requests",undefined,a)).json();
    assert.equal((await request("member-requests",{id:queue.rows[0].id,action:"reject"},a)).status,200);
    assert.equal((await request("login",{...credentials,login:"ditolak"})).status,401);
    assert.equal(editor.familyCode,a.familyCode);
    const transfer=(key:string,action:string,revision?:number)=>bridgeRequest(new Request(origin+"/api/drive-transfer",{
      method:"POST",headers:{"Content-Type":"application/json","X-Silsilah-Backup":key},
      body:JSON.stringify({action,revision,folder:"folderForTest"})
    }),"203.0.113.12",app.handleRequest);
    assert.equal((await request("drive",{action:"pair"},editor)).status,403);
    assert.equal((await request("drive")).status,401);
    const pair=await (await request("drive",{action:"pair"},a)).json();
    assert.equal((await transfer(pair.code,"download")).status,403);
    const {token}=await (await transfer(pair.code,"pair")).json();
    assert.equal((await transfer(pair.code,"pair")).status,403);
    const backup=await transfer(token,"download",0);
    assert.equal(backup.status,200);
    const archive=await inspectBackup(new Uint8Array(await backup.arrayBuffer()));
    assert.equal(archive.state.persons[0].name,"Profil-Mawar-Fiktif");
    assert.equal((await transfer(token,"saved",999)).status,403);
    assert.equal((await transfer(token,"saved",1)).status,200);
    assert.equal((await (await request("drive",undefined,a)).json()).saved_revision,1);
    assert.equal((await (await request("drive",undefined,b)).json()).connected,false);
    assert.equal((await (await transfer(token,"download",1)).json()).unchanged,true);
    await request("drive",{action:"disconnect"},a);
    assert.equal((await transfer(token,"download")).status,403);
    assert.ok((await read(editor)).includes("Profil-Mawar-Fiktif"));
    assert.equal((await request("invites",{},editor)).status,403);
    assert.equal((await request("join-family",{...join,login:"anggota-lain"})).status,400);
    assert.equal((await request("logout",{},editor)).status,200);
    assert.equal((await request("snapshot",undefined,editor)).status,401);
    const publicList=async()=>{
      const r=await request("public/families");
      assert.equal(r.status,200);
      assert.match(r.headers.get("cache-control")??"",/no-store/);
      return (await r.json()).trees;
    };
    assert.deepEqual(await publicList(),[]);
    assert.equal((await request("privacy",{enabled:true,photos:false,nicknames:false},legacy)).status,200);
    assert.deepEqual(await publicList(),[{name:"Profil-Lama-Fiktif - Pohon",href:"#pohon-utama"}]);
    assert.equal((await request("privacy",{enabled:false,photos:false,nicknames:false},legacy)).status,200);
    assert.deepEqual(await publicList(),[]);
    const sharePolicy={code:a.familyCode,enabled:true,photos:false,nicknames:false};
    const shareAdmin="platform/families/sharing";
    const shareOwner="family-sharing";
    const shared=(token:string)=>bridgeRequest(new Request(origin+"/api/shared-tree",{headers:{"X-Silsilah-Share":token}}),"203.0.113.12",app.handleRequest);
    assert.equal((await request(shareOwner,{enabled:true},a)).status,403);
    assert.equal((await request(shareAdmin,sharePolicy)).status,401);
    assert.equal((await request(shareAdmin,sharePolicy,b)).status,403);
    assert.equal((await request(shareAdmin,sharePolicy,legacy)).status,200);
    const approved=await (await request(shareOwner,undefined,a)).json();
    assert.equal(approved.share_allowed,true);
    assert.equal(approved.share_token,null);
    assert.equal((await request(shareOwner,{enabled:true},b)).status,403);
    const published=await (await request(shareOwner,{enabled:true},a)).json();
    assert.match(published.share_token,/^[A-Za-z0-9_-]{43}$/);
    assert.deepEqual(await publicList(),[]);
    assert.equal((await request(shareOwner,{listed:true})).status,403);
    assert.equal((await request(shareOwner,{listed:true},b)).status,403);
    assert.equal((await request(shareOwner,{listed:true},a)).status,200);
    const listing=[{name:"Ruang Mawar",href:"#pohon-bersama="+published.share_token}];
    assert.deepEqual(await publicList(),listing);
    assert.equal((await request(shareOwner,{listed:false},a)).status,200);
    assert.deepEqual(await publicList(),[]);
    assert.equal((await request(shareOwner,{listed:true},a)).status,200);
    const sharedResponse=await shared(published.share_token);
    assert.equal(sharedResponse.status,200);
    assert.match(sharedResponse.headers.get("cache-control")??"",/no-store/);
    const sanitized=(await inspectBackup(new Uint8Array(await sharedResponse.arrayBuffer()))).state;
    assert.ok(sanitized.persons.some(p=>p.name==="Profil-Mawar-Fiktif"));
    assert.ok(!sanitized.persons.some(p=>p.name==="Profil-Melati-Fiktif"));
    assert.ok(sanitized.persons.every(p=>!p.nickname&&!p.photoId&&!p.address&&!p.nik&&!p.birth&&!p.notes));
    assert.equal((await request(shareAdmin,{...sharePolicy,nicknames:true},legacy)).status,200);
    assert.equal((await shared(published.share_token)).status,404);
    assert.deepEqual(await publicList(),[]);
    const renewed=await (await request(shareOwner,{enabled:true},a)).json();
    assert.notEqual(renewed.share_token,published.share_token);
    assert.equal((await request(shareOwner,{enabled:false},a)).status,200);
    assert.equal((await shared(renewed.share_token)).status,404);
    const latest=await (await request(shareOwner,{enabled:true},a)).json();
    assert.equal((await request(shareOwner,{listed:true},a)).status,200);
    assert.equal((await publicList()).length,1);
    const remove = {code:a.familyCode,action:"delete",confirmCode:a.familyCode};
    const archiveRoute="platform/families/status";
    assert.equal((await request(archiveRoute,remove)).status,401);
    assert.equal((await request(archiveRoute,remove,b)).status,403);
    assert.equal((await request(archiveRoute,{...remove,confirmCode:b.familyCode},legacy)).status,400);
    assert.equal((await request(archiveRoute,remove,legacy)).status,200);
    assert.equal((await shared(latest.share_token)).status,404);
    assert.deepEqual(await publicList(),[]);
    assert.equal((await request(archiveRoute,remove,legacy)).status,404);
    assert.equal((await request("me",undefined,a)).status,401);
    assert.equal((await request("snapshot",undefined,a)).status,401);
    assert.equal((await request("login",{familyCode:a.familyCode,login:"admin",password:pass})).status,401);
    assert.equal((await request("join-family",{...join,login:"anggota-setelah-hapus"})).status,400);
    assert.ok((await read(b)).includes("Profil-Melati-Fiktif"));
    assert.ok((await read(legacy)).includes("Profil-Lama-Fiktif"));
    const active = await (await request("platform/families",undefined,legacy)).json();
    const deleted = await (await request("platform/families?deleted=1",undefined,legacy)).json();
    assert.deepEqual(active.rows.map((r:{code:string})=>r.code),[b.familyCode]);
    assert.deepEqual(deleted.rows.map((r:{code:string})=>r.code),[a.familyCode]);
    assert.equal((await request(archiveRoute,{code:a.familyCode,action:"restore"},b)).status,403);
    assert.equal((await request(archiveRoute,{code:a.familyCode,action:"restore"},legacy)).status,200);
    assert.equal((await request("snapshot",undefined,a)).status,401);
    const restored=await account(await request("login",{familyCode:a.familyCode,login:"admin",password:pass}),200);
    assert.ok((await read(restored)).includes("Profil-Mawar-Fiktif"));
    const afterRestore=await (await request("platform/families?deleted=1",undefined,legacy)).json();
    assert.deepEqual(afterRestore.rows,[]);
    assert.equal((await shared(latest.share_token)).status,404);
    assert.deepEqual(await publicList(),[]);
  }finally{
    await new Promise<void>((resolve,reject)=>app.close(e=>e?reject(e):resolve()));
  }
});
