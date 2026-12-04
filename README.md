# Bank Fighter II: Mortgage Wars Edition

A browser fighting-game parody: competing bank mascots fight over **marketshare**.

Two teams, **Roy Bank** and **The Competition**. Against the CPU you can pick anyone and the
CPU takes a fighter from the other team; in 2-player mode Player 1 is Roy Bank and Player 2 is
The Competition.

- **Roy Bank:** Artie (Bowler Boomerang hat throw), Battle S (Pug Stampede: charges through on his armoured pug)
  and MS (Undercut: a rising uppercut that beats jump-ins)
- **The Competition:** Green Guy (Convenience Torpedo), CIBD Penguin (Frozen Rate Slide,
  a low belly slide that must be blocked crouching) and Scotta (Double-Claw Slash, a lunging swipe)

Once a match is decided it goes straight to **FINISH THEM**: the winner mashes punch / kick /
special to fill a gauge that drains on its own and fights back. About 3 presses a second does it, but it always takes at least 3 seconds,
with the loser shoving the gauge back near the top. Fill it for that fighter's finisher (Artie's hat
barrage, Battle S's repeated pug charges, MS's briefcase smash out of the arena, Green Guy's twister, Scotta's claw flurry, the Penguin's ice block); run out of time and the loser just tips
over. Then it's either *Competition Defeated* or *The Competition Wins*, plus *better luck next year*
if a player (not the CPU) lost.
The mash difficulty is tuned in `FINISH` at the top of `js/finisher.js`.

## Scoring

The score is the mortgage volume (dollars) your fighter funds:

- **Every clean hit** pays cash (blocked hits pay nothing); specials pay the most. In a combo each
  extra hit pays 50% more than the base (2nd hit 1.5x, 3rd 2x, ...).
- **Each quarter you win:** $250M closing bonus for a KO, $2.5M per second left on the clock,
  $5M per point of marketshare (health) you kept, and another $250M for a perfect quarter.
- **Winning the match:** $500M clean-sweep bonus for a 2-0 win, and $300M for completing
  FINISH THEM. The results screen lists the winner's match-end bonuses.

All of these are in `BONUS` at the top of `js/game.js`; per-move cash is in `MOVES` in
`js/characters.js`.

## Tournament

For a crowd taking turns on one computer: pick **TOURNAMENT** on the title screen. Each player
picks any champion, then an opponent from the other team (or RANDOM), sees a big Player 1
controls card, and plays one match (best of 3 quarters) against that CPU, always on MANAGER
(normal) difficulty. Their score is the mortgage volume they funded. If it beats the 5th-best
score, they type their name (keyboard, up to 12 characters) onto the leaderboard, which also
shows their fighter and team, and the lowest entry drops off; then the board shows, ready for
the next challenger.

- The board is saved in the browser (`localStorage`), so it survives reloads but belongs to
  that browser on that computer.
- Press **Delete twice** on the leaderboard to clear it for a new event.
- Quitting a match from the pause menu forfeits: no score is recorded.

## Run

Serve the folder over HTTP (browsers block some canvas features on `file://`):

```bash
python3 -m http.server 8765
```

Then open http://localhost:8765

## Controls

| Action  | Player 1 | Player 2 |
|---------|----------|----------|
| Move / jump / crouch | W A S D | Arrow keys |
| Punch   | F | J, `,` or Numpad 1 |
| Kick    | G | K, `.` or Numpad 2 |
| Special | H | L, `/` or Numpad 3 |

- **Block:** hold back (away from your opponent). Hold down-back to block sweeps. Jump attacks have to be blocked standing.
- **Rate Shock (dizzy):** take a quick flurry of hits and you're left dazed and defenceless for
  a couple of seconds; mash buttons to recover sooner. Tuned in `DIZZY` at the top of `js/fighter.js`.
- **Specials:** the special button, or ↓ ↘ → + punch.
- Esc / P pauses, M mutes, and the backtick key (`` ` ``) toggles the hitbox debug view.
- Gamepads work: pad 1 controls P1, pad 2 controls P2.

## Layout

- `mascots/sheets/`: the pixel-art sprite sheets the frames are cut from (`old/` holds the previous set).
  `knockdowns.png` holds Artie's and Green Guy's hit / falling / lying poses, and `gapfill.webp`
  the knocked-in-air, victory, dazed and Penguin hit poses (both cropped by hand in `extract.py`).
  `ms_sheet1-3.webp` are MS's poses and `scotta_sheet.webp` Scotta's, both cropped by box
  (`MS` / `SCOTTA` in `extract.py`)
- `assets/<character>/`: individual sprite frames (generated, don't hand-edit)
- `js/frames.js`: generated frame metadata (size, anchor, fist/foot tips)
- `js/characters.js`: which frame each move and state uses, move data, hit headlines
- `tools/extract.py`, `tools/post.py`: regenerate the frames from the sheets (see below)
- `tools/debug-harness.js`: console helpers for stepping frames and snapshotting moves
- `js/fighter.js`: fighter state machine, puppet rendering, hitboxes, hat projectile
- `js/game.js`: scenes, round flow, HUD, scoring
- `js/finisher.js`: the Finish Them mash gauge and each character's finisher
- `js/tournament.js`: Tournament mode leaderboard and name entry
- `js/ai.js`: CPU opponent
- `js/stage.js`: stage background
- `js/audio.js`: synthesized sound effects and speech-synth announcer

## Regenerating sprites

If you change a sprite sheet in `mascots/sheets/`, rebuild the frames from the project root:

```bash
python3 tools/extract.py && python3 tools/post.py
```

`extract.py` keys out the flat background and cuts each frame, naming them in reading
order (the frame list is at the top of the script, so keep the sheet layout the same).
`post.py` builds Artie's hat/no-hat variants, removes the dust from Green Guy's launch
frame, paints his chest logo out of every frame (boxes in `LOGO_BOXES`), and writes `js/frames.js`.
Needs Python 3 with Pillow, NumPy and SciPy.

## Adding a fighter

1. Draw a sheet like `mascots/sheets/penguin_sheet.webp` (poses facing right, flat background,
   same scale throughout) and add its frame list to `SHEETS` in `tools/extract.py`.
2. Rebuild the frames (above), then add an entry to `CHARACTERS` in `js/characters.js`:
   its `team` (`roy` or `comp`), which frame each state uses (`pose`), the attack frames
   (`moves`), and the special.
   A travelling special like the torpedo or belly slide is just a `dash` config, and an uppercut
   like MS's Undercut is a `rise` config.
3. Optionally add bad-news headlines for them in `HEADLINES`, and a finisher in `FINISHERS`
   in `js/finisher.js` (otherwise they get a generic knock-away).
