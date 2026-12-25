// Đọc câu nói thành các khoản. Chuyển từ bản Android, dùng chung bộ kiểm thử.
import { guessCategory, nfc } from './categories.js';
import { addDays, isDate, today as now, ymd } from './format.js';

const GROUPED = /^\d{1,3}(?:[.,]\d{3})+$/;
const DECIMAL = /^\d+[.,]\d{1,2}$/;
const DIGITS = { một: 1, mốt: 1, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, lăm: 5, nhăm: 5, sáu: 6, bảy: 7, bẩy: 7, tám: 8, chín: 9 };
const K = 1_000, M = 1_000_000, G = 1_000_000_000;
const UNITS = { k: K, nghìn: K, ngàn: K, nghin: K, ngan: K, cành: K, tr: M, triệu: M, trieu: M, củ: M, tỷ: G, tỉ: G };
const CURRENCY = new Set(['đ', '₫', 'đồng', 'dong', 'vnd', 'vnđ']);
const TENS = new Set(['mươi', 'chục']);
const HALF = new Set(['rưỡi', 'rưởi']);
/** Số đứng trước các từ này là số lượng, không phải phần lẻ của số tiền ("1 triệu 2 cái áo"). */
const CLASSIFIERS = new Set(('cái ly cốc kg ký cân bát tô người con chai hộp lần tháng ngày suất phần đôi bộ lít vé quyển cuốn gói lon chiếc tuần năm').split(' '));
const own = (o, k) => (k !== undefined && Object.hasOwn(o, k) ? o[k] : undefined);
const numeric = (t) => /^\d/.test(t.text);
const small = (value, next, scaled) => ({ value, next, scaled });

/** Tìm số tiền trong câu: "50k", "1tr2", "hai triệu rưỡi", "1.250.000đ"... */
export function findAmounts(input) {
  const t = [...input.toLowerCase().matchAll(/\d+(?:[.,]\d+)*|\p{L}+|₫/gu)].map((m) => ({ text: m[0], start: m.index, end: m.index + m[0].length }));
  const explicit = [], colloquial = [];
  let i = 0;
  while (i < t.length) {
    const p = parseAt(t, i);
    if (!p) { i++; continue; }
    (p.explicit ? explicit : colloquial).push({ value: p.value, start: t[i].start, end: t[p.next - 1].end });
    i = p.next;
  }
  // "hết hai trăm" = 200 nghìn, nhưng chỉ hiểu vậy khi trong câu không có số tiền nào rõ hơn.
  return explicit.length ? explicit : colloquial;
}

function parseAt(t, from) {
  const plain = parsePlain(t, from);
  if (plain) return plain;
  let i = from, total = 0, lastUnit = Infinity, loose = false;
  for (;;) {
    const s = readSmall(t, i);
    if (!s) break;
    const unit = own(UNITS, t[s.next]?.text);
    if (unit) {
      if (unit >= lastUnit) break;
      total += Math.round(s.value * unit);
      lastUnit = unit;
      i = s.next + 1;
      if (HALF.has(t[i]?.text)) { total += unit / 2; i++; break; }
      continue;
    }
    if (lastUnit === Infinity) {
      if (s.scaled) { total = Math.round(s.value * 1000); loose = true; i = s.next; }
      break;
    }
    const follower = t[s.next]?.text;
    const glued = t[i].start === t[i - 1].end; // "1tr2", "2k5"
    if (glued || (lastUnit >= M && !CLASSIFIERS.has(follower) && !CURRENCY.has(follower))) {
      if (s.value < 10 && !s.scaled) { total += Math.round((s.value * lastUnit) / 10); i = s.next; }
      else if (s.value < 1000 && lastUnit === M) { total += Math.round(s.value * 1000); i = s.next; }
    }
    break;
  }
  if (total <= 0) return null;
  if (CURRENCY.has(t[i]?.text)) i++;
  return { value: total, next: i, explicit: !loose };
}

/** Số viết đầy đủ: "50.000", "50000 đồng". */
function parsePlain(t, i) {
  const { text } = t[i];
  if (!numeric(t[i])) return null;
  const next = t[i + 1]?.text;
  if (own(UNITS, next) || next === 'trăm' || TENS.has(next)) return null;
  const currency = CURRENCY.has(next);
  const grouped = GROUPED.test(text);
  if (!grouped && (/\D/.test(text) || text.startsWith('0'))) return null; // số lẻ, số điện thoại, mã
  const v = Number(text.replace(/\D/g, ''));
  if (v < 1000 || v >= 100 * G) return null;
  if (!grouped && !currency && v >= 1900 && v <= 2100) return null; // năm
  return { value: v, next: currency ? i + 2 : i + 1, explicit: true };
}

/** Đọc một nhóm dưới 1000. `scaled` = có "trăm", "chục" hoặc "mươi". */
function readSmall(t, i) {
  const tok = t[i];
  if (!tok) return null;
  let lead, p = i;
  if (tok.text === 'trăm') lead = 1;
  else if (numeric(tok)) {
    if (GROUPED.test(tok.text)) lead = Number(tok.text.replace(/\D/g, ''));
    else if (DECIMAL.test(tok.text)) lead = Number(tok.text.replace(',', '.'));
    else if (/^\d{1,6}$/.test(tok.text)) lead = Number(tok.text);
    else return null;
    p = i + 1;
  } else {
    const tens = readTens(t, i);
    if (!tens || tens.scaled) return tens;
    lead = tens.value;
    p = tens.next;
  }
  const after = t[p]?.text;
  if (after === 'trăm') {
    const base = lead * 100;
    p++;
    const x = t[p]?.text;
    if (HALF.has(x)) return small(base + 50, p + 1, true);
    if (x === 'linh' || x === 'lẻ') {
      const w = t[p + 1]?.text;
      const d = own(DIGITS, w) ?? (/^\d$/.test(w ?? '') ? Number(w) : undefined);
      if (d !== undefined) return small(base + d, p + 2, true);
    }
    const rest = readTens(t, p);
    // "trăm hai" = 120, "hai trăm năm" = 250
    if (rest) return small(base + (rest.value < 10 ? rest.value * 10 : rest.value), rest.next, true);
    return small(base, p, true);
  }
  if (numeric(tok) && TENS.has(after)) return small(lead * 10, p + 1, true);
  return small(lead, p, false);
}

/** Đọc 1..99 viết bằng chữ. */
function readTens(t, i) {
  const w = t[i]?.text, n1 = t[i + 1]?.text;
  if (w === 'mười') {
    const d = own(DIGITS, n1);
    return d ? small(10 + d, i + 2, true) : small(10, i + 1, true);
  }
  const d = own(DIGITS, w);
  if (!d) return null;
  if (TENS.has(n1)) {
    const e = own(DIGITS, t[i + 2]?.text);
    return e ? small(d * 10 + e, i + 3, true) : small(d * 10, i + 2, true);
  }
  if (n1 === 'lăm' || n1 === 'nhăm' || n1 === 'mốt') return small(d * 10 + DIGITS[n1], i + 2, true);
  return small(d, i + 1, false);
}

const B = '(?<![\\p{L}\\d])', E = '(?![\\p{L}\\d])';
const re = (s, f = 'iu') => new RegExp(s, f);
const RELATIVE = [
  [re(`${B}(?:hôm|tối|sáng|chiều|trưa|đêm) qua${E}`), 1],
  [re(`${B}(?:hôm|bữa) kia${E}`), 2],
  [re(`${B}(?:hôm|tối|sáng|chiều|trưa) nay${E}`), 0],
];
const ON_DAY = re(`${B}ngày\\s+(?:mùng\\s+|mồng\\s+)?(\\d{1,2})(?:\\s*(?:/|-|tháng)\\s*(\\d{1,2})(?:\\s*(?:/|-|năm)\\s*(\\d{4}))?)?` +
  `(?![\\p{L}\\d]|[.,]\\d|\\s*(?:k|nghìn|ngàn|triệu|tr|trăm|chục|đồng)${E})`);
const INCOME = re(`${B}(?:nhận lương|tiền lương|lương|được thưởng|tiền thưởng|thưởng|thu nhập|thu về|nhận được|nhận tiền|được cho|được trả|bán được|hoàn tiền|lãi)${E}`);
const PAYING = re(`${B}(?:trả lương|phát lương|trả lãi|đóng lãi)${E}`);
const LEADING = re(`^(?:[\\s,.;:+\\-]+|(?:và|rồi|còn|xong|sau đó|thêm|chi|là|cho)${E})+`);
const TRAILING = re(`(?:[\\s,.;:+\\-]+|${B}(?:và|rồi|hết|mất|tốn|giá|là|khoảng|tầm|với|tổng|cộng|số tiền|chi))+$`);
const clean = (s) => s.replace(/\s+/g, ' ').replace(LEADING, '').replace(TRAILING, '').trim();
const cut = (s, m) => s.slice(0, m.index) + s.slice(m.index + m[0].length);

/** "hôm qua ăn phở 50k, cà phê 30 nghìn" thành hai khoản. */
export function parseSpeech(input, today = now()) {
  let text = nfc(input).trim(), date = today;
  for (const [r, days] of RELATIVE) {
    const m = r.exec(text);
    if (m) { date = addDays(today, -days); text = cut(text, m); break; }
  }
  const m = ON_DAY.exec(text);
  const day = m && resolveDay(m, today);
  if (day) { date = day; text = cut(text, m); }

  const spans = findAmounts(text);
  if (!spans.length) return [draft(null, clean(text), date)];
  // Số tiền đứng đầu câu ("50k ăn phở") thì phần mô tả nằm sau nó, ngược lại thì nằm trước.
  const amountFirst = clean(text.slice(0, spans[0].start)) === '';
  return spans.map((s, i) => {
    let note;
    if (amountFirst) note = text.slice(s.end, spans[i + 1]?.start ?? text.length);
    else {
      const before = clean(text.slice(i ? spans[i - 1].end : 0, s.start));
      note = `${before} ${i === spans.length - 1 ? clean(text.slice(s.end)) : ''}`;
    }
    return draft(s.value, clean(note), date);
  });
}

function draft(amount, note, date) {
  const income = INCOME.test(note) && !PAYING.test(note);
  return { amount, category: guessCategory(note, income), note: note.charAt(0).toUpperCase() + note.slice(1), date };
}

function resolveDay(m, today) {
  const day = Number(m[1]), month = m[2] && Number(m[2]), year = m[3] && Number(m[3]);
  if (month !== undefined && (month < 1 || month > 12)) return null;
  let y = year ?? Number(today.slice(0, 4)), mo = month ?? Number(today.slice(5, 7));
  // Không nói rõ tháng, năm thì lấy lần gần nhất đã qua.
  for (let n = 0; n < 12; n++) {
    const d = ymd(y, mo, day);
    if (isDate(d) && (year || d <= today)) return d;
    if (year) return null;
    if (month) y--; else if (--mo === 0) { mo = 12; y--; }
  }
  return null;
}
