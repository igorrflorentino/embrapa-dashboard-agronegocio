// ViewTerritoryCompare — put up to 8 territórios side by side, at any mix of levels
// (região, estado, município). The data layer is territoryCompare.js; this file is the
// screen: the pickers, the chart, the table and the correlation matrix.
//
// The places are chosen HERE, not in the geography filter (see territoryCompare.js for
// why). The selection lives in main.jsx's state and travels in the URL (`tc`, `tm`, `tx`),
// so a reload or a shared link reopens the same comparison.

// A count group the comparison cannot draw (its products count different things) is
// named, not dropped (countUnits.js).
import './CountUnitNotes.jsx';
// A place at zero in every year of the window is named under the table, with what it costs.
import './CollapsingNameList.jsx';

const { useState: useTCState, useMemo: useTCMemo } = React;

const TC_COLORS = [
  'var(--viz-1)', 'var(--viz-3)', 'var(--viz-5)', 'var(--viz-7)',
  'var(--viz-2)', 'var(--viz-4)', 'var(--viz-6)', 'var(--viz-8)',
];

// The chart's unit for each metric, in the cube's own units (see territoryCompare.FIELD).
// A count names what it counts: "mi cabeças", "mi ovos", never the bare "mi un".
const tcUnit = (m, conv) => {
  if (m.id === 'mass') return 'mil t';
  if (m.id === 'volume') return 'mi m³';
  if (m.group) return `mi ${m.group.plural}`;
  const sym = ((window.CURRENCY_FX || {})[conv.currency] || {}).symbol || conv.currency;
  return `${sym} milhões`;
};

// One formatter per metric for the table, reusing the app's own (they render absence as '—').
const tcFormat = (m, v, conv) => {
  if (m.id === 'mass') return window.formatMassQty(v, conv);
  if (m.id === 'volume') return window.formatVolumeQty(v, conv);
  if (m.group) return window.formatCountQty(v, conv, window.countGroupUnit(m.group, conv));
  return window.formatValue(window.scalePresent(v, 1e6), conv);
};

function ViewTerritoryCompare({ summary, conventions, database, territoryCompare, setTerritoryCompare }) {
  const conv = conventions || window.DEFAULT_CONVENTIONS;
  const tc = window.territoryCompare;
  const MAX = window.TERRITORY_COMPARE_MAX || 8;
  const state = territoryCompare || {};
  const setState = (patch) => setTerritoryCompare && setTerritoryCompare({ ...state, ...patch });

  // Metric options: value always, plus the quantity families the basket actually carries
  // (summing tonnes with cubic metres is refused everywhere else in the app, and here too),
  // and one metric per count group (territoryCompare.metricsFor).
  const { options: metricOptions, refused: refusedCounts } = tc.metricsFor(database, summary);
  const metric = tc.metricOf(state.metric, metricOptions);
  const metricMeta = metricOptions.find((o) => o.id === metric) || metricOptions[0];
  const mode = state.mode === 'index' ? 'index' : 'abs';

  // Default selection: the three largest states by the latest value, shown but NOT written
  // to the state until the researcher changes something — the same courtesy the product
  // comparison gives. `items: []` (cleared on purpose) is respected as empty.
  // (territoryCompare.selectionOf; the default is only computed while no choice exists.)
  const selection = tc.selectionOf(state, database, summary);
  const setSelection = (items) => setState({ items });
  const has = (t) => selection.some((s) => s.level === t.level && String(s.code) === String(t.code));
  const add = (t) => { if (!has(t) && selection.length < MAX) setSelection([...selection, t]); };
  const remove = (t) => setSelection(selection.filter((s) => !(s.level === t.level && String(s.code) === String(t.code))));

  const data = tc.build({ database, summary, selection, metric });
  const items = data.items.map((it, i) => ({ ...it, color: TC_COLORS[i % TC_COLORS.length] }));
  // Only a measured item is drawn. A failed one (loadError) is named in the legend and the
  // chart card says why — it used to read "carregando…" for good (until v1.108.1).
  const ready = items.filter((it) => !it.loading && !it.loadError && !it.unavailable);
  // A measured place with no year carrying the metric in the window (a município installed
  // after it, or one IBGE never published): no line to draw, so the legend says why instead
  // of naming a place with nothing beside it. It used to be a line at 0.
  const semDado = (it) => ready.includes(it) && !it.points.some((p) => Number.isFinite(p.v));
  // The measured places with the metric in some year of the window: the ones with a line.
  const comDado = ready.filter((it) => !semDado(it));
  // A point COMEX's single zero rule wrote (territoryCompare.yearly `noRow`): a year with no
  // operation of the place inside the period of the products. The note under the chart says why
  // it is a zero and not a gap.
  const zeroDaRegra = ready.some((it) => it.points.some((p) => p.noRow));

  // ── Series, index base and metrics (same primitives as the product comparison) ──────
  const firstYear = data.years.length ? data.years[0] : null;
  const lastYear = data.years.length ? data.years[data.years.length - 1] : null;
  // Nominal R$ across a currency reform compares two currencies: 1986 is in cruzados,
  // 2024 in reais, and the ratio between them came out as +3.265.734.304.470% on PEVS.
  // Everything that needs a base year (index, accumulated change, growth, correlation)
  // starts in the current currency instead, and the screen says so. Quantities have no
  // currency, and a deflated or foreign-currency convention sends no breaks.
  const breaks = metric === 'value' && window.valueEraBreaksFor ? window.valueEraBreaksFor(database) : [];
  const eraStart = window.currentEraStart(firstYear, lastYear, breaks);
  const inEra = (pts) => (eraStart == null ? pts : pts.filter((d) => d.y >= eraStart));
  // A place whose figures are all at zero where the base is searched (zeros, or zeros and gaps)
  // has no base of its own: from zero to zero there is no index, no change, no growth and no
  // correlation. SIDRA publishes a zeroed row where a place does not produce, so this is a
  // common pick, not an edge: castanha de caju is 0 in every year of 2015–2024 in 16 UFs
  // (measured on prod). The legend marks it and a note under the table says what it costs.
  const zerado = (it) => comDado.includes(it)
    && inEra(it.points).some((p) => Number.isFinite(p.v))
    && !inEra(it.points).some((p) => p.v > 0);
  const zerados = ready.filter(zerado);
  // A place with figures in the window and none from the currency cut on has no base either.
  // Roraima's soja, 1985–1993: zeros in 1985–1992 and no row in 1993, the one year of the
  // cruzeiro real in that window. It is not "sem dado no período" (it has zeros) and not at zero
  // (it has nothing since 1993), so it stayed in the search with no year to offer: Mato Grosso,
  // with soja in each of the nine years, read "—" with no note, and the index's sentence named
  // Roraima among the places that had to be above zero in 1993. The legend says since when it
  // has no data; in values its line keeps the years before the cut.
  const semDadoNaEra = (it) => eraStart != null && comDado.includes(it)
    && !inEra(it.points).some((p) => Number.isFinite(p.v));
  const comBase = comDado.filter((it) => !zerado(it) && !semDadoNaEra(it));
  // The base year is one where every place with a year above zero is above zero. A place with
  // nothing in the window, nothing since the cut, or only zeros, leaves the search, as a product
  // does in the product comparison: kept in, it left every other place without its index and
  // its growth columns.
  const baseYear = window.commonBaseYear(comBase.map((it) => inEra(it.points)));
  const series = ready.map((it) => ({
    name: it.label,
    color: it.color,
    data: mode === 'index' ? window.indexTo100(inEra(it.points), baseYear) : it.points,
  }));
  const brasilLast = (data.brasil.find((d) => d.y === lastYear) || {}).v;
  // A monthly banco's current year is incomplete (COMEX in September covers 8 months).
  // Same rule as the Overview (window.anoParcial): the numbers keep the selected window,
  // latest year included, and the screen MARKS that year and says the comparison is not
  // direct. The share is unaffected: every território covers the same months.
  const parcial = window.anoParcial(database, lastYear);
  const partialLatest = !!parcial;
  const monthsLatest = parcial ? parcial.meses : null;
  ready.forEach((it) => {
    const pT = it.points.find((d) => d.y === lastYear) || null;
    const p0 = baseYear != null ? it.points.find((d) => d.y === baseYear) || null : null;
    it.vT = pT ? pT.v : null;
    // The span from the base year to the last: 0 when they are one year, and then neither
    // column has a number (the `|| 1` that stood here read "+0%" and "CAGR +0,0%", v1.108.25).
    const anos = pT && p0 ? pT.y - p0.y : 0;
    it.accum = window.accumPct(p0 ? p0.v : null, it.vT, anos);
    it.cagr = window.cagrPct(p0 ? p0.v : null, it.vT, anos);
    it.share = window.scalePresent(window.ratioPresent(it.vT, brasilLast), 100);
  });
  const corr = ready.map((a) => ready.map((b) => window.pearsonByYear(inEra(a.points), inEra(b.points), 'v')));

  // ── Nothing to draw: a sentence where the chart would be (the product profile's rule) ──
  // An empty frame still draws an axis that measures nothing ("-1 a 4 R$ milhões", read on
  // the screen). Three cases:
  //  - every place measured, none with the metric in the window: one sentence, which takes the
  //    legend's place too, since the legend would only say it again beside each name;
  //  - the index with no base year: a sentence about the base, and the legend stays to name the
  //    places and say what each one lacks;
  //  - a place still loading, failed, or without município grain: no chart and no sentence,
  //    since its data are not known; the legend says where each place is.
  const todosSemDado = items.length > 0 && ready.length === items.length && comDado.length === 0;
  const semBase = mode === 'index' && comDado.length > 0 && baseYear == null;
  const desenha = comDado.length > 0 && !semBase;
  // Under a correction that reaches none of the years with rows (PAM under IPCA in 1974–1979)
  // the rows are there and the value is not. The sentence then names the convention, as the
  // note at the top of the screen does (ValueGapNote reads the same gap), never "sem dados".
  // A window of one year reads "O ano de 2021 não tem …", never "Nenhum ano de 2021" (nenhumAnoDe).
  const gap = metric === 'value' && window.valueGapFor ? window.valueGapFor(database) : null;
  const semValorNaConvencao = !!(gap && gap.years) && data.years.length > 0
    && data.years.every((y) => gap.years.includes(y));
  const quem = ready.length === 1 ? `de ${ready[0].label}` : 'dos territórios escolhidos';
  const fraseSemDado = semValorNaConvencao
    ? window.nenhumAnoDe(data.yearStart, data.yearEnd, 'tem valor nesta convenção.', 'não tem valor nesta convenção.')
    : window.nenhumAnoDe(data.yearStart, data.yearEnd, `tem dados ${quem}.`, `não tem dados ${quem}.`);
  // The index searches its base from the first year in the current currency (eraStart). Places
  // above zero whose years never meet: the sentence names them, since the places left out of the
  // search are in the legend too. No place above zero: said once every place is known, since a
  // place on its way may bring the year; the years that never meet stay so whatever arrives.
  // A sentence that needs two places to meet always has two: one place above zero is its own
  // base, so `comBase` here is empty or holds at least two.
  const fraseSemBase = !semBase ? null
    : window.nenhumAnoDe(eraStart != null ? eraStart : data.yearStart, data.yearEnd,
      'serve de base 100: ', 'não serve de base 100: ')
      + (comBase.length > 0
        ? `o índice precisa de um ano em que ${window.listaComE(comBase.map((it) => it.label))} estejam acima de zero ao mesmo tempo.`
        : 'o índice precisa de um ano acima de zero.');
  // The base year is the last: the note under the table says why, in the words of its cause.
  const porqueBaseNoFim = baseYear != null && baseYear === lastYear
    ? window.baseNoUltimoAno(lastYear, { inicio: firstYear, era: eraStart, nomes: comBase.map((it) => it.label) })
    : null;
  const fraseNoGrafico = todosSemDado ? fraseSemDado
    : semBase && (comBase.length > 0 || ready.length === items.length) ? fraseSemBase : null;

  const levels = new Set(items.map((it) => it.level));
  const mixedLevels = levels.size > 1;
  const inside = tc.containments(selection);

  // ── Pickers ─────────────────────────────────────────────────────────────────────────
  const [muniQuery, setMuniQuery] = useTCState('');
  // The IBGE mesh is the search list. Three states, each with its own words: a failed read
  // (the search cannot work, so it is disabled and says why), a pending one, and a list
  // that has no match for what was typed.
  const meshState = data.muniCapable && window.geoMeshState ? window.geoMeshState() : null;
  const mesh = meshState ? meshState.municipios : null;
  const meshError = (meshState && meshState.loadError) || null;
  const muniMatches = useTCMemo(() => {
    const q = muniQuery.trim().toLowerCase();
    if (!mesh || q.length < 3) return [];
    const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const nq = norm(q);
    return mesh.filter((m) => norm(m.cityName).includes(nq)).slice(0, 12);
  }, [muniQuery, mesh]);
  const atCap = selection.length >= MAX;
  const ufsSorted = (window.UF_DATA || []).slice().sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  const chipStyle = (t) => {
    const i = selection.findIndex((s) => s.level === t.level && String(s.code) === String(t.code));
    const c = TC_COLORS[i % TC_COLORS.length];
    return i >= 0 ? { background: c, borderColor: c, color: '#fff' } : null;
  };

  return (
    <>
      <div className="card subtle" style={{ marginBottom: 12 }}>
        <p className="caption" style={{ margin: 0 }}>
          Escolha até {MAX} territórios de qualquer nível, como uma região, um estado ou um
          município, e compare a evolução deles lado a lado. Os filtros de produto, período,
          moeda e correção valem aqui. O filtro de geografia do painel não vale, porque os
          lugares comparados são escolhidos nesta tela.
        </p>
      </div>

      {/* The município cube (a read of this view's own, from the analytical base) against
          the snapshot's month — the share column divides one by the other (v1.105.0). Only
          for value: a quantity has no price base. */}
      {metric === 'value' && window.PriceBaseSkewNote && (
        <window.PriceBaseSkewNote
          bases={data.priceBases}
          jaComparadas={data.comparedPriceBases}
          database={database}
          conventions={conventions || window.DEFAULT_CONVENTIONS} />
      )}

      <div className="card tc-picker">
        <window.SectionHeader
          overline={`Territórios · ${selection.length} de ${MAX}`}
          title="O que comparar"
          action={selection.length ? (
            <button type="button" className="btn-ghost" onClick={() => setSelection([])}>Limpar</button>
          ) : null}
        />
        <div className="tc-selected">
          {/* With no choice made, the selection is the default, picked from the UF grid: an
              empty one there means the grid is not here yet, or failed (v1.108.2) — not that
              the researcher chose nothing. */}
          {selection.length === 0 && !Array.isArray(state.items) && data.gridLoadError ? (
            <window.LoadErrorNote error={data.gridLoadError} />
          ) : selection.length === 0 && !Array.isArray(state.items) && data.gridLoading ? (
            <span className="caption">Carregando os estados para a comparação inicial…</span>
          ) : selection.length === 0 && (
            <span className="caption">Nenhum território escolhido. Adicione abaixo.</span>
          )}
          {items.map((it) => (
            <span key={it.key} className="tc-sel-chip" style={{ borderColor: it.color }}>
              <span className="pc-legend-dot" style={{ background: it.color }}></span>
              {it.label} <small className="tc-level">· {it.levelLabel}</small>
              <button type="button" className="tc-sel-remove" aria-label={`Remover ${it.label}`}
                      onClick={() => remove(it)}>×</button>
            </span>
          ))}
        </div>

        <div className="tc-add">
          <div className="tc-add-group">
            <span className="pp-selector-label">Regiões</span>
            <div className="pp-chips">
              {(window.REGIONS || []).map((r) => {
                const t = { level: 'regiao', code: r.id };
                const on = has(t);
                return (
                  <button key={r.id} type="button"
                          className={'pp-chip ' + (on ? 'on' : '') + (!on && atCap ? ' disabled' : '')}
                          style={chipStyle(t)}
                          onClick={() => (on ? remove(t) : add(t))}>
                    {r.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="tc-add-group">
            <label className="pp-selector-label" htmlFor="tc-uf">Estados</label>
            <select id="tc-uf" className="tc-select" value="" disabled={atCap}
                    onChange={(e) => { if (e.target.value) add({ level: 'uf', code: e.target.value }); }}>
              <option value="">{atCap ? `Máximo de ${MAX}` : 'Adicionar estado…'}</option>
              {ufsSorted.map((u) => (
                <option key={u.uf} value={u.uf} disabled={has({ level: 'uf', code: u.uf })}>
                  {u.name} ({u.uf})
                </option>
              ))}
            </select>
          </div>
          <div className="tc-add-group tc-add-muni">
            <label className="pp-selector-label" htmlFor="tc-muni">Municípios</label>
            {data.muniCapable ? (
              <>
                <input id="tc-muni" className="tc-input" type="search" value={muniQuery}
                       placeholder={atCap ? `Máximo de ${MAX}`
                         : meshError ? 'Lista de municípios indisponível'
                           : 'Buscar município (3 letras ou mais)…'}
                       disabled={atCap || !!meshError} onChange={(e) => setMuniQuery(e.target.value)} />
                {meshError && (
                  <span className="caption" role="alert">
                    Não foi possível carregar a lista de municípios do IBGE (falha de rede ou do
                    servidor). Recarregue a página para tentar de novo.
                  </span>
                )}
                {!meshError && !mesh && muniQuery.trim().length >= 3 && (
                  <span className="caption">Carregando a lista de municípios…</span>
                )}
                {muniMatches.length > 0 && (
                  <div className="tc-matches">
                    {muniMatches.map((m) => {
                      const t = { level: 'municipio', code: String(m.cityCode) };
                      return (
                        <button key={m.cityCode} type="button" className="pp-chip"
                                disabled={has(t)}
                                onClick={() => { add(t); setMuniQuery(''); }}>
                          {m.cityName} ({m.uf})
                        </button>
                      );
                    })}
                  </div>
                )}
                {muniQuery.trim().length >= 3 && mesh && muniMatches.length === 0 && (
                  <span className="caption">Nenhum município com esse nome.</span>
                )}
              </>
            ) : (
              <span className="caption">Este banco não tem dados por município.</span>
            )}
          </div>
        </div>
      </div>

      {selection.length > 0 && (
        <>
          <div className="card">
            <window.SectionHeader
              overline={mode === 'index'
                ? (baseYear ? `Índice · base 100 em ${baseYear}` : 'Índice · sem ano-base comum')
                : `${metricMeta.label} · ${tcUnit(metricMeta, conv)}`}
              title="Evolução lado a lado"
              action={(
                <div className="tc-controls">
                  <div className="seg" role="group" aria-label="Métrica">
                    {metricOptions.map((m) => (
                      <button key={m.id} type="button" className={'seg-opt ' + (m.id === metric ? 'on' : '')}
                              onClick={() => setState({ metric: m.id })}>{m.label}</button>
                    ))}
                  </div>
                  <div className="seg" role="group" aria-label="Escala">
                    <button type="button" className={'seg-opt ' + (mode === 'abs' ? 'on' : '')}
                            onClick={() => setState({ mode: 'abs' })}>Valores</button>
                    <button type="button" className={'seg-opt ' + (mode === 'index' ? 'on' : '')}
                            onClick={() => setState({ mode: 'index' })}>Índice (base 100)</button>
                  </div>
                </div>
              )}
            />
            <window.LoadErrorNote error={data.loadError} />
            {desenha && (
              <window.MultiLineChart series={series} valueKey="v" height={320} showLegend={false}
                                     label={mode === 'index' ? `índice (${baseYear}=100)` : tcUnit(metricMeta, conv)} />
            )}
            {fraseNoGrafico && (
              <p className="caption tc-no-chart" style={{ padding: '40px 4px', textAlign: 'center' }}>
                {fraseNoGrafico}
              </p>
            )}
            {!todosSemDado && (
              <div className="pc-legend">
                {items.map((it) => (
                  <span key={it.key} className="pc-legend-item">
                    <span className="pc-legend-dot" style={{ background: it.color }}></span>
                    {it.label}
                    {it.loading && <small className="caption"> · carregando…</small>}
                    {it.loadError && <small className="caption"> · não foi possível carregar</small>}
                    {it.unavailable && <small className="caption"> · sem dado por município neste banco</small>}
                    {semDado(it) && <small className="caption"> · sem dado no período</small>}
                    {zerado(it) && (
                      <small className="caption"> · nenhum ano acima de zero{eraStart != null ? ` desde ${eraStart}` : ''}</small>
                    )}
                    {semDadoNaEra(it) && <small className="caption"> · sem dado desde {eraStart}</small>}
                  </span>
                ))}
              </div>
            )}
            {zeroDaRegra && (
              <p className="caption tc-note">
                Um ano sem registro do território, entre o primeiro e o último ano em que os
                produtos escolhidos aparecem na fonte, conta como zero: a fonte registra toda
                operação.
              </p>
            )}
            {mixedLevels && mode === 'abs' && (
              <p className="caption tc-note">
                A comparação mistura níveis diferentes, e uma região é naturalmente muito maior
                que um município. Para comparar o ritmo de crescimento, use o índice (base 100).
              </p>
            )}
            {eraStart != null && (
              <p className="caption tc-note">
                Sem correção pela inflação, os anos antes de {eraStart} estão em outra moeda e não
                se comparam com os de hoje. Por isso o índice, a variação acumulada, o crescimento
                médio e a correlação partem de {eraStart}, o primeiro ano na moeda atual. Para
                medir o período inteiro, escolha uma correção em Convenções métricas.
              </p>
            )}
            {inside.map(({ inner, outer }) => (
              <p key={`${tc.keyOf(inner)}>${tc.keyOf(outer)}`} className="caption tc-note">
                {tc.labelOf(inner)} está dentro de {tc.labelOf(outer)}: a linha de{' '}
                {tc.labelOf(outer)} já inclui a de {tc.labelOf(inner)}.
              </p>
            ))}
            <window.CountRefusedNote groups={refusedCounts} database={database} marginTop={8} />
          </div>

          <div className="card">
            <window.SectionHeader
              overline={`Métricas comparativas · ${metricMeta.label}`}
              title="Tamanho, crescimento e peso no país"
            />
            <div className="pc-table-wrap">
              <table className="pc-table">
                <thead>
                  <tr>
                    <th>Território</th>
                    <th>Nível</th>
                    <th className="num">Em {lastYear ?? '—'}{partialLatest ? ' (parcial)' : ''}</th>
                    <th className="num">Variação acumulada{baseYear ? ` (desde ${baseYear})` : ''}</th>
                    <th className="num">Crescimento médio ao ano</th>
                    <th className="num">Participação no Brasil</th>
                  </tr>
                </thead>
                <tbody>
                  {ready.map((it) => (
                    <tr key={it.key}>
                      <td><span className="pc-row-dot" style={{ background: it.color }}></span>{it.label}</td>
                      <td>{it.levelLabel}</td>
                      <td className="num tnum">{tcFormat(metricMeta, it.vT, conv)}</td>
                      <td className="num tnum" style={{ color: window.deltaColor(it.accum) }}>{window.fmtSigned(it.accum, 0)}</td>
                      <td className="num tnum" style={{ color: window.deltaColor(it.cagr) }}>{window.fmtSigned(it.cagr, 1)}</td>
                      <td className="num tnum">{it.share == null ? '—' : `${it.share.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {partialLatest && (
              <p className="caption tc-note">
                <strong>{lastYear} (parcial):</strong> o ano mais recente cobre apenas{' '}
                {monthsLatest ? `${monthsLatest} ${monthsLatest === 1 ? 'mês' : 'meses'}` : 'parte do ano'}.
                O valor desse ano, a variação acumulada e o crescimento médio refletem esse ano
                parcial, conforme o período que você selecionou, então a comparação com os anos
                completos não é direta. A participação no Brasil não é afetada, porque todos os
                territórios cobrem os mesmos meses.
              </p>
            )}
            {/* The base year is the last, and the two growth columns have no second year to
                compare (v1.108.25). The note names the cause: one year in the window, one year
                in the current currency, or the first year the places are above zero together. */}
            {porqueBaseNoFim && (
              <p className="caption tc-note">
                <strong>{lastYear}</strong> {porqueBaseNoFim}: a variação acumulada e o crescimento
                médio ao ano medem a mudança entre dois anos, e não há um segundo ano para comparar.
              </p>
            )}
            {/* A place at zero in every year has a value and a share in its row, and no change to
                measure: the legend marks it, and this says what it costs. */}
            <window.CollapsingNameList
              titulo={`Nenhum ano acima de zero ${eraStart != null ? `desde ${eraStart}` : 'na janela'}`}
              itens={zerados.map((it) => it.label)}
              substantivo="territórios"
              regra={zerados.length === 1
                ? 'De zero a zero não há variação a medir, por isso ele fica fora do índice, da variação acumulada, do crescimento médio e da correlação.'
                : 'De zero a zero não há variação a medir, por isso eles ficam fora do índice, da variação acumulada, do crescimento médio e da correlação.'} />
          </div>

          <div className="card">
            <window.SectionHeader
              overline="Correlação · variação de um ano para o outro"
              title="Quão juntos esses territórios sobem e descem"
              action={<span className="caption">Pearson · −1 a +1</span>}
            />
            {ready.length < 2 ? (
              <p className="caption" style={{ padding: '20px 4px', textAlign: 'center' }}>
                Escolha ao menos 2 territórios para calcular a correlação.
              </p>
            ) : (
              <div className="pc-corr-wrap">
                <table className="pc-corr">
                  <thead>
                    <tr>
                      <th></th>
                      {ready.map((it) => (
                        <th key={it.key} title={it.label}>
                          <span className="pc-corr-dot" style={{ background: it.color }}></span>
                          {it.level === 'municipio' ? it.label.split(' (')[0] : it.code}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ready.map((row, i) => (
                      <tr key={row.key}>
                        <th title={row.label}>
                          <span className="pc-corr-dot" style={{ background: row.color }}></span>
                          {row.label}
                        </th>
                        {ready.map((col, j) => {
                          const r = corr[i][j];
                          return (
                            <td key={col.key} className="tnum"
                                style={{ background: i === j ? 'var(--bg-surface-2)' : window.corrColor(r),
                                         color: Number.isFinite(r) && Math.abs(r) > 0.6 ? '#fff' : 'var(--fg-1)' }}>
                              {i === j || !Number.isFinite(r) ? '—' : r.toFixed(2).replace('.', ',')}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="caption pc-corr-note">
                  Verde: territórios que sobem e descem juntos. Vermelho: movimentos opostos.
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}

window.ViewTerritoryCompare = ViewTerritoryCompare;
