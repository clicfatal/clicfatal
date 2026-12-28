{
// ---------- Configuración ----------
const ZONAS = {
  espana:  { bounds: [[-9.6, 35.7], [4.6, 43.9]], paises: ['España'] },
  america: { bounds: [[-118, -56], [-34, 33]], paises: ['México','Cuba','Argentina','Colombia','Perú','Chile','Venezuela','Ecuador','Bolivia','Uruguay','Paraguay','Guatemala','Honduras','El Salvador','Nicaragua','Costa Rica','Panamá','República Dominicana','Puerto Rico'] },
  mundo:   { bounds: [[-150, -50], [150, 65]], paises: null }
};
const TIPOS = { asesinato:'Asesinato', desaparecido:'Desaparición', paranormal:'Paranormal', misterio:'Misterio', atentado:'Atentado', historico:'Caso histórico', escandalo:'Escándalo' };
const ROJO = '#e3121d';

const $ = id => document.getElementById(id);
const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mini = id => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;

let casos = [], zona = 'espana', filtro = 'todos', texto = '', abierto = null;
let favs = [];
try { favs = JSON.parse(localStorage.getItem('cf-favs') || '[]'); } catch (e) {}
const guardaFavs = () => { try { localStorage.setItem('cf-favs', JSON.stringify(favs)); } catch (e) {} };

// ---------- Mapa (oscuro, con el rojo como único color) ----------
const estilo = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
  layers: [
    { id: 'fondo', type: 'background', paint: { 'background-color': '#1a1316' } },
    { id: 'agua', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': '#07080b' } },
    { id: 'parques', type: 'fill', source: 'omt', 'source-layer': 'landcover', minzoom: 8, paint: { 'fill-color': '#1d171a', 'fill-opacity': .6 } },
    { id: 'edificios', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': '#241b1f' } },
    { id: 'calles', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 11,
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'tertiary', 'secondary']]],
      paint: { 'line-color': '#2c2226', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, .4, 16, 3] } },
    { id: 'carreteras', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 6,
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
      paint: { 'line-color': '#3a2b30', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, .5, 14, 4] } },
    { id: 'provincias', type: 'line', source: 'omt', 'source-layer': 'boundary', minzoom: 5,
      filter: ['all', ['==', ['get', 'admin_level'], 6], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': '#3d2a30', 'line-width': .6, 'line-dasharray': [2, 2] } },
    { id: 'comunidades', type: 'line', source: 'omt', 'source-layer': 'boundary',
      filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': '#5a3a42', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, .5, 10, 1.4] } },
    { id: 'paises', type: 'line', source: 'omt', 'source-layer': 'boundary',
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': '#8a5560', 'line-width': ['interpolate', ['linear'], ['zoom'], 2, .7, 8, 2] } },
    { id: 'pueblos', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 9,
      filter: ['in', ['get', 'class'], ['literal', ['village', 'town', 'suburb', 'hamlet']]],
      layout: { 'text-field': ['coalesce', ['get', 'name:es'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 12 },
      paint: { 'text-color': '#8c7b7f', 'text-halo-color': '#0b0709', 'text-halo-width': 1.2 } },
    { id: 'ciudades', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 4.5,
      filter: ['==', ['get', 'class'], 'city'],
      layout: { 'text-field': ['coalesce', ['get', 'name:es'], ['get', 'name']], 'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 5, 11, 10, 15] },
      paint: { 'text-color': '#c9b8bb', 'text-halo-color': '#0b0709', 'text-halo-width': 1.4 } },
    { id: 'nombres-paises', type: 'symbol', source: 'omt', 'source-layer': 'place', maxzoom: 6,
      filter: ['==', ['get', 'class'], 'country'],
      layout: { 'text-field': ['coalesce', ['get', 'name:es'], ['get', 'name']], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-transform': 'uppercase', 'text-letter-spacing': .15 },
      paint: { 'text-color': '#6f5a5f', 'text-halo-color': '#0b0709', 'text-halo-width': 1 } }
  ]
};

const map = new maplibregl.Map({
  container: 'map', style: estilo, bounds: ZONAS.espana.bounds,
  fitBoundsOptions: { padding: pad() }, attributionControl: { compact: true }, maxPitch: 0, dragRotate: false
});
map.touchZoomRotate.disableRotation();
map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

function pad(conFicha = false) {
  if (innerWidth >= 900) return { top: 120, bottom: 40, left: 40, right: conFicha ? 860 : 440 };
  return { top: 100, bottom: conFicha ? innerHeight * .55 : 140, left: 8, right: 8 };
}

// ---------- Datos ----------
const publicado = c => !c.publica || new Date(c.publica) <= new Date();

function visibles() {
  const paises = ZONAS[zona].paises, q = norm(texto);
  return casos.filter(c => {
    if (paises && !paises.includes(c.pais)) return false;
    if (filtro === 'sin_resolver' && !c.sin_resolver) return false;
    if (filtro === 'favoritos' && !favs.includes(c.id)) return false;
    if (['asesinato', 'desaparecido', 'paranormal'].includes(filtro) && c.tipo !== filtro) return false;
    if (q && !norm([c.caso, c.lugar, c.region, c.pais, c.gancho].join(' ')).includes(q)) return false;
    return true;
  });
}

function geo(lista) {
  return { type: 'FeatureCollection', features: lista.map(c => ({
    type: 'Feature', geometry: { type: 'Point', coordinates: [c.lng, c.lat] }, properties: { id: c.id }
  })) };
}

// ---------- Pintar lista y mapa ----------
function pinta() {
  const lista = visibles();
  const pueblos = new Set(lista.map(c => c.lugar)).size;
  $('cuenta').innerHTML = lista.length
    ? `<b>${lista.length}</b> ${lista.length === 1 ? 'caso' : 'casos'} en <b>${pueblos}</b> ${pueblos === 1 ? 'lugar' : 'lugares'}`
    : 'Ningún caso con este filtro';
  $('lista').innerHTML = lista.length ? lista.map(c => `
    <li><button data-id="${esc(c.id)}">
      <img loading="lazy" src="${mini(c.short)}" alt="">
      <span><span class="t">${esc(c.gancho)}</span>
      <span class="l">${esc(c.lugar)}${c.anio ? ' · ' + esc(c.anio) : ''}${c.sin_resolver ? ' · <i>Sin resolver</i>' : ''}</span></span>
    </button></li>`).join('')
    : `<li class="vacio">${filtro === 'favoritos' ? 'Aún no has guardado ningún caso. Abre uno y pulsa ☆ Guardar.' : 'No hay casos aquí todavía. ¡Pídenos el de tu pueblo!'}</li>`;
  const src = map.getSource('casos');
  if (src) src.setData(geo(lista));
}

function capas() {
  map.addSource('casos', { type: 'geojson', data: geo(visibles()), cluster: true, clusterRadius: innerWidth < 900 ? 30 : 40, clusterMaxZoom: 11 });
  map.addLayer({ id: 'grupo-brillo', type: 'circle', source: 'casos', filter: ['has', 'point_count'],
    paint: { 'circle-color': ROJO, 'circle-radius': ['step', ['get', 'point_count'], 26, 5, 32, 10, 40], 'circle-blur': 1, 'circle-opacity': .7 } });
  map.addLayer({ id: 'grupo', type: 'circle', source: 'casos', filter: ['has', 'point_count'],
    paint: { 'circle-color': ROJO, 'circle-radius': ['step', ['get', 'point_count'], 15, 5, 19, 10, 24], 'circle-stroke-color': '#ffb3b7', 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'grupo-num', type: 'symbol', source: 'casos', filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-allow-overlap': true },
    paint: { 'text-color': '#ffffff' } });
  map.addLayer({ id: 'caso-brillo', type: 'circle', source: 'casos', filter: ['!', ['has', 'point_count']],
    paint: { 'circle-color': ROJO, 'circle-radius': 16, 'circle-blur': 1, 'circle-opacity': .8 } });
  map.addLayer({ id: 'caso', type: 'circle', source: 'casos', filter: ['!', ['has', 'point_count']],
    paint: { 'circle-color': '#ff3b45', 'circle-radius': 7, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } });

  // Latido de los puntos
  let t0 = performance.now();
  const late = now => {
    const k = (Math.sin((now - t0) / 380) + 1) / 2;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      map.setPaintProperty('caso-brillo', 'circle-radius', 13 + k * 9);
      map.setPaintProperty('caso-brillo', 'circle-opacity', .9 - k * .45);
    }
    requestAnimationFrame(late);
  };
  requestAnimationFrame(late);

  map.on('click', 'grupo', async e => {
    const f = e.features[0];
    const z = await map.getSource('casos').getClusterExpansionZoom(f.properties.cluster_id);
    map.easeTo({ center: f.geometry.coordinates, zoom: z + .3, padding: pad() });
  });
  map.on('click', 'caso', e => abre(e.features[0].properties.id));
  for (const l of ['grupo', 'caso']) {
    map.on('mouseenter', l, () => map.getCanvas().style.cursor = 'pointer');
    map.on('mouseleave', l, () => map.getCanvas().style.cursor = '');
  }
}

// Mueve el mapa a una zona. Si la pantalla es pequeña y el hueco no basta, quita el margen.
function irA(z, duration = 1600) {
  const b = ZONAS[z].bounds;
  const cam = map.cameraForBounds(b, { padding: pad() }) || map.cameraForBounds(b, { padding: 10 });
  if (cam) map.flyTo({ ...cam, duration, essential: true });
}

// ---------- Ficha de un caso ----------
function abre(id, volar = true) {
  const c = casos.find(x => x.id === id);
  if (!c) return;
  abierto = c;
  $('f-img').src = mini(c.short);
  $('f-mini').href = $('f-short').href = `https://www.youtube.com/shorts/${encodeURIComponent(c.short)}`;
  $('f-meta').textContent = [c.lugar, c.region !== c.lugar ? c.region : null, c.pais !== 'España' ? c.pais : null, c.anio].filter(Boolean).join(' · ');
  $('f-gancho').textContent = c.gancho;
  $('f-caso').textContent = c.caso;
  $('f-chips').innerHTML = (c.sin_resolver ? '<span class="sr">Sin resolver</span>' : '') + (TIPOS[c.tipo] ? `<span>${esc(TIPOS[c.tipo])}</span>` : '');
  const largo = $('f-largo');
  largo.hidden = !c.largo;
  if (c.largo) largo.href = `https://www.youtube.com/watch?v=${encodeURIComponent(c.largo)}`;
  marcaFav();
  $('ficha').hidden = false;
  if (location.hash !== '#' + c.id) history.replaceState(null, '', '#' + c.id);
  if (volar) map.flyTo({ center: [c.lng, c.lat], zoom: Math.max(map.getZoom(), 12), padding: pad(true), speed: 1.6 });
}
function cierra() {
  if (!abierto) return;
  $('ficha').hidden = true; abierto = null;
  history.replaceState(null, '', location.pathname);
}
function marcaFav() {
  const on = abierto && favs.includes(abierto.id);
  $('f-fav').textContent = on ? '★ Guardado' : '☆ Guardar';
}

// ---------- Eventos ----------
$('lista').addEventListener('click', e => { const b = e.target.closest('button[data-id]'); if (!b) return; hoja(false); abre(b.dataset.id); });
$('cerrar').addEventListener('click', cierra);
addEventListener('keydown', e => { if (e.key === 'Escape' && abierto) cierra(); });
$('buscar').addEventListener('input', e => { texto = e.target.value; pinta(); });
$('filtros').addEventListener('click', e => {
  const b = e.target.closest('button[data-f]'); if (!b) return;
  filtro = b.dataset.f;
  for (const x of $('filtros').children) x.classList.toggle('on', x === b);
  pinta();
});
document.querySelector('.zones').addEventListener('click', e => {
  const b = e.target.closest('button[data-zona]'); if (!b) return;
  zona = b.dataset.zona;
  for (const x of b.parentNode.children) x.classList.toggle('on', x === b);
  cierra();
  irA(zona);
  pinta();
});
$('azar').addEventListener('click', () => {
  const l = visibles(); if (!l.length) return;
  abre(l[Math.floor(Math.random() * l.length)].id);
});
// Abre o pliega la lista en el móvil, con el texto del botón a juego
function hoja(abrir) {
  document.body.classList.toggle('abierto', abrir);
  $('tirador').setAttribute('aria-expanded', abrir);
  $('tirador').textContent = abrir ? '−' : '+';
  $('tirador').setAttribute('aria-label', abrir ? 'Ocultar la lista' : 'Ver la lista de casos');
}
$('tirador').addEventListener('click', () => hoja(!document.body.classList.contains('abierto')));
$('cuenta').addEventListener('click', () => hoja(true));
$('buscar').addEventListener('focus', () => hoja(true));
map.on('dragstart', () => hoja(false));
$('f-fav').addEventListener('click', () => {
  if (!abierto) return;
  favs = favs.includes(abierto.id) ? favs.filter(x => x !== abierto.id) : [...favs, abierto.id];
  guardaFavs(); marcaFav(); if (filtro === 'favoritos') pinta();
});
$('f-compartir').addEventListener('click', async () => {
  const url = location.origin + location.pathname + '#' + abierto.id;
  try {
    if (navigator.share) await navigator.share({ title: abierto.gancho, url });
    else { await navigator.clipboard.writeText(url); $('f-compartir').textContent = '¡Copiado!'; setTimeout(() => $('f-compartir').textContent = 'Compartir', 1800); }
  } catch (e) {}
});
addEventListener('hashchange', () => { const id = location.hash.slice(1); if (id) abre(id); });

// ---------- Arranque ----------
fetch('data/casos.json', { cache: 'no-cache' })
  .then(r => r.json())
  .then(d => {
    casos = d.filter(publicado).sort((a, b) => (b.publica || '').localeCompare(a.publica || ''));
    pinta();
    const arranca = () => {
      irA('espana', 0);
      capas();
      const id = location.hash.slice(1);
      if (id) abre(id);
    };
    map.loaded() ? arranca() : map.on('load', arranca);
  })
  .catch(() => { $('cuenta').textContent = 'No se han podido cargar los casos. Recarga la página.'; });
}
