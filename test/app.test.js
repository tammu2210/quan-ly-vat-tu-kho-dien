const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb, seed } = require('../src/db');
const { service } = require('../src/service');
const { createServer } = require('../src/server');

const ql = { id: 1, vai_tro: 'quan_ly' }, tk = { id: 2, vai_tro: 'thu_kho' }, dt = { id: 3, vai_tro: 'doi_truong' };
const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'ewm-'));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
function setup() { const db = openDb(); seed(db); return { db, s: service(db, uploads) }; }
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
  s.reportUsage(dt, { congTrinhId: 1, vatTuId: 1, daDung: 420, huHong: 10, conLai: 5, anh: PNG });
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
  assert.throws(() => s.reportUsage(dt, { ...base, huHong: 1, anh: 'data:image/png;base64,aGVsbG8=' }), /JPG hoặc PNG/);
  assert.throws(() => s.reportUsage(dt, { ...base, daDung: 101 }), /vượt quá/);
  assert.throws(() => s.reportUsage(dt, { ...base, conLai: -1 }), /không hợp lệ/);
});
test('quản lý vật tư, công trình, định mức, người dùng', () => {
  const { s } = setup();
  const m = s.saveMaterial(tk, { ten: 'Ống luồn D20', donVi: 'm', tonToiThieu: 50 });
  assert.throws(() => s.saveMaterial(tk, { ten: 'Ống luồn D20', donVi: 'm', tonToiThieu: 0 }), /đã tồn tại/);
  assert.throws(() => s.saveMaterial(tk, { id: 1, ten: 'Dây', donVi: 'cuộn', tonToiThieu: 0 }), /không đổi được đơn vị/);
  const u = s.saveUser(ql, { ten: 'Đội 2', taiKhoan: 'doi2', matKhau: '123456', vaiTro: 'doi_truong' });
  const c = s.saveSite(ql, { ten: 'Nhà B', doiTruongId: u.id, nguong: 5 });
  s.saveQuota(ql, { congTrinhId: c.id, vatTuId: m.id, soLuong: 100 });
  s.saveQuota(ql, { congTrinhId: c.id, vatTuId: m.id, soLuong: 200 });
  assert.strictEqual(s.quotas(ql).find(q => q.cong_trinh_id == c.id).so_luong, 200);
  assert.throws(() => s.saveUser(ql, { id: u.id, ten: 'Đội 2', vaiTro: 'thu_kho' }), /đang phụ trách/);
  assert.throws(() => s.saveSite(ql, { ten: 'Nhà C', doiTruongId: 2, nguong: 3 }), /Đội trưởng không hợp lệ/);
  assert.throws(() => s.users(tk), /không có quyền/);
  assert.ok(!('mat_khau_hash' in s.users(ql)[0]));
});
test('kiểm kê tạo phiếu điều chỉnh, lệch thì phải ghi lý do', () => {
  const { s } = setup();
  assert.throws(() => s.stocktake(tk, { vatTuId: 1, thucTe: 990 }), /lý do/);
  assert.strictEqual(s.stocktake(tk, { vatTuId: 1, thucTe: 990, ghiChu: 'đếm thiếu' }).chenhLech, -10);
  assert.strictEqual(s.stockList()[0].ton, 990);
  assert.strictEqual(s.stocktakes(ql).length, 1);
});
test('ảnh minh chứng xem được đúng quyền; xuất Excel và nhãn QR', () => {
  const { s } = setup();
  receive(s, 100);
  const { id } = s.reportUsage(dt, { congTrinhId: 1, vatTuId: 1, daDung: 0, huHong: 1, conLai: 99, anh: PNG });
  assert.strictEqual(s.evidence(ql, id).anh, PNG);
  assert.throws(() => s.evidence({ id: 99, vai_tro: 'doi_truong' }, id), /không thuộc đội/);
  assert.strictEqual(Buffer.from(s.exportExcel(ql).data, 'base64').subarray(0, 2).toString(), 'PK');
  assert.match(s.labels(tk)[0].svg, /^<svg/);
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
