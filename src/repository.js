// Repository: truy vấn dữ liệu
function repository(db) {
  const one = (sql, ...p) => db.prepare(sql).get(...p);
  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const run = (sql, ...p) => db.prepare(sql).run(...p);

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }

  // Tồn kho luôn tính từ phiếu, không lưu thành cột để sửa tay
  const stock = id => one(`SELECT COALESCE(SUM(CASE
      WHEN loai IN ('nhap','dieu_chinh') THEN so_luong
      WHEN loai='hoan_tra' THEN so_luong
      WHEN loai='xuat' THEN -so_luong END),0) ton FROM phieu_kho WHERE vat_tu_id=?`, id).ton;

  return { one, all, run, transaction, stock };
}
module.exports = repository;
