const GROUND = 470;
const STAGE_L = 40, STAGE_R = 920;
const GRAV = 0.8;
const JUMP_V = -15.5;
// stun meter: damage builds it, it drains over time; past 'at' the next hit leaves you dizzy
const DIZZY = { at: 18, decay: 0.05, len: 110, cool: 240 };

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

class Fighter {
  constructor(game, chId, side, alt) {
    this.game = game;
    this.ch = CHARACTERS[chId];
    this.side = side;
    this.alt = alt;          // mirror-match palette swap
    this.cash = 0;
    this.bonusLog = [];      // match-end bonuses, listed on the results screen
    this.wins = 0;
    this.reset();
  }

  reset() {
    this.x = this.side === 0 ? 300 : 660;
    this.y = GROUND; this.vx = 0; this.vy = 0;
    this.facing = this.side === 0 ? 1 : -1;
    this.hp = 100; this.hpLag = 100;
    this.state = 'idle'; this.t = 0; this.anim = 0;
    this.move = null; this.mf = 0; this.sf = 0; this.hitDone = false;
    this.hitstop = 0; this.stun = 0; this.stunMax = 1; this.flash = 0;
    this.combo = 0; this.airAttackUsed = false; this.hatOut = false;
    this.dizzy = 0; this.dizzyCool = 0; this.hitLow = false;   // stun meter: a flurry of hits leaves you dazed
    this.invuln = 0; this.kd = null; this.dirHist = [];
    this.input = { left: false, right: false, up: false, down: false };
    this.holdBack = false; this.jumpDir = 0;
    this.pose = this.computePose();
  }

  get grounded() { return this.y >= GROUND - 0.01 && this.vy >= 0; }
  get crouching() {
    return this.state === 'crouch' || (this.state === 'blockstun' && this.input.down) ||
      (this.state === 'attack' && this.move && this.move.crouch);
  }
  get opp() { return this.game.opponentOf(this); }

  faceOpp() {
    const o = this.opp;
    if (o && Math.abs(o.x - this.x) > 4) this.facing = o.x > this.x ? 1 : -1;
  }

  canBlock() {
    return this.grounded && ['idle', 'walk', 'crouch', 'blockstun'].includes(this.state);
  }

  // ---------------------------------------------------------------- update
  update(inp) {
    if (this.hitstop > 0) { this.hitstop--; return; }
    if (this.state === 'script') { this.anim++; if (this.flash > 0) this.flash--; return; }
    this.input = inp;
    this.t++; this.anim++;
    if (this.flash > 0) this.flash--;
    if (this.invuln > 0) this.invuln--;
    if (this.dizzyCool > 0) this.dizzyCool--;
    this.dizzy = Math.max(0, this.dizzy - DIZZY.decay);

    const fwd = this.facing > 0 ? inp.right : inp.left;
    const back = this.facing > 0 ? inp.left : inp.right;
    this.holdBack = back && !fwd;
    let d = 5;
    if (inp.down) d = fwd ? 3 : back ? 1 : 2;
    else if (inp.up) d = fwd ? 9 : back ? 7 : 8;
    else d = fwd ? 6 : back ? 4 : 5;
    this.dirHist.push(d);
    if (this.dirHist.length > 20) this.dirHist.shift();

    switch (this.state) {
      case 'idle': case 'walk': case 'crouch': {
        this.faceOpp();
        if (this.tryAttack(inp)) break;
        if (inp.up) {
          this.state = 'jump'; this.t = 0; this.vy = JUMP_V;
          this.jumpDir = fwd ? 1 : back ? -1 : 0;
          this.vx = this.jumpDir * 4.3 * this.facing;
          this.airAttackUsed = false;
          SFX.play('jump');
          break;
        }
        if (inp.down) { this.state = 'crouch'; this.vx = 0; }
        else if (fwd) { this.state = 'walk'; this.vx = this.ch.walkF * this.facing; }
        else if (back) { this.state = 'walk'; this.vx = -this.ch.walkB * this.facing; }
        else { this.state = 'idle'; this.vx = 0; }
        break;
      }
      case 'jump':
        if (!this.airAttackUsed && (inp.punch || inp.kick)) {
          this.startMove(inp.kick ? 'jkick' : 'jpunch');
          this.airAttackUsed = true;
        }
        break;
      case 'attack': this.updateMove(); break;
      case 'special': this.updateSpecial(); break;
      case 'hitstun': case 'blockstun':
        this.stun--;
        if (this.grounded) this.vx *= 0.82;
        if (this.stun <= 0 && this.grounded) {
          if (this.state === 'hitstun' && this.dizzy >= DIZZY.at && this.hp > 0) this.getDizzy();
          else { this.state = inp.down ? 'crouch' : 'idle'; this.vx = 0; }
        }
        break;
      case 'dizzy':
        // stars and all: can't move or block; mashing shakes it off sooner
        this.vx *= 0.8;
        if (inp.punch || inp.kick || inp.special) this.stun -= 4;
        if (--this.stun <= 0) { this.state = 'idle'; this.dizzyCool = DIZZY.cool; }
        break;
      case 'knockdown': case 'ko':
        this.updateKnockdown(); break;
      case 'win':
        this.vx = 0; break;
    }

    // physics
    if (!this.grounded || this.vy < 0) {
      this.vy += GRAV;
      this.y += this.vy;
    }
    this.x += this.vx;
    if (this.y >= GROUND) {
      const wasFalling = this.vy > 0;
      this.y = GROUND;
      if (wasFalling) this.onLand();
      this.vy = 0;
    }
    this.x = clamp(this.x, STAGE_L, STAGE_R);
  }

  onLand() {
    if (this.state === 'jump' || (this.state === 'attack' && this.move && this.move.air)) {
      this.state = 'idle'; this.move = null; this.vx = 0; this.t = 0;
      SFX.play('land');
      this.game.dust(this.x, GROUND);
    } else if (this.state === 'special' && this.ch.rise && this.sf > this.ch.rise.su) {
      this.riseLanded = this.sf; this.vx = 0;
      SFX.play('land');
      this.game.dust(this.x, GROUND);
    } else if (this.state === 'hitstun' || this.state === 'blockstun') {
      this.vx *= 0.5;
    } else if ((this.state === 'knockdown' || this.state === 'ko') && this.kd === 'fall') {
      this.kd = 'lie'; this.t = 0; this.vx = 0;
      this.game.shake(5);
      SFX.play('land');
      this.game.dust(this.x, GROUND, 10);
    }
  }

  tryAttack(inp) {
    if (inp.special || (inp.punch && this.qcf())) {
      if (this.startSpecial()) return true;
    }
    if (inp.punch) { this.startMove(inp.down ? 'cpunch' : 'punch'); return true; }
    if (inp.kick) { this.startMove(inp.down ? 'sweep' : 'kick'); return true; }
    return false;
  }

  // quarter-circle-forward: 2 -> 3 -> 6
  qcf() {
    const h = this.dirHist; let step = 0;
    const seq = [2, 3, 6];
    for (let i = 0; i < h.length; i++) if (h[i] === seq[step]) { step++; if (step === 3) { this.dirHist = []; return true; } }
    return false;
  }

  startMove(name) {
    this.move = MOVES[name]; this.mf = 0; this.state = 'attack'; this.hitDone = false;
    if (!this.move.air) this.vx = 0;
    SFX.play('whoosh');
  }

  updateMove() {
    const m = this.move;
    this.mf++;
    if (!m.air && this.grounded) {
      if (m.lunge && this.mf <= m.su + 1) this.vx = m.lunge * this.facing;
      else this.vx *= 0.8;
    }
    const total = m.su + m.act + m.rec;
    if (this.mf >= total) {
      if (m.air) { this.state = 'jump'; this.move = null; }
      else { this.state = m.crouch ? 'crouch' : 'idle'; this.move = null; }
    }
  }

  moveActive() {
    if (this.hitDone) return false;
    if (this.state === 'attack') return this.mf >= this.move.su && this.mf < this.move.su + this.move.act;
    if (this.state === 'special' && this.ch.dash) return this.dashActive();
    if (this.state === 'special' && this.ch.rise) return this.riseActive();
    return false;
  }

  moveData() { return this.state === 'special' ? MOVES[this.ch.special] : this.move; }

  // ---------------------------------------------------------------- specials
  startSpecial() {
    if (this.ch.special === 'hat' && this.hatOut) return false;
    this.state = 'special'; this.sf = 0; this.hitDone = false; this.vx = 0;
    this.move = null; this.riseLanded = null;
    this.game.flashText(this.ch.specialName, this);
    return true;
  }

  updateSpecial() {
    this.sf++;
    if (this.ch.special === 'hat') {
      if (this.sf === 14) {
        const [tx, ty] = this.frameTip(this.frameName(this.ch.pose.throw, false));
        const [wx, wy] = this.localToWorld(tx, ty);
        this.game.projectiles.push(new HatProjectile(this.game, this, wx, wy));
        this.hatOut = true;
        SFX.play('hatThrow');
      }
      if (this.sf >= 14 + 18) this.state = 'idle';
    } else if (this.ch.dash) {
      // dash specials (torpedo, belly slide): startup, travelling attack, recovery
      const d = this.ch.dash, end = d.su + d.act;
      if (this.sf === 1 && d.startSfx) SFX.play(d.startSfx);
      if (this.sf === d.su) SFX.play(d.sfx);
      if (this.sf >= d.su && this.sf < end) {
        this.vx = (this.hitDone ? -3 : d.speed) * this.facing;
        if (this.anim % 2 === 0) this.game.trail(this);
        if (d.dust && this.anim % 4 === 0) this.game.dust(this.x - this.facing * 60, GROUND, 2);
      } else if (this.sf >= end) {
        this.vx *= 0.85;
      }
      if (this.sf >= end + d.rec) { this.state = 'idle'; this.vx = 0; }
    } else if (this.ch.rise) {
      // rising uppercut: kneel, launch up, fall, short landing lag
      const r = this.ch.rise;
      if (this.sf < r.su) this.vx = 0;
      if (this.sf === r.su) {
        this.vy = r.vy; this.vx = r.vx * this.facing; this.y = Math.min(this.y, GROUND - 1);
        this.invuln = r.invuln; this.riseLanded = null;
        SFX.play(r.sfx);
      }
      if (this.sf > r.su && this.riseLanded == null) {
        this.vx *= 0.97;
        if (this.vy < 0 && this.anim % 2 === 0) this.game.trail(this);
      }
      if (this.riseLanded != null) {
        this.vx = 0;
        if (this.sf - this.riseLanded >= r.land) { this.state = 'idle'; this.riseLanded = null; }
      }
    }
  }

  riseActive() { const r = this.ch.rise; return this.sf >= r.su && this.sf < r.su + r.act; }

  dashActive() { const d = this.ch.dash; return this.sf >= d.su && this.sf < d.su + d.act; }

  dashBounce() {
    // after connecting (or being blocked), skip straight to recovery
    const d = this.ch.dash;
    if (this.sf < d.su + d.act) this.sf = d.su + d.act;
    this.vx = -4 * this.facing;
  }

  // ---------------------------------------------------------------- getting hit
  takeHit(dir, m, blocked) {
    if (blocked) {
      this.state = 'blockstun'; this.stun = m.bs; this.stunMax = m.bs;
      this.vx = dir * m.push * 0.9;
      return;
    }
    this.flash = 7;
    if (this.state === 'dizzy') { this.dizzy = 0; this.dizzyCool = DIZZY.cool; }
    else if (this.dizzyCool <= 0) this.dizzy += m.dmg;
    this.hitLow = this.crouching;
    if (this.hp <= 0) { this.knockdown(dir, true); return; }
    if (m.knockdown || !this.grounded) { this.knockdown(dir, false); return; }
    this.state = 'hitstun'; this.stun = m.hs; this.stunMax = m.hs;
    this.vx = dir * m.push; this.move = null;
  }

  getDizzy() {
    this.state = 'dizzy'; this.stun = DIZZY.len; this.stunMax = DIZZY.len; this.dizzy = 0; this.vx = 0;
    this.game.flashText('RATE SHOCK!', this);
    SFX.play('ko');
  }

  knockdown(dir, ko) {
    this.state = ko ? 'ko' : 'knockdown';
    this.kd = 'fall'; this.t = 0; this.move = null;
    this.facing = -dir;           // fall away from the hit
    this.vx = dir * (ko ? 5 : 3.5);
    this.vy = ko ? -10 : -7;
    this.y = Math.min(this.y, GROUND - 1);
    this.invuln = 999;
  }

  updateKnockdown() {
    if (this.kd === 'lie') {
      this.vx = 0;
      if (this.state === 'knockdown' && this.t > 38) { this.kd = 'getup'; this.t = 0; }
    } else if (this.kd === 'getup') {
      if (this.t > 20) { this.state = 'idle'; this.kd = null; this.invuln = 10; this.faceOpp(); }
    }
  }

  // ---------------------------------------------------------------- frames
  // Standing height on screen (from the idle frame)
  get H() { return FRAMES[this.ch.id].guard.h * this.ch.s; }

  // pick the hatless variant of a frame when Artie's hat is out
  frameName(base, hatOn = !this.hatOut) {
    if (this.ch.hasHat && !hatOn && FRAMES[this.ch.id][base + '_nohat']) return base + '_nohat';
    return base;
  }
  fmeta(name) { return FRAMES[this.ch.id][name]; }
  fscale(name) { return this.ch.s * ((this.ch.frameScale && this.ch.frameScale[name.replace('_nohat', '')]) || 1); }

  // frame pixel -> local coords (facing right, origin at feet, before pose transform)
  frameToLocal(name, fx, fy) {
    const F = this.fmeta(name), s = this.fscale(name);
    return [(fx - F.ax) * s, (fy - F.h) * s];
  }
  // a frame's forward-most point (fist / foot / nose), in local coords
  frameTip(name) {
    const F = this.fmeta(name), [tx, up] = F.tip;
    return this.frameToLocal(name, tx, F.h - up);
  }
  // apply the pose's tilt / vertical offset to a local point
  posed(lx, ly, p = this.pose) {
    if (p.tilt) {
      const [rx, ry] = rot(lx, ly + p.pc, p.tilt);
      lx = rx; ly = ry - p.pc;
    }
    return [lx, ly + p.dy];
  }
  localToWorld(lx, ly) { return [this.x + lx * this.facing, this.y + ly]; }

  hurtbox() {
    if (this.invuln > 0 || this.state === 'ko' || this.state === 'script') return null;
    const H = this.H, W = this.ch.hurtW;
    if (this.state === 'special' && this.ch.dash && this.dashActive()) {
      const d = this.ch.dash;
      return { x: this.x - d.hurtW / 2, y: this.y - d.hurtH, w: d.hurtW, h: d.hurtH };
    }
    let h = H;
    if (this.crouching) h *= 0.68;
    else if (!this.grounded) h *= 0.85;
    const top = this.grounded ? this.y - h : this.y - h - 20;
    return { x: this.x - W / 2, y: top, w: W, h: this.grounded ? h : h + 20 };
  }

  hitboxes() {
    if (!this.moveActive()) return [];
    const p = this.pose;
    const [tx, ty] = this.frameTip(p.frame);
    if (this.state === 'special' && this.ch.rise) {                            // uppercut: rising fist + forearm
      const H = this.H;
      return [[H * 0.12, -H * 1.12, 34], [H * 0.18, -H * 0.82, 30], [H * 0.2, -H * 0.5, 26]].map(([lx, ly, r]) => {
        const [wx, wy] = this.localToWorld(lx, ly);
        return { x: wx, y: wy, r };
      });
    }
    const pts = this.state === 'special'
      ? [[tx - 20, ty, 32], [tx - 90, ty, 38]]                                   // dash: nose + body
      : [[tx - 6, ty, 22], [lerp(tx, 0, 0.35), lerp(ty, -this.H * 0.55, 0.35), 18]];
    return pts.map(([lx, ly, r]) => {
      const [px, py] = this.posed(lx, ly);
      const [wx, wy] = this.localToWorld(px, py);
      return { x: wx, y: wy, r };
    });
  }

  // ---------------------------------------------------------------- pose
  computePose() {
    const ch = this.ch, P = ch.pose, H = this.H, a = this.anim;
    if (this.state === 'script') {
      // pose set directly by the finisher: { frame, tilt, pc, dy, sx (horizontal squash/spin), tint }
      const sp = this.scriptPose || {};
      return { frame: this.frameName(sp.frame || P.idle), dy: sp.dy || 0, tilt: sp.tilt || 0, pc: sp.pc || 0,
               sx: sp.sx == null ? 1 : sp.sx, tint: sp.tint || null };
    }
    const p = { frame: P.idle, dy: 0, tilt: 0, pc: 0 };
    const ext = m => {
      if (this.mf < m.su) return 0.25 * this.mf / m.su;
      if (this.mf < m.su + m.act) return 1;
      return Math.max(0, 1 - (this.mf - m.su - m.act) / m.rec);
    };
    switch (this.state) {
      case 'idle': case 'intro':
        p.dy = Math.sin(a * 0.08) * 1.5;
        break;
      case 'walk':
        p.frame = Math.floor(a / 9) % 2 ? P.walk : P.idle;
        p.dy = -Math.abs(Math.sin(a * 0.35)) * 2;
        break;
      case 'crouch':
        p.frame = P.crouch;
        break;
      case 'jump':
        p.frame = P.jump;
        if (this.jumpDir !== 0 && !ch.noFlip) {
          const air = Math.abs(2 * JUMP_V / GRAV);
          const k = clamp(this.t / air, 0, 1);
          if (k < 0.92) { p.tilt = k / 0.92 * Math.PI * 2 * this.jumpDir; p.pc = H * 0.5; }
        }
        break;
      case 'attack': {
        const m = this.move, e = ext(m);
        const base = m.air ? P.jump : m.crouch ? P.crouch : P.idle;
        const wind = ch.windup && ch.windup[m.name];
        p.frame = this.mf >= m.su / 2 && e > 0.35 ? ch.moves[m.name] : wind && this.mf < m.su ? wind : base;
        break;
      }
      case 'special':
        if (ch.special === 'hat') {
          if (this.sf < 14) p.frame = P.windup;
          else if (this.sf < 14 + 12) p.frame = P.throw;
          else p.frame = P.idle;
        } else if (ch.rise) {
          const r = ch.rise;
          if (this.sf < r.su || this.riseLanded != null) p.frame = P.crouch;
          else if (this.vy < 0 && this.sf < r.su + r.act) p.frame = 'uprise';
          else p.frame = 'upeak';
        } else if (ch.dash) {
          const d = ch.dash, sf = this.sf, end = d.su + d.act;
          const pick = list => (list.find(e => sf < e.until) || list[list.length - 1]).frame;
          if (sf < d.su) p.frame = pick(d.startup);
          else if (sf < end) {
            p.frame = d.cycle ? d.cycle[Math.floor(sf / (d.cycleEvery || 4)) % d.cycle.length] : pick(d.active);
            if (d.bob) p.dy = -8 + Math.sin(sf * 0.8) * 2;
          }
          else if (d.recovery === 'tumble') {
            const k = clamp((sf - end) / d.rec, 0, 1);
            p.frame = P.jump; p.pc = H * 0.5;
            p.tilt = k < 0.95 ? Math.PI * 2 * k : 0;
            p.dy = -Math.sin(k * Math.PI) * 40;
          } else p.frame = d.recovery;
        }
        break;
      case 'hitstun': {
        const k = this.stun / this.stunMax;
        if (!this.grounded) { p.frame = P.fall; break; }
        // characters with a drawn hit pose use it; otherwise tilt the guard pose back
        const drawn = P.hit !== P.idle && !(ch.hasHat && this.hatOut);
        if (drawn) { p.frame = this.hitLow && P.hitLow ? P.hitLow : P.hit; p.tilt = -0.06 * k; }
        else { p.frame = P.idle; p.tilt = -0.28 * k; }
        break;
      }
      case 'dizzy':
        p.frame = P.dazed || P.hit; p.tilt = Math.sin(a * 0.07) * 0.06; p.pc = this.H * 0.1;
        break;
      case 'blockstun':
        p.frame = this.input.down ? P.crouchBlock : P.block;
        p.tilt = -0.05;
        break;
      case 'knockdown': case 'ko': {
        if (this.kd === 'fall') {
          p.frame = P.fall;
          if (P.fall === P.down) p.tilt = -0.3 * clamp(this.t / 12, 0, 1);   // no airborne pose: tip the lying one
        } else if (this.kd === 'lie') {
          p.frame = P.down;
          p.dy = this.t < 6 ? -Math.sin(this.t / 6 * Math.PI) * 10 : 0;
        } else {
          p.frame = P.crouch;                                                  // getting back up
        }
        break;
      }
      case 'win':
        // a drawn victory pose stands still; otherwise hop on the jump frame
        p.frame = P.win; p.dy = P.win === P.jump ? -Math.abs(Math.sin(a * 0.12)) * 18 : 0;
        break;
    }
    p.frame = this.frameName(p.frame);
    return p;
  }

  // ---------------------------------------------------------------- render
  draw(ctx) {
    const ch = this.ch, p = this.pose;
    // shadow
    const sh = clamp(1 - (GROUND - this.y) / 300, 0.3, 1);
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(this.x, GROUND + 4, ch.hurtW * 0.75 * sh, 9 * sh, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.scale(this.facing, 1);
    const filters = [];
    if (this.alt) filters.push('hue-rotate(150deg) saturate(1.3)');
    if (this.flash > 0 && this.flash % 2 === 1) filters.push('brightness(2.4)');
    if (this.state === 'blockstun' && this.stun > this.stunMax - 4) filters.push('brightness(1.5) saturate(0.6)');
    if (p.tint) filters.push(p.tint);
    if (filters.length) ctx.filter = filters.join(' ');

    ctx.translate(0, p.dy);
    if (p.sx != null && p.sx !== 1) ctx.scale(Math.abs(p.sx) < 0.08 ? 0.08 * Math.sign(p.sx || 1) : p.sx, 1);
    if (p.tilt) { ctx.translate(0, -p.pc); ctx.rotate(p.tilt); ctx.translate(0, p.pc); }

    const name = p.frame, F = this.fmeta(name), img = ASSETS[ch.id][name], s = this.fscale(name);
    const ox = -F.ax * s, oy = -F.h * s;
    ctx.drawImage(img, ox, oy, F.w * s, F.h * s);

    // keep logos readable when a mascot faces left
    if (F.logo && this.facing < 0) {
      const [lx, ly, lw, lh] = F.logo;
      ctx.save();
      ctx.translate(ox + (lx + lw / 2) * s, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(img, lx, ly, lw, lh, -lw * s / 2, oy + ly * s, lw * s, lh * s);
      ctx.restore();
    }
    ctx.restore();
  }
}

class HatProjectile {
  constructor(game, owner, x, y) {
    this.game = game; this.owner = owner;
    this.x = x; this.y = y; this.vx = 8.5 * owner.facing; this.t = 0;
    this.baseY = owner.y - 150;
    this.returning = false; this.hitDone = false; this.spin = 0; this.dead = false;
    this.trail = [];
  }
  canHit() { return !this.hitDone && !this.returning; }
  hitbox() { return { x: this.x, y: this.y, r: 26 }; }
  update() {
    this.t++; this.spin += 0.45;
    this.trail.push([this.x, this.y]); if (this.trail.length > 6) this.trail.shift();
    if (!this.returning) {
      this.x += this.vx;
      this.y += (this.baseY - this.y) * 0.2 + Math.sin(this.t * 0.15) * 0.6;
      if (this.t > 46 || this.x < -40 || this.x > 1000) this.returning = true;
    } else {
      const o = this.owner;
      const tx = o.x, ty = o.y - o.H * 0.92;
      const dx = tx - this.x, dy = ty - this.y, d = Math.hypot(dx, dy);
      const sp = Math.min(11, 4 + this.t * 0.08);
      if (d < 18) { this.dead = true; o.hatOut = false; SFX.play('coin'); return; }
      this.x += dx / d * sp; this.y += dy / d * sp;
    }
    if (this.t % 9 === 0) SFX.play('whoosh');
  }
  draw(ctx) {
    const o = this.owner, img = ASSETS[o.ch.id].hat, F = FRAMES[o.ch.id].hat, s = o.ch.s * 0.9;
    const w = F.w * s, h = F.h * s;
    ctx.save();
    if (o.alt) ctx.filter = 'hue-rotate(150deg)';
    this.trail.forEach(([tx, ty], i) => {
      ctx.globalAlpha = (i + 1) / this.trail.length * 0.25;
      ctx.drawImage(img, tx - w / 2, ty - h / 2, w, h);
    });
    ctx.globalAlpha = 1;
    ctx.translate(this.x, this.y);
    ctx.scale(Math.sign(this.vx) || 1, 1);
    ctx.rotate(Math.sin(this.spin) * 0.3);
    ctx.scale(0.55 + 0.45 * Math.abs(Math.cos(this.spin)), 1);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
}
