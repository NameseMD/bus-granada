// Añade el permiso de ubicación al proyecto Android generado por Capacitor.
import fs from 'node:fs';
const f = 'android/app/src/main/AndroidManifest.xml';
let s = fs.readFileSync(f, 'utf8');
for (const p of ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION']) {
  if (!s.includes(p)) s = s.replace('</manifest>', `    <uses-permission android:name="android.permission.${p}" />\n</manifest>`);
}
fs.writeFileSync(f, s);
console.log('Permisos de ubicación añadidos');
