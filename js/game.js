const W = 960, H = 540, RS = 2;   // logical size, render scale
const ASSETS = {};
const ROUNDS_TO_WIN = 2;
const ROUND_TIME = 99;
// Bonus money. Per quarter won: KO, time left, marketshare (health) kept, perfect.
// Per match: a 2-0 clean sweep, and completing FINISH THEM.
const BONUS = {
  ko: 250_000_000, perSecond: 2_500_000, perHealth: 5_000_000, perfect: 250_000_000,
  sweep: 500_000_000, finish: 300_000_000,
};

const fmtCash = n => '$' + Math.round(n).toLocaleString('en-US');
const fmtShort = n => n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(n % 1e6 ? 1 : 0) + 'M' : '$' + Math.round(n / 1e3) + 'K';

function circleRect(c, r) {
  const nx = clamp(c.x, r.x, r.x + r.w), ny = clamp(c.y, r.y, r.y + r.h);
  return (c.x - nx) ** 2 + (c.y - ny) ** 2 <= c.r * c.r;
}

const Game = {
  canvas: null, ctx: null,
  scene: 'loading', anim: 0, t: 0,
  mode: '1p', cpuLevel: 1, menuIdx: 0, tourney: false,
  fighters: null, cpus: [null, null], projectiles: [], particles: [],
  shakeAmt: 0, paused: false, debug: false,
  sel: null, phase: null, round: 1, timer: 0, tally: null, result: null,
  bigText: null,
  topEarner: Number(localStorage.getItem('bankfighter.top') || 0),

  // ------------------------------------------------------------ setup
  init() {
    this.canvas = document.getElementById('game');
    this.canvas.width = W * RS; this.canvas.height = H * RS;
    this.ctx = this.canvas.getContext('2d');
    const fit = () => {
      const s = Math.min(innerWidth / W, innerHeight / H);
      this.canvas.style.width = W * s + 'px'; this.canvas.style.height = H * s + 'px';
    };
    addEventListener('resize', fit); fit();
    Input.init();
    const jobs = [];
    for (const id of Object.keys(CHARACTERS)) {
      ASSETS[id] = {};
      for (const name of Object.keys(FRAMES[id])) {
        const img = new Image();
        jobs.push(new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; }));
        img.src = `assets/${id}/${name}.png`;
        ASSETS[id][name] = img;
      }
    }
    Promise.all(jobs).then(() => this.ready(), () => { this.scene = 'error'; });
    let last = performance.now(), acc = 0;
    const frame = now => {
      acc += Math.min(100, now - last); last = now;
      if (this.frozen) acc = 0;   // debug: freeze logic so frames can be stepped manually
      while (acc >= 1000 / 60) {
        Input.pollPads();
        this.update();
        Input.endFrame();
        acc -= 1000 / 60;
      }
      this.draw();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  },

  ready() {
    Stage.build(RS);
    this.scene = 'title';
  },

  drawFrame(ctx, id, name, x, y, height, flip = false, alt = false) {
    const F = FRAMES[id][name], img = ASSETS[id][name];
    const fs = CHARACTERS[id].frameScale, k = (fs && fs[name.replace('_nohat', '')]) || 1;
    const sc = height / FRAMES[id].guard.h * k, w = F.w * sc, h = F.h * sc;
    ctx.save(); ctx.translate(x, y); if (flip) ctx.scale(-1, 1);
    if (alt) ctx.filter = 'hue-rotate(150deg) saturate(1.3)';
    ctx.drawImage(img, -F.ax * sc, -h, w, h);
    if (flip && F.logo) {
      const [lx, ly, lw, lh] = F.logo;
      ctx.translate((lx + lw / 2 - F.ax) * sc, 0); ctx.scale(-1, 1);
      ctx.drawImage(img, lx, ly, lw, lh, -lw * sc / 2, -h + ly * sc, lw * sc, lh * sc);
    }
    ctx.restore();
  },

  opponentOf(f) { return this.fighters && (this.fighters[0] === f ? this.fighters[1] : this.fighters[0]); },
  volatility() { return Stage.excite > 0.6 ? 'EXTREME' : Stage.excite > 0.2 ? 'HIGH' : 'LOW'; },

  // ------------------------------------------------------------ update
  update() {
    this.anim++;
    if (Input.anyPressed(['KeyM'])) SFX.toggleMute();
    if (Input.anyPressed(['Backquote'])) this.debug = !this.debug;
    if (this.scene !== 'loading' && this.scene !== 'error') Stage.update(this);
    switch (this.scene) {
      case 'title': this.updateTitle(); break;
      case 'howto': if (Input.menu('any').ok || Input.menu('any').back) { this.scene = 'title'; SFX.play('select'); } break;
      case 'select': this.updateSelect(); break;
      case 'fight': this.updateFight(); break;
      case 'results': this.updateResults(); break;
      case 'board': Tournament.updateBoard(this); break;
      case 'entry': Tournament.updateEntry(this); break;
      case 'controls': Tournament.updateControls(this); break;
    }
  },

  updateTitle() {
    const m = Input.menu('any');
    const items = 5;   // 1P, 2P, TOURNAMENT, CPU level, HOW TO PLAY
    if (m.up) { this.menuIdx = (this.menuIdx + items - 1) % items; SFX.play('select'); }
    if (m.down) { this.menuIdx = (this.menuIdx + 1) % items; SFX.play('select'); }
    if (this.menuIdx === 3 && (m.left || m.right)) {
      this.cpuLevel = (this.cpuLevel + (m.right ? 1 : 2)) % 3; SFX.play('select');
    }
    if (m.ok) {
      SFX.play('confirm');
      if (this.menuIdx === 0 || this.menuIdx === 1) {
        this.mode = this.menuIdx === 0 ? '1p' : '2p'; this.tourney = false;
        this.sel = { pick: [0, 0], done: [false, false], t: 0, cpuId: null };
        this.scene = 'select';
        SFX.say('Choose your champion');
      } else if (this.menuIdx === 2) {
        Tournament.open(this);
      } else if (this.menuIdx === 3) {
        this.cpuLevel = (this.cpuLevel + 1) % 3;
      } else this.scene = 'howto';
    }
  },

  // 1 player: pick anyone, the CPU picks a rival from the other team.
  // 2 players: Player 1 picks from Roy Bank, Player 2 from The Competition.
  teamIds(team) { return Object.keys(CHARACTERS).filter(id => CHARACTERS[id].team === team); },
  rosterOrder() { return [...this.teamIds('roy'), ...this.teamIds('comp')]; },
  pickPool(side) {
    if (this.mode === '1p') return side === 0 ? this.rosterOrder() : [];
    return this.teamIds(side === 0 ? 'roy' : 'comp');
  },
  rivalsOf(id) { return this.teamIds(CHARACTERS[id].team === 'roy' ? 'comp' : 'roy'); },
  selected(side) {
    if (this.mode === '1p' && side === 1) return this.sel.cpuId;
    const pool = this.pickPool(side); return pool[this.sel.pick[side] % pool.length];
  },

  updateSelect() {
    const s = this.sel; s.t++;
    for (const p of [0, 1]) {
      if (this.mode === '1p' && p === 1) continue;
      const pool = this.pickPool(p);
      const m = Input.menu(this.mode === '1p' ? 'any' : p === 0 ? 'p1' : 'p2');
      if (p === 0 && m.back && !s.done[0]) { this.scene = this.tourney ? 'board' : 'title'; return; }
      if (p === 0 && this.tourney && s.done[0]) {       // tournament: then pick the opponent, or RANDOM
        const rivals = this.rivalsOf(this.selected(0)), n = rivals.length + 1;
        if (s.done[1]) { if (m.back) { s.done[1] = false; SFX.play('select'); } continue; }
        if (m.back) { s.done[0] = false; SFX.play('select'); continue; }
        if (m.left) { s.opp = (s.opp + n - 1) % n; SFX.play('select'); }
        if (m.right) { s.opp = (s.opp + 1) % n; SFX.play('select'); }
        if (m.ok) {
          s.oppRandom = s.opp === rivals.length;
          s.cpuId = s.oppRandom ? rivals[Math.floor(Math.random() * rivals.length)] : rivals[s.opp];
          s.done[1] = true; SFX.play('confirm');
          SFX.say(s.oppRandom ? `random opponent. ${CHARACTERS[s.cpuId].name.toLowerCase()}` : CHARACTERS[s.cpuId].name.toLowerCase());
        }
        continue;
      }
      if (s.done[p]) { if (m.back) { s.done[p] = false; if (this.mode === '1p') s.done[1] = false; SFX.play('select'); } continue; }
      if (m.left) { s.pick[p] = (s.pick[p] + pool.length - 1) % pool.length; SFX.play('select'); }
      if (m.right) { s.pick[p] = (s.pick[p] + 1) % pool.length; SFX.play('select'); }
      if (m.ok) {
        s.done[p] = true; SFX.play('confirm'); SFX.say(CHARACTERS[this.selected(p)].name.toLowerCase());
        if (this.tourney) s.opp = 0;             // next: choose the opponent
        else if (this.mode === '1p') {            // CPU takes someone from the other team
          const rivals = this.rivalsOf(this.selected(0));
          s.cpuId = rivals[Math.floor(Math.random() * rivals.length)];
          s.done[1] = true;
        }
      }
    }
    if (s.done[0] && s.done[1]) {
      s.go = (s.go || 0) + 1;
      if (s.go > 50) {
        if (this.tourney) Tournament.showControls(this, this.selected(0), this.selected(1));
        else this.startMatch(this.selected(0), this.selected(1));
      }
    } else s.go = 0;
  },

  startMatch(c1, c2) {
    this.fighters = [new Fighter(this, c1, 0, false), new Fighter(this, c2, 1, c1 === c2)];
    const level = this.tourney ? TOURNEY.cpuLevel : this.cpuLevel;   // tournaments are always on normal
    this.cpus = [null, this.mode === '1p' ? new CPU(this.fighters[1], this.fighters[0], level) : null];
    this.round = 1;
    this.scene = 'fight';
    this.startRound();
  },

  startRound() {
    for (const f of this.fighters) { f.reset(); f.combo = 0; }
    this.projectiles = []; this.particles = [];
    this.timer = ROUND_TIME * 60;
    this.phase = 'intro'; this.t = 0; this.tally = null; this.paused = false; this.matchPoint = false;
    const final = this.fighters[0].wins === ROUNDS_TO_WIN - 1 && this.fighters[1].wins === ROUNDS_TO_WIN - 1;
    const label = final ? 'FINAL QUARTER' : `QUARTER ${this.round}`;
    this.showBig(label, 80, '#ffffff');
    SFX.say(final ? 'Final quarter' : `Quarter ${this.round}`);
  },

  showBig(text, dur, color = '#ffd84a', sub = null) { this.bigText = { text, t: 0, dur, color, sub }; },

  updateFight() {
    const m = Input.menu('any');
    if (this.phase === 'fight' && (Input.anyPressed(['Escape', 'KeyP']) || Input.padPressed(0, 'start'))) {
      this.paused = !this.paused; SFX.play('select');
    }
    if (this.paused) {
      if (Input.anyPressed(['KeyQ', 'Backspace'])) {
        this.paused = false;
        if (this.tourney) { Tournament.missed = null; Tournament.last = -1; this.scene = 'board'; }   // forfeit: no score
        else this.scene = 'title';
      }
      return;
    }
    this.t++;
    if (this.bigText) { this.bigText.t++; if (this.bigText.t > this.bigText.dur) this.bigText = null; }
    const [a, b] = this.fighters;
    const none = { left: false, right: false, up: false, down: false, punch: false, kick: false, special: false };
    let inputs = [none, none];

    switch (this.phase) {
      case 'intro':
        if (this.t === 80) { this.showBig('EARN MARKETSHARE!', 60, '#ffd84a'); SFX.say('Earn marketshare!', 0.7, 1.05); SFX.play('bell'); }
        if (this.t >= 95) this.phase = 'fight';
        break;
      case 'fight':
        inputs = this.readInputs();
        if (--this.timer <= 0) this.endByTime();
        break;
      case 'ko': case 'timeup':
        if (this.t === 110 && !this.matchPoint) {
          for (const f of this.fighters) if (f === this.roundWinner && f.grounded && f.state !== 'ko') {
            f.state = 'win'; f.anim = 0; f.move = null;
          }
        }
        if (this.matchPoint) {
          // match decided: bank the round bonuses quietly and go straight to FINISH THEM
          if (this.t >= 75) {
            const w = this.roundWinner, l = this.opponentOf(w);
            const q = this.roundBonuses(w).reduce((s, [, amt]) => s + amt, 0);
            w.cash += q; w.bonusLog.push(['FINAL QUARTER', q]);
            w.wins++;
            if (l.wins === 0) { w.cash += BONUS.sweep; w.bonusLog.push(['CLEAN SWEEP', BONUS.sweep]); }
            Finisher.start(this, w, this.opponentOf(w));
          }
        } else if (this.t >= 170) this.beginTally();
        break;
      case 'tally': this.updateTally(m); break;
      case 'finish': Finisher.update(); break;
    }

    // slow-motion on KO
    const slow = this.phase === 'ko' && this.t < 60 && this.t % 3 !== 0;
    if (!slow) {
      a.update(inputs[0]); b.update(inputs[1]);
      if (this.phase !== 'finish') this.pushApart();
      for (const p of this.projectiles) p.update();
      this.projectiles = this.projectiles.filter(p => !p.dead);
      a.pose = a.computePose(); b.pose = b.computePose();
      if (this.phase === 'fight' || this.phase === 'ko') this.resolveHits();
      for (const f of this.fighters) f.hpLag = f.hpLag > f.hp ? Math.max(f.hp, f.hpLag - 0.35) : f.hp;
    }
    this.updateParticles();
    this.shakeAmt *= 0.85;
  },

  readInputs() {
    const res = [];
    for (const i of [0, 1]) {
      if (this.cpus[i]) { res.push(this.cpus[i].input(this)); continue; }
      if (this.mode === '1p') res.push(Input.read(['p1', 'p2'], 0));
      else res.push(Input.read([i === 0 ? 'p1' : 'p2'], i));
    }
    return res;
  },

  pushApart() {
    const [a, b] = this.fighters;
    const skip = f => f.state === 'knockdown' || f.state === 'ko';
    if (skip(a) || skip(b)) return;
    if (Math.abs(a.y - b.y) > 110) return;
    const min = a.ch.push + b.ch.push;
    const dx = b.x - a.x;
    if (Math.abs(dx) < min) {
      const dir = dx === 0 ? (a.facing > 0 ? 1 : -1) : Math.sign(dx);
      const over = min - Math.abs(dx);
      a.x -= dir * over / 2; b.x += dir * over / 2;
      // wall resolution
      for (const [f, o] of [[a, b], [b, a]]) {
        if (f.x < STAGE_L) { o.x += STAGE_L - f.x; f.x = STAGE_L; }
        if (f.x > STAGE_R) { o.x -= f.x - STAGE_R; f.x = STAGE_R; }
      }
    }
  },

  resolveHits() {
    const [a, b] = this.fighters;
    const hits = [];
    for (const [A, D] of [[a, b], [b, a]]) {
      const hbs = A.hitboxes(); if (!hbs.length) continue;
      const hr = D.hurtbox(); if (!hr) continue;
      const hb = hbs.find(h => circleRect(h, hr));
      if (hb) hits.push([A, D, A.moveData(), hb]);
    }
    for (const [A, D, m, hb] of hits) this.applyHit(A, D, m, null, hb);
    for (const p of this.projectiles) {
      if (!p.canHit()) continue;
      const D = this.opponentOf(p.owner), hr = D.hurtbox();
      const hb = p.hitbox();
      if (hr && circleRect(hb, hr)) this.applyHit(p.owner, D, MOVES.hat, p, hb);
    }
  },

  applyHit(A, D, m, proj, hb) {
    if (proj) { proj.hitDone = true; proj.returning = true; } else A.hitDone = true;
    const dir = proj ? (Math.sign(proj.vx) || A.facing) : (Math.sign(D.x - A.x) || A.facing);
    const hr = D.hurtbox() || { x: D.x - 30, y: D.y - 160, w: 60, h: 160 };
    const cx = clamp(hb.x, hr.x, hr.x + hr.w), cy = clamp(hb.y, hr.y, hr.y + hr.h);
    const lvlOK = m.level === 'mid' || (m.level === 'low' && D.input.down) || (m.level === 'high' && !D.input.down);
    const facingThreat = D.facing === -dir;
    const blocked = D.canBlock() && D.holdBack && lvlOK && facingThreat;
    const atWall = D.x <= STAGE_L + 4 || D.x >= STAGE_R - 4;

    if (blocked) {
      D.takeHit(dir, m, true);
      if (m.chip) D.hp = Math.max(0, D.hp - m.chip);
      this.spark(cx, cy, 'block');
      SFX.play('block');
      D.hitstop = 5; if (!proj) A.hitstop = 5;
      this.popup(cx, cy - 30, 'DECLINED', '#8fc7ff', 18);
      if (A.state === 'special' && A.ch.dash) { A.dashBounce(); A.vx = -6 * A.facing; }
      else if (atWall && !proj) A.vx = -dir * m.push * 0.6;
      if (D.hp <= 0) { D.knockdown(dir, true); this.onKO(A, D); }
      return;
    }

    const comboing = D.state === 'hitstun' || (D.state === 'knockdown' && D.kd === 'fall');
    A.combo = comboing ? A.combo + 1 : 1;
    const dmg = m.dmg * Math.pow(0.85, A.combo - 1);
    D.hp = Math.max(0, D.hp - dmg);
    const cash = m.cash * (1 + 0.5 * (A.combo - 1));
    A.cash += cash;
    D.takeHit(dir, m, false);
    if (atWall && !proj && A.grounded) A.vx = -dir * m.push * 0.7;
    const hs = m.special ? 13 : m.dmg >= 8 ? 9 : 7;
    D.hitstop = hs; if (!proj) A.hitstop = hs;
    this.shake(m.special ? 9 : m.dmg >= 8 ? 5 : 3);
    this.spark(cx, cy, m.special ? 'big' : 'hit');
    this.coins(cx, cy, m.special ? 10 : Math.ceil(m.dmg / 2), dir);
    SFX.play(m.special ? 'special' : m.dmg >= 8 ? 'heavy' : 'light');
    if (m.special) setTimeout(() => SFX.play('coin'), 80);
    this.popup(cx, cy - 34, '+' + fmtShort(cash), '#ffd84a', m.special ? 30 : 22);
    if (A.combo >= 2) {
      const words = ['', '', 'RATE LOCK', 'REFI WAVE', 'BIDDING WAR', 'HOUSING BOOM', 'MARKET LEADER'];
      this.popup(A.side === 0 ? 170 : 790, 140, `${A.combo} HIT ${words[Math.min(A.combo, 6)]}!`, A.ch.color, 26, 70);
    }
    if (D.hp > 0 && (m.special || m.knockdown || m.dmg >= 8 || A.combo >= 3)) this.headlines(A, D);
    if (A.state === 'special' && A.ch.dash) A.dashBounce();
    Stage.excite = Math.min(1, Stage.excite + (m.special ? 0.8 : 0.3));
    if (D.hp <= 0) this.onKO(A, D);
  },

  // newsy popups: good news over the attacker, bad news over the victim
  headlines(A, D) {
    if (this.anim - (this.lastHeadline || -999) < 50) return;
    if (Math.random() > HEADLINES.chance) return;
    this.lastHeadline = this.anim;
    const pick = a => a[Math.floor(Math.random() * a.length)];
    // stagger them: good news high over the attacker, bad news lower over the victim
    const dir = Math.sign(D.x - A.x) || 1;
    const cx = x => clamp(x, 140, W - 140);
    this.popup(cx(A.x - dir * 40), A.y - A.H - 70, pick(HEADLINES.goodBy[A.ch.id] || HEADLINES.good), '#7dff6b', 20, 75);
    const bad = [...HEADLINES.badAll, ...(HEADLINES.bad[D.ch.id] || [])];
    this.popup(cx(D.x + dir * 40), D.y - D.H - 25, pick(bad), '#ff6a5a', 20, 75);
  },

  onKO(A, D) {
    if (this.phase !== 'fight') return;
    this.phase = 'ko'; this.t = 0;
    this.roundWinner = A; this.roundReason = 'ko';
    const other = this.opponentOf(D);
    if (other.hp <= 0) this.roundWinner = null; // double KO
    this.matchPoint = this.decidesMatch(this.roundWinner);
    if (this.matchPoint) {
      SFX.say(`${A.ch.name.toLowerCase()}!`, 0.5, 0.9);   // straight on to FINISH THEM, no victory banner
    } else if (this.roundWinner) {
      this.showBig(`${A.ch.name} WINS QUARTER`, 140, A.ch.color, `${D.ch.name}: QUARTER LOST`);
      SFX.say(`${A.ch.name.toLowerCase()} wins quarter!`, 0.5, 0.9);
    } else {
      this.showBig('QUARTER LOST', 140, '#ff4a3d', 'BOTH BANKERS WENT UNDER');
      SFX.say('Quarter lost!', 0.5, 0.9);
    }
    this.popup(D.x, D.y - D.H - 20, 'QUARTER LOST', '#ff5a4a', 26, 120);
    SFX.play('ko');
    this.shake(14);
    Stage.excite = 1;
  },

  endByTime() {
    const [a, b] = this.fighters;
    this.phase = 'timeup'; this.t = 0; this.roundReason = 'time';
    this.roundWinner = a.hp > b.hp ? a : b.hp > a.hp ? b : null;
    this.matchPoint = this.decidesMatch(this.roundWinner);
    this.showBig('QUARTER CLOSED', this.matchPoint ? 60 : 140, '#ffffff',
      this.matchPoint ? null : this.roundWinner ? `${this.roundWinner.ch.name} WINS QUARTER` : 'FLAT QUARTER — NO WINNER');
    SFX.play('bell');
    SFX.say('Quarter closed');
  },

  decidesMatch(w) {
    return !!w && (w.wins + 1 >= ROUNDS_TO_WIN || this.round >= 5);
  },

  roundBonuses(w) {
    const items = [];
    if (!w) return items;
    if (this.roundReason === 'ko') items.push(['CLOSING BONUS', BONUS.ko]);
    items.push(['EARLY CLOSE BONUS', Math.ceil(this.timer / 60) * BONUS.perSecond]);
    const kept = Math.round(clamp(w.hp, 0, 100));
    if (kept > 0) items.push([`MARKETSHARE KEPT ${kept}%`, kept * BONUS.perHealth]);
    if (w.hp >= 100) items.push(['PERFECT QUARTER', BONUS.perfect]);
    return items;
  },

  beginTally() {
    const w = this.roundWinner;
    const items = this.roundBonuses(w);
    if (w) w.wins++;
    this.phase = 'tally'; this.t = 0;
    this.tally = { items, idx: 0, shown: 0, counting: 0, winner: w };
    if (w && w.hp >= 100) SFX.say('Perfect quarter!');
  },

  updateTally(m) {
    const tl = this.tally;
    if (tl.idx < tl.items.length) {
      const [, amt] = tl.items[tl.idx];
      const step = Math.max(1_000_000, Math.round(amt / 40));
      const inc = Math.min(step, amt - tl.counting);
      tl.counting += inc; tl.winner.cash += inc;
      if (this.t % 4 === 0) SFX.play('coin');
      if (tl.counting >= amt || m.ok) {
        tl.winner.cash += amt - tl.counting;
        tl.idx++; tl.counting = 0;
        SFX.play('kaching');
      }
      this.t = Math.min(this.t, 1);
      return;
    }
    if (this.t > 120 || (m.ok && this.t > 20)) {
      const [a, b] = this.fighters;
      const maxed = a.wins >= ROUNDS_TO_WIN || b.wins >= ROUNDS_TO_WIN || this.round >= 5;
      if (maxed) { const w = this.matchWinner(); Finisher.start(this, w, this.opponentOf(w)); }
      else { this.round++; this.startRound(); }
    }
  },

  // was this fighter played by a person (not the CPU)?
  isHuman(f) { return !this.cpus[f.side]; },

  matchWinner() {
    const [a, b] = this.fighters;
    return a.wins > b.wins ? a : b.wins > a.wins ? b : a.cash >= b.cash ? a : b;
  },

  endMatch() {
    const [a, b] = this.fighters;
    const w = this.matchWinner();
    const l = this.opponentOf(w);
    const best = Math.max(a.cash, b.cash);
    const record = best > this.topEarner;
    if (record) { this.topEarner = best; localStorage.setItem('bankfighter.top', String(best)); }
    this.result = { w, l, quote: w.ch.quotes[Math.floor(Math.random() * w.ch.quotes.length)], record, t: 0 };
    this.scene = 'results';
    SFX.play('kaching');
    SFX.say(`${w.ch.name.toLowerCase()} wins. ${this.result.quote}`, 0.6, 0.95);
  },

  updateResults() {
    this.result.t++;
    const m = Input.menu('any');
    if (this.result.t > 60 && m.ok) {
      SFX.play('confirm'); if (window.speechSynthesis) speechSynthesis.cancel();
      if (this.tourney) Tournament.finishMatch(this); else this.scene = 'title';
    }
  },

  // ------------------------------------------------------------ fx
  shake(n) { this.shakeAmt = Math.max(this.shakeAmt, n); },
  spark(x, y, kind) {
    const n = kind === 'big' ? 22 : kind === 'block' ? 8 : 12;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 3 + Math.random() * (kind === 'big' ? 9 : 6);
      this.particles.push({ type: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 14, max: 14,
        color: kind === 'block' ? '#9fd4ff' : Math.random() < 0.5 ? '#fff6a0' : '#ffb020' });
    }
    this.particles.push({ type: 'ring', x, y, life: 12, max: 12, r: kind === 'big' ? 70 : 40, color: kind === 'block' ? '#7fbfff' : '#ffffff' });
  },
  coins(x, y, n, dir) {
    for (let i = 0; i < n; i++) {
      this.particles.push({ type: 'coin', x, y, vx: dir * (1 + Math.random() * 5) + (Math.random() - 0.5) * 3,
        vy: -5 - Math.random() * 6, life: 60, max: 60, spin: Math.random() * 6, bill: Math.random() < 0.4 });
    }
  },
  popup(x, y, text, color, size = 22, life = 50) {
    this.particles.push({ type: 'text', x, y, vy: -1.1, text, color, size, life, max: life });
  },
  flashText(text, f) { this.popup(f.x, f.y - f.H - 30, text, f.ch.color, 24, 60); },
  dust(x, y, n = 5) {
    for (let i = 0; i < n; i++) this.particles.push({ type: 'dust', x: x + (Math.random() - 0.5) * 40, y: y - 4,
      vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 1.5, life: 24, max: 24, r: 6 + Math.random() * 8 });
  },
  trail(f) {
    for (let i = 0; i < 2; i++) this.particles.push({ type: 'line', x: f.x - f.facing * (40 + Math.random() * 80),
      y: f.y - 20 - Math.random() * 90, vx: -f.facing * 6, vy: 0, life: 12, max: 12, len: 30 + Math.random() * 40,
      color: f.alt ? '#d68cff' : f.ch.trailColor });
  },
  updateParticles() {
    for (const p of this.particles) {
      p.life--;
      if (p.vx != null) p.x += p.vx;
      if (p.vy != null) p.y += p.vy;
      if (p.type === 'spark') { p.vx *= 0.88; p.vy *= 0.88; }
      if (p.type === 'coin') { p.vy += 0.35; p.spin += 0.3; if (p.y > GROUND + 10) { p.y = GROUND + 10; p.vy *= -0.4; p.vx *= 0.7; } }
      if (p.type === 'dust') { p.vx *= 0.92; }
    }
    this.particles = this.particles.filter(p => p.life > 0);
  },

  // ------------------------------------------------------------ draw
  draw() {
    const ctx = this.ctx;
    ctx.setTransform(RS, 0, 0, RS, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    if (this.scene === 'loading' || this.scene === 'error') {
      ctx.fillStyle = '#fff'; ctx.font = '20px Arial'; ctx.textAlign = 'center';
      ctx.fillText(this.scene === 'error' ? 'Could not load mascot images (assets/). Serve this folder over http.' : 'Opening markets…', W / 2, H / 2);
      return;
    }
    switch (this.scene) {
      case 'title': this.drawTitle(ctx); break;
      case 'howto': this.drawHowTo(ctx); break;
      case 'select': this.drawSelect(ctx); break;
      case 'fight': this.drawFight(ctx); break;
      case 'results': this.drawResults(ctx); break;
      case 'board': Tournament.drawBoard(this, ctx); break;
      case 'entry': Tournament.drawEntry(this, ctx); break;
      case 'controls': Tournament.drawControls(this, ctx); break;
    }
    if (SFX.muted) { ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = '12px Arial'; ctx.textAlign = 'right'; ctx.fillText('MUTED (M)', W - 8, H - 8); }
  },

  drawFight(ctx) {
    ctx.save();
    if (this.shakeAmt > 0.5) ctx.translate((Math.random() - 0.5) * this.shakeAmt, (Math.random() - 0.5) * this.shakeAmt);
    Stage.draw(ctx, this);
    // draw the attacker on top
    const order = [...this.fighters].sort((p, q) => (p.state === 'attack' || p.state === 'special' ? 1 : 0) - (q.state === 'attack' || q.state === 'special' ? 1 : 0));
    for (const f of order) f.draw(ctx);
    for (const p of this.projectiles) p.draw(ctx);
    if (this.phase === 'finish') Finisher.drawFront(ctx);
    this.drawParticles(ctx);
    if (this.debug) this.drawDebug(ctx);
    ctx.restore();
    this.drawHUD(ctx);
    if (this.bigText) this.drawBigText(ctx);
    if (this.phase === 'tally') this.drawTally(ctx);
    if (this.phase === 'finish') Finisher.drawUI(ctx);
    if (this.paused) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 0, W, H);
      this.outlined(ctx, 'RATES FROZEN', W / 2, H / 2 - 10, 56, '#ffd84a');
      this.outlined(ctx, 'ESC / P to resume  ·  Q to quit to title', W / 2, H / 2 + 36, 18, '#fff');
    }
  },

  drawDebug(ctx) {
    for (const f of this.fighters) {
      const h = f.hurtbox();
      if (h) { ctx.strokeStyle = '#0f0'; ctx.strokeRect(h.x, h.y, h.w, h.h); }
      for (const c of f.hitboxes()) { ctx.strokeStyle = '#f00'; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.stroke(); }
    }
    for (const p of this.projectiles) { const c = p.hitbox(); ctx.strokeStyle = '#f0f'; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.stroke(); }
  },

  drawParticles(ctx) {
    for (const p of this.particles) {
      const k = p.life / p.max;
      ctx.globalAlpha = Math.min(1, k * 1.6);
      switch (p.type) {
        case 'spark':
          ctx.strokeStyle = p.color; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 2.5, p.y - p.vy * 2.5); ctx.stroke(); break;
        case 'ring':
          ctx.strokeStyle = p.color; ctx.lineWidth = 4 * k;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 - k * 0.7), 0, Math.PI * 2); ctx.stroke(); break;
        case 'coin':
          ctx.save(); ctx.translate(p.x, p.y);
          if (p.bill) {
            ctx.rotate(p.spin * 0.3); ctx.scale(1, Math.cos(p.spin));
            ctx.fillStyle = '#6fbf5a'; ctx.fillRect(-11, -5, 22, 10);
            ctx.strokeStyle = '#2d6a24'; ctx.lineWidth = 1; ctx.strokeRect(-11, -5, 22, 10);
            ctx.fillStyle = '#2d6a24'; ctx.font = 'bold 8px Arial'; ctx.textAlign = 'center'; ctx.fillText('$', 0, 3);
          } else {
            ctx.scale(Math.cos(p.spin), 1);
            ctx.fillStyle = '#ffd23a'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#b07d10'; ctx.lineWidth = 1.5; ctx.stroke();
            ctx.fillStyle = '#b07d10'; ctx.font = 'bold 8px Arial'; ctx.textAlign = 'center'; ctx.fillText('$', 0, 3);
          }
          ctx.restore(); break;
        case 'text': {
          // keep popups fully on screen
          const size = p.size * (1 + Math.max(0, (k - 0.85)) * 3);
          ctx.font = `${size}px Impact, "Arial Black", sans-serif`;
          const half = ctx.measureText(p.text).width / 2 + 8;
          this.outlined(ctx, p.text, clamp(p.x, half, W - half), clamp(p.y, size, H - size), size, p.color); break;
        }
        case 'dust':
          ctx.fillStyle = 'rgba(200,190,180,0.5)';
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1.5 - k), 0, Math.PI * 2); ctx.fill(); break;
        case 'line':
          ctx.strokeStyle = p.color; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.sign(p.vx) * p.len, p.y); ctx.stroke(); break;
      }
    }
    ctx.globalAlpha = 1;
  },

  outlined(ctx, text, x, y, size, fill, align = 'center', font = 'Impact, "Arial Black", sans-serif', maxW = 0) {
    ctx.font = `${size}px ${font}`;
    if (maxW) {                                       // shrink to fit a column
      const tw = ctx.measureText(text).width;
      if (tw > maxW) { size *= maxW / tw; ctx.font = `${size}px ${font}`; }
    }
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#000'; ctx.lineWidth = Math.max(3, size / 7);
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill; ctx.fillText(text, x, y);
  },

  drawHUD(ctx) {
    const [a, b] = this.fighters;
    const barW = 360, barH = 24, y = 36;
    const drawBar = (f, x, flip) => {
      // frame
      ctx.fillStyle = '#111'; ctx.fillRect(x - 3, y - 3, barW + 6, barH + 6);
      ctx.fillStyle = '#3a0a0a'; ctx.fillRect(x, y, barW, barH);
      const lag = barW * f.hpLag / 100, cur = barW * f.hp / 100;
      ctx.fillStyle = '#ff3030';
      ctx.fillRect(flip ? x + barW - lag : x, y, lag, barH);
      const pct = f.hp / 100;
      const g = ctx.createLinearGradient(0, y, 0, y + barH);
      const c1 = pct > 0.5 ? '#7dff6b' : pct > 0.25 ? '#ffe04a' : '#ff7a2a';
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, c1); g.addColorStop(1, pct > 0.5 ? '#2c9a2a' : pct > 0.25 ? '#c59a10' : '#b03a10');
      ctx.fillStyle = g;
      ctx.fillRect(flip ? x + barW - cur : x, y, cur, barH);
      // stock-chart squiggle overlay
      ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i <= 36; i++) { const px = x + i * barW / 36; ctx.lineTo(px, y + barH / 2 + Math.sin(i * 1.7 + this.anim * 0.05) * 5); }
      ctx.stroke();
      ctx.font = 'bold 13px Arial'; ctx.textBaseline = 'middle';
      ctx.textAlign = flip ? 'right' : 'left';
      ctx.fillStyle = '#000'; ctx.fillText(`MARKETSHARE ${f.hp.toFixed(1)}%`, flip ? x + barW - 7 : x + 7, y + barH / 2 + 1);
      ctx.fillStyle = '#fff'; ctx.fillText(`MARKETSHARE ${f.hp.toFixed(1)}%`, flip ? x + barW - 8 : x + 8, y + barH / 2);
      // portrait
      const px = flip ? x + barW + 8 : x - 58, py = y - 10;
      ctx.fillStyle = '#111'; ctx.fillRect(px - 2, py - 2, 54, 54);
      ctx.fillStyle = f.ch.color; ctx.fillRect(px, py, 50, 50);
      ctx.save(); ctx.beginPath(); ctx.rect(px, py, 50, 50); ctx.clip();
      if (f.alt) ctx.filter = 'hue-rotate(150deg) saturate(1.3)';
      const [pf, sx, sy, sw, sh] = f.ch.portrait, pimg = ASSETS[f.ch.id][pf];
      if (flip) { ctx.translate(px + 50, py); ctx.scale(-1, 1); ctx.drawImage(pimg, sx, sy, sw, sh, 0, 0, 50, 50 * sh / sw); }
      else ctx.drawImage(pimg, sx, sy, sw, sh, px, py, 50, 50 * sh / sw);
      ctx.restore();
      // name + wins
      this.outlined(ctx, f.ch.name, flip ? x + barW : x, y + barH + 16, 20, '#fff', flip ? 'right' : 'left');
      const team = TEAMS[f.ch.team];
      this.outlined(ctx, team.name, flip ? x + barW : x, y + barH + 34, 12, team.color, flip ? 'right' : 'left', 'Arial');
      ctx.font = '20px Impact, "Arial Black", sans-serif';
      const nameW = ctx.measureText(f.ch.name).width;
      for (let i = 0; i < f.wins; i++) {
        const off = nameW + 20 + i * 22;            // round-win coins sit just past the name
        const cx = flip ? x + barW - off : x + off;
        ctx.fillStyle = '#ffd23a'; ctx.beginPath(); ctx.arc(cx, y + barH + 16, 8, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#7a5200'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#7a5200'; ctx.font = 'bold 11px Arial'; ctx.textAlign = 'center'; ctx.fillText('$', cx, y + barH + 17);
      }
      // cash
      const who = f.side === 0 ? '1P' : this.mode === '1p' ? 'CPU' : '2P';
      this.outlined(ctx, `${who}  ${fmtCash(f.cash)}`, flip ? x + barW : x, y - 16, 17, f.side === 0 ? '#8fd0ff' : '#ff9f8f', flip ? 'right' : 'left', '"Courier New", monospace');
    };
    drawBar(a, 66, false);
    drawBar(b, W - 66 - barW, true);
    // timer
    const secs = Math.ceil(this.timer / 60);
    ctx.fillStyle = '#111'; ctx.fillRect(W / 2 - 34, y - 14, 68, 54);
    ctx.fillStyle = '#20202c'; ctx.fillRect(W / 2 - 31, y - 11, 62, 48);
    ctx.fillStyle = '#9aa'; ctx.font = 'bold 9px Arial'; ctx.textAlign = 'center'; ctx.fillText('FISCAL QTR', W / 2, y - 2);
    this.outlined(ctx, String(secs).padStart(2, '0'), W / 2, y + 20, 34, secs <= 10 ? '#ff5a4a' : '#ffd84a');
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.font = '10px Arial'; ctx.textAlign = 'center';
    ctx.fillText(`HIGH SCORE ${fmtCash(this.topEarner)}`, W / 2, 12);
  },

  drawBigText(ctx) {
    const b = this.bigText;
    const k = Math.min(1, b.t / 10);
    const out = Math.max(0, (b.t - (b.dur - 10)) / 10);
    const scale = (0.4 + 0.6 * k) * (1 + out * 0.3);
    ctx.save();
    ctx.globalAlpha = 1 - out;
    ctx.translate(W / 2, H / 2 - 40);
    ctx.scale(scale, scale);
    const g = ctx.createLinearGradient(0, -40, 0, 40);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, b.color); g.addColorStop(1, '#a05a00');
    ctx.font = '78px Impact, "Arial Black", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const fit = Math.min(1, 900 / ctx.measureText(b.text).width);
    if (fit < 1) ctx.scale(fit, fit);
    ctx.strokeStyle = '#000'; ctx.lineWidth = 12; ctx.strokeText(b.text, 0, 0);
    ctx.fillStyle = g; ctx.fillText(b.text, 0, 0);
    if (b.sub) this.outlined(ctx, b.sub, 0, 56, 26, '#fff');
    ctx.restore();
  },

  drawTally(ctx) {
    const tl = this.tally;
    ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(W / 2 - 280, 150, 560, 210);
    ctx.strokeStyle = '#ffd84a'; ctx.lineWidth = 2; ctx.strokeRect(W / 2 - 280, 150, 560, 210);
    if (!tl.winner) {
      this.outlined(ctx, 'NO MORTGAGES FUNDED', W / 2, 250, 36, '#fff');
      return;
    }
    this.outlined(ctx, `${tl.winner.ch.name} WINS QUARTER`, W / 2, 180, 30, tl.winner.ch.color);
    tl.items.forEach(([label, amt], i) => {
      if (i > tl.idx) return;
      const yy = 225 + i * 36;
      const val = i < tl.idx ? amt : tl.counting;
      this.outlined(ctx, label, W / 2 - 250, yy, 24, '#fff', 'left');
      this.outlined(ctx, fmtCash(val), W / 2 + 250, yy, 24, '#ffd84a', 'right', '"Courier New", monospace');
    });
    if (tl.idx >= tl.items.length) {
      this.outlined(ctx, `TOTAL FUNDED ${fmtCash(tl.winner.cash)}`, W / 2, 340, 22, '#7dff6b');
    }
  },

  drawTitle(ctx) {
    Stage.draw(ctx, this);
    ctx.fillStyle = 'rgba(5,5,20,0.55)'; ctx.fillRect(0, 0, W, H);
    // mascots
    this.drawFrame(ctx, 'ms', 'guard', 60, 498 + Math.sin(this.anim * 0.05 + 3) * 3, 265);
    this.drawFrame(ctx, 'arbie', 'guard', 150, 505 + Math.sin(this.anim * 0.05) * 3, 320);
    this.drawFrame(ctx, 'battles', 'guard', 258, 512 + Math.sin(this.anim * 0.05 + 1) * 3, 240);
    this.drawFrame(ctx, 'green', 'guard', 790, 505 + Math.sin(this.anim * 0.05 + 2) * 3, 280, true);
    this.drawFrame(ctx, 'penguin', 'guard', 680, 512 + Math.sin(this.anim * 0.05 + 4) * 3, 225, true);
    this.drawFrame(ctx, 'scotta', 'guard', 900, 510 + Math.sin(this.anim * 0.05 + 5) * 3, 250, true);
    // title
    ctx.save();
    ctx.translate(W / 2, 120);
    ctx.rotate(-0.04);
    const g = ctx.createLinearGradient(0, -50, 0, 50);
    g.addColorStop(0, '#fff7c0'); g.addColorStop(0.45, '#ffc21a'); g.addColorStop(0.55, '#e07a00'); g.addColorStop(1, '#ffdc5a');
    ctx.font = '96px Impact, "Arial Black", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#000'; ctx.lineWidth = 16; ctx.strokeText('BANK FIGHTER', 0, 0);
    ctx.strokeStyle = '#8a1010'; ctx.lineWidth = 7; ctx.strokeText('BANK FIGHTER', 0, 0);
    ctx.fillStyle = g; ctx.fillText('BANK FIGHTER', 0, 0);
    ctx.restore();
    this.outlined(ctx, 'II: MORTGAGE WARS EDITION', W / 2, 190, 26, '#ff5a4a');
    const items = ['1 PLAYER  vs  CPU', '2 PLAYERS  VERSUS', 'TOURNAMENT', `CPU: ${['INTERN', 'MANAGER', 'CEO'][this.cpuLevel]}  ◀ ▶`, 'HOW TO PLAY'];
    items.forEach((t, i) => {
      const sel = i === this.menuIdx;
      const yy = 262 + i * 38;
      if (sel) {
        ctx.fillStyle = 'rgba(255,216,74,0.18)'; ctx.fillRect(W / 2 - 170, yy - 18, 340, 36);
        this.outlined(ctx, '$', W / 2 - 150 + Math.sin(this.anim * 0.2) * 3, yy, 28, '#7dff6b');
      }
      this.outlined(ctx, t, W / 2, yy, sel ? 28 : 24, sel ? '#ffd84a' : '#ddd');
    });
    if (Math.floor(this.anim / 30) % 2) this.outlined(ctx, 'PRESS ENTER', W / 2, 468, 20, '#fff');
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.font = '11px Arial'; ctx.textAlign = 'center';
    ctx.fillText('A parody. Not affiliated with, endorsed by, or insured by any actual bank.   M = mute', W / 2, 525);
  },

  drawHowTo(ctx) {
    Stage.draw(ctx, this);
    ctx.fillStyle = 'rgba(5,5,20,0.82)'; ctx.fillRect(0, 0, W, H);
    this.outlined(ctx, 'HOW TO EARN MARKETSHARE', W / 2, 50, 40, '#ffd84a');
    const col = (x, title, rows) => {
      this.outlined(ctx, title, x, 105, 24, '#8fd0ff');
      rows.forEach(([k, v], i) => {
        this.outlined(ctx, k, x - 20, 145 + i * 30, 17, '#ffd84a', 'right', 'Arial');
        this.outlined(ctx, v, x - 5, 145 + i * 30, 17, '#fff', 'left', 'Arial');
      });
    };
    col(250, 'PLAYER 1', [['W A S D', 'move / jump / crouch'], ['F', 'punch'], ['G', 'kick'], ['H', 'special']]);
    col(720, 'PLAYER 2', [['ARROWS', 'move / jump / crouch'], ['J  or  ,  or Num1', 'punch'], ['K  or  .  or Num2', 'kick'], ['L  or  /  or Num3', 'special']]);
    const tips = [
      'BLOCK: hold BACK (away from your rival). Hold DOWN-BACK to block sweeps.',
      'Jump-ins must be blocked standing. Sweeps (down + kick) must be blocked crouching.',
      'Specials also come out with ↓ ↘ → + punch.  Jump + punch/kick for air attacks.',
      'ARTIE — Bowler Boomerang: throws his hat, which flies back to his head.',
      'GREEN GUY — Convenience Torpedo: head-first rocket. Ducks under hats!',
      'CIBD PENGUIN — Frozen Rate Slide: low belly slide. Block it crouching!',
      'BATTLE S — Pug Stampede: rides his armoured pug straight through you.',
      'MS — Undercut: a rising uppercut that swats jump-ins out of the sky.',
      'SCOTTA — Double-Claw Slash: a lunging two-pawed swipe.',
      'Win the match and it\'s FINISH THEM: mash punch / kick / special to fill the gauge!',
      'Take a flurry of hits and you\'re hit with RATE SHOCK (dizzy): mash buttons to shake it off!',
      'Combos pay more. Bonuses: KO, time left, marketshare kept, 2-0 sweep, Finish Them. Esc = pause.',
    ];
    tips.forEach((t, i) => this.outlined(ctx, t, W / 2, 274 + i * 19.5, 14, '#ddd', 'center', 'Arial'));
    this.outlined(ctx, 'PRESS ENTER', W / 2, 527, 18, '#ffd84a');
  },

  drawSelect(ctx) {
    Stage.draw(ctx, this);
    ctx.fillStyle = 'rgba(5,5,20,0.7)'; ctx.fillRect(0, 0, W, H);
    const s = this.sel;
    const oppStage = this.tourney && s.done[0] && !s.done[1];
    const rivals = this.tourney && s.done[0] ? this.rivalsOf(this.selected(0)) : null;
    this.outlined(ctx, oppStage ? 'SELECT YOUR OPPONENT' : 'SELECT YOUR CHAMPION', W / 2, 34, 38, oppStage ? '#ff5a4a' : '#ffd84a');
    if (this.tourney) this.outlined(ctx, 'TOURNAMENT · CPU: MANAGER', W - 10, 14, 13, '#ff5af0', 'right');
    const sides = [this.teamIds('roy'), this.teamIds('comp')];
    const all = this.rosterOrder();
    const n = all.length, gap = Math.min(300, 900 / n), w = gap - 30, h = 310, y = 92;
    const xOf = i => W / 2 + (i - (n - 1) / 2) * gap;
    // team banners over each side's panels
    [0, 1].forEach(side => {
      const ids = sides[side], team = TEAMS[side === 0 ? 'roy' : 'comp'];
      const i0 = side === 0 ? 0 : sides[0].length, i1 = i0 + ids.length - 1;
      const x0 = xOf(i0) - w / 2, x1 = xOf(i1) + w / 2;
      ctx.fillStyle = team.color; ctx.globalAlpha = 0.85; ctx.fillRect(x0, y - 26, x1 - x0, 20); ctx.globalAlpha = 1;
      this.outlined(ctx, team.name, (x0 + x1) / 2, y - 16, 16, '#fff');
    });
    const cursors = [0, 1].map(p => ({ p, id: (p === 0 || this.mode === '2p' || s.done[1]) ? this.selected(p)
      : oppStage && s.opp < rivals.length ? rivals[s.opp] : null }));
    all.forEach((id, i) => {
      const ch = CHARACTERS[id], right = ch.team === 'comp', x = xOf(i);
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, ch.color); g.addColorStop(1, '#0a0a14');
      ctx.fillStyle = g; ctx.globalAlpha = 0.5; ctx.fillRect(x - w / 2, y, w, h); ctx.globalAlpha = 1;
      const bob = Math.sin(this.anim * 0.06 + i) * 3;
      const on = cursors.filter(c => c.id === id);
      const fr = on.some(c => s.done[c.p]) ? ch.pose.win : 'guard';
      this.drawFrame(ctx, id, fr, x + (right ? 15 : -15), y + 295 + bob, Math.min(250, w), right);
      this.outlined(ctx, ch.name, x, y + h + 20, Math.min(26, w / 9), '#fff');
      this.outlined(ctx, ch.bank, x, y + h + 44, 14, ch.color, 'center', undefined, gap - 8);
      this.outlined(ctx, `SPECIAL: ${ch.specialName}`, x, y + h + 64, 12, '#ddd', 'center', 'Arial', gap - 8);
      for (const c of on) {
        const col = c.p === 0 ? '#3da5ff' : '#ff5a4a', inset = c.p === 0 ? 0 : 8;
        ctx.strokeStyle = col; ctx.lineWidth = s.done[c.p] ? 6 : 3 + Math.sin(this.anim * 0.25) * 2;
        ctx.strokeRect(x - w / 2 + inset, y + inset, w - inset * 2, h - inset * 2);
        const label = c.p === 0 ? '1P' : this.mode === '1p' ? 'CPU' : '2P';
        this.outlined(ctx, label + (s.done[c.p] ? ' ✓' : ''), c.p === 0 ? x - w / 2 + 30 : x + w / 2 - 34, y + 22 + inset, 22, col);
      }
    });
    if (rivals) {                                       // RANDOM opponent button under the rival team
      const i0 = all.indexOf(rivals[0]), i1 = all.indexOf(rivals[rivals.length - 1]);
      const x0 = xOf(i0) - w / 2, x1 = xOf(i1) + w / 2, ry = 478;
      const on = s.done[1] ? s.oppRandom : s.opp === rivals.length;
      ctx.fillStyle = on ? 'rgba(255,90,74,0.35)' : 'rgba(255,255,255,0.08)'; ctx.fillRect(x0, ry, x1 - x0, 30);
      if (on) { ctx.strokeStyle = '#ff5a4a'; ctx.lineWidth = s.done[1] ? 4 : 2 + Math.sin(this.anim * 0.25) * 1.5; ctx.strokeRect(x0, ry, x1 - x0, 30); }
      this.outlined(ctx, s.done[1] && s.oppRandom ? `RANDOM: ${CHARACTERS[s.cpuId].name}` : '?  RANDOM OPPONENT  ?', (x0 + x1) / 2, ry + 15, 18, on ? '#fff' : '#aaa');
    }
    const hint = oppStage ? 'A/D or ←/→ to choose your opponent · F or ENTER to confirm · ESC to go back'
      : this.mode === '1p' ? 'A/D or ←/→ to choose · F or ENTER to confirm' : 'P1: A/D + F    ·    P2: ←/→ + J (or Num1)';
    this.outlined(ctx, hint, W / 2, 528, 15, '#bbb', 'center', 'Arial');
  },

  drawResults(ctx) {
    const r = this.result;
    Stage.draw(ctx, this);
    ctx.fillStyle = 'rgba(5,5,20,0.72)'; ctx.fillRect(0, 0, W, H);
    const ch = r.w.ch;
    const hop = ch.pose.win === ch.pose.jump ? Math.abs(Math.sin(r.t * 0.08)) * 14 : 0;
    this.drawFrame(ctx, ch.id, ch.pose.win, 200, 500 - hop, 340, false, r.w.alt);
    const roy = ch.team === 'roy', humanLost = this.isHuman(r.l);
    this.outlined(ctx, roy ? 'COMPETITION DEFEATED' : 'THE COMPETITION WINS', 640, 40, 28, this.isHuman(r.w) ? '#7dff6b' : '#ff5a4a');
    this.outlined(ctx, `${ch.name} WINS!`, 640, 88, 56, '#ffd84a');
    // "better luck next year" only when a player (not the CPU) lost
    this.outlined(ctx, humanLost ? 'BETTER LUCK NEXT YEAR' : `${r.l.ch.name}: ${r.w.wins} QUARTER${r.w.wins === 1 ? '' : 'S'} LOST`,
                  640, 132, 22, humanLost ? '#ffb0a8' : '#ff5a4a');
    // speech bubble
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(420, 165, 440, 80, 14); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(430, 225); ctx.lineTo(370, 250); ctx.lineTo(450, 240); ctx.fill();
    ctx.fillStyle = '#111'; ctx.font = 'italic bold 17px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    this.wrap(ctx, `“${r.quote}”`, 640, 205, 410, 22);
    const [a, b] = this.fighters;
    const row = (f, yy) => {
      const who = f.side === 0 ? '1P' : this.mode === '1p' ? 'CPU' : '2P';
      this.outlined(ctx, `${who} ${f.ch.name}`, 450, yy, 24, f === r.w ? '#7dff6b' : '#ccc', 'left');
      this.outlined(ctx, fmtCash(f.cash), 860, yy, 24, '#ffd84a', 'right', '"Courier New", monospace');
    };
    this.outlined(ctx, 'FUNDED MORTGAGE VOLUME', 640, 286, 22, '#8fd0ff');
    row(a, 322); row(b, 356);
    // the winner's end-of-match bonuses (banked without a tally screen)
    r.w.bonusLog.forEach(([k, v], i) => {
      const yy = 386 + i * 21;
      this.outlined(ctx, `+ ${k}`, 470, yy, 17, '#7dff6b', 'left');
      this.outlined(ctx, fmtCash(v), 860, yy, 17, '#7dff6b', 'right', '"Courier New", monospace');
    });
    if (r.record) this.outlined(ctx, '★ NEW HIGH SCORE! ★', 640, 460, 24, '#ff5af0');
    if (r.t > 60 && Math.floor(this.anim / 30) % 2) this.outlined(ctx, 'PRESS ENTER', 640, 496, 20, '#fff');
  },

  wrap(ctx, text, x, y, maxW, lh) {
    const words = text.split(' '); const lines = []; let line = '';
    for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
    lines.push(line);
    lines.forEach((l, i) => ctx.fillText(l, x, y + (i - (lines.length - 1) / 2) * lh));
  },
};

window.addEventListener('load', () => Game.init());
