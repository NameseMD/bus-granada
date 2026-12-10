// Detecta desvíos comparando la posición real de cada bus con su recorrido oficial.
import { preparar, proyectar } from './geo.js';

export const AJUSTES = {
  maxDesvio: 3000,    // m de recorrido oficial que puede saltarse un desvío como mucho
  fuera: 70,          // m: más lejos que esto del recorrido = fuera de ruta
  dentro: 40,         // m: más cerca que esto = ha vuelto al recorrido
  confirmar: 2,       // lecturas seguidas para confirmar un cambio
  ventanaMin: 20,     // min que una línea sigue "desviada" tras el último desvío visto
  rastroMin: 10,      // min de rastro que se guarda por bus
  caducaMin: 3        // min sin datos para olvidar un bus
};

export class Detector {
  constructor(red) {
    this.red = red;
    this.formas = {};
    for (const l of red.lineas) for (const f of l.formas) {
      const p = preparar(f.pts);
      p.paradasA = f.paradas.map(id => ({ id, a: proyectar(p, [red.paradas[id].lat, red.paradas[id].lon]).a }));
      p.linea = l.id;
      this.formas[f.id] = p;
    }
    this.porLinea = Object.fromEntries(red.lineas.map(l => [l.id, l.formas.map(f => f.id)]));
    this.buses = {};
    this.episodios = {}; // linea -> [{forma, desde, hasta, camino, inicio, fin, bus}]
  }

  actualizar(vehiculos, ahora = Date.now()) {
    for (const v of vehiculos) {
      const ids = this.porLinea[v.linea];
      if (!ids) continue;
      const p = [v.lat, v.lon], ts = v.ts || ahora;
      let mejor = null;
      for (const id of ids) { const r = proyectar(this.formas[id], p); if (!mejor || r.d < mejor.d) mejor = { ...r, forma: id }; }
      const b = this.buses[v.id] ||= { id: v.id, linea: v.linea, rastro: [], fuera: false, nF: 0, nD: 0, pend: [] };
      b.linea = v.linea; b.lat = v.lat; b.lon = v.lon; b.ts = ts; b.d = Math.round(mejor.d);
      b.rastro.push([v.lat, v.lon, ts]);
      b.rastro = b.rastro.filter(x => ts - x[2] < AJUSTES.rastroMin * 60e3);

      if (mejor.d > AJUSTES.fuera) { b.nF++; b.nD = 0; b.pend.push(p); }
      else if (mejor.d < AJUSTES.dentro) { b.nD++; b.nF = 0; b.pend = []; }

      if (!b.fuera && b.nF >= AJUSTES.confirmar && b.formaOk) {
        b.fuera = true;
        b.ep = { bus: b.id, forma: b.formaOk, desde: b.aOk, hasta: b.aOk, camino: [b.pOk, ...b.pend], inicio: ts, abierto: true };
        (this.episodios[b.linea] ||= []).push(b.ep);
      } else if (b.fuera && b.ep) {
        b.ep.camino.push(p);
        const f = this.formas[b.ep.forma];
        const ventana = [b.ep.desde, b.ep.desde + AJUSTES.maxDesvio];
        if (b.nD >= AJUSTES.confirmar) {
          const a = proyectar(f, p, ...ventana).a;
          b.ep.hasta = Math.max(b.ep.desde, a);
          b.ep.abierto = false; b.ep.fin = ts;
          b.fuera = false; b.ep = null;
        } else {
          b.ep.hasta = Math.max(b.ep.hasta, proyectar(f, p, ...ventana).a);
        }
      }
      if (!b.fuera && mejor.d < AJUSTES.dentro) { b.formaOk = mejor.forma; b.aOk = mejor.a; b.pOk = p; }
    }
    // Limpieza
    for (const [id, b] of Object.entries(this.buses)) if (ahora - b.ts > AJUSTES.caducaMin * 60e3) {
      if (b.ep) { b.ep.abierto = false; b.ep.fin = b.ts; }
      delete this.buses[id];
    }
    for (const l in this.episodios) {
      this.episodios[l] = this.episodios[l].filter(e => e.abierto || ahora - e.fin < AJUSTES.ventanaMin * 60e3).slice(-12);
    }
  }

  estado() {
    const lineas = {};
    for (const l of this.red.lineas) {
      const eps = this.episodios[l.id] || [];
      const saltadas = new Set();
      for (const e of eps) for (const s of this.formas[e.forma].paradasA) if (s.a > e.desde + 15 && s.a < e.hasta - 15) saltadas.add(s.id);
      lineas[l.id] = {
        estado: eps.length ? 'desviada' : 'normal',
        paradasSinServicio: [...saltadas],
        desvios: eps.map(e => ({ forma: e.forma, abierto: e.abierto, camino: e.camino, desde: Math.round(e.desde), hasta: Math.round(e.hasta) }))
      };
    }
    const vehiculos = Object.values(this.buses).map(b => ({
      id: b.id, linea: b.linea, lat: b.lat, lon: b.lon, ts: b.ts, fueraDeRuta: b.fuera, distanciaRuta: b.d,
      rastro: b.rastro.map(([la, lo]) => [la, lo])
    }));
    return { vehiculos, lineas };
  }
}
