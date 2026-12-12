import {useEffect,useState} from 'react';
import App from './App';
import {setWorkspace,completeSync,syncSnapshot,forgetWorkspace} from './storage';
import {inspectBackup} from './backup';

export function PublicTree({login,shareToken}:{login:()=>void;shareToken?:string}) {
 const [ready,setReady]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  let active=true,inFlight=false,revision=-1,policy="";
  const openWorkspace=async()=>{
   if(!shareToken){setWorkspace('public-tree','viewer');return;}
   const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(shareToken));
   if(active)setWorkspace('shared-tree-'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join(""),'viewer');
  };
  async function refresh(){
   if(inFlight)return;inFlight=true;
   try{
    const r=await fetch(shareToken?'/api/shared-tree':'/api/public/snapshot',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(30000),...(shareToken?{headers:{'X-Silsilah-Share':shareToken}}:{})});
    if(r.status===403 || (shareToken && r.status===404)){if(active){setReady(false);await forgetWorkspace();}revision=-1;policy="";throw Error('Akses pohon publik dinonaktifkan oleh admin. Silakan masuk dengan akun keluarga.');}
    if(!r.ok || !r.headers.get('content-type')?.includes('application/zip'))throw Error('Pohon publik belum dapat diambil. Pastikan server dan internet aktif.');
    const rev=Number(r.headers.get('X-Family-Revision'));
    if(!Number.isSafeInteger(rev)||rev<0)throw Error('Revisi pohon publik tidak valid.');
    const nextPolicy=r.headers.get("X-Family-Privacy")??"";
    if(rev!==revision||policy!==nextPolicy){
     const data=await inspectBackup(new Uint8Array(await r.arrayBuffer()));
     if(!active)return;
     const local=await syncSnapshot();if(!active)return;
     await completeSync(rev,local.meta.generation,data);
     revision=rev;policy=nextPolicy;if(active){setReady(true);window.dispatchEvent(new Event('family-refreshed'));}
    }
    if(active)setError('');
   }catch(e){if(active)setError((e as Error).message);}finally{inFlight=false;}
  }
  void openWorkspace().then(()=>{if(active)void refresh();}).catch(()=>{if(active)setError('Pohon belum bisa dibuka.');});const timer=setInterval(()=>{if(!document.hidden)void refresh();},30000);
  return()=>{active=false;clearInterval(timer);};
 },[shareToken]);
 return <><aside className="draft-banner"><strong>Pengunjung · lihat saja</strong><p>Masuk dengan akun keluarga untuk mengajukan perubahan.</p><button className="secondary" onClick={login}>Masuk akun keluarga</button> <a href="/#pohon-publik" onClick={e=>{e.preventDefault();window.location.hash="#pohon-publik";window.location.reload();}}>Daftar pohon publik</a></aside>{error&&<p role="alert" className="error">{error}</p>}{ready?<App readOnly publicView />:<p role="status">{error?'Coba muat ulang saat server terhubung.':'Memuat pohon keluarga…'}</p>}</>;
}
