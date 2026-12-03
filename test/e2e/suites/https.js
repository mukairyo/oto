'use strict';
// Certificate checks stay on, and the dangerous-site check blocks redirects and disguised hosts.
module.exports = async (t) => {
  await t.open(`https://bad.sec/`, 1500);
  let err = 'null';
  for (let i = 0; i < 40 && !/CERT/.test(err); i++) { err = await t.js('JSON.stringify(V.get(activeTab().id).error || null)'); if (!/CERT/.test(err)) await t.sleep(250); } // up to ~10 s: a busy Windows runner can take a while
  t.check('a site with an untrusted certificate shows the certificate warning', /CERT/.test(err), err);
  for (const [label, url] of [['direct', 'http://evil.site/'], ['trailing dot', 'http://evil.site./'], ['uppercase', 'http://EVIL.SITE/'], ['redirect', 'http://fine.site/go?to=http%3A%2F%2Fevil.site%2F']]) {
    await t.open(url, 1500);
    let e = 'null';
    for (let i = 0; i < 26 && !/"code":"danger"/.test(e); i++) { e = await t.js('JSON.stringify(V.get(activeTab().id).error || null)'); if (!/"code":"danger"/.test(e)) await t.sleep(250); } // up to ~8 s: a slow machine can take seconds to open a tab
    const why = /"code":"danger"/.test(e) ? e : await t.js('JSON.stringify({ err: V.get(activeTab().id).error || null, wv: V.get(activeTab().id).wv.getURL(), loading: V.get(activeTab().id).wv.isLoading(), tab: activeTab().url, tabs: S.tabs.length })');
    t.check(`a dangerous site is blocked (${label})`, /"code":"danger"/.test(e), why);
  }
  await t.js('oto.setBlocking(false)'); await t.sleep(600);
  await t.open('http://evil.site/', 1500);
  let off = 'null';
  for (let i = 0; i < 26 && !/"code":"danger"/.test(off); i++) { off = await t.js('JSON.stringify(V.get(activeTab().id).error || null)'); if (!/"code":"danger"/.test(off)) await t.sleep(250); } // up to ~8 s on a slow machine
  t.check('a dangerous site is still blocked with ad blocking off', /"code":"danger"/.test(off), off);
  await t.js('oto.setBlocking(true)'); await t.sleep(600);
  await t.js("(loadIn(activeTab(), 'http://fine.site/'), 1)"); await t.sleep(2500);
  const after = await t.js('JSON.stringify({ err: V.get(activeTab().id).error || null, url: V.get(activeTab().id).wv.getURL() })');
  t.check('after a warning, the same tab opens a normal site (no leftover warning)', /"err":null,"url":"http:\/\/fine\.site\/"/.test(after), after);
  // (1.9.21) the threat list (scams, fake shops): a listed site and its subdomains get the warning, with its own title
  await t.open('http://shop.scam.site/', 1500);
  let sc = 'null';
  for (let i = 0; i < 26 && !/"code":"danger"/.test(sc); i++) { sc = await t.js('JSON.stringify(V.get(activeTab().id).error || null)'); if (!/"code":"danger"/.test(sc)) await t.sleep(250); }
  await t.sleep(400);
  const scTitle = await t.js("(document.querySelector('.v1-err h1, .v1-err h2, .v1-err .tt') || {}).textContent || ''");
  t.check('a site on the threat list (scams) is blocked, with the scam warning', /"code":"danger"/.test(sc) && /"desc":"scam"/.test(sc) && /scams or attacks/.test(scTitle), sc + ' | ' + scTitle);
  // (1.9.21) HTTPS upgrades: with them on, a plain http:// address is tried over https:// first. The test sites have
  // no working HTTPS, so Oto goes back to http:// by itself (no error left on screen) and doesn't try that site again
  await t.js("(setPref('httpsUpgrade', true), 1)"); await t.sleep(300);
  const tries = () => new Promise((res) => require('http').get(`http://127.0.0.1:${process.env.OTO_E2E_HTTP}/__tls-tries`, (r) => { let b = ''; r.on('data', (d) => { b += d; }); r.on('end', () => res(Number(b))); }).on('error', () => res(-1)));
  const tr0 = await tries();
  await t.open('http://upgrade.site/', 1200);
  let up = '';
  for (let i = 0; i < 30; i++) { up = await t.js('JSON.stringify({ url: V.get(activeTab().id).wv.getURL(), err: V.get(activeTab().id).error || null })'); if (/"url":"http:\/\/upgrade\.site\/","err":null/.test(up)) break; await t.sleep(250); }
  const tr1 = await tries();
  await t.js("(loadIn(activeTab(), 'http://upgrade.site/again'), 1)"); await t.sleep(1500);
  const tr2 = await tries();
  const again = await t.js('V.get(activeTab().id).wv.getURL()');
  await t.open('http://localhost:' + process.env.OTO_E2E_HTTP + '/', 1200);
  const tr3 = await tries();
  await t.js("(setPref('httpsUpgrade', false), 1)");
  t.check('HTTPS upgrade: http:// is tried over https:// first, falls back to http:// by itself when there is no working HTTPS, and isn’t retried; local addresses are left alone', tr1 > tr0 && /"url":"http:\/\/upgrade\.site\/","err":null/.test(up) && tr2 === tr1 && again === 'http://upgrade.site/again' && tr3 === tr2, JSON.stringify({ tr0, tr1, tr2, tr3, up, again }));
  await t.open('http://fine.site/');
  t.check('a normal site still opens', (await t.js('JSON.stringify(V.get(activeTab().id).error || null)')) === 'null');
};
module.exports.seed = { 'danger-lists.json': () => JSON.stringify({ at: Date.now(), malware: ['evil.site'], phishing: [], scam: ['scam.site'] }) };
