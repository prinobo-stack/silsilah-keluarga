import { useEffect, useState } from "react";
import {
  CheckCircle2,
  MessageCircle,
  ShieldCheck,
  UserRoundPlus,
} from "lucide-react";
import type { Person } from "./domain";
import { api, synchronize, waitForSync } from "./online";
import { waNumber } from "./wa-number";
import { VisitorFrame } from "./VisitorFrame";

const notify = () => window.dispatchEvent(new Event("wa-changed"));
const time = (n: number) =>
  new Date(n).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });
export function InviteSender({
  person,
  close,
}: {
  person: Person;
  close?: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [invite, setInvite] = useState<{
    href: string;
    message: string;
    expires: number;
    proposed: boolean;
  }>();
  const number = waNumber(person.phone);
  if (!person.phone?.trim() || person.status === "deceased" || person.deletedAt)
    return null;
  async function prepare() {
    setBusy(true);
    setError("");
    try {
      if (!navigator.onLine)
        throw Error(
          "Sambungkan internet dahulu. Undangan juga bisa dibuat dari profil anggota.",
        );
      await waitForSync();
      const status = await synchronize();
      window.dispatchEvent(new CustomEvent("wa-synced", { detail: status }));
      const input = {
        person: person.id,
        phone: person.phone,
        name: person.name,
      };
      let result = await api("wa/invite", input);
      if (result.confirm) {
        if (
          !confirm(
            "Masih ada undangan aktif. Buat undangan baru dan batalkan tautan sebelumnya?",
          )
        )
          return;
        result = await api("wa/invite", { ...input, replace: result.confirm });
      }
      if (!result.token || result.number !== number)
        throw Error("Data berubah. Periksa kembali nomor tujuan.");
      const link = location.origin + "/#undang-wa=" + result.token;
      const message = [
        "Assalamu’alaikum, " + person.name.replace(/[\r\n]+/g, " ") + ".",
        "Mari lengkapi silsilah keluarga di Yaabaniina, baik ke atas (orang tua dan leluhur) maupun ke bawah (anak dan cucu).",
        "Nama akun: " + result.login,
        "Buka tautan pribadi ini untuk mendapatkan kata sandi dan mengajukan akun anggota keluarga:",
        link,
        "Tautan berlaku 24 jam dan hanya bisa dipakai satu kali. Jangan teruskan kepada orang lain.",
        "Setelah admin menyetujui, masuk di " + location.origin + "/#masuk",
        ...(result.admin
          ? ["Bantuan admin keluarga (opsional): https://wa.me/" + result.admin]
          : []),
      ].join("\n\n");
      setInvite({
        message,
        expires: result.expires,
        proposed: result.proposed,
        href:
          "https://wa.me/" + number + "?text=" + encodeURIComponent(message),
      });
      notify();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="profile-share" style={{ overflowWrap: "anywhere" }}>
      <h3>Undang lewat WhatsApp</h3>
      <p>
        <strong>{person.name}</strong> · {number ? "+" + number : person.phone}
      </p>
      {!number ? (
        <p role="alert">
          Periksa nomor HP. Gunakan 08…, 628…, atau nomor internasional dengan
          tanda +.
        </p>
      ) : invite ? (
        <>
          {invite.proposed && (
            <p className="proposal-note">
              Admin perlu menyetujui profil baru sebelum akun dapat diaktifkan.
            </p>
          )}
          <p>
            Undangan berlaku hingga {time(invite.expires)}. Tekan Kirim di
            WhatsApp untuk mengirim pesan.
          </p>
          <details>
            <summary>Pratinjau pesan</summary>
            <p style={{ whiteSpace: "pre-line" }}>{invite.message}</p>
          </details>
          <p>
            <a
              className="primary profile-whatsapp"
              tabIndex={0}
              href={invite.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={18} />
              Buka WhatsApp
            </a>
          </p>
        </>
      ) : (
        <>
          <p>
            Pastikan nomor ini milik penerima dan ia bersedia menerima undangan.
            Aplikasi menyiapkan pesan pribadi. Akun hanya aktif setelah admin
            menyetujui.
          </p>
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={prepare}
          >
            <MessageCircle size={18} />
            {busy ? "Menyiapkan…" : "Siapkan undangan WhatsApp"}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
      {close && (
        <button
          type="button"
          className="secondary"
          style={{ margin: 8 }}
          onClick={close}
        >
          {invite ? "Tutup" : "Nanti saja"}
        </button>
      )}
    </section>
  );
}

type Entry = {
  id: string;
  login: string;
  inviter: string;
  name: string;
  phone: string;
  pending: boolean;
  ready: boolean;
  expires: number;
};
function AdminContact() {
  const [number, setNumber] = useState("");
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState("");
  useEffect(() => {
    let active = true;
    void api("wa/contact")
      .then((r) => {
        if (active) {
          setNumber(r.number ? "+" + r.number : "");
          setLoading(false);
        }
      })
      .catch((e) => {
        if (active) setNote(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <form
      className="proposal-item"
      onSubmit={async (e) => {
        e.preventDefault();
        setNote("");
        setBusy(true);
        try {
          const r = await api("wa/contact", { number });
          setNumber(r.number ? "+" + r.number : "");
          setNote(
            r.number
              ? "Nomor admin tersimpan. Undangan baru akan mencantumkan kontak ini."
              : "Nomor admin dihapus dari undangan baru.",
          );
        } catch (e) {
          setNote((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Nomor WhatsApp admin (opsional)
        <input
          type="tel"
          inputMode="tel"
          maxLength={40}
          autoComplete="off"
          disabled={loading || busy}
          placeholder="Contoh 0812 3456 7890"
          value={number}
          onChange={(e) => {
            setNumber(e.target.value);
            setNote("");
          }}
        />
      </label>
      <p>
        Nomor ini menjadi kontak bantuan di undangan keluarga. Kosongkan dan
        simpan untuk menghapusnya. Pengirim tetap menggunakan WhatsApp di
        perangkatnya.
      </p>
      <button type="submit" className="secondary" disabled={loading || busy}>
        {busy ? "Menyimpan…" : "Simpan nomor admin"}
      </button>
      {note && <p role="status">{note}</p>}
    </form>
  );
}
export function WhatsAppRequests({
  refresh,
  count,
  changed,
}: {
  refresh: () => Promise<void>;
  count: number;
  changed: (n: number) => void;
}) {
  const [rows, setRows] = useState<Entry[]>([]),
    [busy, setBusy] = useState(false),
    [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  async function load() {
    const data = await api("wa/requests");
    setRows(data.rows);
    changed(data.rows.filter((r: Entry) => r.pending).length);
  }
  async function update(entry?: Entry, action?: "approve" | "reject") {
    if (
      entry &&
      !confirm(
        (action === "approve"
          ? "Aktifkan akun dan beri akses edit pada jalur " +
            entry.name +
            " beserta keturunannya"
          : "Batalkan akses untuk " + entry.login) + "?",
      )
    )
      return;
    setBusy(true);
    setMessage("");
    try {
      if (entry) {
        await api("wa/requests", { id: entry.id, action });
        setMessage(
          action === "approve"
            ? "Akun aktif. Jalur edit sudah terhubung."
            : "Undangan atau pendaftaran dibatalkan.",
        );
      }
      await load();
      if (action === "approve") await refresh();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!open) return;
    const reload = () => {
      void load().catch((e) => setMessage(e.message));
    };
    reload();
    window.addEventListener("wa-changed", reload);
    return () => window.removeEventListener("wa-changed", reload);
  }, [open, count]);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <strong>Undangan WhatsApp · {count} menunggu persetujuan</strong>
      </summary>
      {open && <AdminContact />}
      <h3>Persetujuan akun</h3>
      <p>
        Tautan bisa diteruskan. Periksa identitas penerima dan pengundang. Akun
        yang disetujui dapat melihat data keluarga dan mengedit profilnya
        beserta keturunannya. Perubahan di luar jalur tetap berupa usulan.
      </p>
      {rows.map((r) => (
        <article
          className="proposal-item"
          key={r.id}
          style={{ overflowWrap: "anywhere" }}
        >
          <h3>
            {r.name} {r.phone && " · " + r.phone}
          </h3>
          <p>
            {r.login} · Diundang oleh {r.inviter}
          </p>
          <p>
            {r.pending ? "Menunggu persetujuan" : "Menunggu penerima mendaftar"}{" "}
            · hingga {time(r.expires)}
          </p>
          {!r.ready && (
            <p className="proposal-note">
              Periksa usulan profil terlebih dahulu. Jika data atau akses
              pengundang berubah, batalkan undangan.
            </p>
          )}
          {r.pending && (
            <button
              className="primary"
              disabled={busy || !r.ready}
              onClick={() => void update(r, "approve")}
            >
              Setujui akun
            </button>
          )}{" "}
          <button
            className="secondary"
            disabled={busy}
            onClick={() => void update(r, "reject")}
          >
            {r.pending ? "Tolak" : "Batalkan undangan"}
          </button>
        </article>
      ))}
      {!rows.length && !busy && !message && (
        <p>Belum ada undangan aktif. Buka profil anggota untuk mengundang.</p>
      )}
      <p role="status">{message}</p>
      <button
        disabled={busy}
        className="secondary"
        onClick={() => void update()}
      >
        {busy ? "Memuat…" : "Perbarui daftar"}
      </button>
    </details>
  );
}

type Access = { login: string; familyCode: string; admin?: string };
export function WhatsAppClaim({ token }: { token: string }) {
  const [access, setAccess] = useState<Access>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false),
    [visible, setVisible] = useState(false),
    [copied, setCopied] = useState(false);
  const [password, setPassword] = useState(() =>
    crypto.randomUUID().replaceAll("-", "").slice(0, 24),
  );
  useEffect(() => {
    let alive = true;
    void api("wa/claim", { token })
      .then((a) => {
        if (alive) setAccess(a);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [token]);
  const home = () => location.replace("/#masuk");
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        [
          "Yaabaniina",
          access?.familyCode ? "Kode keluarga: " + access.familyCode : "",
          "Nama akun: " + access?.login,
          "Kata sandi: " + password,
        ]
          .filter(Boolean)
          .join("\n"),
      );
      setCopied(true);
    } catch {
      setError("Tekan Tampilkan dan simpan data masuk secara pribadi.");
    }
  }
  return (
    <VisitorFrame
      home={() => {
        history.replaceState(null, "", "/");
        location.reload();
      }}
    >
      <div className="sl-entry">
        <div className="sl-intro sl-entry-intro">
          <p className="sl-kicker">
            <ShieldCheck size={18} /> UNDANGAN KELUARGA
          </p>
          <h1>
            Lengkapi <em>silsilah keluarga.</em>
          </h1>
          <p className="sl-lead">
            Tambahkan orang tua dan leluhur, anak, atau cucu. Admin akan
            meninjau perubahan di luar jalur Anda.
          </p>
        </div>
        <section className="sl-access-card">
          <div className="sl-entry-icon">
            {pending ? <CheckCircle2 /> : <UserRoundPlus />}
          </div>
          <h2>
            {pending
              ? "Menunggu persetujuan admin"
              : access
                ? "Akun anggota keluarga"
                : error
                  ? "Undangan belum bisa dibuka"
                  : "Memeriksa undangan…"}
          </h2>
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          {access && (
            <form
              className="sl-access-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (pending || busy) return;
                setBusy(true);
                setError("");
                try {
                  await api("wa/claim", { token, password });
                  history.replaceState(null, "", "/#masuk");
                  setPending(true);
                  setVisible(false);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <p className="muted">
                {pending
                  ? "Permintaan sudah masuk ke admin. Simpan data di bawah ini untuk masuk setelah disetujui."
                  : "Kata sandi dibuat di perangkat Anda. Simpan dengan aman atau ganti sebelum mendaftar. Jangan bagikan kepada pengundang."}
              </p>
              {access.familyCode && (
                <label>
                  Kode keluarga
                  <input readOnly value={access.familyCode} />
                </label>
              )}
              <label>
                Nama akun
                <input autoComplete="username" readOnly value={access.login} />
              </label>
              <label>
                Kata sandi
                <input
                  type={visible ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  required
                  readOnly={pending || busy}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setCopied(false);
                  }}
                />
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  className="sl-btn sl-outline"
                  type="button"
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? "Sembunyikan" : "Tampilkan"}
                </button>
                <button
                  className="sl-btn sl-outline"
                  type="button"
                  onClick={copy}
                >
                  {copied ? "Disalin" : "Salin akun"}
                </button>
              </div>
              {!pending ? (
                <>
                  <label
                    style={{
                      display: "flex",
                      gap: 10,
                      alignItems: "center",
                      fontWeight: 500,
                    }}
                  >
                    <input
                      style={{ width: 20, minHeight: 20, flexShrink: 0 }}
                      type="checkbox"
                      key={password}
                      required
                    />
                    Saya sudah menyimpan data masuk saya.
                  </label>
                  <button className="sl-btn sl-primary" disabled={busy}>
                    {busy ? "Mengajukan…" : "Ajukan akun ke admin"}
                  </button>
                </>
              ) : (
                <button
                  className="sl-btn sl-primary"
                  type="button"
                  onClick={() => location.reload()}
                >
                  Ke halaman masuk
                </button>
              )}
              {access.admin && (
                <a
                  className="sl-btn sl-outline"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={"https://wa.me/" + access.admin}
                >
                  Bantuan WhatsApp admin
                </a>
              )}
            </form>
          )}
          {!access && error && (
            <button
              type="button"
              className="sl-btn sl-primary"
              onClick={() => {
                home();
                location.reload();
              }}
            >
              Ke halaman masuk
            </button>
          )}
        </section>
      </div>
    </VisitorFrame>
  );
}
