/// Converts the plain-text "YYYY-MM-DD HH:mm" (or bare "YYYY-MM-DD") entry
/// used by EventForm into the ISO 8601 string the API's @IsDateString
/// validator requires. Returns undefined for blank input (an omitted
/// optional field) and null for text that doesn't parse as a valid date (so
/// the caller can distinguish "nothing entered" from "entered garbage").
export function parseLocalDateTimeInput(raw: string): string | undefined | null {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const normalized = trimmed.includes("T") ? trimmed : trimmed.replace(" ", "T");
  const date = new Date(normalized.length === 10 ? `${normalized}T00:00:00` : normalized);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function formatForDisplay(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
