# Bank Fighter II: Mortgage Wars Edition

A browser fighting-game parody: competing bank mascots fight over **marketshare**.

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
- **Specials:** the special button, or ↓ ↘ → + punch.
- Esc / P pauses, M mutes, and the backtick key (`` ` ``) toggles the hitbox debug view.
- Gamepads work: pad 1 controls P1, pad 2 controls P2.

## Layout

- `mascots/sheets/`: the pixel-art sprite sheets the frames are cut from (`old/` holds the previous set)
- `assets/arbie/`, `assets/green/`: individual sprite frames (generated, don't hand-edit)
- `js/frames.js`: generated frame metadata (size, anchor, fist/foot tips)
- `js/characters.js`: which frame each move and state uses, move data, hit headlines
- `tools/extract.py`, `tools/post.py`: regenerate the frames from the sheets (see below)
- `tools/debug-harness.js`: console helpers for stepping frames and snapshotting moves
- `js/fighter.js`: fighter state machine, puppet rendering, hitboxes, hat projectile
- `js/game.js`: scenes, round flow, HUD, scoring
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
`post.py` builds Arbie's hat/no-hat variants, removes the dust from Green Guy's launch
frame, finds his logo in each frame, and writes `js/frames.js`.
Needs Python 3 with Pillow, NumPy and SciPy.
