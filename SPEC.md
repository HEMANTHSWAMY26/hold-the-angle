# Hold the Angle: screen spec

A 45-second booth game that trains crosshair placement: listen to the callout, aim at the gate before anything appears, then decide in a split second whether to shoot.

## Files

- `logic.js` holds all rules and is finished. Use it through the global `Logic`. Do not copy or change its rules.
- `index.html`, `style.css`, `game.js` are to be written. Plain browser JavaScript, classic scripts (`<script src>`), no modules, no libraries, no network requests, no external fonts or images. It must also work when `index.html` is opened from disk.

## Screens (one page, one `<canvas>` for play, HTML overlays for the rest)

1. **attract**: title "HOLD THE ANGLE", three short how-to lines with drawn icons (gate glows: aim there / red triangle drone: shoot / blue round courier: hold fire), today's top 5, big "PLAY" button. Slow background animation.
2. **countdown**: 3, 2, 1 over the arena.
3. **play**: see below.
4. **result**: score, title and the numbers from `Logic.summarize`, plus rank today. If the score is above 0 and enters the top 10, ask for a 3 character tag using on-screen up/down buttons per character, also typable, then Save. Buttons: "PLAY AGAIN" and "DONE". Returns to attract after 25 s without input. If the tag is still being entered at that moment, save nothing.
5. **board**: opened with `index.html#board`, meant for a second monitor. Full-screen top 10 for today with the day shown, updating live by the `storage` event and a check every 2 s. No buttons.

## Play

- Arena: a sky fort at dusk, five gates (index 0 to 4, labelled A to E) at different heights and distances across the screen. All art is drawn with canvas shapes. Nothing may resemble a real game's characters, maps or logos, and no company logos.
- `Logic.buildSchedule(Logic.dayKey(new Date()))` gives the events. From `callAt` to `showAt` the gate glows and its letter pulses, with a short tone. It must not show whether a foe or friend is coming. From `showAt` to `hideAt` the target is visible in the gate.
- Foe: red triangle-shaped drone with one eye. Friend: blue round courier with a white ring. Shape as well as colour must tell them apart.
- Shooting is one press (`pointerdown`, primary button only). The hit area is the whole gate opening. The system cursor is replaced by a drawn crosshair during play.
- At the first frame at or after `showAt`, record whether the pointer is inside that gate: that is `preaimed`.
- Pressing on a visible target calls `Logic.scoreHit` with `reactionMs` = event time minus `showAt`, and removes the target. Pressing anywhere else adds `Logic.MISS_POINTS` and resets the streak, except with touch on a gate that is glowing, which only moves the aim. A foe that leaves without being hit resets the streak. A friend that leaves is fine. Score never goes below 0.
- Use one clock: `performance.now()` minus round start, and `event.timeStamp` for presses. Never count frames.
- HUD: time left, score, streak and multiplier, and "vs #1" showing the difference to `Logic.paceAt(leader.pace, ms)` when a leader exists.
- Record the score at every whole second into `pace` (index 0 is 0, so 46 values).
- Feedback: burst and floating points on hit, shake on friendly fire. With `prefers-reduced-motion`, no shake and no flashes.
- If the page is hidden during countdown or play, cancel the round and go to attract.

## Storage

`localStorage` key `hold-the-angle:` + day. Read with `Logic.parseBoard`, write `JSON.stringify(Logic.addEntry(board, { tag, score, at: Date.now(), pace }))`. Read again right before writing. If storage throws, keep the board in memory and carry on.

## Booth use

- No memory growth over many rounds: one animation loop, one audio context, listeners added once.
- Sound is made with Web Audio, created on the first press. `M` toggles mute.
- Ctrl+Shift+Delete on attract asks with `confirm` and clears today's board.
- Fits any size from 1024x600 to 4K, sharp on high-density screens, and still playable at 390 px wide.
- Buttons are real `<button>` elements with visible focus. Text contrast at least 4.5:1.

## Test hook

`window.__game` exposes a read-only getter object: `screen`, `score`, `ms`, `events` (with a `state` of `waiting`, `called`, `visible`, `hit` or `gone`), and `gateRect(i)` in CSS pixels.
