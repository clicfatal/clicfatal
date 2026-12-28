// Añade al mapa los shorts nuevos de casos reales del canal de YouTube.
// Lo ejecuta GitHub Actions cada hora (.github/workflows/actualizar.yml).
// Necesita el secreto YT_API_KEY (clave de la API de YouTube Data v3).
//
// Reglas para que un vídeo entre solo en el mapa:
//   - Es un short (3 minutos o menos) y lleva #casoreal en el título o la descripción.
//   - El título acaba en «… | Caso, Lugar» (el lugar es lo que se busca en el mapa).
//   - Hashtags opcionales: #sinresolver, #desaparecido / #desaparecida, #paranormal.
// Los vídeos largos se enlazan solos a los shorts cuyo nombre de caso salga en su descripción.
// Lo que no se pueda situar queda en data/pendientes.json para revisarlo a mano.

import { readFile, writeFile } from 'node:fs/promises';

const KEY = process.env.YT_API_KEY;
const CANAL = 'UC29LwHrIBH37RqjMCNVIbGg';
const SUBIDAS = 'UU' + CANAL.slice(2);
if (!KEY) { console.error('Falta el secreto YT_API_KEY'); process.exit(1); }

const leer = async (f, def) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return def; } };
const casos = await leer('data/casos.json', []);
const pendientes = await leer('data/pendientes.json', []);
const ignorados = await leer('data/ignorados.json', []);
const conocidos = new Set([...casos.map(c => c.short), ...pendientes.map(p => p.short), ...ignorados]);

const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const yt = async (ruta, q) => {
  const r = await fetch(`https://www.googleapis.com/youtube/v3/${ruta}?${new URLSearchParams({ ...q, key: KEY })}`);
  if (!r.ok) throw new Error(`YouTube ${r.status}: ${await r.text()}`);
  return r.json();
};
const segundos = d => { const m = d.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || []; return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0); };
const espera = ms => new Promise(r => setTimeout(r, ms));

// 1. Últimas 50 subidas públicas
const lista = await yt('playlistItems', { part: 'contentDetails', playlistId: SUBIDAS, maxResults: 50 });
const ids = lista.items.map(i => i.contentDetails.videoId);
const vids = (await yt('videos', { part: 'snippet,contentDetails', id: ids.join(',') })).items;

let cambios = 0;

// 2. Vídeos largos: enlazar a los casos que nombran
for (const v of vids.filter(v => segundos(v.contentDetails.duration) > 180)) {
  const texto = norm(v.snippet.title + ' ' + v.snippet.description);
  for (const c of casos) {
    if (!c.largo && texto.includes(norm(c.caso).replace(/^(el|la|los|las) (crimen|caso) de /, ''))) { c.largo = v.id; cambios++; console.log('Largo enlazado:', c.caso); }
  }
}

// 3. Shorts nuevos de casos reales
async function situar(...opciones) {
  for (const extra of [{ countrycodes: 'es' }, {}]) for (const lugar of opciones) {
    const u = 'https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q: lugar, format: 'jsonv2', limit: 1, addressdetails: 1, 'accept-language': 'es', ...extra });
    const r = await fetch(u, { headers: { 'User-Agent': 'clicfatal-mapa/1.0 (github.com/clicfatal/clicfatal)' } });
    await espera(1100);
    const [p] = r.ok ? await r.json() : [];
    if (p) {
      const a = p.address || {};
      return { nombre: p.name || lugar, lat: +(+p.lat).toFixed(4), lng: +(+p.lon).toFixed(4), region: a.province || a.state || a.county || '', pais: a.country || '' };
    }
  }
  return null;
}

for (const v of vids) {
  if (conocidos.has(v.id) || segundos(v.contentDetails.duration) > 180) continue;
  const { title, description, publishedAt } = v.snippet;
  const todo = norm(title + ' ' + description);
  if (!todo.includes('#casoreal')) continue;
  const partes = title.replace(/#\S+/g, '').split('|').map(s => s.trim()).filter(Boolean);
  if (partes.length < 2) { pendientes.push({ short: v.id, titulo: title, motivo: 'El título no acaba en «| Caso, Lugar»' }); cambios++; continue; }
  const gancho = partes[0].replace(/\s*[\p{Extended_Pictographic}\uFE0F]+\s*$/u, '').trim();
  let fin = partes[partes.length - 1];
  const anio = (fin.match(/\b(1[5-9]\d\d|20\d\d)\b/) || [])[1] || null;
  fin = fin.replace(/\b(1[5-9]\d\d|20\d\d)\b/, '').replace(/[,\s]+$/, '').trim();
  const trozos = fin.split(',').map(s => s.trim()).filter(Boolean);
  const caso = trozos.length > 1 ? trozos.slice(0, -1).join(', ') : trozos[0];
  const lugar = trozos[trozos.length - 1];
  // Primero el texto entero («Huétor Santillán, Granada»), luego solo lo último («Granada»)
  const sitio = await situar(fin, lugar);
  if (!sitio) { pendientes.push({ short: v.id, titulo: title, motivo: `No encuentro «${lugar}» en el mapa` }); cambios++; continue; }
  const tipo = /#paranormal/.test(todo) ? 'paranormal' : /#desaparecid[oa]|#desaparicion/.test(todo) ? 'desaparecido' : 'asesinato';
  let id = slug(caso); while (casos.some(c => c.id === id)) id += '-2';
  const { nombre, ...resto } = sitio;
  casos.unshift({ id, short: v.id, largo: null, publica: publishedAt, gancho, caso, lugar: nombre, ...resto, anio: anio ? +anio : null, tipo, sin_resolver: /#sinresolver/.test(todo) });
  cambios++;
  console.log('Nuevo caso en el mapa:', caso, '·', lugar);
}

if (cambios) {
  await writeFile('data/casos.json', '[\n' + casos.map(c => JSON.stringify(c)).join(',\n') + '\n]\n');
  await writeFile('data/pendientes.json', JSON.stringify(pendientes, null, 2) + '\n');
}
console.log(cambios ? `${cambios} cambio(s)` : 'Nada nuevo');
