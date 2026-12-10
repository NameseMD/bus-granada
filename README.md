# Bus Granada en directo

App para Android y web que enseña los autobuses urbanos de Granada **por donde van de verdad**. Cuando cortan el centro y los buses se desvían, la app lo detecta sola y muestra:

- un aviso con las líneas que van desviadas en ese momento;
- en naranja, el recorrido real que están haciendo los buses (el oficial queda en discontinuo);
- en gris y tachadas, las paradas que se están saltando;
- en una parada sin servicio, a cuántos metros pasa el bus por el desvío, con un enlace para verlo en el mapa;
- tu ubicación y las paradas cercanas, con las líneas que pasan por cada una (tachadas si van desviadas);
- al tocar una parada, las **próximas llegadas en minutos** (tiempos de Transportes Rober a través de la API abierta MovGR).

## Cómo funciona

Todo el cálculo va **dentro de la app**, en el móvil o en el navegador, así que no necesita servidor:

1. **Recorridos oficiales**: `npm run construir` genera `public/red.json` a partir del GTFS de Transportes Rober.
   - Primero intenta descargar `movilidadgranada.org/gtfs/gtfs.zip`.
   - Si no puede, usa la copia incluida en `data/gtfs-movgr.zip`, sacada del repositorio `mianfg/movgr-api` (licencia MIT).
2. **Posiciones de los buses**: mientras no haya una fuente real, son **simuladas**. La fuente se configura en `public/config.js` (ver abajo).
3. **Detector de desvíos** (`public/lib/detector.js`): compara cada posición con el recorrido oficial de su línea.
   - Si un bus está a más de 70 m en dos lecturas seguidas, se considera **fuera de ruta**.
   - Lo que recorre mientras va fuera es el **camino del desvío**.
   - Las paradas entre el punto donde salió y el punto donde volvió a su ruta quedan **sin servicio**.
4. **Llegadas**: al tocar una parada, la app pide los minutos a MovGR (`movgr.apis.mianfg.me`).
   - En el APK la llamada va directa.
   - En el navegador, MovGR puede bloquearla; entonces se usa el puente del servidor (`/api/llegadas`).

## App de Android (APK)

`.github/workflows/apk.yml` compila el APK automáticamente. Para usarlo:
1. Sube el proyecto a un repositorio de GitHub (rama `main`).
2. GitHub lo compila solo. A los 5–10 minutos, el APK aparece en **Releases**.
3. Descarga `bus-granada.apk` desde el móvil e instálalo; Android pedirá permitir apps de origen desconocido.

Para compilarlo en tu ordenador con Android Studio:
1. Ejecuta `npm install` y luego `npm run android`.
2. Abre la carpeta `android` en Android Studio.
3. Pulsa *Build > Build APK*.

## Versión web

Instálala y arráncala con Node 18 o superior:
```bash
npm install
npm start      # genera red.json si falta y sirve la app en http://localhost:3000
npm test       # prueba del detector
```
La carpeta `public/` también se puede subir tal cual a cualquier hosting estático (GitHub Pages, Netlify…). En el móvil, la ubicación solo funciona por https.

## Conectar posiciones reales

En `public/config.js`, pon en `tiempoReal` la dirección de un JSON con las posiciones de los buses. Adapta su formato en `public/adaptador.js`: cada bus tiene que quedar como `{ id, linea, lat, lon }`, y `linea` debe ser el `route_id` del GTFS.

Si la fuente es **GTFS-Realtime**, o necesita una clave, usa el servidor como puente:
```bash
FUENTE=gtfsrt RT_URL="https://…/vehiclepositions.pb" npm start
```
Después pon `tiempoReal: 'https://tu-servidor/api/vehiculos'` en `public/config.js`.

**De dónde sacarlas.** MovGR no da las posiciones GPS de los buses, solo los minutos de llegada. Transportes Rober y el área de Movilidad del Ayuntamiento sí tienen una API con posiciones: es la que alimenta Moovit. Lo sólido es pedirles acceso. Conviene mirar también el Punto de Acceso Nacional (nap.transportes.gob.es).

## Ajustes

- Umbrales del detector: `AJUSTES` en `public/lib/detector.js`.
- Zona del corte simulado: `ZONA_CENTRO` en `public/lib/simulador.js`.
- Fuente de tiempo real, intervalo y URL de MovGR: `public/config.js`.

## Límites actuales

- **Los buses del mapa son simulados** hasta que se conecte una fuente real. Las líneas, las paradas y los minutos de llegada sí son reales.
- No calcula minutos de llegada durante un desvío.
- Necesita que pasen uno o dos buses por el desvío para "aprenderlo".
- Los minutos de Rober puede que no tengan en cuenta un desvío; la app lo avisa en la parada.

## Estructura

```
public/                   la app (web y Android): index.html, app.js, motor.js, config.js, adaptador.js
public/lib/               geometría, detector de desvíos y simulador
public/red.json           líneas, recorridos y paradas (generado)
scripts/construir.js      genera red.json y copia Leaflet
scripts/permisos-android.js  añade el permiso de ubicación al proyecto Android
capacitor.config.json     configuración de la app Android (Capacitor)
.github/workflows/apk.yml compilación automática del APK en GitHub
server.js                 servidor opcional: versión web y puente (/api/llegadas, /api/vehiculos)
lib/                      lectura de GTFS y fuentes de tiempo real del servidor
data/gtfs-movgr.zip       copia del GTFS de los buses urbanos
```
