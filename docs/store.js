// Mọi thứ nằm trong IndexedDB của máy này. Không gửi đi đâu.
import { CATEGORIES } from './categories.js';
import { isDate } from './format.js';

let opened;
const open = () => (opened ??= new Promise((ok, fail) => {
  const r = indexedDB.open('so-chi-tieu', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('txn', { keyPath: 'id' });
    r.result.createObjectStore('image');
    r.result.createObjectStore('meta');
  };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { opened = undefined; fail(r.error); };
}));

/** Chạy `work` trong một giao dịch: hoặc lưu hết, hoặc không lưu gì. */
async function run(stores, mode, work) {
  const db = await open();
  return new Promise((ok, fail) => {
    const tx = db.transaction(stores, mode);
    const request = work(tx);
    tx.oncomplete = () => ok(request?.result);
    tx.onerror = tx.onabort = () => fail(tx.error);
  });
}

export const allTxns = () => run(['txn'], 'readonly', (tx) => tx.objectStore('txn').getAll());
export const image = (id) => run(['image'], 'readonly', (tx) => tx.objectStore('image').get(id));
export const getMeta = (k) => run(['meta'], 'readonly', (tx) => tx.objectStore('meta').get(k));
export const setMeta = (k, v) => run(['meta'], 'readwrite', (tx) => { tx.objectStore('meta').put(v, k); });

/** `images` là các cặp [id, Blob]. */
export const saveTxns = (list, images = []) => run(['txn', 'image'], 'readwrite', (tx) => {
  for (const t of list) tx.objectStore('txn').put(t);
  for (const [id, blob] of images) tx.objectStore('image').put(blob, id);
});
export const deleteTxn = (id) => run(['txn', 'image'], 'readwrite', (tx) => {
  tx.objectStore('txn').delete(id);
  tx.objectStore('image').delete(id);
});

export const toBackup = (txns, at = new Date()) => JSON.stringify({ app: 'so-chi-tieu', version: 1, savedAt: at.toISOString(), txns });

/** Đọc file sao lưu, bỏ qua mọi trường lạ. Sai một khoản là từ chối cả file để không khôi phục thiếu mà không biết. */
export function fromBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('File này không phải bản sao lưu'); }
  if (data?.app !== 'so-chi-tieu' || !Array.isArray(data.txns)) throw new Error('File này không phải bản sao lưu của Sổ chi tiêu');
  return data.txns.map(({ id, amount, category, note, date, raw, at }) => {
    const ok = typeof id === 'string' && id && Number.isSafeInteger(amount) && amount > 0 && CATEGORIES.some((c) => c.id === category) && isDate(date);
    if (!ok) throw new Error('File sao lưu bị hỏng, chưa khôi phục khoản nào');
    return { id, amount, category, note: String(note ?? ''), date, raw: raw == null ? null : String(raw), at: Number(at) || 0 };
  });
}
