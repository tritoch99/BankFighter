// Dev-only helpers for stepping the game frame by frame from the browser console.
// Load with:  const s=document.createElement('script'); s.src='tools/debug-harness.js'; document.body.append(s);
window.step = (n, keys = [], held = []) => {
  for (let i = 0; i < n; i++) {
    if (i === 0) keys.forEach(k => Input.pressed.add(k));
    held.forEach(k => Input.held.add(k));
    Game.update(); Input.endFrame();
  }
  held.forEach(k => Input.held.delete(k));
  Game.draw();
};
window.setup = (c1 = 'arbie', c2 = 'green') => {
  Game.frozen = true; Game.mode = '2p'; Game.startMatch(c1, c2); step(100);
  const [a, b] = Game.fighters; a.x = 380; b.x = 560; Game.debug = true;
  return [a, b];
};
window.cells = [];
// run each [label, fn, c1, c2] scenario and snapshot the area around the fighters
window.sheet = scenarios => {
  window.cells = []; const info = [];
  scenarios.forEach(([label, fn, c1, c2], i) => {
    const [a, b] = setup(c1, c2); fn(a, b); Game.bigText = null; Game.draw();
    info.push(`${i} ${label}: A ${a.state} ${a.pose.frame} | B ${b.state} ${b.pose.frame} hp${b.hp.toFixed(1)} A.hp${a.hp.toFixed(1)}`);
    const c = document.createElement('canvas'); c.width = 1200; c.height = 600; const g = c.getContext('2d');
    const cx = Math.max(0, Math.min(960 - 600, (a.x + b.x) / 2 - 300));
    g.drawImage(Game.canvas, cx * 2, 170 * 2, 600 * 2, 300 * 2, 0, 0, 1200, 600);
    g.fillStyle = '#ff0'; g.font = 'bold 28px Arial'; g.fillText(label, 10, 32);
    cells.push(c.toDataURL());
  });
  show(0); return info.join('\n');
};
window.showURL = u => {
  let im = document.getElementById('sheet');
  if (!im) {
    im = document.createElement('img'); im.id = 'sheet';
    im.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;object-fit:contain;background:#222;z-index:9';
    document.body.appendChild(im);
  }
  im.src = u; im.style.display = 'block';
};
window.show = i => { showURL(cells[i]); return i; };
window.hideSheet = () => { const im = document.getElementById('sheet'); if (im) im.style.display = 'none'; };
