import type {ReactNode} from "react";
import { ArrowLeft } from "lucide-react";
import { Mark } from "./Landing";
import "./visitor.css";

export function VisitorFrame({home,children}:{home?:()=>void;children:ReactNode}){
  return <div className="sl-landing sl-visitor">
    <a className="sl-skip" href="#sl-visitor-content" onClick={e=>{
      e.preventDefault();document.getElementById("sl-visitor-content")?.focus();
    }}>Lewati ke isi</a>
    <header className="sl-header">
      <span className="sl-brand"><Mark/> Silsilah Keluargaku</span>
      {home&&<button type="button" className="sl-btn sl-outline sl-login" onClick={home}><ArrowLeft size={16} aria-hidden="true"/> Beranda</button>}
    </header>
    <main id="sl-visitor-content" className="sl-main" tabIndex={-1}>{children}
      <footer className="sl-footer">Silsilah Keluargaku · Cerita keluarga lintas generasi</footer>
    </main>
  </div>;
}
