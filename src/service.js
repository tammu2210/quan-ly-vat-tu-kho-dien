// Service: nghiệp vụ và phân quyền
const repository = require('./repository');

class AppError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const fail = (m, s) => { throw new AppError(m, s); };
const round = n => Math.round(n * 1000) / 1000;

function service(db) {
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

  return {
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
      const c = num(b.conLai, 'Số còn lại', { zero: true }), proof = String(b.minhChung || '').trim();
      if (h > 0 && !proof) fail('Hư hỏng cần có minh chứng');
      const x = balance(s.id, m.id);
      if (x.daDung + x.huHong + x.hoanTra + d + h + c > x.daXuat + 1e-9) fail('Tổng số báo cáo vượt quá số đã nhận', 409);
      return { id: r.run('INSERT INTO bao_cao(cong_trinh_id,vat_tu_id,da_dung,hu_hong,con_lai,minh_chung,xuat_luc_bao,tra_luc_bao) VALUES(?,?,?,?,?,?,?,?)',
        s.id, m.id, d, h, c, proof || null, x.daXuat, x.hoanTra).lastInsertRowid };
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
  };
}
module.exports = { service, AppError };
