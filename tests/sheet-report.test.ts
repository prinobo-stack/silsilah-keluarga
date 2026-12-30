import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {treeFixture} from "./fixtures/tree.ts";

const script = readFileSync("src/Laporan.gs","utf8");
test("laporan Drive memisahkan ID dengan nama sama dan mengikuti perubahan resmi",()=>{
  const state=treeFixture();
  const parent=state.persons.find(p=>p.id==="P")!;
  parent.address="Alamat contoh";
  parent.phone="081234";
  parent.name="=abc";
  state.persons.find(p=>p.id==="D")!.name="=abc";
  const report=()=>runInNewContext(script+"\ntabelKeluarga_(state,9)",{
    state,Utilities:{formatDate:(date:Date)=>date.toISOString()}
  });
  const tabs=report();
  assert.equal(Object.keys(tabs).length,7);
  assert.equal(tabs.Anggota.length,9);
  assert.equal(tabs.Anggota.filter((row:string[])=>row[0]==="=abc").length,2);
  assert.equal(tabs.Anggota.find((row:string[])=>row[10]==="D")[7],"Alamat contoh");
  assert.equal(tabs.Pasangan.length,2);
  parent.deletedAt=new Date().toISOString();
  const changed=report();
  assert.equal(changed.Anggota.length,8);
  assert.equal(changed.Pasangan.length,1);
  assert.equal(changed.Riwayat[1][3],"Dihapus");
});
