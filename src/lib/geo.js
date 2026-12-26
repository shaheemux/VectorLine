// Matrices are [a, b, c, d, e, f], the same order SVG uses.
export const ID = [1, 0, 0, 1, 0, 0];
export const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
export const inv = (m) => {
  const d = m[0] * m[3] - m[1] * m[2] || 1e-12;
  return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
};
export const ap = (m, x, y) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
export const move = (x, y) => [1, 0, 0, 1, x, y];
export const scaleAt = (sx, sy, x = 0, y = 0) => [sx, 0, 0, sy, x - sx * x, y - sy * y];
export const rotAt = (deg, x = 0, y = 0) => {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [c, s, -s, c, x - c * x + s * y, y - s * x - c * y];
};
export const det = (m) => m[0] * m[3] - m[1] * m[2];
export const angleOf = (m) => (Math.atan2(m[1], m[0]) * 180) / Math.PI;
export const uid = () => Math.random().toString(36).slice(2, 9);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const r2 = (v) => Math.round(v * 100) / 100;
export const r3 = (v) => Math.round(v * 1000) / 1000;

export function boxOf(points) {
  let x = Infinity, y = Infinity, X = -Infinity, Y = -Infinity;
  for (const p of points) { x = Math.min(x, p.x); y = Math.min(y, p.y); X = Math.max(X, p.x); Y = Math.max(Y, p.y); }
  return x === Infinity ? null : { x, y, w: X - x, h: Y - y };
}
export const union = (list) => boxOf(list.filter(Boolean).flatMap((b) => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h }]));
export const corners = (b) => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }];
export const hits = (a, b) => a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
export const rectFrom = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

// ---- Paths. A path is a list of "subs"; each has points with an in and an out handle.
// Handles are absolute positions, or null when there is none.
export const pt = (x, y, i = null, o = null) => ({ x, y, i, o });
const f = (n) => String(Math.round(n * 1000) / 1000);
export function subsToD(subs) {
  let d = '';
  for (const s of subs) {
    const P = s.pts; if (!P.length) continue;
    d += `M${f(P[0].x)} ${f(P[0].y)}`;
    const n = s.closed ? P.length : P.length - 1;
    for (let k = 0; k < n; k++) {
      const a = P[k], b = P[(k + 1) % P.length];
      if (!a.o && !b.i) d += `L${f(b.x)} ${f(b.y)}`;
      else { const p = a.o || a, q = b.i || b; d += `C${f(p.x)} ${f(p.y)} ${f(q.x)} ${f(q.y)} ${f(b.x)} ${f(b.y)}`; }
    }
    if (s.closed) d += 'Z';
  }
  return d;
}
export const mapSubs = (subs, m) => subs.map((s) => ({ ...s, pts: s.pts.map((p) => ({ ...p, ...ap(m, p.x, p.y), i: p.i && ap(m, p.i.x, p.i.y), o: p.o && ap(m, p.o.x, p.o.y) })) }));

export const bez = (a, b, c, d, t) => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; };
export function segments(s) {
  const out = [], n = s.closed ? s.pts.length : s.pts.length - 1;
  for (let k = 0; k < n; k++) { const a = s.pts[k], b = s.pts[(k + 1) % s.pts.length]; out.push([a, a.o || a, b.i || b, b, k]); }
  return out;
}
export function subsBox(subs) {
  const P = [];
  for (const s of subs) {
    for (const p of s.pts) P.push(p);
    for (const [a, b, c, d] of segments(s)) {
      if (b === a && c === d) continue;
      const tx = [], ty = [];
      for (const [k, t] of [['x', tx], ['y', ty]]) {
        const A = -a[k] + 3 * b[k] - 3 * c[k] + d[k], B = 2 * (a[k] - 2 * b[k] + c[k]), C = b[k] - a[k];
        if (Math.abs(A) < 1e-9) { if (Math.abs(B) > 1e-9) t.push(-C / B); }
        else { const q = B * B - 4 * A * C; if (q >= 0) t.push((-B + Math.sqrt(q)) / (2 * A), (-B - Math.sqrt(q)) / (2 * A)); }
      }
      for (const t of [...tx, ...ty]) if (t > 0 && t < 1) P.push({ x: bez(a.x, b.x, c.x, d.x, t), y: bez(a.y, b.y, c.y, d.y, t) });
    }
  }
  return boxOf(P) || { x: 0, y: 0, w: 0, h: 0 };
}
// Closest place on a path to a point: { s, k, t, x, y, d }
export function nearest(subs, p) {
  let best = null;
  subs.forEach((s, si) => segments(s).forEach(([a, b, c, d, k]) => {
    const at = (t) => { const q = { x: bez(a.x, b.x, c.x, d.x, t), y: bez(a.y, b.y, c.y, d.y, t) }; return { ...q, t, s: si, k, d: dist(q, p) }; };
    let m = at(0);
    for (let j = 1; j <= 24; j++) { const q = at(j / 24); if (q.d < m.d) m = q; }
    for (let step = 1 / 48; step > 1e-4; step /= 2) for (const t of [m.t - step, m.t + step]) if (t >= 0 && t <= 1) { const q = at(t); if (q.d < m.d) m = q; }
    if (!best || m.d < best.d) best = m;
  }));
  return best;
}
// Put a new point on segment k at t without changing the shape
export function splitSub(s, k, t) {
  const P = s.pts, a = P[k], bi = (k + 1) % P.length, b = P[bi];
  const L = (p, q) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  const pts = [...P];
  if (!a.o && !b.i) pts.splice(k + 1, 0, { ...pt(L(a, b).x, L(a, b).y) });
  else {
    const p1 = a.o || a, p2 = b.i || b, q0 = L(a, p1), q1 = L(p1, p2), q2 = L(p2, b), r0 = L(q0, q1), r1 = L(q1, q2), m = L(r0, r1);
    pts[k] = { ...a, o: q0 }; pts[bi] = { ...b, i: q2 };
    pts.splice(k + 1, 0, { ...pt(m.x, m.y, r0, r1), smooth: true });
  }
  return { ...s, pts };
}
// Round every straight corner of a closed polygon
export function roundPoly(P, r) {
  if (!r) return [{ closed: true, pts: P.map((p) => pt(p.x, p.y)) }];
  const pts = [], n = P.length;
  for (let k = 0; k < n; k++) {
    const p = P[k], a = P[(k + n - 1) % n], b = P[(k + 1) % n], la = dist(p, a) || 1, lb = dist(p, b) || 1;
    const u = { x: (a.x - p.x) / la, y: (a.y - p.y) / la }, v = { x: (b.x - p.x) / lb, y: (b.y - p.y) / lb };
    const ang = Math.acos(clamp(u.x * v.x + u.y * v.y, -1, 1)), tan = Math.tan(ang / 2) || 1e-6;
    const cut = Math.min(r / tan, la / 2, lb / 2), rad = cut * tan, h = (4 / 3) * Math.tan((Math.PI - ang) / 4) * rad;
    const s = { x: p.x + u.x * cut, y: p.y + u.y * cut }, e = { x: p.x + v.x * cut, y: p.y + v.y * cut };
    pts.push(pt(s.x, s.y, null, { x: s.x - u.x * h, y: s.y - u.y * h }), pt(e.x, e.y, { x: e.x - v.x * h, y: e.y - v.y * h }, null));
  }
  return [{ closed: true, pts }];
}
