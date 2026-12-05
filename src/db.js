// Tầng dữ liệu: khởi tạo CSDL và dữ liệu mẫu
const { DatabaseSync } = require('node:sqlite');
const { hashPassword } = require('./auth');

function openDb(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS nguoi_dung(id INTEGER PRIMARY KEY, ten TEXT NOT NULL, tai_khoan TEXT UNIQUE NOT NULL,
    mat_khau_hash TEXT NOT NULL, vai_tro TEXT NOT NULL CHECK(vai_tro IN ('quan_ly','thu_kho','doi_truong')));
  CREATE TABLE IF NOT EXISTS vat_tu(id INTEGER PRIMARY KEY, ten TEXT UNIQUE NOT NULL, don_vi TEXT NOT NULL,
    ton_toi_thieu REAL NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS cong_trinh(id INTEGER PRIMARY KEY, ten TEXT NOT NULL,
    doi_truong_id INTEGER NOT NULL REFERENCES nguoi_dung(id), nguong_hao_hut REAL NOT NULL DEFAULT 3);
  CREATE TABLE IF NOT EXISTS dinh_muc(cong_trinh_id INTEGER REFERENCES cong_trinh(id), vat_tu_id INTEGER REFERENCES vat_tu(id),
    so_luong REAL NOT NULL, PRIMARY KEY(cong_trinh_id, vat_tu_id));
  CREATE TABLE IF NOT EXISTS yeu_cau(id INTEGER PRIMARY KEY, cong_trinh_id INTEGER NOT NULL REFERENCES cong_trinh(id),
    vat_tu_id INTEGER NOT NULL REFERENCES vat_tu(id), so_luong REAL NOT NULL, trang_thai TEXT NOT NULL DEFAULT 'cho_duyet');
  CREATE TABLE IF NOT EXISTS phieu_kho(id INTEGER PRIMARY KEY, loai TEXT NOT NULL, vat_tu_id INTEGER NOT NULL REFERENCES vat_tu(id),
    so_luong REAL NOT NULL, cong_trinh_id INTEGER REFERENCES cong_trinh(id), yeu_cau_id INTEGER UNIQUE REFERENCES yeu_cau(id),
    trang_thai TEXT NOT NULL, ghi_chu TEXT, nguoi_lap_id INTEGER NOT NULL, ngay TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS bao_cao(id INTEGER PRIMARY KEY, cong_trinh_id INTEGER NOT NULL REFERENCES cong_trinh(id),
    vat_tu_id INTEGER NOT NULL REFERENCES vat_tu(id), da_dung REAL NOT NULL, hu_hong REAL NOT NULL, con_lai REAL NOT NULL,
    minh_chung TEXT, xuat_luc_bao REAL NOT NULL, tra_luc_bao REAL NOT NULL, ngay TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS kiem_ke(id INTEGER PRIMARY KEY, vat_tu_id INTEGER NOT NULL REFERENCES vat_tu(id), so_he_thong REAL NOT NULL,
    so_thuc_te REAL NOT NULL, ghi_chu TEXT, nguoi_lap_id INTEGER NOT NULL, ngay TEXT DEFAULT CURRENT_TIMESTAMP);
  `);
  return db;
}

function seed(db) {
  if (db.prepare('SELECT COUNT(*) n FROM nguoi_dung').get().n) return;
  const u = db.prepare('INSERT INTO nguoi_dung(ten,tai_khoan,mat_khau_hash,vai_tro) VALUES(?,?,?,?)');
  u.run('Quản lý mẫu', 'quanly', hashPassword('123456'), 'quan_ly');
  u.run('Thủ kho mẫu', 'thukho', hashPassword('123456'), 'thu_kho');
  u.run('Đội trưởng mẫu', 'doitruong', hashPassword('123456'), 'doi_truong');
  db.exec(`INSERT INTO vat_tu(ten,don_vi,ton_toi_thieu) VALUES('Dây điện 2.5mm²','m',200),('Aptomat 20A','cái',10);
    INSERT INTO cong_trinh(ten,doi_truong_id,nguong_hao_hut) VALUES('Nhà mẫu A',3,3);
    INSERT INTO dinh_muc VALUES(1,1,600),(1,2,30);
    INSERT INTO phieu_kho(loai,vat_tu_id,so_luong,trang_thai,nguoi_lap_id) VALUES('nhap',1,1000,'da_xac_nhan',2),('nhap',2,50,'da_xac_nhan',2);`);
}

module.exports = { openDb, seed };
