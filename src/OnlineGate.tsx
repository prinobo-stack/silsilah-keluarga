import {WhatsAppClaim,WhatsAppRequests} from "./WhatsAppInvite";
import { DriveBackup } from "./DriveBackup";
import {FamilyAdmin} from "./FamilyAdmin";
import { MemberPassword } from "./AccountSettings";
import { AccountSettings } from "./AccountSettings";
import { PublicTree } from "./PublicTree";
import { PublicDirectory } from "./PublicDirectory";
import { VisitorFrame } from "./VisitorFrame";
import { Globe2, LockKeyhole, Waypoints } from "lucide-react";
import { PlatformSharing, FamilySharing, type SharingSettings } from "./SharingSettings";
import Landing from "./Landing";
import { useEffect, useState, useRef, type FormEvent } from "react";
import { api, ApiError, setApiAccount, synchronize, waitForSync, type OnlineUser } from "./online";
import { setWorkspace, syncSnapshot, forgetWorkspace } from "./storage";
import App from "./App";
import {
  ProposalNotifications,
  forgetProposalAlerts,
} from "./ProposalNotifications";
import { ProposalPanel } from "./ProposalPanel";

const roles = {
  owner: "Admin / pemilik",
  editor: "Anggota keluarga",
  viewer: "Lihat saja",
};
const rememberedKey = "silsilah-web-account";
const loggedOutKey = "silsilah-web-explicit-logout";
export default function OnlineGate() {
  const invitation = /^#undang-wa=([A-Za-z0-9_-]{43})$/.exec(location.hash);
  return invitation ? <WhatsAppClaim token={invitation[1]}/> : <FamilyGate/>;
}
function FamilyGate() {
  const [notice,setNotice] = useState("");
  const [user, setUser] = useState<OnlineUser | null>(null),
    [ready, setReady] = useState(false),
    [setup, setSetup] = useState(false),
    [mode, setMode] = useState("login"),
    [error, setError] = useState(""),
    [registration, setRegistration] = useState(false),
    [justEnrolled, setJustEnrolled] = useState(false),
    [busy, setBusy] = useState(false);
  const [shareToken, setShareToken] = useState(() => /^#pohon-bersama=([A-Za-z0-9_-]{43})$/.exec(window.location.hash)?.[1]);
  const [guest, setGuest] = useState(window.location.hash === "#pohon-publik");
  const [mainPublic,setMainPublic]=useState(window.location.hash === "#pohon-utama");
  const [landing, setLanding] = useState(!["#masuk", "#bagikan", "#pohon-publik", "#pohon-utama"].includes(window.location.hash));
  function accept(u: OnlineUser) {
    localStorage.removeItem(loggedOutKey);
    setGuest(false);
    setApiAccount(u.id);
    setError("");
    setWorkspace(u.id + "-" + u.role, u.role);
    setUser(u);
    localStorage.setItem(rememberedKey, JSON.stringify(u));
  }
  useEffect(() => {
    void (async () => {
      if (shareToken || mainPublic || guest) {
        if(guest) void api("status").then(s=>setRegistration(s?.registrationOpen===true)).catch(()=>{});
        setReady(true);return;
      }
      const checkStatus = api("status").catch(()=>null);
      void checkStatus.then(status=>setRegistration(status?.registrationOpen === true));
      // If logout happened while offline, don't silently restore the cached
      // HttpOnly session when this page is opened again on the same device.
      if (localStorage.getItem(loggedOutKey) === "1") {
        localStorage.removeItem(rememberedKey);
        setReady(true);
        return;
      }
      try {
        const me = await api("me");
        accept(me.user);
      } catch (e) {
        if (!(e instanceof ApiError)) {
          try {
            const old = JSON.parse(
              localStorage.getItem(rememberedKey) ?? "null",
            );
            if (old?.id) accept(old);
          } catch {
            /* no cached session */
          }
        } else localStorage.removeItem(rememberedKey);
        try {
          const status=await checkStatus;
          if(!status) throw Error("Server belum terhubung.");
          setSetup(status.setupRequired);
          if (status.setupRequired) {setGuest(false);setLanding(false);setMode("setup");setError("");}
        } catch {
          setError(
            "Server belum terhubung. Salinan offline tersedia setelah pernah masuk pada perangkat ini.",
          );
        }
      } finally {
        setReady(true);
      }
    })();
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const d = new FormData(e.currentTarget);
    try {
      if ((mode === "register-family" || mode === "join-family") && d.get("password") !== d.get("passwordConfirmation"))
        throw Error("Konfirmasi kata sandi belum sama.");
      d.delete("passwordConfirmation");
      const result = await api(mode, Object.fromEntries(d.entries()));
      if (result.pending) {
        setNotice("Pendaftaran terkirim. Tunggu persetujuan admin, lalu masuk dengan kode keluarga "+d.get("familyCode")+" dan nama akun "+d.get("login")+".");
        setMode("login");
        return;
      }
      setNotice("");
      const previous = JSON.parse(
        localStorage.getItem(rememberedKey) ?? "null",
      );
      setWorkspace(result.user.id + "-" + result.user.role, result.user.role);
      if (previous?.id === result.user.id && previous.role !== result.user.role)
        await forgetWorkspace();
      accept(result.user);
      setJustEnrolled(mode==="register-family" || mode==="join-family");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    await waitForSync();
    const s = await syncSnapshot();
    if (
      s.meta.dirty &&
      !confirm(
        "Ada perubahan yang belum tersinkron. Cadangkan lewat Lainnya sebelum keluar. Tetap keluar dan hapus salinan offline di perangkat ini?",
      )
    )
      return;
    let serverLogout = true;
    try {
      await api("logout", {});
    } catch {
      serverLogout = false;
    }
    await forgetWorkspace();
    if (user) forgetProposalAlerts(user);
    setError(serverLogout
      ? "Anda sudah keluar dari akun."
      : "Anda sudah keluar dari perangkat ini. Server belum terjangkau, jadi sesi server akan ditutup saat Anda tersambung kembali dan keluar lagi.");
    if (!serverLogout) localStorage.setItem(loggedOutKey, "1");
    localStorage.removeItem(rememberedKey);
    setApiAccount();
    setJustEnrolled(false);
    setUser(null);
    setMode("login");
  }
  if (!ready)
    return (
      <div className="splash">
        <h1>Silsilah Bersama</h1>
        <p>Memeriksa akses keluarga…</p>
      </div>
    );
  if (shareToken) return <PublicTree shareToken={shareToken} login={()=>{
    window.history.replaceState(null,"","#masuk");setShareToken(undefined);setLanding(false);
  }} />;
  if (mainPublic) return <PublicTree login={()=>{window.history.replaceState(null,"","#masuk");setMainPublic(false);}} />;
  function goHome(){
    window.history.replaceState(null,"",window.location.pathname+window.location.search);
    setGuest(false);setLanding(true);setMode("login");setError("");
  }
  if (!user && guest) return <PublicDirectory home={goHome} login={()=>{
    window.history.replaceState(null,"","#masuk");setGuest(false);
  }} create={registration?()=>{
    window.history.replaceState(null,"","#masuk");setMode("register-family");setGuest(false);
  }:undefined} />;
  if (!user && landing) return <Landing login={() => {setMode("login");setLanding(false);}} enroll={registration ? choice=>{
    setError("");setMode(choice==="create"?"register-family":"join-family");setLanding(false);
  } : undefined} />;
  if (user)
    return (
      <>
        {justEnrolled && user.familyCode && <aside className="draft-banner" role="status">
          <strong>Ruang keluarga siap. Simpan kode keluarga: {user.familyCode}</strong>
          <p>Gunakan kode ini bersama nama akun dan kata sandi saat masuk lagi.</p>
          <button className="secondary" onClick={()=>setJustEnrolled(false)}>Sudah saya simpan</button>
        </aside>}
        <FamilyPanel
          user={user}
          logout={logout}
          onExpired={() => {
            localStorage.removeItem(rememberedKey);
            setApiAccount();
            setUser(null);
            setError("Sesi berakhir atau akses berubah. Masuk kembali.");
          }}
        />
        {user.role === "editor" && (
          <aside className="draft-banner">
            Profil di jalur Anda dapat diperbarui langsung saat sinkron. Perubahan di luar jalur dikirim ke admin.
          </aside>
        )}
        <App readOnly={user.role === "viewer"} privateFamily={Boolean(user.familyCode)} />
      </>
    );
  const enrolling=mode==="register-family" || mode==="join-family";
  return (
    <VisitorFrame home={setup ? undefined : goHome}>
      <div className="sl-entry sl-entry-login">
      <div className="sl-intro sl-entry-intro">
        <p className="sl-kicker"><LockKeyhole size={16} aria-hidden="true" /> RUANG KELUARGA</p>
        <h1>Kembali ke <em>pohon keluarga.</em></h1>
        <p className="sl-lead">Lanjutkan cerita keluarga dari generasi ke generasi, di ruang yang bisa dibuka oleh anggota yang diberi akses.</p>
        {!enrolling && !setup && <button type="button" className="sl-btn sl-outline" onClick={() => {
          window.history.replaceState(null,"","#pohon-publik");setGuest(true);
        }}><Globe2 size={17} aria-hidden="true" /> Lihat pohon yang dibagikan</button>}
      </div>
      <section className="sl-access-card" aria-labelledby="sl-access-title">
        <div className="sl-entry-icon"><Waypoints size={22} aria-hidden="true" /></div>
        <h2 id="sl-access-title">{setup ? "Aktifkan akun admin pertama" : mode==="register-family" ? "Buat Silsilah Keluarga" : mode==="join-family" ? "Gabung lewat Undangan" : "Masuk akun keluarga"}</h2>
        {mode==="login" && notice && <p role="status">{notice}</p>}
        {mode==="join-family" && <p>Admin keluarga perlu menyetujui pendaftaran sebelum Anda dapat masuk.</p>}
        <form key={mode} className="sl-access-form" onSubmit={submit}>
          {setup && <>
            <label>Nama lengkap<input name="name" required maxLength={100} autoComplete="name" /></label>
            <label>Token aktivasi server<input name="code" type="password" required minLength={32} autoComplete="off" spellCheck={false} /></label>
            <p className="muted">Masukkan BOOTSTRAP_TOKEN yang disimpan di Netlify. Token hanya digunakan untuk mengaktifkan admin pertama.</p>
          </>}
          {enrolling && <label>Nama lengkap<input name="name" required maxLength={100} autoComplete="name" /></label>}
          {mode==="register-family" && <label>Nama keluarga<input name="familyName" required maxLength={100} placeholder="Contoh: Keluarga Hasan" /></label>}
          {(mode==="join-family" || mode==="login") && <label>Kode keluarga {mode==="login" && "(kosongkan untuk akun Yaabaniina lama)"}
            <input name="familyCode" pattern="[A-Fa-f0-9]{12}" maxLength={12} required={mode==="join-family"} spellCheck={false} autoCapitalize="none" />
          </label>}
          {mode==="join-family" && <label>Kode undangan<input name="code" required maxLength={43} autoCapitalize="none" spellCheck={false} /></label>}
          <label>
            Nama akun
            <input
              name="login"
              required
              minLength={3}
              maxLength={120}
              autoComplete="username"
              placeholder="contoh: priyo"
            />
          </label>
          <label>
            Kata sandi
            <input
              name="password"
              aria-label="Kata sandi"
              type="password"
              required
              minLength={12}
              maxLength={128}
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
            />
            {mode!=="login" && <small>Minimal 12 karakter.</small>}
          </label>
          {enrolling && <label>Ulangi kata sandi<input name="passwordConfirmation" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>}
          {error && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
          <button className="sl-btn sl-primary" disabled={busy}>
            {busy
              ? "Memproses…"
              : mode === "login"
                ? "Masuk sekarang"
                : mode==="register-family" ? "Buat keluarga" : mode==="join-family" ? "Ajukan pendaftaran" : "Aktifkan admin"}
          </button>
        </form>
        <p className="muted">
          {enrolling ? "Pohon keluarga baru hanya dapat dilihat oleh akun yang diberi akses." : "Gunakan kode keluarga jika akun dibuat di ruang keluarga baru."}
        </p>
      </section>
      </div>
    </VisitorFrame>
  );
}

function FamilyPanel({
  user,
  logout,
  onExpired,
}: {
  user: OnlineUser;
  logout: () => Promise<void>;
  onExpired: () => void;
}) {
  const panel = useRef<HTMLDetailsElement>(null);
  const openProposals = () => {
    if (panel.current) panel.current.open = true;
    window.setTimeout(() => {
      window.dispatchEvent(new Event("proposal-refresh"));
      document
        .querySelector(".proposal-panel")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
  };
  const [status, setStatus] = useState("Memeriksa sinkronisasi…"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [conflict, setConflict] = useState(false),
    [members, setMembers] = useState<any[]>([]),
    [profiles, setProfiles] = useState<{id:string; name:string; birth:string}[]>([]),
    [audit, setAudit] = useState<any[]>([]);
  const [waCount,setWaCount] = useState(0);
  useEffect(()=>{
    const count=(e:Event)=>{const d=(e as CustomEvent).detail;if(d.account===user.id)setWaCount(d.count);};
    const synced=(e:Event)=>setStatus((e as CustomEvent).detail);
    window.addEventListener("wa-count",count);
    window.addEventListener("wa-synced",synced);
    return ()=>{window.removeEventListener("wa-count",count);window.removeEventListener("wa-synced",synced);};
  },[user.id]);
  const [invite,setInvite]=useState<string>("");
  const [directory,setDirectory]=useState<{rows:({name:string;owner_name:string;code:string}&SharingSettings)[];next:number|null}|null>(null);
  const [deletedDirectory, setDeletedDirectory] = useState(false);
  const [familyToDelete, setFamilyToDelete] = useState<string | null>(null);
  const [confirmFamilyCode, setConfirmFamilyCode] = useState("");
  const [directoryNote, setDirectoryNote] = useState("");
  async function loadDirectory(offset=0, deleted=deletedDirectory) {
    const result = await api("platform/families?offset="+offset+(deleted ? "&deleted=1" : ""));
    setDirectory(result);
    setDeletedDirectory(deleted);
    setFamilyToDelete(null);
    setConfirmFamilyCode("");
  }
  async function changeFamilyStatus(code: string, operation: "delete" | "restore") {
    await api("platform/families/status",{code,action:operation,confirmCode:confirmFamilyCode.trim()});
    setDirectoryNote(operation === "delete" ? "Keluarga dihapus dari daftar aktif. Akses online ditutup; data bisa dipulihkan." : "Keluarga dipulihkan. Anggota dapat masuk kembali.");
    setDirectory(null);
    setFamilyToDelete(null);
    await loadDirectory();
  }
  useEffect(() => {
    const open = () => {if(panel.current)panel.current.open=true;window.setTimeout(()=>document.getElementById("bagikan-keluarga")?.scrollIntoView({behavior:"smooth"}),0);};
    window.addEventListener("family-share-open",open);
    if(window.location.hash==="#bagikan")open();
    return()=>window.removeEventListener("family-share-open",open);
  }, []);
  async function sync(force = false) {
    if (document.querySelector('[role="dialog"]')) return;
    setBusy(true);
    setError("");
    try {
      setStatus(await synchronize(force));
      setConflict(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        onExpired();
        return;
      }
      setError((e as Error).message);
      setStatus(
        navigator.onLine ? "Belum tersinkron" : "Offline · salinan perangkat",
      );
      if (e instanceof ApiError && e.status === 409) setConflict(true);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const changed = () => {
      setStatus("Perubahan lokal menunggu sinkronisasi");
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (navigator.onLine && !document.hidden) void sync();
      }, 3000);
    };
    const online = () => void sync();
    const offline = () => setStatus("Offline · salinan perangkat");
    void sync();
    const interval = setInterval(() => {
      if (navigator.onLine && !document.hidden) void sync();
    }, 30000);
    window.addEventListener("family-dirty", changed);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener("family-dirty", changed);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, []);
  async function action(job: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await job();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const duplicateNames = new Set<string>();
  for (let i = 1; i < profiles.length; i++) {
    if (profiles[i].name === profiles[i-1].name) duplicateNames.add(profiles[i].name);
  }
  async function loadMembers() {
    const r = await api("members");
    setMembers(r.users);
    setProfiles((r.profiles ?? []).sort((a:{name:string}, b:{name:string}) => a.name.localeCompare(b.name, "id")));
    setAudit(r.audit);
  }
  return (
    <>
      <ProposalNotifications
        key={user.id + user.role}
        user={user}
        onOpen={openProposals}
      />
      <details className="online-panel" ref={panel}>
        <summary>
          <span>
            <strong>Keluarga Bersama</strong> · {user.name}{" "}
            <small>{roles[user.role]}</small>
            {waCount>0&&<strong> · {waCount} pendaftaran WhatsApp</strong>}
          </span>
          <span className="sync-status" role="status">
            {status}
          </span>
        </summary>
        <div className="online-panel-body">
          {user.role==="owner"&&<WhatsAppRequests refresh={loadMembers} count={waCount} changed={setWaCount}/>}
          <p>
            Sinkronisasi otomatis saat halaman aktif, sekitar setiap 30 detik
            dan setelah perubahan. Jika offline, perubahan pengelola tersimpan
            di perangkat hingga tersambung kembali.
          </p>
          {user.role === "editor" && (
            <p className="proposal-note">
              Admin memilih profil awal jalur Anda. Jalur mencakup profil itu dan seluruh keturunannya. Penghapusan profil dan perubahan data bersama memerlukan persetujuan admin. Jika belum memiliki jalur, semua perubahan menjadi usulan.
            </p>
          )}
          {user.role === "viewer" && (
            <p className="muted">
              Akun lihat saja. Kolom NIK dan alamat tidak dibagikan kepada akun
              ini.
            </p>
          )}
          {error && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
          <div className="profile-actions">
            <button
              className="primary"
              disabled={busy}
              onClick={() => void sync()}
            >
              Sinkronkan sekarang
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => void logout()}
            >
              Keluar akun
            </button>
          </div>
          {conflict && (
            <div className="conflict-box">
              <p>
                Salinan lokal belum dapat menjadi data resmi. Simpan salinan
                lokal sebelum mengambil data resmi terbaru; setelah itu,
                perbarui kembali usulan yang masih diperlukan. Tidak ada
                penggabungan otomatis pada versi ini.
              </p>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => {
                  if (
                    confirm(
                      "Unduh salinan lokal, pastikan ZIP tersimpan, lalu ambil data server? Data lokal akan diganti. Untuk membandingkan dahulu, batalkan dan buat cadangan melalui Lainnya.",
                    )
                  )
                    void sync(true);
                }}
              >
                Cadangkan lokal dan ambil versi server
              </button>
            </div>
          )}
          {user.familyCode && <p className="muted">Ruang privat · Kode keluarga: <strong>{user.familyCode}</strong>. Simpan kode ini untuk masuk kembali.</p>}
          {user.platformAdmin && <section>
            <FamilyAdmin platform key={directoryNote} />
            <h3>Daftar keluarga</h3>
            <p className="muted">Daftar ruang dan adminnya saja. Isi pohon dan foto keluarga tidak ditampilkan.</p>
            <button className="secondary" disabled={busy} onClick={()=>void action(()=>loadDirectory(0,false))}>Lihat daftar keluarga</button>
            <button className="secondary" disabled={busy} onClick={()=>void action(()=>loadDirectory(0,!deletedDirectory))}>{deletedDirectory ? "Lihat keluarga aktif" : "Lihat keluarga terhapus"}</button>
            {directoryNote && <p role="status">{directoryNote}</p>}
            {directory && <h3>{deletedDirectory ? "Keluarga terhapus" : "Keluarga aktif"}</h3>}
            {directory && (directory.rows.length ? <ul>{directory.rows.map(f=><li key={f.code}>
              <strong>{f.name}</strong> · Admin: {f.owner_name} · <code>{f.code}</code>
              {!deletedDirectory && <PlatformSharing family={f} />}
              {deletedDirectory ? <button type="button" className="secondary" disabled={busy} onClick={()=>{
                if (window.confirm("Pulihkan ruang keluarga "+f.name+" ("+f.code+")?")) void action(()=>changeFamilyStatus(f.code,"restore"));
              }}>Pulihkan</button> : <button type="button" className="secondary" disabled={busy} onClick={()=>{
                setFamilyToDelete(f.code); setConfirmFamilyCode(""); setDirectoryNote("");
              }}>Hapus Keluarga</button>}
              {!deletedDirectory && familyToDelete === f.code && <div>
                <p>Akses online semua akun di ruang ini ditutup. Pohon dan foto tidak dihapus permanen.</p>
                <label>Untuk mengonfirmasi, ketik kode <code>{f.code}</code>
                  <input value={confirmFamilyCode} onChange={e=>setConfirmFamilyCode(e.target.value)}
                    autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={busy} />
                </label>
                <button type="button" className="secondary" disabled={busy || confirmFamilyCode.trim() !== f.code}
                  onClick={()=>void action(()=>changeFamilyStatus(f.code,"delete"))}>Konfirmasi hapus</button>
                <button type="button" className="secondary" disabled={busy} onClick={()=>{setFamilyToDelete(null); setConfirmFamilyCode("");}}>Batal</button>
              </div>}
            </li>)}</ul> : <p>{deletedDirectory ? "Belum ada keluarga terhapus." : "Belum ada keluarga baru."}</p>)}
            {directory?.next != null && <button className="secondary" disabled={busy} onClick={()=>void action(()=>loadDirectory(directory.next!))}>Halaman berikutnya</button>}
          </section>}
          {user.role === "owner" && (
            <section>
              <h2 id="bagikan-keluarga">Akun dan tautan keluarga</h2>
              <DriveBackup key={user.id} />
              {user.familyCode && <><FamilyAdmin platform={false} refresh={loadMembers} /><FamilySharing /></>}
              {user.familyCode && <><button className="secondary" disabled={busy} onClick={()=>void action(async()=>setInvite((await api("invites",{})).code))}>Buat kode undangan</button>
                {invite && <p>Bagikan kode keluarga <strong>{user.familyCode}</strong> dan kode undangan <input aria-label="Kode undangan" readOnly value={invite} onFocus={e=>e.currentTarget.select()} /> hanya kepada penerima. Berlaku 24 jam dan satu kali pakai.</p>}</>}
              <AccountSettings busy={busy} action={action} refresh={loadMembers} />
              <button className="secondary full" disabled={busy} onClick={() => void action(loadMembers)}>Lihat akun keluarga</button>
              {members.map((m) => (
                <div className="online-member" key={m.id}>
                  <span>
                    <strong>{m.name}</strong>
                    <small>
                      {m.login} · {roles[m.role as keyof typeof roles]}
                      {!m.active ? " · Nonaktif" : ""}
                    </small>
                  </span>
                  {m.role !== "owner" && (
                    <>
                      {m.role === "editor" && <label>Jalur edit untuk {m.name}
                        <select disabled={busy} value={m.branch_id ?? ""} onChange={e => {
                          const branchId = e.target.value || null;
                          void action(async () => {
                            await api("member-branch", {id: m.id, branchId});
                            await loadMembers();
                          });
                        }}>
                          <option value="">Tanpa jalur · semua perubahan diusulkan</option>
                          {m.branch_id && !profiles.some(p => p.id === m.branch_id) && <option value={m.branch_id}>Profil sudah tidak aktif</option>}
                          {profiles.map(p => <option key={p.id} value={p.id}>{p.name}{p.birth ? " · " + p.birth : ""}{duplicateNames.has(p.name) ? " · " + p.id : ""}</option>)}
                        </select></label>}
                      <MemberPassword id={m.id} name={m.name} busy={busy} action={action} />
                      <select
                        aria-label={"Peran " + m.name}
                        value={m.role}
                        disabled={busy}
                        onChange={(e) => {
                          const role = e.target.value;
                          void action(async () => {
                            await api("member", {
                              id: m.id,
                              role,
                              active: !!m.active,
                            });
                            await loadMembers();
                          });
                        }}
                      >
                        <option value="viewer">Lihat saja</option>
                        <option value="editor">Anggota keluarga</option>
                      </select>
                      <button
                        className="secondary"
                        disabled={busy}
                        onClick={() =>
                          void action(async () => {
                            await api("member", {
                              id: m.id,
                              role: m.role,
                              active: !m.active,
                            });
                            await loadMembers();
                          })
                        }
                      >
                        {m.active ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                    </>
                  )}
                </div>
              ))}
              {!!audit.length && (
                <details>
                  <summary>Aktivitas terakhir</summary>
                  {audit.map((a, i) => (
                    <p className="muted" key={i}>
                      {new Date(a.at).toLocaleString("id-ID")} · {a.action}
                    </p>
                  ))}
                </details>
              )}
            </section>
          )}
          <ProposalPanel user={user} afterDecision={() => void sync()} />
          <details>
            <summary>Ganti kata sandi</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                const form = e.currentTarget;
                void action(async () => {
                  await api("password", Object.fromEntries(d.entries()));
                  form.reset();
                  setStatus(
                    "Kata sandi diperbarui; perangkat lain perlu masuk kembali.",
                  );
                });
              }}
            >
              <label>
                Kata sandi lama
                <input
                  name="oldPassword"
                  type="password"
                  autoComplete="current-password"
                  required
                  minLength={12}
                />
              </label>
              <label>
                Kata sandi baru
                <input
                  name="password"
                  aria-label="Kata sandi baru"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={12}
                  maxLength={128}
                />
              </label>
              <button className="secondary" disabled={busy}>
                Simpan kata sandi
              </button>
            </form>
          </details>
        </div>
      </details>
    </>
  );
}
