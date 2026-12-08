// Собирает папку web/: страница из web-src/index.html + прослойка shim.js + локальные библиотеки
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), web = path.join(root, 'web');
// иконка хранится текстом (base64), чтобы репозиторий был без двоичных файлов
fs.writeFileSync(path.join(root, 'build', 'icon.png'), Buffer.from(fs.readFileSync(path.join(root, 'build', 'icon.png.b64'), 'utf8').trim(), 'base64'));
fs.rmSync(web, { recursive: true, force: true });
fs.mkdirSync(path.join(web, 'lib'), { recursive: true });
let html = fs.readFileSync(path.join(root, 'web-src', 'index.html'), 'utf8');
if (!html.includes('<head>')) throw new Error('web-src/index.html: нет <head>');
html = html.replace('<head>', '<head>\n<script src="shim.js"></script>');
fs.writeFileSync(path.join(web, 'index.html'), html);
fs.copyFileSync(path.join(root, 'shim.js'), path.join(web, 'shim.js'));
const lib = (pkg, file, out) => fs.copyFileSync(require.resolve(pkg + '/' + file, { paths: [root] }), path.join(web, 'lib', out));
lib('html2pdf.js', 'dist/html2pdf.bundle.min.js', 'html2pdf.bundle.min.js');
lib('jszip', 'dist/jszip.min.js', 'jszip.min.js');
fs.copyFileSync(path.join(root, 'build', 'icon.png'), path.join(web, 'icon.png'));
console.log('web/ готова');
