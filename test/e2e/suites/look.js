'use strict';
// (1.9.22) Oto has one built-in look; Frutiger Aero (1.9.3) was removed. People's own looks: Settings › Mods (themes.js).
module.exports = async (t) => {
  const J = async (code) => JSON.parse(await t.js(`JSON.stringify((() => { ${code} })())`));
  let a = await J("return { skins: Object.keys(SKINS), now: skinOf() };");
  t.check('Oto has one built-in look', JSON.stringify(a.skins) === '["ryokutunes"]' && a.now === 'ryokutunes', JSON.stringify(a));
  await t.js("(S.settings.skin = 'aero', applyTheme(), 1)"); await t.sleep(300);
  a = await J("const b = document.body; return { rt: b.classList.contains('skin-rt'), aero: b.classList.contains('skin-aero'), glow: b.classList.contains('skin-glow'), dark: /#0b0b0c/i.test(getComputedStyle(document.documentElement).getPropertyValue('--bg-image')) };");
  t.check('an old saved Frutiger Aero choice shows Oto\'s look', a.rt && !a.aero && !a.glow && a.dark, JSON.stringify(a));
  await t.js("(openSettings('appearance'), 1)"); await t.sleep(300);
  a = await J("return { picker: document.querySelectorAll('#settings .skin-pick').length };");
  t.check('Settings › Appearance has no theme picker any more', a.picker === 0, JSON.stringify(a));
  await t.js('(closeSettings(), 1)');
  // (1.9.5) on Linux the window manager handles windows: Oto's own minimise / maximise / close buttons are hidden
  // (1.9.20) on Windows they're the round ones (#winDots) unless Settings → Appearance → Window buttons is Windows
  a = await J("const d = document.getElementById('winDots'); return { linux: document.body.classList.contains('os-linux'), shown: getComputedStyle(document.getElementById('winctl')).display !== 'none' || !!(d && d.querySelectorAll('.wd').length === 3 && d.getBoundingClientRect().width > 0) };");
  t.check('window buttons: hidden on Linux, shown on Windows', process.platform === 'linux' ? (a.linux && !a.shown) : (!a.linux && a.shown), JSON.stringify(a));
};
