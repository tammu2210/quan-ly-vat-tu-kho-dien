const app = document.getElementById('app');
let token = null, user = null, siteId = null, page = 'tongquan';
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
  app.className = 'login';
  app.innerHTML = `<section class="card"><div class="logo">⚡</div><h1>EWM</h1><p class="title">Quản lí vật tư kho điện</p><p class="muted">Electrical Warehouse Management</p><p id="msg" role="alert"></p><form id="login">${field('taiKhoan', 'Tài khoản', 'text')}${field('matKhau', 'Mật khẩu', 'password')}<button>Đăng nhập</button></form></section>`;
}

const PAGES = [
  ['tongquan', 'Tổng quan', ['quan_ly', 'thu_kho', 'doi_truong']],
  ['tonkho', 'Tồn kho', ['quan_ly', 'thu_kho', 'doi_truong']],
  ['yeucau', 'Yêu cầu', ['quan_ly', 'thu_kho', 'doi_truong']],
  ['kho', 'Nghiệp vụ kho', ['thu_kho']],
  ['baocao', 'Báo cáo sử dụng', ['doi_truong']],
  ['doisoat', 'Đối soát', ['quan_ly', 'thu_kho', 'doi_truong']],
];
const badge = (key, text) => `<span class="badge ${key}">${text || STATUS[key]}</span>`;
const card = (title, body) => `<section class="card"><h2>${title}</h2>${body}</section>`;

async function render() {
  const [stock, sites, requests] = await Promise.all([api('/stock'), api('/sites'), api('/requests')]);
  siteId = siteId || sites[0]?.id;
  const recs = await Promise.all(sites.map(s => api(`/sites/${s.id}/reconcile`).then(rows => ({ site: s, rows }))));
  const role = user.vai_tro;
  const mat = `<label>Vật tư<select name="vatTuId">${options(stock)}</select></label>`;
  const st = `<label>Công trình<select name="congTrinhId">${options(sites)}</select></label>`;
  const action = y => {
    if (role === 'quan_ly' && y.trang_thai === 'cho_duyet') return btn(`/requests/${y.id}/approve`, 'Duyệt') + ' ' + btn(`/requests/${y.id}/reject`, 'Từ chối');
    if (role === 'thu_kho' && y.trang_thai === 'da_duyet' && !y.phieu_id) return btn(`/requests/${y.id}/issue`, 'Xuất kho');
    if (role === 'doi_truong' && y.phieu_trang_thai === 'cho_nhan') return btn(`/slips/${y.phieu_id}/confirm`, 'Xác nhận nhận');
    return '';
  };
  const over = y => y.trang_thai === 'cho_duyet' && y.dinh_muc != null && y.da_duyet + y.so_luong > y.dinh_muc ? ' ' + badge('canh_bao', 'Vượt định mức') : '';
  const stockTable = list => table(['Vật tư', 'Tồn', 'Đơn vị', 'Tình trạng'],
    list.map(m => [esc(m.ten), m.ton, esc(m.don_vi), m.sapHet ? badge('canh_bao', 'Sắp hết') : badge('binh_thuong', 'Đủ hàng')]));
  const requestTable = list => table(['Công trình', 'Vật tư', 'Số lượng', 'Trạng thái', 'Thao tác'],
    list.map(y => [esc(y.cong_trinh), esc(y.vat_tu), `${y.so_luong} ${esc(y.don_vi)}${over(y)}`, badge(y.phieu_trang_thai || y.trang_thai), action(y)]));
  const recTable = (list, withSite) => table([...(withSite ? ['Công trình'] : []), 'Vật tư', 'Đã xuất', 'Đã dùng', 'Hoàn trả', 'Hư hỏng', 'Còn lại', 'Chênh lệch', 'Kết quả'],
    list.map(x => [...(withSite ? [esc(x.site)] : []), esc(x.vatTu), x.daXuat, x.daDung, x.hoanTra, x.huHong, x.conLai, `${x.chenhLech} ${esc(x.donVi)} (${x.tyLe}%)`, badge(x.trangThai)]));

  const low = stock.filter(m => m.sapHet);
  const pending = requests.filter(y => y.trang_thai === 'cho_duyet');
  const todo = requests.filter(y => action(y));
  const alerts = recs.flatMap(r => r.rows.filter(x => x.trangThai === 'canh_bao').map(x => ({ ...x, site: r.site.ten })));
  const stat = (target, label, n, danger) => `<button class="stat ${danger && n ? 'danger' : ''}" data-page="${target}"><strong>${n}</strong><span>${label}</span></button>`;

  const views = {
    tongquan: () => `<div class="stats">${stat('tonkho', 'Vật tư sắp hết', low.length, true)}${stat('yeucau', 'Yêu cầu chờ duyệt', pending.length)}${stat('doisoat', 'Cảnh báo hao hụt', alerts.length, true)}${stat('tonkho', 'Loại vật tư', stock.length)}</div>
      ${card('Việc cần bạn xử lý', todo.length ? requestTable(todo) : '<p class="muted">Không có yêu cầu nào đang chờ bạn.</p>')}
      ${card('Cảnh báo hao hụt', alerts.length ? recTable(alerts, true) : '<p class="muted">Chưa có cảnh báo.</p>')}
      ${card('Vật tư sắp hết', low.length ? stockTable(low) : '<p class="muted">Tất cả vật tư đều trên mức tối thiểu.</p>')}`,
    tonkho: () => card('Tồn kho', stockTable(stock)),
    yeucau: () => (role === 'doi_truong' ? form('/requests', 'Lập yêu cầu vật tư', st + mat + field('soLuong', 'Số lượng')) : '') + card('Danh sách yêu cầu', requestTable(requests)),
    kho: () => form('/import', 'Nhập kho', mat + field('soLuong', 'Số lượng')) + form('/return', 'Nhận hoàn trả', st + mat + field('soLuong', 'Số lượng'))
      + form('/adjust', 'Phiếu điều chỉnh', mat + field('soLuong', 'Số lượng (+/−)') + field('ghiChu', 'Lý do', 'text')),
    baocao: () => form('/usage', 'Báo cáo sử dụng', st + mat + field('daDung', 'Dùng thêm') + field('huHong', 'Hỏng thêm') + field('conLai', 'Đang còn tại công trình') + field('minhChung', 'Minh chứng hư hỏng', 'text')),
    doisoat: () => card('Đối soát hao hụt', `<label class="picker">Công trình<select id="site">${options(sites)}</select></label>${recTable(recs.find(r => r.site.id == siteId)?.rows || [], false)}`),
  };
  app.className = 'shell';
  app.innerHTML = `<aside><div class="brand">⚡ EWM<small>Quản lí vật tư kho điện</small></div><nav>${PAGES.filter(p => p[2].includes(role))
      .map(([key, label]) => `<button data-page="${key}" class="${key === page ? 'active' : ''}">${label}</button>`).join('')}</nav></aside>
    <div class="content"><header><h1>${PAGES.find(p => p[0] === page)[1]}</h1><div class="who"><span>${esc(user.ten)}<small>${ROLE[role]}</small></span><button id="logout" class="ghost">Thoát</button></div></header>
    <p id="msg" role="alert"></p>${views[page]()}</div>`;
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
  if (e.target.id === 'logout') { token = user = siteId = null; page = 'tongquan'; return login(); }
  const nav = e.target.closest('[data-page]');
  if (nav) { page = nav.dataset.page; return render().catch(showError); }
  if (!e.target.dataset.act) return;
  try { await api(e.target.dataset.act, {}); await render(); } catch (err) { showError(err); }
});
app.addEventListener('change', e => { if (e.target.id === 'site') { siteId = e.target.value; render().catch(showError); } });
login();
