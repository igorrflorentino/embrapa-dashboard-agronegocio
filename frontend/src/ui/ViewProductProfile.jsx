// ViewProductProfile — deep dive into a SINGLE commodity.
// Only meaningful for bancos that provide the 'product' capability.
// Honours active filters: the product selector is limited to the
// basket (filtered.selectedProducts); value/qty respect conventions.

// window.recorteNaoSeAplica — a real dependency, not one main.jsx's import order happens
// to satisfy: the view's tests load it on its own.
import './RecorteNote.jsx';
// window.countProductUnit — what a count product counts, named on every label below.
import './countUnits.js';
// window.CollapsingNameList — names the UFs left out of the bars, each list with its reason.
import './CollapsingNameList.jsx';
// window.PartialSupportNote — names the years whose price rests on part of the value.
import './PartialSupportNote.jsx';
// window.valueGapMotivo — WHY a year has no value in the chosen convention.
import './MonetaryNotes.jsx';

const { useState: usePPState } = React;

function ViewProductProfile({ families, summary, database, conventions }) {
  const conv     = conventions || window.DEFAULT_CONVENTIONS;
  const monLabel = window.conventionMonetaryLabel(conv);
  const fx       = window.CURRENCY_FX[conv.currency];
  const cvf      = window.convFactor(conv);   // base-aware value factor (corr × rate ÷ baseRate)

  const filtered = window.applyFilters(summary || {}, database);
  const available = filtered.selectedProducts.filter(c => filtered.allProductTS[c]);
  const hasGeo = filtered.ufDataFull.length > 0;
  // Code scheme label — declared per banco in bancos.js (dimensions.product),
  // not branched on bancoId here.
  const codeLabel = window.bancoDim(database, 'product').codeLabel || 'Código';

  // Selected product (default = the largest within the basket by its series' last point, COMEX's
  // rule zero counting; ties by the latest point with a row: window.openingOrder)
  const defaultCode = window.openingOrder(available, filtered.allProductTS)[0] ?? null;
  const [code, setCode] = usePPState(defaultCode);
  const activeCode = (code && available.includes(code)) ? code : defaultCode;

  // Real per-UF ranking for the active product. The "Onde X é produzido" chart
  // previously FABRICATED the per-UF split (a sine jitter over a synthetic
  // affinity table). Fetch the true per-product × UF breakdown from
  // /api/product-uf (Gold grouped by product × UF, already in the active currency,
  // honouring the year filter). Hooks sit ABOVE the early-return so hook order is
  // stable across renders (Rules of Hooks).
  // Stable primitive for the fetch effect's deps: the states ARRAY is a new
  // identity every render, so depending on it directly would refetch forever.
  // `null` (no UF filter) is kept distinct from '' (explicitly none selected) —
  // the same null-vs-empty contract the other producers honour.
  const ufScopeKey = summary?.states == null ? null : summary.states.join(',');
  const [ufRank, setUfRank] = usePPState({ rows: null, year: null, loading: true });
  React.useEffect(() => {
    // Only fetch when the UF card will actually render (hasGeo) — skip the needless
    // request for non-geo bancos (e.g. COMTRADE) where the card is gated off.
    if (!activeCode || !hasGeo) return undefined;
    let alive = true;
    setUfRank({ rows: null, year: null, loading: true });
    const qs = new URLSearchParams({
      banco: database,
      code: activeCode,
      currency: conv.currency,
      correction: conv.correction,
    });
    if (summary?.startDate) qs.set('startDate', summary.startDate);
    if (summary?.endDate) qs.set('endDate', summary.endDate);
    // The UF filter reaches this reader now. Without it the ranking/map showed all 27
    // states while the rest of the screen was narrowed to the researcher's selection.
    // Read from ufScopeKey (not summary.states) so the effect depends ONLY on the
    // stable primitive that is in its deps array.
    if (ufScopeKey != null) qs.set('states', ufScopeKey);
    fetch(`/api/product-uf?${qs}`)
      // Distinguish a LOAD FAILURE (network/500/IAP-expired) from a legitimately empty
      // ranking: throwing on non-ok routes both into the error state, so the view shows an
      // explicit "falha ao carregar" instead of the "Sem dados por UF" no-data message —
      // which would read as a false analytical claim (the product has no UF breakdown).
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => {
        // `year` is the one year the reader ranks (the latest of the period with data for the
        // product), never the period: the card names it (v1.108.25).
        if (alive) {
          setUfRank({
            rows: (d && d.uf) || [], year: Number.isFinite(d && d.year) ? d.year : null,
            loading: false, error: false,
          });
        }
      })
      .catch(() => {
        if (alive) setUfRank({ rows: null, year: null, loading: false, error: true });
      });
    return () => {
      alive = false;
    };
    // `states` joined, not the array: a fresh array identity every render would
    // refetch on every render, while omitting it entirely would never refetch when
    // the researcher changes the UF filter — the ranking would keep the old scope.
  }, [database, activeCode, hasGeo, conv.currency, conv.correction, summary?.startDate, summary?.endDate, ufScopeKey, setUfRank]);

  // Neither the product's series nor its distribution goes below a whole UF: a sub-UF recorte
  // cannot apply here, and the screen says so in every state of it (v1.108.2).
  const recorteNota = window.recorteNaoSeAplica(filtered,
    'a série de cada produto e a sua distribuição existem por UF inteira, não por município.');
  // Under a UF subset the series are the selected UFs' (v1.108.3). While that read is on its
  // way, or after it failed, there is no series to profile — the national one would be Brazil's
  // under the UF chip — and the screen says which, never "nenhum produto disponível".
  const porUf = window.seriesPorUf(filtered);
  if (porUf && porUf.estado !== 'nacional') {
    return (
      <>
        <window.NotApplicableNote note={{ recorte: recorteNota }} />
        <window.SeriesPorUfNote filtered={filtered} />
      </>
    );
  }

  if (!activeCode) {
    return (
      <window.EmptyCard>
        Nenhum produto disponível na seleção atual. Ajuste os filtros para escolher um produto.
      </window.EmptyCard>
    );
  }

  const prod   = filtered.products.find(p => p.code === activeCode);
  const family = prod.family;
  // The family as the registry knows it, or undefined. UN Comtrade serves 'desconhecida' for a
  // code whose rows publish no unit (440335, "Sem unidade (N/A)", measured 2026-11-27), and
  // every `UNIT_FAMILIES[family].x` here threw on it: the perspective gave way to "Cannot read
  // properties of undefined (reading 'long')". data.js's familiesInBasket filters it for the
  // same reason.
  const famInfo = window.UNIT_FAMILIES[family];
  // Family-aware axis + multiplier + formatter (mass→t, volume→m³, count→what the product
  // counts). The old binary "mass ? … : volume" would label a livestock headcount in m³, and
  // until v1.108.7 a count read the convention's bare unit: "un" beside a herd, the eggs and
  // the pineapples alike. countProductUnit names the thing ("cabeças", "ovos", "frutos").
  const countUnit = (c, opts) => window.countProductUnit(prod, c, opts);
  const AXIS_FN = { mass: window.massAxisLabel, volume: window.volumeAxisLabel, count: (c) => countUnit(c) };
  const QMUL_FN = { mass: window.massQtyMul,    volume: window.volumeQtyMul,    count: window.countQtyMul };
  const FAM_COLOR = { mass: 'var(--viz-2)', volume: 'var(--viz-4)', count: 'var(--viz-9)' };
  // A family with no axis has no unit to name, and the screen says so, as it does for a count
  // whose unit nobody recognised. It borrowed the mass axis, and a product with no quantity at
  // all had its price and its quantity series labelled in t.
  const unitAx = AXIS_FN[family] ? AXIS_FN[family](conv) : window.COUNT_UNKNOWN;
  const qtyMul = (QMUL_FN[family] || window.massQtyMul)(conv);
  const qColor = FAM_COLOR[family] || 'var(--viz-2)';
  // A quantity written out, in the unit the axis names. The stock cards below called
  // formatCountQty whatever the family, so a crop that reached them (a window with no value,
  // see isStock) was multiplied as a count and labelled "un".
  const fmtQty = (q) => window.formatProductQty(prod, q, conv);
  // Each card gets only the years that carry the measure. The filter was born when the
  // sparkline drew an absent point as a zero; it no longer does (Sparkline.jsx leaves the
  // point out and keeps an empty slot for a year missing inside the series), so what the
  // filter still changes is the ends: absent first and last years are trimmed, the line spans
  // the card from the first year with a value to the last, and the dot on the right marks the
  // last year WITH a value, which is not always the year the card's number is about (`last`,
  // whose number may read "—"). With fewer than two values, the card shows no line.
  const presentes = (serie, chave) => serie.filter(d => Number.isFinite(d[chave]));
  // The price's denominator: ONE of the unit the quantity is shown in — "R$ por ovo", "R$/kg".
  // It was the family's base unit (prod.unit), so every count read "/un", and with kg chosen
  // in the conventions a price computed per kg read "/t".
  const perUnit = family === 'count' ? countUnit(conv, { singular: true }) : unitAx;
  // The family tag beside a quantity names a count by what it counts ("Contagem · ovos");
  // mass and volume keep the convention's unit, which the tag reads on its own.
  const famUnit = family === 'count' ? unitAx : undefined;
  // The tag beside a quantity's label. UnitFamilyTag reads the registry, so a family it does
  // not know is named by its axis's words instead.
  const famTag = famInfo
    ? <window.UnitFamilyTag family={family} conv={conv} unit={famUnit}/>
    : unitAx;
  // The unit as the source publishes it: unit_native, word for word ("Toneladas" from SIDRA,
  // "QUILOGRAMA LIQUIDO" from MDIC, "Peso em quilogramas" from UN Comtrade). Until v1.108.19 a
  // mass or a volume printed the family's BASE unit here, prod.unit with the family's long
  // name: "t (toneladas)" for every product MDIC and UN Comtrade publish in kg, "m³ (metros
  // cúbicos)" for the milk the PPM publishes in "Mil litros". The quantities on screen stay in
  // the convention's unit, which each card and axis names; this line says what the source
  // measures in. A count keeps its v1.108.7 rule: a unit the screen cannot name says so rather
  // than show a label nobody checked. A missing unit_native is an absence, never the base.
  const unidadeNativa = family === 'count'
    ? (window.countNounOf(prod) ? prod.unit_native : window.COUNT_UNKNOWN)
    : (prod.unit_native || '—');

  // Per-product series (PRODUCT_TS.v in base-currency mi, .q in family display unit)
  const raw = filtered.allProductTS[activeCode];
  const yearStart = filtered.yearStart, yearEnd = filtered.yearEnd;
  const win = raw.filter(d => d.y >= yearStart && d.y <= yearEnd);

  // A herd headcount (PPM measure_kind='stock') is a STOCK with NO monetary value —
  // value / implicit price / market-share-by-value are meaningless for it. What a measure IS
  // comes from the data, never from a missing value: only PPM sends measure_kind, and only
  // its herd is a 'stock'. Until v1.108.18 a product with no measure_kind fell back to "no
  // positive value in the window", so soybean in 1974–1979 under IPCA (the index starts in
  // 1980) was laid out as a herd: "Efetivo", "Pico histórico", "Onde Soja é criado", and a
  // zero for every UF. A crop with no value in the window is still a crop; what it lacks is
  // the value, and the cards below say why.
  const isStock = prod.measure_kind === 'stock';

  // Selection totals per year (the basket's, or every product's without one): VALUE (flow
  // share) and same-family QUANTITY (stock share).
  // The efetivo share of a STOCK is among OTHER STOCKS only — egg/milk count-FLOWS are
  // not part of the efetivo, so they must not inflate the headcount denominator.
  const naSomaQ = (p) => !!p && p.family === family && (!isStock || p.measure_kind === 'stock');
  const totalByYear = {}, totalQByYear = {};
  Object.entries(filtered.productTS).forEach(([code, series]) => {
    const inQtyDenom = naSomaQ(filtered.products.find(x => x.code === code));
    series.forEach(d => {
      // The share's denominator sums only what EXISTS: a year with no value for the
      // chosen convention stays absent, and that year's share is refused.
      totalByYear[d.y] = window.addPresent(totalByYear[d.y] ?? null, d.v);
      if (inQtyDenom && d.q != null) totalQByYear[d.y] = (totalQByYear[d.y] || 0) + d.q;
    });
  });

  // Implicit price = value ÷ quantity, both in their displayed unit. The quantity
  // series uses the family-aware qtyMul, so the price divides by the SAME d.q * qtyMul
  // (avoids the 1000× m³ inflation the old hardcoded ×1e3 caused for volume products).
  // Every scale conversion goes through scalePresent and every ratio through ratioPresent: a
  // year the convention does not cover stays ABSENT all the way to the screen ('—' / gap) instead of
  // reappearing as zero — `null * 1e6 === 0` in JS.
  const valueSeries = win.map(d => ({ y: d.y, v: window.scalePresent(d.v, 1e6 * cvf) }));  // absolute currency
  const qtySeries   = win.map(d => ({ y: d.y, q: window.scalePresent(d.q, qtyMul) }));     // display unit (×mul)
  // The two halves of the price cover the SAME rows (v1.108.10): the value and the quantity of
  // the rows that carry both measures in the product's unit (vPriced, qPriced). `d.v ÷ d.q`
  // divided every row's value by the quantity of only the rows in that unit; in UN Comtrade,
  // 200919 in 2002 with Brazil as reporter read US$ 69,906/t where the priced rows give
  // US$ 5,649/t, with 8.08% of the year's value behind it.
  const preco = (d) => window.ratioPresent(window.scalePresent(d.vPriced, 1e6 * cvf),
                                           window.scalePresent(d.qPriced, qtyMul));
  const priceSeries = win.map(d => ({ y: d.y, v: preco(d) }));                             // moeda/unidade
  // How much of the year's value stands behind its price, and the years where that is too
  // little to go unsaid (window.PRICED_SHARE_MIN, shared with Parceiros).
  const parcelaDoPreco = (d) => window.ratioPresent(d.vPriced, d.v);
  const precoParcial = win.filter(d => preco(d) != null && window.pricedShareLow(parcelaDoPreco(d)));
  // Share: by VALUE for a flow; by same-family QUANTITY for a value-less stock.
  const parte = (d) => window.scalePresent(
    isStock ? window.ratioPresent(d.q, totalQByYear[d.y]) : window.ratioPresent(d.v, totalByYear[d.y]),
    100);
  const shareSeries = win.map(d => ({ y: d.y, v: parte(d) }));

  const last = win[win.length - 1] || { v: null, q: null };
  // The year before the last, or null when the window holds one year of the series: it fell
  // back to `last`, and the cards compared a year with itself, "+0,0% · 2024 vs. 2024"
  // (v1.108.25).
  const prev = win.length >= 2 ? win[win.length - 2] : null;
  // A window with no year of the series has no year to name. The cards read "undefined vs.
  // undefined" (Efetivo, Quantidade) and "sem valor em undefined nesta convenção" (Valor), and
  // the ficha técnica "Efetivo ()" — PPM, bovino, 1950–1960, a window before the survey
  // begins (v1.108.24). They say "sem dados na janela", peakOf's words for the same absence.
  const semAnos = win.length === 0;
  const subPar = window.subVsAnterior(prev, semAnos ? null : last);
  const lastValAbs = window.scalePresent(last.v, 1e6 * cvf);
  const prevValAbs = prev ? window.scalePresent(prev.v, 1e6 * cvf) : null;
  // A window that ends in a reform year (1994, for example) would compare two currencies in the
  // last pair: the same refusal as the Visão geral (deltaPctIn), with the reason in the subtitle.
  const eraBreaks = window.valueEraBreaksFor ? window.valueEraBreaksFor(database) : [];
  const deltaV = prev
    ? window.deltaPctIn({ y: prev.y, v: prevValAbs }, { y: last.y, v: lastValAbs }, eraBreaks)
    : null;
  // WHY the value card has no number, or no variation. The snapshot knows which years the
  // convention does not reach and which other correction does (valueGap.coveredBy), and the
  // card says it in the words of the "Variação acumulada" refusal (deltaWhyNot): "sem valor em
  // 1979 nesta convenção — a série do IPCA não alcança esse ano (o IGP-DI alcança)". With no
  // value in the last year the reason is that year's — deltaWhyNot asked about the year alone,
  // so the wording stays in one place; with a value, it is the variation's (a currency reform
  // between the two years, or no value in the year before), and null when the variation stands.
  const motivo = window.valueGapMotivo(window.valueGapFor(database), conv);
  // No value in the last year, no variation to show: the card drops its '—' badge and the
  // subtitle carries the reason.
  const semValorNoUltimo = lastValAbs == null;
  // With one year in the window and a value in it, subPar already says why there is no
  // variation; there is no second reason to add.
  const porQueV = semAnos ? null
    : semValorNoUltimo
      ? window.deltaWhyNot({ y: last.y, v: null }, { y: last.y, v: null }, null, motivo)
      : prev
        ? window.deltaWhyNot({ y: prev.y, v: prevValAbs }, { y: last.y, v: lastValAbs }, eraBreaks, motivo)
        : null;
  const subValor = semAnos ? subPar
    : semValorNoUltimo ? porQueV
      : porQueV ? `${subPar} · ${porQueV}` : subPar;
  const deltaQ = window.deltaPctOf(prev, last, 'q');
  // scalePresent, not `last.q * qtyMul`: in JS `null * fator === 0`, and the ABSENT
  // quantity (a window with no point at all — `last` falls back to `{v: null, q: null}`)
  // showed up as "0 t", asserting that the produto yielded nothing. It is the v1.49.0 defect
  // in a form the sweep does not cover: multiplication is not division.
  const lastQtyScaled = window.scalePresent(last.q, qtyMul);
  const lastPrice = preco(last);
  const lastParcela = lastPrice == null ? null : parcelaDoPreco(last);
  const lastShare = parte(last);
  // What the share divides by, in words. "Na cesta" only where a basket was chosen
  // (filtered.basketNarrows, the Concentração's question): with none, the card read "Participação
  // na cesta" over "118 produtos na cesta" (ES, importação, measured 2026-12-12), and 118 is the
  // banco's codes, a basket nobody chose. Without one, the share's denominator is the value (or a
  // stock's efetivo) of every product of the selection in the year, and the card counts the ones
  // above zero, in the Concentração's words: the ones the total sums, since one at zero adds
  // nothing.
  const comCesta = !!filtered.basketNarrows;
  const medidaParte = isStock ? 'efetivo' : 'valor';
  const rotuloParte = isStock ? 'Participação no efetivo'
    : comCesta ? 'Participação na cesta' : 'Participação no valor total';
  const somadosNoAno = semAnos ? 0 : Object.entries(filtered.productTS).filter(([c, s]) => {
    const d = s.find(pt => pt.y === last.y);
    if (!d) return false;
    return isStock ? naSomaQ(filtered.products.find(x => x.code === c)) && d.q > 0 : d.v > 0;
  }).length;
  const nProdutos = (n) => (n === 0 ? 'nenhum produto' : `${n} ${n === 1 ? 'produto' : 'produtos'}`);
  const subParte = comCesta ? `${nProdutos(filtered.selectedProducts.length)} na cesta`
    : semAnos ? subPar
    : `${nProdutos(somadosNoAno)} com ${medidaParte} acima de zero em ${window.rotuloDoAno(database, last.y)}`;
  // Historical peak headcount (drives the stock KPI that replaces "Valor"): the largest herd
  // among the years with one above zero (v1.108.23). The old reduce named the first year of a
  // window of zeros (codornas × AP: "0 cabeças em 2015"), and an empty window fell back to a
  // fabricated `q: 0`.
  const { peak, why: peakWhy } = window.peakOf(win, (d) => d.q);

  // Top-10 producing/raising UFs from the REAL per-UF ranking. A value-less stock ranks
  // by headcount (q_count) instead of an all-zero value; the bar measure (_m) is value
  // for a flow, or the family-scaled quantity for a stock.
  // Only a UF WITH the measure is a bar: one with no value in this convention is not a bar of
  // length zero. The serializer keeps a missing value null (`_measure`, not `_num`), and the
  // `|| 0` that stood here turned it back into a zero; the UFs left out are named under the chart.
  const ufMedida = (u) => (isStock ? u.q_count : u.value);
  const ufLidas = ufRank.rows || [];
  const ufSemValor = ufLidas.filter(u => !Number.isFinite(ufMedida(u)));
  // A UF at zero is no bar either (v1.108.24). The reader returns every UF of the selection,
  // and codornas × AP drew AP as a bar of 0 cabeças among the "10 maiores". topPositive
  // keeps the order the sort gave (largest first, ties in reader order); the UFs at zero are
  // named under the chart, as the UFs with no value are. The list's title names the year the
  // reader ranks (the latest of the window with data), never the window.
  const ufZero = ufLidas.filter(u => Number.isFinite(ufMedida(u)) && !(ufMedida(u) > 0))
    .map(u => u.uf).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const ufRows = window.topPositive(ufLidas, ufMedida, 10)
    .map(u => ({ ...u, _m: isStock ? window.scalePresent(u.q_count, qtyMul) : u.value }));
  const periodo = yearStart === yearEnd ? String(yearStart) : `${yearStart}–${yearEnd}`;
  // The ficha técnica's "Cobertura temporal": the years the source has a record of the product
  // over its whole history (`raw`, not the window) — a measure present, a measured zero
  // included, and the year with no measure at all left out. It printed the WINDOW, so a window
  // with no year of the series read as coverage: bovino in 1950–1960 said "Cobertura temporal:
  // 1950–1960", and the PPM begins in 1974 (v1.108.26). A partial last year is marked.
  const anosComRegistro = raw.filter(d => Number.isFinite(d.v) || Number.isFinite(d.q)).map(d => d.y);
  const cobertura = (() => {
    if (!anosComRegistro.length) return '—';
    const y0 = Math.min(...anosComRegistro), y1 = Math.max(...anosComRegistro);
    const fim = window.rotuloDoAno(database, y1);
    return y0 === y1 ? fim : `${y0}–${fim}`;
  })();
  // The year the UF ranking measures, as the card names it (v1.108.25). The reader sums ONE
  // year, the latest of the period with data for the product, and the card named the period:
  // Mato Grosso's 32.853.368 cabeças of 2024 read as a 2015–2024 sum. With no year to name (a
  // server older than the field), the sentences say "no ano mais recente do período".
  const ufAno = window.rotuloDoAno(database, ufRank.year);
  const ufEmAno = ufAno ? `em ${ufAno}` : 'no ano mais recente do período';
  // A flow with no value in ANY year of the window: the value, price and share charts would be
  // empty plots with an axis that measures nothing ("0 a 4 R$"). Each card says so instead.
  const semValorNaJanela = !isStock && !win.some(d => Number.isFinite(d.v));
  // A window of one year reads "O ano de 2024 não tem …", never "Nenhum ano de 2024" (nenhumAnoDe).
  const graficoSemValor = (
    <p className="caption" style={{ padding: '40px 4px', textAlign: 'center' }}>
      {window.nenhumAnoDe(yearStart, yearEnd, 'tem valor nesta convenção.', 'não tem valor nesta convenção.')}
    </p>
  );
  // A window with no year of the series has nothing to draw in ANY card, and each one drew an
  // empty frame with its year axis at "0, 2, 4, 6" — PPM, bovino, 1950–1960 (v1.108.25). It
  // comes before the convention's sentence: there the convention is not what is missing.
  const graficoSemAnos = (
    <p className="caption" style={{ padding: '40px 4px', textAlign: 'center' }}>
      {window.nenhumAnoDe(yearStart, yearEnd, `tem dados de ${prod.name}.`, `não tem dados de ${prod.name}.`)}
    </p>
  );
  // A share needs a total above zero. With none in any year there is no share to draw:
  // codornas × AP, 2015–2024, a basket whose efetivo is zero every year, drew an empty frame
  // with a 0–4 axis (v1.108.25). A flow with no value at all has its own sentence above.
  // The total is the basket's with one, every product's without (comCesta, above).
  const semParticipacao = !semAnos && !shareSeries.some(d => Number.isFinite(d.v));
  const totalDaParte = comCesta ? `${medidaParte} acima de zero na cesta` : `${medidaParte} total acima de zero`;
  const graficoSemParticipacao = (
    <p className="caption" style={{ padding: '40px 4px', textAlign: 'center' }}>
      {window.nenhumAnoDe(yearStart, yearEnd,
        `tem ${totalDaParte}, e sem ${medidaParte} não há participação.`,
        `não tem ${totalDaParte}, e sem ${medidaParte} não há participação.`)}
    </p>
  );
  const ufScaled = window.scaleSeries(
    ufRows, Math.max(...ufRows.map(u => u._m), 0), conv, '_m', isStock ? unitAx : fx.symbol,
  );

  // The UFs left out of the bars, each list with its reason (CollapsingNameList draws nothing
  // for an empty list).
  const ufSemValorNota = (
    <window.CollapsingNameList
      titulo="Sem valor nesta convenção"
      itens={ufSemValor.map(u => u.uf)}
      substantivo="UFs"
      regra={`${ufSemValor.length === 1 ? 'Não tem' : 'Não têm'} valor nesta convenção ${ufEmAno}, `
        + `por isso não ${ufSemValor.length === 1 ? 'entra' : 'entram'} no ranking por valor.`} />
  );
  const ufZeroNota = (
    <window.CollapsingNameList
      titulo={`${isStock ? 'Sem cabeças' : 'Valor zero'}${ufAno ? ` em ${ufAno}` : ''}`}
      itens={ufZero}
      substantivo="UFs"
      regra={`A fonte ${ufZero.length === 1 ? 'a registra' : 'as registra'} com ${isStock ? 'efetivo' : 'valor'} zero, `
        + `por isso não ${ufZero.length === 1 ? 'entra' : 'entram'} no ranking.`} />
  );

  // Quality for this product (may be absent from the curated subset)
  const qaRow = filtered.qualityByProduct.find(r => r.code === activeCode);

  // Auto-scale value/qty/price series for charts
  const valScaled = window.scaleSeries(valueSeries, Math.max(...valueSeries.map(d => d.v), 0), conv, 'v', fx.symbol);
  const qtyScaled = window.scaleSeries(qtySeries,  Math.max(...qtySeries.map(d => d.q), 0),  conv, 'q', unitAx);

  return (
    <>
      <window.NotApplicableNote note={{ recorte: recorteNota }} />
      {/* A banco with no per-UF series draws the national ones under a UF subset: said here. */}
      <window.SeriesPorUfNote filtered={filtered} />

      {/* Product selector */}
      <div className="pp-selector">
        <span className="pp-selector-label">Produto em análise</span>
        <div className="pp-chips">
          {available.map(c => {
            const p = filtered.products.find(x => x.code === c);
            return (
              <button key={c}
                      className={'pp-chip ' + (c === activeCode ? 'on' : '')}
                      onClick={() => setCode(c)}>
                <span className={'pp-chip-fam ' + p.family}></span>
                {p.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI strip — for a value-less stock (herd) the Valor/Preço cards are replaced
          by Efetivo + Pico histórico, since a headcount has no money. */}
      <div className="kpi-row">
        {isStock ? (
          <window.KpiCardSpark
            label={<>Efetivo · {famTag}</>}
            value={fmtQty(last.q)}
            delta={prev ? window.fmtSigned(deltaQ) : null}
            deltaPositive={window.deltaUp(deltaQ)}
            sub={subPar}
            spark={presentes(win.slice(-12).map(d => ({ y: d.y, q: d.q })), 'q')}
            sparkKey="q"
            sparkColor={qColor}
          />
        ) : (
          <window.KpiCardSpark
            label={`Valor · ${monLabel}`}
            value={window.formatValue(window.scalePresent(last.v, 1e6), conv)}
            delta={semValorNoUltimo || !prev ? null : window.fmtSigned(deltaV)}
            deltaPositive={window.deltaUp(deltaV)}
            sub={subValor}
            spark={presentes(win.slice(-12).map(d => ({ y: d.y, v: d.v })), 'v')}
            sparkKey="v"
            sparkColor="var(--viz-1)"
          />
        )}
        {isStock ? (
          <window.KpiCardSpark
            label="Pico histórico"
            value={peak ? fmtQty(peak.q) : '—'}
            sub={peak ? `em ${peak.y}` : peakWhy}
            spark={presentes(win.slice(-12).map(d => ({ y: d.y, q: d.q })), 'q')}
            sparkKey="q"
            sparkColor="var(--viz-7)"
          />
        ) : (
          <window.KpiCardSpark
            label={<>Quantidade · {famTag}</>}
            value={lastQtyScaled == null
              ? '—'
              : lastQtyScaled.toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' ' + unitAx}
            delta={prev ? window.fmtSigned(deltaQ) : null}
            deltaPositive={window.deltaUp(deltaQ)}
            sub={subPar}
            spark={presentes(win.slice(-12).map(d => ({ y: d.y, q: d.q })), 'q')}
            sparkKey="q"
            sparkColor={qColor}
          />
        )}
        {!isStock && (
          <window.KpiCardSpark
            label="Preço médio implícito"
            value={lastPrice == null
              ? '—'
              : fx.symbol + ' ' + lastPrice.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' /' + perUnit}
            sub={window.pricedShareLow(lastParcela)
              ? `valor ÷ quantidade · apoiado em ${window.fmtPctSig(lastParcela)} do valor`
              : 'valor ÷ quantidade'}
            spark={presentes(priceSeries.slice(-12), 'v')}
            sparkKey="v"
            sparkColor="var(--viz-7)"
          />
        )}
        <window.KpiCardSpark
          label={rotuloParte}
          value={window.fmtPct(window.scalePresent(lastShare, 0.01))}
          sub={subParte}
          spark={presentes(shareSeries.slice(-12), 'v')}
          sparkKey="v"
          sparkColor="var(--viz-5)"
        />
      </div>

      {isStock ? (
        <>
          {/* Stock (herd): efetivo + participação, no value/price (a headcount has no money) */}
          <div className="grid-2">
            <div className="card">
              <window.SectionHeader
                overline={<>Série do efetivo · {famTag}</>}
                title={`${prod.name} · efetivo (${qtyScaled.label})`}
              />
              {semAnos ? graficoSemAnos
                : <window.LineChart data={qtyScaled.data} label={qtyScaled.label} valueKey="q" color={qColor} height={230} trend />}
            </div>
            <div className="card">
              <window.SectionHeader
                overline={comCesta ? 'Participação no efetivo · % do total da cesta'
                  : 'Participação no efetivo · % do efetivo de todos os rebanhos'}
                title={`Participação de ${prod.name} no efetivo`}
              />
              {semAnos ? graficoSemAnos
                : semParticipacao ? graficoSemParticipacao
                  : <window.LineChart data={shareSeries} label="% do efetivo" valueKey="v" color="var(--viz-5)" height={230} />}
            </div>
          </div>
          <p className="caption" style={{ margin: '4px 2px 0' }}>
            ⓘ O efetivo dos rebanhos é um <strong>estoque</strong> (nº de cabeças), não uma produção: não tem
            valor monetário nem preço, e <strong>não deve ser somado entre espécies</strong>.
          </p>
        </>
      ) : (
        <>
          {/* Value + quantity series */}
          <div className="grid-2">
            <div className="card">
              <window.SectionHeader
                overline={`Série de valor · ${monLabel}`}
                title={`${prod.name} · valor (${valScaled.label})`}
              />
              {semAnos ? graficoSemAnos
                : semValorNaJanela ? graficoSemValor
                  : <window.LineChart data={valScaled.data} label={valScaled.label} valueKey="v" color="var(--viz-1)" height={230} />}
            </div>
            <div className="card">
              <window.SectionHeader
                overline={<>Série de quantidade · {famTag}</>}
                title={`${prod.name} · quantidade (${qtyScaled.label})`}
              />
              {semAnos ? graficoSemAnos
                : <window.LineChart data={qtyScaled.data} label={qtyScaled.label} valueKey="q" color={qColor} height={230} />}
            </div>
          </div>

          {/* Implicit price + market share */}
          <div className="grid-2">
            <div className="card">
              <window.SectionHeader
                overline="Preço médio implícito · valor ÷ quantidade"
                title={`${fx.symbol} por ${perUnit} · ${yearStart}–${yearEnd}`}
              />
              {semAnos ? graficoSemAnos
                : semValorNaJanela ? graficoSemValor
                  : <window.LineChart data={priceSeries} label={fx.symbol + '/' + perUnit} valueKey="v" color="var(--viz-7)" height={220} trend />}
              {/* The price stands on the rows with both measures; a year where they hold too
                  little of the value says so, by name, as Parceiros does for a partner. */}
              <window.PartialSupportNote
                itens={precoParcial.map(d => window.partialSupportItem(d.y, parcelaDoPreco(d)))}
                substantivo="anos"
                base="do valor do ano"
                contexto={
                  <>
                    Nesses anos, parte do valor está em registros sem quantidade na unidade do
                    produto: em outra unidade, ou sem quantidade alguma.
                  </>
                }
                depois="A série de valor soma o ano inteiro." />
            </div>
            <div className="card">
              <window.SectionHeader
                overline={comCesta ? 'Participação na cesta · % do valor total'
                  : 'Participação no valor total · % do valor de todos os produtos'}
                title={`Participação de ${prod.name} ${comCesta ? 'na cesta' : 'no valor total'}`}
              />
              {semAnos ? graficoSemAnos
                : semValorNaJanela ? graficoSemValor
                  : semParticipacao ? graficoSemParticipacao
                    : <window.LineChart data={shareSeries} label={comCesta ? '% da cesta' : '% do valor total'} valueKey="v" color="var(--viz-5)" height={220} />}
            </div>
          </div>
        </>
      )}

      {/* UF ranking + ficha técnica */}
      <div className="grid-2">
        {hasGeo && (
        <div className="card">
          <window.SectionHeader
            overline={`Ranking de UFs ${isStock ? 'criadoras' : 'produtoras'}${ufAno ? ` · ${ufAno}` : ''}`}
            title={`Onde ${prod.name} ${isStock ? 'é criado' : 'é produzido'}`}
            action={<span className="caption">10 maiores · {ufScaled.label}</span>}
          />
          {ufRank.loading ? (
            <p className="caption" style={{ padding: '40px 4px', textAlign: 'center' }}>
              Carregando distribuição por UF…
            </p>
          ) : ufRank.error ? (
            <p className="caption" style={{ padding: '40px 4px', textAlign: 'center', color: 'var(--err, #b71c1c)' }}>
              Não foi possível carregar a distribuição por UF. Tente novamente.
            </p>
          ) : ufRows.length ? (
            <>
              <window.BarChart data={ufScaled.data} valueKey="_m" color={isStock ? qColor : 'var(--viz-2)'} height={320} />
              {ufSemValorNota}
              {ufZeroNota}
            </>
          ) : ufZero.length ? (
            // Rows came back and every one is at zero: the source registers the product
            // there, with nothing to rank. "Sem dados por UF" would deny the rows exist.
            <>
              <p className="caption" style={{ padding: '40px 4px', textAlign: 'center' }}>
                {isStock
                  ? `Nenhuma UF registra cabeças ${ufEmAno}, e o ranking é pelo efetivo.`
                  : `Nenhuma UF tem valor acima de zero ${ufEmAno}, e o ranking é pelo valor.`}
              </p>
              {ufZeroNota}
              {ufSemValorNota}
            </>
          ) : ufSemValor.length ? (
            // Rows came back, none with a value: the data exists, the convention does not reach
            // it. "Sem dados por UF" would say the product has no distribution at all.
            <p className="caption" style={{ padding: '40px 4px', textAlign: 'center' }}>
              Nenhuma UF tem valor nesta convenção {ufEmAno}, e o ranking é pelo valor.
            </p>
          ) : (
            // An empty read has no year: what it says holds for the whole period.
            <p className="caption" style={{ padding: '40px 4px', textAlign: 'center' }}>
              Sem dados por UF para este produto em {periodo}.
            </p>
          )}
        </div>
        )}
        <div className="card">
          <window.SectionHeader
            overline="Ficha técnica"
            title={prod.name}
          />
          <dl className="pp-spec">
            <dt>{codeLabel}</dt><dd className="tnum">{prod.code}</dd>
            <dt>Unidade nativa</dt><dd>{unidadeNativa}</dd>
            <dt>Família de unidade</dt><dd>{famInfo ? famInfo.label : 'não identificada'}</dd>
            {isStock && <><dt>Tipo de medida</dt><dd>Estoque (efetivo)</dd></>}
            <dt>Cobertura temporal</dt><dd className="tnum">{cobertura}</dd>
            {isStock
              ? <><dt>Efetivo{semAnos ? '' : ` (${last.y})`}</dt><dd>{fmtQty(last.q)}</dd></>
              : <><dt>Valor{semAnos ? '' : ` (${last.y})`}</dt><dd>{window.formatValue(window.scalePresent(last.v, 1e6), conv)}</dd></>}
            <dt>{rotuloParte}</dt><dd>{window.fmtPct(window.scalePresent(lastShare, 0.01))}</dd>
            {/* Since v1.49.0 'OK' means EXAMINED by the implied-price detector and cleared —
                the rows it could not score left for 'UNSCORED'. This spec sheet was the last
                screen still calling that share "Linhas íntegras", a label the rest of the
                product retired: on a PEVS produto it reads 18,2% and the researcher concludes
                four fifths of the acervo is broken. It is not — most of the remainder is an
                exact measured zero or a row under the materiality floor. The card now names
                what it MEASURES, and the line below it says what the rest is, so the missing
                share is never left unexplained (the same pairing ViewOverview's KPI uses). */}
            {qaRow && <><dt>Linhas examinadas sem ressalva</dt><dd>{window.fmtPct(qaRow.OK)}</dd></>}
            {qaRow && <><dt>Sem base para avaliar</dt><dd>{window.fmtPct(qaRow.UNSCORED)}</dd></>}
            {qaRow && !isStock && <><dt>Valor ausente</dt><dd>{window.fmtPct(qaRow.MISSING_VALUE)}</dd></>}
            {qaRow && isStock && qaRow.MISSING_QUANTITY != null && <><dt>Sem quantidade</dt><dd>{window.fmtPct(qaRow.MISSING_QUANTITY)}</dd></>}
          </dl>
        </div>
      </div>
    </>
  );
}

window.ViewProductProfile = ViewProductProfile;
