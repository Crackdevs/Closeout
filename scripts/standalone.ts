import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
const read = (f: string) => readFileSync('dist/' + f, 'utf8')
const html = read('index.html')
const script = html.match(/<script [^>]*src="\.\/([^"]+)"[^>]*><\/script>/)
const style = html.match(/<link rel="stylesheet" [^>]*href="\.\/([^"]+)"[^>]*>/)
if (!script || !style) throw Error('Inspect build artifact names')
const js = read(script[1]).replace(/<\/script/gi, '<\\/script')
const css = read(style[1]).replace(
  /url\(["']?(?:\.\/)?([\w.-]+\.woff2)["']?\)/g,
  (_all, name) =>
    'url(data:font/woff2;base64,' + readFileSync('dist/assets/' + name).toString('base64') + ')',
)
if (!css.includes('data:font/woff2;')) throw Error('Fonts were not inlined')
const digest = (body: string) => "'sha256-" + createHash('sha256').update(body).digest('base64') + "'"
const result = html
  .replace(
    "script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'",
    'script-src ' +
      digest(js) +
      '; style-src ' +
      digest(css) +
      "; font-src data:; img-src data:; connect-src 'none'",
  )
  .replace(script[0], () => '<script type="module">' + js + '</script>')
  .replace(style[0], () => '<style>' + css + '</style>')
if (!result.includes("connect-src 'none'")) throw Error('Offline policy unavailable')
mkdirSync('release', { recursive: true })
const licenses = read('notices.txt').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
writeFileSync(
  'release/Closeout.html',
  result.replace('</body>', () => '<template id="third-party-notices">' + licenses + '</template></body>'),
)
