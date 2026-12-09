// Składa grę w jeden samodzielny plik HTML: style.css i wszystkie js/*.js wklejone do index.html.
// Użycie: node dev/bundle.js [plik_wyjściowy]   (domyślnie dist/srubka.html)
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, 'dist', 'srubka.html'));
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// "</script" i "</style" w treści zamknęłyby znacznik przedwcześnie, "<!--" w skrypcie zmienia tryb parsera.
const safe = (code, tag) => code
  .replace(new RegExp('</(' + tag + ')', 'gi'), '<\\/$1')
  .replace(/<!--/g, '<\\!--');

let html = read('index.html');
let styles = 0, scripts = 0;

html = html.replace(/<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>/g, (_, href) => {
  styles++;
  return '<style>\n' + safe(read(href), 'style').trimEnd() + '\n</style>';
});

html = html.replace(/<script\s+src="([^"]+)"\s*><\/script>/g, (_, src) => {
  scripts++;
  return '<script>/* ' + src + ' */\n' + safe(read(src), 'script').trimEnd() + '\n</script>';
});

if (/<(link|script)\b[^>]*\b(href|src)=/i.test(html)) {
  console.error('Zostały zewnętrzne odwołania do plików – sprawdź index.html.');
  process.exit(1);
}

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(`${path.relative(process.cwd(), out)}: ${styles} CSS, ${scripts} JS, ${(Buffer.byteLength(html) / 1024).toFixed(1)} KiB`);
