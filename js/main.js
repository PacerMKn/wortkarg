import { createApp, localStore } from './app.js';
import { firebaseNet } from './net.js';
import { FIREBASE_CONFIG } from './firebase-config.js';
import qrcode from './qrcode.js';

const root = document.getElementById('app');
const say = (html) => { root.innerHTML = `<main class="screen home"><div class="scroll"><h1>Wortkarg</h1>${html}</div></main>`; };
const link = (code) => `${location.origin}${location.pathname}?spiel=${code}`;

const qrCache = {};
const qr = (code) => {
  if (!qrCache[code]) { const q = qrcode(0, 'M'); q.addData(link(code)); q.make(); qrCache[code] = q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }); }
  return qrCache[code];
};
async function share(code) {
  const url = link(code);
  if (navigator.share) { try { await navigator.share({ title: 'Wortkarg', text: `Spiel mit! Code ${code}`, url }); } catch { /* abgebrochen */ } return; }
  try { await navigator.clipboard.writeText(url); document.querySelector('[data-act=share]').textContent = 'Link kopiert'; } catch { /* QR reicht */ }
}

async function boot() {
  if (!FIREBASE_CONFIG) { say('<p class="lead">Noch nicht eingerichtet: Bitte die Zugangsdaten in js/firebase-config.js eintragen.</p>'); return; }
  say('<p class="lead">Verbinde …</p>');
  try {
    const net = await Promise.race([firebaseNet(FIREBASE_CONFIG), new Promise((_, no) => { setTimeout(() => no(new Error('Zeitüberschreitung')), 15000); })]);
    const code = (new URLSearchParams(location.search).get('spiel') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    if (code) history.replaceState(null, '', location.pathname);
    createApp(root, net, { store: localStore(), code: code.length === 4 ? code : '', share, qr });
  } catch (e) {
    console.warn(e);
    const c = String(e?.code || e?.message || 'unbekannt').replace(/[^\wäöüÄÖÜß/ .:-]/g, '').slice(0, 160);
    const setup = /operation-not-allowed|admin-restricted|configuration-not-found/.test(c);
    say(`<p class="lead">${setup ? 'Die anonyme Anmeldung ist in Firebase noch nicht eingeschaltet.' : 'Keine Verbindung. Wortkarg braucht Internet, damit alle Handys zusammen spielen können.'}</p><p class="tech">Technische Meldung: ${c}</p>`
      + '<button class="btn dark" id="again">Noch einmal versuchen</button>');
    document.getElementById('again').onclick = () => location.reload();
  }
}
boot();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
