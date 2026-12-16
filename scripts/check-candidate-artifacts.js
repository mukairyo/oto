'use strict';
// Check the real candidate update files before a prerelease builder is promoted.
// This does not install an update, contact the network, or replace attestation.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { gunzipSync } = require('node:zlib');
const yaml = require('js-yaml');
const pkg = require('../package.json');
const dist = path.resolve(__dirname, '../dist');
async function sha512(file) {
  const hash = crypto.createHash('sha512');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('base64');
}
async function main() {
  const platform = process.argv[2];
  assert.ok(['win', 'linux'].includes(platform), 'expected win or linux');
  const label = pkg.otoVersion;
  const names = platform === 'win' ? ['Oto-Setup-' + label + '.exe'] : ['Oto-' + label + '.AppImage', 'Oto-' + label + '.pacman'];
  const meta = yaml.load(fs.readFileSync(path.join(dist, platform === 'win' ? 'latest.yml' : 'latest-linux.yml'), 'utf8'));
  assert.equal(meta.version, pkg.version, 'updater version must match');
  assert.ok(Array.isArray(meta.files), 'updater needs the file list');
  for (const name of names) {
    const matches = meta.files.filter(f => f.url === name);
    assert.equal(matches.length, 1, 'unique update entry: ' + name);
    const file = path.join(dist, name);
    assert.ok(fs.statSync(file).size > 0, 'nonempty artifact');
    assert.equal(matches[0].sha512, await sha512(file), 'update hash must match: ' + name);
    if (matches[0].size !== undefined) assert.equal(matches[0].size, fs.statSync(file).size, 'update size must match');
  }
  if (platform === 'win') {
    // electron-updater 6 expects the legacy compressed JSON blockmap, not
    // the new binary format. An absent, corrupt or incompatible map fails.
    const map = JSON.parse(gunzipSync(fs.readFileSync(path.join(dist, names[0] + '.blockmap'))).toString('utf8'));
    assert.equal(String(map.version), '2', 'legacy blockmap version');
    assert.ok(Array.isArray(map.files) && map.files.length > 0, 'nonempty blockmap');
    for (const file of map.files) {
      assert.ok(Array.isArray(file.checksums) && Array.isArray(file.sizes) && file.checksums.length === file.sizes.length, 'blockmap entries align');
    }
  }
  console.log('Candidate ' + platform + ' artifacts and updater metadata verified');
}
main().catch(e => { console.error(e); process.exitCode = 1; });
