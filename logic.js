// Game rules with no drawing or browser code, so node can test them.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Logic = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const ROUND_MS = 45000;
  const GATES = 5;
  const BOARD_SIZE = 10;
  const FRIEND_CHANCE = 0.22;

  const lerp = (a, b, p) => a + (b - a) * p;

  function hashSeed(text) {
    let h = 2166136261;
    for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
  }

  // mulberry32
  function makeRandom(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function dayKey(date) {
    const two = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  }

  // Same day, same sequence: every player in the queue faces the same round.
  // callAt: the gate is called out. showAt: the target appears. hideAt: it is gone.
  function buildSchedule(day) {
    const random = makeRandom(hashSeed(day));
    const freeAt = new Array(GATES).fill(0);
    const events = [];

    function add(showAt, p) {
      const callAt = showAt - lerp(900, 500, p);
      const hideAt = showAt + lerp(1300, 650, p);
      if (hideAt > ROUND_MS) return;
      const open = freeAt.map((t, gate) => (t <= callAt ? gate : -1)).filter((g) => g >= 0);
      if (!open.length) return;
      const gate = open[Math.floor(random() * open.length)];
      const kind = events.length > 0 && random() < FRIEND_CHANCE ? 'friend' : 'foe';
      freeAt[gate] = hideAt + 200;
      events.push({ id: events.length, gate, kind, callAt, showAt, hideAt });
    }

    for (let t = 1800; t < ROUND_MS; ) {
      const p = t / ROUND_MS;
      add(t, p);
      if (p > 0.4 && random() < 0.3) add(t + 120, p);
      t += lerp(1250, 620, p) * lerp(0.85, 1.15, random());
    }
    return events;
  }

  const multiplier = (combo) => 1 + Math.min(Math.floor(combo / 5), 4) * 0.5;

  // combo is the streak before this shot.
  function scoreHit({ kind, reactionMs, preaimed, combo }) {
    if (kind === 'friend') return { points: -150, combo: 0 };
    // Under 100 ms is a guess, not a reaction, so it earns nothing extra.
    const speed = Math.max(0, Math.round((600 - Math.max(100, reactionMs)) / 4));
    const base = 100 + speed + (preaimed ? 50 : 0);
    return { points: Math.round(base * multiplier(combo)), combo: combo + 1 };
  }

  const MISS_POINTS = -25;

  function summarize(stats) {
    const pct = (n, of) => (of ? Math.round((100 * n) / of) : 0);
    const reaction = stats.hits ? Math.round(stats.reactionTotal / stats.hits) : null;
    const preaim = pct(stats.preaimed, stats.hits);
    const discipline = stats.friends ? 100 - pct(stats.friendsHit, stats.friends) : 100;
    const cleared = pct(stats.hits, stats.foes);
    let title = 'Rookie Lookout';
    if (cleared >= 85 && discipline === 100 && preaim >= 60) title = 'Gatekeeper';
    else if (cleared >= 60 && preaim >= 60) title = 'Anchor';
    else if (reaction !== null && reaction <= 380 && cleared >= 50) title = 'Quickdraw';
    else if (discipline === 100 && cleared >= 50) title = 'Cool Head';
    return { reaction, preaim, discipline, cleared, title };
  }

  const BLOCKED = new Set(['ASS', 'FAG', 'FUC', 'FUK', 'KKK', 'NIG', 'SEX', 'TIT', 'CUM', 'JIZ', 'KYS']);
  const isTag = (tag) => typeof tag === 'string' && /^[A-Z0-9]{3}$/.test(tag) && !BLOCKED.has(tag);

  // Highest first. On a tie, whoever got there first stays ahead.
  function addEntry(board, entry) {
    return [...board, entry]
      .sort((a, b) => b.score - a.score || a.at - b.at)
      .slice(0, BOARD_SIZE);
  }

  // Storage can hold anything after a crash or an older version, so check every row.
  function parseBoard(text) {
    let rows;
    try { rows = JSON.parse(text); } catch { return []; }
    if (!Array.isArray(rows)) return [];
    return rows
      .filter((r) => r && isTag(r.tag) && Number.isFinite(r.score) && Number.isFinite(r.at)
        && Array.isArray(r.pace) && r.pace.every(Number.isFinite))
      .reduce(addEntry, []);
  }

  // pace[i] is the leader's score after i seconds.
  function paceAt(pace, ms) {
    if (!pace || !pace.length) return null;
    return pace[Math.min(pace.length - 1, Math.max(0, Math.floor(ms / 1000)))];
  }

  return { ROUND_MS, GATES, BOARD_SIZE, MISS_POINTS, dayKey, buildSchedule, multiplier, scoreHit, summarize, isTag, addEntry, parseBoard, paceAt };
});
