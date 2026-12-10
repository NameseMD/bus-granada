import { crearMotor } from './motor.js';
{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const R = 6371000, rad = x => x * Math.PI / 180;
const dist = (a, b) => { const dLa = rad(b[0] - a[0]), dLo = rad(b[1] - a[1]); const h = Math.sin(dLa / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const encuadre = () => { const h = innerWidth >= 900 ? 0 : $('#hoja').offsetHeight; return innerWidth >= 900 ? { paddingTopLeft: [430, 90], paddingBottomRight: [30, 30] } : { paddingTopLeft: [30, 120], paddingBottomRight: [30, h + 20] }; };
const metros = m => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;

let motor, red, estado, sel = null, yo = null, pestana = 'cerca', filtro = '', soloDesviadas = false;
const lineaPorId = {}, lineasDeParada = {};

const mapa = L.map('mapa', { zoomControl: false, preferCanvas: true }).setView([37.1760, -3.5990], 14);
L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { maxZoom: 19, subdomains: 'abcd', attribution: '© OpenStreetMap · © CARTO' }).addTo(mapa);
const capaFormas = L.layerGroup().addTo(mapa), capaDesvios = L.layerGroup().addTo(mapa), capaParadas = L.layerGroup().addTo(mapa);
const capaRastros = L.layerGroup().addTo(mapa), capaBuses = L.layerGroup().addTo(mapa), capaZona = L.layerGroup().addTo(mapa);
const polisLinea = {}, marcasParada = {}, marcasBus = {};
let marcaYo = null, circuloYo = null;

async function iniciar() {
  motor = await crearMotor();
  red = motor.red;
  for (const l of red.lineas) {
    lineaPorId[l.id] = l;
    polisLinea[l.id] = l.formas.map(f => L.polyline(f.pts, { color: l.color, weight: 3, opacity: .55 }).on('click', () => seleccionar(l.id)).addTo(capaFormas));
    for (const f of l.formas) for (const p of f.paradas) (lineasDeParada[p] ||= new Set()).add(l.id);
  }
  for (const [id, p] of Object.entries(red.paradas)) {
    if (!lineasDeParada[id]) continue;
    marcasParada[id] = L.circleMarker([p.lat, p.lon], { radius: 5, weight: 2, color: '#16181d', fillColor: '#fff', fillOpacity: 1 })
      .bindPopup(() => popupParada(id), { maxWidth: 280 });
  }
  if (red.modo === 'demo') mapa.fitBounds(L.featureGroup(Object.values(polisLinea).flat()).getBounds(), encuadre());
  mapa.on('zoomend', () => estado && pintar());
  await refrescar();
  setInterval(refrescar, 5000);
  try { if ((await navigator.permissions.query({ name: 'geolocation' })).state === 'granted') localizar(false); } catch {}
}

async function refrescar() {
  try {
    estado = motor.estado();
    const hace = estado.ts ? Math.max(0, Math.round((Date.now() - estado.ts) / 1000)) : null;
    $('#puntoVivo').classList.toggle('mal', !!estado.error || hace === null || hace > 90);
    $('#txtVivo').textContent = estado.error ? 'Sin datos en directo' : estado.simulacion ? `Buses simulados (${estado.vehiculos.length})` : `En directo · ${estado.vehiculos.length} buses`;
  } catch { $('#puntoVivo').classList.add('mal'); $('#txtVivo').textContent = 'Sin conexión'; return; }
  pintar();
}

const desviada = id => estado?.lineas[id]?.estado === 'desviada';
const paradaSaltada = (paradaId, lineaId) => !!estado?.lineas[lineaId]?.paradasSinServicio.includes(paradaId);

function pintar() {
  for (const [id, polis] of Object.entries(polisLinea)) {
    const activa = !sel || sel === id;
    polis.forEach(p => p.setStyle({ weight: sel === id ? 6 : 3, opacity: activa ? (sel ? .9 : .55) : .12, dashArray: desviada(id) && sel === id ? '8 8' : null }));
  }
  // Desvíos: el recorrido real que están haciendo los buses
  capaDesvios.clearLayers();
  for (const [id, l] of Object.entries(estado.lineas)) {
    if (sel && sel !== id) continue;
    for (const d of l.desvios) L.polyline(d.camino, { color: '#f28c18', weight: sel ? 7 : 5, opacity: .9, lineCap: 'round' })
      .bindTooltip(`Línea ${esc(lineaPorId[id]?.corto)}: recorrido desviado`).addTo(capaDesvios);
  }
  // Buses
  const vistos = new Set();
  capaRastros.clearLayers();
  for (const v of estado.vehiculos) {
    const l = lineaPorId[v.linea]; if (!l) continue;
    vistos.add(v.id);
    const mini = mapa.getZoom() < 15 && sel !== v.linea;
    const icono = L.divIcon({ className: '', iconSize: mini ? [14, 14] : [34, 34], html: `<div class="bus${mini ? ' mini' : ''}${v.fueraDeRuta ? ' fuera' : ''}" style="background:${esc(l.color)};opacity:${!sel || sel === v.linea ? 1 : .25}">${mini ? '' : esc(l.corto)}</div>` });
    const m = marcasBus[v.id] ||= L.marker([v.lat, v.lon]).on('click', () => seleccionar(v.linea)).addTo(capaBuses);
    m.setLatLng([v.lat, v.lon]).setIcon(icono).setZIndexOffset(sel === v.linea ? 1000 : 0);
    m.bindTooltip(`Línea ${esc(l.corto)}${v.fueraDeRuta ? ' · fuera de su recorrido' : ''}`);
    if (sel === v.linea && v.rastro.length > 1) L.polyline(v.rastro, { color: l.color, weight: 3, opacity: .6, dashArray: '2 6' }).addTo(capaRastros);
  }
  for (const id in marcasBus) if (!vistos.has(id)) { capaBuses.removeLayer(marcasBus[id]); delete marcasBus[id]; }
  // Zona de corte (solo en simulación)
  capaZona.clearLayers();
  if (estado.simulacion?.corte && red.zonaCorte) L.circle(red.zonaCorte.centro, { radius: red.zonaCorte.radio, color: '#c0392b', weight: 2, dashArray: '6 6', fillOpacity: .06, interactive: false }).addTo(capaZona);
  // Aviso
  const nDesv = Object.values(estado.lineas).filter(l => l.estado === 'desviada').length;
  const av = $('#aviso');
  av.style.display = nDesv ? 'block' : 'none';
  av.textContent = nDesv === 1 ? '1 línea va desviada ahora mismo · ver' : `${nDesv} líneas van desviadas ahora mismo · ver`;
  pintarParadas();
  panel();
}

function pintarParadas() {
  const z = mapa.getZoom();
  for (const [id, m] of Object.entries(marcasParada)) {
    const lineas = [...lineasDeParada[id]];
    const deSel = sel && lineas.includes(sel);
    const visible = deSel || (!sel && z >= 15);
    if (!visible) { capaParadas.removeLayer(m); continue; }
    const saltada = sel ? paradaSaltada(id, sel) : lineas.every(l => paradaSaltada(id, l));
    m.setStyle({ fillColor: saltada ? '#9aa0a6' : '#fff', color: saltada ? '#c0392b' : '#16181d', radius: deSel ? 6 : 5, dashArray: saltada ? '2 2' : null });
    capaParadas.addLayer(m);
  }
}

function busMasCercano(lineaId, punto) {
  let mejor = null;
  for (const v of estado?.vehiculos || []) if (v.linea === lineaId) { const d = dist(punto, [v.lat, v.lon]); if (!mejor || d < mejor.d) mejor = { d, v }; }
  return mejor;
}

function puntoDesvioCercano(lineaId, punto) {
  let mejor = null;
  for (const d of estado?.lineas[lineaId]?.desvios || []) for (const p of d.camino) { const x = dist(punto, p); if (!mejor || x < mejor.d) mejor = { d: x, p }; }
  return mejor;
}

function popupParada(id) {
  const p = red.paradas[id], pt = [p.lat, p.lon];
  const filas = [...lineasDeParada[id]].map(lid => {
    const l = lineaPorId[lid], salt = paradaSaltada(id, lid), b = busMasCercano(lid, pt);
    let html = `<div style="display:flex;gap:8px;align-items:center;margin:6px 0"><span class="chip${salt ? ' saltada' : ''}" style="background:${esc(l.color)}">${esc(l.corto)}</span>
      <span class="sub">${salt ? 'No para aquí ahora' : b ? `Bus a ${metros(b.d)}` : 'Sin buses en directo'}</span></div>`;
    if (salt) {
      const alt = puntoDesvioCercano(lid, pt);
      if (alt) html += `<div class="alt">Por el desvío, el bus pasa a unos <b>${metros(alt.d)}</b> de aquí. <a href="#" data-ir="${alt.p.join(',')}">Ver dónde</a></div>`;
    }
    return html;
  }).join('');
  const div = document.createElement('div');
  div.className = 'pop';
  div.innerHTML = `<h3>${esc(p.n)}</h3>${filas}<div class="llegadas sub">Consultando próximas llegadas…</div>`;
  motor.llegadas(id).then(j => {
    const caja = div.querySelector('.llegadas');
    if (!j.proximos.length) { caja.textContent = j.error ? 'Llegadas no disponibles ahora.' : 'Sin llegadas previstas.'; return; }
    const porCorto = Object.fromEntries(red.lineas.map(l => [l.corto, l]));
    caja.innerHTML = '<b style="color:#16181d">Próximas llegadas</b>' + j.proximos.slice(0, 6).map(x => {
      const l = porCorto[x.linea], salt = l && paradaSaltada(id, l.id);
      return `<div style="display:flex;gap:8px;align-items:center;margin-top:4px"><span class="chip${salt ? ' saltada' : ''}" style="background:${esc(l?.color || '#555')}">${esc(x.linea)}</span><span style="flex:1">${esc(x.destino)}</span><b style="color:#16181d">${x.minutos <= 0 ? 'Llegando' : esc(x.minutos) + ' min'}</b></div>`;
    }).join('') + '<div style="margin-top:6px;font-size:12px">Tiempos de Transportes Rober vía MovGR. Si la línea va desviada, puede que no pare aquí.</div>';
  }).catch(() => { div.querySelector('.llegadas').textContent = 'Llegadas no disponibles ahora.'; });
  div.addEventListener('click', e => { const a = e.target.closest('[data-ir]'); if (a) { e.preventDefault(); mapa.setView(a.dataset.ir.split(',').map(Number), 17); } });
  return div;
}

function seleccionar(id) {
  sel = sel === id ? null : id;
  if (sel) mapa.fitBounds(L.featureGroup(polisLinea[sel]).getBounds(), encuadre());
  pintar();
}

function panel() {
  const c = $('#cuerpo');
  if (pestana === 'cerca') {
    if (!yo) { c.innerHTML = `<p class="vacio">Activa tu ubicación para ver las paradas cercanas, qué líneas pasan y si alguna va desviada.</p><button class="fila" id="activarYo"><b>Usar mi ubicación</b></button>`; $('#activarYo').onclick = () => localizar(true); return; }
    const cerca = Object.entries(red.paradas).filter(([id]) => lineasDeParada[id]).map(([id, p]) => ({ id, p, d: dist(yo, [p.lat, p.lon]) }))
      .filter(x => x.d < 600).sort((a, b) => a.d - b.d).slice(0, 10);
    c.innerHTML = cerca.length ? cerca.map(x => `<button class="fila" data-parada="${esc(x.id)}"><div><b>${esc(x.p.n)}</b> <span class="sub">· ${metros(x.d)}</span><div class="chips">${[...lineasDeParada[x.id]].map(lid => { const l = lineaPorId[lid]; return `<span class="chip${paradaSaltada(x.id, lid) ? ' saltada' : ''}" style="background:${esc(l.color)}" title="${paradaSaltada(x.id, lid) ? 'Desviada: no para aquí' : ''}">${esc(l.corto)}</span>`; }).join('')}</div></div></button>`).join('')
      : `<p class="vacio">No hay paradas a menos de 600 m.</p>`;
    c.querySelectorAll('[data-parada]').forEach(b => b.onclick = () => { const p = red.paradas[b.dataset.parada]; mapa.setView([p.lat, p.lon], 17); marcasParada[b.dataset.parada].addTo(capaParadas).openPopup(); });
    return;
  }
  const sim = estado?.simulacion ? `<div class="sim"><div><b>Simular corte del centro</b><span class="sub">Los buses que ves son simulados: aún no hay posiciones reales. Al activar esto rodean Puerta Real – Gran Vía y la app detecta el desvío sola.</span></div><button class="interruptor" id="corte" aria-pressed="${estado.simulacion.corte}" aria-label="Simular corte del centro"></button></div>` : '';
  const demo = red.modo === 'demo' ? `<div class="demo">Líneas de demostración (no son las reales): no se pudo descargar el GTFS oficial.</div>` : '';
  const lista = red.lineas.filter(l => !soloDesviadas || desviada(l.id))
    .filter(l => !filtro || (l.corto + ' ' + l.nombre).toLowerCase().includes(filtro))
    .sort((a, b) => (desviada(b.id) - desviada(a.id)) || a.corto.localeCompare(b.corto, 'es', { numeric: true }));
  const activa = document.activeElement?.id === 'buscar';
  c.innerHTML = sim + demo + `<input type="search" id="buscar" placeholder="Buscar línea o destino" value="${esc(filtro)}">` +
    (soloDesviadas ? `<button class="fila" id="todas"><span class="sub">Mostrando solo las desviadas · ver todas</span></button>` : '') +
    (lista.map(l => `<button class="fila${sel === l.id ? ' sel' : ''}" data-linea="${esc(l.id)}"><span class="chip" style="background:${esc(l.color)}">${esc(l.corto)}</span><span style="flex:1">${esc(l.nombre)}${desviada(l.id) && estado.lineas[l.id].paradasSinServicio.length ? `<br><span class="sub">${estado.lineas[l.id].paradasSinServicio.length === 1 ? '1 parada' : estado.lineas[l.id].paradasSinServicio.length + ' paradas'} sin servicio</span>` : ''}</span><span class="estado ${desviada(l.id) ? 'desviada' : 'normal'}">${desviada(l.id) ? 'Desviada' : 'Normal'}</span></button>`).join('') || '<p class="vacio">Ninguna línea coincide.</p>');
  const inp = $('#buscar');
  inp.oninput = () => { filtro = inp.value.trim().toLowerCase(); panel(); };
  if (activa) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  c.querySelectorAll('[data-linea]').forEach(b => b.onclick = () => seleccionar(b.dataset.linea));
  if ($('#todas')) $('#todas').onclick = () => { soloDesviadas = false; panel(); };
  if ($('#corte')) $('#corte').onclick = async () => {
    motor.cortarCentro(!estado.simulacion.corte);
    await refrescar();
  };
}

function localizar(centrar) {
  if (!navigator.geolocation) return;
  let primera = true;
  navigator.geolocation.watchPosition(pos => {
    yo = [pos.coords.latitude, pos.coords.longitude];
    marcaYo ||= L.marker(yo, { icon: L.divIcon({ className: '', html: '<div class="yo"></div>', iconSize: [18, 18] }), interactive: false, zIndexOffset: 2000 }).addTo(mapa);
    circuloYo ||= L.circle(yo, { radius: 0, color: '#1a73e8', weight: 1, fillOpacity: .08, interactive: false }).addTo(mapa);
    marcaYo.setLatLng(yo); circuloYo.setLatLng(yo).setRadius(pos.coords.accuracy);
    if (centrar && primera) mapa.setView(yo, 16);
    primera = false;
    if (pestana === 'cerca') panel();
  }, err => { if (centrar) $('#cuerpo').innerHTML = `<p class="vacio">No se pudo obtener tu ubicación (${esc(err.message)}). Revisa los permisos del navegador.</p>`; }, { enableHighAccuracy: true, maximumAge: 10000 });
}

$('#btnYo').onclick = () => yo ? mapa.setView(yo, 16) : localizar(true);
$('#aviso').onclick = () => { soloDesviadas = true; elegirPestana('lineas'); };
const alturas = ['42vh', '75vh', '18vh'];
let alt = 0;
$('#asa').onclick = () => { alt = (alt + 1) % alturas.length; document.documentElement.style.setProperty('--hoja', alturas[alt]); };
function elegirPestana(p) {
  pestana = p;
  document.querySelectorAll('[role=tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.p === p));
  panel();
}
document.querySelectorAll('[role=tab]').forEach(b => b.onclick = () => elegirPestana(b.dataset.p));

iniciar().catch(e => { $('#txtVivo').textContent = 'Error al cargar la red'; console.error(e); });
}
