// Keep the browser download usable via file://, including the local catalog data.
const {mkdirSync, readFileSync, writeFileSync} = require('node:fs');
const path = require('node:path');
const {Script} = require('node:vm');

const out = path.join(__dirname, '../build/browser');
const read = (name, encoding = 'utf8') => readFileSync(path.join(__dirname, '../web', name), encoding);
const image = name => 'data:image/' + path.extname(name).slice(1) + ';base64,' + read(name, 'base64');
const bundle = {scene: image('assets/scene.webp')};
for (const name of ['regions.json', 'official-feeds.json', 'official-cache.json']) {
  bundle[name] = JSON.parse(read(name));
}

const scripts = ['window.ZukiBoxBundle = ' + JSON.stringify(bundle).replace(/</g, '\\u003c') + ';'];
const page = read('index.html')
  .replace(/<link rel="manifest"[^>]+>/, '')
  .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, name) => '<style>' + read(name) + '</style>')
  .replace(/(src|href)="(assets\/[^"]+)"/g, (_, attr, name) => attr + '="' + image(name) + '"')
  .replace(/<script defer src="([^"]+)"><\/script>/g, (_, name) => {
    scripts.push(read(name));
    return '';
  });
if (!page.includes('</body>') || scripts.length === 1 || /<(?:script|link|img) [^>]*(?:href|src)="(?!data:)/.test(page)) {
  throw new Error('Check index.html for unpackaged resources');
}
// Inline scripts run immediately, so put them after the DOM in their original order.
const tags = scripts.map(source => {
  const code = source.replace(/<\/script/gi, '<\\/script');
  new Script(code);
  return '<script>' + code + '</script>';
});
mkdirSync(out, {recursive: true});
writeFileSync(path.join(out, 'ZukiBox.html'), page.replace('</body>', () => tags.join('\n') + '\n</body>'));

// The Windows executable uses the existing PNG as a single-entry ICO.
const icon = read('assets/icon.png', null);
const header = Buffer.alloc(22);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(1, 4);
header[6] = icon.readUInt32BE(16);
header[7] = icon.readUInt32BE(20);
header.writeUInt16LE(1, 10);
header.writeUInt16LE(32, 12);
header.writeUInt32LE(icon.length, 14);
header.writeUInt32LE(header.length, 18);
writeFileSync(path.join(out, 'ZukiBox.ico'), Buffer.concat([header, icon]));
