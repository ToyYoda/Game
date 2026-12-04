// Turnier: die 12 Minigames (MGT01 bis MGT12) für den 1:1-Modus.
// Jedes Spiel ist ein Modul. Der Host ruft init/step/winner auf, beide Seiten zeichnen mit draw.
// Spielfeld immer 1600 × 900, Spieler 0 = cyan (Host), Spieler 1 = pink (Gast).
(function () {
'use strict';
const AW = 1600, AH = 900, CX = AW / 2, CY = AH / 2;
const HUE = [190, 325];
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const hsl = (h, s, l, a = 1) => 'hsla(' + h + ',' + s + '%,' + l + '%,' + a + ')';

// ---------- Geometrie ----------
function segInter(ax, ay, bx, by, cx, cy, dx, dy) {
  const r1 = bx - ax, r2 = by - ay, s1 = dx - cx, s2 = dy - cy;
  const den = r1 * s2 - r2 * s1;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((cx - ax) * s2 - (cy - ay) * s1) / den;
  const u = ((cx - ax) * r2 - (cy - ay) * r1) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: ax + t * r1, y: ay + t * r2 };
}
function inPoly(x, y, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
function segRect(x1, y1, x2, y2, r) {
  const ex = [[r.x, r.y, r.x + r.w, r.y], [r.x + r.w, r.y, r.x + r.w, r.y + r.h], [r.x, r.y + r.h, r.x + r.w, r.y + r.h], [r.x, r.y, r.x, r.y + r.h]];
  for (const e of ex) if (segInter(x1, y1, x2, y2, e[0], e[1], e[2], e[3])) return true;
  return false;
}
function pushOutRect(p, rad, r) {
  const nx = clamp(p.x, r.x, r.x + r.w), ny = clamp(p.y, r.y, r.y + r.h);
  const dx = p.x - nx, dy = p.y - ny, d = Math.hypot(dx, dy);
  if (d >= rad) return;
  if (d > 0.001) { p.x = nx + dx / d * rad; p.y = ny + dy / d * rad; return; }
  // Mittelpunkt im Rechteck: zur nächsten Kante hinaus
  const l = p.x - r.x, rt = r.x + r.w - p.x, t = p.y - r.y, b = r.y + r.h - p.y, m = Math.min(l, rt, t, b);
  if (m === l) p.x = r.x - rad; else if (m === rt) p.x = r.x + r.w + rad; else if (m === t) p.y = r.y - rad; else p.y = r.y + r.h + rad;
}

// ---------- Bewegung ----------
// Licht folgt dem Zeiger (wie in Lichtschlinge), mit Höchstgeschwindigkeit
function follow(p, tx, ty, dt, max) {
  let vx = (tx - p.x) * 10, vy = (ty - p.y) * 10;
  const s = Math.hypot(vx, vy);
  if (s > max) { vx *= max / s; vy *= max / s; }
  p.vx = vx; p.vy = vy;
  p.x += vx * dt; p.y += vy * dt;
}
function keep(p, x0, y0, x1, y1) { p.x = clamp(p.x, x0, x1); p.y = clamp(p.y, y0, y1); }
function wasd(inp) {
  let x = (inp.k.d ? 1 : 0) - (inp.k.a ? 1 : 0), y = (inp.k.s ? 1 : 0) - (inp.k.w ? 1 : 0);
  const l = Math.hypot(x, y); if (l > 0) { x /= l; y /= l; }
  return { x, y };
}
// Schweif mit Schlingen-Erkennung (Schlingenduell, Revierfieber)
function trailAdd(tr, x, y, max) {
  const last = tr[tr.length - 1];
  if (last && Math.hypot(x - last.x, y - last.y) < 9) return null;
  let poly = null;
  if (last) {
    for (let i = 0; i < tr.length - 3; i++) {
      const a = tr[i], b = tr[i + 1];
      const hit = segInter(last.x, last.y, x, y, a.x, a.y, b.x, b.y);
      if (hit) { poly = [hit, ...tr.slice(i + 1)]; break; }
    }
  }
  if (poly) { tr.length = 0; tr.push({ x, y }); return poly.length >= 3 ? poly : null; }
  tr.push({ x, y });
  if (tr.length > max) tr.shift();
  return null;
}
function polyArea(poly) { let a = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j].x + poly[i].x) * (poly[j].y - poly[i].y); return Math.abs(a / 2); }

// ---------- Zeichnen ----------
function glow(c, x, y, r, h, a = 1, l = 62) {
  const g = c.createRadialGradient(x, y, 0, x, y, r * 2.6);
  g.addColorStop(0, hsl(h, 100, 92, a));
  g.addColorStop(0.28, hsl(h, 100, l, a * 0.9));
  g.addColorStop(1, hsl(h, 100, l, 0));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 2.6, 0, TAU); c.fill();
}
function light(c, p, i, own, a = 1) {
  glow(c, p.x, p.y, 13, HUE[i], a);
  if (own) { c.strokeStyle = hsl(HUE[i], 100, 85, 0.5 * a); c.lineWidth = 1.5; c.beginPath(); c.arc(p.x, p.y, 22, 0, TAU); c.stroke(); }
}
function trailLine(c, tr, h, w = 4, a = 0.9) {
  if (!tr || tr.length < 2) return;
  c.lineCap = c.lineJoin = 'round';
  c.strokeStyle = hsl(h, 100, 65, a * 0.25); c.lineWidth = w * 3.5;
  c.beginPath(); c.moveTo(tr[0].x, tr[0].y); for (const q of tr) c.lineTo(q.x, q.y); c.stroke();
  c.strokeStyle = hsl(h, 100, 72, a); c.lineWidth = w;
  c.beginPath(); c.moveTo(tr[0].x, tr[0].y); for (const q of tr) c.lineTo(q.x, q.y); c.stroke();
}
function ring(c, x, y, r, h, a, w = 2) { c.strokeStyle = hsl(h, 100, 70, a); c.lineWidth = w; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); }
function label(c, s, x, y, size, col, align = 'center') {
  c.font = '800 ' + size + 'px Unbounded, "Arial Black", sans-serif';
  c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(s, x, y);
}
// Abklingzeit als Bogen um das eigene Licht
function cdArc(c, p, frac, h) {
  if (frac <= 0) return;
  c.strokeStyle = hsl(h, 60, 70, 0.55); c.lineWidth = 3;
  c.beginPath(); c.arc(p.x, p.y, 28, -Math.PI / 2, -Math.PI / 2 + TAU * frac); c.stroke();
}
const sec = s => Math.max(0, Math.ceil(s)) + ' s';

// ---------- MGT01 Schlingenduell ----------
const schlingenduell = {
  id: 'MGT01', slug: 'schlingenduell',
  name: { de: 'Schlingenduell', en: 'Loop Duel' },
  goal: { de: 'Fang Gegner mit Schlingen. Mehrere auf einmal zählen viel mehr. Fängst du das andere Licht, klaust du die Hälfte seiner Punkte.', en: 'Catch enemies in loops. Several at once score much more. Loop the other light to steal half its points.' },
  ctrl: { de: 'Maus bewegt, Klick = Schockwelle', en: 'Mouse moves, click = shockwave' },
  init() {
    return { t: 0, dur: 60, nid: 1, spawn: 0, en: [],
      p: [{ x: 400, y: CY, vx: 0, vy: 0, tr: [], sc: 0, inv: 0, cd: 0 }, { x: 1200, y: CY, vx: 0, vy: 0, tr: [], sc: 0, inv: 0, cd: 0 }] };
  },
  step(st, inp, dt, fx) {
    st.t += dt;
    st.spawn -= dt;
    if (st.spawn <= 0 && st.en.length < 18) {
      st.spawn = 0.6;
      for (let k = 0; k < 20; k++) {
        const x = rand(60, AW - 60), y = rand(60, AH - 60);
        if (st.p.every(p => Math.hypot(p.x - x, p.y - y) > 220)) {
          const a = rand(0, TAU), chase = Math.random() < 0.3;
          st.en.push({ id: st.nid++, x, y, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90, k: chase ? 1 : 0, sp: chase ? 110 : 90 });
          break;
        }
      }
    }
    for (const e of st.en) {
      if (e.k === 1) {
        const tgt = dist(e, st.p[0]) < dist(e, st.p[1]) ? st.p[0] : st.p[1];
        const a = Math.atan2(tgt.y - e.y, tgt.x - e.x);
        e.vx += Math.cos(a) * 260 * dt; e.vy += Math.sin(a) * 260 * dt;
      }
      const s = Math.hypot(e.vx, e.vy);
      if (s > e.sp) { const f = Math.max(e.sp / s, 1 - dt * 2); e.vx *= f; e.vy *= f; }
      e.x += e.vx * dt; e.y += e.vy * dt;
      if (e.x < 20 || e.x > AW - 20) { e.vx *= -1; e.x = clamp(e.x, 20, AW - 20); }
      if (e.y < 20 || e.y > AH - 20) { e.vy *= -1; e.y = clamp(e.y, 20, AH - 20); }
    }
    st.p.forEach((p, i) => {
      const o = st.p[1 - i], q = inp[i];
      p.inv = Math.max(0, p.inv - dt); p.cd = Math.max(0, p.cd - dt);
      follow(p, q.mx, q.my, dt, 900); keep(p, 10, 10, AW - 10, AH - 10);
      for (const ev of q.ev) if (ev === 'c' && p.cd <= 0) {
        p.cd = 3;
        fx.push({ k: 'wave', x: p.x, y: p.y, h: HUE[i] });
        for (const e of st.en) {
          const d = dist(e, p);
          if (d < 220 && d > 0) { e.vx += (e.x - p.x) / d * 520; e.vy += (e.y - p.y) / d * 520; }
        }
      }
      const poly = trailAdd(p.tr, p.x, p.y, 70);
      if (poly) {
        const caught = st.en.filter(e => inPoly(e.x, e.y, poly));
        if (caught.length) {
          st.en = st.en.filter(e => !caught.includes(e));
          const n = caught.length, pts = 10 * n * n;
          p.sc += pts;
          for (const e of caught) fx.push({ k: 'pop', x: e.x, y: e.y, h: HUE[i] });
          fx.push({ k: 'text', x: p.x, y: p.y - 30, s: '+' + pts, h: HUE[i] });
        }
        if (o.inv <= 0 && inPoly(o.x, o.y, poly)) {
          const steal = Math.floor(o.sc / 2);
          o.sc -= steal; p.sc += steal + 20; o.tr.length = 0; o.inv = 1.2;
          fx.push({ k: 'steal', x: o.x, y: o.y, h: HUE[i] });
          fx.push({ k: 'text', x: o.x, y: o.y - 30, s: '−' + steal, h: HUE[1 - i] });
        }
        if (caught.length || poly) fx.push({ k: 'loop', x: p.x, y: p.y, h: HUE[i], big: caught.length });
      }
      if (p.inv <= 0) for (const e of st.en) if (dist(e, p) < 24) {
        p.sc = Math.floor(p.sc * 0.75); p.inv = 1.5; p.tr.length = 0;
        st.en = st.en.filter(x => x !== e);
        fx.push({ k: 'hurt', x: p.x, y: p.y, h: HUE[i] });
        break;
      }
    });
  },
  winner(st) { if (st.t >= st.dur && st.p[0].sc !== st.p[1].sc) return st.p[0].sc > st.p[1].sc ? 0 : 1; return -1; },
  hud(st) { return { a: st.p[0].sc, b: st.p[1].sc, mid: st.t >= st.dur ? 'overtime' : sec(st.dur - st.t) }; },
  draw(c, st, me) {
    for (const e of st.en) {
      c.save(); c.translate(e.x, e.y);
      if (e.k === 1) { c.rotate(Math.atan2(e.vy, e.vx)); c.fillStyle = hsl(15, 100, 60); c.shadowColor = hsl(15, 100, 60); c.shadowBlur = 14; c.beginPath(); c.moveTo(14, 0); c.lineTo(-9, 8); c.lineTo(-5, 0); c.lineTo(-9, -8); c.closePath(); c.fill(); }
      else { c.rotate(st.t * 1.5 + e.id); c.strokeStyle = hsl(50, 100, 62); c.shadowColor = hsl(50, 100, 62); c.shadowBlur = 12; c.lineWidth = 3; c.strokeRect(-9, -9, 18, 18); }
      c.restore();
    }
    st.p.forEach((p, i) => {
      trailLine(c, p.tr, HUE[i]);
      light(c, p, i, i === me, p.inv > 0 ? 0.35 + 0.3 * Math.sin(st.t * 30) : 1);
      if (i === me) cdArc(c, p, p.cd / 3, HUE[i]);
    });
  }
};

// ---------- MGT02 Kometenball ----------
const GOAL0 = 250, GOAL1 = 650;
function serveBall(st, dir) { st.b = { x: CX, y: CY, vx: 0, vy: 0 }; st.serve = 1.1; st.sdir = dir; }
const kometenball = {
  id: 'MGT02', slug: 'kometenball',
  name: { de: 'Kometenball', en: 'Comet Ball' },
  goal: { de: 'Verteidige dein Tor am Rand und lenk den Kometen ins andere. Er wird mit jedem Treffer schneller. Wer zuerst 5 Tore hat, gewinnt.', en: 'Guard your goal at the edge and bounce the comet into the other one. It speeds up with every hit. First to 5 goals wins.' },
  ctrl: { de: 'Maus bewegt, Leertaste = Stoß', en: 'Mouse moves, space = strike' },
  init() {
    const st = { t: 0, sc: [0, 0], p: [{ x: 200, y: CY, vx: 0, vy: 0, dash: 0, cd: 0 }, { x: 1400, y: CY, vx: 0, vy: 0, dash: 0, cd: 0 }] };
    serveBall(st, Math.random() < 0.5 ? -1 : 1);
    return st;
  },
  step(st, inp, dt, fx) {
    st.t += dt;
    st.p.forEach((p, i) => {
      const q = inp[i];
      p.dash = Math.max(0, p.dash - dt); p.cd = Math.max(0, p.cd - dt);
      follow(p, q.mx, q.my, dt, 1100);
      if (i === 0) keep(p, 30, 20, CX - 30, AH - 20); else keep(p, CX + 30, 20, AW - 30, AH - 20);
      for (const ev of q.ev) if (ev === ' ' && p.cd <= 0) { p.dash = 0.18; p.cd = 0.8; fx.push({ k: 'wave', x: p.x, y: p.y, h: HUE[i], small: 1 }); }
    });
    const b = st.b;
    if (st.serve > 0) {
      st.serve -= dt;
      if (st.serve <= 0) { const a = rand(-0.5, 0.5); b.vx = Math.cos(a) * 480 * st.sdir; b.vy = Math.sin(a) * 480; }
      return;
    }
    const steps = 3;
    for (let s = 0; s < steps; s++) {
      const h = dt / steps;
      b.x += b.vx * h; b.y += b.vy * h;
      if (b.y < 14) { b.y = 14; b.vy = Math.abs(b.vy); fx.push({ k: 'tick' }); }
      if (b.y > AH - 14) { b.y = AH - 14; b.vy = -Math.abs(b.vy); fx.push({ k: 'tick' }); }
      for (const side of [0, 1]) {
        const out = side === 0 ? b.x < 14 : b.x > AW - 14;
        if (!out) continue;
        if (b.y > GOAL0 && b.y < GOAL1) {
          const scorer = 1 - side;
          st.sc[scorer]++;
          fx.push({ k: 'goal', x: b.x, y: b.y, h: HUE[scorer] });
          serveBall(st, side === 0 ? -1 : 1);
          return;
        }
        b.x = side === 0 ? 14 : AW - 14; b.vx = side === 0 ? Math.abs(b.vx) : -Math.abs(b.vx); fx.push({ k: 'tick' });
      }
      st.p.forEach((p, i) => {
        const r = (p.dash > 0 ? 42 : 30) + 14;
        const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy);
        if (d >= r || d === 0) return;
        const nx = dx / d, ny = dy / d;
        const rel = (b.vx - p.vx) * nx + (b.vy - p.vy) * ny;
        if (rel < 0) {
          let vx = b.vx - 2 * (b.vx * nx + b.vy * ny) * nx + p.vx * 0.35;
          let vy = b.vy - 2 * (b.vx * nx + b.vy * ny) * ny + p.vy * 0.35;
          const away = i === 0 ? 1 : -1;
          if (vx * away < 160) vx = 160 * away;
          const sp = clamp(Math.max(Math.hypot(b.vx, b.vy), 480) * 1.05 * (p.dash > 0 ? 1.25 : 1), 480, 1500);
          const l = Math.hypot(vx, vy); b.vx = vx / l * sp; b.vy = vy / l * sp;
          fx.push({ k: 'hit', x: b.x, y: b.y, h: HUE[i] });
        }
        b.x = p.x + nx * r; b.y = p.y + ny * r;
      });
    }
  },
  winner(st) {
    if (st.sc[0] >= 5) return 0; if (st.sc[1] >= 5) return 1;
    if (st.t >= 90 && st.sc[0] !== st.sc[1]) return st.sc[0] > st.sc[1] ? 0 : 1;
    return -1;
  },
  hud(st) { return { a: st.sc[0], b: st.sc[1], mid: st.t >= 90 ? 'golden' : sec(90 - st.t) }; },
  draw(c, st, me) {
    c.setLineDash([12, 14]); c.strokeStyle = 'rgba(143,134,184,.25)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(CX, 0); c.lineTo(CX, AH); c.stroke(); c.setLineDash([]);
    for (const side of [0, 1]) {
      const x = side === 0 ? 3 : AW - 3;
      c.strokeStyle = hsl(HUE[side], 100, 65); c.shadowColor = hsl(HUE[side], 100, 60); c.shadowBlur = 18; c.lineWidth = 6;
      c.beginPath(); c.moveTo(x, GOAL0); c.lineTo(x, GOAL1); c.stroke(); c.shadowBlur = 0;
    }
    const b = st.b, sp = Math.hypot(b.vx, b.vy);
    if (sp > 1) {
      const g = c.createLinearGradient(b.x, b.y, b.x - b.vx * 0.12, b.y - b.vy * 0.12);
      g.addColorStop(0, hsl(45, 100, 70, 0.8)); g.addColorStop(1, hsl(15, 100, 60, 0));
      c.strokeStyle = g; c.lineWidth = 16; c.lineCap = 'round';
      c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x - b.vx * 0.12, b.y - b.vy * 0.12); c.stroke();
    }
    glow(c, b.x, b.y, 10, 45, st.serve > 0 ? 0.4 + 0.4 * Math.sin(st.t * 20) : 1);
    st.p.forEach((p, i) => {
      const r = p.dash > 0 ? 42 : 30;
      c.fillStyle = hsl(HUE[i], 100, 60, 0.12); c.beginPath(); c.arc(p.x, p.y, r, 0, TAU); c.fill();
      ring(c, p.x, p.y, r, HUE[i], 0.9, 3);
      light(c, p, i, false);
      if (i === me) cdArc(c, p, p.cd / 0.8, HUE[i]);
    });
  }
};

// ---------- MGT03 Revierfieber ----------
const GC = 40, GR = 22, GS = 40, GOY = 10;
const revierfieber = {
  id: 'MGT03', slug: 'revierfieber',
  name: { de: 'Revierfieber', en: 'Turf Fever' },
  goal: { de: 'Wo dein Licht fährt, färbt sich der Boden. Schließt du eine Schlinge, gehört dir die ganze Fläche darin. Am Ende zählt die größere Fläche.', en: 'Wherever your light goes, the floor takes your colour. Close a loop and everything inside is yours. Most area at the end wins.' },
  ctrl: { de: 'Maus bewegt', en: 'Mouse moves' },
  init() {
    const g = new Array(GC * GR).fill(0);
    for (let y = 9; y < 13; y++) for (let x = 3; x < 7; x++) { g[y * GC + x] = 1; g[y * GC + (GC - 1 - x)] = 2; }
    return { t: 0, dur: 75, g, last: -1, p: [{ x: 200, y: CY, vx: 0, vy: 0, tr: [] }, { x: 1400, y: CY, vx: 0, vy: 0, tr: [] }] };
  },
  count(st) { let a = 0, b = 0; for (const v of st.g) { if (v === 1) a++; else if (v === 2) b++; } return [a, b]; },
  step(st, inp, dt, fx) {
    st.t += dt;
    st.p.forEach((p, i) => {
      const q = inp[i];
      follow(p, q.mx, q.my, dt, 480); keep(p, 5, GOY + 5, AW - 5, GOY + GR * GS - 5);
      const cx = Math.floor(p.x / GS), cy = Math.floor((p.y - GOY) / GS);
      if (cx >= 0 && cx < GC && cy >= 0 && cy < GR) st.g[cy * GC + cx] = i + 1;
      const poly = trailAdd(p.tr, p.x, p.y, 130);
      if (poly && polyArea(poly) > 1500) {
        let n = 0;
        for (let y = 0; y < GR; y++) for (let x = 0; x < GC; x++) {
          if (inPoly(x * GS + GS / 2, GOY + y * GS + GS / 2, poly) && st.g[y * GC + x] !== i + 1) { st.g[y * GC + x] = i + 1; n++; }
        }
        if (n) { st.last = i; fx.push({ k: 'loop', x: p.x, y: p.y, h: HUE[i], big: Math.min(5, Math.ceil(n / 8)) }); fx.push({ k: 'text', x: p.x, y: p.y - 30, s: '+' + n, h: HUE[i] }); }
      }
    });
  },
  winner(st) {
    if (st.t < st.dur) return -1;
    const [a, b] = revierfieber.count(st);
    if (a !== b) return a > b ? 0 : 1;
    return st.last;
  },
  hud(st) { const [a, b] = revierfieber.count(st); const n = GC * GR; return { a: Math.round(a / n * 100) + ' %', b: Math.round(b / n * 100) + ' %', mid: sec(st.dur - st.t) }; },
  pack(st) { return Object.assign({}, st, { g: st.g.join('') }); },
  unpack(prev, m) { m.g = Array.from(m.g, Number); return m; },
  draw(c, st, me) {
    for (let y = 0; y < GR; y++) for (let x = 0; x < GC; x++) {
      const v = st.g[y * GC + x];
      if (!v) continue;
      c.fillStyle = hsl(HUE[v - 1], 90, 45, 0.32);
      c.fillRect(x * GS + 1, GOY + y * GS + 1, GS - 2, GS - 2);
    }
    st.p.forEach((p, i) => { trailLine(c, p.tr, HUE[i], 3); light(c, p, i, i === me); });
  }
};

// ---------- MGT04 Funkenraub ----------
const funkenraub = {
  id: 'MGT04', slug: 'funkenraub',
  name: { de: 'Funkenraub', en: 'Spark Heist' },
  goal: { de: 'Sammle Funken. Mit einem Sprint rammst du das andere Licht, dann verliert es ein Drittel seiner Funken.', en: 'Collect sparks. Ram the other light with a sprint and it drops a third of its sparks.' },
  ctrl: { de: 'Maus bewegt, Shift = Sprint', en: 'Mouse moves, shift = sprint' },
  init() {
    const mk = x => ({ x, y: CY, vx: 0, vy: 0, n: 0, sp: 0, cd: 0, inv: 0, kx: 0, ky: 0 });
    return { t: 0, dur: 60, nid: 1, spawn: 0, s: [], p: [mk(300), mk(1300)] };
  },
  step(st, inp, dt, fx) {
    st.t += dt;
    st.spawn -= dt;
    if (st.spawn <= 0 && st.s.length < 22) { st.spawn = 0.32; st.s.push({ id: st.nid++, x: rand(50, AW - 50), y: rand(50, AH - 50), vx: 0, vy: 0 }); }
    for (const s of st.s) { s.x += s.vx * dt; s.y += s.vy * dt; const f = Math.exp(-3 * dt); s.vx *= f; s.vy *= f; s.x = clamp(s.x, 20, AW - 20); s.y = clamp(s.y, 20, AH - 20); }
    st.p.forEach((p, i) => {
      const q = inp[i];
      p.sp = Math.max(0, p.sp - dt); p.cd = Math.max(0, p.cd - dt); p.inv = Math.max(0, p.inv - dt);
      for (const ev of q.ev) if (ev === 's' && p.cd <= 0) { p.sp = 0.35; p.cd = 2.5; fx.push({ k: 'dash', x: p.x, y: p.y, h: HUE[i] }); }
      follow(p, q.mx, q.my, dt, p.sp > 0 ? 1000 : 420);
      p.x += p.kx * dt; p.y += p.ky * dt; const f = Math.exp(-6 * dt); p.kx *= f; p.ky *= f;
      keep(p, 12, 12, AW - 12, AH - 12);
      st.s = st.s.filter(s => {
        if (Math.hypot(s.x - p.x, s.y - p.y) < 30) { p.n++; fx.push({ k: 'pick', x: s.x, y: s.y, h: HUE[i] }); return false; }
        return true;
      });
    });
    for (const i of [0, 1]) {
      const p = st.p[i], o = st.p[1 - i];
      if (p.sp > 0 && o.inv <= 0 && dist(p, o) < 46) {
        const loss = Math.ceil(o.n / 3);
        o.n -= loss; o.inv = 1; p.sp = 0;
        const d = dist(p, o) || 1;
        o.kx = (o.x - p.x) / d * 700; o.ky = (o.y - p.y) / d * 700;
        for (let k = 0; k < loss; k++) { const a = rand(0, TAU), v = rand(250, 480); st.s.push({ id: st.nid++, x: o.x, y: o.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v }); }
        fx.push({ k: 'steal', x: o.x, y: o.y, h: HUE[i] });
        if (loss) fx.push({ k: 'text', x: o.x, y: o.y - 30, s: '−' + loss, h: HUE[1 - i] });
      }
    }
  },
  winner(st) { if (st.t >= st.dur && st.p[0].n !== st.p[1].n) return st.p[0].n > st.p[1].n ? 0 : 1; return -1; },
  hud(st) { return { a: st.p[0].n, b: st.p[1].n, mid: st.t >= st.dur ? 'overtime' : sec(st.dur - st.t) }; },
  draw(c, st, me) {
    for (const s of st.s) {
      const tw = 0.6 + 0.4 * Math.sin(st.t * 8 + s.id);
      glow(c, s.x, s.y, 5, 48, tw);
    }
    st.p.forEach((p, i) => {
      if (p.sp > 0) { c.strokeStyle = hsl(HUE[i], 100, 70, 0.5); c.lineWidth = 10; c.lineCap = 'round'; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.06, p.y - p.vy * 0.06); c.stroke(); }
      light(c, p, i, i === me, p.inv > 0 ? 0.4 + 0.3 * Math.sin(st.t * 30) : 1);
      if (i === me) cdArc(c, p, p.cd / 2.5, HUE[i]);
    });
  }
};

// ---------- MGT05 Lichtsumo ----------
function sumoReset(st) {
  st.rt = 0; st.ph = 'play';
  st.p = [{ x: CX - 160, y: CY, vx: 0, vy: 0, cd: 0 }, { x: CX + 160, y: CY, vx: 0, vy: 0, cd: 0 }];
}
const lichtsumo = {
  id: 'MGT05', slug: 'lichtsumo',
  name: { de: 'Lichtsumo', en: 'Light Sumo' },
  goal: { de: 'Stoß das andere Licht mit der Schockwelle aus dem Ring. Der Ring wird immer kleiner. Wer zuerst 2 Runden gewinnt, siegt.', en: 'Blast the other light out of the ring with your shockwave. The ring keeps shrinking. First to win 2 rounds wins.' },
  ctrl: { de: 'Maus zieht dein Licht, Klick = Schockwelle', en: 'Mouse pulls your light, click = shockwave' },
  init() { const st = { t: 0, w: [0, 0], round: 1, R: 400, pt: 0 }; sumoReset(st); return st; },
  step(st, inp, dt, fx) {
    st.t += dt;
    if (st.ph === 'pause') { st.pt -= dt; if (st.pt <= 0) { st.round++; sumoReset(st); } return; }
    st.rt += dt;
    st.R = Math.max(110, 400 - st.rt * 7);
    st.p.forEach((p, i) => {
      const q = inp[i], o = st.p[1 - i];
      p.cd = Math.max(0, p.cd - dt);
      const dx = q.mx - p.x, dy = q.my - p.y, d = Math.hypot(dx, dy);
      const acc = Math.min(1500, d * 12);
      if (d > 1) { p.vx += dx / d * acc * dt; p.vy += dy / d * acc * dt; }
      const f = Math.exp(-2.2 * dt); p.vx *= f; p.vy *= f;
      for (const ev of q.ev) if (ev === 'c' && p.cd <= 0) {
        p.cd = 1;
        fx.push({ k: 'wave', x: p.x, y: p.y, h: HUE[i] });
        const od = dist(p, o);
        if (od < 230 && od > 0) {
          const imp = 1100 * (1 - od / 230) + 350;
          o.vx += (o.x - p.x) / od * imp; o.vy += (o.y - p.y) / od * imp;
          p.vx -= (o.x - p.x) / od * 150; p.vy -= (o.y - p.y) / od * 150;
          fx.push({ k: 'hit', x: o.x, y: o.y, h: HUE[i] });
        }
      }
    });
    for (const p of st.p) { p.x += p.vx * dt; p.y += p.vy * dt; }
    const [a, b] = st.p, dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d < 48 && d > 0) {
      const nx = dx / d, ny = dy / d, ov = (48 - d) / 2;
      a.x -= nx * ov; a.y -= ny * ov; b.x += nx * ov; b.y += ny * ov;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) { const j = -rel + 120; a.vx -= nx * j; a.vy -= ny * j; b.vx += nx * j; b.vy += ny * j; fx.push({ k: 'tick' }); }
    }
    const out = st.p.map(p => Math.hypot(p.x - CX, p.y - CY) > st.R);
    if (out[0] || out[1]) {
      st.ph = 'pause'; st.pt = 2;
      if (out[0] && out[1]) { st.msg = 'draw'; fx.push({ k: 'hurt', x: CX, y: CY, h: 50 }); st.round--; }
      else { const win = out[0] ? 1 : 0; st.w[win]++; st.msg = win; fx.push({ k: 'goal', x: st.p[1 - win].x, y: st.p[1 - win].y, h: HUE[win] }); }
    }
  },
  winner(st) { if (st.ph === 'pause') return -1; return st.w[0] >= 2 ? 0 : st.w[1] >= 2 ? 1 : -1; },
  hud(st) { return { a: st.w[0], b: st.w[1], mid: 'round:' + st.round }; },
  draw(c, st, me) {
    c.fillStyle = 'rgba(79,240,255,.04)'; c.beginPath(); c.arc(CX, CY, st.R, 0, TAU); c.fill();
    c.strokeStyle = hsl(50, 100, 62, 0.9); c.shadowColor = hsl(50, 100, 60); c.shadowBlur = 20; c.lineWidth = 4;
    c.beginPath(); c.arc(CX, CY, st.R, 0, TAU); c.stroke(); c.shadowBlur = 0;
    st.p.forEach((p, i) => {
      c.fillStyle = hsl(HUE[i], 100, 60, 0.15); c.beginPath(); c.arc(p.x, p.y, 24, 0, TAU); c.fill();
      light(c, p, i, i === me);
      if (i === me) { cdArc(c, p, p.cd, HUE[i]); ring(c, p.x, p.y, 230, HUE[i], 0.07, 1); }
    });
    if (st.ph === 'pause' && st.msg === 'draw') label(c, '↺', CX, CY, 60, 'rgba(255,216,79,.8)');
  }
};

// ---------- MGT06 Spiegelpfad ----------
function pathRound(st) {
  st.seq = [];
  for (let k = 0; k < st.L; k++) {
    let n; do { n = Math.floor(Math.random() * st.nodes.length); } while (k && n === st.seq[k - 1]);
    st.seq.push(n);
  }
  st.ph = 'show'; st.pt = 0; st.prog = [0, 0]; st.done = [-1, -1]; st.fail = [-1, -1]; st.cur = [-1, -1];
}
const spiegelpfad = {
  id: 'MGT06', slug: 'spiegelpfad',
  name: { de: 'Spiegelpfad', en: 'Mirror Path' },
  goal: { de: 'Merk dir, in welcher Reihenfolge die Punkte aufleuchten, und fahr sie danach ab. Jede Runde kommt ein Punkt dazu. Wer sich zuerst vertut, verliert.', en: 'Remember the order in which the points light up, then trace it. Each round adds a point. First to slip up loses.' },
  ctrl: { de: 'Maus bewegt, Punkte nacheinander anfahren', en: 'Mouse moves, touch the points in order' },
  init() {
    const nodes = [];
    while (nodes.length < 10) {
      const n = { x: rand(140, AW - 140), y: rand(130, AH - 110) };
      if (nodes.every(m => dist(m, n) > 250)) nodes.push(n);
    }
    const st = { t: 0, L: 3, tot: [0, 0], nodes, res: -1, p: [{ x: 300, y: CY, vx: 0, vy: 0 }, { x: 1300, y: CY, vx: 0, vy: 0 }] };
    pathRound(st);
    return st;
  },
  step(st, inp, dt, fx) {
    st.t += dt; st.pt += dt;
    st.p.forEach((p, i) => { follow(p, inp[i].mx, inp[i].my, dt, 900); keep(p, 10, 10, AW - 10, AH - 10); });
    if (st.ph === 'pause') {
      if (st.pt > 1.6) pathRound(st);
      return;
    }
    if (st.ph === 'show') {
      const k = Math.floor(st.pt / 0.65);
      if (k !== st.shown && k < st.L) { st.shown = k; fx.push({ k: 'note', n: k }); }
      if (st.pt > st.L * 0.65 + 0.4) {
        st.ph = 'go'; st.pt = 0; st.shown = -1;
        st.p.forEach((p, i) => { st.cur[i] = st.nodes.findIndex(n => dist(n, p) < 60); });
      }
      return;
    }
    const limit = st.L * 1.4 + 3;
    st.p.forEach((p, i) => {
      if (st.done[i] >= 0 || st.fail[i] >= 0) return;
      const j = st.nodes.findIndex(n => dist(n, p) < 40);
      if (j >= 0 && j !== st.cur[i]) {
        st.cur[i] = j;
        if (j === st.seq[st.prog[i]]) {
          st.prog[i]++;
          fx.push({ k: 'pick', x: st.nodes[j].x, y: st.nodes[j].y, h: HUE[i], only: i });
          if (st.prog[i] >= st.L) st.done[i] = st.pt;
        } else { st.fail[i] = st.pt; fx.push({ k: 'hurt', x: p.x, y: p.y, h: HUE[i] }); }
      } else if (j < 0 && st.nodes.every(n => dist(n, p) > 60)) st.cur[i] = -1;
      if (st.pt > limit && st.done[i] < 0 && st.fail[i] < 0) st.fail[i] = st.pt;
    });
    const fin = i => st.done[i] >= 0 || st.fail[i] >= 0;
    if (!fin(0) || !fin(1)) return;
    const d0 = st.done[0] >= 0, d1 = st.done[1] >= 0;
    if (d0 && d1) {
      st.tot[0] += st.done[0]; st.tot[1] += st.done[1];
      if (st.L >= 10) { st.res = st.tot[0] <= st.tot[1] ? 0 : 1; return; }
      st.L++; st.ph = 'pause'; st.pt = 0; fx.push({ k: 'loop', x: CX, y: CY, h: 50, big: 1 });
    } else if (d0 !== d1) st.res = d0 ? 0 : 1;
    else if (st.prog[0] !== st.prog[1]) st.res = st.prog[0] > st.prog[1] ? 0 : 1;
    else if (st.fail[0] !== st.fail[1]) st.res = st.fail[0] > st.fail[1] ? 0 : 1;
    else { st.ph = 'pause'; st.pt = 0; }
  },
  winner(st) { return st.res; },
  hud(st) { return { a: st.prog[0] + '/' + st.L, b: st.prog[1] + '/' + st.L, mid: st.ph === 'show' ? 'watch' : st.ph === 'go' ? 'go' : 'len:' + st.L }; },
  draw(c, st, me) {
    const lit = st.ph === 'show' ? Math.floor(st.pt / 0.65) : -1;
    const mine = me >= 0 ? me : 0;
    st.nodes.forEach((n, j) => {
      const on = lit >= 0 && lit < st.L && st.seq[lit] === j && st.pt % 0.65 < 0.5;
      ring(c, n.x, n.y, 40, on ? 50 : 260, on ? 1 : 0.45, on ? 5 : 2);
      if (on) glow(c, n.x, n.y, 22, 50);
      if (st.ph === 'go' && me >= 0) {
        // eigene Fortschritte zeigen
        const idx = st.seq.slice(0, st.prog[mine]).lastIndexOf(j);
        if (idx >= 0) glow(c, n.x, n.y, 10, HUE[mine], 0.6);
      }
    });
    // Im Nachfahren ist das andere Licht unsichtbar, damit niemand abschaut
    st.p.forEach((p, i) => {
      if (st.ph === 'go' && me >= 0 && i !== me) return;
      const bad = st.fail[i] >= 0, ok = st.done[i] >= 0;
      light(c, p, i, i === me, bad ? 0.3 : 1);
      if (ok) ring(c, p.x, p.y, 30, 140, 0.9, 3);
    });
    if (st.ph === 'go' && me >= 0) {
      const o = 1 - me, s = st.fail[o] >= 0 ? '✕' : st.done[o] >= 0 ? '✓' : st.prog[o] + '/' + st.L;
      label(c, s, o === 0 ? 80 : AW - 80, 40, 26, hsl(HUE[o], 100, 70));
    }
  }
};

// ---------- MGT07 Schweiffalle ----------
function trapReset(st) {
  st.ph = 'play'; st.rt = 0; st.rid = (st.rid || 0) + 1; st._sent = [0, 0];
  st.p = [{ x: 260, y: 260, a: 0, j: 0, jumps: 1, tr: [{ x: 260, y: 260, g: 0 }] }, { x: AW - 260, y: AH - 260, a: Math.PI, j: 0, jumps: 1, tr: [{ x: AW - 260, y: AH - 260, g: 0 }] }];
}
const schweiffalle = {
  id: 'MGT07', slug: 'schweiffalle',
  name: { de: 'Schweiffalle', en: 'Trail Trap' },
  goal: { de: 'Dein Licht fährt immer weiter und hinterlässt einen festen Schweif. Wer einen Schweif oder die Wand berührt, verliert die Runde. Wer zuerst 2 Runden gewinnt, siegt.', en: 'Your light never stops and leaves a solid trail. Touch a trail or the wall and you lose the round. First to win 2 rounds wins.' },
  ctrl: { de: 'Maus lenkt, Leertaste = Sprung (1× pro Runde)', en: 'Mouse steers, space = jump (once per round)' },
  init() { const st = { t: 0, w: [0, 0], round: 1, pt: 0 }; trapReset(st); return st; },
  step(st, inp, dt, fx) {
    st.t += dt;
    if (st.ph === 'pause') { st.pt -= dt; if (st.pt <= 0) { st.round++; trapReset(st); } return; }
    st.rt += dt;
    const speed = 240 + st.rt * 3;
    const dead = [false, false];
    st.p.forEach((p, i) => {
      const q = inp[i];
      p.j = Math.max(0, p.j - dt);
      for (const ev of q.ev) if (ev === ' ' && p.jumps > 0 && p.j <= 0) { p.jumps--; p.j = 0.45; fx.push({ k: 'dash', x: p.x, y: p.y, h: HUE[i] }); }
      const want = Math.atan2(q.my - p.y, q.mx - p.x);
      let da = want - p.a; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
      if (Math.hypot(q.mx - p.x, q.my - p.y) > 12) p.a += clamp(da, -3.4 * dt, 3.4 * dt);
      const ox = p.x, oy = p.y;
      p.x += Math.cos(p.a) * speed * dt; p.y += Math.sin(p.a) * speed * dt;
      if (p.x < 0 || p.x > AW || p.y < 0 || p.y > AH) { dead[i] = true; return; }
      if (p.j <= 0) {
        for (let k = 0; k < 2 && !dead[i]; k++) {
          const tr = st.p[k].tr, n = tr.length - (k === i ? 3 : 0);
          for (let s = 0; s < n - 1; s++) {
            const a = tr[s], b = tr[s + 1];
            if (a.g || b.g) continue;
            if (segInter(ox, oy, p.x, p.y, a.x, a.y, b.x, b.y)) { dead[i] = true; break; }
          }
        }
      }
      const last = p.tr[p.tr.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) >= 10) p.tr.push({ x: p.x, y: p.y, g: p.j > 0 ? 1 : 0 });
    });
    if (dead[0] || dead[1]) {
      st.ph = 'pause'; st.pt = 2;
      if (dead[0] && dead[1]) { st.msg = 'draw'; st.round--; }
      else { const win = dead[0] ? 1 : 0; st.w[win]++; st.msg = win; }
      st.p.forEach((p, i) => { if (dead[i]) fx.push({ k: 'hurt', x: p.x, y: p.y, h: HUE[i] }); });
    }
  },
  winner(st) { if (st.ph === 'pause') return -1; return st.w[0] >= 2 ? 0 : st.w[1] >= 2 ? 1 : -1; },
  hud(st) { return { a: st.w[0], b: st.w[1], mid: 'round:' + st.round }; },
  // Die Schweife wachsen nur: dem Gast werden nur neue Punkte geschickt
  pack(st) {
    const out = Object.assign({}, st, { p: st.p.map((p, i) => {
      const from = st._sent[i]; st._sent[i] = p.tr.length;
      return { x: p.x, y: p.y, a: p.a, j: p.j, jumps: p.jumps, from, add: p.tr.slice(from) };
    }) });
    delete out._sent;
    return out;
  },
  unpack(prev, m) {
    m.p.forEach((p, i) => {
      const old = prev && prev.rid === m.rid && prev.p[i].tr ? prev.p[i].tr : [];
      p.tr = old.slice(0, p.from).concat(p.add);
      delete p.add; delete p.from;
    });
    return m;
  },
  draw(c, st, me) {
    st.p.forEach((p, i) => {
      const tr = p.tr; if (!tr || !tr.length) return;
      c.lineCap = c.lineJoin = 'round';
      for (const [w, a] of [[12, 0.2], [4, 1]]) {
        c.strokeStyle = hsl(HUE[i], 100, 68, a); c.lineWidth = w; c.beginPath();
        for (let s = 0; s < tr.length; s++) { const q = tr[s]; if (s === 0 || q.g || tr[s - 1].g) c.moveTo(q.x, q.y); else c.lineTo(q.x, q.y); }
        c.lineTo(p.x, p.y); c.stroke();
      }
      const r = p.j > 0 ? 1.6 : 1;
      c.save(); c.translate(p.x, p.y); c.scale(r, r); light(c, { x: 0, y: 0 }, i, i === me); c.restore();
      if (i === me && p.jumps > 0) label(c, '⤴', p.x, p.y - 34, 16, hsl(HUE[i], 100, 75, 0.8));
    });
    if (st.ph === 'pause' && st.msg === 'draw') label(c, '↺', CX, CY, 60, 'rgba(255,216,79,.8)');
  }
};

// ---------- MGT08 Orbitduell ----------
const SUN = { x: CX, y: CY, r: 55 }, GRAV = 9e6;
function grav(o, dt) {
  const dx = SUN.x - o.x, dy = SUN.y - o.y, d = Math.max(60, Math.hypot(dx, dy));
  const a = GRAV / (d * d);
  o.vx += dx / d * a * dt; o.vy += dy / d * a * dt;
}
function orbitSpawn(p, i) { p.x = i ? 1300 : 300; p.y = CY; p.vx = 0; p.vy = i ? 170 : -170; }
const orbitduell = {
  id: 'MGT08', slug: 'orbitduell',
  name: { de: 'Orbitduell', en: 'Orbit Duel' },
  goal: { de: 'Beide kreisen um eine Sonne, deren Schwerkraft alles anzieht, auch deine Schüsse. Wer zuerst 3 Treffer landet, gewinnt. Wer in die Sonne fliegt, schenkt dem anderen einen Treffer.', en: 'Both of you orbit a sun whose gravity pulls on everything, your shots too. First to land 3 hits wins. Flying into the sun gives the other a hit.' },
  ctrl: { de: 'WASD = Schub, Maus zielt, Klick = Schuss', en: 'WASD = thrust, mouse aims, click = shoot' },
  init() {
    const st = { t: 0, nid: 1, h: [0, 0], s: [], p: [{ cd: 0, inv: 0 }, { cd: 0, inv: 0 }] };
    st.p.forEach(orbitSpawn);
    return st;
  },
  step(st, inp, dt, fx) {
    st.t += dt;
    st.p.forEach((p, i) => {
      const q = inp[i], m = wasd(q);
      p.cd = Math.max(0, p.cd - dt); p.inv = Math.max(0, p.inv - dt);
      p.vx += m.x * 650 * dt; p.vy += m.y * 650 * dt;
      grav(p, dt);
      const f = Math.exp(-0.4 * dt); p.vx *= f; p.vy *= f;
      const s = Math.hypot(p.vx, p.vy); if (s > 600) { p.vx *= 600 / s; p.vy *= 600 / s; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.x < 18 || p.x > AW - 18) { p.vx *= -0.6; p.x = clamp(p.x, 18, AW - 18); }
      if (p.y < 18 || p.y > AH - 18) { p.vy *= -0.6; p.y = clamp(p.y, 18, AH - 18); }
      p.aim = Math.atan2(q.my - p.y, q.mx - p.x);
      for (const ev of q.ev) if (ev === 'c' && p.cd <= 0) {
        p.cd = 0.6;
        const cx = Math.cos(p.aim), cy = Math.sin(p.aim);
        st.s.push({ id: st.nid++, o: i, x: p.x + cx * 26, y: p.y + cy * 26, vx: cx * 600 + p.vx * 0.5, vy: cy * 600 + p.vy * 0.5, life: 3.2 });
        fx.push({ k: 'shot', h: HUE[i] });
      }
      if (dist(p, SUN) < SUN.r + 16 && p.inv <= 0) {
        st.h[1 - i]++; p.inv = 1.5; fx.push({ k: 'hurt', x: p.x, y: p.y, h: HUE[i] }); orbitSpawn(p, i);
      } else if (dist(p, SUN) < SUN.r + 16) orbitSpawn(p, i);
    });
    st.s = st.s.filter(s => {
      s.life -= dt; grav(s, dt);
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.life <= 0 || s.x < 0 || s.x > AW || s.y < 0 || s.y > AH || dist(s, SUN) < SUN.r) return false;
      const o = st.p[1 - s.o];
      if (o.inv <= 0 && dist(s, o) < 26) {
        st.h[s.o]++; o.inv = 1.2; o.vx += s.vx * 0.4; o.vy += s.vy * 0.4;
        fx.push({ k: 'hit', x: o.x, y: o.y, h: HUE[s.o] });
        return false;
      }
      return true;
    });
  },
  winner(st) {
    if (st.h[0] >= 3) return 0; if (st.h[1] >= 3) return 1;
    if (st.t >= 90 && st.h[0] !== st.h[1]) return st.h[0] > st.h[1] ? 0 : 1;
    return -1;
  },
  hud(st) { return { a: st.h[0], b: st.h[1], mid: st.t >= 90 ? 'overtime' : sec(90 - st.t) }; },
  draw(c, st, me) {
    for (let k = 1; k <= 3; k++) ring(c, SUN.x, SUN.y, SUN.r + k * 90, 40, 0.06, 1);
    glow(c, SUN.x, SUN.y, SUN.r * 0.9, 40, 1, 58);
    for (const s of st.s) glow(c, s.x, s.y, 5, HUE[s.o]);
    st.p.forEach((p, i) => {
      if (p.aim !== undefined) { c.strokeStyle = hsl(HUE[i], 100, 75, 0.6); c.lineWidth = 3; c.beginPath(); c.moveTo(p.x + Math.cos(p.aim) * 20, p.y + Math.sin(p.aim) * 20); c.lineTo(p.x + Math.cos(p.aim) * 34, p.y + Math.sin(p.aim) * 34); c.stroke(); }
      light(c, p, i, i === me, p.inv > 0 ? 0.4 + 0.3 * Math.sin(st.t * 30) : 1);
      if (i === me) cdArc(c, p, p.cd / 0.6, HUE[i]);
    });
  }
};

// ---------- MGT09 Kernjagd ----------
const kernjagd = {
  id: 'MGT09', slug: 'kernjagd',
  name: { de: 'Kernjagd', en: 'Core Chase' },
  goal: { de: 'Schnapp dir den Lichtkern und halt ihn fest. Wer ihn trägt, sammelt Zeit, ist aber langsamer. Berührung nimmt ihn ab. Wer zuerst 20 Sekunden hat, gewinnt.', en: 'Grab the light core and hold on. The carrier gains time but moves slower. A touch steals it. First to 20 seconds wins.' },
  ctrl: { de: 'Maus bewegt, Shift = Sprint', en: 'Mouse moves, shift = sprint' },
  init() {
    const mk = x => ({ x, y: CY, vx: 0, vy: 0, sp: 0, cd: 0, kx: 0, ky: 0 });
    return { t: 0, tt: [0, 0], core: { x: CX, y: CY, h: -1, imm: 0 }, p: [mk(250), mk(1350)] };
  },
  step(st, inp, dt, fx) {
    st.t += dt;
    const c = st.core;
    c.imm = Math.max(0, c.imm - dt);
    st.p.forEach((p, i) => {
      const q = inp[i];
      p.sp = Math.max(0, p.sp - dt); p.cd = Math.max(0, p.cd - dt);
      for (const ev of q.ev) if (ev === 's' && p.cd <= 0) { p.sp = 0.3; p.cd = 2.5; fx.push({ k: 'dash', x: p.x, y: p.y, h: HUE[i] }); }
      const base = c.h === i ? 400 : 520;
      follow(p, q.mx, q.my, dt, p.sp > 0 ? base * 2.1 : base);
      p.x += p.kx * dt; p.y += p.ky * dt; const f = Math.exp(-6 * dt); p.kx *= f; p.ky *= f;
      keep(p, 14, 14, AW - 14, AH - 14);
    });
    if (c.h < 0) {
      for (const i of [0, 1]) if (dist(st.p[i], c) < 34) { c.h = i; c.imm = 1; fx.push({ k: 'pick', x: c.x, y: c.y, h: HUE[i] }); break; }
    } else {
      const hold = st.p[c.h], o = st.p[1 - c.h];
      if (c.imm <= 0 && dist(hold, o) < 40) {
        const d = dist(hold, o) || 1;
        hold.kx = (hold.x - o.x) / d * 600; hold.ky = (hold.y - o.y) / d * 600;
        c.h = 1 - c.h; c.imm = 1;
        fx.push({ k: 'steal', x: o.x, y: o.y, h: HUE[c.h] });
      }
    }
    if (c.h >= 0) { c.x = st.p[c.h].x; c.y = st.p[c.h].y; st.tt[c.h] += dt; }
  },
  winner(st) {
    if (st.tt[0] >= 20) return 0; if (st.tt[1] >= 20) return 1;
    if (st.t >= 90 && st.tt[0] !== st.tt[1]) return st.tt[0] > st.tt[1] ? 0 : 1;
    return -1;
  },
  hud(st) { return { a: st.tt[0].toFixed(1) + ' s', b: st.tt[1].toFixed(1) + ' s', mid: sec(90 - st.t) }; },
  draw(c, st, me) {
    const k = st.core;
    st.p.forEach((p, i) => {
      if (p.sp > 0) { c.strokeStyle = hsl(HUE[i], 100, 70, 0.5); c.lineWidth = 10; c.lineCap = 'round'; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.06, p.y - p.vy * 0.06); c.stroke(); }
      light(c, p, i, i === me);
      if (i === me) cdArc(c, p, p.cd / 2.5, HUE[i]);
    });
    const pul = 1 + 0.15 * Math.sin(st.t * 6);
    glow(c, k.x, k.y - (k.h >= 0 ? 0 : 0), 11 * pul, 50, 1);
    if (k.h >= 0) ring(c, k.x, k.y, 30, k.imm > 0 ? 0 : HUE[k.h], k.imm > 0 ? 0.25 : 0.7, 3);
  }
};

// ---------- MGT10 Lichtseil ----------
const lichtseil = {
  id: 'MGT10', slug: 'lichtseil',
  name: { de: 'Lichtseil', en: 'Light Rope' },
  goal: { de: 'Tauziehen um einen Lichtknoten. Drück A und D immer abwechselnd, so schnell du kannst. Zweimal dieselbe Taste lähmt dich kurz. Wer den Knoten auf seine Seite zieht, gewinnt.', en: 'Tug of war over a knot of light. Press A and D alternately as fast as you can. The same key twice stuns you briefly. Pull the knot to your side to win.' },
  ctrl: { de: 'Tasten A und D (oder ← und →) abwechselnd', en: 'Keys A and D (or ← and →) alternately' },
  init() { return { t: 0, k: 0, nx: ['a', 'a'], stun: [0, 0], n: [0, 0] }; },
  step(st, inp, dt, fx) {
    st.t += dt;
    for (const i of [0, 1]) {
      st.stun[i] = Math.max(0, st.stun[i] - dt);
      for (const ev of inp[i].ev) {
        if (ev !== 'a' && ev !== 'd') continue;
        if (st.stun[i] > 0) continue;
        if (ev === st.nx[i]) {
          st.k = clamp(st.k + (i === 0 ? -0.018 : 0.018), -1, 1);
          st.nx[i] = ev === 'a' ? 'd' : 'a'; st.n[i]++;
          if (st.n[i] % 4 === 0) fx.push({ k: 'tick' });
        } else { st.stun[i] = 0.3; st.nx[i] = ev === 'a' ? 'd' : 'a'; fx.push({ k: 'miss', h: HUE[i], only: i }); }
      }
    }
  },
  winner(st) {
    if (st.k <= -1) return 0; if (st.k >= 1) return 1;
    if (st.t >= 45 && st.k !== 0) return st.k < 0 ? 0 : 1;
    return -1;
  },
  hud(st) { return { a: st.n[0], b: st.n[1], mid: sec(45 - st.t) }; },
  draw(c, st, me) {
    const L = 160, R = AW - 160, kx = CX + st.k * (R - L) / 2;
    for (const side of [0, 1]) {
      const x = side === 0 ? L : R;
      c.fillStyle = hsl(HUE[side], 100, 55, 0.12); c.fillRect(side === 0 ? 0 : R, 0, L, AH);
      c.strokeStyle = hsl(HUE[side], 100, 65); c.lineWidth = 4; c.shadowColor = hsl(HUE[side], 100, 60); c.shadowBlur = 16;
      c.beginPath(); c.moveTo(x, 120); c.lineTo(x, AH - 120); c.stroke(); c.shadowBlur = 0;
    }
    const wob = Math.sin(st.t * 30) * 3;
    trailLine(c, [{ x: L, y: CY }, { x: kx, y: CY + wob }], HUE[0], 6);
    trailLine(c, [{ x: kx, y: CY + wob }, { x: R, y: CY }], HUE[1], 6);
    glow(c, kx, CY + wob, 22, 50);
    for (const i of [0, 1]) {
      const x = i === 0 ? 300 : AW - 300, y = CY + 200;
      const stun = st.stun[i] > 0;
      const s = st.nx[i] === 'a' ? 'A' : 'D';
      if (i === me || me < 0) {
        c.strokeStyle = hsl(stun ? 0 : HUE[i], 100, 70, 0.9); c.lineWidth = 3;
        c.strokeRect(x - 44, y - 44, 88, 88);
        label(c, stun ? '✕' : s, x, y + 2, 46, hsl(stun ? 0 : HUE[i], 100, 75));
      } else label(c, stun ? '✕' : '', x, y + 2, 46, hsl(0, 100, 75, 0.6));
    }
  }
};

// ---------- MGT11 Pulswurf ----------
function throwReset() {
  return [[600, 280], [600, 620], [1000, 280], [1000, 620]].map(([x, y], k) => ({ id: k + 1, x, y, vx: 0, vy: 0, live: 0, o: -1, held: -1 }));
}
const pulswurf = {
  id: 'MGT11', slug: 'pulswurf',
  name: { de: 'Pulswurf', en: 'Pulse Toss' },
  goal: { de: 'Jeder bleibt auf seiner Hälfte. Heb Lichtkugeln auf und wirf sie auf das andere Licht. Mit gutem Timing fängst du eine Kugel und wirfst sie zurück. Wer zuerst 3 Treffer landet, gewinnt.', en: 'Each player stays on their half. Pick up light orbs and throw them at the other light. Time it right to catch an orb and throw it back. First to 3 hits wins.' },
  ctrl: { de: 'WASD = laufen, Maus zielt, Klick = werfen, Leertaste = fangen', en: 'WASD = run, mouse aims, click = throw, space = catch' },
  init() { return { t: 0, h: [0, 0], o: throwReset(), p: [{ x: 300, y: CY, cat: 0, ccd: 0, inv: 0 }, { x: 1300, y: CY, cat: 0, ccd: 0, inv: 0 }] }; },
  step(st, inp, dt, fx) {
    st.t += dt;
    st.p.forEach((p, i) => {
      const q = inp[i], m = wasd(q);
      p.cat = Math.max(0, p.cat - dt); p.ccd = Math.max(0, p.ccd - dt); p.inv = Math.max(0, p.inv - dt);
      p.x += m.x * 380 * dt; p.y += m.y * 380 * dt;
      if (i === 0) keep(p, 30, 30, CX - 40, AH - 30); else keep(p, CX + 40, 30, AW - 30, AH - 30);
      p.aim = Math.atan2(q.my - p.y, q.mx - p.x);
      const held = st.o.find(o => o.held === i);
      for (const ev of q.ev) {
        if (ev === 'c' && held) {
          const cx = Math.cos(p.aim), cy = Math.sin(p.aim);
          held.held = -1; held.live = 1; held.o = i;
          held.x = p.x + cx * 30; held.y = p.y + cy * 30; held.vx = cx * 950; held.vy = cy * 950;
          fx.push({ k: 'shot', h: HUE[i] });
        }
        if (ev === ' ' && p.ccd <= 0) { p.cat = 0.3; p.ccd = 1; }
      }
    });
    for (const o of st.o) {
      if (o.held >= 0) { const p = st.p[o.held]; o.x = p.x + Math.cos(p.aim || 0) * 22; o.y = p.y + Math.sin(p.aim || 0) * 22; continue; }
      o.x += o.vx * dt; o.y += o.vy * dt;
      const f = Math.exp(-(o.live ? 0.6 : 3) * dt); o.vx *= f; o.vy *= f;
      if (o.x < 12 || o.x > AW - 12) { o.vx *= -1; o.x = clamp(o.x, 12, AW - 12); }
      if (o.y < 12 || o.y > AH - 12) { o.vy *= -1; o.y = clamp(o.y, 12, AH - 12); }
      if (o.live && Math.hypot(o.vx, o.vy) < 220) o.live = 0;
      if (!o.live && Math.abs(o.x - CX) < 70) o.x += Math.sign(o.x - CX || 1) * 120 * dt;
      if (o.live) {
        const j = 1 - o.o, p = st.p[j];
        if (dist(o, p) < 32) {
          if (p.cat > 0 && !st.o.some(x => x.held === j)) { o.held = j; o.live = 0; fx.push({ k: 'pick', x: p.x, y: p.y, h: HUE[j] }); fx.push({ k: 'text', x: p.x, y: p.y - 30, s: '✓', h: HUE[j] }); }
          else if (p.inv <= 0) { st.h[o.o]++; p.inv = 1; o.live = 0; o.vx *= -0.2; o.vy *= -0.2; fx.push({ k: 'hit', x: p.x, y: p.y, h: HUE[o.o] }); }
        }
      } else {
        for (const i of [0, 1]) {
          if (st.o.some(x => x.held === i)) continue;
          if (dist(o, st.p[i]) < 32) { o.held = i; fx.push({ k: 'pick', x: o.x, y: o.y, h: HUE[i], only: i }); break; }
        }
      }
    }
  },
  winner(st) {
    if (st.h[0] >= 3) return 0; if (st.h[1] >= 3) return 1;
    if (st.t >= 90 && st.h[0] !== st.h[1]) return st.h[0] > st.h[1] ? 0 : 1;
    return -1;
  },
  hud(st) { return { a: st.h[0], b: st.h[1], mid: st.t >= 90 ? 'overtime' : sec(90 - st.t) }; },
  draw(c, st, me) {
    c.fillStyle = hsl(HUE[0], 100, 50, 0.04); c.fillRect(0, 0, CX - 10, AH);
    c.fillStyle = hsl(HUE[1], 100, 50, 0.04); c.fillRect(CX + 10, 0, CX - 10, AH);
    c.strokeStyle = 'rgba(255,216,79,.35)'; c.lineWidth = 2; c.beginPath(); c.moveTo(CX, 0); c.lineTo(CX, AH); c.stroke();
    for (const o of st.o) {
      const h = o.live ? HUE[o.o] : o.held >= 0 ? HUE[o.held] : 50;
      glow(c, o.x, o.y, o.live ? 9 : 7, h, o.live || o.held >= 0 ? 1 : 0.7);
    }
    st.p.forEach((p, i) => {
      if (p.aim !== undefined) { c.strokeStyle = hsl(HUE[i], 100, 75, 0.35); c.lineWidth = 2; c.setLineDash([6, 8]); c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x + Math.cos(p.aim) * 90, p.y + Math.sin(p.aim) * 90); c.stroke(); c.setLineDash([]); }
      light(c, p, i, i === me, p.inv > 0 ? 0.4 + 0.3 * Math.sin(st.t * 30) : 1);
      if (p.cat > 0) ring(c, p.x, p.y, 34, 140, 0.9, 4);
      if (i === me) cdArc(c, p, p.ccd, HUE[i]);
    });
  }
};

// ---------- MGT12 Pulsfalle ----------
const OBS = (() => {
  const base = [{ x: 470, y: 120, w: 60, h: 240 }, { x: 260, y: 600, w: 220, h: 50 }, { x: 740, y: 395, w: 120, h: 110 }, { x: 640, y: 700, w: 60, h: 130 }];
  const out = [];
  for (const r of base) { out.push(r); const m = { x: AW - r.x - r.w, y: AH - r.y - r.h, w: r.w, h: r.h }; if (m.x !== r.x || m.y !== r.y) out.push(m); }
  return out;
})();
function bombReset(st) {
  st.ph = 'play'; st.rt = 0; st.b = []; st.ex = [];
  st.p = [{ x: 140, y: CY, vx: 0, vy: 0 }, { x: AW - 140, y: CY, vx: 0, vy: 0 }];
}
const pulsfalle = {
  id: 'MGT12', slug: 'pulsfalle',
  name: { de: 'Pulsfalle', en: 'Pulse Trap' },
  goal: { de: 'Leg Pulsbomben, die nach 2 Sekunden explodieren und andere Bomben mitreißen. Hindernisse schützen vor der Druckwelle, auch vor deiner eigenen. Wer zuerst 2 Runden gewinnt, siegt.', en: 'Drop pulse bombs that blow after 2 seconds and set off other bombs. Walls block the blast, your own too. First to win 2 rounds wins.' },
  ctrl: { de: 'Maus bewegt, Klick = Bombe legen (höchstens 3)', en: 'Mouse moves, click = drop bomb (max 3)' },
  init() { const st = { t: 0, nid: 1, w: [0, 0], round: 1, pt: 0, obs: OBS }; bombReset(st); return st; },
  step(st, inp, dt, fx) {
    st.t += dt;
    st.ex = st.ex.filter(e => (e.life -= dt) > 0);
    if (st.ph === 'pause') { st.pt -= dt; if (st.pt <= 0) { st.round++; bombReset(st); } return; }
    st.rt += dt;
    const R = st.rt > 30 ? 220 : 150;
    st.p.forEach((p, i) => {
      const q = inp[i];
      follow(p, q.mx, q.my, dt, 340);
      for (const r of OBS) pushOutRect(p, 16, r);
      keep(p, 16, 16, AW - 16, AH - 16);
      for (const ev of q.ev) if (ev === 'c' && st.b.filter(b => b.o === i).length < 3) { st.b.push({ id: st.nid++, x: p.x, y: p.y, f: 2, o: i }); fx.push({ k: 'tick' }); }
    });
    const dead = [false, false];
    for (const b of st.b) b.f -= dt;
    let boom = true;
    while (boom) {
      boom = false;
      for (const b of st.b) {
        if (b.f > 0 || b.gone) continue;
        b.gone = true; boom = true;
        st.ex.push({ x: b.x, y: b.y, r: R, life: 0.4, o: b.o });
        fx.push({ k: 'boom', x: b.x, y: b.y, h: HUE[b.o] });
        const los = (x, y) => !OBS.some(r => segRect(b.x, b.y, x, y, r));
        st.p.forEach((p, i) => { if (Math.hypot(p.x - b.x, p.y - b.y) < R && los(p.x, p.y)) dead[i] = true; });
        for (const o of st.b) if (!o.gone && Math.hypot(o.x - b.x, o.y - b.y) < R && los(o.x, o.y)) o.f = Math.min(o.f, 0.12);
      }
    }
    st.b = st.b.filter(b => !b.gone);
    if (dead[0] || dead[1]) {
      st.ph = 'pause'; st.pt = 2;
      if (dead[0] && dead[1]) { st.msg = 'draw'; st.round--; }
      else { const win = dead[0] ? 1 : 0; st.w[win]++; st.msg = win; }
      st.p.forEach((p, i) => { if (dead[i]) { p.dead = 1; fx.push({ k: 'hurt', x: p.x, y: p.y, h: HUE[i] }); } });
    }
  },
  winner(st) { if (st.ph === 'pause') return -1; return st.w[0] >= 2 ? 0 : st.w[1] >= 2 ? 1 : -1; },
  hud(st) { return { a: st.w[0], b: st.w[1], mid: 'round:' + st.round }; },
  pack(st) { const o = Object.assign({}, st); delete o.obs; return o; },
  draw(c, st, me) {
    for (const r of OBS) {
      c.fillStyle = 'rgba(143,134,184,.12)'; c.fillRect(r.x, r.y, r.w, r.h);
      c.strokeStyle = 'rgba(143,134,184,.7)'; c.lineWidth = 2; c.strokeRect(r.x, r.y, r.w, r.h);
    }
    const R = st.rt > 30 ? 220 : 150;
    for (const b of st.b) {
      const blink = b.f < 0.8 ? (Math.sin(st.t * 30) > 0 ? 1 : 0.4) : 1;
      c.save(); c.translate(b.x, b.y); c.rotate(Math.PI / 4);
      c.fillStyle = hsl(HUE[b.o], 100, 70, blink); c.shadowColor = hsl(HUE[b.o], 100, 60); c.shadowBlur = 14;
      c.fillRect(-7, -7, 14, 14); c.restore();
      c.strokeStyle = hsl(HUE[b.o], 100, 80, 0.9); c.lineWidth = 3; c.beginPath(); c.arc(b.x, b.y, 20, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0, b.f) / 2); c.stroke();
      if (b.f < 0.8) ring(c, b.x, b.y, R, HUE[b.o], 0.15, 1);
    }
    for (const e of st.ex) {
      const k = 1 - e.life / 0.4;
      c.fillStyle = hsl(HUE[e.o], 100, 70, 0.35 * (1 - k)); c.beginPath(); c.arc(e.x, e.y, e.r * (0.4 + 0.6 * k), 0, TAU); c.fill();
    }
    st.p.forEach((p, i) => { if (!(st.ph === 'pause' && p.dead)) light(c, p, i, i === me); });
    if (st.ph === 'pause' && st.msg === 'draw') label(c, '↺', CX, CY, 60, 'rgba(255,216,79,.8)');
  }
};

window.MGT = {
  AW, AH, HUE,
  games: [schlingenduell, kometenball, revierfieber, funkenraub, lichtsumo, spiegelpfad, schweiffalle, orbitduell, kernjagd, lichtseil, pulswurf, pulsfalle],
  util: { glow, light, label, hsl, ring, dist, clamp, rand }
};
})();
