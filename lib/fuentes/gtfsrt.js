// Fuente GTFS-Realtime (VehiclePositions): el formato estándar si Rober/Ayuntamiento lo publican.
import GtfsRealtimeBindings from 'gtfs-realtime-bindings';
const { transit_realtime } = GtfsRealtimeBindings;

export function decodificar(buf) {
  const feed = transit_realtime.FeedMessage.decode(new Uint8Array(buf));
  return feed.entity.filter(e => e.vehicle?.position).map(e => ({
    id: e.vehicle.vehicle?.id || e.id,
    linea: e.vehicle.trip?.routeId || '',
    lat: e.vehicle.position.latitude,
    lon: e.vehicle.position.longitude,
    ts: e.vehicle.timestamp ? Number(e.vehicle.timestamp) * 1000 : Date.now()
  }));
}

export class FuenteGtfsRt {
  constructor(url, cabeceras = {}) { this.url = url; this.cabeceras = cabeceras; }
  async leer() {
    const r = await fetch(this.url, { headers: this.cabeceras });
    if (!r.ok) throw new Error(`GTFS-RT: HTTP ${r.status}`);
    return decodificar(await r.arrayBuffer());
  }
}
