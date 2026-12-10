// Fuente simulada: mueve buses por los recorridos y, si "cortan el centro", los desvía por fuera.
import { preparar, puntoEn, rodearZona, aXY, aLL } from './geo.js';

export const ZONA_CENTRO = { centro: [37.1752, -3.5992], radio: 380 }; // Puerta Real – Isabel la Católica – Gran Vía

export class Simulador {
  constructor(red, zona = ZONA_CENTRO) {
    this.zona = zona;
    this.corte = false;
    this.buses = [];
    for (const l of red.lineas) for (const f of l.formas) {
      const normal = preparar(f.pts);
      const desvio = preparar(rodearZona(f.pts, zona.centro, zona.radio));
      const n = Math.max(2, Math.round(normal.largo / 1500));
      for (let i = 0; i < n; i++) this.buses.push({
        id: `${f.id}-bus${i + 1}`, linea: l.id, normal, desvio,
        frac: i / n, vel: 5 + Math.random() * 2.5
      });
    }
    this.ultimo = Date.now();
  }
  async leer() {
    const ahora = Date.now(), dt = (ahora - this.ultimo) / 1000;
    this.ultimo = ahora;
    return this.buses.map(b => {
      const camino = this.corte ? b.desvio : b.normal;
      b.frac = (b.frac + b.vel * dt / camino.largo) % 1;
      const [x, y] = aXY(puntoEn(camino, b.frac * camino.largo));
      const ruido = () => (Math.random() - 0.5) * 10;
      const [lat, lon] = aLL([x + ruido(), y + ruido()]);
      return { id: b.id, linea: b.linea, lat, lon, ts: ahora };
    });
  }
}
