import assert from 'node:assert/strict';
import { reduce, norm, total, winners, members } from '../js/game.js';
import { LISTS, draw, pool } from '../js/lists.js';

for (const l of LISTS) {
  assert.ok(l.words.length >= 50, `${l.id}: nur ${l.words.length}`);
  assert.equal(new Set(l.words).size, l.words.length, `Doppelte in ${l.id}`);
}
const d = draw(['orte'], 40, LISTS.find((l) => l.id === 'orte').words.slice(0, 20));
assert.equal(new Set(d).size, 40);
assert.ok(!d.some((w) => LISTS.find((l) => l.id === 'orte').words.slice(0, 20).includes(w)), 'Gespieltes zu früh');

const P = (t) => Object.fromEntries(t.map((team, i) => [`p${i}`, { name: `P${i}`, team, at: i, on: true }]));
let games = 0;
for (let run = 0; run < 400; run++) {
  const teams = 2 + (run % 3);
  const players = P(Array.from({ length: teams * 2 + (run % 4) }, (_, i) => i % teams));
  let now = 1e12;
  const words = pool(['film']).slice(0, 20);
  const act = (g, a) => reduce(g && JSON.parse(JSON.stringify(g)), a, { players, now });
  let g = act(null, { type: 'start', words, set: { teams, sec: 30, skip1: run % 2 === 0 } });
  const explained = {}; let guard = 0; let last = null;
  while (g.phase !== 'over') {
    assert.ok(guard++ < 5000);
    if (g.phase === 'ready') {
      assert.equal(players[g.by].team, g.team);
      if (last !== null) assert.equal(g.team, (last + 1) % teams, 'Teams wechseln ab');
      last = g.team;
      explained[g.by] = (explained[g.by] || 0) + 1;
      assert.equal(act(g, { type: 'go', n: g.n, uid: members(players, (g.team + 1) % teams)[0] }), null);
      g = act(g, { type: 'go', n: g.n, uid: g.by });
    } else if (g.phase === 'turn') {
      const before = norm(g); const r = Math.random();
      if (r < .1) { now = g.ends + 1; const s = act(g, { type: 'time', n: g.n }); assert.equal(act(s, { type: 'time', n: before.n }), null); g = s; } else if (r < .2) {
        const p = act(g, { type: 'pause', n: g.n }); assert.equal(act(p, { type: 'ok', n: p.n, i: p.pile[0] }), null);
        now += 60000; g = act(p, { type: 'resume', n: p.n }); assert.equal(g.ends - now, p.left);
      } else {
        const type = r < .3 ? 'skip' : 'ok'; const s = act(g, { type, n: g.n, i: g.pile[0] });
        if (type === 'skip' && g.round === 1 && !g.skip1) assert.equal(s, null);
        else { assert.equal(act(s, { type, n: g.n, i: before.pile[0] }), null, 'Doppeltipp'); g = s; }
      }
    } else if (g.phase === 'review') {
      if (Math.random() < .3) g = act(g, { type: 'toggle', n: g.n, k: 0 });
      const t = total(g, g.team); const team = g.team;
      g = act(g, { type: 'confirm', n: g.n }); assert.equal(total(g, team), t);
      assert.equal(new Set(norm(g).pile).size, norm(g).pile.length);
    } else if (g.phase === 'round') { g = act(g, { type: 'next', n: g.n }); assert.equal(g.pile.length, 20); }
  }
  for (let r = 0; r < 3; r++) assert.equal(g.pts.reduce((a, p) => a + p[r], 0), 20, 'Jede Runde verteilt alle Begriffe');
  assert.ok(winners(g).length >= 1);
  const by = members(players, 0).map((id) => explained[id] || 0);
  assert.ok(Math.max(...by) - Math.min(...by) <= 1, 'Alle erklären gleich oft');
  games++;
}
// Kartenauswahl
for (let m = 4; m <= 9; m++) {
  const players = P(Array.from({ length: m }, (_, i) => i % 2));
  const c = { players, now: 1 }; const words = pool(['film']).slice(0, 30 + 2 * m);
  const act = (g, a) => reduce(g && JSON.parse(JSON.stringify(g)), a, c);
  const g0 = act(act(null, { type: 'option', pick: true }), { type: 'start', words, set: { teams: 2, sec: 30, skip1: false } });
  assert.equal(g0.phase, 'draft');
  const sizes = Object.values(g0.hands).map((h) => h.length);
  assert.equal(sizes.length, m); assert.equal(sizes.reduce((a, b) => a + b), 30 + 2 * m);
  assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1 && Math.min(...sizes) === Math.floor(30 / m) + 2);
  assert.equal(new Set(Object.values(g0.hands).flat()).size, words.length, 'Karte doppelt verteilt');
  let g = g0; const gone = [];
  for (const [id, h] of Object.entries(g0.hands)) {
    assert.equal(act(g, { type: 'drop', n: g.n, uid: id, out: [h[0]] }), null);
    assert.equal(act(g, { type: 'drop', n: g.n, uid: id, out: [h[0], h[0]] }), null);
    gone.push(words[h[0]], words[h[2]]);
    g = act(g, { type: 'drop', n: g.n, uid: id, out: [h[0], h[2]] });
  }
  assert.equal(g.phase, 'ready'); assert.equal(g.words.length, 30); assert.equal(g.pile.length, 30);
  assert.ok(!g.words.some((w) => gone.includes(w))); assert.ok(g.by);
  const f = act(g0, { type: 'force', n: g0.n }); assert.equal(f.phase, 'ready'); assert.equal(f.words.length, 30);
  assert.equal(act(g, { type: 'abort' }).pick, true);
}
console.log(`ok: ${games} komplette Spiele, ${LISTS.length} Listen, ${LISTS.reduce((a, l) => a + l.words.length, 0)} Begriffe`);
LISTS.forEach((l) => console.log(l.id, l.words.length));
