const app = document.getElementById('app');
let token = null, user = null, siteId = null;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const ROLE = { quan_ly: 'Quản lý', thu_kho: 'Thủ kho', doi_truong: 'Đội trưởng' };
const STATUS = { cho_duyet: 'Chờ duyệt', da_duyet: 'Đã duyệt', tu_choi: 'Từ chối', cho_nhan: 'Chờ nhận', da_xac_nhan: 'Đã nhận',
  canh_bao: 'Cảnh báo hao hụt', binh_thuong: 'Bình thường', chua_bao_cao: 'Chưa báo cáo' };

async function api(path, body) {
  const res = await fetch('/api' + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token } });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}
const table = (heads, rows) => `<table><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr>${
  rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${heads.length}">Chưa có dữ liệu</td></tr>`}</table>`;
const options = list => list.map(x => `<option value="${x.id}">${esc(x.ten)}</option>`).join('');
const field = (name, label, type = 'number') => `<label>${label}<input name="${name}" type="${type}" step="any" ${name === 'minhChung' ? '' : 'required'}></label>`;
const form = (path, title, inner) => `<section><h2>${title}</h2><form data-path="${path}">${inner}<button>Lưu</button></form></section>`;
const btn = (path, label) => `<button data-act="${path}">${label}</button>`;

function login() {
  app.innerHTML = `<h1>Quản lý vật tư điện</h1><section><form id="login">${field('taiKhoan', 'Tài khoản', 'text')}${field('matKhau', 'Mật khẩu', 'password')}<button>Đăng nhập</button></form><p id="msg"></p></section>`;
}

async function render() {
  const [stock, sites, requests] = await Promise.all([api('/stock'), api('/sites'), api('/requests')]);
  siteId = siteId || sites[0]?.id;
  const rec = siteId ? await api(`/sites/${siteId}/reconcile`) : [];
  const role = user.vai_tro;
  const mat = `<label>Vật tư<select name="vatTuId">${options(stock)}</select></label>`;
  const st = `<label>Công trình<select name="congTrinhId">${options(sites)}</select></label>`;
  const action = y => {
    if (role === 'quan_ly' && y.trang_thai === 'cho_duyet') return btn(`/requests/${y.id}/approve`, 'Duyệt') + ' ' + btn(`/requests/${y.id}/reject`, 'Từ chối');
    if (role === 'thu_kho' && y.trang_thai === 'da_duyet' && !y.phieu_id) return btn(`/requests/${y.id}/issue`, 'Xuất kho');
    if (role === 'doi_truong' && y.phieu_trang_thai === 'cho_nhan') return btn(`/slips/${y.phieu_id}/confirm`, 'Xác nhận nhận');
    return '';
  };
  const over = y => y.trang_thai === 'cho_duyet' && y.dinh_muc != null && y.da_duyet + y.so_luong > y.dinh_muc ? ' <span class="warn">Vượt định mức</span>' : '';
  app.innerHTML = `<header><h1>Quản lý vật tư điện</h1><span>${esc(user.ten)} (${ROLE[role]}) <button id="logout">Thoát</button></span></header><p id="msg" role="alert"></p>
  <section><h2>Tồn kho</h2>${table(['Vật tư', 'Tồn', 'Đơn vị', ''], stock.map(m => [esc(m.ten), m.ton, esc(m.don_vi), m.sapHet ? '<span class="warn">Sắp hết</span>' : '']))}</section>
  ${role === 'doi_truong' ? form('/requests', 'Lập yêu cầu vật tư', st + mat + field('soLuong', 'Số lượng')) : ''}
  <section><h2>Yêu cầu vật tư</h2>${table(['Công trình', 'Vật tư', 'Số lượng', 'Trạng thái', 'Thao tác'],
    requests.map(y => [esc(y.cong_trinh), esc(y.vat_tu), `${y.so_luong} ${esc(y.don_vi)}${over(y)}`, STATUS[y.phieu_trang_thai || y.trang_thai], action(y)]))}</section>
  ${role === 'thu_kho' ? form('/import', 'Nhập kho', mat + field('soLuong', 'Số lượng')) + form('/return', 'Nhận hoàn trả', st + mat + field('soLuong', 'Số lượng'))
    + form('/adjust', 'Phiếu điều chỉnh', mat + field('soLuong', 'Số lượng (+/−)') + field('ghiChu', 'Lý do', 'text')) : ''}
  ${role === 'doi_truong' ? form('/usage', 'Báo cáo sử dụng', st + mat + field('daDung', 'Dùng thêm') + field('huHong', 'Hỏng thêm') + field('conLai', 'Đang còn tại công trình') + field('minhChung', 'Minh chứng hư hỏng', 'text')) : ''}
  <section><h2>Đối soát hao hụt</h2><label>Công trình<select id="site">${options(sites)}</select></label>
  ${table(['Vật tư', 'Đã xuất', 'Đã dùng', 'Hoàn trả', 'Hư hỏng', 'Còn lại', 'Chênh lệch', 'Kết quả'],
    rec.map(x => [esc(x.vatTu), x.daXuat, x.daDung, x.hoanTra, x.huHong, x.conLai, `${x.chenhLech} ${esc(x.donVi)} (${x.tyLe}%)`,
      `<span class="${x.trangThai === 'canh_bao' ? 'warn' : ''}">${STATUS[x.trangThai]}</span>`]))}</section>`;
  const sel = document.getElementById('site'); if (sel) sel.value = siteId;
}
const showError = e => { document.getElementById('msg').textContent = e.message; window.scrollTo(0, 0); };

app.addEventListener('submit', async e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  try {
    if (e.target.id === 'login') ({ token, user } = await api('/login', data));
    else await api(e.target.dataset.path, data);
    await render();
  } catch (err) { showError(err); }
});
app.addEventListener('click', async e => {
  if (e.target.id === 'logout') { token = user = siteId = null; return login(); }
  if (!e.target.dataset.act) return;
  try { await api(e.target.dataset.act, {}); await render(); } catch (err) { showError(err); }
});
app.addEventListener('change', e => { if (e.target.id === 'site') { siteId = e.target.value; render().catch(showError); } });
login();
