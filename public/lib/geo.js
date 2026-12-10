// Geometría sencilla en metros alrededor de Granada (proyección equirectangular local).
const R = 6371000;
const LAT0 = 37.177 * Math.PI / 180;
const KX = R * Math.cos(LAT0) * Math.PI / 180; // metros por grado de longitud
const KY = R * Math.PI / 180;                  // metros por grado de latitud
const LON0 = -3.6, LATG = 37.177;

export const aXY = ([lat, lon]) => [(lon - LON0) * KX, (lat - LATG) * KY];
export const aLL = ([x, y]) => [+(LATG + y / KY).toFixed(6), +(LON0 + x / KX).toFixed(6)];

export function dist(a, b) {
  const [x1, y1] = aXY(a), [x2, y2] = aXY(b);
  return Math.hypot(x2 - x1, y2 - y1);
}

// Prepara una polilínea [[lat,lon],...] para proyecciones rápidas.
export function preparar(pts) {
  const xy = pts.map(aXY);
  const acum = [0];
  for (let i = 1; i < xy.length; i++) acum.push(acum[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
  return { pts, xy, acum, largo: acum[acum.length - 1] };
}

// Distancia de un punto a la polilínea y posición a lo largo de ella (metros desde el inicio).
// Opcional: solo busca entre las distancias aMin y aMax (útil en líneas circulares).
export function proyectar(linea, p, aMin = -Infinity, aMax = Infinity) {
  const [px, py] = aXY(p);
  let mejor = { d: Infinity, a: 0 };
  const { xy, acum } = linea;
  for (let i = 1; i < xy.length; i++) {
    if (acum[i] < aMin || acum[i - 1] > aMax) continue;
    const [ax, ay] = xy[i - 1], [bx, by] = xy[i];
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const L = Math.sqrt(L2);
    let t = L2 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0;
    t = Math.max(L ? (aMin - acum[i - 1]) / L : 0, 0, Math.min(1, L ? (aMax - acum[i - 1]) / L : 1, t));
    const qx = ax + t * dx, qy = ay + t * dy;
    const d = Math.hypot(px - qx, py - qy);
    if (d < mejor.d) mejor = { d, a: acum[i - 1] + t * Math.sqrt(L2) };
  }
  return mejor;
}

// Punto a una distancia 'a' a lo largo de la polilínea.
export function puntoEn(linea, a) {
  const { xy, acum, largo } = linea;
  a = Math.max(0, Math.min(largo, a));
  let i = 1;
  while (i < acum.length - 1 && acum[i] < a) i++;
  const seg = acum[i] - acum[i - 1] || 1, t = (a - acum[i - 1]) / seg;
  const x = xy[i - 1][0] + t * (xy[i][0] - xy[i - 1][0]);
  const y = xy[i - 1][1] + t * (xy[i][1] - xy[i - 1][1]);
  return aLL([x, y]);
}

// Tramo de polilínea entre dos distancias.
export function tramo(linea, a, b) {
  const out = [puntoEn(linea, a)];
  linea.acum.forEach((v, i) => { if (v > a && v < b) out.push(linea.pts[i]); });
  out.push(puntoEn(linea, b));
  return out;
}

// Rodea una zona circular: sustituye los tramos de la ruta que caen dentro del círculo
// por un arco por fuera (lo que hace un bus cuando cortan el centro).
export function rodearZona(pts, centro, radio) {
  const c = aXY(centro);
  const denso = [];
  const xy = pts.map(aXY);
  for (let i = 1; i < xy.length; i++) {
    const [ax, ay] = xy[i - 1], [bx, by] = xy[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 10));
    for (let k = 0; k < n; k++) denso.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
  }
  denso.push(xy[xy.length - 1]);
  const dentro = p => Math.hypot(p[0] - c[0], p[1] - c[1]) < radio;
  const out = [];
  let i = 0;
  while (i < denso.length) {
    if (!dentro(denso[i])) { out.push(denso[i]); i++; continue; }
    const ini = i;
    while (i < denso.length && dentro(denso[i])) i++;
    if (ini === 0 || i >= denso.length) continue; // empieza o acaba dentro: se recorta
    const ang = p => Math.atan2(p[1] - c[1], p[0] - c[0]);
    const a1 = ang(denso[ini - 1]), a2 = ang(denso[i]);
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const r = radio * 1.1, pasos = Math.max(4, Math.ceil(Math.abs(d) * r / 15));
    for (let k = 0; k <= pasos; k++) {
      const t = a1 + d * k / pasos;
      out.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]);
    }
  }
  return out.map(aLL);
}
