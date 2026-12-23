// Verbindung zwischen den Handys. Zwei Varianten mit gleicher Schnittstelle:
// firebaseNet (echtes Spiel) und memoryHub (Vorschau und Tests, alles in einer Seite).
const VERSION = '13.2.0';
const CDN = `https://www.gstatic.com/firebasejs/${VERSION}/`;
export const DAY = 86400000;
const stale = (room, now) => !room || !room.at || room.at < now - DAY;

export async function firebaseNet(config) {
  const [appM, authM, dbM] = await Promise.all([
    import(`${CDN}firebase-app.js`), import(`${CDN}firebase-auth.js`), import(`${CDN}firebase-database.js`),
  ]);
  const app = appM.initializeApp(config);
  const auth = authM.getAuth(app);
  await auth.authStateReady();
  const { user } = auth.currentUser ? { user: auth.currentUser } : await authM.signInAnonymously(auth);
  const db = dbM.getDatabase(app);
  const ref = (p) => dbM.ref(db, p);
  let offset = 0;
  dbM.onValue(ref('.info/serverTimeOffset'), (s) => { offset = s.val() || 0; });
  const now = () => Date.now() + offset;
  return {
    uid: user.uid,
    now,
    async create(code, room) {
      const r = await dbM.runTransaction(ref(`rooms/${code}`), (cur) => (stale(cur, now()) ? room : undefined), { applyLocally: false });
      return r.committed;
    },
    async get(code) {
      const r = await new Promise((yes, no) => { dbM.onValue(ref(`rooms/${code}`), (s) => yes(s.val()), no, { onlyOnce: true }); });
      return stale(r, now()) ? null : r;
    },
    // Beobachtet einen Raum und meldet das eigene Handy als an- oder abwesend.
    watch(code, uid, onRoom, onOnline, onError) {
      const me = ref(`rooms/${code}/players/${uid}/on`);
      const a = dbM.onValue(ref(`rooms/${code}`), (s) => onRoom(s.val()), onError);
      const b = dbM.onValue(ref('.info/connected'), (s) => {
        onOnline(!!s.val());
        if (s.val()) dbM.onDisconnect(me).set(false).then(() => dbM.set(me, true)).catch(() => {});
      });
      return () => { a(); b(); dbM.onDisconnect(me).cancel().catch(() => {}); };
    },
    set: (code, path, value) => dbM.set(ref(`rooms/${code}${path ? `/${path}` : ''}`), value),
    act: (code, fn) => dbM.runTransaction(ref(`rooms/${code}/game`), (cur) => {
      const next = fn(cur);
      // null = unbekannter oder leerer Stand: unverändert zurückgeben, Firebase fragt dann mit echtem Stand nach.
      return next === null ? (cur === null ? null : undefined) : next;
    }),
  };
}

export function memoryHub(rooms = {}) {
  const subs = new Set();
  // Wie Firebase: leere Listen und Objekte verschwinden.
  const prune = (v) => {
    if (v === null || typeof v !== 'object') return v;
    const e = Object.entries(v).map(([k, x]) => [k, prune(x)]).filter(([, x]) => x !== null && x !== undefined);
    if (!e.length) return null;
    return Array.isArray(v) ? e.map(([, x]) => x) : Object.fromEntries(e);
  };
  const copy = (v) => (v === undefined || v === null ? null : structuredClone(v));
  const emit = (code) => { for (const s of [...subs]) if (s.code === code) s.cb(copy(rooms[code])); };
  return {
    rooms,
    net: (uid) => ({
      uid,
      now: () => Date.now(),
      async create(code, room) { if (rooms[code]) return false; rooms[code] = prune(room); emit(code); return true; },
      async get(code) { return copy(rooms[code]); },
      watch(code, _uid, cb, onOnline) { const s = { code, cb }; subs.add(s); onOnline(true); cb(copy(rooms[code])); return () => subs.delete(s); },
      async set(code, path, value) {
        if (!path) { if (value === null) delete rooms[code]; else rooms[code] = prune(value); emit(code); return; }
        const keys = path.split('/'); const last = keys.pop();
        let o = rooms[code]; if (!o) return;
        for (const k of keys) { o[k] ??= {}; o = o[k]; }
        if (value === null) delete o[last]; else o[last] = prune(value);
        emit(code);
      },
      async act(code, fn) { const next = fn(copy(rooms[code]?.game)); if (next !== null) { rooms[code].game = prune(next); emit(code); } },
    }),
  };
}
