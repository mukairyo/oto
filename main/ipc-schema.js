'use strict';
// Oto — what each sensitive message from Oto's window may contain (Aegis 2.2). Checked by main/ipc-guard.js after
// the sender check and size limit, before the handler runs. A message that doesn't match is refused.
// Also, for every channel: no "__proto__", "constructor" or "prototype" keys anywhere (prototype pollution).
const str = (max) => (v) => typeof v === 'string' && v.length <= max;
const optStr = (max) => (v) => v == null || str(max)(v);
const int = (v) => Number.isSafeInteger(v);
const bool = (v) => typeof v === 'boolean';
const obj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const optObj = (v) => v == null || obj(v);
const id = (v) => str(128)(v) || int(v);
const permVal = (v) => v === null || v === undefined || typeof v === 'boolean' || str(16)(v);
const URL_ = str(8192), EMAIL = str(320), PASS = str(1024);
const boolish = (v) => v == null || typeof v === 'boolean' || v === 0 || v === 1;
const arrOf = (max, each) => (v) => Array.isArray(v) && v.length <= max && v.every(each);

const SCHEMAS = {
  // (1.7.13) every sensitive channel has its arguments written down, including "none" (see docs/IPC_INVENTORY.md;
  // test/ipc-inventory.test.js fails if a sensitive channel is added without one)
  'account:peek': [], 'account:startFresh': [], 'account:status': [],
  'app:changelog': [], 'app:default-browser': [], 'app:icon': [str(16 * 1024 * 1024)], 'app:info': [], 'app:mode': [], 'app:relaunch': [], 'app:versions': [],
  'dl:exists': [arrOf(5000, optStr(4096))],
  'ext:active': [int], 'ext:install-file': [], 'ext:list': [], 'ext:load-folder': [], 'ext:tab-ready': [int, int],
  'owner:status': [], 'perm:list': [], 'state:load': [],
  'update:check': [], 'update:install': [], 'update:status': [],
  'clipboard:image': [str(64 * 1024 * 1024)], 'devices:beat': [optObj], 'devices:forget': [str(128)],
  'shield:annoy': [boolish], 'shield:danger': [boolish], 'shield:fp': [boolish], 'shield:dangerUpdate': [], 'shield:state': [optStr(8192)],
  'shield:stats': [], 'shield:statsReset': [], 'shield:update': [],
  'shot:full': [int], 'tab:freeze': [int, boolish],
  // Oto VPN: the patch is checked again field by field in main/vpn.js (sanitize)
  'vpn:state': [], 'vpn:set': [obj], 'vpn:renew': [],
  // feedback: every field is checked again in main/feedback.js (clean)
  'feedback:send': [obj], 'feedback:info': [], 'feedback:github': [obj],
  // passwords
  'pw:save': [URL_, optStr(512), str(4096)],
  'pw:check': [URL_, optStr(512), str(4096)],
  'pw:get': [str(128), optStr(16)],
  'pw:update': [str(128), obj],
  'pw:delete': [str(128)],
  'pw:arm': [int, optObj],
  'pw:fillInto': [int, str(128)],
  'pw:forOrigin': [URL_],
  'pw:export': [], 'pw:import': [], 'pw:list': [], 'pw:status': [],
  // tabs opened in the background (their videos wait until the tab is opened)
  'tab:hold-next': [], 'tab:seen': [int],
  // permissions and site data
  'perm:set': [str(9000), permVal],
  'perm:reply': [id, permVal],
  'themes:list': [], 'themes:open': [], // (1.9.22) no arguments: the folder's place is decided in main
  'rbx:ads': [], 'rbx:adsInfo': [], 'rbx:adsImport': [], 'rbx:adsClear': [], // (1.9.0) no arguments: random pictures for Classic Roblox's ad places
  'device:reply': [id, optStr(512)], // (1.9.0) the device id must be one Oto offered in that picker
  'perm:reset': [optStr(9000)],
  'site:clear': [URL_],
  'data:clear': [],
  // account
  'account:signin': [EMAIL, PASS], 'account:signup': [EMAIL, PASS],
  'account:changePassword': [PASS, PASS], 'account:oldPassword': [PASS],
  'account:resetWithCode': [EMAIL, str(64), PASS], 'account:confirmWithCode': [EMAIL, str(64), optStr(1024)],
  'account:forgot': [EMAIL], 'account:resendConfirm': [optStr(320)],
  'account:push': [optObj, optObj], 'account:pull': [optObj], 'account:deleteCloud': [], 'account:signout': [],
  // owner key
  'owner:unlock': [str(64)], 'owner:proof': [optStr(64)], 'owner:lock': [],
  // extensions, downloads, files
  'ext:remove': [str(64)],
  'dl:open': [str(32768)], 'dl:action': [id, str(16)],
  // (1.8.6) the downloads folder: none of these take a path from the page except dragging a file out (checked by fileAllowed)
  'dl:folder': [], 'dl:folderOpen': [], 'dl:folderPick': [], 'dl:folderReset': [], 'dl:drag': [str(32768)],
  'shot:open': [optStr(32768)], 'shot:show': [optStr(32768)], 'shot:save': [str(256 * 1024 * 1024)],
  'app:open': [URL_], 'app:install': [URL_, optStr(512), optStr(16 * 1024 * 1024)],
  // backups, clipboard, devices
  'backup:save': [obj, optStr(1024)], 'backup:unlock': [optStr(1024)], 'backup:restore': [optStr(1024)], 'backup:open': [],
  'clipboard:write': [str(8 * 1024 * 1024)],
  'devices:send': [str(128), URL_, optStr(1024)],
  // Oto Shield
  'shield:site': [URL_, bool], 'shield:engine': [str(16)], 'shield:pick': [URL_, str(4096)], 'shield:dangerAllow': [str(512)],
  'shield:filters': [optStr(4 * 1024 * 1024)], 'shield:level': [optStr(16)],
  'shield:feature': [str(16), (v) => typeof v === 'boolean' || str(16)(v)],
  // saved state
  'state:save': [obj], 'state:save-sync': [obj],
};

const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// true if any object inside has a key that could change prototypes when merged (Object.assign, spread into targets)
function pollutes(args) {
  const stack = [...args], seen = new Set();
  while (stack.length) {
    const v = stack.pop();
    if (!v || typeof v !== 'object' || seen.has(v)) continue;
    seen.add(v);
    if (Buffer.isBuffer(v) || ArrayBuffer.isView(v)) continue;
    for (const k of Object.keys(v)) { if (BAD_KEYS.has(k)) return true; stack.push(v[k]); }
    if (Object.prototype.hasOwnProperty.call(v, '__proto__')) return true;
  }
  return false;
}

// '' = fine, otherwise the reason it was refused.
function checkArgs(channel, args) {
  if (pollutes(args)) return 'prototype keys';
  const schema = SCHEMAS[channel];
  if (!schema) return '';
  if (args.length > schema.length && args.slice(schema.length).some((a) => a !== undefined)) return 'too many arguments';
  for (let i = 0; i < schema.length; i++) if (!schema[i](args[i])) return `argument ${i + 1}`;
  return '';
}

module.exports = { checkArgs, pollutes, SCHEMAS };
