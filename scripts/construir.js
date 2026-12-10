// Prepara la carpeta public/ para que la app funcione sola (web o Android):
//  - public/red.json con líneas, recorridos y paradas (del GTFS oficial o de la copia incluida)
//  - public/vendor/leaflet con la librería del mapa
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { descargarGtfs, leerGtfs } from '../lib/gtfs.js';
import { dist } from '../public/lib/geo.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const descargado = path.join(DIR, 'data', 'gtfs.zip'), copia = path.join(DIR, 'data', 'gtfs-movgr.zip');

let buf, origen;
try { buf = await descargarGtfs(process.env.GTFS_URL || 'http://movilidadgranada.org/gtfs/gtfs.zip', descargado); origen = 'GTFS oficial (descargado)'; }
catch (e) {
  if (fs.existsSync(descargado)) { buf = fs.readFileSync(descargado); origen = 'GTFS descargado anteriormente'; }
  else { buf = fs.readFileSync(copia); origen = 'copia incluida (de MovGR)'; }
}
const red = leerGtfs(buf);
const r5 = x => Math.round(x * 1e5) / 1e5;
for (const l of red.lineas) for (const f of l.formas) {
  const pts = [f.pts[0]];
  for (const p of f.pts.slice(1, -1)) if (dist(pts[pts.length - 1], p) > 6) pts.push(p);
  pts.push(f.pts[f.pts.length - 1]);
  f.pts = pts.map(([a, b]) => [r5(a), r5(b)]);
}
for (const p of Object.values(red.paradas)) { p.lat = r5(p.lat); p.lon = r5(p.lon); }
const usadas = new Set(red.lineas.flatMap(l => l.formas.flatMap(f => f.paradas)));
red.paradas = Object.fromEntries(Object.entries(red.paradas).filter(([id]) => usadas.has(id)));
red.origen = origen;
red.generado = new Date().toISOString().slice(0, 10);
fs.writeFileSync(path.join(DIR, 'public', 'red.json'), JSON.stringify(red));
console.log(`red.json: ${red.lineas.length} líneas, ${Object.keys(red.paradas).length} paradas, desde ${origen}`);

const vendor = path.join(DIR, 'public', 'vendor', 'leaflet');
fs.cpSync(path.join(DIR, 'node_modules', 'leaflet', 'dist'), vendor, { recursive: true });
console.log('Leaflet copiado a public/vendor/leaflet');
