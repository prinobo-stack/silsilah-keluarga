import {useEffect, useState} from "react";
import {api} from "./online";

type Entry = {id:string; name:string; login:string; created_at:string};
const labels = {
  families:"Keluarga aktif", accounts:"Akun aktif", pending:"Pendaftaran menunggu",
  listed:"Ruang baru di daftar publik", deleted:"Keluarga terhapus"
};

export function FamilyAdmin({platform,refresh}:{platform:boolean;refresh?:()=>Promise<void>}) {
  const [stats,setStats] = useState<Record<string,number>>();
  const [rows,setRows] = useState<Entry[]>();
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  async function load() {
    if (platform) setStats(await api("platform/stats"));
    else setRows((await api("member-requests")).rows);
  }
  async function update(entry?: Entry, action?: "approve"|"reject") {
    if (entry && !confirm((action==="approve"?"Setujui":"Tolak")+" pendaftaran "+entry.name+" ("+entry.login+")?")) return;
    setBusy(true);
    setMessage("");
    try {
      if (entry) {
        await api("member-requests",{id:entry.id,action});
        setMessage(action==="approve"?"Akun aktif. Pilih jalur edit di daftar akun keluarga.":"Pendaftaran ditolak. Untuk mendaftar lagi diperlukan undangan baru.");
      }
      await load();
      if (entry && action==="approve") await refresh?.();
    } catch (e) {setMessage((e as Error).message);}
    finally {setBusy(false);}
  }
  useEffect(()=>{void update();},[platform]);
  return <section>
    <h2>{platform?"Dashboard Super Admin":"Persetujuan anggota"}</h2>
    {stats && <><dl style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(135px,1fr))",gap:10}}>
      {Object.entries(labels).map(([key,label])=><div className="card" key={key}>
        <dt>{label}</dt><dd style={{margin:0,fontSize:"1.7rem",fontWeight:700}}>{stats[key].toLocaleString("id-ID")}</dd>
      </div>)}
    </dl><p>Keluarga aktif mencakup Yaabaniina. Jumlah akun termasuk admin. Setiap admin keluarga memeriksa pendaftarannya sendiri.</p></>}
    {rows && <p>{rows.length ? rows.length+" pendaftaran menunggu pemeriksaan." : "Belum ada pendaftaran yang menunggu."}</p>}
    {rows?.map(entry=><article className="card" key={entry.id} style={{overflowWrap:"anywhere"}}>
      <strong>{entry.name}</strong> · {entry.login}
      <p>{new Date(entry.created_at).toLocaleString("id-ID")}</p>
      <button className="primary" disabled={busy} onClick={()=>void update(entry,"approve")}>Setujui</button>{" "}
      <button className="secondary" disabled={busy} onClick={()=>void update(entry,"reject")}>Tolak</button>
    </article>)}
    <p role="status">{message}</p>
    <button className="secondary" disabled={busy} onClick={()=>void update()}>{busy?"Memuat…":platform?"Perbarui statistik":"Perbarui pendaftaran"}</button>
  </section>;
}
