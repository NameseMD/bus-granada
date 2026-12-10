// Traduce la respuesta de la API de tiempo real al formato de la app.
// Cada bus debe quedar como: { id, linea, lat, lon, ts }
//   - linea tiene que coincidir con route_id del GTFS (p. ej. "4", "SN1", "C30"...).
//   - ts en milisegundos (opcional).
// Ejemplo para una API que devuelva { buses: [{ coche: 123, linea: "4", latitud: 37.1, longitud: -3.6 }] }:
export function adaptar(datos) {
  const lista = Array.isArray(datos) ? datos : (datos.buses || datos.vehiculos || datos.data || []);
  return lista.map(b => ({
    id: String(b.id ?? b.coche ?? b.vehiculo),
    linea: String(b.linea ?? b.route_id ?? b.line),
    lat: Number(b.lat ?? b.latitud ?? b.latitude),
    lon: Number(b.lon ?? b.lng ?? b.longitud ?? b.longitude),
    ts: b.ts ? Number(b.ts) : Date.now()
  }));
}
