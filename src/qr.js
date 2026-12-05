// Tạo mã QR dạng SVG
const QRCode = require('./vendor/QRCode');
const Level = require('./vendor/QRCode/QRErrorCorrectLevel');

function qrSvg(text) {
  const qr = new QRCode(-1, Level.M);
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount(), size = n + 8; // lề trắng 4 ô
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="160" height="160" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
module.exports = { qrSvg };
