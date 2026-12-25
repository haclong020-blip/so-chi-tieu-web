import test from 'node:test';
import assert from 'node:assert/strict';
import { chat, checkKey, complete, ledger, parseEntries, pickModels } from '../docs/ai.js';

const today = '2026-12-23';
const sse = (...t) => new Response(t.map((x) => `data: ${JSON.stringify({ choices: [{ delta: { content: x } }] })}\n\n`).join('') + 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
const err = (status, message) => new Response(JSON.stringify([{ error: { message } }]), { status });
const models = () => Response.json({ data: ['gemini-3-pro', 'gemini-flash-latest', 'gemini-9-flash-lite', 'gemini-flash-lite-latest', 'gemini-9-flash-image', 'text-embedding-1'].map((id) => ({ id: `models/${id}` })) });
let asked;
const serve = (answer) => { asked = []; globalThis.fetch = async (url, o) => { if (url.endsWith('/models')) return models(); const b = JSON.parse(o.body); asked.push(b); return answer(b, o); }; };

test('xếp model nhanh lên đầu', () => assert.deepEqual(pickModels(['models/gemini-3-pro', 'gemini-9-flash', 'gemini-flash-lite-latest', 'gemini-9-flash-lite', 'gemini-9-flash-image', 'gemma']), ['gemini-flash-lite-latest', 'gemini-9-flash-lite', 'gemini-9-flash', 'gemini-3-pro']));
test('quá tải hoặc đứt giữa câu thì đổi model, lần sau nhớ model chạy được', async () => {
  serve((b) => (b.model === 'gemini-flash-lite-latest' ? err(503, 'busy') : b.model === 'gemini-9-flash-lite' ? new Response('data: {"choices":[{"delta":{"content":"nửa"}}]}\n\n') : sse('Đủ ', 'câu')));
  const seen = [];
  assert.equal(await complete('k1', [], { onText: (t) => seen.push(t) }), 'Đủ câu');
  assert.deepEqual(asked.map((b) => b.model), ['gemini-flash-lite-latest', 'gemini-9-flash-lite', 'gemini-flash-latest']);
  assert.equal(seen.at(-1), 'Đủ câu');
  await complete('k1', []); assert.equal(asked.at(-1).model, 'gemini-flash-latest');
});
test('model không nhận reasoning_effort thì thử lại không có', async () => {
  serve((b) => (b.reasoning_effort ? err(400, 'Thinking level not supported') : sse('ok')));
  assert.equal(await complete('k2', []), 'ok'); assert.equal(asked.length, 2);
});
test('sai key thì báo ngay, không thử model khác', async () => {
  serve(() => err(400, 'Please pass a valid API key'));
  await assert.rejects(complete('k3', []), /API key sai/); assert.equal(asked.length, 1);
  globalThis.fetch = async () => err(400, 'API key not valid'); await assert.rejects(checkKey('x'), /API key sai/);
  globalThis.fetch = async () => { throw new TypeError('Load failed'); }; await assert.rejects(checkKey('x'), /kiểm tra mạng/);
});
test('bấm Dừng', async () => {
  serve((b, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(new DOMException('', 'AbortError')))));
  const c = new AbortController(); setTimeout(() => c.abort(), 20);
  await assert.rejects(complete('k4', [], { signal: c.signal }), { name: 'AbortError' }); assert.equal(asked.length, 1);
});
test('kiểm tra dữ liệu AI trả về', () => {
  const out = parseEntries('```json\n{"entries":[{"amount":50000.4,"category":"FOOD","note":" Phở ","date":"2026-12-22"},{"amount":"9","category":"FOOD","date":"2030-01-01"},{"amount":1,"category":"HACK"}]}\n```', today);
  assert.deepEqual(out, [{ amount: 50000, category: 'FOOD', note: 'Phở', date: '2026-12-22' }, { amount: null, category: 'FOOD', note: '', date: today }]);
  for (const bad of ['', 'xin lỗi', '{"entries":[]}', '{"entries":5}']) assert.throws(() => parseEntries(bad, today));
});
test('sổ gửi cho cố vấn', async () => {
  const t = (date, category, amount, note) => ({ date, category, amount, note });
  const book = [t('2026-12-20', 'FOOD', 50000, 'Phở'), t('2026-12-01', 'SALARY', 9000000, ''), t('2026-09-30', 'FUN', 70000, 'Phim'), t('2025-12-31', 'FUN', 1, 'cũ')];
  const l = ledger(book, today);
  assert.match(l, /2026-12: thu 9000000, chi 50000; Ăn uống 50000; Lương 9000000/); assert.match(l, /2026-09: thu 0, chi 70000/);
  assert.match(l, /2026-12-20 \| Ăn uống \| -50000 \| Phở/); assert.doesNotMatch(l, /Phim|cũ|2025/); assert.match(ledger([], today), /trống/);
  serve(() => sse('ok')); await chat('k5', [{ user: true, text: 'hỏi' }], book, {}, today);
  assert.deepEqual(asked[0].messages.map((m) => m.role), ['system', 'user']);
});
