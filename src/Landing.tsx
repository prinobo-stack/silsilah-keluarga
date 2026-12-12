import { useRef, useState } from "react";
import "./landing.css";

import { demoRelationship, people } from "./demo-family";

type Choice = "create" | "invite";

export function Mark() {
  return <svg className="sl-logo" width="48" height="48" viewBox="0 0 48 48" aria-hidden="true">
    <path d="M24 43V24m0 11L13 24m11 7 11-10m-11 3V12m-5 31h10" fill="none" stroke="#685032" strokeWidth="3.5" strokeLinecap="round"/>
    <g fill="#2d7245"><ellipse cx="24" cy="9" rx="4" ry="7"/><ellipse cx="15" cy="13" rx="4" ry="6" transform="rotate(-30 15 13)"/><ellipse cx="34" cy="12" rx="4" ry="6" transform="rotate(30 34 12)"/><ellipse cx="8" cy="20" rx="4" ry="6" transform="rotate(-52 8 20)"/><ellipse cx="39" cy="20" rx="4" ry="6" transform="rotate(52 39 20)"/></g>
    <g fill="#6a9947"><ellipse cx="17" cy="21" rx="4" ry="6" transform="rotate(-35 17 21)"/><ellipse cx="30" cy="21" rx="4" ry="6" transform="rotate(35 30 21)"/><ellipse cx="11" cy="30" rx="3.5" ry="6" transform="rotate(-56 11 30)"/><ellipse cx="36" cy="29" rx="3.5" ry="6" transform="rotate(56 36 29)"/></g>
  </svg>;
}

export default function Landing({ login, enroll }: { login: () => void; enroll?: (choice: Choice) => void }) {
  const [selected, setSelected] = useState<number[]>([3, 4]);
  const [choice, setChoice] = useState<Choice>("create");
  const dialog = useRef<HTMLDialogElement>(null);
  const found = selected.length === 2 ? demoRelationship(selected[0], selected[1]) : null;
  function select(index: number) {
    setSelected((current) => current.includes(index)
      ? current.filter((id) => id !== index)
      : current.length === 2 ? [index] : [...current, index]);
  }
  function explain(next: Choice) {
    if(enroll){enroll(next);return;}
    setChoice(next);
    dialog.current?.showModal();
  }

  return <div className="sl-landing">
    <a className="sl-skip" href="#silsilah-hero">Lewati ke isi</a>
    <header className="sl-header">
      <span className="sl-brand"><Mark/> Silsilah Keluargaku</span>
      <button className="sl-btn sl-outline sl-login" onClick={login}>Masuk</button>
    </header>
    <main id="silsilah-hero" className="sl-main">
      <div className="sl-hero">
        <section aria-labelledby="sl-title" className="sl-intro">
          <p className="sl-kicker"><span aria-hidden="true">✦</span> RUANG UNTUK CERITA KELUARGA</p>
          <h1 id="sl-title">Kenali akar keluarga,<br/><em>simpan ceritanya.</em></h1>
          <p className="sl-lead">Telusuri siapa terhubung dengan siapa, dari satu generasi ke generasi berikutnya.</p>
          <div className="sl-actions">
            <button className="sl-btn sl-primary" onClick={() => explain("create")}>Buat Silsilah Keluarga</button>
            <button className="sl-btn sl-outline" onClick={() => explain("invite")}>Gabung lewat Undangan</button>
          </div>
          <p className="sl-note">Demo ini hanya menampilkan nama fiktif.</p>
        </section>

        <section className="sl-preview" aria-labelledby="sl-demo-title">
          <div className="sl-demo-head"><h2 id="sl-demo-title">Contoh Pohon Keluarga</h2><span>Data fiktif</span></div>
          <p className="sl-hint">Ketuk dua nama untuk melihat hubungan mereka.</p>
          <div className="sl-tree" aria-label="Pohon keluarga contoh">
            <svg viewBox="0 0 600 264" preserveAspectRatio="none" aria-hidden="true">
              <path className={found?.path.includes(0) ? "sl-active-line" : ""} d="M300 53V75"/>
              <path className={found?.path.includes(0) && found?.path.includes(1) ? "sl-active-line" : ""} d="M300 75H150V97"/>
              <path className={found?.path.includes(0) && found?.path.includes(2) ? "sl-active-line" : ""} d="M300 75H450V97"/>
              <path className={found?.path.includes(3) && found?.path.includes(1) ? "sl-active-line" : ""} d="M150 150V193"/>
              <path className={found?.path.includes(4) && found?.path.includes(2) ? "sl-active-line" : ""} d="M450 150V193"/>
            </svg>
            {people.map((person, index) => <button key={person.name} className={"sl-person sl-person-" + index} aria-pressed={selected.includes(index)} onClick={() => select(index)}><span aria-hidden="true">{person.initials}</span>{person.name}</button>)}
          </div>
          <div className="sl-answer" aria-live="polite">
            <h3>Apa Hubungan Kami?</h3>
            <p>{found?.title ?? (selected.length ? "Pilih satu nama lagi." : "Pilih dua nama di pohon.")}</p>
            {found && <small>{found.path.map((id) => people[id].name).join(" · ")}</small>}
          </div>
        </section>
      </div>
      <footer className="sl-footer">
        <span>✦ &nbsp; Kenali generasi</span>
        <span>♧ &nbsp; Jelajahi hubungan</span>
      </footer>
    </main>
    <dialog className="sl-dialog" ref={dialog} aria-labelledby="sl-dialog-title">
      <form method="dialog"><button className="sl-close" aria-label="Tutup">×</button></form>
      <h2 id="sl-dialog-title">{choice === "create" ? "Buat Silsilah Keluarga" : "Gabung lewat Undangan"}</h2>
      <p>{choice === "create" ? "Pembuatan keluarga baru belum dibuka di beranda ini. Untuk sekarang, coba pohon contoh tanpa memasukkan data keluarga." : "Untuk bergabung, minta akun dari admin keluarga Anda. Jika sudah punya akun, masuk dengan nama akun dan kata sandi Anda."}</p>
      {choice === "invite" ? <button className="sl-btn sl-primary" onClick={() => { dialog.current?.close(); login(); }}>Masuk ke akun</button> : <form method="dialog"><button className="sl-btn sl-primary">Kembali ke contoh</button></form>}
    </dialog>
  </div>;
}
