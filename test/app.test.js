const test = require('node:test');
const assert = require('node:assert');
const { openDb, seed } = require('../src/db');
const { service } = require('../src/service');
const { createServer } = require('../src/server');

const ql = { id: 1, vai_tro: 'quan_ly' }, tk = { id: 2, vai_tro: 'thu_kho' }, dt = { id: 3, vai_tro: 'doi_truong' };
function setup() { const db = openDb(); seed(db); return { db, s: service(db) }; }
function receive(s, qty) {
  const { id } = s.createRequest(dt, { congTrinhId: 1, vatTuId: 1, soLuong: qty });
  s.decide(ql, id, true);
  const slip = s.issue(tk, id);
  s.confirmReceipt(dt, slip.id);
  return { id, slip };
}

test('ví dụ hao hụt: lệch 25 m (5%) thì cảnh báo', () => {
  const { s } = setup();
  receive(s, 500);
  s.returnStock(tk, { congTrinhId: 1, vatTuId: 1, soLuong: 40 });
  s.reportUsage(dt, { congTrinhId: 1, vatTuId: 1, daDung: 420, huHong: 10, conLai: 5, minhChung: 'anh01.jpg' });
  const [x] = s.reconcile(ql, 1);
  assert.deepStrictEqual([x.chenhLech, x.tyLe, x.trangThai], [25, 5, 'canh_bao']);
  assert.strictEqual(s.stockList()[0].ton, 540);
});
test('trả hàng sau khi báo cáo không làm lệch số; nhận thêm thì phải báo cáo lại', () => {
  const { s } = setup();
  receive(s, 500);
  s.reportUsage(dt, { congTrinhId: 1, vatTuId: 1, daDung: 420, huHong: 0, conLai: 80 });
  s.returnStock(tk, { congTrinhId: 1, vatTuId: 1, soLuong: 40 });
  assert.deepStrictEqual([s.reconcile(ql, 1)[0].conLai, s.reconcile(ql, 1)[0].chenhLech], [40, 0]);
  receive(s, 100);
  assert.strictEqual(s.reconcile(ql, 1)[0].trangThai, 'chua_bao_cao');
});
test('không cho xuất quá tồn kho', () => {
  const { s } = setup();
  const { id } = s.createRequest(dt, { congTrinhId: 1, vatTuId: 1, soLuong: 5000 });
  s.decide(ql, id, true);
  assert.throws(() => s.issue(tk, id), /Không đủ tồn kho/);
});
test('không xuất hoặc xác nhận hai lần', () => {
  const { s } = setup();
  const { id, slip } = receive(s, 100);
  assert.throws(() => s.issue(tk, id), /đã được xuất/);
  assert.throws(() => s.confirmReceipt(dt, slip.id), /đã được xác nhận/);
});
test('phân quyền theo vai trò và theo công trình', () => {
  const { s } = setup();
  assert.throws(() => s.importStock(dt, { vatTuId: 1, soLuong: 1 }), /không có quyền/);
  assert.throws(() => s.reconcile({ id: 99, vai_tro: 'doi_truong' }, 1), /không thuộc đội/);
});
test('hư hỏng cần minh chứng, số báo cáo không vượt số đã nhận', () => {
  const { s } = setup();
  receive(s, 100);
  const base = { congTrinhId: 1, vatTuId: 1, daDung: 10, huHong: 0, conLai: 0 };
  assert.throws(() => s.reportUsage(dt, { ...base, huHong: 1 }), /minh chứng/);
  assert.throws(() => s.reportUsage(dt, { ...base, daDung: 101 }), /vượt quá/);
  assert.throws(() => s.reportUsage(dt, { ...base, conLai: -1 }), /không hợp lệ/);
});
test('API: đăng nhập và chặn truy cập khi chưa đăng nhập', async t => {
  const server = createServer(setup().db);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  assert.strictEqual((await fetch(url + '/api/stock')).status, 401);
  const res = await fetch(url + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ taiKhoan: 'thukho', matKhau: '123456' }) });
  const { token } = await res.json();
  assert.strictEqual((await fetch(url + '/api/stock', { headers: { Authorization: 'Bearer ' + token } })).status, 200);
});
