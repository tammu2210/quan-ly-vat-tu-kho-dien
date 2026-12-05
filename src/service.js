// Service: nghiệp vụ và phân quyền
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const repository = require('./repository');
const { qrSvg } = require('./qr');
const { workbook } = require('./xlsx');
const { hashPassword } = require('./auth');

class AppError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const fail = (m, s) => { throw new AppError(m, s); };
const round = n => Math.round(n * 1000) / 1000;

// Chỉ nhận ảnh JPG hoặc PNG, kiểm tra theo nội dung file
function readImage(dataUrl) {
  const m = /^data:image\/(?:jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  const data = m && Buffer.from(m[1], 'base64');
  const ext = !data ? null : data.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'jpg'
    : data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'png' : null;
  if (!ext) throw new AppError('Ảnh minh chứng phải là file JPG hoặc PNG');
  if (data.length > 2 * 1024 * 1024) throw new AppError('Ảnh không được quá 2 MB');
  return { data, ext };
}

function service(db, uploadDir = path.join(__dirname, '..', 'uploads')) {
  const r = repository(db);
  const need = (user, ...roles) => roles.includes(user.vai_tro) || fail('Bạn không có quyền thực hiện thao tác này', 403);
  const num = (v, name, { zero = false } = {}) => {
    const n = typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN;
    if (!Number.isFinite(n) || n < 0 || (!zero && n === 0)) fail(`${name} không hợp lệ`);
    return n;
  };
  const material = id => r.one('SELECT * FROM vat_tu WHERE id=?', Number(id)) || fail('Không tìm thấy vật tư', 404);
  const site = (user, id) => {
    const s = r.one('SELECT * FROM cong_trinh WHERE id=?', Number(id)) || fail('Không tìm thấy công trình', 404);
    if (user.vai_tro === 'doi_truong' && s.doi_truong_id !== user.id) fail('Công trình không thuộc đội của bạn', 403);
    return s;
  };
  const addSlip = (user, loai, vatTu, soLuong, { siteId = null, requestId = null, status = 'da_xac_nhan', note = null } = {}) =>
    r.run(`INSERT INTO phieu_kho(loai,vat_tu_id,so_luong,cong_trinh_id,yeu_cau_id,trang_thai,ghi_chu,nguoi_lap_id)
      VALUES(?,?,?,?,?,?,?,?)`, loai, vatTu, soLuong, siteId, requestId, status, note, user.id).lastInsertRowid;

  // Số liệu một vật tư tại một công trình
  function balance(siteId, materialId) {
    const slip = loai => r.one(`SELECT COALESCE(SUM(so_luong),0) v FROM phieu_kho
      WHERE cong_trinh_id=? AND vat_tu_id=? AND loai=? AND trang_thai='da_xac_nhan'`, siteId, materialId, loai).v;
    const used = r.one(`SELECT COALESCE(SUM(da_dung),0) d, COALESCE(SUM(hu_hong),0) h FROM bao_cao
      WHERE cong_trinh_id=? AND vat_tu_id=?`, siteId, materialId);
    const last = r.one('SELECT con_lai, xuat_luc_bao, tra_luc_bao FROM bao_cao WHERE cong_trinh_id=? AND vat_tu_id=? ORDER BY id DESC LIMIT 1', siteId, materialId);
    const daXuat = slip('xuat'), hoanTra = slip('hoan_tra');
    // Hàng trả về sau lần báo cáo cuối được trừ khỏi số còn tại công trình
    const conLai = last ? Math.max(0, round(last.con_lai - (hoanTra - last.tra_luc_bao))) : 0;
    // Nhận thêm hàng sau lần báo cáo cuối thì phải báo cáo lại
    return { daXuat, hoanTra, daDung: used.d, huHong: used.h, conLai, coBaoCao: !!last && daXuat <= last.xuat_luc_bao };
  }

  const text = (v, name) => {
    const t = String(v ?? '').trim();
    return t && t.length <= 100 ? t : fail(`${name} không hợp lệ`);
  };
  const unique = (table, column, value, id) => {
    if (r.one(`SELECT id FROM ${table} WHERE ${column}=? AND id<>?`, value, Number(id) || 0)) fail(`"${value}" đã tồn tại`, 409);
  };

  const api = {
    saveMaterial(user, b) {
      need(user, 'thu_kho');
      const ten = text(b.ten, 'Tên vật tư'), donVi = text(b.donVi, 'Đơn vị'), min = num(b.tonToiThieu, 'Tồn tối thiểu', { zero: true });
      unique('vat_tu', 'ten', ten, b.id);
      if (!b.id) return { id: r.run('INSERT INTO vat_tu(ten,don_vi,ton_toi_thieu) VALUES(?,?,?)', ten, donVi, min).lastInsertRowid };
      const m = material(b.id);
      if (m.don_vi !== donVi && r.one('SELECT id FROM phieu_kho WHERE vat_tu_id=?', m.id)) fail('Vật tư đã có phiếu kho nên không đổi được đơn vị', 409);
      r.run('UPDATE vat_tu SET ten=?, don_vi=?, ton_toi_thieu=? WHERE id=?', ten, donVi, min, m.id);
      return { id: m.id };
    },
    saveSite(user, b) {
      need(user, 'quan_ly');
      const ten = text(b.ten, 'Tên công trình'), nguong = num(b.nguong, 'Ngưỡng hao hụt', { zero: true });
      if (nguong > 100) fail('Ngưỡng hao hụt không được quá 100%');
      const leader = r.one("SELECT id FROM nguoi_dung WHERE id=? AND vai_tro='doi_truong'", Number(b.doiTruongId)) || fail('Đội trưởng không hợp lệ');
      unique('cong_trinh', 'ten', ten, b.id);
      if (!b.id) return { id: r.run('INSERT INTO cong_trinh(ten,doi_truong_id,nguong_hao_hut) VALUES(?,?,?)', ten, leader.id, nguong).lastInsertRowid };
      const s = site(user, b.id);
      r.run('UPDATE cong_trinh SET ten=?, doi_truong_id=?, nguong_hao_hut=? WHERE id=?', ten, leader.id, nguong, s.id);
      return { id: s.id };
    },
    quotas(user) {
      return r.all(`SELECT d.*, c.ten cong_trinh, v.ten vat_tu, v.don_vi FROM dinh_muc d
        JOIN cong_trinh c ON c.id=d.cong_trinh_id JOIN vat_tu v ON v.id=d.vat_tu_id
        WHERE ? <> 'doi_truong' OR c.doi_truong_id=? ORDER BY c.id, v.id`, user.vai_tro, user.id);
    },
    saveQuota(user, b) {
      need(user, 'quan_ly');
      const s = site(user, b.congTrinhId), m = material(b.vatTuId), q = num(b.soLuong, 'Định mức');
      r.run(`INSERT INTO dinh_muc VALUES(?,?,?) ON CONFLICT(cong_trinh_id,vat_tu_id) DO UPDATE SET so_luong=excluded.so_luong`, s.id, m.id, q);
      return { ok: true };
    },
    users(user) {
      need(user, 'quan_ly');
      return r.all('SELECT id, ten, tai_khoan, vai_tro FROM nguoi_dung ORDER BY id');
    },
    saveUser(user, b) {
      need(user, 'quan_ly');
      const ten = text(b.ten, 'Họ tên'), role = String(b.vaiTro), password = String(b.matKhau || '');
      if (!['quan_ly', 'thu_kho', 'doi_truong'].includes(role)) fail('Vai trò không hợp lệ');
      if ((!b.id || password) && password.length < 6) fail('Mật khẩu cần ít nhất 6 ký tự');
      if (!b.id) {
        const account = text(b.taiKhoan, 'Tài khoản');
        unique('nguoi_dung', 'tai_khoan', account);
        return { id: r.run('INSERT INTO nguoi_dung(ten,tai_khoan,mat_khau_hash,vai_tro) VALUES(?,?,?,?)', ten, account, hashPassword(password), role).lastInsertRowid };
      }
      const old = r.one('SELECT * FROM nguoi_dung WHERE id=?', Number(b.id)) || fail('Không tìm thấy người dùng', 404);
      if (old.id === user.id && role !== old.vai_tro) fail('Không thể tự đổi vai trò của mình', 409);
      if (role !== 'doi_truong' && r.one('SELECT id FROM cong_trinh WHERE doi_truong_id=?', old.id)) fail('Người này đang phụ trách công trình, hãy đổi đội trưởng trước', 409);
      r.run('UPDATE nguoi_dung SET ten=?, vai_tro=?, mat_khau_hash=? WHERE id=?', ten, role, password ? hashPassword(password) : old.mat_khau_hash, old.id);
      return { id: old.id };
    },
    stockList: () => r.all('SELECT * FROM vat_tu ORDER BY id').map(m => {
      const ton = round(r.stock(m.id));
      return { ...m, ton, sapHet: ton <= m.ton_toi_thieu };
    }),
    sites: user => user.vai_tro === 'doi_truong'
      ? r.all('SELECT * FROM cong_trinh WHERE doi_truong_id=?', user.id) : r.all('SELECT * FROM cong_trinh'),
    requests: user => r.all(`SELECT y.*, c.ten cong_trinh, v.ten vat_tu, v.don_vi, d.so_luong dinh_muc, p.id phieu_id, p.trang_thai phieu_trang_thai,
        (SELECT COALESCE(SUM(so_luong),0) FROM yeu_cau z WHERE z.cong_trinh_id=y.cong_trinh_id AND z.vat_tu_id=y.vat_tu_id AND z.trang_thai='da_duyet') da_duyet
      FROM yeu_cau y JOIN cong_trinh c ON c.id=y.cong_trinh_id JOIN vat_tu v ON v.id=y.vat_tu_id
      LEFT JOIN dinh_muc d ON d.cong_trinh_id=y.cong_trinh_id AND d.vat_tu_id=y.vat_tu_id
      LEFT JOIN phieu_kho p ON p.yeu_cau_id=y.id
      WHERE ? <> 'doi_truong' OR c.doi_truong_id=? ORDER BY y.id DESC`, user.vai_tro, user.id),

    createRequest(user, b) {
      need(user, 'doi_truong');
      const s = site(user, b.congTrinhId), m = material(b.vatTuId);
      return { id: r.run('INSERT INTO yeu_cau(cong_trinh_id,vat_tu_id,so_luong) VALUES(?,?,?)', s.id, m.id, num(b.soLuong, 'Số lượng')).lastInsertRowid };
    },
    decide(user, id, approve) {
      need(user, 'quan_ly');
      const res = r.run("UPDATE yeu_cau SET trang_thai=? WHERE id=? AND trang_thai='cho_duyet'", approve ? 'da_duyet' : 'tu_choi', Number(id));
      if (!res.changes) fail('Yêu cầu không ở trạng thái chờ duyệt', 409);
      return { ok: true };
    },
    issue(user, requestId) {
      need(user, 'thu_kho');
      return r.transaction(() => {
        const y = r.one('SELECT * FROM yeu_cau WHERE id=?', Number(requestId)) || fail('Không tìm thấy yêu cầu', 404);
        if (y.trang_thai !== 'da_duyet') fail('Yêu cầu chưa được duyệt', 409);
        if (r.one('SELECT id FROM phieu_kho WHERE yeu_cau_id=?', y.id)) fail('Yêu cầu này đã được xuất kho', 409);
        if (r.stock(y.vat_tu_id) < y.so_luong) fail('Không đủ tồn kho để xuất', 409);
        return { id: addSlip(user, 'xuat', y.vat_tu_id, y.so_luong, { siteId: y.cong_trinh_id, requestId: y.id, status: 'cho_nhan' }) };
      });
    },
    confirmReceipt(user, slipId) {
      need(user, 'doi_truong');
      const p = r.one("SELECT * FROM phieu_kho WHERE id=? AND loai='xuat'", Number(slipId)) || fail('Không tìm thấy phiếu', 404);
      site(user, p.cong_trinh_id);
      if (p.trang_thai !== 'cho_nhan') fail('Phiếu đã được xác nhận', 409);
      r.run("UPDATE phieu_kho SET trang_thai='da_xac_nhan' WHERE id=?", p.id);
      return { ok: true };
    },
    importStock(user, b) {
      need(user, 'thu_kho');
      return { id: addSlip(user, 'nhap', material(b.vatTuId).id, num(b.soLuong, 'Số lượng')) };
    },
    returnStock(user, b) {
      need(user, 'thu_kho');
      return r.transaction(() => {
        const s = site(user, b.congTrinhId), m = material(b.vatTuId), q = num(b.soLuong, 'Số lượng');
        const x = balance(s.id, m.id);
        if (q > x.daXuat - x.hoanTra - x.daDung - x.huHong + 1e-9) fail('Hoàn trả nhiều hơn số đang giữ tại công trình', 409);
        return { id: addSlip(user, 'hoan_tra', m.id, q, { siteId: s.id }) };
      });
    },
    adjust(user, b) {
      need(user, 'thu_kho');
      return r.transaction(() => {
        const m = material(b.vatTuId), q = Number(b.soLuong), note = String(b.ghiChu || '').trim();
        if (!Number.isFinite(q) || q === 0) fail('Số lượng điều chỉnh không hợp lệ');
        if (!note) fail('Phiếu điều chỉnh cần ghi lý do');
        if (r.stock(m.id) + q < 0) fail('Điều chỉnh làm tồn kho âm', 409);
        return { id: addSlip(user, 'dieu_chinh', m.id, q, { note }) };
      });
    },
    reportUsage(user, b) {
      need(user, 'doi_truong');
      const s = site(user, b.congTrinhId), m = material(b.vatTuId);
      const d = num(b.daDung, 'Số đã dùng', { zero: true }), h = num(b.huHong, 'Số hư hỏng', { zero: true });
      const c = num(b.conLai, 'Số còn lại', { zero: true });
      if (h > 0 && !b.anh) fail('Hư hỏng cần có ảnh minh chứng');
      const image = b.anh ? readImage(b.anh) : null;
      const x = balance(s.id, m.id);
      if (x.daDung + x.huHong + x.hoanTra + d + h + c > x.daXuat + 1e-9) fail('Tổng số báo cáo vượt quá số đã nhận', 409);
      let proof = null;
      if (image) {
        proof = `${crypto.randomUUID()}.${image.ext}`;
        fs.mkdirSync(uploadDir, { recursive: true });
        fs.writeFileSync(path.join(uploadDir, proof), image.data);
      }
      return { id: r.run('INSERT INTO bao_cao(cong_trinh_id,vat_tu_id,da_dung,hu_hong,con_lai,minh_chung,xuat_luc_bao,tra_luc_bao) VALUES(?,?,?,?,?,?,?,?)',
        s.id, m.id, d, h, c, proof, x.daXuat, x.hoanTra).lastInsertRowid };
    },
    // Chênh lệch = Đã xuất − Đã dùng − Hoàn trả − Hư hỏng có minh chứng − Còn tại công trình
    reconcile(user, siteId) {
      const s = site(user, siteId);
      return r.all('SELECT * FROM vat_tu ORDER BY id').map(m => {
        const x = balance(s.id, m.id);
        const lech = round(x.daXuat - x.daDung - x.hoanTra - x.huHong - x.conLai);
        const tyLe = x.daXuat ? round(lech / x.daXuat * 100) : 0;
        const trangThai = !x.daXuat ? 'chua_xuat' : !x.coBaoCao ? 'chua_bao_cao'
          : Math.abs(tyLe) > s.nguong_hao_hut ? 'canh_bao' : 'binh_thuong';
        return { vatTu: m.ten, donVi: m.don_vi, ...x, chenhLech: lech, tyLe, trangThai };
      }).filter(x => x.trangThai !== 'chua_xuat');
    },
    stocktake(user, b) {
      need(user, 'thu_kho');
      return r.transaction(() => {
        const m = material(b.vatTuId), actual = num(b.thucTe, 'Số thực tế', { zero: true }), system = round(r.stock(m.id));
        const diff = round(actual - system), note = String(b.ghiChu || '').trim();
        if (diff !== 0 && !note) fail('Có chênh lệch thì cần ghi lý do');
        r.run('INSERT INTO kiem_ke(vat_tu_id,so_he_thong,so_thuc_te,ghi_chu,nguoi_lap_id) VALUES(?,?,?,?,?)', m.id, system, actual, note || null, user.id);
        if (diff !== 0) addSlip(user, 'dieu_chinh', m.id, diff, { note: `Kiểm kê: ${note}` });
        return { chenhLech: diff };
      });
    },
    stocktakes(user) {
      need(user, 'thu_kho', 'quan_ly');
      return r.all(`SELECT k.*, v.ten vat_tu, v.don_vi FROM kiem_ke k JOIN vat_tu v ON v.id=k.vat_tu_id ORDER BY k.id DESC LIMIT 50`);
    },
    reports(user) {
      return r.all(`SELECT b.id, b.da_dung, b.hu_hong, b.con_lai, b.minh_chung, b.ngay, c.ten cong_trinh, v.ten vat_tu, v.don_vi
        FROM bao_cao b JOIN cong_trinh c ON c.id=b.cong_trinh_id JOIN vat_tu v ON v.id=b.vat_tu_id
        WHERE ? <> 'doi_truong' OR c.doi_truong_id=? ORDER BY b.id DESC LIMIT 50`, user.vai_tro, user.id);
    },
    evidence(user, reportId) {
      const b = r.one('SELECT * FROM bao_cao WHERE id=?', Number(reportId)) || fail('Không tìm thấy báo cáo', 404);
      site(user, b.cong_trinh_id);
      const name = /^[0-9a-f-]{36}\.(jpg|png)$/.exec(b.minh_chung || '');
      const file = name && path.join(uploadDir, name[0]);
      if (!file || !fs.existsSync(file)) fail('Báo cáo không có ảnh', 404);
      return { anh: `data:image/${name[1] === 'png' ? 'png' : 'jpeg'};base64,${fs.readFileSync(file).toString('base64')}` };
    },
    labels(user) {
      need(user, 'thu_kho');
      return r.all('SELECT * FROM vat_tu ORDER BY id').map(m => ({ id: m.id, ten: m.ten, ma: `EWM-VT-${m.id}`, svg: qrSvg(`EWM-VT-${m.id}`) }));
    },
    exportExcel(user) {
      const STATE = { canh_bao: 'Cảnh báo hao hụt', binh_thuong: 'Bình thường', chua_bao_cao: 'Chưa báo cáo' };
      const stockRows = api.stockList().map(m => [m.ten, m.don_vi, m.ton, m.ton_toi_thieu, m.sapHet ? 'Sắp hết' : 'Đủ hàng']);
      const lossRows = api.sites(user).flatMap(s => api.reconcile(user, s.id).map(x =>
        [s.ten, x.vatTu, x.donVi, x.daXuat, x.daDung, x.hoanTra, x.huHong, x.conLai, x.chenhLech, x.tyLe, STATE[x.trangThai]]));
      return { ten: 'EWM-bao-cao.xlsx', data: workbook([
        { name: 'Tồn kho', rows: [['Vật tư', 'Đơn vị', 'Tồn', 'Tồn tối thiểu', 'Tình trạng'], ...stockRows] },
        { name: 'Đối soát', rows: [['Công trình', 'Vật tư', 'Đơn vị', 'Đã xuất', 'Đã dùng', 'Hoàn trả', 'Hư hỏng', 'Còn lại', 'Chênh lệch', 'Tỷ lệ (%)', 'Kết quả'], ...lossRows] },
      ]).toString('base64') };
    },
  };
  return api;
}
module.exports = { service, AppError };
