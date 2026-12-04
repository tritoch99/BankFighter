// Tournament mode: players take turns on one computer, each fighting one match against a
// CPU on normal (MANAGER) difficulty. The top 5 scores (funded mortgage volume) are kept in
// this browser's localStorage; a qualifying player types their name onto the board.
const TOURNEY = { size: 5, cpuLevel: 1, nameMax: 12, key: 'bankfighter.tournament' };

const Tournament = {
  board: [],          // [{ name, score, ch, won }], best first
  last: -1,           // row just added (highlighted)
  missed: null,       // score of a player who didn't make the board
  clearArm: 0,        // frames left to confirm a board reset
  entry: null,        // { score, ch, won, name, t }

  load() {
    try { this.board = JSON.parse(localStorage.getItem(TOURNEY.key)) || []; } catch (e) { this.board = []; }
  },
  save() { localStorage.setItem(TOURNEY.key, JSON.stringify(this.board)); },
  qualifies(score) { return this.board.length < TOURNEY.size || score > this.board[TOURNEY.size - 1].score; },
  // rank the score would take (0-based); ties go below the existing entry
  rankOf(score) { const i = this.board.findIndex(e => score > e.score); return i < 0 ? this.board.length : i; },

  // from the title menu
  open(game) { this.load(); this.last = -1; this.missed = null; game.scene = 'board'; },

  // the match is over and the results screen was dismissed
  finishMatch(game) {
    const me = game.fighters[0], won = game.matchWinner() === me;
    const score = Math.round(me.cash);
    this.load();
    if (this.qualifies(score)) {
      this.entry = { score, ch: me.ch.id, team: me.ch.team, won, name: '', t: 0 };
      Input.typed = [];
      game.scene = 'entry';
      SFX.say('New high score! Enter your name.', 0.4, 1);
    } else {
      this.last = -1; this.missed = { score, ch: me.ch.id };
      game.scene = 'board';
    }
  },

  // ------------------------------------------------------------ board screen
  updateBoard(game) {
    if (this.clearArm > 0) this.clearArm--;
    if (Input.anyPressed(['Delete'])) {
      if (this.clearArm > 0) {
        this.board = []; this.save(); this.last = -1; this.missed = null; this.clearArm = 0;
        SFX.play('ko');
      } else { this.clearArm = 120; SFX.play('select'); }
      return;
    }
    const m = Input.menu('any');
    if (m.back) { game.tourney = false; game.scene = 'title'; SFX.play('select'); return; }
    if (m.ok) {                                         // next challenger
      SFX.play('confirm');
      game.tourney = true; game.mode = '1p';
      game.sel = { pick: [0, 0], done: [false, false], t: 0, cpuId: null };
      game.scene = 'select';
      SFX.say('Next challenger. Choose your champion');
    }
  },

  drawBoard(game, ctx) {
    Stage.draw(ctx, game);
    ctx.fillStyle = 'rgba(5,5,20,0.78)'; ctx.fillRect(0, 0, W, H);
    game.outlined(ctx, 'TOURNAMENT', W / 2, 46, 52, '#ffd84a');
    game.outlined(ctx, `TOP ${TOURNEY.size} HIGH SCORES  ·  ONE MATCH vs CPU (MANAGER)`, W / 2, 88, 16, '#8fd0ff', 'center', 'Arial');
    const cols = { rank: 105, name: 145, fighter: 400, result: 560, score: 862 };
    const hy = 128;
    for (const [k, label] of [['rank', '#'], ['name', 'NAME'], ['fighter', 'FIGHTER / TEAM'], ['result', 'RESULT'], ['score', 'FUNDED']]) {
      game.outlined(ctx, label, cols[k], hy, 14, '#aaa', k === 'score' ? 'right' : 'left', 'Arial');
    }
    for (let i = 0; i < TOURNEY.size; i++) {
      const e = this.board[i], y = 170 + i * 52;
      const hot = i === this.last && Math.floor(game.anim / 15) % 2 === 0;
      if (i === this.last) { ctx.fillStyle = 'rgba(255,216,74,0.16)'; ctx.fillRect(90, y - 22, 785, 44); }
      game.outlined(ctx, `${i + 1}`, cols.rank, y, 30, i === 0 ? '#ffd84a' : '#fff', 'left');
      if (!e) { game.outlined(ctx, '— — —', cols.name, y, 24, '#555', 'left'); continue; }
      const ch = CHARACTERS[e.ch];
      game.outlined(ctx, e.name, cols.name, y, 28, hot ? '#ff5af0' : '#fff', 'left', undefined, 245);
      const team = TEAMS[e.team || (ch && ch.team)];
      game.outlined(ctx, ch ? ch.name : '?', cols.fighter, y - 10, 18, ch ? ch.color : '#ccc', 'left', undefined, 150);
      if (team) game.outlined(ctx, team.name, cols.fighter, y + 12, 15, team.color, 'left', undefined, 150);
      game.outlined(ctx, e.won ? 'WON' : 'LOST', cols.result, y, 20, e.won ? '#7dff6b' : '#ff6a5a', 'left');
      game.outlined(ctx, fmtCash(e.score), cols.score, y, 22, '#ffd84a', 'right', '"Courier New", monospace', 230);
    }
    if (this.missed) {
      game.outlined(ctx, `YOUR SCORE ${fmtCash(this.missed.score)}  —  NOT IN THE TOP ${TOURNEY.size} THIS TIME`, W / 2, 445, 18, '#ffb0a8');
    }
    if (this.clearArm > 0) {
      game.outlined(ctx, 'PRESS DELETE AGAIN TO CLEAR THE BOARD', W / 2, 478, 20, '#ff5a4a');
    } else if (Math.floor(game.anim / 30) % 2) {
      game.outlined(ctx, 'PRESS ENTER: NEXT CHALLENGER', W / 2, 478, 22, '#fff');
    }
    game.outlined(ctx, 'ESC: back to title   ·   DELETE ×2: clear the board', W / 2, 515, 13, '#999', 'center', 'Arial');
  },

  // ------------------------------------------------------------ get-ready controls card
  // shown after the pick: single player, so only Player 1's keys, nice and big
  showControls(game, c1, c2) {
    this.vs = { c1, c2, t: 0 };
    game.scene = 'controls';
    SFX.say(`${CHARACTERS[c1].name.toLowerCase()} versus ${CHARACTERS[c2].name.toLowerCase()}`, 0.3, 1);
  },
  updateControls(game) {
    const v = this.vs; v.t++;
    const m = Input.menu('p1');
    if (v.t > 30 && (m.ok || Input.anyPressed(['Enter', 'Space']))) { SFX.play('confirm'); game.startMatch(v.c1, v.c2); }
  },
  drawControls(game, ctx) {
    const v = this.vs, a = CHARACTERS[v.c1], b = CHARACTERS[v.c2];
    Stage.draw(ctx, game);
    ctx.fillStyle = 'rgba(5,5,20,0.82)'; ctx.fillRect(0, 0, W, H);
    game.drawFrame(ctx, a.id, 'guard', 120, 470, 270);
    game.drawFrame(ctx, b.id, 'guard', 840, 470, 270, true);
    game.outlined(ctx, a.name, 120, 500, 22, a.color, 'center', undefined, 220);
    game.outlined(ctx, 'YOU', 120, 524, 16, '#3da5ff');
    game.outlined(ctx, b.name, 840, 500, 22, b.color, 'center', undefined, 220);
    game.outlined(ctx, 'CPU', 840, 524, 16, '#ff5a4a');
    game.outlined(ctx, 'GET READY!', W / 2, 44, 46, '#ffd84a');
    game.outlined(ctx, `${a.name}  vs  ${b.name}`, W / 2, 86, 20, '#fff', 'center', undefined, 460);
    const rows = [
      ['W A S D', 'move · jump · crouch'],
      ['F', 'punch'],
      ['G', 'kick'],
      ['H', `special: ${a.specialName}`],
      ['HOLD BACK', 'block (down-back for sweeps)'],
      ['MASH F G H', 'FINISH THEM at the end!'],
    ];
    rows.forEach(([key, what], i) => {
      const y = 140 + i * 50;
      game.outlined(ctx, key, W / 2 - 20, y, 32, '#ffd84a', 'right');
      game.outlined(ctx, what, W / 2 + 4, y, 24, '#fff', 'left', undefined, 250);
    });
    if (v.t > 30 && Math.floor(game.anim / 30) % 2) game.outlined(ctx, 'PRESS ENTER TO FIGHT', W / 2, 470, 26, '#7dff6b');
  },

  // ------------------------------------------------------------ name entry
  updateEntry(game) {
    const e = this.entry; e.t++;
    for (const k of Input.typed) {
      if (k === 'Enter') {
        if (!e.name.trim()) { SFX.play('block'); continue; }
        this.load();
        const rank = this.rankOf(e.score);
        this.board.splice(rank, 0, { name: e.name.trim(), score: e.score, ch: e.ch, team: e.team, won: e.won });
        this.board.length = Math.min(this.board.length, TOURNEY.size);
        this.save();
        this.last = rank; this.missed = null; this.entry = null;
        game.scene = 'board';
        SFX.play('kaching');
        return;
      }
      if (k === 'Backspace') { e.name = e.name.slice(0, -1); continue; }
      if (k.length === 1 && /[a-z0-9 .\-&']/i.test(k) && e.name.length < TOURNEY.nameMax) {
        if (k === ' ' && !e.name) continue;
        e.name += k.toUpperCase();
        SFX.play('select');
      }
    }
  },

  drawEntry(game, ctx) {
    const e = this.entry, ch = CHARACTERS[e.ch];
    Stage.draw(ctx, game);
    ctx.fillStyle = 'rgba(5,5,20,0.78)'; ctx.fillRect(0, 0, W, H);
    game.drawFrame(ctx, ch.id, e.won ? ch.pose.win : ch.pose.idle, 170, 500, 330);
    const rank = this.rankOf(e.score) + 1;
    game.outlined(ctx, `★ NEW #${rank} HIGH SCORE! ★`, 620, 70, 40, '#ff5af0');
    game.outlined(ctx, `${fmtCash(e.score)} FUNDED with ${ch.name}`, 620, 120, 22, '#ffd84a');
    game.outlined(ctx, 'ENTER YOUR NAME', 620, 200, 28, '#fff');
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.strokeStyle = '#ffd84a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(400, 230, 440, 70, 10); ctx.fill(); ctx.stroke();
    const cursor = Math.floor(game.anim / 20) % 2 && e.name.length < TOURNEY.nameMax ? '_' : ' ';
    game.outlined(ctx, e.name + cursor, 620, 266, 42, '#7dff6b', 'center', '"Courier New", monospace');
    game.outlined(ctx, `Type on the keyboard (up to ${TOURNEY.nameMax})  ·  BACKSPACE to fix  ·  ENTER to save`,
      620, 330, 15, '#bbb', 'center', 'Arial');
  },
};
