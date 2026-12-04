// "FINISH THEM!" — after the match is decided, the winner mashes punch/kick/special to
// fill a gauge that drains on its own and periodically fights back. Fill it and the
// winner's finisher plays; run out of time and the loser just tips over.

const FINISH = {
  startFill: 55,      // % of the gauge already filled when mashing starts
  perPress: 10,       // % added per punch / kick / special press
  drainPresses: 2,    // the gauge drains as fast as 2 presses per second would fill it
  minSeconds: 3,      // it can't be finished sooner than this, however fast they mash
  seconds: 8,         // time allowed to fill the gauge
  surgeMult: 1.25,     // while the loser fights back, the drain is this much faster
  surgeLen: 20,       // length of each fight-back surge, in frames
  // (the money for completing it is BONUS.finish in game.js)
  shoveMin: 6,        // near the top, the loser occasionally shoves the gauge back by
  shoveMax: 12,       //   this many % in one go
  shoveRate: 0.007,   // chance per frame of a shove while the gauge is near the top
  cpuRate: 9,         // presses per second when the CPU is the one finishing
};

const Finisher = {
  start(game, w, l) {
    Object.assign(this, {
      game, w, l, phase: 'intro', t: 0, fill: FINISH.startFill, fx: [], surge: 0, nextSurge: 70,
      pump: 0, shove: 0, flying: null, ice: null, wind: null, spin: 0, slideBlock: 0, routine: null,
    });
    game.phase = 'finish'; game.projectiles = [];
    const dir = w.x <= l.x ? 1 : -1;
    this.dir = dir;
    for (const f of [w, l]) {
      Object.assign(f, { state: 'script', vx: 0, vy: 0, y: GROUND, move: null, kd: null, invuln: 0, hatOut: false, hitstop: 0 });
    }
    w.x = W / 2 - dir * 150; l.x = W / 2 + dir * 150;
    w.facing = dir; l.facing = -dir;
    this.idleWinner(); this.daze();
    this.human = !game.cpus[w.side];
    game.showBig('FINISH THEM!', 80, '#ff3b2f', this.human ? 'MASH PUNCH · KICK · SPECIAL!' : null);
    SFX.say('Finish them!', 0.4, 0.85);
    SFX.play('bell');
  },

  go(phase) { this.phase = phase; this.t = 0; },
  hitFrame(f) { return f.ch.pose.hit !== f.ch.pose.idle ? f.ch.pose.hit : f.ch.pose.idle; },
  idleWinner() { const w = this.w; w.scriptPose = { frame: w.ch.pose.idle, dy: Math.sin(w.anim * 0.08) * 1.5 }; },
  winPose() {
    const w = this.w, hop = w.ch.pose.win === w.ch.pose.jump;   // drawn victory poses stand still
    w.scriptPose = { frame: w.ch.pose.win, dy: hop ? -Math.abs(Math.sin(w.anim * 0.12)) * 16 : 0 };
  },
  // the loser wobbles on the spot; leans back further as the gauge fills
  daze(lean = 0) {
    const l = this.l, P = l.ch.pose, drawn = P.hit !== P.idle;
    if (P.dazed) l.scriptPose = { frame: P.dazed, tilt: Math.sin(l.anim * 0.07) * 0.06 - lean * 0.6, pc: l.H * 0.1 };
    else l.scriptPose = { frame: this.hitFrame(l), tilt: Math.sin(l.anim * 0.08) * 0.08 - lean - (drawn ? 0 : 0.12) };
  },

  update() {
    const g = this.game;
    this.t++;
    this.fx = this.fx.filter(e => e.update(this) !== false);
    if (this.flying) this.updateFlying();
    switch (this.phase) {
      case 'intro':
        this.daze(); this.idleWinner();
        if (this.t >= 70) this.go('mash');
        break;
      case 'mash': this.updateMash(); break;
      case 'perform':
        if (this.routine(this, this.t)) this.go('outcome');
        break;
      case 'fail': {
        const l = this.l;
        if (this.t === 1) {
          l.knockdown(this.dir, true);      // ...and they simply tip over
          l.vx = this.dir * 0.5; l.vy = -2;
          g.popup(l.x, l.y - l.H - 40, '...THEY JUST TIPPED OVER', '#dddddd', 22, 110);
          SFX.play('land');
        }
        if (this.t < 40) this.idleWinner(); else this.winPose();
        if (this.t > 110) this.go('outcome');
        break;
      }
      case 'outcome':
        if (this.t === 1) this.announce();
        this.winPose();
        if (this.t > 200) g.endMatch();
        break;
    }
  },

  updateMash() {
    const g = this.game, w = this.w, l = this.l;
    let n = 0;
    if (this.human) {
      const inp = g.readInputs()[w.side];
      n = (inp.punch ? 1 : 0) + (inp.kick ? 1 : 0) + (inp.special ? 1 : 0);
    } else if (Math.random() < FINISH.cpuRate / 60) n = 1;
    if (n) {
      this.fill += n * FINISH.perPress;
      this.pump = 6;
      l.flash = 3;
      g.spark(l.x - this.dir * 30, l.y - l.H * (0.45 + Math.random() * 0.25), 'hit');
      SFX.play('light');
    }
    // the loser fights back in bursts
    if (--this.nextSurge <= 0) {
      this.surge = FINISH.surgeLen; this.nextSurge = 70 + Math.random() * 60;
      SFX.play('block');
    }
    const drain = FINISH.drainPresses * FINISH.perPress / 60 * (this.surge > 0 ? FINISH.surgeMult : 1);
    if (this.surge > 0) this.surge--;
    this.fill -= drain;

    // suspense: the gauge can't top out before minSeconds. It's held just under a ceiling
    // that rises with time, and close to the top the loser shoves it back now and then,
    // so even fast mashers feel like they're only just winning.
    const minF = FINISH.minSeconds * 60;
    if (this.t < minF) {
      const ceiling = 70 + 26 * (this.t / minF) + Math.sin(this.t * 0.2) * 2;
      if (this.fill > ceiling) this.fill = ceiling - Math.random() * 1.5;
    }
    if (this.fill > 84 && this.t > 40 && Math.random() < (this.t < minF ? FINISH.shoveRate : FINISH.shoveRate / 3)) {
      this.fill -= FINISH.shoveMin + Math.random() * (FINISH.shoveMax - FINISH.shoveMin);
      this.shove = 14;
      l.x += this.dir * -6; g.shake(4); SFX.play('heavy');
      g.popup(l.x, l.y - l.H - 30, ['NOT YET!', 'COUNTER-OFFER!', 'APPEALING!', 'RATE MATCH!'][Math.floor(Math.random() * 4)], '#ff7a6a', 20, 40);
    }
    if (this.shove > 0) this.shove--;
    this.fill = clamp(this.fill, 0, 100.5);

    if (this.pump > 0) { this.pump--; w.scriptPose = { frame: w.ch.moves.punch }; }
    else this.idleWinner();
    this.daze(this.surge > 0 || this.shove > 0 ? -0.12 : this.fill / 100 * 0.22);

    if (this.fill >= 100 && this.t >= minF) {
      this.routine = FINISHERS[w.ch.id] || FINISHERS.generic;
      this.go('perform');
      w.cash += BONUS.finish; w.bonusLog.push(['FINISH THEM', BONUS.finish]);
      g.popup(W / 2, 120, `FINISH BONUS +${fmtShort(BONUS.finish)}`, '#7dff6b', 30, 100);
      SFX.play('kaching');
      g.shake(8); SFX.play('special');
    } else if (this.t >= FINISH.seconds * 60) {
      this.go('fail');
    }
  },

  announce() {
    const g = this.game, roy = this.w.ch.team === 'roy';
    const humanLost = g.isHuman(this.l), humanWon = g.isHuman(this.w);
    const head = roy ? 'COMPETITION DEFEATED' : 'THE COMPETITION WINS';
    // "better luck next year" only when a player (not the CPU) lost
    const sub = humanLost ? 'BETTER LUCK NEXT YEAR' : roy ? `${TEAMS.roy.name} WINS THE YEAR` : `${this.w.ch.name} TAKES THE YEAR`;
    g.showBig(head, 200, humanWon ? '#ffd84a' : '#ff5a4a', sub);
    SFX.say((roy ? 'Competition defeated!' : 'The competition wins!') + (humanLost ? ' Better luck next year.' : ''), 0.5, 0.9);
    SFX.play(humanWon ? 'kaching' : 'ko');
    Stage.excite = 1;
  },

  // ---------------------------------------------------------------- helpers for routines
  hitLoser(push = 5, big = false) {
    const g = this.game, l = this.l, d = this.dir;
    l.flash = 6; l.x += d * push;
    l.scriptPose = { frame: this.hitFrame(l), tilt: l.ch.pose.hit !== l.ch.pose.idle ? -0.08 : -0.25 };
    g.spark(l.x - d * 20, l.y - l.H * (0.3 + Math.random() * 0.45), big ? 'big' : 'hit');
    g.coins(l.x, l.y - l.H * 0.6, big ? 10 : 3, d);
    SFX.play(big ? 'special' : 'light');
    g.shake(big ? 9 : 3);
    Stage.excite = Math.min(1, Stage.excite + 0.2);
  },
  launch(vx, vy, spin, grav = 0.45) { this.flying = { f: this.l, vx, vy, spin, grav, tilt: 0 }; },
  updateFlying() {
    const fl = this.flying, f = fl.f;
    f.x += fl.vx; f.y += fl.vy; fl.vy += fl.grav; fl.tilt += fl.spin;
    f.scriptPose = { frame: f.ch.pose.fall, tilt: fl.tilt, pc: f.H * 0.5 };
    if (f.y > GROUND + 400 || f.y < -600 || f.x < -400 || f.x > W + 400) this.flying = null;
  },
  throwHat(big) {
    const w = this.w, l = this.l, d = this.dir;
    this.fx.push(new FinisherHat(w.x + d * 80, w.y - w.H * 0.62,
      l.x - d * 10, l.y - l.H * (0.25 + Math.random() * 0.55), big, w));
    SFX.play('hatThrow');
  },

  // ---------------------------------------------------------------- drawing
  drawFront(ctx) {
    const l = this.l;
    if (this.wind) this.drawWind(ctx);
    for (const e of this.fx) e.draw(ctx);
    if (this.ice && this.ice.a > 0) this.drawIce(ctx);
    // dizzy stars over the loser's head while they wait to be finished
    if ((this.phase === 'intro' || this.phase === 'mash') && !l.ch.pose.dazed) {   // dazed poses have their own
      const hx = l.x, hy = l.y - l.H * 1.02;
      for (let i = 0; i < 3; i++) {
        const a = l.anim * 0.12 + i * Math.PI * 2 / 3;
        this.star(ctx, hx + Math.cos(a) * 34, hy + Math.sin(a) * 9, 7, '#ffe14a');
      }
    }
  },

  star(ctx, x, y, r, color) {
    ctx.save(); ctx.translate(x, y); ctx.fillStyle = color; ctx.strokeStyle = '#7a5200'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? r * 0.45 : r, a = -Math.PI / 2 + i * Math.PI / 5;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  },

  drawWind(ctx) {
    const wd = this.wind;
    ctx.save();
    ctx.globalAlpha = 0.75 * wd.a;
    for (let i = 0; i < 9; i++) {
      const y = GROUND - 10 - i * 30, r = 34 + i * 13, wob = Math.sin(wd.ang * 0.7 + i) * 10;
      ctx.strokeStyle = i % 2 ? 'rgba(210,255,200,0.9)' : 'rgba(130,230,120,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(wd.x + wob, y, r, 9 + i, 0, wd.ang + i, wd.ang + i + Math.PI * 1.5);
      ctx.stroke();
    }
    // flying bills caught in the twister
    for (let i = 0; i < 6; i++) {
      const a = wd.ang * 1.3 + i * 1.05, y = GROUND - 40 - ((i * 47 + this.t * 3) % 230);
      const r = 40 + (GROUND - y) * 0.45;
      ctx.save(); ctx.translate(wd.x + Math.cos(a) * r, y + Math.sin(a) * 8); ctx.rotate(a);
      ctx.fillStyle = '#6fbf5a'; ctx.fillRect(-9, -4, 18, 8);
      ctx.fillStyle = '#2d6a24'; ctx.font = 'bold 7px Arial'; ctx.textAlign = 'center'; ctx.fillText('$', 0, 3);
      ctx.restore();
    }
    ctx.restore();
  },

  drawIce(ctx) {
    const l = this.l, a = this.ice.a;
    const w = l.ch.hurtW * 1.55, h = l.H * 1.08, x = l.x - w / 2, y = l.y + 4 - h;
    ctx.save();
    ctx.globalAlpha = a;
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, 'rgba(220,245,255,0.55)'); g.addColorStop(1, 'rgba(120,190,255,0.45)');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {          // glints
      const gx = x + 12 + i * w / 4;
      ctx.beginPath(); ctx.moveTo(gx, y + 10 + i * 8); ctx.lineTo(gx + 22, y + 40 + i * 8); ctx.stroke();
    }
    ctx.restore();
  },

  drawUI(ctx) {
    const g = this.game, w = this.w, l = this.l;
    if (!((this.phase === 'intro' && this.t > 30) || this.phase === 'mash')) return;
    const gw = 520, gh = 26, sh = this.surge > 0 ? (Math.random() - 0.5) * 6 : 0;
    const gx = W / 2 - gw / 2 + sh, gy = 150;
    g.outlined(ctx, 'CLOSE THE DEAL!', W / 2, gy - 22, 22, '#ffd84a');
    ctx.fillStyle = '#111'; ctx.fillRect(gx - 4, gy - 4, gw + 8, gh + 8);
    ctx.fillStyle = TEAMS[l.ch.team].color; ctx.globalAlpha = 0.55; ctx.fillRect(gx, gy, gw, gh); ctx.globalAlpha = 1;
    const fw = gw * this.fill / 100;
    const grd = ctx.createLinearGradient(0, gy, 0, gy + gh);
    grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.3, w.ch.color); grd.addColorStop(1, '#10204a');
    ctx.fillStyle = grd;
    if (w.side === 0) ctx.fillRect(gx, gy, fw, gh); else ctx.fillRect(gx + gw - fw, gy, fw, gh);
    g.outlined(ctx, w.ch.name, w.side === 0 ? gx : gx + gw, gy + gh + 16, 15, '#fff', w.side === 0 ? 'left' : 'right');
    g.outlined(ctx, l.ch.name, w.side === 0 ? gx + gw : gx, gy + gh + 16, 15, '#ffb0a8', w.side === 0 ? 'right' : 'left');
    if (this.phase === 'mash') {
      const secs = Math.max(0, FINISH.seconds - this.t / 60);
      g.outlined(ctx, secs.toFixed(1) + 's', W / 2, gy + gh + 16, 16, secs < 2 ? '#ff5a4a' : '#fff');
      if (this.surge > 0 && Math.floor(this.t / 4) % 2) g.outlined(ctx, 'FIGHTING BACK!', W / 2, gy + gh / 2, 20, '#ff4a3d');
      if (this.human) {
        const keys = w.side === 0 ? 'F · G · H' : 'J · K · L';
        g.outlined(ctx, `MASH ${keys}!`, W / 2, gy + gh + 40, 18, Math.floor(this.t / 8) % 2 ? '#ffffff' : '#ffd84a');
      }
    }
  },
};

// one of Artie's many hats on its way to the target
class FinisherHat {
  constructor(x, y, tx, ty, big, owner) {
    Object.assign(this, { x0: x, y0: y, tx, ty, big, owner, t: 0, dur: big ? 18 : 13, spin: Math.random() * 6 });
  }
  update(F) {
    this.t++; this.spin += 0.6;
    if (this.t === this.dur) {
      if (this.big) {
        F.hitLoser(0, true);
        F.launch(F.dir * 10, -11, F.dir * 0.25);
        F.game.popup(F.l.x, F.l.y - F.l.H - 30, 'PORTFOLIO CLOSED!', '#ffd84a', 30, 90);
      } else F.hitLoser(4);
      return false;
    }
  }
  draw(ctx) {
    const k = this.t / this.dur, x = lerp(this.x0, this.tx, k), y = lerp(this.y0, this.ty, k) - Math.sin(k * Math.PI) * 30;
    const img = ASSETS.arbie.hat, F = FRAMES.arbie.hat, s = this.owner.ch.s * (this.big ? 1.9 : 0.9);
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(this.spin) * 0.4);
    ctx.scale(0.55 + 0.45 * Math.abs(Math.cos(this.spin)), 1);
    ctx.drawImage(img, -F.w * s / 2, -F.h * s / 2, F.w * s, F.h * s);
    ctx.restore();
  }
}

// a puff of the penguin's freezing breath
class FrostFx {
  constructor(x, y, tx, ty) {
    const a = Math.atan2(ty - y, tx - x) + (Math.random() - 0.5) * 0.35, sp = 7 + Math.random() * 4;
    Object.assign(this, { x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: Math.hypot(tx - x, ty - y) / sp + 6, r: 4 + Math.random() * 6, t: 0 });
  }
  update() { this.t++; this.x += this.vx; this.y += this.vy; this.r += 0.25; return this.t < this.life; }
  draw(ctx) {
    ctx.save(); ctx.globalAlpha = 0.65 * (1 - this.t / this.life);
    ctx.fillStyle = this.t % 3 ? '#dff6ff' : '#9fdcff';
    ctx.beginPath(); ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

// flying chunks of ice when the block is kicked
class IceShard {
  constructor(x, y, d) {
    Object.assign(this, { x, y, vx: d * (2 + Math.random() * 6), vy: -4 - Math.random() * 6, t: 0, r: Math.random() * 6, s: 4 + Math.random() * 6 });
  }
  update() { this.t++; this.x += this.vx; this.y += this.vy; this.vy += 0.4; this.r += 0.2; return this.t < 50 && this.y < GROUND + 20; }
  draw(ctx) {
    ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(this.r);
    ctx.fillStyle = 'rgba(210,240,255,0.9)'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -this.s); ctx.lineTo(this.s * 0.7, 0); ctx.lineTo(0, this.s); ctx.lineTo(-this.s * 0.7, 0);
    ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
}

// MS's briefcase popping into existence in a flash
class CaseFlash {
  constructor(x, y) { Object.assign(this, { x, y, t: 0 }); }
  update() { this.t++; return this.t < 34; }
  draw(ctx) {
    const F = FRAMES.ms.case_flash, img = ASSETS.ms.case_flash;
    const k = Math.min(1, this.t / 6), s = 0.9 * (0.4 + 0.6 * k) * (1 + Math.sin(this.t * 0.6) * 0.04);
    ctx.save(); ctx.globalAlpha = this.t > 26 ? (34 - this.t) / 8 : 1;
    ctx.drawImage(img, this.x - F.w * s / 2, this.y - F.h * s / 2, F.w * s, F.h * s);
    ctx.restore();
  }
}

// cash and paperwork bursting out of the briefcase
class MoneyBill {
  constructor(x, y, d) {
    const paper = Math.random() < 0.3;
    Object.assign(this, { x, y, d, paper, vx: d * (2 + Math.random() * 9), vy: -3 - Math.random() * 8,
      t: 0, r: Math.random() * 6, spin: (Math.random() - 0.5) * 0.4 });
  }
  update() {
    this.t++; this.x += this.vx; this.y += this.vy; this.vy += 0.22; this.vx *= 0.985; this.r += this.spin;
    return this.t < 90 && this.y < GROUND + 30;
  }
  draw(ctx) {
    ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(this.r);
    ctx.fillStyle = this.paper ? '#f4f1e6' : '#7fd36a'; ctx.strokeStyle = this.paper ? '#9a9a90' : '#2f6b25'; ctx.lineWidth = 1.5;
    ctx.fillRect(-10, -5, 20, 10); ctx.strokeRect(-10, -5, 20, 10);
    if (!this.paper) { ctx.fillStyle = '#2f6b25'; ctx.font = 'bold 8px Arial'; ctx.textAlign = 'center'; ctx.fillText('$', 0, 3); }
    ctx.restore();
  }
}

// Each finisher gets (F, t) every frame and returns true when it's done.
const FINISHERS = {
  // Artie: a barrage of bowler hats, then one giant hat sends them flying
  arbie(F, t) {
    const w = F.w;
    if (t < 14) { w.scriptPose = { frame: 'hatgrab' }; return false; }
    if (t < 150) {
      const k = (t - 14) % 9;
      w.scriptPose = { frame: k < 5 ? 'throw' : 'hatgrab' };
      if (k === 0) F.throwHat(false);
      return false;
    }
    if (t < 160) { w.scriptPose = { frame: 'hatgrab' }; return false; }
    if (t === 160) F.throwHat(true);
    if (t < 190) w.scriptPose = { frame: 'throw' }; else F.winPose();
    return t > 250;
  },

  // Green Guy: spins into a twister, sucks the opponent up and flings them off the top of the screen
  green(F, t) {
    const w = F.w, l = F.l, d = F.dir;
    const speed = t < 150 ? Math.min(0.85, 0.12 + t * 0.01) : Math.max(0, 0.85 - (t - 150) * 0.04);
    F.spin += speed;
    if (t < 172) {
      w.scriptPose = { frame: Math.floor(F.spin / Math.PI) % 2 ? 'walk' : 'guard', sx: Math.cos(F.spin) };
      F.wind = { x: w.x, a: Math.min(1, t / 40) * (t < 150 ? 1 : Math.max(0, 1 - (t - 150) / 22)), ang: F.spin };
      if (t % 10 === 0) SFX.play('whoosh');
    } else { F.wind = null; F.winPose(); }
    if (t > 30 && t < 90 && Math.abs(l.x - w.x) > 70) w.x += d * 4;      // the twister closes in
    if (t === 70) SFX.play('torpedo');
    if (t >= 70 && t < 125) {                                            // caught: orbiting and rising
      const k = (t - 70) / 55, ang = F.spin * 0.7;
      l.x = w.x + Math.cos(ang) * 70 * (1 - k * 0.3);
      l.y = GROUND - k * 170;
      l.scriptPose = { frame: l.ch.pose.fall, tilt: F.spin * 0.5, pc: l.H * 0.5 };
    }
    if (t === 125) {
      F.launch(d * 2, -19, 0.5, 0.15);
      F.game.popup(w.x, 180, 'BLOWN OUT OF THE MARKET!', '#7dff6b', 28, 100);
      F.game.shake(10); SFX.play('special');
    }
    return t > 260;
  },

  // Penguin: freezing breath turns them into an ice block, then a kick slides it off screen
  penguin(F, t) {
    const w = F.w, l = F.l, d = F.dir, g = F.game;
    if (t < 100) {
      w.scriptPose = { frame: 'squawk' };
      if (t === 18) SFX.play('squawk');
      if (t >= 20) {
        for (let i = 0; i < 3; i++) F.fx.push(new FrostFx(w.x + d * 60, w.y - w.H * 0.86, l.x, l.y - l.H * 0.55));
        if (t % 12 === 0) SFX.play('whoosh');
      }
      const a = clamp((t - 35) / 55, 0, 1);
      F.ice = { a };
      l.scriptPose = {
        frame: F.hitFrame(l),
        tilt: a > 0.6 ? -0.04 : Math.sin(l.anim * 0.08) * 0.08 * (1 - a),
        tint: a > 0.05 ? `grayscale(${a * 0.7}) brightness(${1 + a * 0.3})` : null,
      };
      if (t === 90) g.popup(l.x, l.y - l.H - 40, 'RATE FROZEN!', '#bfeaff', 26, 80);
      return false;
    }
    if (t < 132) {                                    // waddle up to the block
      const target = l.x - d * (l.ch.hurtW * 0.78 + 20);
      if ((target - w.x) * d > 0) { w.x += d * 5; w.scriptPose = { frame: Math.floor(t / 6) % 2 ? 'walk' : 'guard' }; }
      else w.scriptPose = { frame: 'guard' };
      return false;
    }
    if (t < 150) w.scriptPose = { frame: 'kick' };
    if (t === 136) {
      F.slideBlock = d * 15;
      g.shake(10); SFX.play('heavy'); SFX.play('slide');
      for (let i = 0; i < 14; i++) F.fx.push(new IceShard(l.x - d * 40, l.y - l.H * 0.5, d));
      g.popup(l.x, 200, 'PUT ON ICE!', '#bfeaff', 30, 90);
    }
    if (F.slideBlock) {
      l.x += F.slideBlock; F.slideBlock *= 0.995;
      if (t % 3 === 0) g.dust(l.x - d * 50, GROUND, 1);
    }
    if (t >= 150) { if (t > 175) F.winPose(); else w.scriptPose = { frame: 'guard' }; }
    return t > 270;
  },

  // Battle S: back-and-forth pug charges straight through them, the last pass sends them flying
  battles(F, t) {
    const w = F.w, l = F.l, g = F.game;
    const PASSES = 4, PASS_LEN = 48;                 // frames per pass
    if (t < 16) { w.scriptPose = { frame: 'charge2' }; if (t === 1) SFX.play('torpedo'); return false; }
    const k = t - 16, pass = Math.floor(k / PASS_LEN);
    if (pass < PASSES) {
      const pt = k % PASS_LEN, dir = pass % 2 === 0 ? F.dir : -F.dir;   // alternate directions
      const startX = l.x - dir * 620, endX = l.x + dir * 620;
      if (pt === 0) { F.passHit = false; SFX.play('torpedo'); }
      w.facing = dir;
      w.x = lerp(startX, endX, pt / PASS_LEN);
      w.scriptPose = { frame: Math.floor(t / 4) % 2 ? 'charge1' : 'charge2', dy: -Math.abs(Math.sin(t * 0.5)) * 6 };
      if (t % 3 === 0) g.dust(w.x - dir * 90, GROUND, 2);
      if (!F.passHit && (w.x - l.x) * dir > -60) {     // trampled
        F.passHit = true;
        const last = pass === PASSES - 1;
        F.hitLoser(0, last);
        l.x += dir * (last ? 0 : 25);
        if (last) {
          F.launch(dir * 12, -13, dir * 0.3);
          g.popup(l.x, 200, 'TRAMPLED BY THE PUG!', '#ffe9a8', 30, 100);
        } else {
          l.scriptPose = { frame: F.hitFrame(l), tilt: -0.2 * dir * F.dir };
          g.popup(l.x, l.y - l.H - 20, ['WOOF!', 'CHARGE!', 'AGAIN!'][pass % 3], '#ffd84a', 24, 40);
        }
      }
      return false;
    }
    // ride back in, hop off the pug and celebrate
    const e = k - PASSES * PASS_LEN;
    if (e === 0) { w.facing = F.dir; w.x = W / 2 - F.dir * 150; }
    if (e < 20) w.scriptPose = { frame: 'charge2' }; else F.winPose();
    return e > 120;
  },

  // MS: conjures his briefcase, winds up, and smashes them clean out of the arena
  ms(F, t) {
    const w = F.w, l = F.l, d = F.dir, g = F.game;
    if (t < 36) {                                     // stride up to them
      const target = l.x - d * (l.ch.hurtW * 0.8 + 50);
      if ((target - w.x) * d > 0) { w.x += d * 5; w.scriptPose = { frame: 'guard', dy: -Math.abs(Math.sin(t * 0.35)) * 2 }; }
      else w.scriptPose = { frame: 'guard' };
      return false;
    }
    if (t < 72) {                                     // snap: briefcase appears
      w.scriptPose = { frame: 'summon' };
      if (t === 40) {
        F.fx.push(new CaseFlash(w.x + d * 95, w.y - w.H * 0.62));
        SFX.play('kaching');
        g.popup(w.x, w.y - w.H - 40, 'EXTRA AUTHORITY GRANTED!', '#7dff6b', 22, 60);
      }
      return false;
    }
    if (t < 92) { w.scriptPose = { frame: 'caseready' }; return false; }
    if (t < 112) {                                    // big overhead wind-up
      w.scriptPose = { frame: 'swing' };
      if (t === 96) SFX.play('whoosh');
      return false;
    }
    if (t === 112) {
      F.hitLoser(0, true);
      F.launch(d * 21, -9, d * 0.32, 0.22);           // straight out of the arena
      for (let i = 0; i < 26; i++) F.fx.push(new MoneyBill(l.x - d * 30, l.y - l.H * 0.55, d));
      SFX.play('heavy');
      g.popup(l.x, 200, 'DEAL CLOSED!', '#7dff6b', 34, 100);
    }
    if (t < 150) w.scriptPose = { frame: 'burst' };
    else F.winPose();
    return t > 270;
  },

  // Scotta: a flurry of claw swipes, then one big slash knocks them out of the arena
  scotta(F, t) {
    const w = F.w, l = F.l, d = F.dir, g = F.game;
    if (t < 30) {                                     // lumber up to them
      const target = l.x - d * (l.ch.hurtW * 0.8 + 40);
      if ((target - w.x) * d > 0) { w.x += d * 5; w.scriptPose = { frame: Math.floor(t / 7) % 2 ? 'walk' : 'guard' }; }
      else w.scriptPose = { frame: 'guard' };
      return false;
    }
    const SWIPES = 4, GAP = 16, k = t - 30, n = Math.floor(k / GAP);
    if (n < SWIPES) {
      const pt = k % GAP;
      w.scriptPose = { frame: pt < 9 ? (n % 2 ? 'punch' : 'claw') : 'guard' };
      if (pt === 2) {
        F.hitLoser(10, false); SFX.play('whoosh');
        g.popup(l.x, l.y - l.H - 20, ['SLASH!', 'RATES CUT!', 'CLAWBACK!', 'SWIPE!'][n], '#ffd0d0', 24, 36);
      }
      return false;
    }
    const e = k - SWIPES * GAP;
    if (e < 14) { w.scriptPose = { frame: 'crouch' }; return false; }    // wind up the big one
    if (e === 14) {
      F.hitLoser(0, true);
      F.launch(d * 20, -10, d * 0.3, 0.24);           // out of the arena
      g.popup(l.x, 200, 'MAULED BY THE MARKET!', '#ff6a5a', 30, 100);
      SFX.play('heavy');
    }
    if (e < 50) w.scriptPose = { frame: 'claw' }; else F.winPose();
    return e > 170;
  },

  // anyone without their own finisher: a big hit that launches them away
  generic(F, t) {
    const w = F.w, d = F.dir;
    if (t < 20) { w.scriptPose = { frame: w.ch.moves.punch }; if (t === 6) F.hitLoser(0, true); }
    if (t === 20) F.launch(d * 11, -12, d * 0.3);
    if (t > 40) F.winPose();
    return t > 160;
  },
};
