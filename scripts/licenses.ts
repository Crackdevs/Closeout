import { existsSync, readFileSync, writeFileSync } from 'node:fs'
const packages = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
const notices = [
  'Closeout · Third-party notices',
  'The Closeout source uses the MIT license. The following third-party packages retain their respective licenses. The token and Disperse bytecode test vectors are public data outside the Closeout source license. BNB Chain, Nym, and related network marks belong to their respective owners. No endorsement is implied.',
  readFileSync('LICENSE', 'utf8'),
]
for (const [path, pkg] of Object.entries(packages) as [
  string,
  { dev?: boolean; version: string; license: string },
][]) {
  if (!path || pkg.dev) continue
  const filename = path + '/LICENSE'
  const text = existsSync(filename)
    ? readFileSync(filename, 'utf8')
    : pkg.license === 'Apache-2.0'
      ? readFileSync('node_modules/@playwright/test/LICENSE', 'utf8')
      : ''
  if (!text) throw Error('Missing license ' + path)
  notices.push(path.split('node_modules/').pop() + ' ' + pkg.version + ' · ' + pkg.license + '\n\n' + text)
}
writeFileSync('public/notices.txt', notices.join('\n\n').replace(/\r\n/g, '\n'))
