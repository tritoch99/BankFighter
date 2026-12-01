# Bank Fighter II: Hostile Takeover Edition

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

- `assets/`: background-removed mascot sprites (made from `mascots/`)
- `js/characters.js`: character rigging and frame data
- `js/fighter.js`: fighter state machine, puppet rendering, hitboxes, hat projectile
- `js/game.js`: scenes, round flow, HUD, scoring
- `js/ai.js`: CPU opponent
- `js/stage.js`: stage background
- `js/audio.js`: synthesized sound effects and speech-synth announcer
