// Bildschirme und Bedienung. createApp hängt eine App in ein Element, dadurch
// können in der Vorschau mehrere "Handys" nebeneinander laufen.
import { TEAMS, ROUNDS, DEFAULTS, norm, members, reduce, total, winners, waiting, DROP, newCode } from './game.js';
import { LISTS, draw, pool } from './lists.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const btn = (act, label, cls = '', data = '') => `<button class="btn ${cls}" data-act="${act}" ${data}>${label}</button>`;
const teamName = (t) => `Team ${TEAMS[t]}`;
const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names.at(-1)}` : names[0] || '');

export function createApp(root, net, { store = memoryStore(), code: linkCode = '', share = null, qr = null, preview = false } = {}) {
  let room = null; let code = ''; let unwatch = null; let online = true; let error = ''; let menu = false; let busy = false;
  let joinCode = linkCode; let lastTap = 0; let lastBeep = 0; let timeSent = -1; let drawnTurn = '';
  let audio = null; let wake = null; let drops = []; let dropsFor = -1;
  const uid = net.uid;
  const me = () => room?.players?.[uid];
  const G = () => (room ? norm(room.game) : null);
  const isHost = () => room?.host === uid;
  const settings = () => ({ ...DEFAULTS, ...(room?.set || {}) });
  const nameOf = (id) => esc(room?.players?.[id]?.name || 'Jemand');
  const fail = (e) => { console.warn(e); error = 'Das hat nicht geklappt. Bitte prüfe deine Internetverbindung.'; render(); };

  // --- Raum betreten und verlassen ---
  function enter(c) {
    code = c; store.set('room', c); error = '';
    unwatch?.();
    unwatch = net.watch(c, uid, (r) => {
      const known = room;
      room = r;
      if (!r || (known && !me())) {
        const msg = r ? 'Du bist nicht mehr in diesem Spiel.' : 'Dieses Spiel wurde beendet.';
        exit(); error = msg; render(); return;
      }
      render();
    }, (o) => { online = o; render(); }, (e) => { exit(); fail(e); });
  }
  function exit() { unwatch?.(); unwatch = null; room = null; code = ''; menu = false; store.set('room', ''); release(); }

  function smallestTeam(r) {
    const teams = r.game?.teams || r.set?.teams || DEFAULTS.teams;
    const n = Array.from({ length: teams }, (_, t) => members(r.players, t).length);
    return n.indexOf(Math.min(...n));
  }
  const readName = () => {
    const v = (root.querySelector('[data-in=name]')?.value || '').trim().slice(0, 16);
    if (v) store.set('name', v); else { error = 'Wie heißt du? Bitte trag zuerst deinen Namen ein.'; render(); }
    return v;
  };
  async function create() {
    const name = readName(); if (!name) return;
    const set = { ...DEFAULTS, ...(store.get('set') || {}) };
    for (let k = 0; k < 6; k++) {
      const c = newCode(); const at = net.now();
      if (await net.create(c, { at, host: uid, set, game: { n: 0, phase: 'lobby', pick: !!store.get('pick') }, players: { [uid]: { name, team: 0, at, on: true } } })) { enter(c); return; }
    }
    throw new Error('Kein freier Code');
  }
  async function join() {
    const name = readName(); if (!name) return;
    const c = (root.querySelector('[data-in=code]')?.value || joinCode).toUpperCase().replace(/[^A-Z]/g, '');
    joinCode = c;
    if (c.length !== 4) { error = 'Der Code hat vier Buchstaben.'; render(); return; }
    const r = await net.get(c);
    if (!r) { error = `Ein Spiel „${esc(c)}“ gibt es nicht. Stimmt der Code?`; render(); return; }
    const old = r.players?.[uid];
    await net.set(c, `players/${uid}`, { name, team: old ? old.team : smallestTeam(r), at: old ? old.at : net.now(), on: true });
    enter(c);
  }

  // --- Spielzüge ---
  const send = (a) => net.act(code, (g) => reduce(g, a, { players: room?.players || {}, now: net.now() })).catch(fail);
  const change = (patch) => {
    const s = { ...settings(), ...patch }; store.set('set', s);
    net.set(code, 'set', s).then(() => {
      for (const [id, p] of Object.entries(room?.players || {})) if (p.team >= s.teams) net.set(code, `players/${id}/team`, p.team % s.teams).catch(fail);
    }).catch(fail);
  };
  function start() {
    const s = settings(); const ids = s.lists.split(',').filter(Boolean);
    const all = pool(ids); let seen = store.get('seen') || [];
    if (all.filter((w) => !seen.includes(w)).length < s.count) seen = seen.filter((w) => !all.includes(w));
    // Mit Kartenauswahl: pro Person zwei Karten mehr, die danach wieder herausfliegen.
    const people = Object.values(room.players).filter((p) => p.name && p.team < s.teams).length;
    const words = draw(ids, s.count + (G()?.pick ? DROP * people : 0), seen);
    store.set('seen', [...new Set([...seen, ...words])]);
    return send({ type: 'start', words, set: { teams: s.teams, sec: s.sec, skip1: s.skip1 } });
  }
  function mix() {
    const ids = Object.keys(room.players).sort(() => Math.random() - 0.5);
    return Promise.all(ids.map((id, i) => net.set(code, `players/${id}/team`, i % settings().teams)));
  }

  const actions = {
    create, join, start, mix,
    clearcode: () => { joinCode = ''; error = ''; render(); },
    team: (d) => net.set(code, `players/${uid}/team`, +d.t),
    move: (d) => net.set(code, `players/${d.id}/team`, (room.players[d.id].team + 1) % settings().teams),
    kick: (d) => net.set(code, `players/${d.id}`, null),
    teams: (d) => change({ teams: +d.v }), sec: (d) => change({ sec: +d.v }), count: (d) => change({ count: +d.v }),
    skip1: () => change({ skip1: !settings().skip1 }),
    pick: () => { const pick = !G()?.pick; store.set('pick', pick); return send({ type: 'option', pick }); },
    drop: (d) => {
      const i = +d.i;
      drops = drops.includes(i) ? drops.filter((x) => x !== i) : [...drops, i].slice(-DROP);
      render();
    },
    dropdone: () => send({ type: 'drop', n: G().n, uid, out: drops }),
    force: () => send({ type: 'force', n: G().n }),
    list: (d) => {
      const cur = settings().lists.split(',').filter(Boolean);
      const next = cur.includes(d.v) ? cur.filter((x) => x !== d.v) : [...cur, d.v];
      change({ lists: next.join(',') });
    },
    share: () => share?.(code),
    host: () => net.set(code, 'host', uid),
    menu: () => { menu = !menu; render(); },
    abort: () => { menu = false; return send({ type: 'abort' }); },
    leave: async () => {
      const c = code; const last = Object.keys(room.players).length === 1; const host = isHost();
      const other = Object.entries(room.players).find(([id]) => id !== uid);
      exit(); render();
      if (host && (last || !other)) await net.set(c, '', null); else await net.set(c, `players/${uid}`, null);
    },
    go: () => { unlockSound(); return send({ type: 'go', n: G().n, uid }); },
    ok: (d) => { if (tooFast()) return; navigator.vibrate?.(30); send({ type: 'ok', n: +d.n, i: +d.i }); },
    skip: (d) => { if (tooFast()) return; send({ type: 'skip', n: +d.n, i: +d.i }); },
    pause: () => send({ type: 'pause', n: G().n }), resume: () => send({ type: 'resume', n: G().n }),
    toggle: (d) => send({ type: 'toggle', n: G().n, k: +d.k }),
    confirm: () => send({ type: 'confirm', n: G().n }), next: () => send({ type: 'next', n: G().n }),
  };
  const tooFast = () => { const t = Date.now(); if (t - lastTap < 350) return true; lastTap = t; return false; };

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const slow = ['create', 'join', 'start'].includes(b.dataset.act);
    if (slow && busy) return;
    if (slow) { busy = true; b.disabled = true; }
    try { await actions[b.dataset.act](b.dataset); } catch (err) { fail(err); }
    if (slow) { busy = false; if (b.isConnected) b.disabled = false; }
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); e.target.blur(); if (joinCode || root.querySelector('[data-in=code]')?.value) root.querySelector('[data-act=join]')?.click(); }
  });
  root.addEventListener('input', (e) => { if (e.target.dataset.in === 'code') joinCode = e.target.value; if (e.target.dataset.in === 'name') store.set('name', e.target.value.trim().slice(0, 16)); });

  // --- Ton und Bildschirm wach halten ---
  function unlockSound() { try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch { /* ohne Ton */ } }
  function beep(freq, len) {
    if (!audio) return;
    const o = audio.createOscillator(); const v = audio.createGain(); const t = audio.currentTime;
    o.frequency.value = freq; v.gain.setValueAtTime(0.25, t); v.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(v).connect(audio.destination); o.start(t); o.stop(t + len);
  }
  async function keepAwake() {
    if (wake || preview || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
    wake = 'pending';
    try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { wake = null; }
  }
  function release() { if (wake?.release) wake.release().catch(() => {}); }

  // --- Uhr: läuft auf jedem Handy gegen die gemeinsame Serverzeit ---
  const leftMs = (g) => (g.left ? g.left : Math.max(0, g.ends - net.now()));
  function tick() {
    const g = G();
    if (!g || g.phase !== 'turn') return;
    const ms = leftMs(g); const s = Math.min(g.sec, Math.ceil(ms / 1000));
    root.querySelectorAll('[data-time]').forEach((el) => { if (el.textContent !== String(s)) el.textContent = s; });
    const f = root.querySelector('.flood'); if (f) f.style.transform = `scaleY(${Math.min(1, ms / (g.sec * 1000))})`;
    root.querySelector('.screen')?.classList.toggle('hurry', s <= 5 && !g.left);
    if (g.left) return;
    if (g.by === uid && s <= 5 && s > 0 && s !== lastBeep) { lastBeep = s; beep(660, 0.09); }
    // Das erklärende Handy beendet den Zug; ist es eingeschlafen, übernimmt nach kurzer Zeit ein anderes.
    const wait = g.by === uid ? 0 : 1500 + 400 * Object.keys(room.players).sort().indexOf(uid);
    if (net.now() > g.ends + wait && timeSent !== g.n) {
      timeSent = g.n; if (g.by === uid) { beep(220, 0.7); navigator.vibrate?.([200, 80, 200]); }
      send({ type: 'time', n: g.n }).then(() => { setTimeout(() => { timeSent = -1; }, 2000); });
    }
  }
  const timer = setInterval(tick, 100);

  // --- Bildschirme ---
  const err = () => (error ? `<p class="error" role="alert">${error}</p>` : '');

  function home() {
    const name = esc(store.get('name') || '');
    return `<main class="screen home"><div class="scroll">
      <h1>Wortkarg</h1>
      <div class="bubbles" aria-label="Runde 1: erklären. Runde 2: ein Wort. Runde 3: Pantomime.">
        <p class="b1">„Das ist der, der nachts durch den Kamin kommt, obwohl da längst eine Therme hängt …“</p>
        <p class="b2">„Rentiere!“</p>
        <p class="b3">…</p>
      </div>
      <p class="lead">Drei Runden, dieselben Begriffe, immer weniger Worte.</p>
      <div class="panel">
        ${err()}
        <label>Dein Name<input data-in="name" maxlength="16" autocomplete="given-name" autocapitalize="words" value="${name}"></label>
        ${linkCode && joinCode === linkCode
    ? `${btn('join', `Spiel ${esc(linkCode)} beitreten`, 'dark')}${btn('clearcode', 'Anderes Spiel', 'plain')}<input type="hidden" data-in="code" value="${esc(linkCode)}">`
    : `<div class="row"><label class="grow">Spielcode<input data-in="code" class="code" maxlength="4" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="ABCD" value="${esc(joinCode)}"></label>${btn('join', 'Beitreten', 'dark')}</div>
        <p class="or">oder</p>${btn('create', 'Neues Spiel eröffnen', 'light')}`}
      </div>
      <details><summary>So wird gespielt</summary>
        <ol>${ROUNDS.map((r) => `<li><b>${r.name}.</b> ${r.rule}</li>`).join('')}</ol>
        <p>Reihum erklärt eine Person aus dem Team am Zug, die eigenen Leute raten. Erratene Begriffe bringen je einen Punkt. Ist der Stapel leer, beginnt mit denselben Begriffen die nächste Runde.</p>
      </details>
    </div></main>`;
  }

  const seg = (act, values, cur, unit = '') => `<div class="seg">${values.map((v) => `<button data-act="${act}" data-v="${v}" aria-pressed="${v === cur}">${v}${unit}</button>`).join('')}</div>`;

  function lobby() {
    const s = settings(); const host = isHost(); const ids = s.lists.split(',').filter(Boolean);
    const players = room.players || {}; const avail = pool(ids).length;
    const sizes = Array.from({ length: s.teams }, (_, t) => members(players, t).length);
    const need = !ids.length ? 'Wähle mindestens eine Liste.' : sizes.some((n) => n < 2) ? 'Jedes Team braucht mindestens zwei Leute.' : '';
    const hostGone = !host && !players[room.host]?.on;
    return `<main class="screen lobby"><div class="scroll">
      <header class="bar"><h2>Spiel <span class="bigcode">${code}</span></h2>${btn('leave', 'Verlassen', 'plain small')}</header>
      ${err()}
      ${qr ? `<div class="invite"><div class="qr">${qr(code)}</div><div><p>Mit der Kamera scannen oder den Code auf der Startseite eingeben.</p>${btn('share', 'Link teilen', 'light small')}</div></div>` : ''}
      <section class="teams">${sizes.map((n, t) => `<div class="team t${t}">
        <h3>${teamName(t)}</h3>
        <ul>${members(players, t).map((id) => `<li class="${players[id].on ? '' : 'off'}"><span>${nameOf(id)}${id === uid ? ' (du)' : ''}</span>${host && id !== uid ? `<span class="tools"><button data-act="move" data-id="${esc(id)}" aria-label="${nameOf(id)} ins nächste Team">⇄</button><button data-act="kick" data-id="${esc(id)}" aria-label="${nameOf(id)} entfernen">×</button></span>` : ''}</li>`).join('') || '<li class="empty">Noch niemand</li>'}</ul>
        ${me().team !== t ? `<button class="here" data-act="team" data-t="${t}">Hierher wechseln</button>` : ''}
      </div>`).join('')}</section>
      ${host ? `${btn('mix', 'Teams auslosen', 'light')}
      <section class="set">
        <h3>Listen</h3>
        <div class="lists">${LISTS.map((l) => `<button data-act="list" data-v="${l.id}" aria-pressed="${ids.includes(l.id)}"><b>${l.name}</b><small>${l.info}</small></button>`).join('')}</div>
        <h3>Teams</h3>${seg('teams', [2, 3, 4], s.teams)}
        <h3>Begriffe im Spiel</h3>${seg('count', [20, 30, 40, 50], s.count)}
        <h3>Sekunden pro Zug</h3>${seg('sec', [30, 45, 60], s.sec)}
        <button class="check" data-act="skip1" role="switch" aria-checked="${s.skip1}"><span>Überspringen auch in Runde 1 erlauben</span><i></i></button>
        <button class="check" data-act="pick" role="switch" aria-checked="${!!G()?.pick}"><span>Kartenauswahl vor dem Start<small>Alle sehen vorab einen Teil der Karten und legen je zwei weg.</small></span><i></i></button>
      </section>`
    : `<section class="set"><h3>Gespielt wird mit</h3><p>${LISTS.filter((l) => ids.includes(l.id)).map((l) => l.name).join(', ') || 'noch keiner Liste'}</p><p>${Math.min(s.count, avail) || s.count} Begriffe, ${s.sec} Sekunden pro Zug${G()?.pick ? ', mit Kartenauswahl vor dem Start' : ''}</p></section>`}
    </div><footer>${host ? `${need ? `<p>${need}</p>` : ''}${btn('start', 'Spiel starten', 'dark', need ? 'disabled' : '')}`
    : hostGone ? `<p>${nameOf(room.host)} ist gerade nicht verbunden.</p>${btn('host', 'Spielleitung übernehmen', 'dark')}`
      : `<p>${nameOf(room.host)} startet das Spiel, sobald alle da sind.</p>`}</footer></main>`;
  }

  const scores = (g) => `<div class="scores">${g.pts.map((_, t) => `<div class="t${t} ${g.team === t && g.phase !== 'over' ? 'now' : ''}" aria-label="${teamName(t)}: ${total(g, t)}"><span>${TEAMS[t]}</span><b>${total(g, t)}</b></div>`).join('')}</div>`;
  const head = (g) => `<header class="top">${scores(g)}<button class="more" data-act="menu" aria-label="Menü">⋯</button></header>`;
  const roundLine = (g) => `<p class="round"><b>Runde ${g.round}: ${ROUNDS[g.round - 1].name}</b></p>`;
  const wordSize = (w) => { const long = Math.max(...w.split(/[\s-]/).map((x) => x.length)); return long > 15 || w.length > 34 ? 'xs' : long > 11 || w.length > 20 ? 's' : ''; };
  const word = (w) => `<p class="word r${G().round} ${wordSize(w)}" lang="de">${esc(w)}</p>`;
  const frame = (g, body, foot = '', cls = '') => `<main class="screen play t${g.team} ${cls}">${g.phase === 'turn' ? `<div class="flood" style="transform:scaleY(${Math.min(1, leftMs(g) / (g.sec * 1000))})"></div>` : ''}${head(g)}<div class="scroll mid">${err()}${body}</div>${foot ? `<footer>${foot}</footer>` : ''}</main>`;

  function draft(g) {
    if (dropsFor !== g.n) { dropsFor = g.n; drops = []; }
    const hand = g.hands[uid]; const open = waiting(g);
    const top = '<header class="bar"><h2>Kartenauswahl</h2><button class="more" data-act="menu" aria-label="Menü">⋯</button></header>';
    if (hand && !g.out[uid]) {
      const left = DROP - drops.length;
      return `<main class="screen draft"><div class="scroll">${top}${err()}
        <p>Das sind deine ${hand.length} Karten. Wähle zwei aus, die <b>nicht</b> mitspielen. Merk dir den Rest, aber verrate nichts.</p>
        <div class="hand">${hand.map((i) => `<button data-act="drop" data-i="${i}" aria-pressed="${drops.includes(i)}"><span>${esc(g.words[i])}</span>${drops.includes(i) ? '<b>raus</b>' : ''}</button>`).join('')}</div>
        </div><footer>${btn('dropdone', left ? `Noch ${left} auswählen` : 'Diese zwei weglegen', 'dark', left ? 'disabled' : '')}</footer></main>`;
    }
    return `<main class="screen draft"><div class="scroll">${top}${err()}
      <h2 class="big">${hand ? 'Fertig!' : 'Gleich geht’s los'}</h2>
      <p>${open.length === 1 ? `${nameOf(open[0])} wählt noch aus.` : `Es wählen noch aus: ${list(open.map(nameOf))}.`}</p>
      </div>${isHost() ? `<footer>${btn('force', 'Nicht länger warten', 'light')}<p>Wer noch nicht fertig ist, legt dann zwei zufällige Karten weg.</p></footer>` : ''}</main>`;
  }

  function ready(g) {
    const mine = me().team === g.team; const r = ROUNDS[g.round - 1];
    const left = `<p>Noch ${g.pile.length} ${g.pile.length === 1 ? 'Begriff' : 'Begriffe'} im Stapel</p>`;
    if (g.by === uid) return frame(g, `${roundLine(g)}<h2 class="big">Du bist dran</h2><p>${r.rule}</p>${left}`, btn('go', 'Los, Zeit läuft', 'dark huge'));
    if (mine) return frame(g, `${roundLine(g)}<h2 class="big">Gleich raten!</h2><p>${nameOf(g.by)} erklärt für dein Team.</p>${left}`, btn('go', `Für ${nameOf(g.by)} einspringen`, 'plain'));
    return frame(g, `${roundLine(g)}<h2 class="big">${teamName(g.team)} ist dran</h2><p>${nameOf(g.by)} erklärt gleich. Du siehst dann, was schon erraten wurde.</p>${left}`);
  }

  function turn(g) {
    const clock = `<p class="clock" data-time>${Math.ceil(leftMs(g) / 1000)}</p>`;
    const hits = g.log.filter((l) => l.ok);
    const cur = g.words[g.pile[0]];
    if (g.by === uid) {
      if (g.left) return frame(g, `${clock}<h2 class="big">Pause</h2>`, btn('resume', 'Weiter geht’s', 'dark huge'));
      const d = `data-n="${g.n}" data-i="${g.pile[0]}"`; const canSkip = g.round > 1 || g.skip1;
      return frame(g, `${clock}${word(cur)}`, `<div class="row">${canSkip ? btn('skip', g.round > 1 ? 'Falsch / weiter' : 'Weiter', 'light huge', d) : ''}${btn('ok', 'Richtig', 'dark huge grow', d)}</div>${btn('pause', 'Pause', 'plain small')}`);
    }
    if (me().team === g.team) return frame(g, `${roundLine(g)}${clock}<h2 class="big">${g.left ? 'Pause' : 'Rate laut mit!'}</h2><p>${nameOf(g.by)} erklärt. ${hits.length ? `Schon ${hits.length} erraten.` : ''}</p>`);
    // Der aktuelle und übersprungene Begriffe bleiben geheim: Sie kommen in späteren Zügen wieder dran.
    return frame(g, `${roundLine(g)}${clock}<h2 class="big">${g.left ? 'Pause' : `${teamName(g.team)} rät`}</h2><p>${nameOf(g.by)} erklärt. ${hits.length ? 'Schon erraten:' : 'Noch nichts erraten.'}</p>
      ${hits.length ? `<ul class="log">${[...hits].reverse().map((l) => `<li class="ok">${esc(g.words[l.i])}</li>`).join('')}</ul>` : ''}`);
  }

  function review(g) {
    const mine = me().team === g.team; const by = g.by === uid; const hits = g.log.filter((l) => l.ok).length;
    // Offene Begriffe sieht nur, wer erklärt hat. Alle anderen sehen die erratenen.
    const open = g.log.length - hits;
    const rows = g.log.map((l, k) => (by
      ? `<li class="${l.ok ? 'ok' : 'no'}"><button data-act="toggle" data-k="${k}" aria-pressed="${l.ok}"><span>${esc(g.words[l.i])}</span><b>${l.ok ? 'erraten' : 'offen'}</b></button></li>`
      : l.ok ? `<li class="ok">${esc(g.words[l.i])}</li>` : '')).join('')
      + (!by && open ? `<li class="no">${open === 1 ? 'Ein Begriff bleibt' : `${open} Begriffe bleiben`} offen</li>` : '');
    return frame(g, `${roundLine(g)}<h2 class="big">${hits} ${hits === 1 ? 'Punkt' : 'Punkte'} für ${teamName(g.team)}</h2>${by ? '<p>Vertippt? Tippe auf einen Begriff, um ihn zu ändern.</p>' : ''}<ul class="log edit">${rows}</ul>`,
      by ? btn('confirm', 'Stimmt so', 'dark huge') : `<p>${nameOf(g.by)} prüft das Ergebnis.</p>${mine ? btn('confirm', `Für ${nameOf(g.by)} bestätigen`, 'plain small') : ''}`);
  }

  function round(g) {
    const r = ROUNDS[g.round];
    return frame(g, `<h2 class="big">Runde ${g.round} ist vorbei</h2><p>Jetzt kommen dieselben ${g.words.length} Begriffe noch einmal.</p><div class="rulebox"><h3>Runde ${g.round + 1}: ${r.name}</h3><p>${r.rule}</p></div>`,
      g.by === uid || isHost() ? btn('next', `Runde ${g.round + 1} beginnen`, 'dark huge') : `<p>${nameOf(g.by)} startet die nächste Runde.</p>`);
  }

  function over(g) {
    const w = winners(g);
    g.team = w[0];
    return frame(g, `<h2 class="big">${w.length > 1 ? 'Unentschieden!' : `${teamName(w[0])} gewinnt`}</h2>
      ${w.length > 1 ? `<p>${list(w.map(teamName))} liegen gleichauf.</p>` : `<p>${list(members(room.players, w[0]).map(nameOf))}</p>`}
      <table><thead><tr><th></th>${ROUNDS.map((r) => `<th>${r.name}</th>`).join('')}<th>Gesamt</th></tr></thead><tbody>
      ${g.pts.map((p, t) => `<tr><th>${TEAMS[t]}</th>${p.map((x) => `<td>${x}</td>`).join('')}<td><b>${total(g, t)}</b></td></tr>`).join('')}</tbody></table>`,
    isHost() ? `${btn('start', 'Revanche mit neuen Begriffen', 'dark')}${btn('abort', 'Teams und Listen ändern', 'plain')}` : `<p>${nameOf(room.host)} kann eine Revanche starten.</p>`);
  }

  function sheet() {
    const g = G(); const r = ROUNDS[g.round - 1];
    return `<div class="sheet" role="dialog" aria-label="Menü"><div><h3>Runde ${g.round}: ${r.name}</h3><p>${r.rule}</p><p>Spielcode zum Nachkommen: <b>${code}</b></p>
      ${isHost() ? btn('abort', 'Spiel abbrechen, zurück zur Teamwahl', 'light') : ''}${!isHost() && !room.players[room.host]?.on ? btn('host', 'Spielleitung übernehmen', 'light') : ''}${btn('leave', 'Spiel verlassen', 'light')}${btn('menu', 'Weiterspielen', 'dark')}</div></div>`;
  }

  function render() {
    const g = G(); let html;
    if (!room || !me()) html = home();
    else if (!g || g.phase === 'lobby') { html = lobby(); menu = false; } else { html = { draft, ready, turn, review, round, over }[g.phase](g); keepAwake(); }
    if (room && menu && g && g.phase !== 'lobby') html += sheet();
    if (room && !online) html += '<p class="offline" role="status">Verbindung wird wiederhergestellt …</p>';
    const key = `${code}:${g?.phase}:${g?.n}`;
    const keep = key === drawnTurn ? root.querySelector('.scroll')?.scrollTop || 0 : 0;
    const y = root.querySelector('.home,.lobby') && html.includes(root.querySelector('.home') ? 'screen home' : 'screen lobby') ? root.querySelector('.scroll').scrollTop : keep;
    drawnTurn = key;
    root.innerHTML = html;
    const s = root.querySelector('.scroll'); if (s) s.scrollTop = y;
    tick();
  }

  const onVisible = () => { if (document.visibilityState === 'visible') { const g = G(); if (g && g.phase !== 'lobby') keepAwake(); } };
  document.addEventListener('visibilitychange', onVisible);

  render();
  const back = store.get('room');
  if (back && (!linkCode || linkCode === back)) net.get(back).then((r) => { if (r?.players?.[uid]) enter(back); }).catch(() => {});
  return { render, enter, destroy() { clearInterval(timer); unwatch?.(); document.removeEventListener('visibilitychange', onVisible); }, get code() { return code; } };
}

export function memoryStore(init = {}) { const m = { ...init }; return { get: (k) => m[k], set: (k, v) => { m[k] = v; } }; }
export function localStore(prefix = 'wortkarg:') {
  const m = memoryStore();
  return {
    get: (k) => { try { return JSON.parse(localStorage.getItem(prefix + k)); } catch { return m.get(k); } },
    set: (k, v) => { m.set(k, v); try { localStorage.setItem(prefix + k, JSON.stringify(v)); } catch { /* privat */ } },
  };
}
