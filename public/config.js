// Configuración de la app. Cambia esto y vuelve a generar la app.
export const CONFIG = {
  // Dirección de las posiciones en tiempo real de los buses (JSON).
  // Vacía = buses simulados. El formato se traduce en adaptador.js.
  // También puede ser el puente del servidor: https://tu-servidor/api/vehiculos
  tiempoReal: '',
  // Cada cuántos segundos se leen las posiciones.
  intervalo: 15,
  // API de llegadas por parada (minutos). Vacía = sin llegadas.
  movgr: 'https://movgr.apis.mianfg.me',
  // Mapa de fondo. Sin clave se usa OpenStreetMap.
  // Con una clave gratuita de CARTO (carto.com/basemaps/apikey) se usa su estilo Voyager.
  claveCarto: ''
};
