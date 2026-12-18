const KES = new Intl.NumberFormat("en-KE", { maximumFractionDigits: 0 });
const NUMBERS = new Intl.NumberFormat("en-KE");
const DATE_LOCALE = "en-KE";
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function money(value) {
  const amount = Number(value);
  return `KES ${KES.format(Number.isFinite(amount) ? amount : 0)}`;
}

export function number(value) {
  const amount = Number(value);
  return NUMBERS.format(Number.isFinite(amount) ? amount : 0);
}

export function parseDate(value) {
  if (typeof value !== "string" || !value) return null;
  const normalized = value.length === 10 ? `${value}T12:00:00` : value;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function dateLabel(value, options = { day: "numeric", month: "short" }) {
  const date = parseDate(value);
  return date ? new Intl.DateTimeFormat(DATE_LOCALE, options).format(date) : "";
}

export function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2);
  const letters = parts.map((part) => part[0]).join("").toUpperCase();
  return letters || "?";
}

export function normalizeE164Phone(value) {
  const compact = String(value || "").replace(/[\s()-]/g, "");
  const normalized = compact.startsWith("+")
    ? compact
    : compact.startsWith("0")
      ? `+254${compact.slice(1)}`
      : compact.startsWith("254")
        ? `+${compact}`
        : "";
  return /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : null;
}

function randomDigits(count) {
  const bytes = new Uint32Array(count);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (value) => value % 10).join("");
}

export { randomDigits };

export function saleReference() {
  return `TQ-${randomDigits(6)}`;
}

/**
 * Spreadsheet apps evaluate cells that start with =, +, -, @ or a control
 * character. Prefix those with a quote so exported data stays inert.
 */
export function csvCell(value) {
  let cell = String(value ?? "");
  if (FORMULA_PREFIX.test(cell)) cell = `'${cell}`;
  return `"${cell.replaceAll('"', '""')}"`;
}

export function downloadCsv(filename, rows) {
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
