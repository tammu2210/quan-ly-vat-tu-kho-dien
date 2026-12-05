// Controller: REST API và phục vụ giao diện
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { openDb, seed } = require('./db');
const { checkPassword } = require('./auth');
const { service, AppError } = require('./service');

const PUBLIC = path.join(__dirname, '..', 'public');
const FILES = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };

function createServer(db, uploadDir) {
  const s = service(db, uploadDir), sessions = new Map();
  const routes = [
    ['GET', /^\/api\/me$/, u => u],
    ['GET', /^\/api\/users$/, u => s.users(u)],
    ['GET', /^\/api\/reports$/, u => s.reports(u)],
    ['GET', /^\/api\/reports\/(\d+)\/evidence$/, (u, b, id) => s.evidence(u, id)],
    ['GET', /^\/api\/stocktakes$/, u => s.stocktakes(u)],
    ['GET', /^\/api\/labels$/, u => s.labels(u)],
    ['GET', /^\/api\/export$/, u => s.exportExcel(u)],
    ['POST', /^\/api\/stocktakes$/, (u, b) => s.stocktake(u, b)],
    ['GET', /^\/api\/quotas$/, u => s.quotas(u)],
    ['POST', /^\/api\/users$/, (u, b) => s.saveUser(u, b)],
    ['POST', /^\/api\/materials$/, (u, b) => s.saveMaterial(u, b)],
    ['POST', /^\/api\/sites$/, (u, b) => s.saveSite(u, b)],
    ['POST', /^\/api\/quotas$/, (u, b) => s.saveQuota(u, b)],
    ['GET', /^\/api\/stock$/, () => s.stockList()],
    ['GET', /^\/api\/sites$/, u => s.sites(u)],
    ['GET', /^\/api\/requests$/, u => s.requests(u)],
    ['GET', /^\/api\/sites\/(\d+)\/reconcile$/, (u, b, id) => s.reconcile(u, id)],
    ['POST', /^\/api\/requests$/, (u, b) => s.createRequest(u, b)],
    ['POST', /^\/api\/requests\/(\d+)\/(approve|reject)$/, (u, b, id, a) => s.decide(u, id, a === 'approve')],
    ['POST', /^\/api\/requests\/(\d+)\/issue$/, (u, b, id) => s.issue(u, id)],
    ['POST', /^\/api\/slips\/(\d+)\/confirm$/, (u, b, id) => s.confirmReceipt(u, id)],
    ['POST', /^\/api\/import$/, (u, b) => s.importStock(u, b)],
    ['POST', /^\/api\/return$/, (u, b) => s.returnStock(u, b)],
    ['POST', /^\/api\/adjust$/, (u, b) => s.adjust(u, b)],
    ['POST', /^\/api\/usage$/, (u, b) => s.reportUsage(u, b)],
  ];

  async function readJson(req, limit) {
    if (!String(req.headers['content-type']).startsWith('application/json')) throw new AppError('Yêu cầu phải ở dạng JSON', 415);
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > limit) throw new AppError('Dữ liệu quá lớn', 413); }
    try { return JSON.parse(raw || '{}') || {}; } catch { throw new AppError('JSON không hợp lệ'); }
  }

  return http.createServer(async (req, res) => {
    const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };
    try {
      const url = req.url.split('?')[0];
      if (req.method === 'GET' && Object.hasOwn(FILES, url)) {
        const [file, type] = FILES[url];
        res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` });
        return res.end(fs.readFileSync(path.join(PUBLIC, file)));
      }
      // Chỉ người đã đăng nhập gửi báo cáo mới được gửi dữ liệu lớn (ảnh)
      const userId = sessions.get((req.headers.authorization || '').replace('Bearer ', ''));
      const body = req.method === 'POST' ? await readJson(req, userId && url === '/api/usage' ? 3_000_000 : 10_000) : {};
      if (req.method === 'POST' && url === '/api/login') {
        const u = db.prepare('SELECT * FROM nguoi_dung WHERE tai_khoan=?').get(String(body.taiKhoan));
        if (!u || !checkPassword(String(body.matKhau), u.mat_khau_hash)) throw new AppError('Sai tài khoản hoặc mật khẩu', 401);
        const token = crypto.randomBytes(24).toString('hex');
        const user = { id: u.id, ten: u.ten, vai_tro: u.vai_tro };
        sessions.set(token, u.id);
        return send(200, { token, user });
      }
      // Đọc lại người dùng mỗi lần để thay đổi vai trò có hiệu lực ngay
      const user = userId && db.prepare('SELECT id, ten, vai_tro FROM nguoi_dung WHERE id=?').get(userId);
      if (!user) throw new AppError('Vui lòng đăng nhập', 401);
      for (const [method, re, handler] of routes) {
        const m = req.method === method && url.match(re);
        if (m) return send(200, handler(user, body, ...m.slice(1)));
      }
      throw new AppError('Không tìm thấy', 404);
    } catch (e) {
      if (!(e instanceof AppError)) console.error(e);
      send(e.status || 500, { error: e instanceof AppError ? e.message : 'Lỗi máy chủ' });
    }
  });
}

if (require.main === module) {
  const db = openDb(path.join(__dirname, '..', 'data.db'));
  seed(db);
  const port = process.env.PORT || 3000;
  createServer(db).listen(port, '127.0.0.1', () => console.log(`Mở http://localhost:${port}`));
}
module.exports = { createServer };
