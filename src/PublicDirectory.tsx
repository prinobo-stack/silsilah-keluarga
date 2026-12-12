import {useEffect,useState} from "react";

type Tree={name:string;href:string};
export function PublicDirectory({login,create}:{login:()=>void;create?:()=>void}){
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
  return <main style={{maxWidth:"42rem",margin:"0 auto",padding:"1.5rem 1rem"}}>
    <h1>Pohon keluarga publik</h1>
    {error?<div role="alert"><p>Daftar pohon keluarga belum bisa dimuat.</p>
      <button type="button" className="secondary" onClick={()=>{setError(false);setRetry(n=>n+1);}}>Coba lagi</button></div>
      :trees===null?<p role="status">Memuat daftar pohon keluarga…</p>
      :trees.length===0?<><p>Belum ada pohon keluarga yang diterbitkan.</p>
        {create&&<button type="button" className="primary" onClick={create}>Buat silsilah keluarga</button>}</>
      :<ul>{trees.map(t=><li key={t.href}><a href={t.href} onClick={e=>{
        if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
        e.preventDefault();window.location.hash=t.href;window.location.reload();
      }}>{t.name}</a></li>)}</ul>}
    <p><button type="button" className="secondary" onClick={login}>Masuk akun keluarga</button></p>
  </main>;
}
