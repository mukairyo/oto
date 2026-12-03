'use strict';
// (1.9.21) Switches that point Oto at stand-ins (a fake Tor, a local feedback server, another account server, uBOL's
// test rules) exist for the tests and for running from source. An installed Oto ignores them: a value someone slipped
// into your environment can't send your account sign-in or feedback elsewhere, or make Oto run a different "Tor".
function devEnv(name) {
  let packaged = false;
  try { packaged = !!require('electron').app.isPackaged; } catch {}
  return packaged ? undefined : process.env[name];
}
module.exports = { devEnv };
