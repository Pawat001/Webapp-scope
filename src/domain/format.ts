/** Thai display formatting (Buddhist era dates). */
const dateFormat = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric" });
const dateTimeFormat = new Intl.DateTimeFormat("th-TH", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const relative = new Intl.RelativeTimeFormat("th", { numeric: "auto" });

function parse(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(iso: string | null): string {
  const date = iso ? parse(iso) : null;
  return date ? dateFormat.format(date) : "—";
}

export function formatDateTime(iso: string | null): string {
  const date = iso ? parse(iso) : null;
  return date ? `${dateTimeFormat.format(date)} น.` : "—";
}

export function fromNow(iso: string, now: number = Date.now()): string {
  const date = parse(iso);
  if (!date) return iso;
  const seconds = Math.round((date.getTime() - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return "เมื่อสักครู่";
  if (abs < 3600) return relative.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return relative.format(Math.round(seconds / 3600), "hour");
  if (abs < 86400 * 30) return relative.format(Math.round(seconds / 86400), "day");
  return formatDate(iso);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** First letter of the given name, skipping academic titles and leading vowels. */
export function initials(name: string): string {
  const bare = name.replace(/^(ศ\.|รศ\.|ผศ\.|ดร\.|อ\.|นาย|นางสาว|นาง)\s*/g, "").replace(/^(ดร\.)\s*/, "");
  const first = [...bare].find((ch) => /[ก-ฮA-Za-z]/.test(ch));
  return first ?? "?";
}
