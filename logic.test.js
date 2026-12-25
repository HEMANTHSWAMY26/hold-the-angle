const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./logic.js');

test('every day gives a fair, playable and repeatable round', () => {
  for (let d = 0; d < 400; d++) {
    const day = L.dayKey(new Date(2027, 0, 1 + d));
    const events = L.buildSchedule(day);
    assert.deepEqual(events, L.buildSchedule(day));
    const foes = events.filter((e) => e.kind === 'foe').length;
    assert.ok(foes >= 25, `${day} has only ${foes} foes`);
    assert.ok(events.length - foes >= 2, `${day} has too few friends`);
    const lastHide = new Array(L.GATES).fill(-1);
    for (const e of events) {
      assert.ok(e.callAt >= 0 && e.callAt < e.showAt && e.showAt < e.hideAt && e.hideAt <= L.ROUND_MS);
      assert.ok(e.callAt > lastHide[e.gate], `${day} overlaps at gate ${e.gate}`);
      lastHide[e.gate] = e.hideAt;
    }
  }
  assert.notDeepEqual(L.buildSchedule('2027-01-01'), L.buildSchedule('2027-01-02'));
});

test('scoring rewards speed, pre-aim and streaks, and punishes friendly fire', () => {
  const foe = { kind: 'foe', reactionMs: 300, preaimed: false, combo: 0 };
  const plain = L.scoreHit(foe);
  assert.deepEqual(plain, { points: 175, combo: 1 });
  assert.equal(L.scoreHit({ ...foe, preaimed: true }).points, 225);
  assert.ok(L.scoreHit({ ...foe, combo: 5 }).points > plain.points);
  assert.equal(L.scoreHit({ ...foe, reactionMs: 5 }).points, L.scoreHit({ ...foe, reactionMs: 100 }).points);
  assert.equal(L.scoreHit({ ...foe, reactionMs: 1200 }).points, 100);
  assert.deepEqual(L.scoreHit({ ...foe, kind: 'friend', combo: 9 }), { points: -150, combo: 0 });
  assert.equal(L.multiplier(1000), 3);
});

test('summary handles a round with no shots', () => {
  const s = L.summarize({ hits: 0, foes: 30, friends: 5, friendsHit: 0, preaimed: 0, reactionTotal: 0 });
  assert.deepEqual(s, { reaction: null, preaim: 0, discipline: 100, cleared: 0, title: 'Rookie Lookout' });
});

test('board sorts, keeps ties in order and stays at ten rows', () => {
  let board = [];
  for (let i = 0; i < 15; i++) board = L.addEntry(board, { tag: 'AAA', score: i * 10, at: i, pace: [0] });
  assert.equal(board.length, 10);
  assert.equal(board[0].score, 140);
  board = L.addEntry(board, { tag: 'BBB', score: 140, at: 99, pace: [0] });
  assert.equal(board[1].tag, 'BBB');
});

test('damaged storage never breaks the board', () => {
  for (const bad of [null, '', '{', '{}', '[null,1]', '[{"tag":"<b>","score":1,"at":1,"pace":[]}]']) {
    assert.deepEqual(L.parseBoard(bad), []);
  }
  const good = [{ tag: 'C9X', score: 5, at: 1, pace: [0, 5] }];
  assert.deepEqual(L.parseBoard(JSON.stringify(good)), good);
});

test('tags and pace', () => {
  assert.ok(L.isTag('AB1'));
  assert.ok(!L.isTag('ab1') && !L.isTag('ABCD') && !L.isTag('KKK'));
  assert.equal(L.paceAt([0, 100, 300], 1999), 100);
  assert.equal(L.paceAt([0, 100, 300], 99999), 300);
  assert.equal(L.paceAt([], 10), null);
});
