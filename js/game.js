// Spielregeln als reine Funktion: (Spielstand, Aktion, Umfeld) -> neuer Spielstand.
// Gibt null zurück, wenn die Aktion (nicht mehr) passt. So sind Doppeltipps und
// gleichzeitige Aktionen mehrerer Handys harmlos.
import { shuffle } from './lists.js';

export const TEAMS = ['Rot', 'Blau', 'Gelb', 'Lila'];
export const ROUNDS = [
  { name: 'Erklären', rule: 'Beschreibe frei. Wortteile, Übersetzungen und Reime sind tabu.' },
  { name: 'Ein Wort', rule: 'Nur ein einziges Wort pro Begriff. Das Team hat einen Versuch.' },
  { name: 'Pantomime', rule: 'Kein Wort mehr. Nur Gesten und Geräusche. Ein Versuch.' },
];
export const DEFAULTS = { teams: 2, sec: 30, count: 30, skip1: false, lists: 'personen,film,orte' };

// Firebase lässt leere Listen weg; hier wird alles wieder vollständig.
export const norm = (g) => (g ? { pile: [], log: [], counts: {}, left: 0, ends: 0, ...g } : null);

export const members = (players, team) => Object.entries(players || {})
  .filter(([, p]) => p && p.name && p.team === team)
  .sort((a, b) => a[1].at - b[1].at || (a[0] < b[0] ? -1 : 1))
  .map(([id]) => id);

function nextUp(g, from, players) {
  for (let k = 0; k < g.teams; k++) {
    const team = (from + k) % g.teams;
    const m = members(players, team);
    if (m.length) return { team, by: m[(g.counts[team] || 0) % m.length] };
  }
  return { team: from % g.teams, by: '' };
}

export const total = (g, t) => g.pts[t].reduce((a, b) => a + b, 0) + (['turn', 'review'].includes(g.phase) && g.team === t ? g.log.filter((l) => l.ok).length : 0);

export function reduce(game, a, { players, now, rnd = Math.random }) {
  const g = game && structuredClone(norm(game));
  if (a.type === 'start') {
    if (g && !['lobby', 'over'].includes(g.phase)) return null;
    const { teams, sec, skip1 } = a.set;
    const n = {
      n: ((g && g.n) || 0) + 1, phase: 'ready', round: 1, words: a.words, pile: shuffle(a.words.map((_, i) => i), rnd),
      log: [], counts: {}, pts: Array.from({ length: teams }, () => [0, 0, 0]), teams, sec, skip1, ends: 0, left: 0,
    };
    return { ...n, ...nextUp(n, Math.floor(rnd() * teams), players) };
  }
  if (!g) return null;
  if (a.type === 'abort') return { n: g.n + 1, phase: 'lobby' };
  if (a.n !== g.n) return null;

  const step = (phase) => { g.phase = phase; g.n += 1; return g; };
  switch (a.type) {
    case 'go':
      if (g.phase !== 'ready' || !players[a.uid] || players[a.uid].team !== g.team) return null;
      g.by = a.uid; g.log = []; g.left = 0; g.ends = now + g.sec * 1000;
      return step('turn');
    case 'ok':
    case 'skip':
      if (g.phase !== 'turn' || g.left || g.pile[0] !== a.i || now > g.ends + 700) return null;
      if (a.type === 'skip' && g.round === 1 && !g.skip1) return null;
      g.log.push({ i: g.pile.shift(), ok: a.type === 'ok' });
      return g.pile.length ? g : step('review');
    case 'pause':
      if (g.phase !== 'turn' || g.left || now >= g.ends) return null;
      g.left = g.ends - now;
      return g;
    case 'resume':
      if (g.phase !== 'turn' || !g.left) return null;
      g.ends = now + g.left; g.left = 0;
      return g;
    case 'time':
      if (g.phase !== 'turn' || g.left || now < g.ends) return null;
      g.log.push({ i: g.pile.shift(), ok: false });
      return step('review');
    case 'toggle':
      if (g.phase !== 'review' || !g.log[a.k]) return null;
      g.log[a.k].ok = !g.log[a.k].ok;
      return g;
    case 'confirm': {
      if (g.phase !== 'review') return null;
      g.pts[g.team][g.round - 1] += g.log.filter((l) => l.ok).length;
      g.pile = shuffle([...g.pile, ...g.log.filter((l) => !l.ok).map((l) => l.i)], rnd);
      g.log = []; g.ends = 0; g.left = 0;
      g.counts[g.team] = (g.counts[g.team] || 0) + 1;
      Object.assign(g, nextUp(g, g.team + 1, players));
      return step(g.pile.length ? 'ready' : g.round < 3 ? 'round' : 'over');
    }
    case 'next':
      if (g.phase !== 'round') return null;
      g.round += 1;
      g.pile = shuffle(g.words.map((_, i) => i), rnd);
      Object.assign(g, nextUp(g, g.team, players));
      return step('ready');
    default: return null;
  }
}

export function winners(g) {
  const s = g.pts.map((_, t) => total(g, t));
  const best = Math.max(...s);
  return s.map((x, t) => (x === best ? t : -1)).filter((t) => t >= 0);
}

const ABC = 'ABCDEFGHJKLMNPRSTUVWXYZ';
export const newCode = (rnd = Math.random) => Array.from({ length: 4 }, () => ABC[Math.floor(rnd() * ABC.length)]).join('');
