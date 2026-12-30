import {useState} from "react";
import {api} from "./online";
import {driveScript} from "./drive-script";

interface DriveStatus {
  connected:boolean;
  pairing?:boolean;
  saved_at?:string;
  saved_revision?:number;
  last_check?:string;
  folder?:string;
}

export function DriveBackup() {
  const [status,setStatus] = useState<DriveStatus>();
  const [script,setScript] = useState("");
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  async function run(action:"pair"|"disconnect"|"status") {
    if (action==="disconnect" && !confirm("Cabut akses Google Drive untuk cadangan berikutnya? ZIP yang sudah tersimpan tetap ada.")) return;
    setBusy(true);
    setMessage("");
    try {
      if (action==="pair") {
        const result = await api("drive",{action});
        setScript(driveScript(location.origin,result.code));
      }
      const data = await api("drive",action==="disconnect"?{action}:undefined);
      setStatus(data);
      if (!data.pairing) setScript("");
    } catch(e) {setMessage((e as Error).message);}
    finally {setBusy(false);}
  }
  return <details onToggle={e=>{if(e.currentTarget.open) void run("status"); else setScript("");}}>
    <summary>Cadangan otomatis Google Drive</summary>
    <p>Setiap hari sekitar pukul 02.00 WIB, simpan revisi baru sebagai ZIP berisi data resmi dan foto keluarga. Akun dan kata sandi tidak disertakan.</p>
    {status && <>
      <strong>{status.connected?"Drive terhubung":status.pairing?"Menunggu pemasangan":"Belum terhubung"}</strong>
      {status.last_check && <p>Pemeriksaan terakhir · {new Date(status.last_check).toLocaleString("id-ID")}</p>}
      {status.saved_at && <p>ZIP terakhir · revisi {status.saved_revision} · {new Date(status.saved_at).toLocaleString("id-ID")}</p>}
      {status.folder && <p><a href={"https://drive.google.com/drive/folders/"+status.folder} target="_blank" rel="noreferrer">Buka folder cadangan</a></p>}
      {status.connected && !status.saved_at && <p>Belum ada ZIP yang dikonfirmasi tersimpan.</p>}
      <button className="secondary" disabled={busy} onClick={()=>void run("pair")}>{status.connected || status.pairing?"Buat skrip pengganti":"Siapkan cadangan"}</button>
      {(status.connected || status.pairing) && <button className="secondary" disabled={busy} onClick={()=>void run("disconnect")}>Cabut akses</button>}
    </>}
    {script && <>
      <ol>
        <li>Salin skrip pribadi ini dalam 15 menit. Jangan bagikan karena kode sekali pakai memberi akses ke data lengkap keluarga.</li>
        <li>Buka <a href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer">proyek Google Apps Script baru</a> di akun pribadi. Ganti isi Kode.gs dengan skrip ini, lalu simpan.</li>
        <li>Pilih <b>pasangCadangan</b>, tekan Jalankan dan beri izin Google. Pemasangan yang berhasil menggantikan koneksi sebelumnya.</li>
        <li>Kembali ke sini dan tekan Periksa status untuk melihat hasil pertama.</li>
      </ol>
      <textarea aria-label="Skrip pribadi Google Drive" readOnly value={script} rows={5} onFocus={e=>e.target.select()}/>
      <button className="primary" onClick={async()=>{
        try {await navigator.clipboard.writeText(script);setMessage("Skrip disalin.");}
        catch {setMessage("Pilih seluruh isi kolom skrip, lalu salin.");}
      }}>Salin skrip</button>
    </>}
    <button className="secondary" disabled={busy} onClick={()=>void run("status")}>{busy?"Memeriksa…":"Periksa status"}</button>
    <p role="status">{message}</p>
  </details>;
}
