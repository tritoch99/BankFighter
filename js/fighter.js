const GROUND = 470;
const STAGE_L = 40, STAGE_R = 920;
const GRAV = 0.8;
const JUMP_V = -15.5;

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

class Fighter {
  constructor(game, chId, side, alt) {
    this.game = game;
    this.ch = CHARACTERS[chId];
    this.img = ASSETS[chId];
    this.side = side;
    this.alt = alt;          // mirror-match palette swap
    this.cash = 0;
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
    this.input = inp;
    this.t++; this.anim++;
    if (this.flash > 0) this.flash--;
    if (this.invuln > 0) this.invuln--;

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
          this.state = inp.down ? 'crouch' : 'idle'; this.vx = 0;
        }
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
    if (this.state === 'special' && this.ch.special === 'torpedo') return this.sf >= 12 && this.sf < 12 + 28;
    return false;
  }

  moveData() { return this.state === 'special' ? MOVES[this.ch.special] : this.move; }

  // ---------------------------------------------------------------- specials
  startSpecial() {
    if (this.ch.special === 'hat' && this.hatOut) return false;
    this.state = 'special'; this.sf = 0; this.hitDone = false; this.vx = 0;
    this.move = null;
    this.game.flashText(this.ch.specialName, this);
    return true;
  }

  updateSpecial() {
    this.sf++;
    if (this.ch.special === 'hat') {
      if (this.sf === 14) {
        const sh = this.localToWorld(...this.handPos());
        this.game.projectiles.push(new HatProjectile(this.game, this, sh[0], this.y - 150));
        this.hatOut = true;
        SFX.play('hatThrow');
      }
      if (this.sf >= 14 + 18) this.state = 'idle';
    } else {
      // torpedo: 12f coil, 28f flight, 24f tumble recovery
      if (this.sf === 12) { SFX.play('torpedo'); }
      if (this.sf >= 12 && this.sf < 40) {
        this.vx = (this.hitDone ? -3 : 11.5) * this.facing;
        if (this.anim % 2 === 0) this.game.trail(this);
      } else if (this.sf >= 40) {
        this.vx *= 0.85;
      }
      if (this.sf >= 64) { this.state = 'idle'; this.vx = 0; }
    }
  }

  torpedoBounce() {
    // after connecting, skip straight to recovery
    if (this.sf < 40) this.sf = 40;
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
    if (this.hp <= 0) { this.knockdown(dir, true); return; }
    if (m.knockdown || !this.grounded) { this.knockdown(dir, false); return; }
    this.state = 'hitstun'; this.stun = m.hs; this.stunMax = m.hs;
    this.vx = dir * m.push; this.move = null;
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

  // ---------------------------------------------------------------- geometry
  legSY(p = this.pose) { return (p.legSY != null ? p.legSY : 1) * (1 - 0.42 * p.crouch); }
  legLen(i, p = this.pose) { return this.legSY(p) * (p.stretch ? p.stretch[i] : 1); }
  hipLocalY(p = this.pose) { return -(this.ch.h - this.ch.hipY) * this.ch.s * this.legSY(p) + p.bodyY; }

  // source-sprite point on the upper body -> local (facing right, origin = feet)
  upperToLocal(sx, sy, p = this.pose) {
    const s = this.ch.s;
    const [rx, ry] = rot((sx - this.ch.ax) * s, (sy - this.ch.hipY) * s, p.lean);
    return [rx, ry + this.hipLocalY(p)];
  }

  shoulderLocal(p = this.pose) { return this.upperToLocal(...this.ch.shoulder, p); }

  handPos(p = this.pose) {
    const [sx, sy] = this.shoulderLocal(p);
    const L = this.ch.armLen * this.ch.s * p.arm;
    return [sx + Math.cos(p.armAng) * L, sy + Math.sin(p.armAng) * L];
  }

  footPos(i, p = this.pose) {
    const ch = this.ch, s = ch.s;
    const [px, py] = ch.legPivots[i], [fx, fy] = ch.feet[i];
    const [rx, ry] = rot((fx - px) * s, (fy - py) * s * this.legLen(i, p), p.legs[i]);
    return [rx + (px - ch.ax) * s, ry + this.hipLocalY(p)];
  }

  kneePos(i, p = this.pose) {
    const ch = this.ch, s = ch.s;
    const [px, py] = ch.legPivots[i], [fx, fy] = ch.feet[i];
    const [rx, ry] = rot((fx - px) * s * 0.55, (fy - py) * s * this.legLen(i, p) * 0.55, p.legs[i]);
    return [rx + (px - ch.ax) * s, ry + this.hipLocalY(p)];
  }

  localToWorld(lx, ly) { return [this.x + lx * this.facing, this.y + ly]; }

  hurtbox() {
    if (this.invuln > 0 || this.state === 'ko') return null;
    const s = this.ch.s, H = this.ch.h * s, W = this.ch.hurtW;
    if (this.state === 'special' && this.ch.special === 'torpedo' && this.sf >= 12 && this.sf < 40) {
      return { x: this.x - H / 2, y: this.y - 115, w: H, h: 115 };
    }
    let h = H;
    if (this.crouching) h *= 0.64;
    else if (!this.grounded) h *= 0.82;
    const top = this.grounded ? this.y - h : this.y - h - 20;
    return { x: this.x - W / 2, y: top, w: W, h: this.grounded ? h : h + 20 };
  }

  hitboxes() {
    if (!this.moveActive()) return [];
    const p = this.pose;
    const pts = [];
    if (this.state === 'special') { // torpedo head
      const H = this.ch.h * this.ch.s;
      pts.push([H / 2 - 25, -60, 42], [H / 2 - 80, -60, 34]);
    } else if (this.move.limb === 'arm') {
      const [sx, sy] = this.shoulderLocal();
      const [hx, hy] = this.handPos();
      pts.push([hx, hy, 18], [lerp(sx, hx, 0.6), lerp(sy, hy, 0.6), 14]);
    } else {
      const [fx, fy] = this.footPos(1);
      const [kx, ky] = this.kneePos(1);
      pts.push([fx, fy, 24], [kx, ky, 18]);
    }
    return pts.map(([lx, ly, r]) => { const [wx, wy] = this.localToWorld(lx, ly); return { x: wx, y: wy, r }; });
  }

  // ---------------------------------------------------------------- pose
  computePose() {
    const p = { lean: 0, crouch: 0, bodyY: 0, legs: [0, 0], legSY: null, arm: 0, armAng: 0,
                whole: null, wholeCY: 0, hatOn: !this.hatOut, hatInHand: false };
    const ch = this.ch, H = ch.h * ch.s, a = this.anim;
    const standCY = -H / 2;
    const lieCY = -ch.w * ch.s * 0.42;
    const ext = m => {
      if (this.mf < m.su) return 0.25 * this.mf / m.su;
      if (this.mf < m.su + m.act) return 1;
      return Math.max(0, 1 - (this.mf - m.su - m.act) / m.rec);
    };
    switch (this.state) {
      case 'idle': case 'intro':
        p.bodyY = Math.sin(a * 0.08) * 2;
        p.lean = 0.03 + Math.sin(a * 0.08) * 0.015;
        p.legs = [0.05, -0.05];
        break;
      case 'walk': {
        const dirSign = Math.sign(this.vx) * this.facing;
        const ph = a * 0.2 * dirSign;
        p.legs = [Math.sin(ph) * 0.32, -Math.sin(ph) * 0.32];
        p.bodyY = -Math.abs(Math.cos(ph)) * 3;
        p.lean = 0.05 * dirSign;
        break;
      }
      case 'crouch':
        p.crouch = 1; p.lean = 0.1; p.legs = [0.28, -0.28];
        break;
      case 'jump':
        if (this.jumpDir !== 0) {
          // somersault on diagonal jumps
          const air = Math.abs(2 * JUMP_V / GRAV);
          p.whole = clamp(this.t / air, 0, 1) * Math.PI * 2 * this.jumpDir;
          p.wholeCY = standCY + 20;
          if (Math.abs(p.whole) > Math.PI * 1.85) p.whole = null; // straighten for landing
        }
        p.legs = [0.5, -0.7]; p.legSY = 0.78; p.lean = 0.05;
        break;
      case 'attack': {
        const m = this.move, e = ext(m);
        if (m.air) { p.legs = [0.5, -0.6]; p.legSY = 0.8; }
        if (m.crouch) p.crouch = 1;
        if (m.limb === 'arm') {
          p.arm = e; p.armAng = m.ang; p.lean = 0.14 * e + (m.crouch ? 0.08 : 0);
        } else {
          p.legs[1] = lerp(m.air ? -0.6 : 0, m.ang, e);
          p.stretch = [1, 1 + (ch.kickStretch || 0) * e];
          p.legs[0] = m.crouch ? 0.35 : 0.15 * e + (m.air ? 0.5 : 0);
          p.lean = m.crouch ? 0.12 : -0.2 * e;
          if (m.air) p.legSY = 0.92;
        }
        break;
      }
      case 'special':
        if (ch.special === 'hat') {
          const sf = this.sf;
          p.hatOn = false;
          if (sf < 8) { p.arm = 0.85; p.armAng = lerp(-1.6, -2.7, sf / 8); p.hatInHand = true; p.lean = -0.08; }
          else if (sf < 14) { p.arm = 0.95; p.armAng = lerp(-2.7, -0.1, (sf - 8) / 6); p.hatInHand = true; p.lean = 0.12; }
          else { p.arm = Math.max(0, 1 - (sf - 14) / 18); p.armAng = -0.1; p.lean = 0.12 * p.arm; }
        } else {
          const sf = this.sf;
          if (sf < 12) { p.crouch = sf / 12; p.lean = -0.25 * sf / 12; p.legs = [0.3, -0.3]; }
          else if (sf < 40) { p.whole = Math.PI / 2; p.wholeCY = -62; }
          else {
            const k = clamp((sf - 40) / 24, 0, 1);
            p.whole = Math.PI / 2 + k * Math.PI * 1.5; // tumble forward and land upright
            p.wholeCY = lerp(-62, standCY, k);
            if (k >= 1) p.whole = null;
          }
        }
        break;
      case 'hitstun': {
        const k = this.stun / this.stunMax;
        p.lean = -0.32 * k; p.legs = [0.12, 0.05]; p.bodyY = 4 * k;
        if (!this.grounded) { p.whole = -0.5; p.wholeCY = standCY; }
        break;
      }
      case 'blockstun':
        p.lean = -0.08; p.arm = 0.45; p.armAng = -1.15;
        if (this.input.down) p.crouch = 1;
        break;
      case 'knockdown': case 'ko':
        if (this.kd === 'fall') {
          p.whole = -clamp(this.t / 16, 0, 1) * Math.PI / 2;
          p.wholeCY = lerp(standCY, lieCY, clamp(this.t / 16, 0, 1));
        } else if (this.kd === 'lie') {
          p.whole = -Math.PI / 2; p.wholeCY = lieCY + (this.t < 6 ? -Math.sin(this.t / 6 * Math.PI) * 10 : 0);
        } else {
          const k = clamp(this.t / 20, 0, 1);
          p.whole = -Math.PI / 2 * (1 - k); p.wholeCY = lerp(lieCY, standCY, k);
          if (k >= 1) p.whole = null;
        }
        break;
      case 'win':
        p.arm = 1; p.armAng = -1.45; p.bodyY = -Math.abs(Math.sin(a * 0.12)) * 14;
        p.legs = [0.1, -0.1]; p.lean = -0.05;
        break;
    }
    return p;
  }

  // ---------------------------------------------------------------- render
  draw(ctx) {
    const ch = this.ch, s = ch.s, p = this.pose, img = this.img;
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
    if (filters.length) ctx.filter = filters.join(' ');

    if (p.whole != null) {
      const cx0 = (ch.w / 2 - ch.ax) * s;
      ctx.translate(cx0, p.wholeCY);
      ctx.rotate(p.whole);
      ctx.translate(-ch.w / 2 * s, -ch.h / 2 * s);
      ctx.scale(s, s);
      const top = ch.hasHat && !p.hatOn ? ch.hatY : 0;
      ctx.drawImage(img, 0, top, ch.w, ch.h - top, 0, top, ch.w, ch.h - top);
      if (ch.hasHat && !p.hatOn) this.drawDome(ctx);
    } else {
      const lsy = this.legSY(p);
      const hip = this.hipLocalY(p);
      // legs (back first)
      for (const i of [0, 1]) {
        const [px] = ch.legPivots[i];
        const x0 = i === 0 ? 0 : ch.legSplit, x1 = i === 0 ? ch.legSplit + 6 : ch.w;
        const top = ch.hipY - 6;
        ctx.save();
        ctx.translate((px - ch.ax) * s, hip);
        ctx.rotate(p.legs[i]);
        ctx.scale(1, this.legLen(i, p));
        ctx.drawImage(img, x0, top, x1 - x0, ch.h - top, (x0 - px) * s, (top - ch.hipY) * s, (x1 - x0) * s, (ch.h - top) * s);
        ctx.restore();
      }
      // upper body
      ctx.save();
      ctx.translate(0, hip);
      ctx.rotate(p.lean);
      const top = ch.hasHat ? ch.hatY : 0;
      const bot = ch.hipY + 10;
      if (ch.frontal && this.facing < 0) {
        // front-facing mascot: un-mirror the torso so logos read correctly
        ctx.save(); ctx.scale(-1, 1);
        ctx.drawImage(img, 0, top, ch.w, bot - top, -(ch.w - ch.ax) * s, (top - ch.hipY) * s, ch.w * s, (bot - top) * s);
        ctx.restore();
      } else ctx.drawImage(img, 0, top, ch.w, bot - top, -ch.ax * s, (top - ch.hipY) * s, ch.w * s, (bot - top) * s);
      if (ch.hasHat) {
        ctx.save();
        ctx.translate(-ch.ax * s, -ch.hipY * s);
        ctx.scale(s, s);
        if (p.hatOn) {
          const [hx, hy, hw, hh] = ch.hatSrc;
          ctx.drawImage(img, hx, hy, hw, hh, hx, hy, hw, hh);
        } else this.drawDome(ctx);
        ctx.restore();
      }
      ctx.restore();
      // procedural arm
      if (p.arm > 0.02) this.drawArm(ctx, p);
    }
    ctx.restore();
  }

  drawDome(ctx) {
    const d = this.ch.dome;
    ctx.fillStyle = d.color;
    ctx.beginPath(); ctx.ellipse(d.x, d.y, d.rx, d.ry, 0, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(d.x - 16, d.y - 14, 14, 5, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3a2a20'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(d.x - 4, d.y - d.ry); ctx.quadraticCurveTo(d.x + 6, d.y - d.ry - 14, d.x + 14, d.y - d.ry - 4); ctx.stroke();
  }

  drawArm(ctx, p) {
    const ch = this.ch, s = ch.s;
    const [sx, sy] = this.shoulderLocal(p);
    const [hx, hy] = this.handPos(p);
    ctx.lineCap = 'round';
    ctx.strokeStyle = ch.sleeveDark; ctx.lineWidth = ch.armW * s + 4;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.strokeStyle = ch.sleeve; ctx.lineWidth = ch.armW * s;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); ctx.stroke();
    // highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = ch.armW * s * 0.3;
    ctx.beginPath(); ctx.moveTo(sx, sy - ch.armW * s * 0.2); ctx.lineTo(hx, hy - ch.armW * s * 0.2); ctx.stroke();
    if (ch.id === 'arbie') { // white shirt cuff
      const k = 0.88;
      ctx.strokeStyle = '#f4f4f0'; ctx.lineWidth = ch.armW * s * 0.85; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(lerp(sx, hx, k), lerp(sy, hy, k)); ctx.lineTo(lerp(sx, hx, 0.97), lerp(sy, hy, 0.97)); ctx.stroke();
    } else { // green glove cuff
      const k = 0.85;
      ctx.strokeStyle = '#5fbf3a'; ctx.lineWidth = ch.armW * s * 1.1; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(lerp(sx, hx, k), lerp(sy, hy, k)); ctx.lineTo(lerp(sx, hx, 0.93), lerp(sy, hy, 0.93)); ctx.stroke();
    }
    const r = ch.handR * s;
    ctx.fillStyle = ch.hand; ctx.strokeStyle = ch.handDark; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(hx, hy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // knuckle lines
    ctx.strokeStyle = ch.handDark; ctx.lineWidth = 1.2;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath(); ctx.moveTo(hx + r * 0.35, hy + i * r * 0.45); ctx.lineTo(hx + r * 0.85, hy + i * r * 0.45); ctx.stroke();
    }
    if (p.hatInHand) {
      const [hx0, hy0, hw, hh] = ch.hatSrc;
      ctx.save(); ctx.translate(hx, hy); ctx.rotate(p.armAng + Math.PI / 2);
      ctx.drawImage(this.img, hx0, hy0, hw, hh, -hw * s / 2, -hh * s * 0.9, hw * s, hh * s);
      ctx.restore();
    }
  }
}

class HatProjectile {
  constructor(game, owner, x, y) {
    this.game = game; this.owner = owner;
    this.x = x; this.y = y; this.vx = 8.5 * owner.facing; this.t = 0;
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
      this.y += Math.sin(this.t * 0.15) * 0.6;
      if (this.t > 46 || this.x < -40 || this.x > 1000) this.returning = true;
    } else {
      const o = this.owner;
      const tx = o.x, ty = o.y - o.ch.h * o.ch.s * 0.85;
      const dx = tx - this.x, dy = ty - this.y, d = Math.hypot(dx, dy);
      const sp = Math.min(11, 4 + this.t * 0.08);
      if (d < 18) { this.dead = true; o.hatOut = false; SFX.play('coin'); return; }
      this.x += dx / d * sp; this.y += dy / d * sp;
    }
    if (this.t % 9 === 0) SFX.play('whoosh');
  }
  draw(ctx) {
    const o = this.owner, ch = o.ch, s = ch.s;
    const [hx, hy, hw, hh] = ch.hatSrc;
    ctx.save();
    if (o.alt) ctx.filter = 'hue-rotate(150deg)';
    this.trail.forEach(([tx, ty], i) => {
      ctx.globalAlpha = (i + 1) / this.trail.length * 0.25;
      ctx.drawImage(o.img, hx, hy, hw, hh, tx - hw * s / 2, ty - hh * s / 2, hw * s, hh * s);
    });
    ctx.globalAlpha = 1;
    ctx.translate(this.x, this.y);
    ctx.rotate(Math.sin(this.spin) * 0.25);
    ctx.scale(0.55 + 0.45 * Math.abs(Math.cos(this.spin)), 1);
    ctx.drawImage(o.img, hx, hy, hw, hh, -hw * s / 2, -hh * s / 2, hw * s, hh * s);
    ctx.restore();
  }
}
