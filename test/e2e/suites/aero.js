'use strict';
// Frutiger Aero (1.9.3): a second theme in Settings › Appearance › Theme, on the same layout as the Oto look.
module.exports = async (t) => {
  const J = async (code) => JSON.parse(await t.js(`JSON.stringify((() => { ${code} })())`));
  let a = await J("return { skins: Object.keys(SKINS), now: skinOf() };");
  t.check('Settings offers three themes, Oto, Frutiger Aero and Afterglow (Oto unless picked)', JSON.stringify(a.skins) === '["ryokutunes","aero","afterglow"]' && a.now === 'ryokutunes', JSON.stringify(a));
  await t.js("(openSettings('appearance'), 1)"); await t.sleep(300);
  await t.js("([...document.querySelectorAll('#settings .skin-pick')].find((b) => b.classList.contains('sk-aero')).click(), 1)"); await t.sleep(400);
  a = await J(`const b = document.body, e = document.getElementById('empty'); return { skin: S.settings.skin, aero: b.classList.contains('skin-aero'), rt: b.classList.contains('skin-rt'),
    bubbles: document.querySelectorAll('#aeroSky i').length, sky: /#0a56b0/i.test(getComputedStyle(document.documentElement).getPropertyValue('--bg-image')),
    picked: !!document.querySelector('#settings .skin-pick.sk-aero.on'), font: /Segoe UI/.test(getComputedStyle(b).fontFamily) };`);
  t.check('picking Frutiger Aero dresses Oto in it: the sky, the bubbles, Segoe UI, and the card shows as picked', a.skin === 'aero' && a.aero && a.rt && a.bubbles >= 8 && a.sky && a.picked && a.font, JSON.stringify(a));
  // (1.9.22) Afterglow: near-black with neon glows, Unbounded headings, Source Sans text
  await t.js("([...document.querySelectorAll('#settings .skin-pick')].find((b) => b.classList.contains('sk-afterglow')).click(), 1)"); await t.sleep(400);
  a = await J(`const b = document.body; return { skin: S.settings.skin, glow: b.classList.contains('skin-glow'), aero: b.classList.contains('skin-aero'), rt: b.classList.contains('skin-rt'),
    blobs: document.querySelectorAll('#glowSky i').length, bg: /#0e0e11/i.test(getComputedStyle(document.documentElement).getPropertyValue('--bg-image')),
    picked: !!document.querySelector('#settings .skin-pick.sk-afterglow.on'), font: /Oto Sans/.test(getComputedStyle(b).fontFamily),
    head: /Unbounded/.test(getComputedStyle(document.getElementById('greet')).fontFamily) };`);
  t.check('picking Afterglow dresses Oto in it: the glows, the fonts, and the card shows as picked (and Aero is off)', a.skin === 'afterglow' && a.glow && !a.aero && a.rt && a.blobs >= 4 && a.bg && a.picked && a.font && a.head, JSON.stringify(a));
  await t.js("([...document.querySelectorAll('#settings .skin-pick')].find((b) => b.classList.contains('sk-ryokutunes')).click(), 1)"); await t.sleep(400);
  a = await J("return { glow: document.body.classList.contains('skin-glow'), glowShown: !!(document.getElementById('glowSky') && getComputedStyle(document.getElementById('glowSky')).display !== 'none'), aero: document.body.classList.contains('skin-aero'), rt: document.body.classList.contains('skin-rt'), bubblesShown: !!(document.getElementById('aeroSky') && getComputedStyle(document.getElementById('aeroSky')).display !== 'none') };");
  t.check('…and picking Oto puts the near-black look back', !a.aero && !a.glow && a.rt && !a.bubblesShown && !a.glowShown, JSON.stringify(a));
  await t.js('(closeSettings(), 1)');
  // (1.9.5) on Linux the window manager handles windows: Oto's own minimise / maximise / close buttons are hidden
  // (1.9.20) on Windows they're the round ones (#winDots) unless Settings → Appearance → Window buttons is Windows
  a = await J("const d = document.getElementById('winDots'); return { linux: document.body.classList.contains('os-linux'), shown: getComputedStyle(document.getElementById('winctl')).display !== 'none' || !!(d && d.querySelectorAll('.wd').length === 3 && d.getBoundingClientRect().width > 0) };");
  t.check('window buttons: hidden on Linux, shown on Windows', process.platform === 'linux' ? (a.linux && !a.shown) : (!a.linux && a.shown), JSON.stringify(a));
};
