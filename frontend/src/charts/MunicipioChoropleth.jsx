// MunicipioChoropleth — the intra-UF municipal choropleth: one state's municípios,
// shaded by the active metric. The finest geography the dashboard can draw, and the
// piece that makes a sub-UF filter finally VISIBLE — before this, narrowing to a
// mesorregião left BrazilChoropleth shading the whole state, unchanged
// (PLANS/geo_subregions.md, step 7).
//
//   <MunicipioChoropleth uf="PA" data valueKey label onSelect selectedCity names/>
//   data  = [{ cityCode, name, [valueKey] }]  (cityCode = the 7-digit IBGE code)
//   names = { cityCode: name } for EVERY município, with a row or not: the IBGE roster
//           (/api/geo-mesh). The balloon names a município with no row from it.
//
// Geometry is a vendored per-UF GeoJSON (frontend/public/geo/municipios/<UF>.json,
// ~7-69 KB gzipped) fetched on demand and cached per UF for the session. Deliberately
// NOT the whole-country municipal mesh: that is ~836 KB gzipped — heavier than
// maplibre itself — and 5570 polygons at country zoom are unreadable smudges.
//
// IBGE ships each feature with `codarea` = the 7-digit city code, which is already
// this project's join key end to end (dim_geo_municipio.city_code → /api/geo-mesh's
// cityCode → the /api/municipio-yearly cube), so no mapping table is involved.
//
// maplibre-gl is lazy-loaded, exactly as in BrazilChoropleth — the two share the
// scale/legend logic (choroplethScale.js) so the UF and município maps read alike.

import { useEffect, useMemo, useRef, useState } from 'react';

import { cssVar } from './_base';
import {
  NODATA, escapeHtml, fillColorExpression, fmtMapValue, presentValue, rowsSignature,
  ufColorScaleQuantile,
} from './choroplethScale';
import { sanitizeFeatureCollection } from './geoSanitize';
import { loadMaplibre } from './maplibreLoader';

// Maps with an 'idle' retry already queued (see BrazilChoropleth: one wait per map,
// replaying the LATEST paint, never a queue of stale closures).
const IDLE_WAIT = new WeakSet();

// uf -> Promise<FeatureCollection>. Module-level so switching away from a UF and back
// (or toggling metric) never refetches, and two mounts of this component share one
// in-flight request. A failed fetch is evicted so a later attempt can retry.
const MESH_CACHE = new Map();

export function loadMunicipioMesh(uf) {
  if (!uf) return Promise.resolve(null);
  if (MESH_CACHE.has(uf)) return MESH_CACHE.get(uf);
  const p = fetch(`/geo/municipios/${uf}.json`)
    .then((r) => {
      if (!r.ok) throw new Error(`malha municipal de ${uf}: HTTP ${r.status}`);
      return r.json();
    })
    // Same defensive pass the UF mesh gets: a malformed ring crashes maplibre's
    // geojson-vt worker and blanks the map rather than throwing where we can catch it.
    .then((fc) => sanitizeFeatureCollection(fc))
    .catch((err) => {
      MESH_CACHE.delete(uf);
      throw err;
    });
  MESH_CACHE.set(uf, p);
  return p;
}

const fmtCompact = (v) => fmtMapValue(v) ?? '—';

export function MunicipioChoropleth({
  uf, data, valueKey, label, height = 420, onSelect, selectedCity, narrowed = false, onBackground,
  focusCity = null, names = null,
}) {
  const ref = useRef(null);
  const mapRef = useRef(null);
  // One state object TAGGED with the UF it belongs to, rather than a mesh + an
  // effect that nulls it on every UF change: clearing state synchronously in an
  // effect body is a cascading render (and what react-hooks/set-state-in-effect
  // flags). Tagging lets the current UF's mesh be *derived* during render — a stale
  // UF's payload simply doesn't match and reads as "still loading".
  const [loaded, setLoaded] = useState({ uf: null, fc: null, error: null });
  const [layerReady, setLayerReady] = useState(false);
  // maplibre itself failing (no WebGL, a chunk that did not load). The two catch blocks
  // below called `setFailed`, a setter this component never declared: the ReferenceError
  // escaped the async IIFE as an unhandled rejection and the map area stayed BLANK, with
  // no notice, exactly on the browsers the notice exists for.
  const [mapError, setMapError] = useState(null);
  const current = loaded.uf === uf ? loaded : { fc: null, error: null };
  const mesh = current.fc;
  const failed = current.error || mapError;

  // The SAME quantile classes + legend the UF choropleth uses. Municipal values are
  // even more concentrated than per-UF ones (measured 2024: the top 100 of 5570
  // municípios carry 71% of national value), so a linear ramp would be worse here
  // than it already was at UF grain.
  // Keyed on the CONTENT: Geografia passes `scaledMunis.filter(…)`, a fresh array every
  // render, and keyed on identity each re-render recomputed the bins and re-sent maplibre
  // a `match` with one entry per município (853 in MG), re-tiling the whole layer.
  const dataSig = rowsSignature(data, 'cityCode', valueKey);
  const scale = useMemo(() => {
    const rows = (data || []).map((d) => ({ uf: d.cityCode, [valueKey]: d[valueKey] }));
    return ufColorScaleQuantile(rows, valueKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataSig, valueKey]);

  // cityCode -> { name, value } for the hover popup, in a ref so the handlers
  // registered once always read current data.
  const lookupRef = useRef({});
  useEffect(() => {
    const idx = {};
    (data || []).forEach((d) => {
      // `city` is what the município rows carry (dataFilters/rankMunisFromCube);
      // `name` is accepted too so the component isn't bound to one row shape.
      idx[d.cityCode] = { name: d.name || d.city, value: presentValue(d[valueKey]), label };
    });
    lookupRef.current = idx;
  }, [data, valueKey, label]);
  // The roster's names, in a ref for the same reason: the handler registered once must see
  // a roster that arrives after the map was built.
  const namesRef = useRef(names);
  useEffect(() => { namesRef.current = names; }, [names]);

  const onSelectRef = useRef(onSelect);
  useEffect(() => { onSelectRef.current = onSelect; }, [onSelect]);
  const onBackgroundRef = useRef(onBackground);
  useEffect(() => { onBackgroundRef.current = onBackground; }, [onBackground]);

  // Fetch (or reuse) the UF's mesh. Guarded so a UF switch mid-flight doesn't paint
  // the previous state's polygons.
  useEffect(() => {
    let cancelled = false;
    if (!uf) return undefined;
    loadMunicipioMesh(uf)
      .then((fc) => { if (!cancelled) setLoaded({ uf, fc, error: null }); })
      .catch((err) => {
        console.error('[municipio-choropleth]', err);
        if (!cancelled) setLoaded({ uf, fc: null, error: 'Malha municipal indisponível para esta UF.' });
      });
    return () => { cancelled = true; };
  }, [uf]);

  // Create the map once the mesh is in hand (its bounds frame the view, so there is
  // nothing useful to show before that).
  useEffect(() => {
    if (!ref.current || !mesh) return undefined;
    let cancelled = false;
    let map = null;
    let popup = null;

    (async () => {
      let maplibregl;
      try {
        // Shared loader: namespace import, CSS and the bundled worker, once per session
        // (maplibreLoader.js carries the notes on why `.default` and `?url` break).
        maplibregl = await loadMaplibre();
      } catch (err) {
        console.error('[municipio-choropleth] maplibre failed to load:', err);
        if (!cancelled) setMapError('Mapa indisponível neste navegador.');
        return;
      }
      if (cancelled || !ref.current) return;

      try {
        map = new maplibregl.Map({
          container: ref.current,
          style: {
            version: 8,
            sources: {},
            layers: [{ id: 'bg', type: 'background', paint: { 'background-color': 'transparent' } }],
          },
          bounds: meshBounds(mesh),
          fitBoundsOptions: { padding: 16 },
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
        });
      } catch (err) {
        console.error('[municipio-choropleth] maplibre init failed:', err);
        if (!cancelled) setMapError('Mapa indisponível neste navegador.');
        return;
      }
      mapRef.current = map;
      map.on('error', (e) => {
        console.warn('[municipio-choropleth] maplibre error:', (e && e.error && e.error.message) || e);
      });
      map.touchZoomRotate.disableRotation();
      // Page scroll wins over map zoom, same as the UF map (MAPA-1).
      map.scrollZoom.disable();
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

      popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });

      map.on('load', () => {
        if (cancelled) return;
        map.addSource('mun', { type: 'geojson', data: mesh });
        map.addLayer({ id: 'mun-fill', type: 'fill', source: 'mun', paint: { 'fill-color': NODATA, 'fill-opacity': 0.92 } });
        // Hairlines: at state zoom a 0.8px border (the UF map's) turns a dense UF like
        // MG into a grey mesh where the fill barely shows.
        map.addLayer({ id: 'mun-line', type: 'line', source: 'mun', paint: { 'line-color': '#ffffff', 'line-width': 0.35 } });
        // The colour is resolved here, as in BrazilChoropleth: maplibre does not read CSS
        // custom properties, and a `var(--…)` made it reject this layer outright, so the
        // selected município was drawn with no outline at all.
        map.addLayer({
          id: 'mun-selected', type: 'line', source: 'mun',
          filter: ['==', ['get', 'codarea'], '__none__'],
          paint: { 'line-color': cssVar('--embrapa-green-darker', '#003c1d'), 'line-width': 2 },
        });
        setLayerReady(true);
        map.on('mousemove', 'mun-fill', onMove);
        map.on('mouseleave', 'mun-fill', onLeave);
        map.on('click', 'mun-fill', onClick);
  // Clicking EMPTY space (ocean, a neighbouring country, the padding around the mesh)
  // is the gesture for stepping back out of a drill-down. A layer-scoped click handler
  // never fires there by definition, so this one is bound map-wide and asks whether the
  // point actually hit the fill — the only way to tell "clicked nothing" from "clicked
  // something" in maplibre.
        map.on('click', (e) => {
          const fn = onBackgroundRef.current;
          if (!fn) return;
          const hits = map.queryRenderedFeatures(e.point, { layers: ['mun-fill'] });
          if (!hits.length) fn();
        });
      });

      function onMove(e) {
        map.getCanvas().style.cursor = onSelectRef.current ? 'pointer' : 'default';
        const f = e.features && e.features[0];
        if (!f) return;
        const code = f.properties.codarea;
        const hit = lookupRef.current[code];
        // The row names its município; the IBGE roster names the ones with no row. Until
        // v1.108.101 only the row did, so a município with no production showed its bare
        // code: "1507755 — sem produção registrada" for Sapucaia/PA. The code is left only
        // for a caller that passes no roster.
        const roster = namesRef.current;
        const name = (hit && hit.name) || (roster && roster[code]) || code;
        // A município with no row is genuinely "sem produção registrada" — say so,
        // rather than showing a bare dash the reader has to interpret.
        // No row = nothing registered there. A row whose value is ABSENT is different:
        // there is a record and no number, which used to read "0" through `|| 0`.
        const val = hit ? fmtMapValue(hit.value) : null;
        const body = !hit
          ? 'sem produção registrada'
          : val == null ? 'sem dado' : `${val} ${(hit.label || '')}`;
        popup
          .setLngLat(e.lngLat)
          .setHTML(
            `<div style="max-width:200px;overflow-wrap:anywhere">` +
              `<div style="font:600 12px var(--font-body,sans-serif)">${escapeHtml(name)}</div>` +
              `<div style="font:11px var(--font-body,sans-serif);color:#555">${escapeHtml(body)}</div>` +
            `</div>`,
          )
          .addTo(map);
      }
      function onLeave() {
        map.getCanvas().style.cursor = '';
        popup.remove();
      }
      function onClick(e) {
        const f = e.features && e.features[0];
        const code = f && f.properties && f.properties.codarea;
        if (code && onSelectRef.current) onSelectRef.current(code);
      }
    })();

    return () => {
      cancelled = true;
      setLayerReady(false);
      if (popup) popup.remove();
      if (map) map.remove();
      mapRef.current = null;
    };
  }, [mesh]);

  // Repaint on data/metric/selection change (no map rebuild).
  const paintRef = useRef(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || typeof map.getLayer !== 'function') return;
    const paint = () => {
      const notReady =
        (typeof map.isStyleLoaded === 'function' && !map.isStyleLoaded()) || !map.getLayer('mun-fill');
      if (notReady) {
        // One wait per map, running the LATEST paint: queuing this effect's `paint` on
        // every run replayed each stale closure in order once the map went idle.
        if (typeof map.once === 'function' && !IDLE_WAIT.has(map)) {
          IDLE_WAIT.add(map);
          map.once('idle', () => {
            IDLE_WAIT.delete(map);
            if (mapRef.current === map && paintRef.current) paintRef.current();
          });
        }
        return;
      }
      try {
        // 'codarea' — IBGE's property name for the 7-digit city code on these meshes
        // (the UF mesh keys on 'uf', which is fillColorExpression's default).
        map.setPaintProperty('mun-fill', 'fill-color', fillColorExpression(scale.byUf, NODATA, 'codarea'));
      // Focusing ONE município hides the rest of the state, the same way entering a
      // state hides the rest of the country: at this depth the map answers "this
      // place", and the neighbours around it are not part of that answer.
      if (typeof map.setFilter === 'function') {
        const only = focusCity ? ['==', ['get', 'codarea'], String(focusCity)] : null;
        for (const id of ['mun-fill', 'mun-line']) {
          if (map.getLayer(id)) map.setFilter(id, only);
        }
      }
        if (typeof map.setFilter === 'function' && map.getLayer('mun-selected')) {
          map.setFilter('mun-selected', ['==', ['get', 'codarea'], selectedCity || '__none__']);
        }
      } catch (err) {
        console.error('[municipio-choropleth] paint failed:', err);
        try { map.setPaintProperty('mun-fill', 'fill-color', NODATA); } catch { /* best effort */ }
      }
    };
    paintRef.current = paint;
    paint();
  }, [scale, selectedCity, layerReady, focusCity]);

  // Frame the focused município (or back to the whole state once cleared). Reuses
  // meshBounds over a one-feature collection rather than a second coordinate walker.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !layerReady || !mesh || typeof map.fitBounds !== 'function') return;
    const feats = (mesh.features || []).filter(
      (f) => !focusCity || (f.properties && String(f.properties.codarea) === String(focusCity)),
    );
    if (!feats.length) return;
    map.fitBounds(meshBounds({ features: feats }), { padding: focusCity ? 40 : 16, duration: 500 });
  }, [focusCity, layerReady, mesh]);

  if (failed) {
    return (
      <div style={{ width: '100%', height, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span className="caption" style={{ color: 'var(--fg-3)' }}>{failed}</span>
      </div>
    );
  }
  if (!mesh) {
    return (
      <div style={{ width: '100%', height, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span className="caption" style={{ color: 'var(--fg-3)' }}>Carregando a malha municipal…</span>
      </div>
    );
  }

  const legend = scale.thresholds;
  const hasLegend = legend.some(Boolean);
  // Count against the mesh's OWN codes, not just lengths. IBGE's two APIs disagree:
  // the Localidades roster (which builds the geography filter) currently lists one
  // município whose geometry the malhas API does not publish — Boa Esperança do
  // Norte/MT, created 2023. So a município can legitimately carry data and have no
  // polygon. Subtracting lengths blindly would fold it into the grey tally, quietly
  // over-counting "sem produção" and, with enough of them, going negative.
  const drawnCodes = new Set((mesh.features || []).map((f) => f.properties && f.properties.codarea));
  const withData = (data || []).filter((d) => (d[valueKey] || 0) > 0);
  const semDado = (mesh.features || []).length - withData.filter((d) => drawnCodes.has(d.cityCode)).length;
  // Municípios the data knows about but the mesh cannot draw — reported on their own
  // rather than silently missing from a map that otherwise looks complete.
  const semGeometria = withData.filter((d) => !drawnCodes.has(d.cityCode));
  return (
    <div className="bmap-wrap">
      <div className="br-choropleth" style={{ position: 'relative', width: '100%', height }}>
        <div ref={ref} style={{ position: 'absolute', inset: 0, borderRadius: 8, overflow: 'hidden' }} />
      </div>
      {hasLegend && (
        <div className="bmap-legend">
          <span className="caption">{label}</span>
          <div className="bmap-scale">
            {legend.map((t, i) => (
              <span
                key={i}
                style={{ background: t ? t.color : NODATA }}
                title={t ? `${fmtCompact(t.min)} – ${fmtCompact(t.max)}` : 'sem município nesta faixa'}
              />
            ))}
          </div>
          <span className="caption tnum">
            {fmtCompact(legend.find(Boolean)?.min ?? 0)} – {fmtCompact([...legend].reverse().find(Boolean)?.max ?? 0)}
          </span>
        </div>
      )}
      {/* Roughly half the municípios of a producing UF have no row in a given year
          (measured 2024, Brasil: 2.983 de 5.570). Saying how many are grey keeps an
          honest map from reading as a broken one — but the REASON differs: with a
          sub-UF/município facet active the greys are simply outside the selection,
          and calling those "sem produção" would assert something the data never said. */}
      {/* Focusing ONE município hides the others instead of greying them, so a tally
          that says "em cinza" would describe a map that is no longer on screen. At this
          depth there is also nothing to explain: exactly one place is drawn, on purpose. */}
      {semDado > 0 && !focusCity && (
        <p className="caption" style={{ padding: '0 4px', color: 'var(--fg-3)' }}>
          {narrowed
            ? `${semDado} ${semDado === 1 ? 'município fora do recorte' : 'municípios fora do recorte'} — em cinza.`
            : `${semDado} ${semDado === 1 ? 'município sem produção registrada' : 'municípios sem produção registrada'} no período — em cinza.`}
        </p>
      )}
      {semGeometria.length > 0 && !focusCity && (
        <p className="caption" style={{ padding: '0 4px', color: 'var(--fg-3)' }}>
          {semGeometria.length === 1
            ? `${semGeometria[0].city || semGeometria[0].cityCode} tem dado no período mas o IBGE ainda não publicou sua malha — não aparece no mapa (consta no ranking).`
            : `${semGeometria.length} municípios têm dado no período mas o IBGE ainda não publicou suas malhas — não aparecem no mapa (constam no ranking).`}
        </p>
      )}
    </div>
  );
}

/** [[minLng, minLat], [maxLng, maxLat]] over a FeatureCollection, for the initial fit. */
export function meshBounds(fc) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const walk = (c) => {
    if (typeof c[0] === 'number') {
      if (c[0] < minX) minX = c[0];
      if (c[0] > maxX) maxX = c[0];
      if (c[1] < minY) minY = c[1];
      if (c[1] > maxY) maxY = c[1];
      return;
    }
    c.forEach(walk);
  };
  (fc.features || []).forEach((f) => f.geometry && walk(f.geometry.coordinates));
  return Number.isFinite(minX) ? [[minX, minY], [maxX, maxY]] : [[-74, -34], [-33, 6]];
}

window.MunicipioChoropleth = MunicipioChoropleth;
export default MunicipioChoropleth;
