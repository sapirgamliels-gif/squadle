/**
 * Israeli phone numbers in any common form → 0501234567, or null when it isn't one.
 * Same rule as private.normalize_phone in the database.
 *   050-123-4567 · 0501234567 · +972 50 123 4567 · 972501234567
 */
export function normalizePhone(value: string): string | null {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("972")) digits = `0${digits.slice(3)}`;
  return /^0\d{8,9}$/.test(digits) ? digits : null;
}

/** 0501234567 → 050-123-4567 (for display) */
export function formatPhone(phone: string): string {
  return phone.length === 10 ? `${phone.slice(0, 3)}-${phone.slice(3, 6)}-${phone.slice(6)}` : phone;
}
