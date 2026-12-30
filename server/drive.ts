import { createHash, randomBytes } from "node:crypto";
import type { PostgresDatabase } from "./postgres.ts";
import { familySchema } from "./family-space.ts";

const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const secret = () => randomBytes(32).toString("base64url");

export const driveSchema = `CREATE TABLE IF NOT EXISTS public.silsilah_drive (
  space TEXT PRIMARY KEY, owner_id TEXT NOT NULL, pairing TEXT UNIQUE, expires TIMESTAMPTZ,
  token_hash TEXT UNIQUE, last_check TIMESTAMPTZ, saved_at TIMESTAMPTZ, saved_revision INTEGER,
  offered_revision INTEGER, folder TEXT)`;

export async function configureDrive(db: PostgresDatabase, owner: string, action: string) {
  const space = db.familyCode() ?? "main";
  if (action === "disconnect") {
    await db.prepare("DELETE FROM public.silsilah_drive WHERE space=? AND owner_id=?").run(space,owner);
  } else if (action === "pair") {
    const code = secret();
    await db.prepare(`INSERT INTO public.silsilah_drive(space,owner_id,pairing,expires)
      VALUES(?,?,?,now()+interval '15 minutes') ON CONFLICT(space) DO UPDATE SET
      pairing=excluded.pairing,expires=excluded.expires,owner_id=excluded.owner_id`).run(space,owner,digest(code));
    return {code};
  }
  return await db.prepare(`SELECT token_hash IS NOT NULL AS connected, last_check,saved_at,saved_revision,folder,
    pairing IS NOT NULL AND expires>now() AS pairing FROM public.silsilah_drive WHERE space=? AND owner_id=?`)
    .get(space,owner) ?? {connected:false};
}

// The scheduled job has read access to one official archive only. It has no browser session.
export async function transferDrive(db: PostgresDatabase, key:string, action:string, revision?:number, folder?:string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(key)) return;
  const pairing = action === "pair";
  const match = pairing ? "pairing=? AND expires>now()" : "token_hash=?";
  const row = await db.prepare("SELECT space,owner_id,offered_revision FROM public.silsilah_drive WHERE "+match).get(digest(key));
  if (!row) return;
  const schema = row.space === "main" ? "public" : familySchema(row.space);
  if (row.space !== "main" && !await db.prepare("SELECT 1 FROM public.silsilah_spaces WHERE code=? AND deleted_at IS NULL").get(row.space)) return;
  if (!await db.prepare("SELECT 1 FROM "+schema+".users WHERE id=? AND role='owner' AND active=1").get(row.owner_id)) return;
  if (pairing) {
    const token = secret();
    const updated = await db.prepare(`UPDATE public.silsilah_drive SET pairing=NULL,expires=NULL,token_hash=?,
      last_check=NULL,saved_at=NULL,saved_revision=NULL,offered_revision=NULL,folder=NULL
      WHERE space=? AND pairing=? AND expires>now()`).run(digest(token),row.space,digest(key));
    if (updated.changes) return {token,space:row.space};
    return;
  }
  if (action === "saved") {
    if (!Number.isSafeInteger(revision) || revision !== row.offered_revision ||
        typeof folder !== "string" || !/^[a-zA-Z0-9_-]{10,150}$/.test(folder)) return;
    await db.prepare(`UPDATE public.silsilah_drive SET saved_revision=?,saved_at=now(),folder=?
      WHERE space=? AND token_hash=?`).run(revision,folder,row.space,digest(key));
    return {ok:true};
  }
  if (action !== "download") return;
  const snapshot = await db.prepare("SELECT revision FROM "+schema+".family WHERE id=1").get();
  const current = snapshot?.revision ?? 0;
  await db.prepare("UPDATE public.silsilah_drive SET last_check=now(),offered_revision=? WHERE space=?")
    .run(current,row.space);
  if (!current || current === revision) return {unchanged:true};
  const {full_zip} = await db.prepare("SELECT full_zip FROM "+schema+".family WHERE id=1").get();
  return {zip:full_zip as Uint8Array, revision:current, checksum:createHash("sha256").update(full_zip).digest("hex")};
}
