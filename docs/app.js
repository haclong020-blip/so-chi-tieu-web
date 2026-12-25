import { categoriesOf, category, guessCategory } from './categories.js';
import { addMonths, dayLabel, money, number, today } from './format.js';
import { parseSpeech } from './parser.js';
import * as store from './store.js';
import * as ai from './ai.js';

const ICONS = {
  prev: 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z', next: 'M8.6 16.6 10 18l6-6-6-6-1.4 1.4 4.6 4.6z',
  close: 'M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z',
  trash: 'M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6zM19 4h-3.5l-1-1h-5l-1 1H5v2h14z', add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z',
  mic: 'M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11z',
  chat: 'M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2z',
  camera: 'M9 2 7.2 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3.2L15 2zm3 15a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-2a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
};
const $ = (id) => document.getElementById(id);

/** Tạo phần tử. Chữ luôn vào bằng textContent nên ghi chú có ký tự lạ cũng không chạy thành mã. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((k) => k != null && k !== false));
  return el;
}
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', ICONS[name]); p.setAttribute('fill-rule', 'evenodd');
  s.append(p);
  return s;
}
const iconButton = (name, label, onclick) => h('button', { className: 'icon', 'aria-label': label, onclick }, icon(name));

const state = { screen: 'home', month: today().slice(0, 7), txns: [], queue: [], chat: [], key: '', backupAt: 0, partial: null, chatError: null };
let abort = null;

let toastTimer, toastAt = 0;
function toast(text) {
  toastAt = Date.now();
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 4000);
}
const guard = (work) => async (...a) => {
  try { return await work(...a); } catch (e) { console.error(e); toast(e instanceof ai.AiError ? e.message : 'Có lỗi khi lưu hoặc đọc dữ liệu trên máy'); }
};

function show(screen) {
  if (Date.now() - toastAt > 300) $('toast').classList.remove('show'); // dòng báo của màn hình trước
  state.screen = screen; render(); $('app').querySelector('main').scrollTop = 0;
}
function render() {
  const [header, main, footer] = { home, editor, chat, settings }[state.screen]();
  $('app').replaceChildren(...[header, main, footer].filter(Boolean));
}

// ---------- Màn hình chính
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

function home() {
  const list = state.txns.filter((t) => t.date.startsWith(state.month)).sort((a, b) => (a.date === b.date ? b.at - a.at : a.date < b.date ? 1 : -1));
  const sum = (l) => l.reduce((n, t) => n + t.amount, 0);
  const isIncome = (t) => category(t.category).income;
  const spent = sum(list.filter((t) => !isIncome(t))), earned = sum(list.filter(isIncome));
  const groups = categoriesOf(false).map((c) => [c, sum(list.filter((t) => t.category === c.id))]).filter(([, v]) => v).sort((a, b) => b[1] - a[1]);
  const days = [...new Set(list.map((t) => t.date))];
  const [y, m] = state.month.split('-');
  const unsaved = state.txns.filter((t) => t.at > state.backupAt).length;
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) onBill(f); } });
  return [
    h('header', {},
      iconButton('prev', 'Tháng trước', () => { state.month = addMonths(state.month, -1); show('home'); }),
      h('h1', { className: 'grow center' }, `Tháng ${Number(m)}/${y}`),
      iconButton('next', 'Tháng sau', () => { state.month = addMonths(state.month, 1); show('home'); }),
      h('button', { className: 'link', onclick: () => show('settings') }, 'Cài đặt')),
    h('main', {},
      IOS && !installed() && h('div', { className: 'card' }, h('h2', {}, 'Thêm app ra màn hình chính trước đã'),
        h('p', { className: 'muted' }, 'Bấm nút Chia sẻ của Safari, chọn Thêm vào MH chính, rồi mở app từ biểu tượng mới. Sổ trong Safari và sổ trong biểu tượng đó tách riêng nhau, nên đừng ghi khoản nào ở đây.')),
      h('div', { className: 'totals' }, h('p', { className: 'muted' }, 'Đã chi'), h('p', { className: 'total' }, money(spent)),
        earned > 0 && h('p', { className: 'muted' }, `Thu ${money(earned)}, còn lại ${money(earned - spent)}`)),
      groups.length > 0 && h('div', { className: 'card' }, groups.map(([c, v]) => {
        const bar = h('i'); bar.style.width = `${(v / spent) * 100}%`;
        return h('div', {}, h('div', { className: 'row' }, h('span', { className: 'grow' }, `${c.emoji}  ${c.label}`), h('span', {}, money(v))), h('div', { className: 'meter' }, bar));
      })),
      unsaved >= 20 && h('div', { className: 'card' }, h('p', {}, `Có ${unsaved} khoản chưa sao lưu. Xoá app là mất sổ.`), h('button', { className: 'plain', onclick: guard(backup) }, 'Sao lưu ngay')),
      !list.length && h('p', { className: 'muted' }, 'Chưa có khoản nào trong tháng này. Bấm Nói hoặc gõ, ví dụ “ăn phở 50 nghìn, cà phê 30k”.'),
      days.map((d) => {
        const items = list.filter((t) => t.date === d), out = sum(items.filter((t) => !isIncome(t)));
        return [h('div', { className: 'day' }, h('b', {}, dayLabel(d)), out > 0 && h('span', { className: 'muted' }, money(out))),
          items.map((t) => { const c = category(t.category); return h('button', { className: 'row txn', onclick: () => edit(t) },
            h('span', { className: 'dot' }, c.emoji),
            h('span', { className: 'grow' }, h('div', { className: 'cut' }, t.note || c.label), t.note && h('div', { className: 'muted small' }, c.label)),
            h('span', { className: `sum${c.income ? ' plus' : ''}` }, (c.income ? '+' : '') + money(t.amount))); })];
      }).flat(2)),
    h('footer', {}, h('div', { className: 'tiles' },
      h('button', { onclick: () => show('chat') }, icon('chat'), 'Chat AI'),
      h('button', { onclick: () => (state.key ? file.click() : (toast('Đọc bill cần AI. Dán API key Gemini ở đây trước nhé'), show('settings'))) }, icon('camera'), 'Bill'),
      h('button', { onclick: () => { state.queue = [blank()]; show('editor'); $('app').querySelector('.amount').focus(); } }, icon('add'), 'Nhập tay')), file,
      h('button', { className: 'main', onclick: speak }, icon('mic'), 'Nói hoặc gõ')),
  ];
}

const blank = (d = {}) => ({ id: crypto.randomUUID(), isNew: true, amount: null, category: 'OTHER', note: '', date: today(), raw: null, image: null, ...d });

// ---------- Nói, gõ, chụp bill
/** Mở ô nhập ngay trong lúc bấm nút, vì iPhone chỉ cho bật bàn phím khi người dùng vừa chạm. */
function speak() {
  const input = h('textarea', { rows: 3, placeholder: 'Ví dụ: ăn phở 50 nghìn, đổ xăng 80k', 'aria-label': 'Nội dung' });
  const ok = h('button', { className: 'main', disabled: true, onclick: () => { const said = input.value.trim(); d.close(); onSpeech(said); } }, 'Xong');
  input.addEventListener('input', () => { ok.disabled = !input.value.trim(); });
  const d = dialog(h('div', { className: 'row' }, h('h2', { className: 'grow' }, 'Bác vừa chi gì?'), iconButton('close', 'Đóng', () => d.close())),
    h('p', { className: 'muted' }, 'Bấm hình micro trên bàn phím rồi đọc, hoặc gõ. Nói nhiều khoản một lúc cũng được.'), input, ok);
  input.focus();
}
function dialog(...kids) {
  const d = h('dialog', {}, h('div', {}, kids));
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}
async function busy(work) {
  const d = dialog(h('div', { className: 'spin' }), h('p', { className: 'center' }, 'Đang đọc…'));
  d.addEventListener('cancel', (e) => e.preventDefault());
  try { return await work(); } finally { d.close(); }
}
const onSpeech = guard(async (said) => {
  let drafts;
  if (state.key) try { drafts = await busy(() => ai.readText(state.key, said)); } catch (e) { toast(`${e instanceof ai.AiError ? e.message : 'AI gặp lỗi'}. Đã dùng bộ đọc có sẵn`); }
  drafts ??= parseSpeech(said);
  state.queue = drafts.map((d) => blank({ ...d, raw: said }));
  show('editor');
});
const onBill = guard(async (file) => {
  let small;
  try { small = await shrink(file); } catch { toast('Không mở được ảnh này'); return; }
  let draft = {};
  try { draft = await busy(() => ai.readBill(state.key, small.url)); if (!draft.amount) toast('Chưa đọc được số tiền, bác nhập giúp nhé'); } catch (e) { toast(`${e instanceof ai.AiError ? e.message : 'AI gặp lỗi'}. Bác nhập tay giúp nhé`); }
  state.queue = [blank({ ...draft, image: small.blob })];
  show('editor');
});
async function shrink(file, edge = 1600) {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = src; await img.decode();
    const k = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
    const c = h('canvas', { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.82);
    return { url, blob: new Blob([Uint8Array.from(atob(url.split(',')[1]), (x) => x.charCodeAt(0))], { type: 'image/jpeg' }) };
  } finally { URL.revokeObjectURL(src); }
}

// ---------- Ghi và sửa khoản
const edit = guard(async (t) => {
  state.queue = [{ ...t, image: await store.image(t.id) }];
  show('editor');
});
function editor() {
  const [e, ...others] = state.queue;
  const income = category(e.category).income;
  const label = h('span'), ok = h('button', { className: 'main' }, label);
  const refresh = () => {
    const all = others.length > 0 && state.queue.every((q) => q.amount);
    ok.disabled = !e.amount;
    label.textContent = all ? `Lưu cả ${state.queue.length} khoản` : others.length ? `Lưu, còn ${others.length} khoản nữa` : 'Lưu';
    ok.onclick = guard(() => save(all ? state.queue : [e]));
  };
  const amount = h('input', { className: 'amount', inputMode: 'numeric', autocomplete: 'off', value: e.amount ? number(e.amount) : '', placeholder: '0', oninput: () => {
    // Giữ con trỏ đúng chỗ khi dấu chấm hàng nghìn thay đổi.
    const right = amount.value.slice(amount.selectionStart).replace(/\D/g, '').length;
    const digits = amount.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 12);
    e.amount = Number(digits) || null;
    amount.value = digits && number(digits);
    let at = amount.value.length;
    for (let n = 0; n < right && at > 0; at--) if (/\d/.test(amount.value[at - 1])) n++;
    if (amount.value[at - 1] === '.') at--; // đứng sau dấu chấm thì nút xoá chỉ xoá dấu chấm
    amount.setSelectionRange(at, at);
    refresh();
  } });
  const choose = (c) => { e.category = c; const top = $('app').querySelector('main').scrollTop; render(); $('app').querySelector('main').scrollTop = top; };
  const main = h('main', { className: 'form' },
    others.length > 0 && h('div', { className: 'card' }, h('p', { className: 'muted small' }, `Còn ${others.length} khoản nữa, bấm vào để sửa`),
      others.map((o) => h('button', { className: 'row tall', onclick: () => { state.queue = [o, ...state.queue.filter((q) => q !== o)]; show('editor'); } },
        h('span', { className: 'grow cut' }, `${category(o.category).emoji}  ${o.note || category(o.category).label}`),
        h('span', { className: `sum${o.amount ? '' : ' error'}` }, o.amount ? (category(o.category).income ? '+' : '') + money(o.amount) : 'Chưa có số tiền')))),
    h('div', { className: 'seg' }, [['Chi', false], ['Thu', true]].map(([t, v]) => h('button', { 'aria-pressed': String(income === v), onclick: () => income !== v && choose(guessCategory(e.note, v)) }, t))),
    h('label', { className: 'field' }, h('span', {}, 'Số tiền (₫)'), amount),
    h('div', { className: 'chips' }, categoriesOf(income).map((c) => h('button', { 'aria-pressed': String(c.id === e.category), onclick: () => choose(c.id) }, `${c.emoji} ${c.label}`))),
    h('label', { className: 'field' }, h('span', {}, 'Ghi chú'), h('input', { value: e.note, autocomplete: 'off', oninput: (x) => { e.note = x.target.value; } })),
    h('label', { className: 'field' }, h('span', {}, 'Ngày'), h('input', { type: 'date', value: e.date, onchange: (x) => { if (x.target.value) e.date = x.target.value; else x.target.value = e.date; } })),
    e.image && billImage(e.image),
    e.raw && h('div', {}, h('p', { className: 'muted small' }, 'Câu đã nói'), h('p', {}, e.raw)));
  refresh();
  return [
    h('header', {}, iconButton('close', 'Bỏ qua', () => { state.queue = others; show(others.length ? 'editor' : 'home'); }), h('h1', { className: 'grow' }, e.isNew ? 'Khoản mới' : 'Sửa khoản'),
      !e.isNew && iconButton('trash', 'Xoá', () => confirmDelete(e))),
    main, h('footer', {}, ok)];
}
function billImage(blob) {
  const src = URL.createObjectURL(blob);
  return h('img', { className: 'bill', alt: 'Ảnh bill', src, onload: () => URL.revokeObjectURL(src) });
}
async function save(items) {
  const at = Date.now();
  const txns = items.map((q, i) => ({ id: q.id, amount: q.amount, category: q.category, note: q.note.trim(), date: q.date, raw: q.raw, at: q.isNew ? at + i : at }));
  await store.saveTxns(txns, items.filter((q) => q.isNew && q.image).map((q) => [q.id, q.image]));
  const ids = new Set(txns.map((t) => t.id));
  state.txns = [...state.txns.filter((t) => !ids.has(t.id)), ...txns];
  state.queue = state.queue.filter((q) => !items.includes(q));
  state.month = txns[0].date.slice(0, 7);
  toast(txns.length > 1 ? `Đã lưu ${txns.length} khoản` : `Đã lưu ${money(txns[0].amount)}`);
  navigator.storage?.persist?.().catch(() => {}); // xin máy đừng tự dọn sổ
  show(state.queue.length ? 'editor' : 'home');
}
function confirmDelete(e) {
  const d = dialog(h('h2', {}, 'Xoá khoản này?'), h('p', { className: 'muted' }, `${e.note || category(e.category).label}, ${money(e.amount ?? 0)}${e.image ? '. Ảnh bill cũng bị xoá.' : ''}`),
    h('button', { className: 'main', onclick: guard(async () => { await store.deleteTxn(e.id); state.txns = state.txns.filter((t) => t.id !== e.id); state.queue = []; d.close(); toast('Đã xoá'); show('home'); }) }, 'Xoá'),
    h('button', { className: 'plain', onclick: () => d.close() }, 'Không xoá'));
}

// ---------- Chat
function chat() {
  const header = h('header', {}, iconButton('prev', 'Quay lại', () => show('home')), h('h1', { className: 'grow' }, 'Cố vấn'),
    state.chat.length > 0 && !abort && h('button', { className: 'link', onclick: guard(async () => { state.chat = []; state.chatError = null; await store.setMeta('chat', []); render(); }) }, 'Xoá chat'));
  if (!state.key) return [header, h('main', {}, h('div', { className: 'card' }, h('p', {}, 'Chat cần API key của Gemini. Key miễn phí, dán một lần là xong.'), h('button', { className: 'main', onclick: () => show('settings') }, 'Thêm API key')))];
  const input = h('textarea', { rows: 1, placeholder: 'Hỏi về chi tiêu', 'aria-label': 'Câu hỏi' });
  const send = h('button', { className: 'main', disabled: true, onclick: () => ask(input.value.trim()) }, 'Gửi');
  input.addEventListener('input', () => { send.disabled = !input.value.trim(); input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight + 3, 140)}px`; });
  const main = h('main', {},
    !state.chat.length && h('div', { className: 'chips' }, ['Tháng này tôi tiêu nhiều nhất vào đâu?', 'So với tháng trước thì sao?', 'Tôi nên cắt khoản nào?'].map((q) => h('button', { onclick: () => ask(q) }, q))),
    state.chat.map((m) => h('div', { className: `bubble${m.user ? ' me' : ''}` }, m.text)),
    abort && h('div', { className: 'bubble', id: 'partial' }, state.partial || 'Đang trả lời…'),
    state.chatError && h('div', {}, h('p', { className: 'error' }, state.chatError), h('button', { className: 'link', onclick: () => ask(null) }, 'Thử lại')));
  requestAnimationFrame(() => { main.scrollTop = main.scrollHeight; });
  return [header, main, h('footer', {}, h('div', { className: 'ask' }, h('div', { className: 'grow' }, input), abort ? h('button', { className: 'main', onclick: () => abort?.abort() }, 'Dừng') : send))];
}
const ask = guard(async (question) => {
  if (abort) return;
  const refresh = () => state.screen === 'chat' && render();
  if (question) { state.chat.push({ user: true, text: question }); await store.setMeta('chat', state.chat); }
  const mine = abort = new AbortController();
  const lines = state.chat;
  state.partial = ''; state.chatError = null;
  refresh();
  try {
    const text = await ai.chat(state.key, lines, state.txns, { signal: mine.signal, onText: (t) => {
      state.partial = t;
      const el = $('partial'), main = el?.closest('main');
      if (!el) return;
      const atEnd = main.scrollHeight - main.scrollTop - main.clientHeight < 80;
      el.textContent = t || 'Đang trả lời…';
      if (atEnd) main.scrollTop = main.scrollHeight;
    } });
    lines.push({ user: false, text });
    await store.setMeta('chat', lines);
  } catch (e) {
    state.chatError = e.name === 'AbortError' ? 'Đã dừng' : e instanceof ai.AiError ? e.message : 'Có lỗi, thử lại nhé';
  } finally { abort = null; state.partial = null; refresh(); }
});

// ---------- Cài đặt
function settings() {
  const key = h('input', { type: 'password', autocomplete: 'off', placeholder: state.key ? 'Đã có key, dán vào đây để đổi' : 'Dán API key', 'aria-label': 'API key Gemini' });
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: guard(async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) await restore(await f.text()); }) });
  const saveKey = guard(async () => {
    const v = key.value.trim();
    if (!v) return toast('Bác chưa dán key');
    await busy(() => ai.checkKey(v));
    await store.setMeta('key', v); state.key = v;
    toast('Kết nối tốt, AI đã sẵn sàng'); render();
  });
  return [
    h('header', {}, iconButton('prev', 'Quay lại', () => show('home')), h('h1', { className: 'grow' }, 'Cài đặt')),
    h('main', {},
      h('div', { className: 'card' }, h('h2', {}, 'AI Gemini'),
        h('p', { className: 'muted' }, 'Để đọc ảnh bill, hiểu câu nói tốt hơn và chat. Lấy key miễn phí tại aistudio.google.com/api-keys. Khi có key, câu nói, ảnh bill, và sổ (lúc chat) được gửi tới Google.'),
        h('p', { className: 'muted' }, 'Key chỉ lưu trong máy này nhưng không mã hoá, nên đừng cho người lạ mượn máy đang mở khoá.'),
        key, h('button', { className: 'main', onclick: saveKey }, 'Lưu và kiểm tra'),
        state.key && h('button', { className: 'plain', onclick: guard(async () => { await store.setMeta('key', ''); state.key = ''; toast('Đã xoá key'); render(); }) }, 'Xoá key')),
      h('div', { className: 'card' }, h('h2', {}, 'Sao lưu'),
        h('p', { className: 'muted' }, `Sổ có ${state.txns.length} khoản, chỉ nằm trong máy này. ${state.backupAt ? `Sao lưu gần nhất: ${new Date(state.backupAt).toLocaleDateString('vi-VN')}.` : 'Chưa sao lưu lần nào.'} File sao lưu không gồm ảnh bill và key.`),
        h('button', { className: 'main', disabled: !state.txns.length, onclick: guard(backup) }, 'Sao lưu ra file'),
        h('button', { className: 'plain', onclick: () => file.click() }, 'Khôi phục từ file'), file)),
  ];
}
async function backup() {
  const at = Date.now();
  const f = new File([store.toBackup(state.txns)], `so-chi-tieu-${today()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; throw e; }
  } else {
    const url = URL.createObjectURL(f);
    h('a', { href: url, download: f.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  await store.setMeta('backupAt', at); state.backupAt = at;
  toast('Đã sao lưu'); render();
}
async function restore(text) {
  let list;
  try { list = store.fromBackup(text); } catch (e) { return toast(e.message); }
  const d = dialog(h('h2', {}, `Khôi phục ${list.length} khoản?`), h('p', { className: 'muted' }, 'Khoản trùng sẽ lấy theo file. Các khoản khác đang có vẫn giữ nguyên.'),
    h('button', { className: 'main', onclick: guard(async () => { await store.saveTxns(list); state.txns = await store.allTxns(); d.close(); toast(`Đã khôi phục ${list.length} khoản`); show('home'); }) }, 'Khôi phục'),
    h('button', { className: 'plain', onclick: () => d.close() }, 'Huỷ'));
}

// ---------- Khởi động
function fit() {
  const v = window.visualViewport;
  if (!v) return;
  document.documentElement.style.setProperty('--height', `${v.height}px`);
  document.documentElement.style.setProperty('--top', `${v.offsetTop}px`);
  document.documentElement.classList.toggle('keyboard', window.innerHeight - v.height > 120);
}
window.visualViewport?.addEventListener('resize', fit);
window.visualViewport?.addEventListener('scroll', fit);
fit();
// Mở lại app vào hôm sau thì về đúng tháng hiện tại.
let seen = today();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || seen === today()) return;
  seen = today();
  if (state.screen === 'home') { state.month = seen.slice(0, 7); render(); }
});
try {
  const [txns, key, chatLines, backupAt] = await Promise.all([store.allTxns(), store.getMeta('key'), store.getMeta('chat'), store.getMeta('backupAt')]);
  Object.assign(state, { txns, key: key ?? '', chat: chatLines ?? [], backupAt: backupAt ?? 0 });
  render();
} catch (e) {
  console.error(e);
  $('app').append(h('main', {}, h('p', {}, 'Không mở được sổ trên máy này. Nếu đang duyệt ở chế độ riêng tư, hãy mở bằng chế độ thường.')));
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn(e));
