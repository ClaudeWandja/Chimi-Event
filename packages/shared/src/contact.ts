/**
 * Normalisation des coordonnées : sert au dédoublonnage des clients et à un affichage homogène.
 */

/** E-mail en minuscules, sans espaces ; null si vide. */
export function normalizeEmail(input: string | null | undefined): string | null {
  const value = input?.trim().toLowerCase();
  return value ? value : null;
}

/**
 * Téléphone au format international E.164 (+15145551234).
 * Les numéros à 10 chiffres sont considérés nord-américains (+1).
 * Renvoie null si le numéro est inutilisable.
 */
export function normalizePhone(input: string | null | undefined): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  // Les extensions (« poste 12 », « ext. 12 », « x12 ») ne servent pas au dédoublonnage.
  const withoutExtension = trimmed.split(/\s*(?:poste|ext\.?|x)\s*\d+$/i)[0] ?? trimmed;
  const hasPlus = withoutExtension.startsWith('+');
  let digits = withoutExtension.replace(/\D/g, '');
  if (!hasPlus && digits.startsWith('00')) digits = digits.slice(2);
  else if (!hasPlus && digits.length === 10) digits = `1${digits}`;
  if (digits.length < 8 || digits.length > 15) return null;
  return `+${digits}`;
}

/** « +15145551234 » → « 514 555-1234 » pour les numéros nord-américains. */
export function formatPhone(e164: string): string {
  const match = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return match ? `${match[1]} ${match[2]}-${match[3]}` : e164;
}

/** Lien cliquable « tel: » au format international (« 514 555-0100 » → « tel:+15145550100 »). */
export function phoneHref(phone: string): string {
  return `tel:${normalizePhone(phone) ?? phone.replace(/[^\d+]/g, '')}`;
}

/** « camille.tremblay@example.com » → « c***@example.com » (page de suivi publique). */
export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  return `${local[0]}***@${domain}`;
}
