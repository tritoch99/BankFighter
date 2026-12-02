// CPU opponent: produces a virtual input each frame.
class CPU {
  constructor(me, opp, level = 1) {
    this.me = me; this.opp = opp;
    this.plan = null; this.timer = 20; this.blockRoll = null; this.antiAirRoll = null;
    this.setLevel(level);
  }
  setLevel(l) {
    this.block = [0.3, 0.5, 0.72][l] ?? 0.5;
    this.aggro = [0.6, 0.85, 1.0][l] ?? 0.85;
    this.react = [16, 10, 6][l] ?? 10;
  }

  input(game) {
    const me = this.me, opp = this.opp;
    const inp = { left: false, right: false, up: false, down: false, punch: false, kick: false, special: false };
    const dx = opp.x - me.x, dist = Math.abs(dx);
    const fwd = dx > 0 ? 'right' : 'left', back = dx > 0 ? 'left' : 'right';

    // --- reactive defence
    const oppAtk = (opp.state === 'attack' || opp.state === 'special') && dist < 280;
    const proj = game.projectiles.find(p => p.owner === opp && p.canHit() &&
      Math.sign(me.x - p.x) === Math.sign(p.vx) && Math.abs(me.x - p.x) < 280);
    if ((oppAtk || proj) && me.canBlock()) {
      if (this.blockRoll === null) this.blockRoll = Math.random();
      // dash specials (torpedo, belly slide) pass under a thrown hat
      if (proj && me.ch.dash && this.blockRoll < 0.35 && Math.abs(me.x - proj.x) < 240) {
        inp.special = true; this.blockRoll = 1; return inp;
      }
      if (proj && this.blockRoll > 0.85) { inp.up = true; inp[fwd] = true; return inp; }
      if (this.blockRoll < this.block) {
        inp[back] = true;
        const lowSpecial = opp.state === 'special' && MOVES[opp.ch.special].level === 'low';
        inp.down = !!(opp.move && opp.move.level === 'low') || (opp.state === 'attack' && opp.move && opp.move.crouch) || lowSpecial;
        return inp;
      }
    } else if (!oppAtk && !proj) this.blockRoll = null;

    // anti-air
    if (!opp.grounded && opp.vy > -4 && dist < 150 && me.grounded && ['idle', 'walk', 'crouch'].includes(me.state)) {
      if (this.antiAirRoll === null) this.antiAirRoll = Math.random();
      if (this.antiAirRoll < 0.4 * this.aggro) {
        inp[me.ch.rise && this.antiAirRoll < 0.28 * this.aggro ? 'special' : 'punch'] = true;   // uppercut as anti-air
        this.antiAirRoll = 1; return inp;
      }
    } else if (opp.grounded) this.antiAirRoll = null;

    // air attack when coming down near the opponent
    if (!me.grounded && me.state === 'jump' && me.vy > 0 && dist < 150 && Math.random() < 0.25) {
      inp[Math.random() < 0.6 ? 'kick' : 'punch'] = true;
      return inp;
    }

    if (this.timer-- <= 0 || !this.plan) this.choose(dist, game);
    const p = this.plan;
    if (!p) return inp;
    p.f++;
    switch (p.type) {
      case 'walk': inp[p.dir === 'fwd' ? fwd : back] = true; break;
      case 'crouch': inp.down = true; break;
      case 'jump': if (p.f === 1) { inp.up = true; if (p.dir) inp[p.dir === 'fwd' ? fwd : back] = true; } break;
      case 'press': if (p.f === 1) { inp[p.btn] = true; if (p.down) inp.down = true; } else if (p.down) inp.down = true; break;
    }
    return inp;
  }

  choose(dist, game) {
    const me = this.me, r = Math.random(), A = this.aggro;
    const rnd = (a, b) => a + Math.floor(Math.random() * (b - a));
    let plan;
    if (dist > 330) {
      if (me.ch.special === 'hat' && !me.hatOut && r < 0.3 * A) plan = { type: 'press', btn: 'special', len: 30 };
      else if (me.ch.dash && r < 0.08 * A) plan = { type: 'press', btn: 'special', len: 50 };
      else if (r < 0.65) plan = { type: 'walk', dir: 'fwd', len: rnd(20, 45) };
      else if (r < 0.78) plan = { type: 'jump', dir: 'fwd', len: 45 };
      else plan = { type: 'wait', len: rnd(10, 25) };
    } else if (dist > 150) {
      if (!me.ch.rise && r < 0.18 * A) plan = { type: 'press', btn: 'special', len: me.ch.special === 'hat' ? 30 : 60 };
      else if (r < 0.58) plan = { type: 'walk', dir: 'fwd', len: rnd(10, 25) };
      else if (r < 0.74 * A) plan = { type: 'jump', dir: 'fwd', len: 45 };
      else if (r < 0.84) plan = { type: 'walk', dir: 'back', len: rnd(10, 20) };
      else plan = { type: 'wait', len: rnd(6, 18) };
    } else {
      if (me.ch.rise && r < 0.06 * A) plan = { type: 'press', btn: 'special', len: 50 };
      else if (r < 0.22 * A) plan = { type: 'press', btn: 'punch', len: 16 };
      else if (r < 0.42 * A) plan = { type: 'press', btn: 'kick', len: 24 };
      else if (r < 0.54 * A) plan = { type: 'press', btn: 'kick', down: true, len: 32 };
      else if (r < 0.62 * A) plan = { type: 'press', btn: 'punch', down: true, len: 16 };
      else if (r < 0.74) plan = { type: 'walk', dir: 'back', len: rnd(10, 20) };
      else if (r < 0.8) plan = { type: 'jump', dir: 'back', len: 40 };
      else if (r < 0.9) plan = { type: 'crouch', len: rnd(8, 20) };
      else plan = { type: 'wait', len: rnd(6, 14) };
    }
    plan.f = 0;
    this.plan = plan;
    this.timer = plan.len + rnd(0, this.react);
  }
}
