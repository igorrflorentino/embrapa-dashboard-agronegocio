// ViewGeography — territorial distribution of production, value and volume.
// All scales come from the global metric conventions (props.conventions).

// The metric rule (one per count group) and the notes that name what a count map leaves
// out — loaded here so the view never renders without them.
import './geoDimensions.js';
import './CountUnitNotes.jsx';
// window.cestaPorUf / CestaPorUfNote — where an active basket's UF grid stands (v1.108.26).
import './RecorteNote.jsx';

const { useState: useGeoState, useMemo: useGeoMemo, useEffect: useGeoEffect } = React;

// A row counts as a real Brazilian UF when the backend's own `real` flag says so;
// falls back to the canonical 27-UF registry for a row that predates the flag.
// Mirrors the SAME guard ViewOverview/ViewConcentration already apply — without
// it a trade banco's non-state pseudo-origin (ND/EX/ZN…) inflates the map's shared
// scale, the Top-N ranking and the heatmap's max, and shows up nowhere on the
// choropleth (no matching polygon) or the "Soma por região" card (no region) —
// so it silently distorted the OTHER cards while being invisible on its own.
function isRealUfRow(u) {
  return u.real != null ? u.real : (window.isCanonicalUf ? window.isCanonicalUf(u.uf) : true);
}
// uf → região / uf → nome from the static tile registry — used to label/group
// rows from a source that doesn't carry them itself (the sub-UF município
// rollup's (uf, year) rows have neither; see dataFilters.js rollupMuniCubeToUf).
function ufRegionMap() {
  const idx = {};
  (window.UF_DATA || []).forEach((u) => { idx[u.uf] = u.region; });
  return idx;
}
function ufNameMap() {
  const idx = {};
  (window.UF_DATA || []).forEach((u) => { idx[u.uf] = u.name; });
  return idx;
}
const pl = (n, singular, plural) => (n === 1 ? singular : plural);

// Rank a raw (município × ano) cube at the map year into the SAME shape dataFilters.js's own
// topMunis produces. Used ONLY by the single-UF fallback below — a view-local supplement, not
// a change to the shared cascade (see the comment at singleUf/localMuniCube for why it stays
// local). At the MAP year (v1.108.26), the one the card, its notes and the município CSV name:
// it ranked at the cube's own latest year, which is the selected state's, while the map year
// is the latest year of the whole UF grid, and the two part whenever the state lacks it.
function rankMunisFromCube(cube, mesh, year) {
  if (!Array.isArray(cube) || !cube.length) return [];
  const nameByCode = {};
  (mesh || []).forEach((m) => { nameByCode[m.cityCode] = m.cityName; });
  return cube
    .filter((r) => r.year === year)
    .map((r) => ({
      // cityCode is what the municipal choropleth joins on (IBGE's `codarea`);
      // `city` stays the display name.
      cityCode: r.cityCode,
      city: nameByCode[r.cityCode] || r.cityCode, uf: r.uf, product: '',
      value: r.value, q_mass: r.q_mass, q_vol: r.q_vol,
      q_count_stock: r.q_count_stock, q_count_flow: r.q_count_flow,
    }))
    .sort((a, b) => (b.value || 0) - (a.value || 0));
}
// How many municípios the RANKING lists. Display-only: the map always draws every
// município that has a row, or the ones past the cut would read as "sem produção".
const MUNI_LIST_CAP = 100;
// How many UFs or municípios the heatmap draws when the selection has more ("12 maiores").
const HEAT_CAP = 12;
const HEAT_EMPTY = { linhas: [], candidatas: [], corte: false };
// What the heatmap draws out of its candidates, every place of the selection with a year in
// the window (v1.108.25). The order is the ranking's: the value in the map year, largest
// first. Ties are broken by the peak of the window. Before, among places at zero in the map
// year, the code order of the cube decided.
//   - A place with nothing above zero in the window is never one of the "maiores". With every
//     município at zero (PAM, açaí × RS), the card drew the first 12 IBGE codes of the UF as
//     "12 maiores", over a colour scale of −0,4 to 0,4.
//   - When the selection fits under the cap there is no cut, and every candidate is drawn: a
//     drawing shows everything.
//   - With nothing above zero anywhere, nothing is drawn, and the card says so.
function heatCut(candidatas, cap) {
  const pico = (r) => r.values.reduce((m, d) => (d.v > m ? d.v : m), 0);
  const ordem = (r) => (Number.isFinite(r.rankValue) ? r.rankValue : -Infinity);
  // -Infinity − -Infinity is NaN, which falls through to the peak.
  const ordenadas = candidatas.slice().sort((a, b) => (ordem(b) - ordem(a)) || (pico(b) - pico(a)));
  if (!ordenadas.some((r) => pico(r) > 0)) return { linhas: [], candidatas: ordenadas, corte: false };
  if (ordenadas.length <= cap) return { linhas: ordenadas, candidatas: ordenadas, corte: false };
  return { linhas: ordenadas.filter((r) => pico(r) > 0).slice(0, cap), candidatas: ordenadas, corte: true };
}
// Per-value compact magnitude (e.g. 113_008_308 → "113,0 mi") — the SAME rule the
// choropleth popup and tile map already apply per-cell, reused here so the
// município ranking stops showing raw, unscaled figures ("113.008.308,7 R$")
// while every other geo card shows a compact one ("PA · 2,9 bi").
function fmtCompact(v) {
  if (window.autoScaleNum && Math.abs(v) >= 1000) {
    const mp = window.autoScaleNum(v);
    const scaled = v / mp.factor;
    const txt = scaled.toLocaleString('pt-BR', { maximumFractionDigits: Math.abs(scaled) < 10 ? 1 : 0 });
    return mp.suffix ? `${txt} ${mp.suffix}` : txt;
  }
  return (v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
}

// The places a ranking of this view leaves out, in two lists that never merge (v1.108.25):
// a measure at zero is a measurement of no production; an absent one was never measured
// (in a currency convention, usually an index that does not reach the year). Until then the
// absence became 0 on the way in (`u[valueKey] * mul`) and both were bars of nothing.
// `genero` agrees the pronouns with the place: 'f' for UF and região, 'm' for município.
// `soma` marks a place that is a SUM of UFs (a região): the source wrote no zero for it.
// `noOperation` is a third list: places at zero because the banco records every operation
// and theirs had none of this family (decorate.applyOperationCensus, COMEX), or none at all in the
// year, inside the period of the products (the single zero rule, data contract §3.9): their value
// is zero too. The source wrote no zero there either, so they are never put under "a fonte as
// registra com quantidade zero". `cesta` says whether a basket narrows the products, which the
// value's sentence names. CollapsingNameList draws nothing for an empty list.
function ForaDoRanking({ zero, semMedida, noOperation = [], dim, ano, genero, substantivo, soma = false, cesta = false }) {
  const um = (lista) => lista.length === 1;
  const entra = (lista) => (um(lista) ? 'entra' : 'entram');
  const pron = (lista) => (genero === 'm' ? (um(lista) ? 'o' : 'os') : (um(lista) ? 'a' : 'as'));
  const ele = (lista) => (genero === 'm' ? (um(lista) ? 'ele' : 'eles') : (um(lista) ? 'ela' : 'elas'));
  const dele = (lista) => `d${ele(lista)}`;
  const porValor = dim.id === 'value';
  const rebanho = !!(dim.group && dim.group.total === 'stock');
  // What the source wrote for them, and what it did not bring.
  const medidaZero = porValor ? 'valor zero' : rebanho ? 'efetivo zero' : 'quantidade zero';
  const medidaAusente = rebanho ? 'o efetivo' : 'a quantidade';
  // What a product of this family is measured in, for the list of places with no operation.
  const medidaDaFamilia = dim.id === 'mass' ? 'massa'
    : dim.id === 'volume' ? 'volume'
    : dim.group ? dim.group.plural : 'quantidade';
  const zeroTitulo = dim.group
    ? `Sem ${dim.group.plural} em ${ano}`
    : `${porValor ? 'Valor' : 'Quantidade'} zero em ${ano}`;
  return (
    <>
      <window.CollapsingNameList
        titulo={zeroTitulo}
        itens={zero}
        substantivo={substantivo}
        regra={soma
          ? `${um(zero) ? 'A soma das UFs dela no recorte é zero' : 'Em cada uma, a soma das UFs do recorte é zero'}, por isso não ${entra(zero)} no ranking.`
          : `A fonte ${pron(zero)} registra com ${medidaZero}, por isso não ${entra(zero)} no ranking.`} />
      <window.CollapsingNameList
        titulo={`Nenhuma operação registrada em ${ano}`}
        itens={noOperation}
        substantivo={substantivo}
        regra={porValor
          ? `A fonte registra toda operação, e ${cesta ? `nenhuma operação ${dele(noOperation)} nesse ano é de produto da cesta` : `não há operação ${dele(noOperation)} nesse ano`}. O valor é zero, por isso não ${entra(noOperation)} no ranking.`
          : `A fonte registra toda operação, e nenhuma operação ${dele(noOperation)} nesse ano é de produto medido em ${medidaDaFamilia}. A quantidade é zero, por isso não ${entra(noOperation)} no ranking.`} />
      <window.CollapsingNameList
        titulo={porValor ? 'Sem valor nesta convenção' : `Sem dado em ${ano}`}
        itens={semMedida}
        substantivo={substantivo}
        regra={porValor
          ? `${um(semMedida) ? 'Não tem' : 'Não têm'} valor nesta convenção em ${ano}, por isso não ${entra(semMedida)} no ranking.`
          : `A fonte não traz ${medidaAusente} para ${ele(semMedida)} nesse ano, por isso não ${entra(semMedida)} no ranking.`} />
    </>
  );
}

// The rows a ranking leaves out, split by reason and named (sorted, pt-BR).
function foraDoRanking(rows, valueKey, nome) {
  const nomes = (rs) => rs.map(nome).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const hadNoOperation = (r) => Array.isArray(r.noOperation) && r.noOperation.includes(valueKey);
  const atZero = (r) => Number.isFinite(r[valueKey]) && !(r[valueKey] > 0);
  return {
    zero: nomes(rows.filter((r) => atZero(r) && !hadNoOperation(r))),
    noOperation: nomes(rows.filter((r) => atZero(r) && hadNoOperation(r))),
    semMedida: nomes(rows.filter((r) => !Number.isFinite(r[valueKey]))),
  };
}

function ViewGeography({ families, conventions, summary, database, territoryCompare = null, setTerritoryCompare = null }) {
  const conv     = conventions || window.DEFAULT_CONVENTIONS;
  // UF_DATA.value is in the banco's OWN base currency (mi) internally — scale by
  // 1e6 to absolute, then convert base→display through the base-aware factor.
  // For a USD-native banco (COMEX/Comtrade) the plain convFactor would leave a
  // US$ magnitude under R$ once the display switches to BRL; base=BRL (PEVS/
  // SEFAZ) routes through convFactor verbatim, so that path is unchanged.
  // UF_DATA.q_mass is in mil t internally; UF_DATA.q_vol is in mi m³.
  const baseCcy  = window.canonCurrencyFor ? window.canonCurrencyFor(database) : 'BRL';
  const valueMul = window.convFactorFor(baseCcy, conv) * 1e6;  // mi → absolute, base-aware
  const massMul  = window.massQtyMul(conv);   // 1e3 (t) or 1e6 (kg)
  const volMul   = window.volumeQtyMul(conv); // 1e6 (m³) or 1e9 (L)
  const countMul = window.countQtyMul(conv);  // 1e6 — internal mi un → un
  const valueUnitLabel = window.valueAxisLabel(conv); // "R$" / "US$" / etc.
  const massUnitLabel  = window.massAxisLabel(conv);  // "t" or "kg"
  const volUnitLabel   = window.volumeAxisLabel(conv);// "m³" or "L"
  // A count's unit is named by WHAT it counts (cabeças, ovos, frutos), per group — see
  // window.countGroupUnit, called by geoDimensions.

  const filtered = window.applyFilters(summary || {}, database);
  // An active basket owns the UF grid (v1.108.26): until its cube lands, or after it failed, the
  // grid is EMPTY, never the whole banco's. Which of the two it is, in RecorteNote's words; the
  // cards drawn from the grid say it where their numbers would be (gridUnresolved, below).
  const cesta = window.cestaPorUf(filtered);
  // A sub-UF narrowing still on its way, or one that failed, owns an EMPTY grid: the cards drew
  // it as "0 macrorregiões" over empty bars — "no data" for a read that never answered
  // (v1.108.1). An active basket whose UF cube has not landed, or failed, owns an empty grid
  // too (v1.108.26). The maps and rankings by região and by UF say which of the four it is
  // (gridUnresolvedNote), and the metric selector does not read the empty grid as rows.
  const gridUnresolved = !!(filtered.subUfLoadError || filtered.subUfLoading || cesta);
  // The per-UF maps/bars are scoped to the latest UF year IN the window, which can
  // fall short of yearEnd (future/partial endDate). Label them with the data's OWN
  // year so the caption never diverges from what's plotted (FINDING #1).
  const mapYear     = filtered.ufLatestYear != null ? filtered.ufLatestYear : filtered.yearEnd;
  // "(parcial)" when the UF data lags the window end (ufYearPartial) OR the map year
  // is the calendar-incomplete latest year (a monthly banco's current year — the same
  // FINDING #3 signal the Overview uses), so the map is as honest as the time series.
  const geoLatest   = (window.dataStore && window.dataStore.meta)
    ? (window.dataStore.meta(database) || {}).latest : null;
  const mapYearCalPartial = !!geoLatest && geoLatest.yearComplete === false &&
    (geoLatest.completeYear == null || mapYear > geoLatest.completeYear);
  const mapPartial  = filtered.ufYearPartial || mapYearCalPartial;
  const mapYearTag  = mapPartial ? `${mapYear} (parcial)` : `${mapYear}`;

  // The "Base de dados" card's read (rendered at the bottom), hoisted so its price base can
  // join the skew check at the top (v1.105.0). Same call and cache key as before: one fetch.
  // It reads the MAP's year, and while the grid that sets that year is on its way (an active
  // basket's cube, a sub-UF recorte) the year is a stand-in: the all-products grid's for a
  // basket, the window's end for a recorte. The read waits for it (v1.108.26) instead of asking
  // a year the screen may not show and asking again a moment later, and the card says so in its
  // numbers' place, like the cards drawn from the grid.
  const mapYearPending = !!(filtered.basketGridPending || filtered.subUfLoading);
  const pbuStates = (summary && Array.isArray(summary.states) && summary.states.length > 0)
    ? summary.states : null;
  const pbuSummary = (!mapYearPending && pbuStates)
    ? { ...summary, startDate: `${mapYear}-01-01`, endDate: `${mapYear}-12-01` }
    : null;
  const pbu = pbuSummary ? window.productsByUf(database, pbuSummary, conv) : null;

  const [dim, setDim]     = useGeoState('value');
  // A banco with no município grain (COMEX/Comtrade is origin-UF only) stops at UF:
  // a state there is the end of the road, not a doorway. Defensive fallback: assume
  // capable if the helper is unavailable.
  const muniCapable = window.geoLevelFor ? window.geoLevelFor(database) === 'municipio' : true;
  // THE GRANULARITY IS NO LONGER A CONTROL — it is where you are.
  //
  // It used to be a segmented Região|UF|Município picker, and choosing "Município" with
  // nothing narrowed produced a dead end: a card explaining you had to go configure a
  // filter first. The map knew where you wanted to go and asked you to say it again
  // somewhere else. Deriving the level from the selection makes that state unreachable
  // — município is only ever entered BY entering a UF, so it can never open empty.
  // `filtered.subUfActive` is passed in rather than re-derived: a facet key can be
  // present while covering its whole universe, which narrows nothing, and only
  // dataFilters knows the universe.
  const scope = window.drillLevel(summary, muniCapable, filtered.subUfActive);
  const [ufViz, setUfViz] = useGeoState('map'); // 'map' = maplibre choropleth, 'tiles' = SVG tile-grid
  // Região gets the same Mapa/Barras choice UF has. Bars stay one click away: five
  // blocks read a ranking worse than five bars do, so neither view is the answer alone.
  const [regViz, setRegViz] = useGeoState('map');

  // CONF-3: exclude non-state pseudo-origins (a trade banco's ND/EX/ZN…) BEFORE
  // anything derives from ufData — the map/blocks, the shared auto-scale factor,
  // the Top-N ranking and the heatmap's UF keep-set all read `scaledUFs`, so
  // filtering once here keeps every one of them consistent with the choropleth
  // (which already drops them silently — no polygon matches) and with the
  // "Soma por região" card (which already excludes them — no region matches).
  const realUfData = useGeoMemo(
    () => (filtered.ufData || []).filter(isRealUfRow),
    [filtered],
  );
  // The basket's whole per-UF grid, every UF and every year: what the metric selector reads to
  // know which quantities the source carries by UF (v1.108.27). The map year's rows of the
  // selection answer a narrower question: AM has no silvicultura charcoal in 2025, and the note
  // said the source had no mass by UF. A payload without the grid falls back to those rows.
  const realUfGrid = useGeoMemo(
    () => (filtered.ufYearlySeries || []).filter(isRealUfRow),
    [filtered],
  );

  // The metrics this basket can be mapped by (geoDimensions.js): Valor, massa, volume —
  // each only when the per-UF rows carry it — and ONE per count group. Heads, eggs and
  // fruits are never one figure: "Quantidade (cabeças)" used to read the whole 'contagem'
  // family, and Mato Grosso 2025 showed 80,4 mi heads + 3,80 bi eggs as 3,88 bi cabeças.
  // A family in the basket with no per-UF quantity is said out loud (the *Unavail notes),
  // and a count group whose products count different things is named (refusedCounts).
  const countGroups = filtered.countGroups || [];
  const {
    dims,
    refused: refusedCounts,
    massUnavail: massUnavailNote,
    volUnavail: volUnavailNote,
  } = window.geoDimensions({
    families,
    countGroups,
    // Not known while the grid is unresolved: an empty grid is not a source without quantities.
    rows: gridUnresolved ? null : (realUfGrid.length ? realUfGrid : realUfData),
    units: {
      value: { unit: valueUnitLabel, mul: valueMul },
      mass: { unit: massUnitLabel, mul: massMul },
      volume: { unit: volUnitLabel, mul: volMul },
      count: { mul: countMul },
    },
    conv,
  });

  // If the active dimension is no longer available (e.g. the basket changed
  // from a mixed cesta to mass-only), reset to the first available one.
  // Done in an effect — never call setState during render.
  const dimIds = dims.map(d => d.id).join(',');
  useGeoEffect(() => {
    if (!dims.find(d => d.id === dim)) setDim(dims[0].id);
  }, [dim, dimIds]);
  const activeDim = dims.find(d => d.id === dim) || dims[0];
  const valueKey  = activeDim.key;
  const unit      = activeDim.unit;
  const mul       = activeDim.mul;
  // The unit beside the metric in the card headings. A count metric already names its
  // thing ("Efetivo (cabeças)"), so the tag is dropped when it only repeats it; a tag that
  // says more (a magnitude, the researcher's 'dz') stays.
  const unitTag = (u) => (activeDim.group && u === activeDim.group.plural ? null : u);
  // The count group the map is drawing (null for Valor/massa/volume), and the OTHER count
  // metrics the basket has — named under the map so the eggs are known to be elsewhere,
  // not silently missing from the herd.
  const activeCount = activeDim.group || null;
  const otherCountDims = dims.filter(d => d.group && d.id !== activeDim.id);

  // ---- Map-click ↔ filter bridge (state selection from the map itself) ------
  // Extracted to geoSelect.js so the other territorial maps (Visão geral, Qualidade)
  // apply the identical rule instead of each re-deriving it — including the part
  // that is easy to get wrong: selecting a UF also RESETS the sub-UF/região/nação
  // facets, so a stale narrowing can't silently intersect with a click the
  // researcher made on the map.
  const selectedSingleUf = window.selectedSingleUf(summary);

  // EST-5: município scope shouldn't require first drilling into a mesorregião to
  // be useful. When exactly one UF is selected and dataFilters' OWN sub-UF cascade
  // isn't already narrowing (filtered.subUfActive), fetch that UF's município
  // ranking directly here — a view-LOCAL supplement, same pattern as productsByUf
  // below. An earlier version tried this inside applyFilters itself (extending the
  // shared cascade to trigger on a single selected state); it worked for Geografia
  // but also put every OTHER perspective into a loading state whenever a single UF
  // was selected and the IBGE mesh hadn't warmed yet (a dataFilters.cov.test.js
  // regression caught it). Kept local, it can only ever affect this view.
  const wantMuniFallback = scope === 'municipio' && !!selectedSingleUf && !filtered.subUfActive;
  // The mesh is needed for the FALLBACK's city set AND, in both município paths, to
  // resolve cityCode→name for the map popup and the heatmap's row labels. Gating it
  // on wantMuniFallback alone left the sub-UF path (an explicit meso/município facet)
  // without names, so those rows read as bare 7-digit codes. It is a cached, shared
  // resource — asking for it whenever the município scope is open costs nothing.
  // Read as a STATE (v1.108.1): the fallback cannot name its cities without the mesh, and a
  // mesh still on its way and one that failed must not read alike.
  const meshState = (scope === 'municipio' && window.geoMeshState)
    ? window.geoMeshState()
    : { municipios: null, loading: false, loadError: null };
  const mesh = meshState.municipios;
  const ufCityCodes = useGeoMemo(
    () => (mesh ? mesh.filter((m) => m.uf === selectedSingleUf).map((m) => m.cityCode) : null),
    [mesh, selectedSingleUf],
  );
  // cityCode → name for EVERY município of the mesh, with a row or not (v1.108.101). The map's
  // balloon names the polygon under the cursor, and the rows name only the municípios that have
  // one: with no production, the balloon showed the bare 7-digit code.
  const muniNames = useGeoMemo(() => {
    if (!mesh) return null;
    const idx = {};
    for (const m of mesh) idx[m.cityCode] = m.cityName;
    return idx;
  }, [mesh]);
  // Scoped to the researcher's OWN period window rather than the full 1986→ history:
  // the cube feeds the map (one year) and the heatmap (which already discards years
  // outside the window), so anything beyond it is fetched and thrown away. Worst case
  // measured unbounded — MG, 853 municípios — is 21.468 rows / 2,3 MB / 4,5 s.
  // null = not asked; else { rows, priceBase, loading, loadError } (window.municipioYearly).
  const localMuni = (wantMuniFallback && ufCityCodes && ufCityCodes.length && window.municipioYearly)
    ? window.municipioYearly(database, summary, ufCityCodes, [filtered.yearStart, filtered.yearEnd])
    : null;
  const localMuniCube = localMuni ? localMuni.rows : null; // null = not here; [] = loaded-empty
  // The month that cube's corrected values are at — same response as the rows (v1.105.0).
  const localMuniBase = localMuni ? localMuni.priceBase : null;
  // Two municipal paths reach this view and BOTH can be in flight:
  //   the view-local fallback (a single UF selected, no sub-UF facet), and
  //   dataFilters' shared cube (a município/meso facet — which is exactly what clicking
  //   a município sets, so the old guard's `!subUfActive` silenced the message for the
  //   one gesture the drill-down made most common).
  // Each needs the mesh first. Three answers, kept apart (v1.108.1) — only the last is a
  // measurement. Until then a failure read as loading forever, and a mesh still on its way
  // (or an empty answer) showed the "recorte a geografia" prompt to someone who already had.
  const muniFetchError = scope === 'municipio'
    ? (filtered.subUfLoadError
       || (wantMuniFallback && meshState.loadError)
       || (localMuni && localMuni.loadError)
       || null)
    : null;
  const localMuniLoading = !muniFetchError && (
    !!filtered.subUfLoading
    || (wantMuniFallback && meshState.loading)
    || !!(localMuni && localMuni.loading));
  // Something WAS asked for the município level — the shared cube or the single-UF fallback.
  // Only then is an empty answer "sem dados"; with nothing asked the cards keep pointing at
  // the filter, which is the honest thing to say about a question nobody posed.
  const muniAsked = !!(filtered.subUfActive || wantMuniFallback
    || filtered.subUfLoading || filtered.subUfLoadError);
  const localMuniRows = useGeoMemo(
    () => rankMunisFromCube(localMuniCube, mesh, mapYear),
    [localMuniCube, mesh, mapYear],
  );
  // dataFilters' own sub-UF cube (an explicit meso/micro/… facet) always wins when
  // it has rows; the single-UF fallback only fills in when that path is empty.
  const activeMuniRows = filtered.topMunis.length ? filtered.topMunis : localMuniRows;

  // ---- Municipal choropleth (EST-4: the sub-UF filter finally reaches the map) ---
  // The vendored geometry is ONE FILE PER UF, so the map can only draw when the
  // active selection resolves to a single state — either because one UF is selected,
  // or because every município that survived the sub-UF facets happens to sit in one
  // (the common case: a mesorregião belongs to exactly one UF). Anything broader
  // (two UFs' mesorregiões, or no geographic narrowing at all) keeps the ranking,
  // which is correct at any breadth. Loading the whole-country mesh instead would be
  // ~836 KB gzipped for 5570 polygons that are 2-3px smudges at that zoom.
  const muniMapUf = useGeoMemo(() => {
    if (selectedSingleUf) return selectedSingleUf;
    const ufs = new Set(activeMuniRows.map((m) => m.uf).filter(Boolean));
    return ufs.size === 1 ? [...ufs][0] : null;
  }, [selectedSingleUf, activeMuniRows]);
  const [muniViz, setMuniViz] = useGeoState('map'); // 'map' = choropleth municipal, 'list' = ranking
  // Clicking a município narrows the filter to it, the same bridge the UF map uses.
  // Clicking the selected one again clears just the município facet (the UF/sub-UF
  // narrowing that got us here stays — the researcher didn't ask to leave it).
  const selectedSingleCity = Array.isArray(summary && summary.munis) && summary.munis.length === 1
    ? summary.munis[0] : null;
  const handleCityClick = (code) => {
    if (!code || !window.patchFilter) return;
    window.patchFilter({ munis: selectedSingleCity === code ? null : [code] });
  };
  // What the "Ver raio-x" shortcut would open, named so the button is a promise rather
  // than a leap. Empty when nothing is narrowed: the profile then opens on its own
  // default and the button should not claim otherwise.
  const xrayScope = selectedSingleCity
    ? ((mesh || []).find((m) => String(m.cityCode) === String(selectedSingleCity)) || {}).cityName
      || null
    : (selectedSingleUf || null);
  const muniVizToggle = (
    <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
      <div className="seg" role="group" aria-label="Visualização por município">
        <button className={'seg-opt ' + (muniViz === 'map' ? 'on' : '')} aria-pressed={muniViz === 'map'} onClick={() => setMuniViz('map')}>Mapa</button>
        <button className={'seg-opt ' + (muniViz === 'list' ? 'on' : '')} aria-pressed={muniViz === 'list'} onClick={() => setMuniViz('list')}>Ranking</button>
      </div>
    </div>
  );

  // CONF-4: "Exportar CSV" lives in the topbar (main.jsx), built from
  // {view, database, summary, conventions} — it has no way to see this view's OWN
  // local scope/município-fallback state (React state that never leaves this
  // component). Mirroring both here, the same bridge pattern as patchFilter, lets
  // csvExport.js's 'geo' case export whatever granularity is ACTUALLY on screen
  // instead of always the per-UF table regardless of the Granularidade control.
  // The município read's state rides along (v1.108.1): an empty list while it loads or
  // after it failed is not "nothing in the recorte", and the file must not say it is.
  const muniExportRead = useGeoMemo(
    () => ({ loading: localMuniLoading, loadError: muniFetchError }),
    [localMuniLoading, muniFetchError],
  );
  useGeoEffect(() => {
    window.geoExportScope = scope;
    window.geoExportMunis = activeMuniRows;
    window.geoExportMuniRead = muniExportRead;
    return () => {
      delete window.geoExportScope; delete window.geoExportMunis; delete window.geoExportMuniRead;
    };
  }, [scope, activeMuniRows, muniExportRead]);

  // Scale geo datasets according to active dimension's multiplier. scalePresent, not
  // `u[valueKey] * mul`: in JS `null * mul === 0`, so a UF with no value in this convention
  // came out as a UF at R$ 0, and "Maiores estados produtores" drew it as a bar of nothing
  // (PAM, açaí, AP + RS: RS at R$ 0 beside AP, v1.108.25). The maps already told the two
  // apart (null → "sem dado"); the rankings below can now too.
  const scaledUFs = useGeoMemo(
    () => realUfData.map(u => ({ ...u, [valueKey]: window.scalePresent(u[valueKey], mul) })),
    [valueKey, mul, realUfData]
  );
  const scaledRegions = useGeoMemo(
    () => filtered.regionData.map(r => ({ ...r, [valueKey]: window.scalePresent(r[valueKey], mul) })),
    [valueKey, mul, filtered]
  );
  const scaledMunis = useGeoMemo(
    () => activeMuniRows.map(m => ({ ...m, [valueKey]: window.scalePresent(m[valueKey], mul) })),
    [valueKey, mul, activeMuniRows]
  );

  // Heatmap: ano × (UF | região | município), matching the active Granularidade —
  // EST-1: this used to always aggregate by UF regardless of scope, so choosing
  // "Região" changed the map above but left "the same year-value" repeated a THIRD
  // time here at the wrong grain. Every branch reads REAL per-(…, year) Gold
  // history — never a basket-rescaled fabrication (see the F1.5 note this file
  // used to carry): a basket only narrows once its (grain × year) cube has
  // actually loaded (filtered.ufYearlySeries / muniYearlySeries already encode
  // that — see dataFilters.js), so there is nothing left to re-derive here.
  //
  // CONF-1: the UF branch used to read `dataStore.get(database).ufYearly` directly
  // — ALWAYS all-products — instead of `filtered.ufYearlySeries`, the basket-aware
  // grid the map/ranking above already use once their cube loads. A one-product
  // PEVS basket measured a 3.4× divergence between the map (correct) and this
  // heatmap (silently wrong) with no on-screen warning once the basket note had
  // cleared. Reading the SAME source the map reads makes the two agree by
  // construction — there is only one (UF × year) grid in this view now.
  // Each branch builds the CANDIDATES and hands them to heatCut, which picks what is drawn.
  const heat = useGeoMemo(() => {
    const yearStart = filtered.yearStart, yearEnd = filtered.yearEnd;

    if (scope === 'uf') {
      const yearly = Array.isArray(filtered.ufYearlySeries) ? filtered.ufYearlySeries : [];
      if (!yearly.length) return HEAT_EMPTY;
      // Each UF's value in the map year, the ranking's own number (scaledUFs holds the real
      // UFs of the selection only).
      const rankOf = new Map(scaledUFs.map(u => [u.uf, u[valueKey]]));
      const names = ufNameMap();
      const byUf = {};
      yearly.forEach(r => {
        if (!rankOf.has(r.uf)) return;
        if (r.year < yearStart || r.year > yearEnd) return;
        const row = byUf[r.uf] || (byUf[r.uf] = { values: [] });
        // An absent cell stays absent (the heatmap leaves it blank) instead of taking the
        // colour of the smallest value (v1.108.25).
        row.values.push({ y: r.year, v: window.scalePresent(r[valueKey], mul) });
      });
      return heatCut(Object.keys(byUf).map(uf => ({
        id: uf,
        label: `${uf} · ${names[uf] || uf}`,
        rankValue: rankOf.get(uf),
        values: byUf[uf].values.slice().sort((a, b) => a.y - b.y),
      })), HEAT_CAP);
    }

    // Ranked by each row's value AT THE reference year (filtered.ufLatestYear) —
    // the SAME year (and thus the SAME ranking) the "Distribuição" card and its
    // list/map above use, matching the 'uf' branch's own convention (which ranks
    // scaledUFs the same way). Ranking by the all-years SUM instead would silently
    // disagree with "top" everywhere else on this screen means (a município that
    // led every year until fading in mapYear would out-rank this year's actual
    // leader here, while the card above shows the opposite order).
    const latestYear = filtered.ufLatestYear;

    if (scope === 'region') {
      const yearly = Array.isArray(filtered.ufYearlySeries) ? filtered.ufYearlySeries : [];
      if (!yearly.length) return HEAT_EMPTY;
      const keepUf = new Set(scaledUFs.map(u => u.uf));
      const regionOf = ufRegionMap();
      const regionLabel = {};
      (window.REGIONS || []).forEach(r => { regionLabel[r.id] = r.label || r.id; });
      const byRegion = {};
      yearly.forEach(r => {
        if (!keepUf.has(r.uf)) return;
        if (r.year < yearStart || r.year > yearEnd) return;
        const reg = regionOf[r.uf];
        if (!reg) return;
        const row = byRegion[reg] || (byRegion[reg] = { values: new Map(), rows: new Map() });
        // addPresent: a region-year whose UFs all lack the measure stays absent, not 0.
        row.values.set(r.year, window.addPresent(row.values.get(r.year) ?? null,
          window.scalePresent(r[valueKey], mul)));
        if (!row.rows.has(r.year)) row.rows.set(r.year, []);
        row.rows.get(r.year).push(r);
      });
      // COMEX's guard (comexPeriod.guardedZeroTotal): a region-year with a guarded UF in the region
      // whose rows carry no measure of the heat map's own field (every one a zero the single zero
      // rule wrote) is absent (a hidden code operated there) and not 0. It covers EVERY UF of the
      // region, not only those in `keepUf`: this scope has no geography narrowing
      // (geoDrill.drillLevel), and a guarded UF has no created row in its year, so in the map's own
      // year it is never among the UFs the map draws.
      const regionYear = (id, y) => {
        const rows = byRegion[id].rows.get(y) || [];
        const guarded = window.guardedZeroTotal
          && window.guardedZeroTotal(rows, (o) => regionOf[o] === id, valueKey);
        return guarded ? null : (byRegion[id].values.get(y) ?? null);
      };
      // Every região of the selection fits, so nothing is cut.
      return heatCut(Object.keys(byRegion).map(id => {
        const values = [...byRegion[id].values.keys()].map((y) => ({ y, v: regionYear(id, y) })).sort((a, b) => a.y - b.y);
        return { id, label: regionLabel[id] || id, rankValue: regionYear(id, latestYear), values };
      }), Infinity);
    }

    // scope === 'municipio' — either dataFilters' own sub-UF cube (an explicit
    // facet) or the single-UF fallback above; never the plain UF grid (that would
    // be the exact "same vector at the wrong grain" problem this fix removes).
    const cube = (filtered.subUfActive && filtered.subUfLoaded && filtered.muniYearlySeries.length)
      ? filtered.muniYearlySeries
      : localMuniCube;
    if (!Array.isArray(cube) || !cube.length) return HEAT_EMPTY;
    const names = {};
    (mesh || []).forEach(m => { names[m.cityCode] = m.cityName; });
    const byCity = {};
    cube.forEach(r => {
      if (r.year < yearStart || r.year > yearEnd) return;
      const row = byCity[r.cityCode] || (byCity[r.cityCode] = { values: new Map(), uf: r.uf });
      row.values.set(r.year, window.addPresent(row.values.get(r.year) ?? null,
        window.scalePresent(r[valueKey], mul)));
    });
    return heatCut(Object.keys(byCity).map(code => {
      const values = [...byCity[code].values.entries()].map(([y, v]) => ({ y, v })).sort((a, b) => a.y - b.y);
      return {
        id: code, label: `${names[code] || code} · ${byCity[code].uf}`,
        rankValue: byCity[code].values.get(latestYear) ?? null, values,
      };
    }), HEAT_CAP);
  }, [scope, valueKey, mul, scaledUFs, filtered, mesh, localMuniCube]);
  const heatRows = heat.linhas;

  // The UF ranking holds only the UFs that produced (topPositive, v1.108.25); the others of
  // the selection are named under it, each with its reason.
  const top10ufs = window.topPositive(scaledUFs, (u) => u[valueKey], 10);
  const ufFora = foraDoRanking(scaledUFs, valueKey, (u) => u.uf);

  // ---- Auto-scale all geo datasets to a shared factor (when ON) -----
  const sharedMax = Math.max(...scaledUFs.map(u => u[valueKey] || 0));
  const ufScaled    = window.scaleSeries(scaledUFs,    sharedMax, conv, valueKey, unit);
  const regScaled   = window.scaleSeries(scaledRegions, Math.max(...scaledRegions.map(r => r[valueKey] || 0)), conv, valueKey, unit);

  // ---- "Soma por região": say what the number is made of ---------------------
  // Each region row NAMES a region but SUMS only the UFs that survived the filter
  // (dataFilters.js). Rendering that under the region's bare name is the v1.33.25
  // wrong-subject bug one grain up — "Norte" over a number that is the Pará's, with
  // the UF ranking beside it calling the SAME number "Pará". These spell it out.
  const regionComposition = (r) => {
    const names = r.ufNames || [];
    const list  = names.length > 3 ? `${names.slice(0, 3).join(', ')} e mais ${names.length - 3}` : names.join(', ');
    const head  = r.partial
      ? `parcial · ${r.ufs} de ${r.ufsTotal} ${pl(r.ufsTotal, 'UF', 'UFs')} com dados em ${mapYear}`
      : `soma de ${r.ufs} ${pl(r.ufs, 'UF', 'UFs')}`;
    return list ? `${head} · ${list}` : head;
  };
  // A single bar encodes nothing — bar length only means something against other bars,
  // so with one region the chart is a number wearing a costume, and the number itself is
  // only readable by squinting at the axis. Render the value outright instead.
  // The region bars compare, so a region at zero or with no value is no bar (v1.108.25): the
  // sum of absent UFs came out as R$ 0 and drew a bar of nothing. Those regions are named
  // under the bars; the region MAP keeps them all, as a drawing does.
  const regDesenhadas = regScaled.data.filter(r => r[valueKey] > 0);
  const regFora = foraDoRanking(regScaled.data, valueKey, (r) => r.label);
  const regionStatValue = (() => {
    const v = (regDesenhadas[0] || {})[valueKey] || 0;
    // Works whether or not conv.autoScale already divided the series: when it did, v is
    // small and autoScaleNum finds no further suffix (the label carries it); when it did
    // not, v is raw and the suffix comes from here. Both land on "R$ 2,91 bi".
    const { factor, suffix } = window.autoScaleNum(v);
    const n = v / factor;
    const txt = n.toLocaleString('pt-BR', { maximumFractionDigits: n < 10 ? 2 : n < 100 ? 1 : 0 });
    const mag = suffix ? `${txt} ${suffix}` : txt;
    // Currency reads as a prefix ("R$ 2,91 bi"), a physical unit as a suffix ("2,91 mi t").
    return activeDim.id === 'value' ? `${regScaled.label} ${mag}`.trim() : `${mag} ${regScaled.label}`.trim();
  })();
  // Bars: a partially-summed region must not sit under its bare name either.
  const regionBarData = regDesenhadas.map(r => (r.partial ? { ...r, label: `${r.label} (parcial)` } : r));
  const top10Scaled = window.scaleSeries(top10ufs,     sharedMax, conv, valueKey, unit);
  // Região had bars where UF and município had maps, so the coarsest grain was the only
  // one you could not SEE. There is no região geometry to vendor and none is needed: a
  // macrorregião is exactly a union of UFs, so painting every UF with ITS REGION's total
  // draws the five regions as five flat blocks over geometry we already ship. Values come
  // from regScaled, so the map and the bars beside it are on one basis and one scale.
  const regionUfRows = useGeoMemo(() => {
    const byRegion = new Map(regScaled.data.map((r) => [r.id, r]));
    return scaledUFs
      .map((u) => {
        const reg = byRegion.get(u.region);
        // The row keeps the UF's GEOMETRY but carries the REGION's value — so it must also
        // carry the region's IDENTITY, or the hover names a state next to a number that is
        // its whole region's. That read "AM · Amazonas / 3,8 bi" while 3,8 bi was Norte.
        return reg
          ? { ...u, [valueKey]: reg[valueKey], regionLabel: reg.label,
              displayCode: reg.id, displayName: reg.label }
          : null;
      })
      .filter(Boolean);
  }, [scaledUFs, regScaled, valueKey]);
  // Clicking a region narrows to ITS UFs. `regions` alone is a cascade parent (it steers
  // the filter menu's options); `states` is what actually reaches the data, so both are
  // set — the chip then reads as the researcher's action and the numbers follow it.
  const regionOfUf = (uf) => (scaledUFs.find((u) => u.uf === uf) || {}).region || null;
  const selectedRegion = (Array.isArray(summary && summary.regions) && summary.regions.length === 1)
    ? summary.regions[0] : null;
  // What the loading notice should NAME: the município being entered when there is one,
  // else the state whose municípios are being fetched. Naming the UF while the
  // researcher just clicked a city would report the wrong wait.
  const loadingPlace = selectedSingleCity
    ? (((mesh || []).find((m) => String(m.cityCode) === String(selectedSingleCity)) || {}).cityName
       || selectedSingleCity)
    : selectedSingleUf;

  // ── The drill trail: where you are, and every way back ────────────────────
  // Resolved against the FULL UF universe, never the current selection. scaledUFs is
  // already narrowed by the active filter, so from inside Brasil › Norte › Pará it
  // reported the Norte as containing exactly one state — and clicking the "Norte" crumb
  // re-entered the region with states:['PA'], which is still município level. The trail
  // did not move and the click read as dead.
  const ufUniverseAll = (filtered.ufDataFull && filtered.ufDataFull.length)
    ? filtered.ufDataFull
    : (window.UF_DATA || []);
  const ufsOfRegion = (reg) => ufUniverseAll.filter((u) => u.region === reg).map((u) => u.uf);
  const regionLabelOf = (id) =>
    ((filtered.regions || window.REGIONS || []).find((r) => r.id === id) || {}).label || id;
  const cityNameOf = (code) =>
    ((mesh || []).find((m) => String(m.cityCode) === String(code)) || {}).cityName || code;
  // Named by geoDrill so the rule lives with drillLevel/drillTrail and is swept by the
  // same invariant test: the trail must account for EVERY active narrowing, not the
  // first one it finds.
  // The names come from the mesh, which this view reads only at município scope. A banco with
  // no município grain (MDIC COMEX) stops at the UF, so a recorte carried over from an IBGE
  // banco went unnamed: "Brasil › Pará › 1502", the mesorregião's code. An active recorte means
  // the mesh is already here: applyFilters resolved the recorte from it (v1.108.39).
  const trailMesh = mesh || (filtered.subUfActive && window.geoMeshState
    ? window.geoMeshState().municipios
    : null);
  const subUfLabel = filtered.subUfActive ? window.subUfLabel(summary, trailMesh) : null;
  // The active region's full UF list. The trail and stepOut must answer "is this
  // selection the region's own expansion?" the SAME way — they read it from here, never
  // each from its own derivation, which is how the two came to disagree before (v1.33.2).
  const activeRegionUfs = selectedRegion ? ufsOfRegion(selectedRegion) : null;
  // "Comparar com outros": what is selected here opens the comparison, where the
  // researcher adds the other places (territoryCompare.fromMapFocus). The metric and scale
  // chosen there before are kept; the places are replaced, because the button names them.
  // Unlike the raio-x, the product filters STAY: the point is to compare places over the
  // same basket the map is showing.
  const tcm = window.territoryCompare;
  const compareItems = tcm ? tcm.fromMapFocus({
    cities: summary && summary.munis,
    ufs: summary && summary.states,
    region: selectedRegion,
    regionUfs: activeRegionUfs,
  }) : [];
  const compareNames = tcm ? compareItems.map(tcm.labelOf).join(', ') : '';
  // Every item shares one level by construction, so the plural names it: "as 5 regiões",
  // "os 2 estados".
  const compareLevel = compareItems.length ? compareItems[0].level : null;
  const compareText = compareItems.length === 1
    ? 'Comparar com outros'
    : `Comparar ${compareLevel === 'regiao' ? 'as' : 'os'} ${compareItems.length} ${
      { regiao: 'regiões', uf: 'estados', municipio: 'municípios' }[compareLevel]}`;
  const drillTrail = window.drillTrail(summary, {
    subUfLabel,
    regionUfs: activeRegionUfs,
    regionLabel: selectedRegion ? regionLabelOf(selectedRegion) : null,
    // The registry names the UF when the grid has no row for it (an unresolved grid has none).
    ufName: selectedSingleUf
      ? ((scaledUFs.find((u) => u.uf === selectedSingleUf) || {}).name
         || ufNameMap()[selectedSingleUf] || selectedSingleUf)
      : null,
    cityName: selectedSingleCity ? cityNameOf(selectedSingleCity) : null,
  }, muniCapable);
  // Jumping to a crumb rebuilds the selection AT that level rather than stepping out
  // repeatedly — one patch, so the dashboard re-reads once instead of N times.
  const goToCrumb = (i) => {
    if (!window.patchFilter) return;
    const crumb = drillTrail[i];
    if (!crumb) return;
    if (i === 0) {
      window.patchFilter({
        regions: null, states: null, nations: null,
        mesos: null, micros: null, inters: null, imediatas: null, munis: null,
      });
      return;
    }
    if (crumb.region) { window.patchFilter(window.enterRegion(crumb.region, ufsOfRegion(crumb.region))); return; }
    if (crumb.uf) { window.patchFilter(window.enterUf(crumb.uf)); return; }
    // The multi-UF crumb keeps the states it names and drops everything BELOW them;
    // without this it fell through to enterCity(undefined), which cleared only munis and
    // left a sub-UF facet narrowing a level the researcher had just stepped back above.
    if (crumb.ufs) {
      window.patchFilter({
        mesos: null, micros: null, inters: null, imediatas: null, munis: null,
      });
      return;
    }
    window.patchFilter(window.enterCity(crumb.muni));
  };
  // Drilling IN. Each level enters the next one rather than toggling a filter: the
  // gesture that used to mean "narrow to this" now also means "go inside this", which
  // is the whole point of one map replacing three modes.
  const handleRegionEnter = (uf) => {
    if (!uf || !window.patchFilter) return;
    const reg = regionOfUf(uf);
    if (!reg) return;
    window.patchFilter(window.enterRegion(reg, ufsOfRegion(reg)));
  };
  const handleUfEnter = (uf) => {
    if (!uf || !window.patchFilter) return;
    window.patchFilter(window.enterUf(uf));
  };
  const handleTileEnter = (row) => handleUfEnter(row && row.uf);
  // Clicking empty space steps out ONE level — the gesture the researcher reaches for
  // before finding the trail above. Null at Brasil, which leaves the map inert rather
  // than making an empty click look like it did something.
  const handleMapBackground = () => {
    if (!window.patchFilter) return;
    const patch = window.stepOut(summary, activeRegionUfs);
    if (patch) window.patchFilter(patch);
  };

  const heatMax     = Math.max(...heatRows.flatMap(r => r.values.map(v => v.v)));
  const heatScaled  = (() => {
    if (!conv.autoScale) return { rows: heatRows, label: unit };
    const { factor, suffix } = window.autoScaleNum(heatMax);
    if (!suffix) return { rows: heatRows, label: unit };
    const label = window.scaleLabel(unit, suffix);  // shared grammar (DEDUP-9)
    return {
      rows: heatRows.map(r => ({
        ...r,
        values: r.values.map(v => ({ ...v, v: window.scalePresent(v.v, 1 / factor) })),
      })),
      label,
    };
  })();
  const displayUnit = ufScaled.label;

  // EST-1/MAPA-4: the top card + heatmap titles follow the SAME grain as the
  // Granularidade control, instead of the fixed "UF"/"mapa de calor" wording that
  // used to sit above a region-bars chart or a município list unchanged.
  const scopeNoun = scope === 'region' ? 'região' : scope === 'municipio' ? 'município' : 'UF';
  const scopePlural = scope === 'region' ? 'regiões' : scope === 'municipio' ? 'municípios' : 'UFs';
  const distTitle =
    scope === 'region' ? 'Distribuição por região' :
    scope === 'uf'     ? 'Distribuição por UF' :
                         'Distribuição por município';
  const distKind = scope === 'uf' ? 'Mapa' : 'Distribuição';
  // "maiores" only when the cap cut the selection (v1.108.25). With every candidate drawn
  // there is no ranking, and a place at zero is not one of the "maiores".
  const heatCountTag =
    heatScaled.rows.length === 0 ? '' :
    heatScaled.rows.length === 1 ? `(1 ${scopeNoun})` :
    heat.corte ? `(${heatScaled.rows.length} maiores)` :
    `(${heatScaled.rows.length} ${scopePlural})`;
  // The selection has places, and none has anything above zero in the window (v1.108.25).
  // When no cell has a number at all, the reason is the absence, not a zero.
  const heatPeriodo = filtered.yearStart === filtered.yearEnd
    ? String(filtered.yearStart) : `${filtered.yearStart}–${filtered.yearEnd}`;
  const heatAlgumNumero = heat.candidatas.some(r => r.values.some(d => Number.isFinite(d.v)));
  const heatSujeito = scope === 'municipio'
    ? (selectedSingleUf ? <>Nenhum município de <strong>{selectedSingleUf}</strong></> : 'Nenhum município do recorte')
    : scope === 'region' ? 'Nenhuma macrorregião do recorte' : 'Nenhuma UF do recorte';
  const heatSemAcimaDeZero = (
    <p className="caption" style={{ padding: '12px' }}>
      {heatSujeito} tem {heatAlgumNumero
        ? `${activeDim.label.toLowerCase()} acima de zero`
        : activeDim.id === 'value' ? 'valor nesta convenção' : `dado de ${activeDim.label.toLowerCase()}`}
      {' '}em {heatPeriodo}.
    </p>
  );
  // EST-2: a ranking card duplicating the grain the top card ALREADY shows (region
  // bars again for scope=região; the município list again for scope=município) used
  // to render unconditionally — the SAME chart, same data, twice on one screen for
  // região. Show the UF ranking only in UF scope; "Soma por região" stays useful in
  // every OTHER scope (a different grain: national region totals vs. the active
  // UF/município narrowing), so it's suppressed ONLY when scope IS região itself.
  const showRankingCard = scope === 'uf';
  const showRegionSumCard = scope !== 'region';
  // What the cards drawn from an unresolved grid say in their numbers' place (gridUnresolved).
  const gridUnresolvedNote = (
    <p className="caption" style={{ padding: '12px' }}>
      {filtered.subUfLoadError
        ? 'Sem números: a leitura do recorte falhou (veja o aviso acima).'
        : filtered.subUfLoading
          ? 'Carregando o recorte geográfico…'
          : cesta && cesta.estado === 'falha'
            ? 'Sem números: a distribuição por UF da cesta não foi carregada (veja o aviso acima).'
            : cesta
              ? cesta.texto
              : null}
    </p>
  );
  const ufRankTitle = `${pl(top10ufs.length, 'Estado produtor', 'Maiores estados produtores')} · ${mapYearTag}`;
  // What a ranking says when no place of the selection produced (v1.108.25): bars of nothing
  // stood in for the sentence. Who was left out, and why, is named right under it.
  const nenhumAcimaDeZero = (sujeito) => (
    <p className="caption" style={{ padding: '12px' }}>
      {sujeito} tem {activeDim.label.toLowerCase()} acima de zero em {mapYearTag}.
    </p>
  );

  return (
    <>
      <window.UnitFamilyBanner families={families} comCesta={!!filtered.basketNarrows} />
      <window.RecorteNote recorte={filtered.recorteFormas} semMunicipio={filtered.recorteSemMunicipio} />
      {/* A sub-UF facet whose IBGE mesh failed cannot be resolved, so the map falls back to UF
          or região level over the states alone. At município level the distribution card
          says so itself; here nothing else would. */}
      {scope !== 'municipio' && <window.LoadErrorNote error={filtered.subUfLoadError} />}
      {/* This perspective's OWN reads — the single-UF município cube and the "Base de dados"
          card — against the snapshot's month (v1.105.0). The cubes applyFilters reads are
          already compared by MainScreen's note, so they go in as `jaComparadas`. */}
      {window.PriceBaseSkewNote && (
        <window.PriceBaseSkewNote
          bases={[localMuniBase, pbu && pbu.priceBase]}
          jaComparadas={[filtered.muniPriceBase, filtered.geoPriceBase, filtered.productPriceBase]}
          database={database}
          conventions={conv} />
      )}

      {/* The basket's UF grid failed for good: an alert here, and each card below says it has
          no number. While it loads each card says so itself, and nothing is shown here. */}
      <window.CestaPorUfNote filtered={filtered} />
      {(massUnavailNote || volUnavailNote) && (
        <div className="card subtle" style={{ marginBottom: 12 }}>
          <p className="caption" style={{ padding: '10px 12px' }}>
            {massUnavailNote && volUnavailNote
              ? 'As quantidades por UF (massa e volume) ainda não estão disponíveis nesta fonte — apenas o valor é exibido no mapa.'
              : massUnavailNote
                ? 'A quantidade por UF (massa) ainda não está disponível nesta fonte — apenas o valor é exibido no mapa.'
                : 'A quantidade por UF (volume) ainda não está disponível nesta fonte — apenas o valor é exibido no mapa.'}
          </p>
        </div>
      )}
      {/* A count map sums ONE thing counted. It says what it adds when that is several
          products, and names the basket's other counts, which have a metric of their own. */}
      {activeCount && (activeCount.products.length > 1 || otherCountDims.length > 0) && (
        <div className="card subtle" style={{ marginBottom: 12 }}>
          <div style={{ padding: '10px 12px' }}>
            {activeCount.products.length > 1 && (
              <p className="caption" style={{ margin: 0 }}>
                {activeCount.total === 'stock'
                  ? (
                    <>
                      O mapa do <strong>efetivo</strong> soma as cabeças
                      de {activeCount.products.length} espécies; cabeças <strong>não são
                      comparáveis entre espécies</strong>. Filtre por uma única espécie para um
                      mapa limpo, ou use a perspectiva <strong>Rebanho</strong> (mapa por espécie).
                    </>
                  )
                  : (
                    <>
                      O mapa soma {activeCount.plural} de {activeCount.products.length} produtos,
                      e {activeCount.plural} de produtos diferentes <strong>não se
                      equivalem</strong>. Filtre por um único produto para um mapa limpo.
                    </>
                  )}
              </p>
            )}
            <window.CountLeftOutNote
              groups={countGroups}
              shown={activeCount}
              database={database}
              marginTop={activeCount.products.length > 1 ? 6 : 0}
              onde={otherCountDims.length
                ? `Veja a métrica ${otherCountDims.map(d => d.label).join(' ou ')}.`
                : null}
            />
          </div>
        </div>
      )}
      {refusedCounts.length > 0 && (
        <div className="card subtle" style={{ marginBottom: 12 }}>
          <div style={{ padding: '10px 12px' }}>
            <window.CountRefusedNote groups={countGroups} database={database} marginTop={0} />
          </div>
        </div>
      )}

      <div className="geo-controls">
        <div className="geo-control-grp">
          <span className="overline">Métrica</span>
          <div className="seg" role="group" aria-label="Métrica">
            {dims.map(d => (
              <button key={d.id}
                      className={'seg-opt ' + (dim === d.id ? 'on' : '')}
                      aria-pressed={dim === d.id}
                      onClick={() => setDim(d.id)}>
                {d.label}
              </button>
            ))}
          </div>
        </div>
        {/* Where you are, and the way back. "Click outside to zoom out" is invisible
            until discovered, and a map with no visible depth leaves the researcher
            unsure whether they are looking at a country or a state. Each crumb is
            also the way back to that level. */}
        <div className="geo-control-grp">
          <span className="overline">Território</span>
          <nav className="geo-trail" aria-label="Navegação territorial">
            {drillTrail.map((crumb, i) => {
              const last = i === drillTrail.length - 1;
              return (
                <span key={crumb.level + i} className="geo-crumb-wrap">
                  {i > 0 && <span className="geo-crumb-sep" aria-hidden="true">›</span>}
                  <button
                    type="button"
                    className={'geo-crumb' + (last ? ' on' : '')}
                    aria-current={last ? 'true' : undefined}
                    disabled={last}
                    onClick={() => goToCrumb(i)}
                  >
                    {crumb.label}
                  </button>
                </span>
              );
            })}
          </nav>
        </div>
      </div>

      <div className="card">
        <window.SectionHeader
          overline={[distKind, activeDim.label, unitTag(displayUnit), mapYearTag].filter(Boolean).join(' · ')}
          title={distTitle}
          // Geografia and Perfil do território are two halves of one question: this view
          // shows how the activity spreads ACROSS places, that one what happens INSIDE a
          // place. The shortcut makes the pair discoverable without touching the map's
          // click, which stays a cheap reversible filter toggle. It carries no place of
          // its own — the profile reads the SAME geography filter this view writes, so
          // whatever is selected here is what opens there.
          //
          // Styled as a real button (btn-secondary: border + surface + hover), not the
          // bare `seg-opt` it shipped as — outside a segmented group that class has no
          // chrome of its own, so the action read as loose text and nobody could tell it
          // was clickable. The icon says "this opens a detailed read", which the label
          // alone does not.
          action={window.goToView ? (
            <div className="gx-actions">
              {setTerritoryCompare && compareItems.length > 0 && (
                <button
                  type="button"
                  className="btn-secondary gx-xray-btn"
                  onClick={() => {
                    setTerritoryCompare({ ...(territoryCompare || {}), items: compareItems });
                    window.goToView('territory_compare');
                  }}
                  title={compareItems.length === 1
                    ? `Abrir o Comparativo entre territórios com ${compareNames}, para acrescentar outros lugares`
                    : `Abrir o Comparativo entre territórios com ${compareNames}`}
                >
                  <window.Icon name="compare_arrows" size={14} />
                  {compareText}
                </button>
              )}
              <button
                type="button"
                className="btn-secondary gx-xray-btn"
                // The raio-x answers "what does THIS place have". Opened with a product filter
                // inherited from Geografia, it listed only the basket, so a session narrowed to
                // one produto profiled Pará as producing one produto (v1.93.7). Through THIS
                // button the product filters go back to "all" — basket, SIDRA table and
                // industrialization level, the three that restrict which produtos count — and
                // the geography stays. Opening Perfil do território from the sidebar still keeps
                // whatever filter the researcher chose: there the filter is the universe.
                onClick={() => {
                  if (window.patchFilter) window.patchFilter({ basket: null, tabela: null, niveis: null });
                  window.goToView('territory_profile');
                }}
                title={xrayScope
                  ? `Abrir o perfil de ${xrayScope} com todos os produtos, em Perfil do território`
                  : 'Abrir Perfil do território com todos os produtos'}
              >
                <window.Icon name="fact_check" size={14} />
                Ver raio-x{xrayScope ? ` de ${xrayScope}` : ''}
              </button>
            </div>
          ) : null}
        />
        {scope === 'region' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
              <div className="seg" role="group" aria-label="Visualização da região">
                <button className={'seg-opt ' + (regViz === 'map' ? 'on' : '')}
                        aria-pressed={regViz === 'map'} onClick={() => setRegViz('map')}>Mapa</button>
                <button className={'seg-opt ' + (regViz === 'bars' ? 'on' : '')}
                        aria-pressed={regViz === 'bars'} onClick={() => setRegViz('bars')}>Barras</button>
              </div>
            </div>
            {/* An unresolved grid has no row: the map would paint every UF "sem dado" and the
                bars would say no região produced. Neither is what happened. */}
            {gridUnresolved ? gridUnresolvedNote : regViz === 'map'
              ? <window.BrazilChoropleth data={regionUfRows} valueKey={valueKey}
                                         label={regScaled.label} onSelect={handleRegionEnter}
                                         onBackground={handleMapBackground}
                                         focusUfs={selectedRegion ? ufsOfRegion(selectedRegion) : null}
                                         seamless />
              : (
                <>
                  {regionBarData.length
                    ? <window.RegionBars data={regionBarData} valueKey={valueKey}
                                         label={regScaled.label} height={280} />
                    : nenhumAcimaDeZero('Nenhuma macrorregião do recorte')}
                  <ForaDoRanking {...regFora} dim={activeDim} ano={mapYearTag} genero="f"
                                 substantivo="macrorregiões" soma />
                </>
              )}
          </>
        )}
        {scope === 'uf' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
              <div className="seg" role="group" aria-label="Visualização do mapa">
                <button className={'seg-opt ' + (ufViz === 'map' ? 'on' : '')} aria-pressed={ufViz === 'map'} onClick={() => setUfViz('map')}>Mapa</button>
                <button className={'seg-opt ' + (ufViz === 'tiles' ? 'on' : '')} aria-pressed={ufViz === 'tiles'} onClick={() => setUfViz('tiles')}>Blocos</button>
              </div>
            </div>
            {/* The UF maps get the RAW (unscaled) per-UF values + just the active metric's
                unit: each cell/popup is formatted with its OWN compact magnitude (e.g. "2,9 bi",
                "384 mi", "3,0 mi"), so small UFs never round to "0" (the global-factor
                auto-scale problem) and big ones never overflow the cell. The unit is the
                metric's (R$, t, cabeças, ovos…): until v1.108.0 every metric got the currency,
                so a herd's or a harvest's popup and legend said "R$". Clicking a UF filters
                the whole dashboard to it (click again to clear). */}
            {gridUnresolved ? gridUnresolvedNote : ufViz === 'map'
              ? <window.BrazilChoropleth data={scaledUFs} valueKey={valueKey} label={unit}
                                         recorte={filtered.recorte}
                                         onSelect={handleUfEnter} selectedUf={selectedSingleUf}
                                         onBackground={handleMapBackground}
                                         focusUfs={selectedRegion ? ufsOfRegion(selectedRegion) : null} />
              : <window.BrazilTileMap data={scaledUFs} valueKey={valueKey} label={unit} onSelect={handleTileEnter} selectedUf={selectedSingleUf} />}
            {/* "O mapa mostra…" only under a map (v1.108.26): with the grid unresolved the card
                says why there is none, and the year is a stand-in for one that is not drawn. */}
            {!gridUnresolved && filtered.ufYearPartial && (
              <p className="caption" style={{ padding: '8px 4px 0' }}>
                <strong>{mapYear} (parcial):</strong> o último ano com dados por UF disponíveis fica
                antes do fim do período selecionado ({filtered.yearEnd}). O mapa mostra {mapYear},
                o ano mais recente com cobertura territorial.
              </p>
            )}
          </>
        )}
        {scope === 'municipio' && (() => {
          const rows = scaledMunis
            .filter(m => valueKey === 'value' || (m[valueKey] != null && m[valueKey] > 0));
          if (!rows.length) {
            // The failure lives in the card it concerns (as in Perfil do território), and
            // only here: the heatmap below points back to it rather than alerting twice.
            if (muniFetchError) return <window.LoadErrorNote error={muniFetchError} />;
            if (localMuniLoading) {
              return (
                <p className="caption" style={{ padding: '12px' }}>
                  Carregando municípios {loadingPlace ? <>de <strong>{loadingPlace}</strong></> : 'do recorte'}…
                </p>
              );
            }
            // The rows are the map year's (v1.108.26), so the empty answer is that year's too:
            // "na janela selecionada" was false the moment the state had an earlier year.
            if (muniAsked) {
              return (
                <p className="caption" style={{ padding: '12px' }}>
                  Sem dados por município em {mapYearTag}: nenhum município{' '}
                  {loadingPlace ? <>de <strong>{loadingPlace}</strong></> : 'do recorte'} tem
                  registro de {activeDim.label.toLowerCase()} nesse ano.
                </p>
              );
            }
            return (
              <div className="geo-empty-cta">
                <p className="caption">
                  A lista por município aparece ao <strong>recortar a geografia</strong> — selecione
                  uma UF, uma mesorregião/microrregião, região intermediária/imediata ou municípios
                  específicos no filtro.
                </p>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => window.openFilterMenu && window.openFilterMenu()}
                >
                  Abrir filtro de geografia
                </button>
              </div>
            );
          }
          // The RANKING lists only the municípios that produced, largest first by the metric
          // on screen (v1.108.25). It listed every row of the cube in VALUE order: a município
          // with no value in this convention, or at R$ 0, took a place ("#12 · 0"), and with a
          // quantity metric the places followed the value, not the number beside them. The
          // others are named under the list; the map, a drawing, keeps them all.
          const produtores = window.topPositive(rows, (m) => m[valueKey], rows.length);
          const variasUfs = new Set(rows.map((m) => m.uf)).size > 1;
          const muniFora = foraDoRanking(rows, valueKey,
            (m) => (variasUfs ? `${m.city} (${m.uf})` : String(m.city)));
          const max = produtores.length ? produtores[0][valueKey] : 1;
          const listRows = produtores.slice(0, MUNI_LIST_CAP);
          // The cut is said (v1.108.26). Past the 100th the list just ended, and a município
          // missing from it read as one that did not produce. The map, one click away when the
          // selection is one state, and the exported file both carry every município.
          const corte = produtores.length > listRows.length ? (
            <p className="caption" style={{ padding: '8px 4px 0' }}>
              <strong>Os {listRows.length} maiores</strong> dos {produtores.length.toLocaleString('pt-BR')}{' '}
              municípios com {activeDim.label.toLowerCase()} acima de zero em {mapYearTag}.{' '}
              {muniMapUf ? 'O mapa e o arquivo do botão Exportar CSV trazem todos.' : 'O arquivo do botão Exportar CSV traz todos.'}
            </p>
          ) : null;
          const list = (
            <>
              {corte}
              {listRows.length ? (
                <div className="muni-list">
                  {listRows.map((m, i) => {
                    const v = m[valueKey];
                    return (
                      <div key={(m.cityCode || m.city) + m.uf} className="muni-row">
                        <span className="muni-rank tnum">#{i + 1}</span>
                        <span className="muni-name">{m.city}</span>
                        <span className="muni-uf">{m.uf}</span>
                        <div className="muni-bar"><div style={{ width: ((v / max) * 100).toFixed(1) + '%', background: 'var(--viz-2)' }}></div></div>
                        <span className="muni-val tnum">{fmtCompact(v)}</span>
                      </div>
                    );
                  })}
                </div>
              ) : nenhumAcimaDeZero(selectedSingleUf
                ? <>Nenhum município de <strong>{selectedSingleUf}</strong></>
                : 'Nenhum município do recorte')}
              <ForaDoRanking {...muniFora} dim={activeDim} ano={mapYearTag} genero="m"
                             substantivo="municípios" />
            </>
          );
          // The municipal choropleth is a per-UF asset, so it can only draw when the
          // selection resolves to exactly ONE state (a meso filter spanning two UFs,
          // or no UF at all, has no single mesh to load). Falls back to the ranking,
          // which is grain-correct either way.
          if (muniMapUf && muniViz === 'map') {
            return (
              <>
                {muniVizToggle}
                <window.MunicipioChoropleth
                  uf={muniMapUf}
                  data={rows}
                  names={muniNames}
                  valueKey={valueKey}
                  label={unit}
                  selectedCity={selectedSingleCity}
                  onSelect={handleCityClick}
                  onBackground={handleMapBackground}
                  focusCity={selectedSingleCity}
                  // With a sub-UF/município facet active the un-shaded municípios are
                  // OUTSIDE the selection, not municípios without production.
                  narrowed={filtered.subUfActive}
                />
              </>
            );
          }
          return muniMapUf ? <>{muniVizToggle}{list}</> : list;
        })()}
      </div>

      <div className="card">
        <window.SectionHeader
          overline={unitTag(heatScaled.label)
            ? `Evolução temporal · ${activeDim.label} (${heatScaled.label})`
            : `Evolução temporal · ${activeDim.label}`}
          title={`Mapa de calor · ano × ${scopeNoun} ${heatCountTag}`.trim()}
        />
        {heatScaled.rows.length
          ? <window.Heatmap rows={heatScaled.rows} valueKey="v" valueLabel={heatScaled.label} />
          : heat.candidatas.length ? heatSemAcimaDeZero : (
            <p className="caption" style={{ padding: '12px' }}>
              {scope !== 'municipio'
                ? (filtered.subUfLoadError
                    ? 'Sem histórico: a leitura do recorte falhou (veja o aviso acima).'
                    : filtered.subUfLoading
                      ? 'Carregando o histórico do recorte…'
                      : cesta && cesta.estado === 'falha'
                        ? 'Sem histórico: a distribuição por UF da cesta não foi carregada (veja o aviso acima).'
                        : cesta
                          ? 'Carregando o histórico da cesta selecionada…'
                          : 'Sem histórico anual disponível para o recorte atual.')
                : muniFetchError
                  ? 'Sem histórico por município: a leitura falhou (veja o aviso acima).'
                  : localMuniLoading
                    ? <>Carregando o histórico {loadingPlace ? <>de <strong>{loadingPlace}</strong></> : 'do recorte'}…</>
                    : muniAsked
                      ? 'Sem histórico anual por município na seleção atual.'
                      : <>A evolução por município aparece ao <strong>recortar a geografia</strong> — selecione
                          uma UF ou um recorte sub-UF no filtro.</>}
            </p>
          )}
      </div>

      {(showRankingCard || showRegionSumCard) && (
        <div className="grid-2">
          {showRankingCard && (
            <div className="card">
              <window.SectionHeader
                overline={`10 maiores · ${activeDim.label}`}
                title={ufRankTitle}
                action={gridUnresolved ? null
                  : <span className="caption">{activeDim.label} ({top10Scaled.label})</span>}
              />
              {gridUnresolved ? gridUnresolvedNote : (
                <>
                  {top10ufs.length
                    ? <window.BarChart data={top10Scaled.data} valueKey={valueKey} color="var(--viz-2)" height={320} />
                    : nenhumAcimaDeZero('Nenhuma UF do recorte')}
                  <ForaDoRanking {...ufFora} dim={activeDim} ano={mapYearTag} genero="f" substantivo="UFs"
                    cesta={!!filtered.basketActive} />
                </>
              )}
            </div>
          )}
          {showRegionSumCard && (
            <div className="card">
              <window.SectionHeader
                overline={`${activeDim.label} · ${mapYearTag}`}
                title="Soma por região"
                // Counts what is drawn: a region at zero or with no value is named below.
                action={gridUnresolved || !regDesenhadas.length ? null : <span className="caption">
                  {regDesenhadas.length} {pl(regDesenhadas.length, 'macrorregião', 'macrorregiões')}
                  {regDesenhadas.length === 1 ? '' : ` · ${regScaled.label}`}
                </span>}
              />
              {gridUnresolved ? gridUnresolvedNote : (
                <>
                  {regDesenhadas.length === 0
                    ? nenhumAcimaDeZero('Nenhuma macrorregião do recorte')
                    : regDesenhadas.length === 1 ? (
                      <div style={{ padding: '6px 2px 2px' }}>
                        <div className="kpi-ov">{regDesenhadas[0].label}</div>
                        <div className="kpi-val tnum">{regionStatValue}</div>
                        <div className="kpi-sub">{regionComposition(regDesenhadas[0])}</div>
                      </div>
                    ) : (
                      <window.RegionBars data={regionBarData} valueKey={valueKey} label={regScaled.label} height={320} />
                    )}
                  <ForaDoRanking {...regFora} dim={activeDim} ano={mapYearTag} genero="f"
                                 substantivo="macrorregiões" soma />
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Base de dados — products ranked WITHIN the selected UF(s), for the SAME
          data-year the rest of this view shows (CONF-2: this card used to sum the
          ENTIRE 1986–2024 window regardless of what year the map/ranking above were
          showing — "PA · 2024 → R$ 2,9 bi" next to "Madeira em tora → R$ 136 bi" on
          the same screen). The inverse of "onde X é produzido": here a state is
          fixed and the products are ranked. Only shown when a UF is selected (the
          per-(product × UF) grain the rest of this view lacks comes from the
          dedicated /api/products-by-uf reader). */}
      {/* Its year still a stand-in, the card waits, and says why where its bars would be
          (v1.108.26). No unit and no year in the header: nothing was read yet. */}
      {mapYearPending && pbuStates && (
        <div className="card">
          <window.SectionHeader
            overline={['Base de dados', activeDim.label].join(' · ')}
            title={`${pl(pbuStates.length, 'Produtos do estado', 'Produtos dos estados')} (${pbuStates.join(', ')})`}
          />
          {gridUnresolvedNote}
        </div>
      )}
      {pbu && (() => {
        // Same disambiguation as "O que <lugar> produz": two halves of PEVS can carry
        // the same NAME, and BarChart uses the name as the category (Plotly merges homonyms).
        const labelled = window.labelProductRows(pbu.products || [], database);
        // A count metric ranks only the products of ITS group, by each one's own count
        // (`q_count`: one product counts one thing). Until v1.108.0 the eggs were ranked
        // among the species under "cabeças". The basket's other counts are named below.
        const sameProduct = (a, b) => String(a.code) === String(b.code)
          && (!a.tabela || !b.tabela || String(a.tabela) === String(b.tabela));
        const candidates = activeCount
          ? labelled.filter(p => activeCount.products.some(g => sameProduct(g, p)))
          : labelled;
        const productKey = activeCount ? 'q_count' : valueKey;
        const rows = candidates
          .map(p => ({ ...p, [valueKey]: window.scalePresent(p[productKey], mul) }))
          .filter(r => r[valueKey] > 0)
          .sort((a, b) => b[valueKey] - a[valueKey])
          .slice(0, 20);
        // Ranked by VALUE, a product with no value is not a zero-length bar — it is absent,
        // and it stays NAMED (as in "O que <lugar> produz"): the herd is a stock with no
        // monetary value by nature, a flow may have none in this convention.
        const nomes = (ps) => ps.map(p => p.name || p.code).sort((a, b) => a.localeCompare(b, 'pt-BR'));
        const byValue = valueKey === 'value';
        const rebanho = byValue ? nomes(labelled.filter(p => p.measure_kind === 'stock')) : [];
        const semValor = byValue
          ? nomes(labelled.filter(p => p.measure_kind !== 'stock' && p.value == null))
          : [];
        // A product at zero is no bar either, and it stays named (v1.108.25): it used to leave
        // the ranking without a word. In every metric since v1.108.26: the reader sent a
        // product's mass and volume as zero when the product is counted in another unit, so
        // until then a zero there said nothing about production, and only the value and the
        // counts named theirs. It keeps them null now, and a zero is the source's.
        const comZero = nomes(candidates.filter(p => (!byValue || p.measure_kind !== 'stock')
          && Number.isFinite(p[productKey]) && !(p[productKey] > 0)));
        // A product of the metric's own family with no figure for the year is absent, and it
        // stays named apart from the zeros. A product of ANOTHER family is no candidate: the
        // banner above says each quantity metric reads one family. The value metric names its
        // absences in semValor. None occurs in the marts today (measured 2026-11-23).
        const familiaDaMetrica = (activeDim.id === 'mass' || activeDim.id === 'volume') ? activeDim.id : null;
        const familiaDe = (p) => ((filtered.products || []).find(x => sameProduct(x, p)) || {}).family;
        const semRegistro = (activeCount || familiaDaMetrica)
          ? nomes(candidates.filter(p => p[productKey] == null
              && (activeCount || familiaDe(p) === familiaDaMetrica)))
          : [];
        // A failed /api/products-by-uf fetch leaves products:[] → rows empty; surface the error
        // instead of silently rendering nothing (would read as "este estado não tem produtos").
        if (!rows.length && !rebanho.length && !semValor.length && !comZero.length && !semRegistro.length) {
          return pbu.loadError ? <window.LoadErrorNote error={pbu.loadError} /> : null;
        }
        const scaled = window.scaleSeries(rows, Math.max(...rows.map(r => r[valueKey] || 0)), conv, valueKey, unit);
        const estadoLabel = pl(summary.states.length, 'Produtos do estado', 'Produtos dos estados');
        // Where the herd IS ranked: the herd's own metric when this basket offers it.
        const herdDim = dims.find(d => d.group && d.group.total === 'stock');
        return (
          <div className="card">
            <window.SectionHeader
              overline={['Base de dados', activeDim.label, unitTag(scaled.label), mapYearTag].filter(Boolean).join(' · ')}
              title={`${estadoLabel} (${summary.states.join(', ')})`}
              action={<span className="caption">{rows.length} {pl(rows.length, 'produto', 'produtos')} · ranking por {activeDim.label.toLowerCase()}</span>}
            />
            {rows.length > 0
              ? <window.BarChart data={scaled.data} valueKey={valueKey} color="var(--viz-2)" height={Math.max(240, rows.length * 26)} />
              : nenhumAcimaDeZero(pl(summary.states.length, 'Nenhum produto do estado', 'Nenhum produto dos estados'))}
            <window.CollapsingNameList
              titulo="Efetivo dos rebanhos"
              itens={rebanho}
              substantivo="espécies"
              regra={(
                <>
                  É um <strong>estoque</strong> (nº de cabeças), não uma produção: não tem valor
                  monetário e por isso não entra no ranking por valor.
                  {herdDim
                    ? <> Veja a métrica <strong>{herdDim.label}</strong> ou a perspectiva <strong>Rebanho</strong>.</>
                    : <> Veja a perspectiva <strong>Rebanho</strong>.</>}
                </>
              )}
            />
            <window.CollapsingNameList
              titulo="Sem valor nesta convenção"
              itens={semValor}
              substantivo="produtos"
              regra={semValor.length === 1
                ? `Não tem valor nesta convenção em ${mapYear}, por isso não entra no ranking por valor.`
                : `Não têm valor nesta convenção em ${mapYear}, por isso não entram no ranking por valor.`}
            />
            <window.CollapsingNameList
              titulo={activeCount ? `Sem ${activeCount.plural} em ${mapYear}`
                : byValue ? `Valor zero em ${mapYear}` : `Quantidade zero em ${mapYear}`}
              itens={comZero}
              substantivo={activeCount && activeCount.total === 'stock' ? 'espécies' : 'produtos'}
              // No pronoun: a product's name may be either gender ("o açaí", "a soja").
              regra={`A fonte registra zero, por isso não ${comZero.length === 1 ? 'entra' : 'entram'} no ranking.`}
            />
            <window.CollapsingNameList
              titulo={`Sem registro em ${mapYear}`}
              itens={semRegistro}
              substantivo={activeCount && activeCount.total === 'stock' ? 'espécies' : 'produtos'}
              regra={`A fonte não registra a quantidade em ${mapYear}, por isso não ${semRegistro.length === 1 ? 'entra' : 'entram'} no ranking.`}
            />
            {activeCount && (
              <window.CountLeftOutNote groups={countGroups} shown={activeCount} database={database} />
            )}
          </div>
        );
      })()}
    </>
  );
}

window.ViewGeography = ViewGeography;
