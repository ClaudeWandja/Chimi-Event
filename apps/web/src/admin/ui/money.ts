/** « 12,50 » ↔ 1250 cents. Accepte la virgule ou le point. */
export function parseMoney(text: string): number | null {
  const normalized = text.replace(/\s|\$/g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

export function centsToInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '';
  return (cents / 100).toFixed(2).replace('.', ',');
}
