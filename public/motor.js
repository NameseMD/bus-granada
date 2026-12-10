// El "motor" de la app: corre en el propio móvil (o navegador), sin servidor.
// Lee la red, obtiene posiciones (reales o simuladas), detecta desvíos y pide llegadas.
import { Detector } from './lib/detector.js';
import { Simulador, ZONA_CENTRO } from './lib/simulador.js';
import { CONFIG } from './config.js';
import { adaptar } from './adaptador.js';

export async function crearMotor() {
  const red = await (await fetch('red.json')).json();
  const detector = new Detector(red);
  const sim = new Simulador(red);
  const simulado = !CONFIG.tiempoReal;
  let ts = 0, error = null;

  async function leer() {
    try {
      const v = simulado ? await sim.leer()
        : adaptar(await (await fetch(CONFIG.tiempoReal, { cache: 'no-store' })).json()).filter(x => x && x.id && x.linea && isFinite(x.lat) && isFinite(x.lon));
      detector.actualizar(v);
      ts = Date.now(); error = null;
    } catch (e) { error = e.message; }
  }
  await leer();
  setInterval(leer, (simulado ? 3 : CONFIG.intervalo) * 1000);

  const cache = new Map();
  async function llegadas(paradaId) {
    const p = red.paradas[paradaId];
    if (!p || !CONFIG.movgr) return { proximos: [], error: 'no disponible' };
    const c = cache.get(paradaId);
    if (c && Date.now() - c.ts < 20000) return c.datos;
    const intentos = [`${CONFIG.movgr}/bus/llegadas/${encodeURIComponent(p.c)}`, `api/llegadas/${encodeURIComponent(paradaId)}`];
    for (const url of intentos) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
        if (!r.ok) continue;
        const j = await r.json();
        const datos = { proximos: (j.proximos || []).map(x => ({ linea: String(x.linea?.id ?? x.linea ?? ''), destino: String(x.destino ?? ''), minutos: Number(x.minutos) })) };
        cache.set(paradaId, { ts: Date.now(), datos });
        return datos;
      } catch {}
    }
    return { proximos: [], error: 'sin conexión con el servicio de llegadas' };
  }

  return {
    red: { ...red, zonaCorte: simulado ? ZONA_CENTRO : null },
    estado: () => ({ ts, error, simulacion: simulado ? { corte: sim.corte } : null, ...detector.estado() }),
    cortarCentro: activo => { sim.corte = !!activo; },
    llegadas
  };
}
