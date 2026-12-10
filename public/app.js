import { crearMotor } from './motor.js';
import { CONFIG } from './config.js';
{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const R = 6371000, rad = x => x * Math.PI / 180;
const dist = (a, b) => { const dLa = rad(b[0] - a[0]), dLo = rad(b[1] - a[1]); const h = Math.sin(dLa / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const metros = m => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
const minTxt = m => m <= 0 ? 'Llegando' : `${m} min`;
const encuadre = () => innerWidth >= 900 ? { paddingTopLeft: [430, 90], paddingBottomRight: [30, 30] } : { paddingTopLeft: [30, 120], paddingBottomRight: [30, $('#hoja').offsetHeight + 20] };

let motor, red, estado, sel = null, yo = null, pestana = 'cerca', filtro = '';
const lineaPorId = {}, lineaPorCorto = {}, lineasDeParada = {};

const mapa = L.map('mapa', { zoomControl: false, preferCanvas: true }).setView([37.1760, -3.5990], 15);
(CONFIG.claveCarto
  ? L.tileLayer(`https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(CONFIG.claveCarto)}`, { maxZoom: 19, attribution: '© OpenStreetMap · © CARTO' })
  : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' })).addTo(mapa);
const capaLinea = L.layerGroup().addTo(mapa), capaDesvios = L.layerGroup().addTo(mapa), capaParadas = L.layerGroup().addTo(mapa);
const capaBuses = L.layerGroup().addTo(mapa), capaZona = L.layerGroup().addTo(mapa);
const marcasParada = {}, marcasBus = {};
let marcaYo = null, circuloYo = null;

// ---------- Datos ----------
async function iniciar() {
  motor = await crearMotor();
  red = motor.red;
  for (const l of red.lineas) {
    lineaPorId[l.id] = l; lineaPorCorto[l.corto] = l;
    l.formas.forEach(f => { f.destino = red.paradas[f.paradas[f.paradas.length - 1]]?.n || ''; for (const p of f.paradas) (lineasDeParada[p] ||= new Set()).add(l.id); });
  }
  for (const [id, p] of Object.entries(red.paradas)) {
    if (!lineasDeParada[id]) continue;
    marcasParada[id] = L.circleMarker([p.lat, p.lon], { radius: 6, weight: 2, color: '#16181d', fillColor: '#fff', fillOpacity: 1 })
      .bindPopup(() => popupParada(id), { maxWidth: 290 });
  }
  mapa.on('zoomend moveend', pintarParadas);
  refrescar();
  setInterval(refrescar, 5000);
  setInterval(() => panel(true), 30000); // tiempos de llegada frescos
  try { if ((await navigator.permissions.query({ name: 'geolocation' })).state === 'granted') localizar(true); } catch {}
}

function refrescar() {
  estado = motor.estado();
  const sim = estado.simulacion;
  $('#puntoVivo').classList.toggle('mal', !!estado.error);
  $('#txtVivo').textContent = estado.error ? 'Sin datos en directo' : sim?.activa ? `Modo prueba · ${estado.vehiculos.length} buses simulados` : 'Tiempos en directo';
  pintar();
}

const desviada = id => estado?.lineas[id]?.estado === 'desviada';
const paradaSaltada = (paradaId, lineaId) => !!estado?.lineas[lineaId]?.paradasSinServicio.includes(paradaId);
const lineasParada = id => [...(lineasDeParada[id] || [])].map(l => lineaPorId[l]).sort((a, b) => a.corto.localeCompare(b.corto, 'es', { numeric: true }));
const chip = (l, extra = '') => `<span class="chip${extra}" style="background:${esc(l?.color || '#555')}">${esc(l?.corto ?? '?')}</span>`;

// Llegadas de una parada: pinta lo guardado al momento y actualiza cuando llega lo nuevo.
function llegadasEn(caja, paradaId, soloLinea, forzar) {
  const pintarJ = j => {
    if (!caja.isConnected) return;
    const lista = j.proximos.filter(x => !soloLinea || x.linea === lineaPorId[soloLinea].corto);
    if (!lista.length) { caja.innerHTML = `<span class="sub">${j.error ? `Tiempos no disponibles ahora (${esc(j.error)})` : soloLinea ? 'Sin llegadas previstas de esta línea' : 'Sin llegadas previstas'}</span>`; return; }
    caja.innerHTML = lista.slice(0, soloLinea ? 3 : 6).map(x => {
      const l = lineaPorCorto[x.linea], salt = l && paradaSaltada(paradaId, l.id);
      return `<button class="llegada" data-sel="${esc(l?.id || '')}">${chip(l, salt ? ' saltada' : '')}<span class="dest">${esc(x.destino.replace(/^\S+\s+/, ''))}</span><b>${minTxt(x.minutos)}</b></button>`;
    }).join('');
  };
  const guardado = motor.llegadasGuardadas(paradaId);
  if (guardado) pintarJ(guardado); else caja.innerHTML = '<span class="sub">Consultando tiempos…</span>';
  if (!guardado || forzar) motor.llegadas(paradaId).then(pintarJ).catch(() => {});
}

// ---------- Mapa ----------
function pintar() {
  capaLinea.clearLayers(); capaDesvios.clearLayers(); capaZona.clearLayers();
  if (sel) {
    const l = lineaPorId[sel];
    for (const f of l.formas) L.polyline(f.pts, { color: l.color, weight: 6, opacity: .85, dashArray: desviada(sel) ? '8 8' : null }).addTo(capaLinea);
    for (const d of estado.lineas[sel]?.desvios || []) L.polyline(d.camino, { color: '#f28c18', weight: 7, opacity: .9, lineCap: 'round' }).bindTooltip('Recorrido desviado').addTo(capaDesvios);
  }
  // Buses (solo existen en modo prueba o con una fuente real), solo de la línea elegida
  const vistos = new Set();
  for (const v of estado.vehiculos) {
    const l = lineaPorId[v.linea];
    if (!l || v.linea !== sel) continue;
    vistos.add(v.id);
    const icono = L.divIcon({ className: '', iconSize: [34, 34], html: `<div class="bus${v.fueraDeRuta ? ' fuera' : ''}" style="background:${esc(l.color)}">${esc(l.corto)}</div>` });
    (marcasBus[v.id] ||= L.marker([v.lat, v.lon]).addTo(capaBuses)).setLatLng([v.lat, v.lon]).setIcon(icono);
  }
  for (const id in marcasBus) if (!vistos.has(id)) { capaBuses.removeLayer(marcasBus[id]); delete marcasBus[id]; }
  if (estado.simulacion?.corte && red.zonaCorte) L.circle(red.zonaCorte.centro, { radius: red.zonaCorte.radio, color: '#c0392b', weight: 2, dashArray: '6 6', fillOpacity: .06, interactive: false }).addTo(capaZona);
  const nDesv = Object.values(estado.lineas).filter(l => l.estado === 'desviada').length;
  $('#aviso').style.display = nDesv ? 'block' : 'none';
  $('#aviso').textContent = nDesv === 1 ? '1 línea va desviada ahora mismo · ver' : `${nDesv} líneas van desviadas ahora mismo · ver`;
  pintarParadas();
  panel();
}

function pintarParadas() {
  const z = mapa.getZoom(), vista = mapa.getBounds().pad(0.2);
  for (const [id, m] of Object.entries(marcasParada)) {
    const deSel = sel && lineasDeParada[id].has(sel);
    const visible = sel ? deSel : z >= 15 && vista.contains(m.getLatLng());
    if (!visible) { capaParadas.removeLayer(m); continue; }
    const salt = sel && paradaSaltada(id, sel);
    m.setRadius(z >= 16 ? 6 : z >= 15 ? 5 : 3).setStyle({ weight: z >= 15 ? 2 : 1.5, fillColor: salt ? '#9aa0a6' : '#fff', color: salt ? '#c0392b' : (sel ? lineaPorId[sel].color : '#16181d'), dashArray: salt ? '2 2' : null });
    capaParadas.addLayer(m);
  }
}

function popupParada(id) {
  const p = red.paradas[id];
  const div = document.createElement('div');
  div.className = 'pop';
  const salt = sel && paradaSaltada(id, sel);
  div.innerHTML = `<h3>${esc(p.n)}</h3><div class="chips">${lineasParada(id).map(l => `<button class="chipbtn" data-sel="${esc(l.id)}" aria-label="Ver línea ${esc(l.corto)}">${chip(l, paradaSaltada(id, l.id) ? ' saltada' : '')}</button>`).join('')}</div>
    ${salt ? '<div class="alt">Esta línea va desviada y ahora no para aquí.</div>' : ''}
    <div class="llegadas"></div><div class="nota">Tiempos de Transportes Rober (vía MovGR)</div>`;
  llegadasEn(div.querySelector('.llegadas'), id, null, true);
  div.addEventListener('click', e => { const b = e.target.closest('[data-sel]'); if (b && b.dataset.sel) { mapa.closePopup(); seleccionar(b.dataset.sel, true); } });
  return div;
}

function seleccionar(id, forzar) {
  sel = !forzar && sel === id ? null : id;
  if (sel) { mapa.fitBounds(L.featureGroup(lineaPorId[sel].formas.map(f => L.polyline(f.pts))).getBounds(), encuadre()); elegirPestana('lineas'); }
  pintar();
}

// ---------- Panel ----------
let ultimaFirma = '';
function panel(forzar = false) {
  const c = $('#cuerpo');
  // No reconstruir si nada relevante cambió (evita parpadeos y peticiones de más)
  const firma = [pestana, sel, filtro, yo && yo.map(x => x.toFixed(4)).join(), JSON.stringify(estado?.simulacion), Object.values(estado?.lineas || {}).map(l => l.estado[0]).join('')].join('|');
  if (!forzar && firma === ultimaFirma) return;
  ultimaFirma = firma;
  if (pestana === 'cerca') return panelCerca(c, forzar);
  return panelLineas(c, forzar);
}

function panelCerca(c, forzar) {
  if (!yo) { c.innerHTML = `<p class="vacio">Activa tu ubicación para ver las paradas que tienes cerca y cuánto le queda a cada bus.</p><button class="boton" id="activarYo">Usar mi ubicación</button>`; $('#activarYo').onclick = () => localizar(true); return; }
  const cerca = Object.keys(marcasParada).map(id => ({ id, p: red.paradas[id], d: dist(yo, [red.paradas[id].lat, red.paradas[id].lon]) }))
    .filter(x => x.d < 600).sort((a, b) => a.d - b.d).slice(0, 6);
  if (!cerca.length) { c.innerHTML = '<p class="vacio">No hay paradas a menos de 600 m.</p>'; return; }
  c.innerHTML = cerca.map(x => `<div class="parada"><button class="cab" data-parada="${esc(x.id)}"><b>${esc(x.p.n)}</b><span class="sub">${metros(x.d)}</span></button><div class="llegadas" data-ll="${esc(x.id)}"></div></div>`).join('');
  c.querySelectorAll('[data-ll]').forEach(caja => llegadasEn(caja, caja.dataset.ll, null, forzar));
  c.querySelectorAll('[data-parada]').forEach(b => b.onclick = () => { const p = red.paradas[b.dataset.parada]; mapa.setView([p.lat, p.lon], 17); marcasParada[b.dataset.parada].addTo(capaParadas).openPopup(); });
  c.onclick = e => { const b = e.target.closest('.llegada[data-sel]'); if (b && b.dataset.sel) seleccionar(b.dataset.sel, true); };
}

function panelLineas(c, forzar) {
  let html = '';
  if (sel) {
    const l = lineaPorId[sel];
    html += `<div class="ficha"><div class="fcab">${chip(l)}<b>${esc(l.nombre)}</b><button class="cerrar" id="quitar" aria-label="Quitar línea">✕</button></div>`;
    if (desviada(sel)) html += `<div class="alt">Va desviada: ${estado.lineas[sel].paradasSinServicio.length} paradas sin servicio (en gris en el mapa).</div>`;
    html += l.formas.map(f => {
      if (!yo) return `<div class="sentido"><span class="sub">Hacia</span> <b>${esc(f.destino)}</b></div>`;
      const mejor = f.paradas.map(id => ({ id, d: dist(yo, [red.paradas[id].lat, red.paradas[id].lon]) })).sort((a, b) => a.d - b.d)[0];
      return `<div class="sentido"><span class="sub">Hacia</span> <b>${esc(f.destino)}</b><br><span class="sub">Tu parada: ${esc(red.paradas[mejor.id].n)} · <span style="white-space:nowrap">${metros(mejor.d)}</span></span><div class="llegadas" data-ll="${esc(mejor.id)}"></div></div>`;
    }).join('');
    if (!yo) html += '<p class="sub">Activa tu ubicación para ver tu parada más cercana y cuánto le queda al bus.</p>';
    html += '</div>';
  }
  html += `<input type="search" id="buscar" placeholder="Buscar línea o destino" value="${esc(filtro)}">`;
  const lista = red.lineas.filter(l => !filtro || (l.corto + ' ' + l.nombre).toLowerCase().includes(filtro))
    .sort((a, b) => (desviada(b.id) - desviada(a.id)) || a.corto.localeCompare(b.corto, 'es', { numeric: true }));
  html += lista.map(l => `<button class="fila${sel === l.id ? ' sel' : ''}" data-linea="${esc(l.id)}">${chip(l)}<span style="flex:1">${esc(l.nombre)}</span>${desviada(l.id) ? '<span class="estado desviada">Desviada</span>' : ''}</button>`).join('') || '<p class="vacio">Ninguna línea coincide.</p>';
  const sim = estado?.simulacion;
  if (sim) html += `<details class="prueba"${sim.activa ? ' open' : ''}><summary>Modo prueba (buses simulados)</summary>
    <p class="sub">Aún no hay posiciones reales de los buses. Esto mueve buses inventados para probar la detección de desvíos.</p>
    <div class="sim"><span>Buses simulados</span><button class="interruptor" id="simOn" aria-pressed="${sim.activa}" aria-label="Buses simulados"></button></div>
    <div class="sim"><span>Cortar el centro</span><button class="interruptor" id="corte" aria-pressed="${sim.corte}" aria-label="Simular corte del centro"${sim.activa ? '' : ' disabled'}></button></div></details>`;
  const activa = document.activeElement?.id === 'buscar';
  c.innerHTML = html;
  c.querySelectorAll('[data-ll]').forEach(caja => llegadasEn(caja, caja.dataset.ll, sel, forzar));
  const inp = $('#buscar');
  inp.oninput = () => { filtro = inp.value.trim().toLowerCase(); panel(); };
  if (activa) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  c.querySelectorAll('[data-linea]').forEach(b => b.onclick = () => seleccionar(b.dataset.linea));
  if ($('#quitar')) $('#quitar').onclick = () => seleccionar(sel);
  if ($('#simOn')) $('#simOn').onclick = () => { motor.activarSimulacion(!sim.activa); refrescar(); };
  if ($('#corte')) $('#corte').onclick = () => { motor.cortarCentro(!sim.corte); refrescar(); };
}

// ---------- Ubicación y controles ----------
function localizar(centrar) {
  if (!navigator.geolocation) return;
  let primera = true;
  navigator.geolocation.watchPosition(pos => {
    yo = [pos.coords.latitude, pos.coords.longitude];
    marcaYo ||= L.marker(yo, { icon: L.divIcon({ className: '', html: '<div class="yo"></div>', iconSize: [18, 18] }), interactive: false, zIndexOffset: 2000 }).addTo(mapa);
    circuloYo ||= L.circle(yo, { radius: 0, color: '#1a73e8', weight: 1, fillOpacity: .08, interactive: false }).addTo(mapa);
    marcaYo.setLatLng(yo); circuloYo.setLatLng(yo).setRadius(pos.coords.accuracy);
    if (centrar && primera && !sel) mapa.setView(yo, 16);
    primera = false;
    panel();
  }, err => { if (centrar) $('#cuerpo').innerHTML = `<p class="vacio">No se pudo obtener tu ubicación (${esc(err.message)}). Revisa los permisos.</p>`; }, { enableHighAccuracy: true, maximumAge: 10000 });
}

$('#btnYo').onclick = () => yo ? mapa.setView(yo, 16) : localizar(true);
$('#aviso').onclick = () => elegirPestana('lineas');
const alturas = ['42vh', '75vh', '18vh'];
let alt = 0;
$('#asa').onclick = () => { alt = (alt + 1) % alturas.length; document.documentElement.style.setProperty('--hoja', alturas[alt]); };
function elegirPestana(p) {
  pestana = p;
  document.querySelectorAll('[role=tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.p === p));
  panel(true);
}
document.querySelectorAll('[role=tab]').forEach(b => b.onclick = () => elegirPestana(b.dataset.p));

iniciar().catch(e => { $('#txtVivo').textContent = 'Error al cargar la red'; console.error(e); });
}
