// Chạy: node test/e2e.mjs <ảnh bill>. Mở app thật trong trình duyệt giả lập iPhone, AI là máy chủ giả.
import http from 'node:http';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const { chromium, devices } = createRequire('/')('playwright');
const root = new URL('../docs/', import.meta.url);
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json' };
const server = http.createServer(async (q, r) => {
  const f = q.url.replace(/^\/so\//, '').replace(/\?.*/, '') || 'index.html';
  try { const b = await readFile(new URL(f, root)); r.writeHead(200, { 'content-type': types[f.split('.').pop()] }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0);
await new Promise((ok) => server.once('listening', ok));
const url = `http://localhost:${server.address().port}/so/`;
const browser = await chromium.launch();
const { defaultBrowserType, ...iphone } = devices['iPhone 15'];
const ctx = await browser.newContext({ ...iphone, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', acceptDownloads: true });
await ctx.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { value: !sessionStorage.safari }); });
const page = await ctx.newPage();
page.setDefaultTimeout(5000);
const problems = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push(String(e)));
let ai = 'ok', bodies = [];
await ctx.route('https://generativelanguage.googleapis.com/**', async (route) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  if (route.request().url().endsWith('/models')) return route.fulfill({ headers: cors, json: { data: [{ id: 'models/gemini-flash-lite-latest' }] } });
  const b = route.request().postDataJSON(); bodies.push(b);
  if (ai === 'down') return route.fulfill({ status: 503, headers: cors, json: [{ error: { message: 'busy' } }] });
  const last = b.messages.at(-1).content;
  const entry = (amount, category, note) => JSON.stringify({ entries: [{ amount, category, note, date: '2026-12-21' }] });
  const text = Array.isArray(last) ? entry(144000, 'FOOD', 'Cơm tấm Ba Ghiền') : last.startsWith('Người dùng vừa nói') ? entry(99000, 'FUN', 'AI đọc') : 'Tháng này bác tiêu nhiều nhất cho Mua sắm.';
  return route.fulfill({ headers: { ...cors, 'content-type': 'text/event-stream' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: 'stop' }] })}\n\n` });
});
const shot = (n) => page.screenshot({ path: new URL(`../shots/${n}.png`, import.meta.url).pathname });
const tap = (name, exact = true) => page.getByRole('button', { name, exact }).click();
const sees = (t) => page.getByText(t, { exact: false }).first().waitFor();
const total = () => page.locator('.total').textContent();

await page.goto(url); await sees('Chưa có khoản nào'); await shot('1-empty');
// Nói nhiều khoản, bộ đọc có sẵn
await tap('Nói hoặc gõ'); assert.ok(await page.locator('textarea').evaluate((e) => e === document.activeElement)); await shot('2-speak');
await page.locator('textarea').fill('ăn phở 50 nghìn, đổ xăng 80k, mua áo 350k, nhận lương 15 triệu'); await tap('Xong');
await sees('Lưu cả 4 khoản'); await shot('3-review');
for (const n of ['Chi', 'Thu']) assert.ok((await page.getByRole('button', { name: n, exact: true }).boundingBox()).height >= 48);
await tap('Thu'); await sees('💼 Lương'); await tap('Chi'); assert.equal(await page.getByRole('button', { name: '🍜 Ăn uống' }).getAttribute('aria-pressed'), 'true'); await tap('Lưu cả 4 khoản');
await sees('Đổ xăng'); assert.equal(await total(), '480.000 ₫');
// Nhập tay: con trỏ, dấu chấm, chữ lạ
await tap('Nhập tay'); assert.ok(await page.locator('.amount').evaluate((e) => e === document.activeElement));
assert.ok(await page.getByRole('button', { name: 'Lưu' }).isDisabled());
await page.keyboard.type('1250000'); assert.equal(await page.locator('.amount').inputValue(), '1.250.000');
await page.locator('.amount').evaluate((e) => e.setSelectionRange(1, 1)); await page.keyboard.type('9'); assert.equal(await page.locator('.amount').inputValue(), '19.250.000');
await page.keyboard.press('Backspace'); assert.equal(await page.locator('.amount').inputValue(), '1.250.000');
await tap('🏠 Nhà cửa'); assert.equal(await page.locator('.amount').inputValue(), '1.250.000');
await page.getByLabel('Ghi chú').fill('<img src=x onerror=alert(1)>'); await tap('Lưu');
await sees('<img src=x'); assert.equal(await total(), '1.730.000 ₫'); await page.waitForTimeout(4400); await shot('4-home');
// Sửa, xoá
await tap(/Ăn phở/, false); await page.locator('.amount').fill('60000'); await tap('Lưu'); assert.equal(await total(), '1.740.000 ₫');
await tap(/<img/, false); await tap('Xoá'); await page.locator('dialog').getByRole('button', { name: 'Xoá', exact: true }).click(); await sees('Đã xoá'); assert.equal(await total(), '490.000 ₫');
// Bill khi chưa có key thì đưa tới Cài đặt
await tap('Bill'); await sees('AI Gemini'); await shot('5-settings');
await page.getByLabel('API key Gemini').fill('thu'); await tap('Lưu và kiểm tra'); await sees('Kết nối tốt');
await tap('Quay lại');
const [chooser] = await Promise.all([page.waitForEvent('filechooser'), tap('Bill')]); await chooser.setFiles(process.argv[2]);
await sees('Ghi chú'); assert.equal(await page.locator('.amount').inputValue(), '144.000'); await page.locator('.bill').waitFor(); await shot('6-bill');
assert.ok(bodies.at(-1).messages[1].content[1].image_url.url.startsWith('data:image/jpeg;base64,'));
await tap('Lưu'); await tap(/Ba Ghiền/, false); await page.locator('.bill').waitFor(); await tap('Bỏ qua');
// AI đọc câu nói, AI hỏng thì dùng bộ đọc có sẵn
await tap('Nói hoặc gõ'); await page.locator('textarea').fill('xem phim 99k'); await tap('Xong'); await sees('Câu đã nói'); assert.equal(await page.getByLabel('Ghi chú').inputValue(), 'AI đọc'); await tap('Bỏ qua');
ai = 'down'; await tap('Nói hoặc gõ'); await page.locator('textarea').fill('xem phim 99k'); await tap('Xong'); await sees('Đã dùng bộ đọc có sẵn'); assert.equal(await page.getByLabel('Ghi chú').inputValue(), 'Xem phim'); await tap('Bỏ qua');
// Chat: lỗi, thử lại, giữ sau khi mở lại
await tap('Chat AI'); await tap('Tôi nên cắt khoản nào?'); await page.getByRole('button', { name: 'Thử lại' }).waitFor(); await page.locator('main .error').getByText('AI đang quá tải').waitFor(); ai = 'ok'; await tap('Thử lại'); await sees('nhiều nhất cho Mua sắm'); await shot('7-chat');
assert.match(bodies.at(-1).messages[0].content, /chi 634000/);
// Sao lưu, khôi phục
await tap('Quay lại'); await tap('Cài đặt');
await page.evaluate(() => { navigator.canShare = undefined; });
const [dl] = await Promise.all([page.waitForEvent('download'), tap('Sao lưu ra file')]); const file = await dl.path(); await sees('Đã sao lưu');
const saved = JSON.parse(await readFile(file, 'utf8')); assert.equal(saved.txns.length, 5); assert.ok(!JSON.stringify(saved).includes('thu"'));
// Mất mạng: mở lại vẫn chạy, dữ liệu còn nguyên
await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(500);
server.closeAllConnections(); server.close(); await ctx.setOffline(true);
await page.reload(); await sees('Đổ xăng'); assert.equal(await total(), '634.000 ₫');
// Xoá sạch rồi khôi phục
await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('so-chi-tieu'); r.onsuccess = () => { const t = r.result.transaction('txn', 'readwrite'); t.objectStore('txn').clear(); t.oncomplete = () => { r.result.close(); ok(); }; }; }));
await page.reload(); await sees('Chưa có khoản nào'); await tap('Cài đặt');
const [c2] = await Promise.all([page.waitForEvent('filechooser'), tap('Khôi phục từ file')]); await c2.setFiles({ name: 'b.json', mimeType: 'application/json', buffer: await readFile(file) });
await tap('Khôi phục'); await sees('Đổ xăng'); assert.equal(await total(), '634.000 ₫');
await page.emulateMedia({ colorScheme: 'dark' }); await page.waitForTimeout(4400); await shot('8-dark');
await page.evaluate(() => { sessionStorage.safari = '1'; }); await page.reload(); await sees('Thêm app ra màn hình chính'); await shot('9-safari');
for (const w of [320, 393]) { await page.setViewportSize({ width: w, height: 600 }); assert.ok(await page.evaluate(() => document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth), `tràn ngang ở ${w}`); }
console.log('E2E OK', problems.filter((p) => !/503|ERR_INTERNET|ERR_FAILED/.test(p)));
await browser.close();
