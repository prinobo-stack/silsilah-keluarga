import { randomBytes } from "node:crypto";

export const newFamilyCode = () => randomBytes(6).toString("hex");
export const isFamilyCode = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{12}$/.test(v);

export function familySchema(code: string) {
  if (!isFamilyCode(code)) throw Error("Invalid family code.");
  return `"silsilah_${code}"`;
}

export function familySession(cookie: string) {
  const value = /(?:^|;\s*)family_session=([^;\s]+)/.exec(cookie)?.[1];
  if (!value) return undefined;
  const m = /^(?:([a-f0-9]{12})\.)?([A-Za-z0-9_-]{43})$/.exec(value);
  return m ? { code: m[1], token: m[2] } : undefined;
}
