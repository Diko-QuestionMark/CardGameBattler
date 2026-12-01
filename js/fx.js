let canvas = null;
let ctx = null;
let particles = [];
let trails = [];
let rafId = null;
let getDragStateFn = () => null;

export function initFx(canvasEl, getDragState) {
  canvas = canvasEl;
  ctx = canvas.getContext('2d');
  getDragStateFn = getDragState;
  resizeCanvas();
  if (rafId) cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(tickCanvas);
}

export function resizeCanvas() {
  if (!canvas || !ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export function burstAt(x, y, colors, count = 22) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 2 + Math.random() * 5.5;
    particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 1,
      size: 3.5 + Math.random() * 4.5,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1,
      gravity: 0.14
    });
  }
}

export function burstElement(domEl, colors, count = 20) {
  if (!domEl) return;
  const r = domEl.getBoundingClientRect();
  burstAt(r.left + r.width / 2, r.top + r.height / 2, colors, count);
}

export function floatNumber(domEl, text, cls = 'dmg') {
  if (!domEl) return;
  const r = domEl.getBoundingClientRect();
  const div = document.createElement('div');
  div.className = 'float-num ' + cls;
  div.textContent = text;
  div.style.left = (r.left + r.width / 2) + 'px';
  div.style.top = (r.top + r.height / 3) + 'px';
  document.body.appendChild(div);
  setTimeout(() => div.remove(), 860);
}

export function flashBetweenElements(fromEl, toEl, color = '#ef4444') {
  if (!fromEl || !toEl) return;
  const r1 = fromEl.getBoundingClientRect();
  const r2 = toEl.getBoundingClientRect();
  trails.push({
    x1: r1.left + r1.width / 2,
    y1: r1.top + r1.height / 2,
    x2: r2.left + r2.width / 2,
    y2: r2.top + r2.height / 2,
    color,
    alpha: 1
  });
}

function drawTrails() {
  for (let i = trails.length - 1; i >= 0; i--) {
    const tr = trails[i];
    tr.alpha -= 0.026;
    if (tr.alpha <= 0) {
      trails.splice(i, 1);
      continue;
    }
    ctx.save();
    const mx = (tr.x1 + tr.x2) / 2;
    const my = Math.min(tr.y1, tr.y2) - 36;
    ctx.globalAlpha = Math.max(0, tr.alpha);
    ctx.strokeStyle = tr.color;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.shadowColor = tr.color;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(tr.x1, tr.y1);
    ctx.quadraticCurveTo(mx, my, tr.x2, tr.y2);
    ctx.stroke();

    const angle = Math.atan2(tr.y2 - my, tr.x2 - mx);
    const headLen = 15;
    ctx.fillStyle = tr.color;
    ctx.beginPath();
    ctx.moveTo(tr.x2, tr.y2);
    ctx.lineTo(tr.x2 - headLen * Math.cos(angle - Math.PI / 6), tr.y2 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(tr.x2 - headLen * Math.cos(angle + Math.PI / 6), tr.y2 - headLen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawDragArrow() {
  const dragState = getDragStateFn();
  if (!dragState || !dragState.active) return;
  if (dragState.mode !== 'attack' && dragState.mode !== 'spell') return;

  const x1 = dragState.startX;
  const y1 = dragState.startY;
  const x2 = dragState.curX;
  const y2 = dragState.curY;
  const color = dragState.arrowColor || '#ef4444';

  ctx.save();
  const mx = (x1 + x2) / 2;
  const my = Math.min(y1, y2) - 42;

  ctx.strokeStyle = color;
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.setLineDash([10, 7]);
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(mx, my, x2, y2);
  ctx.stroke();

  const angle = Math.atan2(y2 - my, x2 - mx);
  const headLen = 15;
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x2, y2, 11, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function tickCanvas() {
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  drawDragArrow();
  drawTrails();
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += p.gravity;
    p.alpha -= 0.022;
    if (p.alpha <= 0) {
      particles.splice(i, 1);
      continue;
    }
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  rafId = requestAnimationFrame(tickCanvas);
}
