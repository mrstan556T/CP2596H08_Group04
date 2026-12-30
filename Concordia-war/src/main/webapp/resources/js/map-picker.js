// map-picker.js | Concordia Group 04 | Inline pinned Leaflet map & modal (no API key required)
import { modal, close, esc } from './ui.js';

const CAN_THO = [10.0452, 105.7469];
const LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';

let leafletPromise = null;

function loadLeaflet() {
  if (window.L?.map) return Promise.resolve(window.L);
  if (leafletPromise) return leafletPromise;

  if (!document.querySelector('link[data-concordia-leaflet]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = LEAFLET_CSS;
    link.dataset.concordiaLeaflet = '1';
    document.head.appendChild(link);
  }

  leafletPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = LEAFLET_JS;
    script.async = true;
    script.dataset.concordiaLeaflet = '1';
    script.onload = () => {
      if (window.L?.map) resolve(window.L);
      else {
        leafletPromise = null;
        reject(new Error('Leaflet failed to initialize.'));
      }
    };
    script.onerror = () => {
      leafletPromise = null;
      reject(new Error('Could not load Leaflet.'));
    };
    document.head.appendChild(script);
  });
  return leafletPromise;
}

// The map library and the imagery can fail independently. Keep the venue and pin intact.
function mountTiles(L, map) {
  const canvas = map.getContainer();
  const notice = document.createElement('div');
  notice.className = 'map-unavailable';
  notice.hidden = true;
  notice.innerHTML = '<span role="status">Map unavailable</span><button type="button">Retry map</button>';
  canvas.append(notice);
  L.DomEvent.disableClickPropagation(notice);
  const tiles = L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTR });
  tiles.on('load', () => {
    notice.hidden = [...canvas.querySelectorAll('img.leaflet-tile')].some((img) => img.naturalWidth > 0);
  });
  notice.querySelector('button').onclick = () => {
    notice.hidden = true;
    tiles.redraw();
  };
  tiles.addTo(map);
}

function makePinIcon(L) {
  return L.divIcon({
    className: 'cc-map-pin',
    html: `<svg width="28" height="36" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M14 0C6.27 0 0 6.27 0 14c0 9.75 14 22 14 22s14-12.25 14-22C28 6.27 21.73 0 14 0z" fill="#111111"/>
      <circle cx="14" cy="14" r="5" fill="#FFFFFF"/>
    </svg>`,
    iconSize: [28, 36],
    iconAnchor: [14, 36],
  });
}

function parseCoord(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function mapsOpenUrl(lat, lng) {
  const la = parseCoord(lat);
  const ln = parseCoord(lng);
  if (la === null || ln === null) return '';
  return `https://www.google.com/maps?q=${la.toFixed(6)},${ln.toFixed(6)}&hl=en&z=16`;
}

async function reverseGeocode(lat, lng) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=18&accept-language=vi,en`,
    );
    if (!res.ok) return '';
    const data = await res.json();
    return typeof data?.display_name === 'string' ? data.display_name.slice(0, 200) : '';
  } catch {
    return '';
  }
}

async function searchPlaces(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=vn&accept-language=vi,en&q=${encodeURIComponent(q)}`,
  );
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

/** Resolves a venue name/address to {lat, lng} via Nominatim (Vietnam first, fallback by tail segments). */
export async function geocodePlace(query) {
  const raw = String(query || '').trim();
  if (!raw) return null;
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  const candidates = [raw];
  if (parts.length >= 2) candidates.push(parts.slice(-2).join(', '));
  if (parts.length >= 3) candidates.push(parts[parts.length - 1]);
  for (const q of candidates) {
    try {
      const hits = await searchPlaces(q);
      if (hits.length) {
        const lat = Number(hits[0].lat);
        const lng = Number(hits[0].lon);
        if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
      }
    } catch {}
  }
  return null;
}

// Only one inline preview is used by a route. Release its Leaflet listeners on navigation.
let preview;
function clearPreview() {
  preview?.observer?.disconnect();
  preview?.map?.remove();
  preview = null;
}
document.addEventListener('pagerendered', () => {
  if (preview && !preview.container.isConnected) clearPreview();
});

export function mountInlineMiniMap(container, options = {}) {
  if (!container) return;
  clearPreview();
  container.innerHTML = '<div class="mini-map-state" role="status">Loading map…</div>';
  const current = { container };
  preview = current;
  // Avoid fetching the map library and tiles before the venue section is in sight.
  if (!window.IntersectionObserver) return renderMiniMap(current, options);
  current.observer = new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting || current !== preview) return;
    observer.disconnect();
    renderMiniMap(current, options);
  }, { rootMargin: '180px' });
  current.observer.observe(container);
}

async function renderMiniMap(current, options) {
  const { container } = current;
  const { lat, lng, editable = false, onPick = null } = options;
  const initLat = parseCoord(lat);
  const initLng = parseCoord(lng);
  const hasPin = initLat !== null && initLng !== null;
  const center = hasPin ? [initLat, initLng] : CAN_THO;

  let L;
  try {
    L = await loadLeaflet();
  } catch {
    if (current !== preview || !container.isConnected) return;
    container.innerHTML = '<div class="mini-map-state" role="status">Map unavailable<button type="button">Retry map</button></div>';
    container.querySelector('button').onclick = () => mountInlineMiniMap(container, options);
    return;
  }
  if (current !== preview || !container.isConnected) return;

  container.innerHTML = `
    <div class="mini-map-canvas" aria-label="Pinned venue map"></div>
    <div class="mini-map-bar">
      <span class="mini-map-coords">${hasPin ? `${initLat.toFixed(5)}, ${initLng.toFixed(5)}` : editable ? 'Click map to drop pin' : 'No pin saved'}</span>
      <a class="mini-map-link" ${hasPin ? '' : 'hidden'} href="${hasPin ? esc(mapsOpenUrl(initLat, initLng)) : '#'}" target="_blank" rel="noopener noreferrer">Open map</a>
    </div>
  `;

  const canvasEl = container.querySelector('.mini-map-canvas');
  const coordsEl = container.querySelector('.mini-map-coords');
  const linkEl = container.querySelector('.mini-map-link');

  const map = L.map(canvasEl, {
    center,
    zoom: hasPin ? 16 : 13,
    scrollWheelZoom: editable,
    dragging: true,
    zoomControl: true,
  });

  current.map = map;
  mountTiles(L, map);
  requestAnimationFrame(() => {
    if (current === preview) map.invalidateSize();
  });

  const icon = makePinIcon(L);
  let marker = hasPin || editable ? L.marker(center, { draggable: editable, icon }).addTo(map) : null;

  const commitPin = async (la, ln) => {
    const fixedLat = +la.toFixed(6);
    const fixedLng = +ln.toFixed(6);
    if (coordsEl) coordsEl.textContent = `${fixedLat.toFixed(5)}, ${fixedLng.toFixed(5)}`;
    if (linkEl) {
      linkEl.href = mapsOpenUrl(fixedLat, fixedLng);
      linkEl.hidden = false;
    }
    if (typeof onPick === 'function') onPick({ lat: fixedLat, lng: fixedLng, address: null });
    const addr = await reverseGeocode(fixedLat, fixedLng);
    if (addr && typeof onPick === 'function') onPick({ lat: fixedLat, lng: fixedLng, address: addr });
  };

  if (editable) {
    map.on('click', (ev) => {
      const { lat: la, lng: ln } = ev.latlng;
      if (!marker) marker = L.marker([la, ln], { draggable: true, icon }).addTo(map);
      else marker.setLatLng([la, ln]);
      commitPin(la, ln);
    });
    if (marker) {
      marker.on('dragend', () => {
        const p = marker.getLatLng();
        commitPin(p.lat, p.lng);
      });
    }
  }
}

export async function openMapPicker(targetInput, { latInput = null, lngInput = null, onConfirm = null } = {}) {
  if (!targetInput) return;
  const dlg = modal(
    'Pin venue on map',
    `<div class="map-picker" id="mapPickerRoot">
      <p class="map-picker-status">Loading map…</p>
    </div>`,
    'map-picker-dialog',
  );
  const root = dlg.querySelector('#mapPickerRoot');

  let L;
  try {
    L = await loadLeaflet();
  } catch {
    root.innerHTML = `<p class="map-picker-status">Could not load map. Check internet connection or enter the venue manually.</p>`;
    return;
  }
  if (!root.isConnected) return;

  const initLat = parseCoord(latInput?.value);
  const initLng = parseCoord(lngInput?.value);
  const startPos = initLat !== null && initLng !== null ? [initLat, initLng] : CAN_THO;

  root.innerHTML = `
    <div class="map-picker-search-row">
      <input type="text" id="mapSearchInput" placeholder="Search place or address in Vietnam" autocomplete="off" value="${esc(targetInput.value.trim())}">
      <button type="button" id="mapSearchBtn">Search</button>
    </div>
    <ul class="map-search-results" id="mapSearchResults" hidden></ul>
    <div class="map-picker-canvas" id="mapPickerCanvas" aria-label="Interactive Leaflet Map"></div>
    <div class="map-picker-footer">
      <div class="map-picker-selected">
        <small>Selected location</small>
        <strong id="mapSelectedText">${esc(targetInput.value.trim() || 'Click on the map or drag the pin')}</strong>
      </div>
      <div class="map-picker-actions">
        <button type="button" id="mapCancelBtn">Cancel</button>
        <button type="button" id="mapConfirmBtn" class="primary">Use pin</button>
      </div>
    </div>
  `;

  const searchInput = root.querySelector('#mapSearchInput');
  const searchBtn = root.querySelector('#mapSearchBtn');
  const resultsEl = root.querySelector('#mapSearchResults');
  const canvasEl = root.querySelector('#mapPickerCanvas');
  const selectedEl = root.querySelector('#mapSelectedText');
  const confirmBtn = root.querySelector('#mapConfirmBtn');
  const cancelBtn = root.querySelector('#mapCancelBtn');

  let chosenLat = startPos[0];
  let chosenLng = startPos[1];
  let chosenAddress = targetInput.value.trim();

  const map = L.map(canvasEl, { center: startPos, zoom: initLat !== null ? 16 : 13 });
  dlg.addEventListener('close', () => map.remove(), { once: true });
  mountTiles(L, map);
  requestAnimationFrame(() => {
    if (dlg.open) map.invalidateSize();
  });

  const icon = makePinIcon(L);
  const marker = L.marker(startPos, { draggable: true, icon }).addTo(map);

  const setPin = (la, ln, addr) => {
    chosenLat = +la.toFixed(6);
    chosenLng = +ln.toFixed(6);
    if (addr !== null) chosenAddress = String(addr || '').trim().slice(0, 200);
    selectedEl.textContent = chosenAddress || `${chosenLat.toFixed(5)}, ${chosenLng.toFixed(5)}`;
  };

  const resolveAndSet = async (la, ln) => {
    setPin(la, ln, null);
    selectedEl.textContent = 'Resolving address…';
    const addr = await reverseGeocode(la, ln);
    setPin(la, ln, addr);
  };

  map.on('click', (ev) => {
    marker.setLatLng(ev.latlng);
    resolveAndSet(ev.latlng.lat, ev.latlng.lng);
  });
  marker.on('dragend', () => {
    const p = marker.getLatLng();
    resolveAndSet(p.lat, p.lng);
  });

  const runSearch = async () => {
    const q = searchInput.value.trim();
    if (!q) return;
    searchBtn.disabled = true;
    searchBtn.textContent = 'Searching…';
    resultsEl.hidden = true;
    try {
      const items = await searchPlaces(q);
      if (!items.length) {
        resultsEl.innerHTML = `<li class="is-empty">No matching places found in Vietnam.</li>`;
      } else {
        resultsEl.innerHTML = items
          .map(
            (it) =>
              `<li data-lat="${esc(it.lat)}" data-lng="${esc(it.lon)}" data-name="${esc(it.display_name)}">${esc(it.display_name)}</li>`,
          )
          .join('');
      }
      resultsEl.hidden = false;
    } catch {
      resultsEl.innerHTML = `<li class="is-empty">Search unavailable right now.</li>`;
      resultsEl.hidden = false;
    } finally {
      searchBtn.disabled = false;
      searchBtn.textContent = 'Search';
    }
  };

  searchBtn.addEventListener('click', runSearch);
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runSearch();
    }
  });
  resultsEl.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-lat]');
    if (!li) return;
    const la = Number(li.dataset.lat);
    const ln = Number(li.dataset.lng);
    map.setView([la, ln], 16);
    marker.setLatLng([la, ln]);
    setPin(la, ln, li.dataset.name);
    resultsEl.hidden = true;
  });

  cancelBtn.addEventListener('click', () => close());
  confirmBtn.addEventListener('click', () => {
    if (chosenAddress) targetInput.value = chosenAddress;
    if (latInput) latInput.value = String(chosenLat);
    if (lngInput) lngInput.value = String(chosenLng);
    targetInput.dispatchEvent(new Event('input', { bubbles: true }));
    targetInput.dispatchEvent(new Event('change', { bubbles: true }));
    if (typeof onConfirm === 'function') onConfirm({ lat: chosenLat, lng: chosenLng, address: chosenAddress });
    close();
  });
}
