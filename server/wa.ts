import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PostgresDatabase } from "./postgres.ts";
import { inspectBackup } from "../src/backup.ts";
import type { Person } from "../src/domain.ts";
import { waNumber } from "../src/wa-number.ts";

export const waSchema = `CREATE TABLE IF NOT EXISTS public.silsilah_wa (
  id TEXT PRIMARY KEY, space TEXT NOT NULL, person TEXT NOT NULL,
  profile_hash TEXT NOT NULL, sender TEXT NOT NULL, draft TEXT,
  login TEXT NOT NULL UNIQUE, token_hash TEXT UNIQUE, expires BIGINT NOT NULL,
  salt TEXT, password TEXT, requested_at TIMESTAMPTZ, UNIQUE(space,person));
  CREATE TABLE IF NOT EXISTS public.silsilah_wa_contact (
    space TEXT PRIMARY KEY, number TEXT NOT NULL)`;
type Actor = { id: string; role: string };
type Invite = {
  id: string;
  space: string;
  person: string;
  profile_hash: string;
  sender: string;
  draft: string | null;
  login: string;
  expires: string;
  salt: string | null;
  password: string | null;
  requested_at: string | null;
};
type Fail = (status: number, message: string) => never;
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const fingerprint = (p: Person) =>
  digest(JSON.stringify([p.id, p.name, p.createdAt, waNumber(p.phone)]));
const active = (p?: Person): p is Person =>
  !!p && !p.deletedAt && p.status !== "deceased" && !!waNumber(p.phone);
const matches = (p: Person | undefined, entry: Invite) =>
  active(p) && fingerprint(p) === entry.profile_hash;
const invalid =
  "Undangan tidak tersedia, sudah digunakan, atau kedaluwarsa. Gunakan tautan terbaru.";

export function waService(
  db: PostgresDatabase,
  fail: Fail,
  audit: (actor: string, action: string) => Promise<unknown>,
) {
  const space = () => db.familyCode() ?? "main";
  async function contact() {
    return (
      (
        await db
          .prepare(
            "SELECT number FROM public.silsilah_wa_contact WHERE space=?",
          )
          .get(space())
      )?.number ?? ""
    );
  }
  async function saveContact(actor: Actor, raw: unknown) {
    if (actor.role !== "owner")
      fail(403, "Hanya admin dapat menyimpan kontak.");
    if (typeof raw !== "string" || raw.length > 40)
      return fail(400, "Isikan nomor WhatsApp yang valid.");
    const number = waNumber(raw);
    if (raw.trim() && !number)
      fail(400, "Periksa nomor WhatsApp admin. Contoh 0812 3456 7890.");
    if (number)
      await db
        .prepare(
          "INSERT INTO public.silsilah_wa_contact(space,number) VALUES(?,?) ON CONFLICT(space) DO UPDATE SET number=excluded.number",
        )
        .run(space(), number);
    else
      await db
        .prepare("DELETE FROM public.silsilah_wa_contact WHERE space=?")
        .run(space());
    await audit(actor.id, "wa-contact");
    return { number };
  }
  const people = async (zip?: Uint8Array) =>
    zip ? (await inspectBackup(zip)).state.persons : [];
  const official = async () =>
    people(
      (
        await db
          .prepare("SELECT full_zip FROM __space__.family WHERE id=1")
          .get()
      )?.full_zip,
    );
  const draft = async (actor: string) =>
    db
      .prepare(
        "SELECT id,full_zip FROM __space__.proposals WHERE actor=? AND status='pending' ORDER BY updated_at DESC LIMIT 1",
      )
      .get(actor);
  const linked = async (id: string) =>
    !!(await db
      .prepare("SELECT 1 FROM __space__.users WHERE branch_id=?")
      .get(id));
  const senderOK = async (id: string) =>
    !!(await db
      .prepare(
        "SELECT 1 FROM __space__.users WHERE id=? AND active=1 AND role IN ('owner','editor')",
      )
      .get(id));

  async function issue(
    actor: Actor,
    person: string,
    phone: string,
    expectedName: string,
    replace?: string,
  ) {
    const number = waNumber(phone);
    if (!number) fail(400, "Periksa nomor WhatsApp anggota.");
    let profile = (await official()).find((p) => p.id === person);
    let draftId: string | null = null;
    if (!profile && actor.role === "editor") {
      const own = await draft(actor.id);
      profile = (await people(own?.full_zip)).find((p) => p.id === person);
      draftId = own?.id ?? null;
    }
    if (
      !active(profile) ||
      waNumber(profile.phone) !== number ||
      profile.name !== expectedName
    )
      return fail(
        409,
        "Profil dan nomor belum sesuai dengan data server. Sinkronkan atau tunggu persetujuan perubahan profil.",
      );
    if (await linked(person))
      fail(409, "Profil ini sudah terhubung ke akun keluarga.");
    const current: Invite | undefined = await db
      .prepare("SELECT * FROM public.silsilah_wa WHERE space=? AND person=?")
      .get(space(), person);
    if (
      current &&
      Number(current.expires) > Date.now() &&
      matches(profile, current)
    ) {
      if (current.requested_at)
        fail(409, "Pendaftaran sudah menunggu persetujuan admin.");
      if (actor.role !== "owner" && current.sender !== actor.id)
        fail(409, "Sudah ada undangan aktif untuk anggota ini.");
      if (replace !== current.id) return { confirm: current.id };
    }
    const token = randomBytes(32).toString("base64url"),
      login = "anggota." + randomBytes(6).toString("hex");
    const expires = Date.now() + 86400000;
    await db
      .prepare(
        `INSERT INTO public.silsilah_wa(id,space,person,profile_hash,sender,draft,login,token_hash,expires)
      VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(space,person) DO UPDATE SET id=excluded.id,profile_hash=excluded.profile_hash,
      sender=excluded.sender,draft=excluded.draft,login=excluded.login,token_hash=excluded.token_hash,
      expires=excluded.expires,salt=NULL,password=NULL,requested_at=NULL`,
      )
      .run(
        randomUUID(),
        space(),
        person,
        fingerprint(profile),
        actor.id,
        draftId,
        login,
        digest(token),
        expires,
      );
    await audit(actor.id, "wa-invite");
    return {
      number,
      token,
      login,
      expires,
      proposed: !!draftId,
      admin: await contact(),
    };
  }

  // A link can register a request, never a session. The token determines the family,
  // regardless of any cookie or family code supplied by the recipient.
  async function redeem(
    token: string,
    credentials?: { salt: string; stored: string },
  ) {
    if (!/^[\w-]{43}$/.test(token)) return fail(400, invalid);
    const entry: Invite | undefined = await db
      .prepare(
        "SELECT * FROM public.silsilah_wa WHERE token_hash=? AND expires>?",
      )
      .get(digest(token), Date.now());
    if (!entry) return fail(410, invalid);
    async function claim(row: Invite) {
      if (!(await senderOK(row.sender)) || (await linked(row.person)))
        fail(410, invalid);
      let p = (await official()).find((p) => p.id === row.person);
      if (!p && row.draft) {
        const source = await draft(row.sender);
        if (source?.id === row.draft)
          p = (await people(source.full_zip)).find((p) => p.id === row.person);
      }
      if (!matches(p, row)) fail(410, invalid);
      if (credentials) {
        const result = await db
          .prepare(
            `UPDATE public.silsilah_wa SET token_hash=NULL,salt=?,password=?,requested_at=now(),expires=?
          WHERE id=? AND token_hash=? AND expires>?`,
          )
          .run(
            credentials.salt,
            credentials.stored,
            Date.now() + 14 * 86400000,
            row.id,
            digest(token),
            Date.now(),
          );
        if (!result.changes) fail(410, invalid);
      }
      return {
        login: row.login,
        admin: await contact(),
        familyCode: db.familyCode() ?? "",
        pending: !!credentials,
      };
    }
    if (entry.space === "main") return claim(entry);
    if (
      !(await db
        .prepare(
          "SELECT 1 FROM public.silsilah_spaces WHERE code=? AND deleted_at IS NULL",
        )
        .get(entry.space))
    )
      fail(410, invalid);
    return db.inFamily(entry.space, () => claim(entry));
  }

  async function list() {
    const entries = await db
      .prepare(
        `SELECT w.id,w.person,w.profile_hash,w.login,w.expires,w.requested_at,u.name AS inviter,u.active,u.role
      FROM public.silsilah_wa w JOIN __space__.users u ON w.sender=u.id WHERE w.space=? AND w.expires>?
      ORDER BY w.requested_at DESC NULLS LAST, w.expires DESC`,
      )
      .all(space(), Date.now());
    if (!entries.length) return [];
    const byId = new Map((await official()).map((p) => [p.id, p]));
    return entries.map((row) => {
      const p = byId.get(row.person);
      const valid = matches(p, row);
      return {
        id: row.id,
        login: row.login,
        inviter: row.inviter,
        expires: Number(row.expires),
        pending: !!row.requested_at,
        ready: valid && row.active === 1 && row.role !== "viewer",
        name: p?.name ?? "Profil belum resmi",
        phone: valid ? p?.phone : "",
      };
    });
  }
  async function decide(actor: Actor, id: string, action: string) {
    if (actor.role !== "owner" || !["approve", "reject"].includes(action))
      fail(403, "Keputusan tidak diizinkan.");
    await db.exec("BEGIN IMMEDIATE");
    try {
      const entry: Invite | undefined = await db
        .prepare(
          "SELECT * FROM public.silsilah_wa WHERE space=? AND id=? FOR UPDATE",
        )
        .get(space(), id);
      if (!entry) return fail(409, "Undangan sudah diproses.");
      if (action === "approve") {
        if (
          !entry.requested_at ||
          !entry.password ||
          Number(entry.expires) <= Date.now()
        )
          fail(409, "Pendaftaran belum tersedia atau sudah kedaluwarsa.");
        const person = (await official()).find((p) => p.id === entry.person);
        if (
          !person ||
          !matches(person, entry) ||
          !(await senderOK(entry.sender))
        )
          return fail(
            409,
            "Periksa usulan profil, nomor, dan akses pengundang terlebih dahulu.",
          );
        if (await linked(person.id))
          fail(409, "Profil sudah terhubung ke akun.");
        const saved = await db
          .prepare(
            `INSERT INTO __space__.users(id,login,name,salt,password,role,branch_id)
          VALUES(?,?,?,?,?,'editor',?) ON CONFLICT(login) DO NOTHING`,
          )
          .run(
            id,
            entry.login,
            person.name,
            entry.salt,
            entry.password,
            entry.person,
          );
        if (!saved.changes)
          fail(409, "Nama akun sudah dipakai. Tolak dan buat undangan baru.");
      }
      await db
        .prepare("DELETE FROM public.silsilah_wa WHERE space=? AND id=?")
        .run(space(), id);
      await audit(actor.id, "wa-" + action + ":" + id);
      await db.exec("COMMIT");
    } catch (e) {
      await db.exec("ROLLBACK");
      throw e;
    }
    return { ok: true };
  }
  return { issue, redeem, list, decide, contact, saveContact };
}
