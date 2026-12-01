// Financial-district-at-dusk stage. Static parts are pre-rendered once.
const Stage = {
  bg: null,
  crowd: [],
  tickerX: 0,
  tickerText: '',
  excite: 0,

  build(scale) {
    const c = document.createElement('canvas');
    c.width = 960 * scale; c.height = 540 * scale;
    const g = c.getContext('2d');
    g.scale(scale, scale);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

    // sky
    const sky = g.createLinearGradient(0, 0, 0, 470);
    sky.addColorStop(0, '#0a0d24'); sky.addColorStop(0.45, '#2c2152');
    sky.addColorStop(0.8, '#8c3f55'); sky.addColorStop(1, '#e5874a');
    g.fillStyle = sky; g.fillRect(0, 0, 960, 470);
    // stars
    for (let i = 0; i < 80; i++) {
      g.fillStyle = `rgba(255,255,255,${0.3 + rnd() * 0.6})`;
      g.fillRect(rnd() * 960, rnd() * 200, 1.5, 1.5);
    }
    // moon
    g.fillStyle = 'rgba(255,240,210,0.9)';
    g.beginPath(); g.arc(800, 80, 26, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#18153a'; g.beginPath(); g.arc(812, 72, 24, 0, Math.PI * 2); g.fill();

    const windows = (x, y, w, h, color, density) => {
      for (let wy = y + 8; wy < y + h - 6; wy += 11)
        for (let wx = x + 6; wx < x + w - 6; wx += 9)
          if (rnd() < density) { g.fillStyle = color; g.fillRect(wx, wy, 5, 6); }
    };
    // far skyline
    for (let x = -10; x < 970;) {
      const w = 30 + rnd() * 50, h = 120 + rnd() * 170;
      g.fillStyle = '#1a1838'; g.fillRect(x, 470 - h, w, h);
      windows(x, 470 - h, w, h, 'rgba(255,214,140,0.35)', 0.25);
      x += w + 2;
    }
    // bank towers
    const tower = (x, w, h, glass1, glass2, sign, signColor) => {
      const top = 470 - h;
      const gr = g.createLinearGradient(x, 0, x + w, 0);
      gr.addColorStop(0, glass1); gr.addColorStop(1, glass2);
      g.fillStyle = gr; g.fillRect(x, top, w, h);
      g.strokeStyle = 'rgba(255,255,255,0.08)';
      for (let yy = top; yy < 470; yy += 14) { g.beginPath(); g.moveTo(x, yy); g.lineTo(x + w, yy); g.stroke(); }
      for (let xx = x; xx < x + w; xx += 18) { g.beginPath(); g.moveTo(xx, top); g.lineTo(xx, 470); g.stroke(); }
      windows(x, top + 40, w, h - 40, 'rgba(255,240,200,0.5)', 0.3);
      // sign
      g.save();
      g.shadowColor = signColor; g.shadowBlur = 18;
      g.fillStyle = signColor; g.font = 'bold 15px Impact, Arial Black, sans-serif';
      g.textAlign = 'center'; g.fillText(sign, x + w / 2, top + 24);
      g.restore();
      // antenna
      g.fillStyle = '#111'; g.fillRect(x + w / 2 - 1, top - 30, 2, 30);
      g.fillStyle = '#f33'; g.beginPath(); g.arc(x + w / 2, top - 30, 3, 0, Math.PI * 2); g.fill();
    };
    tower(70, 150, 360, '#1d3f7a', '#0e2147', 'ROYAL BANCSTER', '#6fb0ff');
    tower(380, 110, 260, '#2a2a40', '#15152a', 'MORTGAGE CENTRE', '#ffd36f');
    tower(720, 160, 340, '#1f6b2c', '#0d3a15', 'GREENBACK BANK', '#7dff6b');

    // ticker building band
    g.fillStyle = '#121218'; g.fillRect(0, 318, 960, 34);
    g.fillStyle = '#05050a'; g.fillRect(0, 322, 960, 26);

    // street-level storefront wall
    const wall = g.createLinearGradient(0, 352, 0, 470);
    wall.addColorStop(0, '#2a2630'); wall.addColorStop(1, '#3c3540');
    g.fillStyle = wall; g.fillRect(0, 352, 960, 118);
    for (let x = 20; x < 960; x += 160) {
      g.fillStyle = 'rgba(255,220,150,0.18)'; g.fillRect(x, 372, 120, 70);
      g.strokeStyle = '#151218'; g.lineWidth = 4; g.strokeRect(x, 372, 120, 70);
      g.fillStyle = '#151218'; g.fillRect(x + 58, 372, 4, 70);
    }
    // ATM signs
    g.font = 'bold 12px Arial'; g.textAlign = 'center';
    [100, 580].forEach(x => {
      g.fillStyle = '#ffd84a'; g.fillRect(x - 22, 358, 44, 13);
      g.fillStyle = '#222'; g.fillText('ATM', x, 369);
    });

    // ground (marble plaza)
    const gr = g.createLinearGradient(0, 470, 0, 540);
    gr.addColorStop(0, '#6f6872'); gr.addColorStop(1, '#3a343c');
    g.fillStyle = gr; g.fillRect(0, 470, 960, 70);
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1;
    for (let i = -20; i < 40; i++) {
      g.beginPath(); g.moveTo(480 + i * 60, 540); g.lineTo(480 + i * 24, 470); g.stroke();
    }
    for (let y = 478; y < 540; y += (y - 460) * 0.35) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(960, y); g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(0, 470, 960, 3);

    this.bg = c;

    // crowd of suits
    this.crowd = [];
    for (let i = 0; i < 26; i++) {
      this.crowd.push({
        x: 10 + i * 37 + (rnd() * 14 - 7), h: 34 + rnd() * 10,
        ph: rnd() * 6, c: ['#1c1c28', '#262033', '#1d2a22', '#2b2424'][i % 4],
        tie: ['#c33', '#3a6', '#36c', '#cb3'][(i * 7) % 4],
        sign: rnd() < 0.22 ? ['REFI!', 'LOCK IT!', '5YR FIXED', 'SOLD!', '0 DOWN?', 'APR!'][(i * 3) % 6] : null,
      });
    }
  },

  update(game) {
    this.tickerX -= 1.6;
    this.excite *= 0.97;
    if (game.fighters && game.anim % 30 === 0) {
      const [a, b] = game.fighters;
      const px = f => (40 + f.hp * 0.9).toFixed(2);
      const ch = f => { const d = f.hp - 100; return d >= 0 ? '▲ 0.00%' : '▼ ' + (-d * 0.37).toFixed(2) + '%'; };
      const sym = f => f.ch.id === 'arbie' ? 'RBNK' : 'GRNB';
      this.tickerText = `${sym(a)} ${px(a)} ${ch(a)}     ${sym(b)} ${px(b)} ${ch(b)}     ` +
        `5YR FIXED 4.79% ▲     PRIME 4.95% ▼     VARIABLE 5.10% ▲     HELOC 6.20% ▲     ` +
        `HOUSING STARTS 241K ▲     RENEWALS DUE ▲▲▲     MARKET VOLATILITY: ${game.volatility()}     `;
    }
  },

  draw(ctx, game) {
    ctx.drawImage(this.bg, 0, 0, 960, 540);
    // ticker
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 322, 960, 26); ctx.clip();
    ctx.font = 'bold 18px "Courier New", monospace';
    ctx.textBaseline = 'middle';
    const text = this.tickerText || 'MARKETS OPEN     ';
    const w = ctx.measureText(text).width;
    if (this.tickerX < -w) this.tickerX += w;
    ctx.shadowColor = '#ff9b2a'; ctx.shadowBlur = 8;
    for (let x = this.tickerX; x < 960; x += w) {
      // colour arrows
      let cx = x;
      for (const part of text.split(/(▲+|▼)/)) {
        ctx.fillStyle = part.startsWith('▲') ? '#4dff6a' : part === '▼' ? '#ff4d4d' : '#ffb040';
        ctx.fillText(part, cx, 335);
        cx += ctx.measureText(part).width;
      }
    }
    ctx.restore();
    // crowd
    const a = game.anim;
    for (const p of this.crowd) {
      const bob = Math.abs(Math.sin(a * (0.05 + this.excite * 0.08) + p.ph)) * (2 + this.excite * 6);
      const y = 466 - bob;
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x - 8, y - p.h + 12, 16, p.h - 12);
      ctx.beginPath(); ctx.arc(p.x, y - p.h + 6, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = p.tie; ctx.fillRect(p.x - 1.5, y - p.h + 14, 3, 10);
      if (p.sign) {
        const sy = y - p.h - 18 - bob * 0.5;
        ctx.fillStyle = '#111'; ctx.fillRect(p.x - 1, sy + 10, 2, 16);
        ctx.fillStyle = '#f2eee0'; ctx.fillRect(p.x - 18, sy - 6, 36, 16);
        ctx.fillStyle = '#b11'; ctx.font = 'bold 10px Arial'; ctx.textAlign = 'center';
        ctx.fillText(p.sign, p.x, sy + 6);
      }
    }
  },
};
