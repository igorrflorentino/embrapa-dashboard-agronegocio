// ViewRebanho — the livestock HERD perspective (PPM 'herd' capability).
//
// The efetivo dos rebanhos is a STOCK in cabeças (head counted at year-end): it has
// NO monetary value and is NOT additive across species (a head of cattle and a head
// of poultry are not comparable). So this view is cabeças-only — composition, the
// 50-year per-species evolution, and a per-UF map of the focused species — with the
// value/price machinery of the production views deliberately absent. The herd is
// ~⅔ of PPM's Gold rows yet was invisible until the `q_count` quantity track landed;
// this is its home.

// window.recorteNaoSeAplica — imported for real, so the view's tests load it on their own.
import './RecorteNote.jsx';
// window.countGroups / countProductUnit / CountRefusedNote — the herd is named by what it
// counts (cabeças), never by the convention's bare 'un'.
import './countUnits.js';
import './CountUnitNotes.jsx';

const { useState: useRbState, useEffect: useRbEffect } = React;

function ViewRebanho({ summary, conventions, database }) {
  const conv     = conventions || window.DEFAULT_CONVENTIONS;
  const filtered = window.applyFilters(summary || {}, database);

  // Herd = the STOCK products of the SELECTION (measure_kind='stock', count family). Animal-
  // product flows (eggs, milk) share the count/volume families but belong to the value views —
  // the measure_kind discriminator is exactly what separates them. The selection is the basket
  // within the screen's origin (applyFilters' selectedProducts), which the Visão geral, the Perfil
  // do produto and the Concentração read too.
  // Until v1.108.30 this read `filtered.products`, the whole banco: with a basket of galináceos
  // and bubalinos the chip said "Produtos 2 de 14" and the screen drew the eight species of the
  // PPM, in the count, the chips, the donut and the lines. The banco's order is kept, so the
  // chips read in the order of the product list whatever order the basket was built in.
  const naSelecao = new Set((filtered.selectedProducts || []).map(String));
  const herdCodes = filtered.products
    .filter(p => p.measure_kind === 'stock' && naSelecao.has(String(p.code)))
    .map(p => p.code);
  // WITH A POINT IN THE WINDOW, not merely present in the banco: the "Espécies no efetivo" card
  // carries the period in its subtitle, so counting species that have no data in it names one
  // thing and counts another. Measured on screen on 2026-09-08 with the window at 1950–1960 (outside
  // PPM's coverage): "Espécies no efetivo = 8 · 1950–1960".
  const available = herdCodes.filter(
    c => (filtered.allProductTS[c] || []).some(
      d => d.y >= filtered.yearStart && d.y <= filtered.yearEnd),
  );

  const yearStart = filtered.yearStart, yearEnd = filtered.yearEnd;
  const periodo = yearStart === yearEnd ? String(yearStart) : `${yearStart}–${yearEnd}`;
  const qtyMul = window.countQtyMul(conv);
  const PALETTE = ['var(--viz-1)', 'var(--viz-2)', 'var(--viz-3)', 'var(--viz-4)',
                   'var(--viz-5)', 'var(--viz-6)', 'var(--viz-7)', 'var(--viz-9)'];
  const hasGeo = filtered.ufDataFull.length > 0;

  // Focused species (drives the KPIs + the per-UF map) — default = largest by latest
  // headcount. Hooks sit ABOVE the early return so their order is stable (Rules of Hooks).
  const defaultCode = available
    // `?? null`: an absent headcount sorts as 0 here, and only decides which species opens.
    .map(c => ({ c, q: filtered.allProductTS[c].slice(-1)[0]?.q ?? null }))
    .sort((a, b) => b.q - a.q)[0]?.c || null;
  const [focus, setFocus] = useRbState(defaultCode);
  const activeFocus = (focus && available.includes(focus)) ? focus : defaultCode;

  // REAL per-UF headcount for the focused species (Gold product×UF via /api/product-uf,
  // which now carries q_count). A value-less stock would rank all-zero by `value`.
  // Stable primitive for the fetch effect's deps: the states ARRAY is a new
  // identity every render, so depending on it directly would refetch forever.
  // `null` (no UF filter) is kept distinct from '' (explicitly none selected) —
  // the same null-vs-empty contract the other producers honour.
  const ufScopeKey = summary?.states == null ? null : summary.states.join(',');
  const [ufRank, setUfRank] = useRbState({ rows: null, year: null, loading: true });
  useRbEffect(() => {
    if (!activeFocus || !hasGeo) return undefined;
    let alive = true;
    setUfRank({ rows: null, year: null, loading: true });
    const qs = new URLSearchParams({
      banco: database, code: activeFocus, currency: conv.currency, correction: conv.correction,
    });
    if (summary?.startDate) qs.set('startDate', summary.startDate);
    if (summary?.endDate) qs.set('endDate', summary.endDate);
    // The UF filter reaches this reader now. Without it the ranking/map showed all 27
    // states while the rest of the screen was narrowed to the researcher's selection.
    // Read from ufScopeKey (not summary.states) so the effect depends ONLY on the
    // stable primitive that is in its deps array.
    if (ufScopeKey != null) qs.set('states', ufScopeKey);
    fetch(`/api/product-uf?${qs}`)
      // Distinguish a LOAD FAILURE from a legitimately empty ranking (else "Sem dados por UF
      // para esta espécie" would read as a false claim when the fetch merely failed).
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      // `year` is the one year the map draws (the latest of the period with data for the
      // species), never the period: the card names it (v1.108.25).
      .then(d => {
        if (alive) {
          setUfRank({
            rows: (d && d.uf) || [], year: Number.isFinite(d && d.year) ? d.year : null,
            loading: false, error: false,
          });
        }
      })
      .catch(() => { if (alive) setUfRank({ rows: null, year: null, loading: false, error: true }); });
    return () => { alive = false; };
    // `states` joined, not the array: a fresh array identity every render would
    // refetch on every render, while omitting it entirely would never refetch when
    // the researcher changes the UF filter — the map would keep the old scope.
  }, [database, activeFocus, hasGeo, conv.currency, conv.correction, summary?.startDate, summary?.endDate, ufScopeKey]);

  // The species series and the map go no finer than a whole UF: a sub-UF recorte cannot apply
  // here, and the screen says so in every state of it (v1.108.2).
  const recorteNota = window.recorteNaoSeAplica(filtered,
    'o efetivo de cada espécie existe aqui por UF inteira, não por município.');
  // Under a UF subset the species series are the selected UFs' (v1.108.3). While that read is
  // on its way, or after it failed, there is no herd to show — the national one would be
  // Brazil's under the UF chip — and the screen says which, never "nenhum rebanho".
  const porUf = window.seriesPorUf(filtered);
  if (porUf && porUf.estado !== 'nacional') {
    return (
      <>
        <window.NotApplicableNote note={{ recorte: recorteNota }} />
        <window.SeriesPorUfNote filtered={filtered} />
      </>
    );
  }
  // Whose herd the series are: the selected UFs' once their own series are here, Brazil's
  // otherwise. The title said "Rebanho brasileiro" whatever the filter.
  const escopoUf = (() => {
    if (!filtered.productUfRequested || filtered.productUfUnavailable) return null;
    const ufs = (summary && summary.states) || [];
    if (ufs.length !== 1) return `${ufs.length} UFs`;
    const uf = (window.UF_DATA || []).find((u) => u.uf === ufs[0]);
    return uf ? uf.name : ufs[0];
  })();

  if (!available.length) {
    // Each reason with its own sentence (v1.108.30), now that the selection decides the herd.
    // An empty selection is said as the Visão geral says it. Herd species with no point in the
    // window ask for another period, not other products: they shared the sentence below, which
    // told a researcher whose selection held every species, under a window outside the survey
    // (1950–1960), to include species. The years the source records them are named, unless the
    // window falls in a gap between those years, where naming them would read as covering it.
    // Under a UF subset they are the UFs' years, and the sentence says so; an empty UF selection
    // is said like an empty basket, since "nas UFs escolhidas" would name UFs nobody chose.
    const ufsEscolhidas = (summary && summary.states) || [];
    const ondeUf = !escopoUf ? '' : ufsEscolhidas.length === 1 ? ' na UF escolhida' : ' nas UFs escolhidas';
    const anos = herdCodes.flatMap(c => (filtered.allProductTS[c] || [])
      .filter(d => Number.isFinite(d.q)).map(d => d.y));
    const y0 = anos.length ? Math.min(...anos) : null;
    const y1 = anos.length ? Math.max(...anos) : null;
    const cobertura = y0 != null && (yearEnd < y0 || yearStart > y1)
      ? ` A fonte registra o efetivo ${herdCodes.length === 1 ? 'dessa espécie' : 'dessas espécies'}${ondeUf} `
        + (y0 === y1 ? `em ${window.rotuloDoAno(database, y1)}.`
          : `de ${y0} a ${window.rotuloDoAno(database, y1)}.`)
      : '';
    return (
      <window.EmptyCard>
        {!naSelecao.size ? 'Nenhum produto selecionado nos filtros.'
          : !herdCodes.length
            ? 'Nenhum rebanho (estoque) na seleção atual. Ajuste os filtros para incluir espécies do efetivo dos rebanhos.'
          : escopoUf && !ufsEscolhidas.length ? 'Nenhuma UF selecionada nos filtros.'
          : `Nenhum rebanho da seleção tem dado${ondeUf} em ${periodo}.${cobertura}`}
      </window.EmptyCard>
    );
  }

  // What the counts are named by (countUnits.js), never the convention's bare 'un' or 'cab'.
  // The composition and the evolution put every species on ONE unit, so they take the herd's
  // group: heads of different species are one unit, cabeças. A species whose unit is not
  // recognised would make that shared unit a claim about something it may not count, so the
  // group is refused and named instead (CountRefusedNote), as every other count total is.
  // The focused species' cards and map are its own, and name its own unit.
  const herdGroup = window.countGroups(filtered.products, available)
    .find(g => g.total === 'stock') || null;
  const herdUnit = herdGroup && !herdGroup.mixed ? window.countGroupUnit(herdGroup, conv) : null;

  // The species with a herd in the window (v1.108.24). PPM publishes a zeroed row for every
  // município, so a species can have points in the window and no head in any of them:
  // codornas × AP, 2015–2024, was one of "Espécies no efetivo: 8". peakOf's reason sorts the
  // rest, every figure at zero or no figure at all, and the card names them. The chips still
  // offer every species of the selection: a selector lists what the basket holds, as the map
  // draws every UF.
  const nameOf = (c) => filtered.products.find(x => x.code === c).name;
  const herdWhy = Object.fromEntries(available.map(c => [c, window.peakOf(
    filtered.allProductTS[c].filter(d => d.y >= yearStart && d.y <= yearEnd), (d) => d.q).why]));
  const withHerd = available.filter(c => herdWhy[c] == null);
  const speciesOut = [
    ['sem cabeças', 'nenhum ano acima de zero'],
    ['sem dado', 'sem dados na janela'],
  ]
    .map(([label, why]) => [label, available.filter(c => herdWhy[c] === why).map(nameOf)])
    .filter(([, names]) => names.length)
    .map(([label, names]) => `${label}: ${names.join(', ')}`);

  // Latest-year composition: each species' headcount share. A cross-species comparison
  // shown ONLY as relative composition (the caveat note makes the non-additivity explicit).
  // ONE year for the composition (v1.108.25): the latest of the window in which a species has a
  // point (every species in `available` has one, so there always is a year here). Each species
  // took its own last point up to the window's end, under a card labelled with that END: a
  // window past the survey's latest year named a year with no herd, and a species whose series
  // stops earlier entered with an older year beside the others.
  const compYear = available.reduce((ano, c) => filtered.allProductTS[c]
    .filter(d => d.y >= yearStart && d.y <= yearEnd)
    .reduce((a, d) => (a == null || d.y > a ? d.y : a), ano), null);
  const latestByCode = {};
  available.forEach(c => {
    latestByCode[c] = compYear == null ? null
      : (filtered.allProductTS[c].find(d => d.y === compYear) || null);
  });
  const compAno = window.rotuloDoAno(database, compYear);
  // Likewise: a herd that is all zero is not "0% de cada espécie", it is an absence of composition.
  // scalePresent: a species with no headcount in the latest year adds nothing to the total and
  // has no share, rather than a counted zero.
  const totalLatest = window.sumPresent(
    available.map(c => window.scalePresent(latestByCode[c]?.q, qtyMul)));
  // Colour by the species' place in `available`, before any filter, so a species keeps the
  // colour of its line in the evolution chart beside the donut.
  const compAll = available.map((c, i) => {
    const q = window.scalePresent(latestByCode[c]?.q, qtyMul);
    return { name: nameOf(c), color: PALETTE[i % PALETTE.length],
             share: window.ratioPresent(q, totalLatest), q };
  });
  // A slice is a species with heads in the latest year (v1.108.24): codornas × AP sat in the
  // legend at "0%", a part of a total it adds nothing to. The rest are named under the donut.
  const compData = compAll.filter(d => d.q > 0).sort((a, b) => b.q - a.q);
  const compSemCabecas = compAll.filter(d => Number.isFinite(d.q) && !(d.q > 0)).map(d => d.name);
  const compSemDado = compAll.filter(d => !Number.isFinite(d.q)).map(d => d.name);

  // 50-year evolution — one line per species (absolute cabeças). NOT stacked: heads of
  // different species are not additive. Plotly zoom/hover handles the scale disparity
  // (poultry in the billions vs caprinos in the millions).
  const evoSeries = available.map((c, i) => {
    const p = filtered.products.find(x => x.code === c);
    return {
      name: p.name,
      color: PALETTE[i % PALETTE.length],
      data: filtered.allProductTS[c]
        .filter(d => d.y >= yearStart && d.y <= yearEnd)
        // A year with no headcount is a gap in the line, never a herd of zero.
        .map(d => ({ y: d.y, v: window.scalePresent(d.q, qtyMul) })),
    };
  });

  // Focused-species KPIs (current efetivo, YoY, historical peak).
  const focusProd = filtered.products.find(p => p.code === activeFocus);
  const focusUnit = window.countProductUnit(focusProd, conv);
  const focusWin  = filtered.allProductTS[activeFocus].filter(d => d.y >= yearStart && d.y <= yearEnd);
  // `q: null`, not `q: 0`: a window with no point at all (period outside the survey's
  // coverage) does not have a ZERO herd, it has an unknown herd. Measured on screen with
  // 1950–1960: "Efetivo = 0 un" and "Pico histórico = 0 un em 1960" — two claims
  // about a period that PPM does not cover. formatCountQty already returns '—' for null.
  // No point in the window, no year either: the stub's `y: yearEnd` read "1960 vs. 1960" on a
  // window the survey does not reach. The year before the last is null with one year in the
  // window, where it fell back to the last and read "+0,0% · 2024 vs. 2024" (v1.108.25).
  const fLast = focusWin[focusWin.length - 1] || { y: null, q: null };
  const fPrev = focusWin.length >= 2 ? focusWin[focusWin.length - 2] : null;
  const fDelta = window.deltaPctOf(fPrev, fLast, 'q');
  // The peak among the years with a herd above zero (v1.108.23). The old reduce started from
  // the window's first point, so a window of zeros named its first year: codornas × AP,
  // 2015–2024, read "0 cabeças em 2015".
  const { peak: fPeak, why: fPeakWhy } = window.peakOf(focusWin, (d) => d.q);

  // Per-UF map of the focused species — decorate product-uf rows with tile col/row
  // from the UF registry (the BrazilTileMap positions tiles by col/row).
  const UF_POS = window.UF_DATA ? Object.fromEntries(window.UF_DATA.map(u => [u.uf, u])) : {};
  const ufMapRows = (ufRank.rows || [])
    .map(u => {
      const pos = UF_POS[u.uf];
      // scalePresent: a UF with no headcount is a tile with no figure ("—"), not a herd of zero.
      return pos ? { uf: u.uf, col: pos.col, row: pos.row, region: pos.region, value: window.scalePresent(u.q_count, qtyMul) } : null;
    })
    .filter(Boolean);
  // Only UFs where the species is raised: a herd of zero (or no figure) neither enters the
  // "3 maiores" nor becomes the "UF líder" (v1.108.22). The map still draws every UF.
  const ufTop = window.topPositive(ufMapRows, (u) => u.value, 3);
  // The year the map draws, as the card names it (v1.108.25): the reader sums ONE year, and the
  // card named the period ("Distribuição por UF · Bovino · 2015–2024" over the 2024 herd).
  const ufAno = window.rotuloDoAno(database, ufRank.year);

  return (
    <>
      <window.NotApplicableNote note={{ recorte: recorteNota }} />
      {/* A banco with no per-UF series draws the national ones under a UF subset: said here. */}
      <window.SeriesPorUfNote filtered={filtered} />

      {/* Intro + caveat */}
      <div className="card subtle">
        <window.SectionHeader
          overline="Pecuária · efetivo dos rebanhos (PPM)"
          title={escopoUf ? `Rebanho · ${escopoUf} · cabeças` : 'Rebanho brasileiro · cabeças'}
        />
        <p className="caption" style={{ margin: '2px 2px 0' }}>
          O efetivo é um <strong>estoque</strong> (nº de cabeças no fim do ano), não uma produção: não
          tem valor monetário, e <strong>não deve ser somado entre espécies</strong> — cabeças de bovino
          e de galináceo não são comparáveis. As séries abaixo são por espécie, em cabeças.
        </p>
      </div>

      {/* Focused-species selector */}
      <div className="pp-selector">
        <span className="pp-selector-label">Espécie em foco <small className="pc-cap">(indicadores + mapa)</small></span>
        <div className="pp-chips">
          {available.map(c => {
            const p = filtered.products.find(x => x.code === c);
            return (
              <button key={c}
                      className={'pp-chip ' + (c === activeFocus ? 'on' : '')}
                      onClick={() => setFocus(c)}>
                <span className="pp-chip-fam count"></span>
                {p.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI strip — focused species */}
      <div className="kpi-row">
        <window.KpiCardSpark
          label={<>Efetivo · {focusProd.name}</>}
          value={window.formatCountQty(fLast.q, conv, focusUnit)}
          delta={fPrev ? window.fmtSigned(fDelta) : null}
          deltaPositive={window.deltaUp(fDelta)}
          sub={window.subVsAnterior(fPrev, fLast)}
          spark={focusWin.slice(-12).map(d => ({ y: d.y, q: d.q }))}
          sparkKey="q"
          sparkColor="var(--viz-9)"
        />
        <window.KpiCardSpark
          label="Pico histórico"
          value={fPeak ? window.formatCountQty(fPeak.q, conv, focusUnit) : '—'}
          sub={fPeak ? `em ${fPeak.y}` : fPeakWhy}
          spark={focusWin.slice(-12).map(d => ({ y: d.y, q: d.q }))}
          sparkKey="q"
          sparkColor="var(--viz-7)"
        />
        <window.KpiCardSpark
          label="Espécies no efetivo"
          value={String(withHerd.length)}
          sub={[`${yearStart}–${yearEnd}`, ...speciesOut].join(' · ')}
        />
        {hasGeo && ufTop.length > 0 && (
          <window.KpiCardSpark
            label={<>UF líder · {focusProd.name}</>}
            value={ufTop[0].uf}
            sub={`${ufTop[0].value.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} ${focusUnit}${ufAno ? ` em ${ufAno}` : ''}`}
          />
        )}
      </div>

      {/* Composition + evolution: every species on one unit, or neither is drawn */}
      {herdUnit ? (
        <div className="grid-2">
          <div className="card">
            <window.SectionHeader
              overline={compAno ? `Composição do efetivo · ${compAno}` : 'Composição do efetivo'}
              title="Participação por espécie (cabeças)"
              action={<span className="caption">
                {compData.length} {compData.length === 1 ? 'espécie' : 'espécies'}
              </span>}
            />
            {compData.length ? <window.Donut data={compData} size={180} valueKey="share" />
              // A year with points and no head in any of them: no slice to draw, and the lists
              // below name each species with its reason.
              : (
                <p className="caption" style={{ padding: '24px 4px', textAlign: 'center' }}>
                  Nenhuma espécie tem cabeças em {compAno}.
                </p>
              )}
            {compSemCabecas.length > 0 && (
              <window.CollapsingNameList
                titulo={`Sem cabeças em ${compAno}`}
                itens={compSemCabecas}
                substantivo="espécies"
                regra={compSemCabecas.length === 1
                  ? 'O efetivo dessa espécie é zero nesse ano, por isso não entra na composição.'
                  : 'O efetivo dessas espécies é zero nesse ano, por isso não entram na composição.'}
              />
            )}
            {compSemDado.length > 0 && (
              <window.CollapsingNameList
                titulo={`Sem dado em ${compAno}`}
                itens={compSemDado}
                substantivo="espécies"
                regra={compSemDado.length === 1
                  ? 'A fonte não traz o efetivo dessa espécie nesse ano, por isso não entra na composição.'
                  : 'A fonte não traz o efetivo dessas espécies nesse ano, por isso não entram na composição.'}
              />
            )}
          </div>
          <div className="card">
            <window.SectionHeader
              overline={<>Evolução por espécie · {yearStart}–{yearEnd} · <window.UnitFamilyTag family="count" conv={conv} unit={herdUnit}/></>}
              title="Efetivo ao longo do tempo"
              action={<span className="caption">use o zoom para as espécies menores</span>}
            />
            {/* The legend is a row of its own under the chart, as in every comparison of many
                series here (pc-legend). Plotly's sat above the plot in an 18 px margin, and with
                the eight species of the PPM it wrapped over the start of the lines: 157 px of
                legend, 129 px of it over the plot at 1280 px, with a scroll bar (v1.108.26). */}
            <window.MultiLineChart series={evoSeries} label={herdUnit} valueKey="v" height={300} showLegend={false} />
            <div className="pc-legend">
              {evoSeries.map(s => (
                <span key={s.name} className="pc-legend-item"><span className="pc-legend-dot" style={{ background: s.color }}></span>{s.name}</span>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="card">
          <window.CountRefusedNote groups={[herdGroup].filter(Boolean)} database={database} marginTop={0} />
        </div>
      )}

      {/* Per-UF map of the focused species */}
      {hasGeo && (
        <div className="card">
          <window.SectionHeader
            overline={`Distribuição por UF · ${focusProd.name}${ufAno ? ` · ${ufAno}` : ''}`}
            title={`Onde ${focusProd.name} é criado`}
            action={
              // "…" while the per-UF read is on its way, as the card's body says; "—" when it
              // failed or no UF raises the species. Until v1.108.22 the caption read "—" beside
              // "Carregando distribuição por UF…".
              <span className="caption">
                {ufRank.loading ? '…'
                  : ufTop.length ? '3 maiores: ' + ufTop.map(u => u.uf).join(' · ')
                  : '—'}
              </span>
            }
          />
          {ufRank.loading ? (
            <p className="caption" style={{ padding: '40px 4px', textAlign: 'center' }}>
              Carregando distribuição por UF…
            </p>
          ) : ufRank.error ? (
            <p className="caption" style={{ padding: '40px 4px', textAlign: 'center', color: 'var(--err, #b71c1c)' }}>
              Não foi possível carregar a distribuição por UF. Tente novamente.
            </p>
          ) : ufMapRows.length ? (
            <window.BrazilTileMap data={ufMapRows} valueKey="value" label={focusUnit} />
          ) : (
            // An empty read has no year: what it says holds for the whole period.
            <p className="caption" style={{ padding: '40px 4px', textAlign: 'center' }}>
              Sem dados por UF para esta espécie em {periodo}.
            </p>
          )}
        </div>
      )}
    </>
  );
}

window.ViewRebanho = ViewRebanho;
