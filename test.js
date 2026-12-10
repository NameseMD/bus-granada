// Prueba rápida del detector con el simulador y la red de demostración (sin red).
import { redDemo } from './lib/gtfs.js';
import { Detector } from './public/lib/detector.js';
import { Simulador } from './public/lib/simulador.js';
import { decodificar } from './lib/fuentes/gtfsrt.js';
import GtfsRealtimeBindings from 'gtfs-realtime-bindings';

const red = redDemo(), det = new Detector(red), sim = new Simulador(red);
let t = Date.now();
const paso = async n => { for (let i = 0; i < n; i++) { sim.ultimo = Date.now() - 5000; t += 5000; const v = await sim.leer(); v.forEach(x => x.ts = t); det.actualizar(v, t); } };
await paso(60);
let e = det.estado();
console.log('Sin corte:', Object.entries(e.lineas).map(([k, v]) => `${k}=${v.estado}`).join(' '));
if (Object.values(e.lineas).some(l => l.estado !== 'normal')) throw new Error('no debería haber desvíos');
sim.corte = true; await paso(120);
e = det.estado();
console.log('Con corte:', Object.entries(e.lineas).map(([k, v]) => `${k}=${v.estado} [${v.paradasSinServicio.map(id => red.paradas[id].n).join(', ')}]`).join(' | '));
if (e.lineas.D1.estado !== 'desviada' || e.lineas.D2.estado !== 'desviada' || e.lineas.D3.estado !== 'normal') throw new Error('detección incorrecta');

const { transit_realtime: rt } = GtfsRealtimeBindings;
const buf = rt.FeedMessage.encode({ header: { gtfsRealtimeVersion: '2.0' }, entity: [{ id: 'e1', vehicle: { vehicle: { id: '501' }, trip: { routeId: '4' }, position: { latitude: 37.17, longitude: -3.6 }, timestamp: 1765000000 } }] }).finish();
console.log('GTFS-RT:', JSON.stringify(decodificar(buf)));
console.log('OK');
