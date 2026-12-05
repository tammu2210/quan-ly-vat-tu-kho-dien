const app = document.getElementById('app');
let token = null, user = null, siteId = null, page = 'tongquan', editing = null;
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
const form = (path, title, inner) => `<section class="card"><h2>${title}</h2><form data-path="${path}">${inner}<button>Lưu</button></form></section>`;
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
  ['kiemke', 'Kiểm kê', ['thu_kho', 'quan_ly']],
  ['maqr', 'Mã QR', ['thu_kho']],
  ['vattu', 'Danh mục vật tư', ['thu_kho']],
  ['congtrinh', 'Công trình & định mức', ['quan_ly']],
  ['nguoidung', 'Người dùng', ['quan_ly']],
];
const badge = (key, text) => `<span class="badge ${key}">${text || STATUS[key]}</span>`;
const card = (title, body) => `<section class="card"><h2>${title}</h2>${body}</section>`;

let lists = {};
async function render() {
  const [stock, sites, requests] = await Promise.all([api('/stock'), api('/sites'), api('/requests')]);
  siteId = siteId || sites[0]?.id;
  const recs = await Promise.all(sites.map(s => api(`/sites/${s.id}/reconcile`).then(rows => ({ site: s, rows }))));
  const role = user.vai_tro;
  const [users, quotas] = role === 'quan_ly' ? await Promise.all([api('/users'), api('/quotas')]) : [[], []];
  const [reports, counts, labels] = await Promise.all([
    page === 'baocao' || page === 'doisoat' ? api('/reports') : [],
    page === 'kiemke' ? api('/stocktakes') : [],
    page === 'maqr' ? api('/labels') : []]);
  const reportTable = () => card('Lịch sử báo cáo', table(['Ngày', 'Công trình', 'Vật tư', 'Dùng', 'Hỏng', 'Còn', 'Minh chứng'],
    reports.map(b => [esc(b.ngay.slice(0, 10)), esc(b.cong_trinh), esc(b.vat_tu), b.da_dung, b.hu_hong, b.con_lai,
      /\.(jpg|png)$/.test(b.minh_chung || '') ? `<button class="ghost" data-photo="${b.id}">Xem ảnh</button>` : esc(b.minh_chung)])));
  const exportBtn = '<p><button data-export>⬇ Xuất Excel</button></p>';
  const old = editing || {};
  const input = (name, label, value, type = 'text', required = true) =>
    `<label>${label}<input name="${name}" type="${type}" step="any" value="${esc(value)}" ${required ? 'required' : ''}></label>`;
  const select = (name, label, list, value) => `<label>${label}<select name="${name}">${list.map(([v, t]) =>
    `<option value="${v}" ${v == value ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const editor = (path, noun, inner) => form(path, `${editing ? 'Sửa' : 'Thêm'} ${noun}`,
    (editing ? `<input type="hidden" name="id" value="${old.id}">` : '') + inner + (editing ? '<button type="button" class="ghost" data-cancel>Hủy</button>' : ''));
  const editBtn = id => `<button class="ghost" data-edit="${id}">Sửa</button>`;
  const leaders = users.filter(u => u.vai_tro === 'doi_truong').map(u => [u.id, u.ten]);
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

  const quickSite = () => role === 'quan_ly' ? form('/sites', '➕ Thêm công trình mới', '<label>Tên công trình<input name="ten" required maxlength="100" placeholder="Ví dụ: Chung cư B"></label>'
    + select('doiTruongId', 'Đội trưởng phụ trách', leaders) + input('nguong', 'Ngưỡng hao hụt (%)', 3, 'number')) : '';
  const views = {
    tongquan: () => `${quickSite()}<div class="stats">${stat('tonkho', 'Vật tư sắp hết', low.length, true)}${stat('yeucau', 'Yêu cầu chờ duyệt', pending.length)}${stat('doisoat', 'Cảnh báo hao hụt', alerts.length, true)}${stat('tonkho', 'Loại vật tư', stock.length)}</div>
      ${card('Việc cần bạn xử lý', todo.length ? requestTable(todo) : '<p class="muted">Không có yêu cầu nào đang chờ bạn.</p>')}
      ${card('Cảnh báo hao hụt', alerts.length ? recTable(alerts, true) : '<p class="muted">Chưa có cảnh báo.</p>')}
      ${card('Vật tư sắp hết', low.length ? stockTable(low) : '<p class="muted">Tất cả vật tư đều trên mức tối thiểu.</p>')}`,
    tonkho: () => card('Tồn kho', stockTable(stock)),
    yeucau: () => quickSite() + (role === 'doi_truong' ? form('/requests', 'Lập yêu cầu vật tư', st + mat + field('soLuong', 'Số lượng')) : '') + card('Danh sách yêu cầu', requestTable(requests)),
    kho: () => form('/import', 'Nhập kho', mat + field('soLuong', 'Số lượng')) + form('/return', 'Nhận hoàn trả', st + mat + field('soLuong', 'Số lượng'))
      + form('/adjust', 'Phiếu điều chỉnh', mat + field('soLuong', 'Số lượng (+/−)') + field('ghiChu', 'Lý do', 'text')),
    baocao: () => form('/usage', 'Báo cáo sử dụng', st + mat + field('daDung', 'Dùng thêm') + field('huHong', 'Hỏng thêm') + field('conLai', 'Đang còn tại công trình') + '<label>Ảnh minh chứng (bắt buộc nếu có hỏng)<input name="anh" type="file" accept="image/jpeg,image/png"></label>') + reportTable() + '<dialog id="photo"><img alt="Ảnh minh chứng"><form method="dialog"><button>Đóng</button></form></dialog>',
    kiemke: () => (role === 'thu_kho' ? form('/stocktakes', 'Kiểm kê vật tư', mat + field('thucTe', 'Số đếm thực tế') + input('ghiChu', 'Lý do (bắt buộc nếu lệch)', '', 'text', false)) : '')
      + card('Lịch sử kiểm kê', table(['Ngày', 'Vật tư', 'Hệ thống', 'Thực tế', 'Chênh lệch', 'Lý do'],
        counts.map(k => [esc(k.ngay.slice(0, 10)), esc(k.vat_tu), k.so_he_thong, k.so_thuc_te, Math.round((k.so_thuc_te - k.so_he_thong) * 1000) / 1000, esc(k.ghi_chu)]))),
    maqr: () => card('Tra cứu vật tư', `<form id="lookup">${input('ma', 'Mã vật tư (gõ tay hoặc dùng máy quét)', '')}<button>Tìm</button></form><p id="found"></p>`)
      + card('Nhãn mã QR', `<p><button data-print>In nhãn</button></p><div class="qr-grid">${labels.map(l => `<figure>${l.svg}<figcaption><b>${esc(l.ten)}</b><br>${l.ma}</figcaption></figure>`).join('')}</div>`),
    doisoat: () => exportBtn + card('Đối soát hao hụt', `<label class="picker">Công trình<select id="site">${options(sites)}</select></label>${recTable(recs.find(r => r.site.id == siteId)?.rows || [], false)}`) + reportTable() + '<dialog id="photo"><img alt="Ảnh minh chứng"><form method="dialog"><button>Đóng</button></form></dialog>',
    vattu: () => editor('/materials', 'vật tư', input('ten', 'Tên vật tư', old.ten) + input('donVi', 'Đơn vị', old.don_vi) + input('tonToiThieu', 'Tồn tối thiểu', old.ton_toi_thieu, 'number'))
      + card('Danh mục vật tư', table(['Tên', 'Đơn vị', 'Tồn tối thiểu', ''], stock.map(m => [esc(m.ten), esc(m.don_vi), m.ton_toi_thieu, editBtn(m.id)]))),
    congtrinh: () => editor('/sites', 'công trình', input('ten', 'Tên công trình', old.ten) + select('doiTruongId', 'Đội trưởng', leaders, old.doi_truong_id) + input('nguong', 'Ngưỡng hao hụt (%)', old.nguong_hao_hut ?? 3, 'number'))
      + card('Công trình', table(['Tên', 'Đội trưởng', 'Ngưỡng', ''], sites.map(s => [esc(s.ten), esc(users.find(u => u.id === s.doi_truong_id)?.ten), `${s.nguong_hao_hut}%`, editBtn(s.id)])))
      + form('/quotas', 'Đặt định mức', st + mat + field('soLuong', 'Định mức'))
      + card('Định mức vật tư', table(['Công trình', 'Vật tư', 'Định mức'], quotas.map(q => [esc(q.cong_trinh), esc(q.vat_tu), `${q.so_luong} ${esc(q.don_vi)}`]))),
    nguoidung: () => editor('/users', 'người dùng', input('ten', 'Họ tên', old.ten) + (editing ? '' : input('taiKhoan', 'Tài khoản', '')) + select('vaiTro', 'Vai trò', Object.entries(ROLE), old.vai_tro || 'doi_truong')
      + input('matKhau', editing ? 'Mật khẩu mới (để trống nếu giữ)' : 'Mật khẩu', '', 'password', !editing))
      + card('Người dùng', table(['Họ tên', 'Tài khoản', 'Vai trò', ''], users.map(u => [esc(u.ten), esc(u.tai_khoan), ROLE[u.vai_tro], editBtn(u.id)]))),
  };
  lists = { maqr: labels, vattu: stock, congtrinh: sites, nguoidung: users };
  app.className = 'shell';
  app.innerHTML = `<aside><div class="brand">⚡ EWM<small>Quản lí vật tư kho điện</small></div><nav>${PAGES.filter(p => p[2].includes(role))
      .map(([key, label]) => `<button data-page="${key}" class="${key === page ? 'active' : ''}">${label}</button>`).join('')}</nav></aside>
    <div class="content"><header><h1>${PAGES.find(p => p[0] === page)[1]}</h1><div class="who"><span>${esc(user.ten)}<small>${ROLE[role]}</small></span><button id="logout" class="ghost">Thoát</button></div></header>
    <p id="msg" role="alert"></p>${views[page]()}</div>`;
  const sel = document.getElementById('site'); if (sel) sel.value = siteId;
}
const showError = e => { document.getElementById('msg').textContent = e.message; window.scrollTo(0, 0); };

const toDataUrl = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
app.addEventListener('submit', async e => {
  if (e.target.method === 'dialog') return;
  e.preventDefault();
  if (e.target.id === 'lookup') {
    const code = new FormData(e.target).get('ma').trim().toUpperCase(), hit = lists.maqr.find(l => l.ma === code);
    const m = hit && (await api('/stock')).find(x => x.id === hit.id);
    document.getElementById('found').textContent = m ? `${m.ten}: còn ${m.ton} ${m.don_vi}` : 'Không tìm thấy mã này';
    return;
  }
  const data = Object.fromEntries(new FormData(e.target));
  try {
    if (data.anh instanceof File) {
      if (data.anh.size > 2 * 1024 * 1024) throw new Error('Ảnh không được quá 2 MB');
      data.anh = data.anh.size ? await toDataUrl(data.anh) : '';
    }
    if (e.target.id === 'login') ({ token, user } = await api('/login', data));
    else { await api(e.target.dataset.path, data); editing = null; }
    await render();
  } catch (err) { showError(err); }
});
app.addEventListener('click', async e => {
  if (e.target.id === 'logout') { token = user = siteId = editing = null; page = 'tongquan'; return login(); }
  const nav = e.target.closest('[data-page]');
  if (nav) { page = nav.dataset.page; editing = null; return render().catch(showError); }
  if (e.target.dataset.edit) { editing = lists[page].find(x => x.id == e.target.dataset.edit); window.scrollTo(0, 0); return render().catch(showError); }
  if ('cancel' in e.target.dataset) { editing = null; return render().catch(showError); }
  if ('print' in e.target.dataset) return window.print();
  if (e.target.dataset.photo) {
    try {
      const { anh } = await api(`/reports/${e.target.dataset.photo}/evidence`), d = document.getElementById('photo');
      d.querySelector('img').src = anh; d.showModal();
    } catch (err) { showError(err); }
    return;
  }
  if ('export' in e.target.dataset) {
    try {
      const file = await api('/export'), a = document.createElement('a');
      a.href = 'data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,' + file.data; a.download = file.ten; a.click();
    } catch (err) { showError(err); }
    return;
  }
  if (!e.target.dataset.act) return;
  try { await api(e.target.dataset.act, {}); await render(); } catch (err) { showError(err); }
});
app.addEventListener('change', e => { if (e.target.id === 'site') { siteId = e.target.value; render().catch(showError); } });
login();
