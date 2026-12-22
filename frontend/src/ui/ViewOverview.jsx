// ViewOverview — a digest of the other three perspectives.
// All datasets pass through window.applyFilters(summary) so KPIs,
// charts and the donut only reflect the rows the researcher selected.

// The count notes: a group refused for counting different things, and the count a
// value-less map leaves to another reading (countUnits.js).
import './CountUnitNotes.jsx';
// window.cestaPorUf (where an active basket's UF grid stands, v1.108.26), and the recorte's
// own composition (window.recorteProducts).
import './RecorteNote.jsx';
import './recorteProducts.js';

function ViewOverview({ families, summary, database, conventions }) {
  const conv      = conventions || window.DEFAULT_CONVENTIONS;
  const monLabel  = window.conventionMonetaryLabel(conv);
  const valAxis   = window.valueAxisLabel(conv);
  // ufData is in the banco's OWN base currency (USD for COMEX/Comtrade), so scale
  // it with the base-aware factor — convFactor alone leaves a US$ magnitude under
  // R$ when a USD-native banco switches display to BRL. base=BRL → unchanged.
  const baseCcy   = window.canonCurrencyFor ? window.canonCurrencyFor(database) : 'BRL';
  const ufFactor  = window.convFactorFor(baseCcy, conv);

  const filtered = window.applyFilters(summary || {}, database);
  // Monetary-reform years that apply to the ACTIVE convention (empty outside nominal R$
  // — the seam decides, having already resolved the column). See seriesUtils.
  const eraBreaks = window.valueEraBreaksFor(database);

  // ts.v is in R$ bi; scale to absolute.
  const ts        = filtered.ts.map(d => ({ ...d, v: window.scalePresent(d.v, 1e9) }));

  // Partial-latest-year detection. A monthly banco (COMEX) publishes the current
  // year month-by-month, so its latest year covers only a few months; a raw YoY of
  // that partial year vs a full prior year looks like a crash. We do NOT hide it by
  // computing on an earlier "complete" year — that would show a value for a period
  // the researcher did not select. Per the product rule, the KPI/YoY ALWAYS reflect
  // the user's selected window (latest year included); when that year is partial we
  // only MARK it "(parcial)" and explain the comparison is not like-for-like.
  const meta        = (window.dataStore && window.dataStore.meta)
    ? window.dataStore.meta(database) : null;
  const latestMeta  = (meta && meta.latest) || null;
  const lastPoint   = ts[ts.length - 1] || { v: null, q_mass: 0, q_vol: 0, y: null };
  const partialLatest =
    !!latestMeta &&
    latestMeta.yearComplete === false &&
    lastPoint.y != null &&
    (latestMeta.completeYear == null || lastPoint.y > latestMeta.completeYear) &&
    ts.length >= 2;
  const partialYr = partialLatest ? lastPoint.y : null;
  // Compute over EXACTLY the selected window — latest year included, never dropped.
  // `null`, not 0, in the empty frame: a window with no year of the series has no quantity, and
  // the stub's zeros read "0 t" on the card.
  const last      = ts[ts.length - 1] || { v: null, q_mass: null, q_vol: null, q_count_flow: null, y: null };
  // The year before the last, or null when the window holds one year of the series. It fell
  // back to `last`, and the card compared a year with itself: "+0,0% · 2024 vs. 2024" (v1.108.25).
  const prev      = ts.length >= 2 ? ts[ts.length - 2] : null;
  const first     = ts[0] || last;
  // null (= '—' on screen) when the endpoints are not comparable; see seriesUtils.
  // The accumulated one is built by window.deltaTitle straight from (first, last), which already
  // adds the REASON for the refusal — hence there is no deltaTotV here.
  const deltaV    = window.deltaPctIn(prev, last, eraBreaks);
  // The counted PRODUCTION of the basket (eggs, fruits) — the one count a headline can
  // carry: a year's flow, of ONE thing counted. The herd is a stock and stays out of the
  // strip (see the note under it); a group whose products count different things has no
  // headline at all (CountRefusedNote). countUnits.js.
  const countGroups = filtered.countGroups || [];
  const flowCount = countGroups.find(g => g.total === 'flow' && !g.mixed) || null;
  // The change of each quantity family, named once: the number on the card and the
  // direction of the arrow must come from the SAME computation. Comparing `last.q >= prev.q` colours the
  // arrow from another quantity, and the two only diverge where it matters — in absence,
  // where `null >= null` is true and painted the dash itself green.
  const dMass     = window.deltaPctOf(prev, last, 'q_mass');
  const dVol      = window.deltaPctOf(prev, last, 'q_vol');
  const dCount    = flowCount ? window.deltaPctOf(prev, last, 'q_count_flow') : null;
  const spark12   = ts.slice(-12);
  // Year tag that marks the latest year "(parcial)" wherever it is shown.
  const yTag      = (y) => `${y ?? ''}${partialLatest && y === partialYr ? ' (parcial)' : ''}`;
  // "2025 vs. 2024", or the one-year sentence, or "sem dados na janela": one subtitle for
  // the four cards that compare the last year with the one before.
  const subVs     = window.subVsAnterior(prev, last, yTag);
  // basket × UF can't be combined until the product×UF cube loads (dataFilters.js):
  // the value would silently drop the basket, so hold it at a loading state instead.
  const comboPending = !!filtered.geoComboPending;
  // A sub-UF narrowing whose mesh or município cube FAILED (v1.108.1), or the basket's UF cube
  // failing beside a UF subset (v1.108.2). Not pending — nothing is coming — and no number
  // here can honour the selection: the un-narrowed ones would be data the filter excludes.
  // Held like the pending state, with a dash instead of an ellipsis, and the series card says
  // why. (Until then a failure read as pending, and the strip said "cruzando produto × UF…"
  // for good.)
  const recorteFalhou = filtered.subUfLoadError || null;
  const falha = recorteFalhou || filtered.geoComboLoadError || null;
  const segura = comboPending || !!falha;
  const kpiVal = (fmt) => (falha ? '—' : comboPending ? '…' : fmt);
  const kpiSub = (fmt) => (recorteFalhou
    ? 'recorte sub-UF não carregado'
    : falha ? 'produto × UF não carregado'
    : comboPending && filtered.subUfRequested ? 'carregando o recorte sub-UF…'
    : comboPending ? 'cruzando produto × UF…' : fmt);
  // Under a sub-UF recorte the composition is the RECORTE's (one year of the município
  // reader), never the national per-product series (v1.108.2). Null without a recorte.
  const recorteProds = window.recorteProducts
    ? window.recorteProducts(filtered, summary || {}, database, conv) : null;

  // Quality digest. It reads the FULL list, not the one cut by the flag chips: this card
  // declares itself "acervo do banco" in its own subtitle, and a number of the acervo does not change
  // because the reader unchecked a chip. Before, unchecking "Sem base para avaliar" made the card read
  // "99,6%" with the subtitle still saying "acervo do banco" — right as arithmetic,
  // answering another question. The chips stay in force in the Qualidade perspectiva, which is
  // where they choose what to look at.
  const qFlags    = filtered.qualityFlagsFull || filtered.qualityFlags;
  const okFlag    = qFlags.find(f => f.id === 'OK');
  const okShare   = okFlag ? okFlag.share : 0;
  const okCount   = okFlag ? okFlag.count : 0;
  // Since v1.49.0 'OK' means EXAMINED by the implied-price detector and without
  // caveat — the rows it could not score moved to 'UNSCORED'. That brought down
  // the number from 99,8% to 33,5% in PAM, and the old label ("Linhas íntegras") would now
  // sound as if two thirds of the acervo were broken. They are not: most
  // is empty cube cells (a município that does not produce that) and value below the
  // materiality floor. The card names what it MEASURES, and the line below says what the rest is.
  const naoAvaliada = qFlags.find(f => f.id === 'UNSCORED');
  const naoAvaliadaShare = naoAvaliada ? naoAvaliada.share : 0;
  // The SAME fraction weighted by money (v1.56.0). Without it the card tells only half the
  // story: in PEVS, 81,6% of the ROWS were not scored and 0,7% of the VALUE — because what
  // the detector skips is empty cells of the IBGE cube and shipments below the materiality
  // floor, numerous and economically irrelevant. "33,5%" alone tells the
  // researcher that two thirds of the acervo were not examined: true about the ROWS,
  // false about the SUBJECT.
  // "Examinado" includes what the detector looked at AND FLAGGED (outlier, problemático): those
  // rows went through the examination. Using only the OK valueShare would underestimate — in PEVS it would give
  // 79% instead of 99,3% — and would put a number under a label that names something else.
  //
  // We sum the EXAMINED flags instead of doing `1 - UNSCORED`. The complement looks like the
  // same computation and is not: incompleto, absent value/quantity/weight and inconsistent area
  // also never went through the detector, and the complement counted them as examined. In
  // COMTRADE that is 0,893% of the value (measured in production 2026-09-08). `sumPresent`, not `+`:
  // in a banco with no value at all the fraction is NULL, and summing null as zero would assert that
  // no money went through the examination when the right answer is "não há base para a fração".
  const valorExaminado = window.sumPresent(
    qFlags
      .filter(f => window.EXAMINED_FLAGS.includes(f.id))
      .map(f => f.valueShare)
  );

  // "UFs cobertas" must count REAL Brazilian states only. For a trade banco
  // (COMEX) ufData includes non-state pseudo-origins (ND/EX/ZN/CB/RE/MC…) that
  // are not UFs, so counting every row with value>0 yielded a nonsensical 32/27.
  // The backend now flags each row `real` (true = Brazilian UF); we count those.
  // Fallback (older payloads / synthetic data lacking `real`): intersect with the
  // canonical 27-UF registry (window.UF_DATA) so pseudo-codes never inflate it.
  const isRealUf  = u => (u.real != null ? u.real : window.isCanonicalUf(u.uf));
  const realUfs   = filtered.ufData.filter(isRealUf);
  // A value-less basket (the livestock herd — a stock) has R$ 0 everywhere, so the geo
  // digest must read a COUNT instead; reading value would give an empty map + 0/27 UFs
  // covered. ONE count group, never their sum: the herd first, else the counted
  // production — and the other one is named under the map. A value-bearing basket is
  // unaffected (countGeo stays null).
  const anyValue  = realUfs.some(u => u.value > 0) || ts.some(d => d.v > 0);
  const countGeo  = (!anyValue && families.includes('count'))
    ? window.countGroupWithData(countGroups, realUfs) : null;
  const onCount   = !!countGeo;
  // No `|| 0`: a UF with no figure is not a UF at zero (v1.108.26). topPositive leaves both out,
  // and the tile writes "—" for one and "0" for the other.
  const geoVal    = u => (onCount ? u[countGeo.key] : u.value);
  // "Cobertura geográfica da seleção" is the hero's "UFs cobertas": applyFilters' one count
  // (v1.108.21), held with the same marks — "…" while the grid that honours the selection is on
  // its way, "—" when it failed. Until then this card counted the map's rows on its own: with no
  // basket those were the banco's latest year whatever the period, and it never waited for the
  // basket's cube, so PAM's açaí over 1990–2000 read "27 / 27" until the cube landed.
  const ufCoveredLabel = filtered.ufsCoveredLoadError ? '—'
    : filtered.ufsCoveredLoading ? '…'
    : Number.isFinite(filtered.ufsCovered) ? filtered.ufsCovered
    : '—';
  // Denominator = real UFs in the banco's full set, capped at the canonical 27.
  const ufTotalReal = Number.isFinite(filtered.ufsTotal) ? filtered.ufsTotal : 27;
  // Only UFs that produced: a UF at zero (PAM publishes a zeroed row for every município) or
  // with no figure is not one of the "3 maiores" (v1.108.22).
  const top3      = window.topPositive(realUfs, geoVal, 3);
  const hasGeo    = filtered.ufDataFull.length > 0;
  // The tile map is scoped to the latest UF year IN the window, which can fall short
  // of yearEnd (future/partial endDate). Label it with the data's OWN year so the
  // caption never diverges from what's plotted (FINDING #1).
  const mapYear    = filtered.ufLatestYear != null ? filtered.ufLatestYear : filtered.yearEnd;
  // Mark "(parcial)" when EITHER the UF data lags the window end (ufYearPartial)
  // OR the map year is the calendar-partial latest year (FINDING #3 signal), so
  // the spatial snapshot is as honest as the time-series point.
  const mapPartial = filtered.ufYearPartial || (partialLatest && mapYear === partialYr);
  const mapYearTag = mapPartial ? `${mapYear} (parcial)` : `${mapYear}`;
  // The composition's ONE year, as applyFilters chose it: the latest of the window in which a
  // product of value has a point (v1.108.25). The card named the window's end while each
  // product entered with its own last point, so the slices could mix years under the label of
  // none of them. Marked partial like the map and the series; null when no product of value
  // has a point in the window.
  const compAno = window.rotuloDoAno(database, filtered.compositionYear);

  const massFamily = families.includes('mass');
  const volFamily  = families.includes('volume');
  const countFamily = families.includes('count');  // PPM livestock head / eggs, PAM fruits
  // The herd never gets a headline: heads are not additive across species, so a total
  // over the basket's species is a blend. The strip points to the per-species Rebanho view
  // instead. Until v1.108.0 the count headline was the WHOLE family (herd + eggs), so it
  // was hidden whenever a herd was in the basket; it now reads only the counted production,
  // which a herd beside it no longer contaminates.
  const hasStock = countGroups.some(g => g.total === 'stock');

  return (
    <>
      <window.UnitFamilyBanner families={families} comCesta={!!filtered.basketNarrows} />
      <window.RecorteNote recorte={filtered.recorteFormas} semMunicipio={filtered.recorteSemMunicipio} />

      {/* KPI strip */}
      <div className="kpi-row">
        <window.KpiCardSpark
          label={`Valor total · ${monLabel}`}
          value={kpiVal(window.formatValue(last.v, conv))}
          delta={segura || !prev ? null : window.fmtSigned(deltaV)}
          deltaPositive={window.deltaUp(deltaV)}
          sub={kpiSub(subVs)}
          spark={segura ? null : window.convertSeries(spark12, conv)}
          sparkKey="v"
          sparkColor="var(--viz-1)"
        />
        {massFamily && (
          <window.KpiCardSpark
            label={<>Quantidade · <window.UnitFamilyTag family="mass" conv={conv}/></>}
            value={kpiVal(window.formatMassQty(last.q_mass, conv))}
            delta={segura || !prev ? null : window.fmtSigned(dMass)}
            deltaPositive={window.deltaUp(dMass)}
            sub={kpiSub(subVs)}
            spark={segura ? null : spark12}
            sparkKey="q_mass"
            sparkColor="var(--viz-2)"
          />
        )}
        {volFamily && (
          <window.KpiCardSpark
            label={<>Quantidade · <window.UnitFamilyTag family="volume" conv={conv}/></>}
            value={kpiVal(window.formatVolumeQty(last.q_vol, conv))}
            delta={segura || !prev ? null : window.fmtSigned(dVol)}
            deltaPositive={window.deltaUp(dVol)}
            sub={kpiSub(subVs)}
            spark={segura ? null : spark12}
            sparkKey="q_vol"
            sparkColor="var(--viz-4)"
          />
        )}
        {countFamily && flowCount && (
          <window.KpiCardSpark
            label={<>Quantidade · <window.UnitFamilyTag family="count" conv={conv}
                                                         unit={window.countGroupUnit(flowCount, conv)}/></>}
            value={kpiVal(window.formatCountQty(last.q_count_flow, conv,
                                                window.countGroupUnit(flowCount, conv)))}
            delta={segura || !prev ? null : window.fmtSigned(dCount)}
            deltaPositive={window.deltaUp(dCount)}
            sub={kpiSub(subVs)}
            spark={segura ? null : spark12}
            sparkKey="q_count_flow"
            sparkColor="var(--viz-9)"
          />
        )}
        {/* Quality is a banco-wide (acervo) figure, and now literally so: it reads
            qualityFlagsFull, so NOTHING in the filter menu narrows it — not the
            basket/UF/period (the API has no per-basket quality) and not the flag
            chips either. The other KPIs in this strip ARE filtered, so the scope is
            marked in the sub-line rather than presenting an acervo % as if it were
            scoped to the active selection ("no invisible filtering"). */}
        <window.KpiCardSpark
          label="Linhas examinadas sem ressalva"
          // Every share here is a part of the acervo: fmtPctPart rounds it neither to zero nor
          // to the whole (v1.108.28), as in the card below.
          value={window.fmtPctPart(okShare)}
          sub={okCount
            // fmtRows, the panel's row counter, as in the card below (v1.108.28):
            // `(n / 1e6).toFixed(1)` wrote PEVS's 312.426 rows as "0,3 mi", and fewer than
            // 50 mil as "0,0 mi", beside a card that says "312 mil".
            ? `${window.fmtRows(okCount)} linhas · acervo do banco`
              // The coverage in VALUE comes first when it exists: it is what says whether the
              // number above is cause for concern. `!= null` and not truthy — 0% is a
              // measured fraction and has to appear.
              // Short of the whole it never reads "100,0%": PAM's 99,938% is 0,012 point
              // from where one decimal would round it up (2026-11-29).
              + (valorExaminado != null
                ? ` · ${window.fmtPctPart(valorExaminado)} do valor examinado`
                : '')
              + (naoAvaliadaShare > 0
                ? ` · ${window.fmtPctPart(naoAvaliadaShare)} das linhas sem base para avaliar`
                : '')
            : '“Sem ressalva” fora do filtro · acervo do banco'}
          spark={filtered.qualityTs.slice(-12)}
          sparkKey="ok"
          sparkColor="var(--ok)"
        />
      </div>

      {countFamily && hasStock && (
        <p className="caption" style={{ margin: '-4px 2px 8px' }}>
          ⓘ O <strong>efetivo dos rebanhos</strong> (cabeças) não entra como um KPI agregado aqui —
          cabeças não são somáveis entre espécies. Veja a perspectiva <strong>Rebanho</strong> para a
          composição e a evolução por espécie.
        </p>
      )}
      {countFamily && (
        <div style={{ margin: '-4px 2px 8px' }}>
          <window.CountRefusedNote groups={countGroups} database={database} marginTop={0} />
        </div>
      )}

      {/* Hero: timeseries + composition */}
      <div className="grid-2">
        <div className="card">
          {(() => {
            const series = window.convertSeries(ts, conv);
            const max = Math.max(...series.map(d => d.v), 0);
            const { data, label } = window.scaleSeries(series, max, conv, 'v', valAxis);
            return (
              <>
                <window.SectionHeader
                  overline={`Série histórica · ${filtered.yearStart}–${yTag(filtered.yearEnd)} · ${monLabel}`}
                  title={falha ? 'Variação acumulada: —'
                    : comboPending ? 'Variação acumulada: …' : window.deltaTitle('Variação acumulada', first, last, {
                    breaks: eraBreaks,
                    motivo: window.valueGapMotivo && window.valueGapMotivo(window.valueGapFor(database), conv),
                  })}
                />
                {falha ? (
                  <window.LoadErrorNote error={falha} />
                ) : comboPending ? (
                  <p className="caption" style={{ padding: '24px 4px', textAlign: 'center' }}>
                    {filtered.subUfRequested
                      ? <>Carregando o <strong>recorte territorial</strong>…</>
                      : <>Cruzando o filtro de <strong>produtos</strong> com o de <strong>UFs</strong>…</>}
                  </p>
                ) : (
                  <window.LineChart data={data} label={label} valueKey="v" color="var(--viz-1)" height={240} />
                )}
                {!segura && partialLatest && (
                  <p className="caption" style={{ padding: '8px 4px 0' }}>
                    <strong>{partialYr} (parcial):</strong> o ano mais recente cobre apenas
                    {' '}{latestMeta?.monthsInLatestYear ? `${latestMeta.monthsInLatestYear} ${latestMeta.monthsInLatestYear === 1 ? 'mês' : 'meses'}` : 'parte do ano'}.
                    Os valores e a variação anual acima refletem esse ano parcial, conforme o período que você
                    selecionou — a comparação com o ano anterior (completo) não é direta.
                  </p>
                )}
              </>
            );
          })()}
        </div>

        <div className="card">
          {(() => {
            const action = (
              <span className="caption">{filtered.selectedProducts.length} de {filtered.productsTotal} produtos</span>
            );
            const aviso = (texto) => (
              <p className="caption" style={{ padding: '24px 4px', textAlign: 'center' }}>{texto}</p>
            );
            // The Donut labels each slice by `name`. Without disambiguating, two halves of
            // PEVS that share a name become two slices with the SAME label — "Madeira em
            // tora 57%" and "Madeira em tora 7%" — and the reader does not know which is which. It does not
            // merge anything (the key is the index), but it informs just as badly.
            // The donut and, under it, every basket product it leaves out, each list with its
            // reason: value zero (v1.108.24 — açaí × RS came in as "Açaí 0%" beside soja),
            // no value in this convention, no data in the year, a herd (v1.108.25 — these left
            // the card unnamed). Labelled along with the slices, because a name that repeats
            // across the lists also needs PEVS's half. `vazio` stands in for a donut
            // with no slice, and the lists still say why. `onde` says where the source has no row
            // ("nos municípios do recorte"); empty for the national composition. `ondeOperacao`
            // is the place of the products COMEX's rule set at zero, with no operation in the
            // year (`semOperacao`), in the sentence Geografia gives the places with none
            // (ForaDoRanking): the selected UFs under a UF subset.
            const composicao = (fatias, fora, ano, vazio, onde = '', ondeOperacao = onde) => {
              const listas = [fora.zero, fora.semOperacao, fora.semValor, fora.semDado, fora.rebanho]
                .map((l) => l || []);
              const rotulados = window.labelProductRows([...fatias, ...listas.flat()], database);
              let i = fatias.length;
              const [zero, semOperacao, semValor, semDado, rebanho] = listas.map((l) => {
                const nomes = rotulados.slice(i, i + l.length).map((p) => p.name || p.code)
                  .sort((a, b) => a.localeCompare(b, 'pt-BR'));
                i += l.length;
                return nomes;
              });
              const um = (l) => l.length === 1;
              const entra = (l) => (um(l) ? 'entra' : 'entram');
              const emAno = ano != null ? ` em ${ano}` : '';
              return (
                <>
                  {fatias.length > 0
                    ? <window.Donut data={rotulados.slice(0, fatias.length)} size={180} valueKey="share" />
                    : aviso(vazio)}
                  <window.CollapsingNameList
                    titulo={`Valor zero${emAno}`} itens={zero} substantivo="produtos"
                    regra={`A fonte ${um(zero) ? 'o registra' : 'os registra'} nesse ano com valor zero, `
                      + `por isso não ${entra(zero)} na composição.`} />
                  <window.CollapsingNameList
                    titulo={`Nenhuma operação registrada${emAno}`} itens={semOperacao}
                    substantivo="produtos"
                    regra={'A fonte registra toda operação, e não há operação '
                      + `${um(semOperacao) ? 'dele' : 'deles'}${ondeOperacao} nesse ano. O valor `
                      + `é zero, por isso não ${entra(semOperacao)} na composição.`} />
                  <window.CollapsingNameList
                    titulo="Sem valor nesta convenção" itens={semValor} substantivo="produtos"
                    regra={`${um(semValor) ? 'Não tem' : 'Não têm'} valor nesta convenção${emAno}, `
                      + `por isso não ${entra(semValor)} na composição.`} />
                  <window.CollapsingNameList
                    titulo={`Sem dado${emAno}`} itens={semDado} substantivo="produtos"
                    regra={`A fonte não traz ${um(semDado) ? 'esse produto' : 'esses produtos'}${onde} nesse ano, `
                      + `por isso não ${entra(semDado)} na composição.`} />
                  <window.CollapsingNameList
                    titulo="Efetivo de rebanho" itens={rebanho} substantivo="espécies"
                    regra="O efetivo é um estoque, sem valor monetário, e não entra na composição." />
                </>
              );
            };
            // A year with no slice: every product of value is at zero (the source's, or COMEX's
            // rule's with no operation) or has no value there.
            // "da cesta" only when a basket narrows the banco (filtered.basketNarrows). With none,
            // the products are the whole banco's (basketProducts gives them all), and until
            // 2026-12-12 these sentences named a basket nobody chose: a convention with no value
            // in the year, or municípios that record only herds, reached them with no basket.
            const daCesta = filtered.basketNarrows ? ' da cesta' : '';
            const semFatiaNoAno = (fora, ano) => (
              (fora.zero || []).length || (fora.semOperacao || []).length
              ? `Nenhum produto${daCesta} tem valor acima de zero em ${ano}.`
              : `Nenhum produto${daCesta} tem valor em ${ano} na convenção escolhida.`);
            const soRebanho = filtered.basketNarrows
              ? 'A cesta só tem efetivo de rebanho, que não tem valor monetário.'
              : 'O recorte só tem efetivo de rebanho, que não tem valor monetário.';
            if (!recorteProds) {
              // Under a UF subset the slices are the selected UFs' (v1.108.3). While their read
              // is on its way, or after it failed, there is no slice to draw — the national
              // ones would be Brazil's under the UF chip — and the card says which.
              const porUf = window.seriesPorUf(filtered);
              const segurada = !!porUf && porUf.estado !== 'nacional';
              const fora = filtered.topProductsLeftOut || { zero: filtered.topProductsZero };
              const selecionados = filtered.selectedProducts.length;
              // An empty composition is not always an empty basket: a UF can produce none of
              // the products selected, and that is a measurement, not a filter left empty.
              const semFatias = selecionados === 0
                ? 'Nenhum produto selecionado nos filtros.'
                : (fora.rebanho || []).length === selecionados ? soRebanho
                : (filtered.basketNarrows ? 'Os produtos selecionados' : 'Os produtos do banco')
                  + ' não têm valor registrado'
                  + (filtered.productUfRequested ? ' nas UFs escolhidas' : '') + ' no período.';
              return (
                <>
                  <window.SectionHeader overline={compAno ? `Composição · ${compAno}` : 'Composição'}
                                        title="Participação por produto" action={action} />
                  {segurada
                    ? aviso(porUf.texto)
                    : compAno == null && filtered.topProducts.length === 0
                      ? aviso(semFatias)
                      : composicao(filtered.topProducts, fora, compAno,
                        semFatiaNoAno(fora, compAno), '',
                        filtered.productUfRequested ? window.naUfEscolhida(summary) : '')}
                  {porUf && porUf.estado === 'nacional' && (
                    <window.NotApplicableNote note={{ porUf: porUf.texto }} />
                  )}
                </>
              );
            }
            // Under a sub-UF recorte: the recorte's own products in ONE year (the latest in
            // which its municípios have a row), never the national series (v1.108.2). The
            // herd is a stock with no value, so it is no slice of a value composition: it is
            // named under the donut (v1.108.25), as the products of value left out are.
            const r = recorteProds;
            const lidos = r.products || [];
            const linha = (p) => ({ code: p.code, name: p.name, tabela: p.tabela, value: p.value });
            const linhas = lidos.filter((p) => p.measure_kind !== 'stock').map(linha);
            const fatias = window.compositionSlices(linhas);
            // Every product of the basket lands in ONE place, as in the national composition
            // (v1.108.26). The read returns a row only for what the recorte's municípios record
            // that year, so a basket product they do not record left the card unnamed. The herd
            // is named whole, as there: a stock is no slice whether or not the recorte has it.
            // One rule with Perfil do território (dataFilters.js, v1.108.27).
            const mesmo = window.sameProduct;
            const cesta = window.basketProducts(filtered);
            const ehRebanho = (p) => p.measure_kind === 'stock';
            const rebanho = cesta.filter(ehRebanho);
            lidos.filter(ehRebanho).forEach((p) => { if (!rebanho.some((x) => mesmo(x, p))) rebanho.push(p); });
            const fora = {
              ...window.compositionLeftOut(linhas),
              semDado: cesta.filter((p) => !ehRebanho(p) && !lidos.some((x) => mesmo(x, p)))
                .map((p) => linha({ ...p, value: null })),
              rebanho: rebanho.map(linha),
            };
            // No slice because no product of value has a row there: the recorte's municípios
            // record only the herd. "A cesta só tem efetivo de rebanho" would be false.
            const vazioRecorte = linhas.length ? semFatiaNoAno(fora, r.year)
              : `Os municípios do recorte não registram em ${r.year} nenhum produto${daCesta} com valor monetário.`;
            return (
              <>
                <window.SectionHeader
                  overline={r.year != null
                    ? `Composição · ${r.year} · municípios do recorte`
                    : 'Composição · municípios do recorte'}
                  title="Participação por produto" action={action} />
                {/* The recorte's own failure is already announced on the series card; this
                    card names it in a line. A failure of THIS read gets the full note. */}
                {recorteFalhou ? aviso('Não foi possível carregar o recorte territorial.')
                  : r.loadError ? <window.LoadErrorNote error={r.loadError} />
                  : r.loading ? aviso('Carregando a composição dos municípios do recorte…')
                  : r.unavailable ? aviso('Este banco não tem a composição por produto abaixo da UF.')
                  : r.products.length === 0
                    ? aviso(`Os municípios do recorte não registram nenhum produto${daCesta} no período.`)
                  : linhas.length === 0 && fora.semDado.length === 0 ? aviso(soRebanho)
                  : composicao(fatias, fora, r.year, vazioRecorte, ' nos municípios do recorte')}
              </>
            );
          })()}
        </div>
      </div>

      {/* Geo digest + quality digest */}
      <div className="grid-2">
        {hasGeo && (
        <div className="card">
          {(() => {
            // Only REAL UFs reach the tile map: a trade banco's ufData carries
            // non-state pseudo-origins (ND/EX/ZN…) with no tile col/row, which the
            // BrazilTileMap would position at `undefined * cell = NaN` (FINDING #4/#5).
            // Measure-aware: a value-less basket maps ONE count group (the herd's heads,
            // else the counted production) instead of an all-zero value. geoVal already
            // selects the right field; the unit names what is counted.
            const geoMul  = onCount ? window.countQtyMul(conv) : (1e6 * ufFactor);
            const geoUnit = onCount ? window.countGroupUnit(countGeo, conv) : valAxis;
            const geoWhat = !onCount ? 'Valor' : countGeo.total === 'stock' ? 'Efetivo' : 'Quantidade';
            // scalePresent: `null * geoMul` is 0, and the tile of a UF with no value in this
            // convention read as a UF at R$ 0 (v1.108.26).
            const ufRows = realUfs.map(u => ({
              ...u,
              value: window.scalePresent(geoVal(u), geoMul),
            }));
            // A sub-UF recorte on its way, or failed, has no grid to draw: the tiles came out
            // blank while it loaded and with an "R$ 0 – 0" legend after it failed, both of
            // which read as a measured empty map (v1.108.2). The map waits, or says it failed.
            // So does an active basket's UF grid (v1.108.26): until its cube lands, or after it
            // failed, it has no row, and until then the tiles drew the whole banco under the
            // basket's chip (PAM, açaí × AP + RS: RS at R$ 51 bi for 5 to 15 s).
            // The title names no metric meanwhile: which one the map draws (the value, or a
            // herd's heads) is read off the rows it is waiting for.
            const cesta = window.cestaPorUf(filtered);
            const mapaFalhou = !!filtered.subUfLoadError || (!!cesta && cesta.estado === 'falha');
            const mapaEspera = !mapaFalhou && (!!filtered.subUfLoading || !!cesta);
            if (mapaEspera || mapaFalhou) {
              return (
                <>
                  <window.SectionHeader overline="Distribuição geográfica"
                                        title="Mapa por UF"
                                        action={<span className="caption">{mapaFalhou ? '—' : '…'}</span>} />
                  <p className="caption" style={{ padding: '24px 4px', textAlign: 'center' }}>
                    {filtered.subUfLoadError ? 'Não foi possível carregar o recorte territorial.'
                      : filtered.subUfLoading ? 'Carregando o recorte territorial…'
                      : cesta.texto}
                  </p>
                </>
              );
            }
            return (
              <>
                <window.SectionHeader
                  overline={`Distribuição geográfica · ${mapYearTag}`}
                  title={`${geoWhat} por UF · ${geoUnit}`}
                  action={
                    <span className="caption">
                      {top3.length ? '3 maiores: ' + top3.map(u => u.uf).join(' · ') : '—'}
                    </span>
                  }
                />
                {/* RAW values + base unit: the tile map formats each UF with its OWN compact
                    magnitude (per-tile), so the global auto-scale — which floored small UFs to
                    "0" when ON — is intentionally NOT applied to the map. */}
                {/* Clicking a UF filters the whole dashboard to it (click again to
                    clear) — the same gesture the Geografia map offers. Safe here
                    because this map reads applyFilters' state-filtered ufData, so it
                    actually reacts to the click. */}
                <window.BrazilTileMap
                  data={ufRows}
                  valueKey="value"
                  label={geoUnit}
                  onSelect={window.tileSelectHandler && window.tileSelectHandler(summary)}
                  selectedUf={window.selectedSingleUf && window.selectedSingleUf(summary)}
                />
                {filtered.ufYearPartial && (
                  <p className="caption" style={{ padding: '8px 4px 0' }}>
                    <strong>{mapYear} (parcial):</strong> o último ano com dados por UF fica antes do
                    fim do período ({filtered.yearEnd}); o mapa mostra {mapYear}.
                  </p>
                )}
                {onCount && (
                  <window.CountLeftOutNote groups={countGroups} shown={countGeo} database={database} />
                )}
              </>
            );
          })()}
        </div>
        )}

        <div className="card">
          {/* Two scopes in one card, each named (v1.108.3). The rows below are the banco's
              whole collection — no filter narrows them; the flag chips only pick which rows
              appear — exactly like the KPI beside it, which already said "acervo do banco".
              The overline said "agregado", which read as "aggregated over my selection"
              under a UF chip. The coverage line in the title IS the selection's. */}
          <window.SectionHeader
            overline="Qualidade dos dados · acervo do banco"
            title={hasGeo
              // Held while unresolved: an unresolved grid's 0 would read "covers no UF"
              // (v1.108.1).
              ? ('Cobertura geográfica da seleção: ' + ufCoveredLabel + ' / ' + ufTotalReal + ' UFs')
              : 'Distribuição das marcas de qualidade'}
            action={<span className="caption">{filtered.qualityFlags.length} de {window.QUALITY_FLAGS.length} marcas</span>}
          />
          <div className="qa-summary">
            {/* The panel's row counter and a share that rounds neither to zero nor to the
                whole (v1.108.28). The count was written in thousands with no decimal and the
                share with one, so a marca with fewer than 500 rows and under 0,05% read
                "0k 0,0%", as if it had none: 12 marcas in four bancos (2026-11-29), and in
                PAM, PEVS, PPM and COMEX every "provavelmente errado" marca among them — the
                rows that most need a look (only COMTRADE has them above a thousand rows).
                fmtRows writes a count below a thousand whole, as the hero does. */}
            {filtered.qualityFlags.map(f => (
              <div key={f.id} className="qa-row">
                <span className="qa-dot" style={{ background: f.color }}></span>
                <span className="qa-label">{f.label}</span>
                <span className="qa-count tnum">{Number.isFinite(f.count) ? window.fmtRows(f.count) : '—'}</span>
                <span className="qa-share tnum">{window.fmtPctPart(f.share)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

window.ViewOverview = ViewOverview;
