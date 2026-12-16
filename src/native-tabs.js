'use strict';
// Experimental adapter for ordinary HTTP(S) tabs only. Legacy tabs remain the
// default. No renderer-supplied JavaScript is forwarded to the main process.
const NT = { seq: 0, elements: new Map(), pending: false, last: '', inFlight: false };
function nativeTabEligible(url, partition) {
  if (!INFO?.nativeTabsExperimental || partition !== 'persist:oto') return false;
  try { const u = new URL(url); return /^https?:$/.test(u.protocol) && !u.username && !u.password; } catch { return false; }
}
function createNativeTabElement(tab, partition) {
  const el = document.createElement('div'), id = 'native-' + (++NT.seq);
  el.className = 'native-tab-slot';
  el.isNativeTab = true;
  let state = null, dead = false, begun = false, creating, initial = tab.url;
  const fire = (type, fields = {}) => {
    const event = new Event(type);
    for (const [k, value] of Object.entries(fields)) Object.defineProperty(event, k, { value, enumerable: true });
    el.dispatchEvent(event);
  };
  const failed = () => {
    if (dead) return;
    const v = V.get(tab.id);
    if (v && v.wv === el) {
      v.error = { code: 'native', desc: 'Experimental native tab unavailable', url: tab.url };
      v.loading = false; v.crashed = true;
      if (activeTab()?.id === tab.id) updateChrome();
      render();
    }
    queueNativeLayout();
  };
  const command = async (op, args = {}) => {
    await creating;
    if (dead || !state) throw new Error('native tab closed');
    const reply = await oto.nativeTab({ op, id, ...args });
    if (reply && reply.wcId === state.wcId) state = reply;
    return reply;
  };
  const invoke = (op, args) => { command(op, args).catch(failed); };
  el.startNative = () => {
    if (begun) return;
    begun = true;
    NT.elements.set(id, el);
    creating = oto.nativeTab({ op: 'create', id, partition }).then(s => {
      if (dead) { return oto.nativeTab({ op: 'close', id }).catch(() => {}); }
      state = s; fire('did-attach'); queueNativeLayout();
      return s;
    });
    creating.then(() => { if (!dead && state) return command('navigate', { url: initial }); }).catch(failed);
  };
  el.receiveNative = packet => {
    if (dead || !state || packet.state?.wcId !== state.wcId) return;
    state = packet.state;
    const { event, state: _, ...fields } = packet;
    fire(event, { url: state.url, title: state.title, ...fields });
    queueNativeLayout();
  };
  el.nativeLayoutId = () => !dead && state ? id : null;
  el.getWebContentsId = () => state?.wcId || 0;
  el.getURL = () => state?.url || initial;
  el.getZoomFactor = () => state?.zoom || 1;
  el.isLoading = () => state ? state.loading : true;
  el.canGoBack = () => !!state?.canBack;
  el.canGoForward = () => !!state?.canForward;
  el.loadURL = url => { initial = url; return command('navigate', { url }); };
  el.goBack = () => invoke('back');
  el.goForward = () => invoke('forward');
  el.reload = () => invoke('reload');
  el.stop = () => invoke('stop');
  el.focus = () => { if (state) invoke('focus'); };
  el.setAudioMuted = value => invoke('mute', { value: !!value });
  el.setZoomFactor = value => invoke('zoom', { value });
  // Unported helpers fail explicitly rather than adding a broad code bridge.
  const unsupported = () => Promise.reject(new Error('Not implemented on experimental native tabs'));
  for (const name of ['executeJavaScript', 'capturePage', 'insertCSS', 'removeInsertedCSS']) el[name] = unsupported;
  const remove = el.remove.bind(el);
  el.remove = () => {
    dead = true; NT.elements.delete(id);
    if (creating) creating.then(() => { if (state) return oto.nativeTab({ op: 'close', id }); }).catch(() => {});
    remove(); queueNativeLayout();
  };
  return el;
}
function nativeLayout() {
  const views = document.getElementById('views'), layout = [];
  if (!views) return layout;
  // Native child views are above the HTML chrome. Hide them whenever chrome
  // overlaps their rectangle. Conservative rejection is intentional.
  const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const visible = node => {
    for (let e = node; e && e !== document.documentElement; e = e.parentElement) {
      const css = getComputedStyle(e);
      if (e.hidden || css.display === 'none' || css.visibility === 'hidden' || Number(css.opacity) === 0) return false;
    }
    return true;
  };
  const blockers = [];
  function visit(node) {
    if (node === views) return;
    if (node.contains(views)) { for (const child of node.children) visit(child); return; }
    if (!visible(node)) return;
    const r = node.getBoundingClientRect();
    if (r.width && r.height) blockers.push(r);
    // Children may overflow a zero-sized or non-overlapping container.
    for (const child of node.children) visit(child);
  }
  visit(document.body);
  for (const el of NT.elements.values()) {
    const id = el.nativeLayoutId(), v = [...V.values()].find(x => x.wv === el);
    if (!id || !v || v.error || v.crashed || !el.classList.contains('on') || !visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (blockers.some(b => intersects(r, b))) continue;
    const x = Math.max(0, Math.ceil(r.left)), y = Math.max(0, Math.ceil(r.top));
    const width = Math.min(innerWidth, Math.floor(r.right)) - x, height = Math.min(innerHeight, Math.floor(r.bottom)) - y;
    if (width > 0 && height > 0) layout.push({ id, bounds: { x, y, width, height } });
  }
  return layout.length <= 2 ? layout : [];
}
function queueNativeLayout() {
  if (NT.pending || !NT.elements.size && NT.last === '[]') return;
  NT.pending = true;
  requestAnimationFrame(async () => {
    NT.pending = false;
    if (NT.inFlight) return;
    const layout = nativeLayout(), key = JSON.stringify(layout);
    if (key === NT.last) return;
    NT.inFlight = true;
    try { await oto.nativeTab({ op: 'show', layout }); NT.last = key; }
    catch { NT.last = ''; try { await oto.nativeTab({ op: 'show', layout: [] }); } catch {} }
    finally { NT.inFlight = false; }
  });
}
function initNativeTabs() {
  oto.on('native-tab-state', packet => {
    const el = NT.elements.get(packet.state?.id);
    if (el) el.receiveNative(packet);
  });
  const observer = new MutationObserver(queueNativeLayout);
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] });
  addEventListener('resize', queueNativeLayout);
  setInterval(() => { if (NT.elements.size || NT.last && NT.last !== '[]') queueNativeLayout(); }, 250);
}
