// Cùng các câu mẫu với ParserTest.kt của bản Android.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findAmounts, parseSpeech } from '../docs/parser.js';
import { addDays, addMonths, dayLabel, isDate, money } from '../docs/format.js';
import { fromBackup, toBackup } from '../docs/store.js';

const today = '2026-12-23';
const say = (s) => parseSpeech(s, today);
test('số tiền trong câu', () => {
  const cases = { 'ăn phở 50k': 50000, 'ăn phở 50 nghìn': 50000, 'cà phê 35.000 đồng': 35000, 'gửi xe 5000đ': 5000, 'năm mươi lăm nghìn': 55000,
    'hai lăm nghìn': 25000, 'mười lăm ngàn': 15000, 'một trăm linh năm nghìn': 105000, 'một trăm hai mươi nghìn': 120000, 'trăm rưỡi': 150000,
    'hết hai trăm': 200000, 'năm chục': 50000, '5 chục nghìn': 50000, '2 trăm nghìn': 200000, '1tr2': 1200000, '1tr250': 1250000, '1 triệu 2': 1200000,
    '2k5': 2500, 'một triệu hai trăm nghìn': 1200000, '1 triệu 200 nghìn': 1200000, 'hai triệu rưỡi': 2500000, '1,5 triệu': 1500000, '2.5 triệu': 2500000,
    '3 củ': 3000000, '1.250.000': 1250000, '1 tỷ 2': 1200000000, 'mua áo 1 triệu 2 cái': 1000000, 'cho ba 500 nghìn': 500000,
    'cho ba năm trăm nghìn': 500000, 'mua 2 chục trứng 70k': 70000, 'trà sữa 90k 3 ly': 90000 };
  for (const [s, v] of Object.entries(cases)) assert.deepEqual(findAmounts(s).map((a) => a.value), [v], s);
  for (const s of ['mua 3 cái áo', 'tháng năm năm 2026', 'gọi 0912345678', '']) assert.deepEqual(findAmounts(s), [], s);
});
test('một khoản, nhiều khoản', () => {
  assert.deepEqual(say('hôm qua đổ xăng hết 80 nghìn'), [{ amount: 80000, category: 'TRANSPORT', note: 'Đổ xăng', date: '2026-12-22' }]);
  assert.deepEqual(say('50k ăn phở'), [{ amount: 50000, category: 'FOOD', note: 'Ăn phở', date: today }]);
  const d = say('ăn sáng 30k, cà phê 25 nghìn và mua thuốc 120.000 đồng');
  assert.deepEqual(d.map((x) => [x.amount, x.note, x.category]), [[30000, 'Ăn sáng', 'FOOD'], [25000, 'Cà phê', 'FOOD'], [120000, 'Mua thuốc', 'HEALTH']]);
  assert.equal(say('Ăn phở 50k'.normalize('NFD'))[0].note, 'Ăn phở');
});
test('khoản thu và ngày', () => {
  assert.deepEqual(say('ngày 5 tháng 12 nhận lương 15 triệu').map((x) => [x.category, x.date]), [['SALARY', '2026-12-05']]);
  assert.equal(say('ngày 28 ăn lẩu 300k')[0].date, '2026-11-28');
  assert.deepEqual(say('ăn 3 ngày 30 nghìn').map((x) => [x.amount, x.date]), [[30000, today]]);
  assert.equal(say('ăn phở')[0].amount, null);
  assert.equal(parseSpeech('ngày 31 ăn lẩu 300k', '2027-01-05')[0].date, '2026-12-31');
});
test('định dạng', () => {
  assert.equal(money(1250000), '1.250.000 ₫'); assert.equal(money(-500), '-500 ₫'); assert.equal(money(0), '0 ₫');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31'); assert.equal(addMonths('2026-01', -1), '2025-12'); assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.ok(isDate('2028-02-29')); assert.ok(!isDate('2026-02-29')); assert.ok(!isDate('2026-13-01'));
  assert.equal(dayLabel(today, today), 'Hôm nay, 23/12'); assert.equal(dayLabel('2026-12-20', today), 'Chủ Nhật, 20/12'); assert.equal(dayLabel('2025-12-20', today), 'Thứ Bảy, 20/12/2025');
});
test('sao lưu rồi khôi phục giữ nguyên từng khoản, file hỏng thì từ chối', () => {
  const list = [{ id: 'a', amount: 50000, category: 'FOOD', note: 'Phở "tái" <b>', date: today, raw: null, at: 5 }];
  assert.deepEqual(fromBackup(toBackup(list)), list);
  for (const bad of ['x', '{}', '[]', JSON.stringify({ app: 'so-chi-tieu', txns: [list[0], { ...list[0], amount: '5' }] }), JSON.stringify({ app: 'so-chi-tieu', txns: [{ ...list[0], date: '2026-02-30' }] })]) assert.throws(() => fromBackup(bad));
});
