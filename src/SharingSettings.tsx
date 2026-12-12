import {useState} from "react";
import {api} from "./online";

export interface SharingSettings {
  share_allowed:boolean;
  share_photos:boolean;
  share_nicknames:boolean;
  share_token?:string|null;
  share_listed?:boolean;
}

export function PlatformSharing({family}:{family:SharingSettings&{code:string}}) {
  const [enabled,setEnabled]=useState(family.share_allowed),[photos,setPhotos]=useState(family.share_photos),
    [nicknames,setNicknames]=useState(family.share_nicknames),[busy,setBusy]=useState(false),[note,setNote]=useState("");
  return <details><summary>Izin berbagi pohon</summary>
    <p>Admin keluarga tetap harus membuat tautan. Nama dan hubungan adalah isi dasar pohon.</p>
    <label><input type="checkbox" checked={enabled} disabled={busy} onChange={e=>setEnabled(e.target.checked)}/> Izinkan keluarga ini berbagi</label><br/>
    <label><input type="checkbox" checked={photos} disabled={busy||!enabled} onChange={e=>setPhotos(e.target.checked)}/> Izinkan foto profil</label><br/>
    <label><input type="checkbox" checked={nicknames} disabled={busy||!enabled} onChange={e=>setNicknames(e.target.checked)}/> Izinkan nama panggilan</label><br/>
    <button type="button" className="secondary" disabled={busy} onClick={async()=>{
      setBusy(true);setNote("");
      try {
        await api("platform/families/sharing",{code:family.code,enabled,photos:enabled&&photos,nicknames:enabled&&nicknames});
        if(!enabled){setPhotos(false);setNicknames(false);}
        setNote(enabled?"Izin disimpan.":"Izin dicabut dan tautan lama tidak berlaku.");
      }catch(e){setNote((e as Error).message);}finally{setBusy(false);}
    }}>Simpan izin</button>
    {note&&<p role="status">{note}</p>}
  </details>;
}

export function FamilySharing(){
  const [settings,setSettings]=useState<SharingSettings|null>(null),[busy,setBusy]=useState(false),[note,setNote]=useState("");
  async function update(change?:{enabled:boolean}|{listed:boolean}){
    setBusy(true);setNote("");
    try{setSettings(await api("family-sharing",change));}
    catch(e){setNote((e as Error).message);}finally{setBusy(false);}
  }
  const token=settings?.share_token;
  const link=token ? window.location.origin+"/#pohon-bersama="+token : "";
  return <section>
    <h3>Tautan lihat pohon</h3>
    <button type="button" className="secondary" disabled={busy} onClick={()=>void update()}>Periksa izin berbagi</button>
    {settings&&(!settings.share_allowed?<p>Super Admin belum memberi izin berbagi.</p>:<>
      <p>Yang tampil: nama dan hubungan{settings.share_photos?", foto profil":""}{settings.share_nicknames?", nama panggilan":""}. Siapa pun yang menerima tautan dapat melihat dan meneruskannya.</p>
      {link&&<label>Tautan lihat pohon <input readOnly value={link} onFocus={e=>e.target.select()}/></label>}
      <button type="button" className="secondary" disabled={busy} onClick={()=>{
        if(window.confirm(token?"Tutup akses dari tautan lama?":"Siapa pun yang menerima tautan bisa melihat pohon. Buat tautan?"))void update({enabled:!token});
      }}>{token?"Cabut tautan":"Buat tautan lihat pohon"}</button>
      {token&&<>
        <p>{settings.share_listed?"Pohon ini tampil di daftar umum.":"Pohon ini hanya bisa dibuka lewat tautan dan belum tampil di daftar umum."}</p>
        <button type="button" className="secondary" disabled={busy} onClick={()=>{
          if(settings.share_listed || window.confirm("Tampilkan nama keluarga dan tautan pohon dalam daftar yang bisa dilihat siapa pun tanpa login?"))
            void update({listed:!settings.share_listed});
        }}>{settings.share_listed?"Sembunyikan dari daftar umum":"Tampilkan di daftar umum"}</button>
      </>}
    </>)}
    {note&&<p role="alert">{note}</p>}
  </section>;
}
