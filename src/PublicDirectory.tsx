import {useEffect,useState} from "react";
import {ArrowRight, Globe2, Leaf, TreeDeciduous} from "lucide-react";
import { VisitorFrame } from "./VisitorFrame";

type Tree={name:string;href:string};
export function PublicDirectory({home,login,create}:{home:()=>void;login:()=>void;create?:()=>void}){
  const [trees,setTrees]=useState<Tree[]|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    void fetch("/api/public/families",{credentials:"omit",cache:"no-store",signal:controller.signal})
      .then(async r=>{if(!r.ok)throw Error();const data=await r.json();if(!Array.isArray(data.trees))throw Error();
        if(!controller.signal.aborted)setTrees(data.trees.filter((t:Tree)=>typeof t?.name==="string" &&
          (t.href==="#pohon-utama" || /^#pohon-bersama=[A-Za-z0-9_-]{43}$/.test(t.href))));})
      .catch(()=>{if(!controller.signal.aborted)setError(true);});
    return ()=>controller.abort();
  },[retry]);
  return <VisitorFrame home={home}>
    <div className="sl-entry sl-directory">
      <div className="sl-intro sl-entry-intro">
        <p className="sl-kicker"><Globe2 size={16} aria-hidden="true" /> JELAJAHI SILSILAH</p>
        <h1>Pohon keluarga <em>publik.</em></h1>
        <p className="sl-lead">Jelajahi pohon keluarga yang memang diterbitkan untuk umum. Tidak perlu masuk akun untuk melihatnya.</p>
        <button type="button" className="sl-btn sl-outline" onClick={login}>Masuk akun keluarga</button>
      </div>
      <section className="sl-access-card" aria-labelledby="sl-public-list">
        <div className="sl-entry-icon"><TreeDeciduous size={23} aria-hidden="true" /></div>
        <h2 id="sl-public-list">Pohon yang diterbitkan</h2>
        {error?<div className="sl-empty-card" role="alert"><p>Daftar pohon keluarga belum bisa dimuat.</p>
          <button type="button" className="sl-btn sl-outline" onClick={()=>{setError(false);setRetry(n=>n+1);}}>Coba lagi</button></div>
          :trees===null?<p role="status">Memuat daftar pohon keluarga.</p>
          :trees.length===0?<div className="sl-empty-card"><Leaf size={26} aria-hidden="true"/><p>Belum ada pohon keluarga yang diterbitkan.</p>
            {create&&<button type="button" className="sl-btn sl-primary" onClick={create}>Buat silsilah keluarga</button>}</div>
          :<ul className="sl-family-cards">{trees.map(t=><li key={t.href}><a href={t.href} onClick={e=>{
            if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
            e.preventDefault();window.location.hash=t.href;window.location.reload();
          }}><span className="sl-family-emblem"><TreeDeciduous size={21} aria-hidden="true"/></span>
            <span><strong>{t.name}</strong><small>Lihat pohon keluarga</small></span><ArrowRight size={18} aria-hidden="true"/></a></li>)}</ul>}
      </section>
    </div>
  </VisitorFrame>;
}
