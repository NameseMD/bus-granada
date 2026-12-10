// Carga del GTFS estático (recorridos oficiales, paradas) y red de demostración.
import fs from 'node:fs';
import AdmZip from 'adm-zip';

function filas(texto) {
  texto = texto.replace(/^﻿/, '');
  const lineas = texto.split(/\r?\n/).filter(l => l.trim());
  const parse = l => {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map(s => s.trim());
  };
  const cab = parse(lineas[0]);
  return lineas.slice(1).map(l => { const v = parse(l), o = {}; cab.forEach((k, i) => o[k] = v[i] ?? ''); return o; });
}

export async function descargarGtfs(url, destino) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`GTFS: HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  fs.writeFileSync(destino, buf);
  return buf;
}

export function leerGtfs(buf) {
  const zip = new AdmZip(buf);
  const leer = n => { const e = zip.getEntries().find(x => x.entryName.split('/').pop() === n); return e ? filas(e.getData().toString('utf8')) : []; };
  const routes = leer('routes.txt'), trips = leer('trips.txt'), stops = leer('stops.txt'), shapes = leer('shapes.txt');

  const paradas = {};
  for (const s of stops) if (s.stop_lat) paradas[s.stop_id] = { n: s.stop_name, c: s.stop_code || s.stop_id, lat: +s.stop_lat, lon: +s.stop_lon };

  const formasPts = {};
  for (const p of shapes) (formasPts[p.shape_id] ||= []).push([+p.shape_pt_sequence, +p.shape_pt_lat, +p.shape_pt_lon]);
  for (const k in formasPts) formasPts[k] = formasPts[k].sort((a, b) => a[0] - b[0]).map(([, la, lo]) => [la, lo]);

  // Para cada línea y sentido, la forma más usada y un viaje representativo.
  const elegido = {};
  const cuenta = {};
  for (const t of trips) {
    const clave = `${t.route_id}|${t.direction_id || 0}|${t.shape_id || t.trip_id}`;
    cuenta[clave] = (cuenta[clave] || 0) + 1;
    if (!elegido[clave]) elegido[clave] = t.trip_id;
  }
  const mejores = {};
  for (const [clave, n] of Object.entries(cuenta)) {
    const [r, d] = clave.split('|');
    const k = `${r}|${d}`;
    if (!mejores[k] || n > mejores[k].n) mejores[k] = { n, clave, trip: elegido[clave] };
  }
  const viajes = new Set(Object.values(mejores).map(m => m.trip));
  const secuencias = {};
  for (const st of leer('stop_times.txt')) if (viajes.has(st.trip_id)) (secuencias[st.trip_id] ||= []).push([+st.stop_sequence, st.stop_id]);

  const lineas = routes.map(r => ({
    id: r.route_id,
    corto: r.route_short_name || r.route_id,
    nombre: r.route_long_name || '',
    color: r.route_color ? '#' + r.route_color : '#c0392b',
    formas: []
  }));
  const porId = Object.fromEntries(lineas.map(l => [l.id, l]));
  for (const [k, m] of Object.entries(mejores)) {
    const [rid, dir] = k.split('|');
    const shapeId = m.clave.split('|')[2];
    const seq = (secuencias[m.trip] || []).sort((a, b) => a[0] - b[0]).map(x => x[1]).filter(id => paradas[id]);
    const pts = formasPts[shapeId] || seq.map(id => [paradas[id].lat, paradas[id].lon]);
    if (porId[rid] && pts.length > 1) porId[rid].formas.push({ id: `${rid}-${dir}`, dir: +dir, pts, paradas: seq });
  }
  return { modo: 'gtfs', lineas: lineas.filter(l => l.formas.length), paradas };
}

// Red ficticia para probar sin conexión: tres líneas inventadas (dos cruzan el centro).
export function redDemo() {
  const paradas = {
    P1: { n: 'Camino de Ronda', lat: 37.1700, lon: -3.6100 }, P2: { n: 'Recogidas', lat: 37.1708, lon: -3.6025 },
    P3: { n: 'Puerta Real', lat: 37.1733, lon: -3.5997 }, P4: { n: 'Isabel la Católica', lat: 37.1762, lon: -3.5987 },
    P5: { n: 'Gran Vía', lat: 37.1792, lon: -3.6000 }, P6: { n: 'Caleta', lat: 37.1855, lon: -3.6050 },
    Q1: { n: 'Zaidín', lat: 37.1600, lon: -3.5930 }, Q2: { n: 'Paseo del Salón', lat: 37.1695, lon: -3.5958 },
    Q3: { n: 'Triunfo', lat: 37.1838, lon: -3.5975 }, Q4: { n: 'Constitución', lat: 37.1865, lon: -3.5985 },
    R1: { n: 'Palacio de Deportes', lat: 37.1560, lon: -3.6010 }, R2: { n: 'Camino de Ronda Norte', lat: 37.1775, lon: -3.6105 },
    R3: { n: 'Chana', lat: 37.1890, lon: -3.6170 }
  };
  const forma = (id, ids, extra = []) => ({ id, dir: 0, paradas: ids, pts: [...ids.map(i => [paradas[i].lat, paradas[i].lon]), ...extra] });
  return {
    modo: 'demo',
    paradas,
    lineas: [
      { id: 'D1', corto: 'D1', nombre: 'Camino de Ronda – Centro – Caleta (demo)', color: '#d7263d', formas: [forma('D1-0', ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'])] },
      { id: 'D2', corto: 'D2', nombre: 'Zaidín – Centro – Constitución (demo)', color: '#1b998b', formas: [forma('D2-0', ['Q1', 'Q2', 'P3', 'P4', 'P5', 'Q3', 'Q4'])] },
      { id: 'D3', corto: 'D3', nombre: 'Palacio de Deportes – Chana (demo)', color: '#2e86ab', formas: [forma('D3-0', ['R1', 'P1', 'R2', 'R3'])] }
    ]
  };
}
