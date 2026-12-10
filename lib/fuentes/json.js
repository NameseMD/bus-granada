// Fuente JSON genérica: para cualquier API que devuelva posiciones de buses.
// Edita adaptador.js en la raíz para traducir su formato al nuestro.
import { adaptar } from '../../public/adaptador.js';

export class FuenteJson {
  constructor(url, cabeceras = {}) { this.url = url; this.cabeceras = cabeceras; }
  async leer() {
    const r = await fetch(this.url, { headers: this.cabeceras });
    if (!r.ok) throw new Error(`JSON: HTTP ${r.status}`);
    return adaptar(await r.json()).filter(v => v && v.id && v.linea && isFinite(v.lat) && isFinite(v.lon));
  }
}
