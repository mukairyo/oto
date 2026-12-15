'use strict';
// A tab may be selected while an earlier freeze request is still in flight.
// Apply lifecycle operations in request order per guest, not across unrelated tabs.
const pending = new WeakMap();
function setLifecycle(wc, frozen, isGuarded = () => false) {
  if (!wc || wc.isDestroyed()) return Promise.resolve(false);
  const previous = pending.get(wc) || Promise.resolve();
  const next = previous.then(async () => {
    try {
      if (wc.isDestroyed()) return false;
      const dbg = wc.debugger;
      if (!dbg.isAttached()) dbg.attach('1.3');
      await dbg.sendCommand('Page.enable');
      if (wc.isDestroyed()) return false;
      await dbg.sendCommand('Page.setWebLifecycleState', { state: frozen ? 'frozen' : 'active' });
      if (!frozen && !isGuarded(wc) && dbg.isAttached()) dbg.detach();
      return true;
    } catch { return false; }
  });
  pending.set(wc, next);
  next.then(() => { if (pending.get(wc) === next) pending.delete(wc); });
  return next;
}
module.exports = { setLifecycle };
