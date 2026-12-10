// Servidor opcional. La app ya funciona sola (todo el cálculo va en el navegador o el móvil);
// este servidor solo sirve la versión web y hace de "puente":
//   /api/llegadas/:parada  -> llegadas de MovGR (para navegadores que bloquean la llamada directa)
//   /api/vehiculos         -> posiciones en tiempo real desde GTFS-Realtime o JSON (FUENTE=gtfsrt|json, RT_URL=...)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FuenteGtfsRt } from './lib/fuentes/gtfsrt.js';
import { FuenteJson } from './lib/fuentes/json.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(DIR, 'public');
const env = process.env;
const PUERTO = +(env.PORT || 3000);
const MOVGR = env.MOVGR === '0' ? '' : (env.MOVGR_URL || 'https://movgr.apis.mianfg.me');
const cab = env.RT_CABECERAS ? JSON.parse(env.RT_CABECERAS) : {};
const fuente = env.FUENTE === 'gtfsrt' ? new FuenteGtfsRt(env.RT_URL, cab) : env.FUENTE === 'json' ? new FuenteJson(env.RT_URL, cab) : null;

if (!fs.existsSync(path.join(PUB, 'red.json'))) { console.error('Falta public/red.json: ejecuta "npm run construir".'); process.exit(1); }
const red = JSON.parse(fs.readFileSync(path.join(PUB, 'red.json'), 'utf8'));

let vehiculos = [], errorRt = null;
if (fuente) {
  const leer = async () => { try { vehiculos = await fuente.leer(); errorRt = null; } catch (e) { errorRt = e.message; } };
  await leer();
  setInterval(leer, +(env.INTERVALO || 15) * 1000);
}

const cache = new Map();
async function llegadas(id) {
  const p = red.paradas[id];
  if (!p || !MOVGR) return { proximos: [], error: 'no disponible' };
  const c = cache.get(id);
  if (c && Date.now() - c.ts < 20000) return c.datos;
  const r = await fetch(`${MOVGR}/bus/llegadas/${encodeURIComponent(p.c)}`, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const datos = await r.json();
  cache.set(id, { ts: Date.now(), datos });
  return datos;
}

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const json = (res, obj, code = 200) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' }); res.end(JSON.stringify(obj)); };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/llegadas/')) {
    try { return json(res, await llegadas(decodeURIComponent(url.pathname.slice(14)))); }
    catch (e) { return json(res, { proximos: [], error: e.message }, 502); }
  }
  if (url.pathname === '/api/vehiculos') return fuente ? json(res, errorRt ? { error: errorRt, vehiculos } : vehiculos) : json(res, { error: 'Sin FUENTE configurada' }, 404);
  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const archivo = path.join(PUB, rel);
  if (!archivo.startsWith(PUB) || !fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) { res.writeHead(404); return res.end('No encontrado'); }
  res.writeHead(200, { 'content-type': TIPOS[path.extname(archivo)] || 'application/octet-stream' });
  fs.createReadStream(archivo).pipe(res);
}).listen(PUERTO, () => console.log(`Bus Granada en http://localhost:${PUERTO}${fuente ? `  (puente de tiempo real: ${env.FUENTE})` : ''}`));
