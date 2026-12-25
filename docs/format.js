// Ngày luôn là chuỗi "yyyy-mm-dd" theo giờ của máy, nên so sánh chuỗi là so sánh ngày.
const two = (n) => String(n).padStart(2, '0');
export const ymd = (y, m, d) => `${String(y).padStart(4, '0')}-${two(m)}-${two(d)}`;
const parts = (s) => s.split('-').map(Number);
const utc = (s) => { const [y, m, d] = parts(s); return new Date(Date.UTC(y, m - 1, d)); };

export function today() { const n = new Date(); return ymd(n.getFullYear(), n.getMonth() + 1, n.getDate()); }
export const isDate = (s) => /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(utc(s).getTime()) && utc(s).toISOString().slice(0, 10) === s;
export const addDays = (s, n) => { const d = utc(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const addMonths = (month, n) => { const [y, m] = parts(month); const i = y * 12 + m - 1 + n; return `${Math.floor(i / 12)}-${two((i % 12) + 1)}`; };

export const number = (v) => String(v).replace(/\B(?=(\d{3})+$)/g, '.');
export const money = (v) => `${v < 0 ? '-' : ''}${number(Math.abs(v))} ₫`;

const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
export function dayLabel(s, now = today()) {
  const [y, m, d] = parts(s);
  const short = `${d}/${m}${s.slice(0, 4) === now.slice(0, 4) ? '' : `/${y}`}`;
  if (s === now) return `Hôm nay, ${short}`;
  if (s === addDays(now, -1)) return `Hôm qua, ${short}`;
  return `${WEEKDAYS[utc(s).getUTCDay()]}, ${short}`;
}
