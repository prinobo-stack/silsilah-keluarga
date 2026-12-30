// Accept local Indonesian mobiles or an explicitly international number.
export function waNumber(raw?: string): string {
  const value = (raw ?? "").replace(/[\s().-]/g, "");
  if (/^(?:08|628|\+628)\d{8,11}$/.test(value))
    return value.replace(/^0/, "62").replace(/^\+/, "");
  if (/^\+(?!62)[1-9]\d{7,14}$/.test(value)) return value.slice(1);
  return "";
}
