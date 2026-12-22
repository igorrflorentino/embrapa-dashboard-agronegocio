// ViewProductCompare — compare 2–4 commodities side by side.
// Normalized series (base 100), accumulated change, CAGR, and pairwise
// correlation. Honours active filters (selectable products limited to
// the basket) and conventions (currency for the absolute table column).

// window.recorteNaoSeAplica — imported for real, so the view's tests load it on their own.
import './RecorteNote.jsx';
// window.CollapsingNameList — names the products with no value, or none above zero, in the window.
import './CollapsingNameList.jsx';

const { useState: usePCState } = React;

function ViewProductCompare({ summary, conventions, database }) {
  const conv     = conventions || window.DEFAULT_CONVENTIONS;

  const filtered  = window.applyFilters(summary || {}, database);
  const available = filtered.selectedProducts.filter(c => filtered.allProductTS[c]);

  const COLORS = ['var(--viz-1)', 'var(--viz-3)', 'var(--viz-5)', 'var(--viz-7)'];
  const MAX = 4;

  // Default: the 3 largest by their series' last point, COMEX's rule zero counting; ties by the
  // latest point with a row (window.openingOrder)
  const defaultSel = window.openingOrder(available, filtered.allProductTS).slice(0, 3);
  const [sel, setSel] = usePCState(defaultSel);

  // Keep selection valid against the current basket
  const active = sel.filter(c => available.includes(c)).slice(0, MAX);
  const activeSel = active.length ? active : defaultSel;

  const toggle = (c) => {
    setSel(prev => {
      const cur = prev.filter(x => available.includes(x));
      if (cur.includes(c)) return cur.filter(x => x !== c);
      if (cur.length >= MAX) return cur; // cap at 4
      return [...cur, c];
    });
  };

  // The per-product series go no finer than a whole UF: a sub-UF recorte cannot apply here,
  // and the screen says so in every state of it (v1.108.2).
  const recorteNota = window.recorteNaoSeAplica(filtered,
    'as séries por produto existem por UF inteira, não por município.');
  // Under a UF subset the series are the selected UFs' (v1.108.3). While that read is on its
  // way, or after it failed, there is nothing to compare — the national series would be
  // Brazil's under the UF chip — and the screen says which instead of drawing empty charts.
  const porUf = window.seriesPorUf(filtered);
  if (porUf && porUf.estado !== 'nacional') {
    return (
      <>
        <window.NotApplicableNote note={{ recorte: recorteNota }} />
        <window.SeriesPorUfNote filtered={filtered} />
      </>
    );
  }

  const yearStart = filtered.yearStart, yearEnd = filtered.yearEnd;

  // Build per-product windows + metrics. A STOCK (herd) has no value → normalize and
  // rank on headcount (q); flows on value (v). Indexing (base 100) keeps the two
  // comparable as GROWTH even when the absolute magnitudes are not.
  const items = activeSel.map((code, i) => {
    const prod = filtered.products.find(p => p.code === code);
    const win = filtered.allProductTS[code].filter(d => d.y >= yearStart && d.y <= yearEnd);
    // What a measure IS comes from the data — measure_kind, sent only by PPM, 'stock' only
    // for the herd —, never from a missing value. Until v1.108.18 a flow with no value in the
    // window was taken for a stock too: soybean in 1974–1979 under IPCA was indexed on its
    // tonnage under the title "Evolução relativa do efetivo (cabeças)", and the table said
    // the selection mixed stock and flow.
    const isStock = prod.measure_kind === 'stock';
    const mkey = isStock ? 'q' : 'v';
    // A flow with NO value in the window stays a flow, and has nothing to index: it leaves
    // the chart, the base year and the correlation (which would otherwise go blank for every
    // product — commonBaseYear needs a value in EACH series), keeps '—' in the table, and is
    // named under the chart.
    const semValor = !isStock && !win.some(d => Number.isFinite(d.v));
    // No `|| 0`: the ABSENCE of a measure has to survive until fmtSigned/formatValue, which
    // already render it as '—'. Zeroing here was what made the table claim "R$ 0" and
    // "+0%" for a year the chosen convention does not cover.
    // The point of the window's LAST year, which the table's "Magnitude (<yearEnd>)" names and
    // the change runs to. A series has a point only for a year with a row, and the window's last
    // point stood in for the last year: COMEX's 08052000, retired when the NCM split it in 2017,
    // read its 2016 exports under "Magnitude (2024)", and Roraima's soja read 1992's R$ 0 under
    // "Magnitude (1993)", a year with no row. No row in the last year: no magnitude, no change.
    const pT = win.find(d => d.y === yearEnd) || null;
    return {
      code, prod, win, isStock, mkey, semValor,
      color: COLORS[i % COLORS.length],
      pT, mT: pT ? pT[mkey] : null,
      vT: pT ? pT.v : null,
      qT: pT ? pT.q : null,
    };
  });

  // The display label, disambiguated ONCE and reused in the three places that show it
  // (legend, metrics table, series name). Choosing BOTH halves of the same product
  // is possible — the basket selector shows the codes —, and without this the three surfaces
  // would show "Carvão vegetal" twice, without saying which is which. The correlation matrix
  // right below already showed the CODE and so never had the problem.
  const rotulos = window.labelProductRows(items.map((it) => it.prod), database);
  items.forEach((it, i) => { it.label = rotulos[i].name; });

  // Normalized series (base 100) — on each product's own measure, so a value-less herd
  // traces real growth instead of a flat-zero line. The base year is the first year in which
  // ALL the drawn series have a measure (window.commonBaseYear), not `yearStart` blindly: when
  // the chosen convention does not reach the start of the window (IPCA only covers PAM since
  // 1980), indexing by yearStart flattened ALL the series to zero.
  //
  // In nominal R$ values, a window that crosses a currency reform compares different
  // currencies: with the screen open on the default (no correction), PEVS showed
  // "Madeira em tora +1.114.347.836.054% desde 1986, CAGR +83,8%", a ratio between
  // cruzados and reais. The VALUE series start from the first year of the current currency
  // (window.currentEraStart) and the screen says why; the headcount ones have no currency and stay
  // whole, but the base year is common, so it follows the cut when there is a value.
  //
  // The products with their measure somewhere in the window: the era cut starts from them.
  const comMedida = items.filter(it => !it.semValor);
  const semValorNomes = items.filter(it => it.semValor).map(it => it.label);
  const eraBreaks = window.valueEraBreaksFor ? window.valueEraBreaksFor(database) : [];
  const eraStart = comMedida.some(it => it.mkey === 'v')
    ? window.currentEraStart(yearStart, yearEnd, eraBreaks) : null;
  const inEra = (pts) => (eraStart == null ? pts : pts.filter(d => d.y >= eraStart));
  const normPontos = items.map(it => {
    const pts = it.win.map(d => ({ y: d.y, v: d[it.mkey] }));
    return it.mkey === 'v' ? inEra(pts) : pts;
  });
  // A product whose figures are all at zero where the base is searched (zeros, or zeros and gaps)
  // has no base of its own: from zero to zero there is no index, no change, no CAGR and no
  // correlation. Measured on prod, 2015–2024: Pinheiro brasileiro (madeira em tora), PEVS, R$ 0 in
  // every year with a quantity in each; codornas × AP, PPM, 0 heads. Like a product with no value,
  // it leaves the chart and the base search and is named under the chart: kept in, it left every
  // other product without its index, its accumulated change and its CAGR.
  //
  // A value product with figures in the window and none from the currency cut on has no base
  // either: Roraima's soja and milho, 1985–1993, have no row in 1993, the one year of the
  // cruzeiro real in that window. Kept in the search with no year to offer, they left every
  // product without a base. Out of the chart, the base and the correlation, named under the chart.
  items.forEach((it, i) => {
    it.semValorNaEra = !it.semValor && eraStart != null && it.mkey === 'v'
      && !normPontos[i].some(d => Number.isFinite(d.v));
    it.zerado = !it.semValor && normPontos[i].some(d => Number.isFinite(d.v))
      && !normPontos[i].some(d => d.v > 0);
  });
  const zeradoNomes = items.filter(it => it.zerado).map(it => it.label);
  const semValorNaEraNomes = items.filter(it => it.semValorNaEra).map(it => it.label);
  // Out of the chart, the base search and the correlation, each named under the chart.
  const fora = (it) => it.semValor || it.zerado || it.semValorNaEra;
  // The products the chart draws: every one with a year above zero where the base is searched.
  const desenhados = items.filter(it => !fora(it));
  const baseYear = window.commonBaseYear(normPontos.filter((_, i) => !fora(items[i])));
  // Products above zero whose years never meet have no common base. COMEX, export (measured on
  // prod): 08052000 has value until 2016 and 08052100 from 2017 on, when the NCM split the code.
  // The chart drew its axes around nothing; a sentence takes its place, and the legend stays, as
  // the list the sentence speaks of.
  const semAnoComum = desenhados.length > 0 && baseYear == null;
  const inicioBase = eraStart != null ? eraStart : yearStart;
  const fraseSemAnoComum = window.nenhumAnoDe(inicioBase, yearEnd, 'serve de base 100: ', 'não serve de base 100: ')
    + 'o índice precisa de um ano em que todos os produtos da legenda estejam acima de zero ao mesmo tempo.';
  const normSeries = items.flatMap((it, i) => (fora(it) ? [] : [{
    name: it.label,
    color: it.color,
    data: window.indexTo100(normPontos[i], baseYear),
  }]));

  // The table measures from the SAME base year as the chart. Measuring from `win[0]` while the
  // chart indexes at `baseYear` produced the contradiction of a chart showing abacaxi
  // at 995 (base 1980 = 100) with a "—" in the "Variação acumulada" column right below: the
  // refusal was true for 1974 and irrelevant to what was drawn.
  items.forEach((it, i) => {
    const p0 = normPontos[i].find(d => d.y === baseYear) || null;
    it.p0 = p0;
    it.m0 = p0 ? p0.v : null;
    // The span from the base year to the last: 0 when they are one year, and then neither
    // column has a number (the `|| 1` that stood here read "+0%" and "CAGR +0,0%", v1.108.25).
    const anos = it.pT && p0 ? it.pT.y - p0.y : 0;
    it.accum = window.accumPct(it.m0, it.mT, anos);
    it.cagr = window.cagrPct(it.m0, it.mT, anos);
  });

  // The latest year may be incomplete (COMEX in September covers 8 months) and the table
  // treated it as a full year. Same rule as Visão geral (window.anoParcial): magnitude,
  // change and CAGR follow the chosen window, and the screen marks the year and says why.
  const parcial = window.anoParcial(database, yearEnd);
  // The base year is the last one: the two growth columns have no second year to compare, and
  // the table says why they are blank, in the words of the cause (window.baseNoUltimoAno).
  const porqueBaseNoFim = baseYear != null && baseYear === yearEnd
    ? window.baseNoUltimoAno(baseYear, { inicio: yearStart, era: eraStart, nomes: desenhados.map(it => it.label) })
    : null;

  // Pairwise Pearson correlation on YoY growth, aligned BY YEAR (not array index): a
  // product with an internal year gap would otherwise correlate mismatched years.
  // Correlate on headcount for an all-herd basket, on value otherwise. A product with no
  // value in the window has no value growth to correlate: its cells are '—', never its
  // tonnage correlated in the value's place. Nor does a product at zero: once it leaves the
  // chart, two herds may be all that is drawn, and the key turns to heads.
  const corrKey = desenhados.every(it => it.isStock) ? 'q' : 'v';
  // In the VALUE correlation, growth that crosses a currency reform measures the currency swap,
  // not production: the same era as the chart applies here.
  const corrWin = (it) => (corrKey === 'v' ? inEra(it.win) : it.win);
  const corrMatrix = items.map(a => items.map(b => (fora(a) || fora(b)
    ? null : window.pearsonByYear(corrWin(a), corrWin(b), corrKey))));
  const corrColor = window.corrColor;

  // Indexing makes mixed families / stock+flow comparable as growth, but their ABSOLUTE
  // magnitudes are not — flag that honestly above the table.
  const mixedBasis = new Set(items.map(it => it.prod.family)).size > 1
    || new Set(items.map(it => it.isStock)).size > 1;
  // The normalized series indexes value for flows, but headcount for an all-herd basket —
  // so label it honestly instead of hardcoding "do valor". Over what the chart DRAWS.
  const allStock = desenhados.length > 0 && desenhados.every(it => it.isStock);
  const indexBasis = allStock ? 'do efetivo (cabeças)' : 'do valor';

  return (
    <>
      <window.NotApplicableNote note={{ recorte: recorteNota }} />
      {/* A banco with no per-UF series draws the national ones under a UF subset: said here. */}
      <window.SeriesPorUfNote filtered={filtered} />

      {/* Selector */}
      <div className="pp-selector">
        <span className="pp-selector-label">Comparar produtos <small className="pc-cap">(até {MAX})</small></span>
        <div className="pp-chips">
          {available.map(c => {
            const p = filtered.products.find(x => x.code === c);
            const on = activeSel.includes(c);
            const idx = activeSel.indexOf(c);
            const atCap = !on && activeSel.length >= MAX;
            return (
              <button key={c}
                      className={'pp-chip ' + (on ? 'on' : '') + (atCap ? ' disabled' : '')}
                      onClick={() => !atCap && toggle(c)}
                      style={on ? { background: COLORS[idx % COLORS.length], borderColor: COLORS[idx % COLORS.length], color: '#fff' } : null}
                      title={atCap ? `Máximo de ${MAX} produtos` : p.name}>
                <span className={'pp-chip-fam ' + p.family}></span>
                {p.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Normalized series */}
      <div className="card">
        <window.SectionHeader
          overline={baseYear
            ? `Séries normalizadas · base 100 em ${baseYear}`
            : 'Séries normalizadas · sem ano-base comum'}
          title={`Evolução relativa ${indexBasis}`}
          action={<span className="caption">{items.length} {items.length === 1 ? 'produto' : 'produtos'}</span>}
        />
        {/* With no product to draw, no empty axes: the note below names them and says why. */}
        {desenhados.length > 0 && (
          <>
            {semAnoComum ? (
              <p className="caption pc-no-chart" style={{ padding: '40px 4px', textAlign: 'center' }}>{fraseSemAnoComum}</p>
            ) : (
              <window.MultiLineChart series={normSeries} label={`índice (${baseYear}=100)`} valueKey="v" height={300} showLegend={false} />
            )}
            <div className="pc-legend">
              {desenhados.map(it => (
                <span key={it.code} className="pc-legend-item">
                  <span className="pc-legend-dot" style={{ background: it.color }}></span>
                  {it.label}
                </span>
              ))}
            </div>
          </>
        )}
        {/* The products left out of the chart, by name. The reason the convention has no value
            in those years (an index that does not reach them, and which one does) is the note at
            the top of the screen (ValueGapNote, MainScreen); this one says WHO and what it costs. */}
        <window.CollapsingNameList
          titulo="Sem valor nesta convenção"
          itens={semValorNomes}
          substantivo="produtos"
          regra={semValorNomes.length === 1
            ? 'Nenhum ano da janela selecionada tem valor nesta convenção para ele, por isso fica fora do índice, da variação acumulada, do crescimento médio e da correlação, que medem o valor.'
            : 'Nenhum ano da janela selecionada tem valor nesta convenção para eles, por isso ficam fora do índice, da variação acumulada, do crescimento médio e da correlação, que medem o valor.'} />
        {/* The products at zero in every year where the base is searched: out of the chart too. */}
        <window.CollapsingNameList
          titulo={`Nenhum ano acima de zero ${eraStart != null ? `desde ${eraStart}` : 'na janela'}`}
          itens={zeradoNomes}
          substantivo="produtos"
          regra={zeradoNomes.length === 1
            ? 'De zero a zero não há variação a medir, por isso ele fica fora do índice, da variação acumulada, do crescimento médio e da correlação.'
            : 'De zero a zero não há variação a medir, por isso eles ficam fora do índice, da variação acumulada, do crescimento médio e da correlação.'} />
        {/* The value products with nothing from the currency cut on: out of the chart too. */}
        {semValorNaEraNomes.length > 0 && (
          <window.CollapsingNameList
            titulo={`Sem valor desde ${eraStart}`}
            itens={semValorNaEraNomes}
            substantivo="produtos"
            regra={semValorNaEraNomes.length === 1
              ? `${window.nenhumAnoDe(eraStart, yearEnd, 'tem valor para ele', 'não tem valor para ele')}, por isso fica fora do índice, da variação acumulada, do crescimento médio e da correlação, que partem de ${eraStart}.`
              : `${window.nenhumAnoDe(eraStart, yearEnd, 'tem valor para eles', 'não tem valor para eles')}, por isso ficam fora do índice, da variação acumulada, do crescimento médio e da correlação, que partem de ${eraStart}.`} />
        )}
        {eraStart != null && (
          <p className="caption" style={{ margin: '8px 2px 0' }}>
            Sem correção pela inflação, os anos antes de {eraStart} estão em outra moeda e não se
            comparam com os de hoje. Por isso o índice, a variação acumulada, o crescimento médio
            e a correlação do valor partem de {eraStart}, o primeiro ano na moeda atual. Para
            medir o período inteiro, escolha uma correção em Convenções métricas.
          </p>
        )}
      </div>

      {/* Metrics table */}
      <div className="card">
        <window.SectionHeader
          overline={`Métricas comparativas · ${yearStart}–${yearEnd}`}
          title="Crescimento e magnitude"
        />
        {mixedBasis && (
          <p className="caption" style={{ margin: '0 2px 8px' }}>
            ⓘ A seleção mistura famílias ou estoque/fluxo: as séries são indexadas (base 100) e
            comparáveis como crescimento, mas as magnitudes absolutas (coluna ao lado) não são.
          </p>
        )}
        <div className="pc-table-wrap">
          <table className="pc-table">
            <thead>
              <tr>
                <th>Produto</th>
                <th className="num">Magnitude ({yearEnd}{parcial ? ', parcial' : ''})</th>
                <th className="num">Variação acumulada{baseYear ? ` (desde ${baseYear})` : ''}</th>
                <th className="num">Crescimento médio ao ano</th>
                <th className="num">Família</th>
              </tr>
            </thead>
            <tbody>
              {items.map(it => (
                <tr key={it.code}>
                  <td>
                    <span className="pc-row-dot" style={{ background: it.color }}></span>
                    {it.label}
                  </td>
                  {/* A herd is measured on its headcount, in its own unit (cabeças): formatCountQty
                      with no unit put "un" beside every herd. A flow is measured on its value, and
                      one with no value in the window reads '—' — never its tonnage in its place. */}
                  <td className="num tnum">{it.isStock ? window.formatProductQty(it.prod, it.qT, conv) : window.formatValue(window.scalePresent(it.vT, 1e6), conv)}</td>
                  {/* `null >= 0` is true in JS: without the absence test, a '—' came out
                      painted green, as if it were growth. */}
                  <td className="num tnum" style={{ color: window.deltaColor(it.accum) }}>
                    {window.fmtSigned(it.accum, 0)}
                  </td>
                  <td className="num tnum" style={{ color: window.deltaColor(it.cagr) }}>
                    {window.fmtSigned(it.cagr, 1)}
                  </td>
                  {/* UN Comtrade's 'desconhecida' (a code whose rows publish no unit, 440335)
                      is not in the registry: the lookup threw and took the whole perspective. */}
                  <td className="num">{window.UNIT_FAMILIES[it.prod.family]?.label ?? 'não identificada'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {parcial && (
          <p className="caption" style={{ margin: '8px 2px 0' }}>
            <strong>{parcial.ano} (parcial):</strong> o ano mais recente cobre apenas{' '}
            {parcial.meses ? `${parcial.meses} ${parcial.meses === 1 ? 'mês' : 'meses'}` : 'parte do ano'}.
            A magnitude desse ano, a variação acumulada e o crescimento médio refletem esse ano
            parcial, conforme o período que você selecionou, então a comparação com os anos
            completos não é direta.
          </p>
        )}
        {porqueBaseNoFim && (
          <p className="caption" style={{ margin: '8px 2px 0' }}>
            <strong>{baseYear}</strong> {porqueBaseNoFim}: a variação acumulada e o crescimento
            médio ao ano medem a mudança entre dois anos, e não há um segundo ano para comparar.
          </p>
        )}
      </div>

      {/* Correlation matrix */}
      <div className="card">
        <window.SectionHeader
          overline="Correlação cruzada · variação interanual"
          title="Quão sincronizadas são as trajetórias"
          action={<span className="caption">Pearson · −1 a +1</span>}
        />
        {items.length < 2 ? (
          <p className="caption" style={{ padding: '20px 4px', textAlign: 'center' }}>
            Selecione ao menos 2 produtos para calcular correlação.
          </p>
        ) : (
          <div className="pc-corr-wrap">
            <table className="pc-corr">
              <thead>
                <tr>
                  <th></th>
                  {items.map(it => (
                    <th key={it.code} title={it.prod.name}>
                      <span className="pc-corr-dot" style={{ background: it.color }}></span>
                      {it.prod.code}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((rowIt, i) => (
                  <tr key={rowIt.code}>
                    <th title={rowIt.prod.name}>
                      <span className="pc-corr-dot" style={{ background: rowIt.color }}></span>
                      {rowIt.prod.name}
                    </th>
                    {items.map((colIt, j) => {
                      const r = corrMatrix[i][j];
                      return (
                        <td key={colIt.code}
                            className="tnum"
                            style={{ background: i === j ? 'var(--bg-surface-2)' : corrColor(r), color: Number.isFinite(r) && Math.abs(r) > 0.6 ? '#fff' : 'var(--fg-1)' }}>
                          {/* `r` is null when there is no base to correlate. Measured on
                              screen with the window at 2023–2024: the whole PEVS matrix
                              showed "0,00" between madeira, carvão and lenha — perfect
                              decorrelation, with two decimal places, over ONE growth pair. */}
                          {i === j || !Number.isFinite(r) ? '—' : r.toFixed(2).replace('.', ',')}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="caption pc-corr-note">
              Verde: trajetórias que sobem e descem juntas. Vermelho: movimentos opostos.
            </p>
          </div>
        )}
      </div>
    </>
  );
}

window.ViewProductCompare = ViewProductCompare;
