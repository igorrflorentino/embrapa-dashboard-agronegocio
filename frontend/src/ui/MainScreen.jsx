// MainScreen — thin router that picks the right view component
// for the active perspective (topnav) or info page (sidebar).

// `controls` = the filter + convenções-métricas bars, built by main.jsx and rendered HERE,
// directly under each screen's page-hero. They used to render as siblings ABOVE MainScreen,
// which placed two blocks of controls before the page's own <h1> (the only heading on the
// page) — bad for heading navigation and tab order, and it pushed the hero far down. main.jsx
// still owns their state/wiring and their render conditions; this component only places them.
// Rendered in every branch that showed them before, so their visibility is unchanged.

// window.crossAnalysis: which perspective a selection belongs to (`analysisPick`, below).
import './crossAnalysis.js';

// `analysisPick` / `pickAnalysis`: the agrupamento and the UF of the five analytical cross
// perspectives, owned by main.jsx (v1.108.64). Without `pickAnalysis` (a test that mounts this
// alone) each perspective keeps the choice in its own state, as before.
function MainScreen({ filters, view = 'overview', database = 'ibge_pevs', infoPage = null, basket = null, conventions = null, setDatabase = null, crossState = null, setCrossState = null, territoryCompare = null, setTerritoryCompare = null, analysisPick = null, pickAnalysis = null, controls = null }) {
  const VIEW_LABEL = Object.fromEntries(
    (window.VIEW_GROUPS || []).flatMap(g => g.views.map(v => [v.id, v.label]))
  );
  const BANCO_LABEL = Object.fromEntries((window.BANCOS || []).map(b => [b.id, b.short]));
  const BANCO_SUB   = Object.fromEntries((window.BANCOS || []).map(b => [b.id, b.sub]));
  const BANCO_PROV  = Object.fromEntries(
    (window.BANCOS || [])
      .filter(b => b.status === 'live')
      .map(b => [b.id, { source: b.short, table: window.bancoTable(b.id), ...b.prov }])
  );

  // Compute active unit families from the basket
  const families = window.familiesInBasket(basket, database);

  // ---- Info pages (sidebar) ----
  if (infoPage === 'glossary') {
    return (
      <div className="screen">
        <div className="page-hero">
          <div>
            <div className="overline">Informações</div>
            <h1 className="page-title">Glossário global</h1>
            <p className="page-sub">
              Pesquise termos, códigos e colunas em todos os bancos do painel.
              Filtre por categoria ou banco de origem.
            </p>
          </div>
        </div>
        <window.Glossary scope="global" />
      </div>
    );
  }

  // Engenharia de atributos — the per-code industrialization editor (researcher-editable,
  // gated by the enable_curation dbt var). ?ip=curation is the legacy alias for it.
  if (infoPage === 'enrich_industrial' || infoPage === 'curation') {
    return (
      <div className="screen" data-screen-label="Engenharia de atributos · Nível de industrialização">
        <div className="page-hero">
          <div>
            <div className="overline">Engenharia de atributos</div>
            <h1 className="page-title">Nível de industrialização</h1>
            <p className="page-sub">
              Classifique cada código de produto na escala de industrialização, do bruto ao
              manufaturado. As edições exigem autorização e ficam registradas com o seu
              e-mail; nada é salvo até você aplicar à base.
            </p>
          </div>
        </div>
        <window.ViewEnrichmentIndustrialization />
      </div>
    );
  }

  // FROZEN (2026-07): the "Tipo de Mercado" (regime × flow market-nature) matrix editor.
  // The totals-only COMTRADE base (customsCode=C00) carries no customs-procedure detail to
  // classify, so this route is retired from the menu; the component + store stay as
  // scaffold. A stale ?ip=enrich_market falls through to the generic "em preparação"
  // fallback below. See the frozen-feature memo. To revive, un-comment this branch + the
  // sidebar item + the filter/analysis surfaces.
  // if (infoPage === 'enrich_market') {
  //   return (
  //     <div className="screen" data-screen-label="Engenharia de atributos · Tipo de Mercado">
  //       <div className="page-hero">
  //         <div>
  //           <div className="overline">Engenharia de atributos</div>
  //           <h1 className="page-title">Tipo de Mercado</h1>
  //           <p className="page-sub">…</p>
  //         </div>
  //       </div>
  //       <window.ViewEnrichmentMarketNature />
  //     </div>
  //   );
  // }

  if (infoPage) {
    const _INFO_TITLES = {
      about: 'Sobre o painel',
      referencias: 'Tabelas de referência',
      cadastro_produtos: 'Cadastro de produtos',
      health: 'Saúde do sistema',
    };
    const _INFO_SUBS = {
      about: 'O que é o painel, quais bancos compõem a base, como os dados são processados e como interpretar cada perspectiva.',
      referencias: 'Consulte os valores de referência que o processamento usa (conversões, fatores de moeda, dimensões de código). Confira se estão corretos e, se notar um erro, avise a equipe pela própria linha.',
      cadastro_produtos: 'Defina quais produtos entram e saem do painel: agrupamento e ciclo de vida (exibir ou ocultar). Edições exigem autorização e ficam registradas com seu e-mail.',
      health: 'Operacionalidade dos bancos em produção: status das consultas à base analítica, cobertura, frescor e maturidade de cada fonte.',
    };
    const _infoTitle = _INFO_TITLES[infoPage] || _INFO_TITLES.health;
    const _infoSub = _INFO_SUBS[infoPage] || _INFO_SUBS.health;
    const _infoOverline = infoPage === 'cadastro_produtos' ? 'Curadoria' : 'Informações';
    // The Cadastro is a TABLE of 11 columns, not prose: it gets the width that the reading
    // measure (~65 characters) reserves for the text screens. Without that, the columns are
    // squeezed and the header breaks in the middle of words. Only this screen — the others are
    // running text and the narrower width is the right choice there.
    const _infoWide = infoPage === 'cadastro_produtos' ? ' screen--wide' : '';
    return (
      <div className={'screen' + _infoWide}>
        <div className="page-hero">
          <div>
            <div className="overline">{_infoOverline}</div>
            <h1 className="page-title">{_infoTitle}</h1>
            <p className="page-sub">{_infoSub}</p>
          </div>
        </div>
        {infoPage === 'about' ? (
          <window.ViewAbout />
        ) : infoPage === 'referencias' ? (
          <window.ViewReferencias />
        ) : infoPage === 'cadastro_produtos' ? (
          <window.ViewCadastroProdutos />
        ) : infoPage === 'health' ? (
          <window.ViewHealth />
        ) : (
          <div className="card subtle">
            <window.SectionHeader
              overline="Em construção"
              title="Conteúdo em preparação"
            />
            <p className="caption" style={{ padding: '8px 4px 4px' }}>
              Conteúdo desta página será detalhado em próxima iteração.
            </p>
          </div>
        )}
      </div>
    );
  }

  // ---- Per-banco glossary (topnav) ----
  if (view === 'glossary') {
    const banco = window.GLOSSARY[database];
    if (!banco) {
      return (
        <div className="screen">
          <div className="page-hero">
            <div>
              <div className="overline">Glossário</div>
              <h1 className="page-title">Glossário do banco em preparação</h1>
              <p className="page-sub">
                O glossário específico deste banco será publicado junto da liberação dos dados.
                Use o glossário global na barra lateral para buscar termos compartilhados.
              </p>
            </div>
          </div>
          {controls}
        </div>
      );
    }
    return (
      <div className="screen">
        <div className="page-hero">
          <div>
            <div className="overline">Glossário · {banco.label}</div>
            <h1 className="page-title">Termos e colunas · {banco.label}</h1>
            <p className="page-sub">
              {banco.sub}. Definições dos termos, fontes e colunas usados nesta perspectiva.
              Use o glossário global na barra lateral para buscar em todos os bancos.
            </p>
          </div>
        </div>
        {controls}
        <window.Glossary scope={database} />
      </div>
    );
  }

  // ---- Cross-source perspectives (operate ACROSS bancos) --------------
  // Meta-perspectives: they don't read the active banco's snapshot, so they
  // render before banco resolution / soon / capability gating. cross_source
  // is the picker-driven one (its selection lives in crossState); the others
  // are self-contained analytical views with fixed `sources`.
  const _cvm = window.viewById ? window.viewById(view) : null;
  if (_cvm && _cvm.crossBanco) {
    const isPicker = _cvm.id === 'cross_source';
    const baseSeries = (crossState && crossState.series) || window.DEFAULT_CROSS_STATE.series;
    const srcIds = isPicker ? [...new Set(baseSeries.map(s => s.b))] : (_cvm.sources || []);
    const srcShorts = srcIds.map(id => window.bancoById(id)?.short).filter(Boolean).join(' · ');
    const Comp = window.viewComponent(_cvm.id);
    return (
      <div className="screen" data-screen-label={`Perspectiva · ${VIEW_LABEL[view]}`}>
        <div className="page-hero">
          <div>
            <div className="overline">Análise cruzada · multi-fonte</div>
            <h1 className="page-title">{VIEW_LABEL[view]}</h1>
            <p className="page-sub">
              {isPicker
                ? 'Compare séries históricas anuais de bancos diferentes no mesmo eixo de tempo — a evolução não é mais limitada a um banco ativo por vez.'
                : window.comItalico(_cvm.desc)}
            </p>
          </div>
          <div className="hero-meta">
            <div className="meta-group">
              <div className="meta-group-head">Cruzamento ativo</div>
              <div className="meta-row">
                <span className="meta-label">Fontes</span>
                <span className="meta-val">{srcShorts || '—'}</span>
              </div>
              {isPicker && (
                <div className="meta-row">
                  <span className="meta-label">Séries</span>
                  <span className="meta-val tnum"><strong>{baseSeries.length}</strong> <small>de 4</small></span>
                </div>
              )}
              <div className="meta-row">
                <span className="meta-label">Alinhamento</span>
                <span className="meta-val">{_cvm.align || 'eixo temporal (ano)'}</span>
              </div>
            </div>
          </div>
        </div>
        {isPicker
          ? <window.ViewCrossSource value={crossState || window.DEFAULT_CROSS_STATE} onChange={setCrossState} />
          // `Comp` is LOOKED UP in the view registry, not created here — the rule cannot
          // tell the two apart. Its identity changes only when the researcher switches
          // views, and remounting on that switch is the intended behaviour: each view owns
          // its own data fetches and local state, and must not inherit the previous one's.
          // The five analytical ones draw the selection main.jsx holds for them, and only their
          // own (pickFor): the next perspective never receives the previous one's choice.
          : (Comp
            // eslint-disable-next-line react-hooks/static-components
            ? <Comp view={_cvm.id}
                pick={window.crossAnalysis.pickFor(_cvm.id, analysisPick)}
                onPick={pickAnalysis && window.crossAnalysis.applies(_cvm.id)
                  ? (patch) => pickAnalysis(_cvm.id, patch)
                  : undefined} />
            : null)}
      </div>
    );
  }

  // ---- Resolve banco from the registry ----------
  const banco = window.bancoById(database);
  const isSoon = banco && banco.status === 'soon';

  // ---- Non-live banco (planejado / any pre-data stage): ONE generic window ----
  // Checked FIRST — before the capability ("Não se aplica") and per-view checks —
  // so EVERY perspective shows the SAME simple "coming soon" message consistently,
  // never a mix of "Não se aplica" / preview / "Em breve". The window is generic
  // (no per-banco schema/coverage), so it serves any future planned banco as-is.
  if (isSoon) {
    return (
      <div className="screen">
        <div className="page-hero">
          <div>
            <div className="overline">Banco de dados</div>
            <h1 className="page-title">{banco.label}</h1>
            <p className="page-sub">{banco.sub}</p>
          </div>
          <div className="hero-meta">
            <div className="meta-group">
              <div className="meta-group-head">Status do banco</div>
              <div className="meta-row">
                <span className="meta-label">Maturidade</span>
                <span className="meta-val" style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <window.MaturityTag banco={banco} size="sm" />
                </span>
              </div>
            </div>
          </div>
        </div>
        {controls}
        <window.ViewComingSoon banco={banco} />
      </div>
    );
  }

  const _vm = window.viewById ? window.viewById(view) : null;
  const _compat = window.viewAppliesTo ? window.viewAppliesTo(view, database) : { applies: true, missing: [] };

  // ---- Perspective not applicable to this banco (capability mismatch) --
  // Runs AFTER the isSoon block above, so it only ever sees a live banco: a banco with no
  // data has already returned its one generic "Em breve" window, for every perspective,
  // one it cannot support included. The perspectives menu (AppShell) still tags that one
  // "Não se aplica" before the click.
  if (_vm && !_compat.applies) {
    const supporters = window.bancosSupporting ? window.bancosSupporting(view) : [];
    return (
      <div className="screen">
        <div className="page-hero">
          <div>
            <div className="overline">{BANCO_LABEL[database]} · {_vm.group?.label}</div>
            <h1 className="page-title">{_vm.label}</h1>
            <p className="page-sub">{BANCO_SUB[database]}</p>
          </div>
          <div className="hero-meta">
            <div className="meta-group">
              <div className="meta-group-head">Compatibilidade</div>
              <div className="meta-row">
                <span className="meta-label">Disponibilidade</span>
                <span className="meta-val"><strong>Não se aplica</strong></span>
              </div>
              <div className="meta-row">
                <span className="meta-label">Requer</span>
                <span className="meta-val">{window.missingCapsLabel(_compat.missing)}</span>
              </div>
              <div className="meta-row">
                <span className="meta-label">Banco ativo</span>
                <span className="meta-val">{banco.short}</span>
              </div>
            </div>
          </div>
        </div>
        {controls}
        <window.ViewNotApplicable
          viewMeta={_vm}
          banco={banco}
          missing={_compat.missing}
          supporters={supporters}
          onPickBanco={(id) => { if (setDatabase) setDatabase(id); }}
        />
      </div>
    );
  }

  // ---- Provenance + selection block (live banco) ----
  // BANCO_PROV is the registry (synthetic) fallback; the LIVE provenance comes
  // from window.dataStore.meta(database) — read at RENDER time so the async
  // /api/source-meta overlay wins once it resolves. meta.prov.* carries the REAL
  // refresh / última-safra year / ufsTotal / yearsTotal / counts; the registry
  // prov stays as the pre-resolution fallback inside meta() itself.
  const prov = BANCO_PROV[database];
  const _meta = window.dataStore && window.dataStore.meta ? window.dataStore.meta(database) : null;
  const metaProv = (_meta && _meta.prov) || prov;

  // ---- Perspective not applicable to this banco (capability mismatch) --
  // Distinct from 'soon': even when built, this view won't apply here.
  // (The actual not-applicable gating already ran above via _compat; here we
  // only need the view meta to detect a built-but-'soon' perspective.)
  const viewMeta = window.viewById ? window.viewById(view) : null;

  // ---- Perspective not yet built (banco live, view 'soon') ------------
  if (viewMeta && viewMeta.status === 'soon') {
    return (
      <div className="screen">
        <div className="page-hero">
          <div>
            <div className="overline">{BANCO_LABEL[database]} · {viewMeta.group?.label}</div>
            <h1 className="page-title">{viewMeta.label}</h1>
            <p className="page-sub">{BANCO_SUB[database]}</p>
          </div>
          <div className="hero-meta">
            <div className="meta-group">
              <div className="meta-group-head">Status da perspectiva</div>
              <div className="meta-row">
                <span className="meta-label">Disponibilidade</span>
                <span className="meta-val"><strong>Em breve</strong></span>
              </div>
              <div className="meta-row">
                <span className="meta-label">Categoria</span>
                <span className="meta-val">{viewMeta.group?.label}</span>
              </div>
              <div className="meta-row">
                <span className="meta-label">Banco ativo</span>
                <span className="meta-val">{prov.source}</span>
              </div>
            </div>
          </div>
        </div>
        {controls}
        <window.ViewPerspectiveSoon viewMeta={viewMeta} />
      </div>
    );
  }

  // Derive selection effects from the SAME filter engine the views use,
  // so the hero counters reflect EVERY active dimension (products, value,
  // period, UF, quality) — not just products × value.
  const _f = window.applyFilters ? window.applyFilters(filters || {}, database) : null;
  // Unfiltered snapshot pass — gives the LIVE totals for the hero denominators
  // (products / rows). The prov.* registry values are synthetic prototype
  // leftovers (e.g. PEVS shows 12 products / 11,2 mi rows when the live Gold has
  // 3 products / 1,35 mi rows); the live snapshot is the source of truth.
  const _fAll = window.applyFilters ? window.applyFilters({}, database) : null;
  // The first year the screen SHOWS, read from the already filtered series — and not from `filters.startDate`.
  // With no period filter `startDate` is empty, and empty means "a cobertura inteira": that is how
  // the panel opens, and how windowValueGap reads it. Read as "não se sabe", the high-inflation note
  // vanished exactly on the default screen, which runs from 1974 (PAM, PPM) or 1986 (PEVS) to
  // today. The series also gets the opposite case right: a filter starting in 1974 over a product that only
  // has data from 2001 on shows no year until 1994.
  const _anosNaTela = ((_f && _f.ts) || []).map((d) => d.y).filter(Number.isFinite);
  const inicioNaTela = _anosNaTela.length ? Math.min(..._anosNaTela) : (filters && filters.startDate);
  const _shares = (_f && _f._shares) || {};
  // "UFs cobertas" is applyFilters' count (`ufsCovered`, v1.108.21), the same number the Visão
  // geral quality card shows: the real UFs of the selection with production — a value or a
  // quantity above zero — in some year of the period (Coverage, in dataFilters.js). Until then
  // each surface counted on its own, and this one counted the UFs with a value in the map's
  // year, which with no basket was the banco's latest year whatever the period.
  //
  // Held while the grid that honours the selection is on its way ("…") or failed ("—"): a
  // sub-UF recorte, or the basket's distribution by UF. The count of anything else in the
  // meantime is a claim about data nobody selected (v1.108.1): PAM's açaí over 1990–2000 read
  // "27 / 27", the whole banco's, until its cube landed — for good, when it failed.
  const ufsCovered = (_f && Number.isFinite(_f.ufsCovered)) ? _f.ufsCovered : null;
  const ufsCoveredFailed = !!(_f && _f.ufsCoveredLoadError);
  const ufsCoveredLoading = !ufsCoveredFailed && !!(_f && _f.ufsCoveredLoading);
  // The basket's cube is what waits when no sub-UF recorte owns the grid: its wait and its
  // failure, the grid's state the geo screens show too (v1.108.26).
  const _ufsWaitBasket = !!(_f && (_f.basketGridPending || _f.basketGeoLoadError));
  const ufsCoveredLabel = ufsCoveredFailed ? '—'
    : ufsCoveredLoading ? '…'
    : ufsCovered != null ? ufsCovered
    : '—';
  const _ufsWord = (n) => (n === 1 ? 'UF' : 'UFs');
  const ufsCoveredTitle = ufsCoveredFailed
    ? (_ufsWaitBasket
      ? 'Não foi possível carregar a distribuição por UF da cesta selecionada.'
      : 'Não foi possível carregar o recorte geográfico escolhido.')
    : ufsCoveredLoading
      ? (_ufsWaitBasket
        ? 'A distribuição por UF da cesta selecionada ainda está carregando.'
        : 'O recorte geográfico escolhido ainda está carregando.')
    : ufsCovered == null ? undefined
    : ufsCovered === 0 ? 'Nenhuma UF com valor ou quantidade acima de zero no período.'
    : `${ufsCovered} ${_ufsWord(ufsCovered)} com valor ou quantidade acima de zero em algum ano do período.`;
  // Denominator: the banco's real UFs over its whole history, capped at the canonical 27.
  const ufsTotalReal = (_f && Number.isFinite(_f.ufsTotal)) ? _f.ufsTotal : 27;
  // A banco with no Brazilian geography has no UF to count: UN Comtrade records trade between
  // countries (`geoLevel: null`). Its count was a zero over the canonical 27, "0 / 27" with or
  // without a sub-UF recorte, which read as "this selection covers no state" (v1.108.49). The row
  // stays and says the count does not apply, as Visão geral's quality card drops its coverage
  // line for such a banco. The registry's word decides; the hero is drawn only for a live banco of
  // the registry (BANCO_PROV above), so there is no unknown id to guard here.
  const semUf = !!window.geoLevelFor && window.geoLevelFor(database) == null;
  // Approximate selection counts from current filters. basket == null means
  // "no filter" (all); an explicit (possibly empty) basket counts literally —
  // zero selected products must read 0, never fall back to the total.
  // Product universe = the ACTIVE banco's live snapshot products (3 for PEVS),
  // not the synthetic window.PRODUCTS the prov getter reads (12). Fallback to
  // prov only when the snapshot hasn't loaded.
  const productsTotal = (_f && _f.productsTotal != null) ? _f.productsTotal : prov.productsTotal;
  // The selection is the engine's (applyFilters), never the raw basket: the basket ∩ the
  // ORIGIN's products (v1.108.5). Under "Extração vegetal" the 3 silvicultura produtos are
  // outside it, so the counter reads "7 / 10", as "UFs" and "Linhas" beside it already read
  // a part over the banco's whole. Until then it read "10 / 10" beside the extração's numbers.
  const productsSelected = (_f && _f.productsTotal != null && Array.isArray(_f.selectedProducts))
    ? _f.selectedProducts.length
    : (basket == null ? productsTotal : basket.length);
  // Total rows = sum of the snapshot's quality-flag counts (every Gold row carries
  // exactly one quality flag, so the sum IS the row count). Live ⇒ matches the real
  // table (1,35 mi for PEVS, measured 2026-09-08) instead of prov.totalRows' synthetic
  // 11,2 mi. Fallback
  // to the registry estimate only if quality counts are unavailable.
  const _liveRows = _fAll && Array.isArray(_fAll.qualityFlags)
    ? _fAll.qualityFlags.reduce((s, f) => s + (f.count || 0), 0)
    : 0;
  // The registry prov no longer fabricates a row count, so the only source is the
  // live snapshot's quality-flag sum; show "—" until it resolves (never a fake total).
  const totalRows = _liveRows || prov.totalRows;
  // The rows of the recorte, COUNTED (v1.108.9): every read behind the screen's series
  // returns the Gold rows each of its points sums, and applyFilters adds them over exactly
  // what the series sums (`rowsInView`). Until then this was an estimate — the total times
  // shares of the selection — and PAM's açaí over 1990–2000, a period it has no row in, read
  // thousands of rows.
  //
  // The quality selection does NOT enter, counted or estimated. This counter describes the
  // rows the panel is SHOWING, and the quality selection cuts no series: no serving mart
  // carries `data_quality_flag`. With flagShare in the product, ticking only "Valor
  // problemático" made the header read "20 de 1,4 mi linhas" while every chart kept drawing
  // 1,4 mi — the counter claimed a recorte that does not exist. Same reason
  // `valueShareForRange` left in v1.45.0 (its multiplier stayed here, always 1, until
  // v1.108.9).
  // `_shares.flagShare` stays exposed: as a NUMBER it is honest ("this fraction of the Gold
  // rows carries the ticked flags"), it is just not a recorte of the screen.
  const rowsCounted = (_f && Number.isFinite(_f.rowsInView)) ? _f.rowsInView : null;
  // Only when the count did not come (a payload from before v1.108.9, or a UF subset the
  // series cannot honour) does the old estimate stand in, and the label says it is one.
  // Clamped to the total: the shares are heuristic, and a share slightly >1 must never
  // render "more filtered rows than the total" (M1). Under a sub-UF recorte the selection
  // is a set of MUNICÍPIOS (muniShare): the whole-state fraction counted Portel and Breves
  // as all of Pará (v1.108.2).
  const rowsEstimate = (rowsCounted == null && totalRows) ? Math.min(totalRows, Math.round(
    totalRows *
    (_shares.productShare ?? 1) *
    (_shares.yearShare    ?? 1) *
    (_shares.muniShare ?? _shares.stateShare ?? 1)
  )) : null;
  const fmtRows = window.fmtRows;  // shared compact mi/mil counter (data.js)
  const rowsTotalLabel = totalRows ? fmtRows(totalRows) : '—';
  // A geography on its way, or failed — a sub-UF recorte, or the basket × UF cross whose
  // cube the series waits for — has no selection to count yet: same marks and tooltip as
  // "UFs cobertas" below, never a count or an estimate of something else in the meantime.
  const rowsFailed = !!(_f && (_f.subUfLoadError || _f.geoComboLoadError));
  const rowsLoading = !rowsFailed && !!(_f && (_f.subUfLoading || _f.geoComboPending));
  const rowsAfterLabel = rowsFailed ? '—'
    : rowsLoading ? '…'
    : rowsCounted != null ? fmtRows(rowsCounted)
    : rowsEstimate != null ? `≈ ${fmtRows(rowsEstimate)}`
    : '—';
  // The compact label rounds ("61 mil"); the tooltip carries the count in full.
  const rowsTitle = rowsFailed ? 'Não foi possível carregar o recorte geográfico escolhido.'
    : rowsLoading ? 'O recorte geográfico escolhido ainda está carregando.'
    : rowsCounted != null
      ? `${rowsCounted.toLocaleString('pt-BR')} ${rowsCounted === 1 ? 'linha' : 'linhas'} da base analítica neste recorte.`
    : rowsEstimate != null
      ? 'Estimativa: a contagem exata deste recorte não está disponível, e o número vem da proporção de produtos, anos e território selecionados.'
    : undefined;
  // "Anos cobertos" counts the years with production applyFilters finds (`yearsCovered`), by
  // the criterion "UFs cobertas" follows (v1.108.21). Until v1.108.15 it counted the period's
  // years, rows or not: PAM's açaí over 1990–2000 read "Linhas 0" beside "Anos cobertos
  // 11 / 52". Then it counted the years with rows, which a UF filter fills with zero rows: açaí ×
  // RS read "Anos cobertos 11 / 52" beside "UFs cobertas 0 / 27". It holds where "Linhas" holds,
  // with the same marks and tooltip. Where the years cannot be told it says so ("—"): no share
  // gives a year, and the period's years were the overstatement.
  const yearsCovered = (_f && Array.isArray(_f.yearsCovered)) ? _f.yearsCovered : null;
  const nYears = yearsCovered ? yearsCovered.length : null;
  const yearsLabel = rowsFailed ? '—'
    : rowsLoading ? '…'
    : nYears != null ? nYears
    : '—';
  // The first and last of them, which the period alone does not tell: açaí over 2010–2020 has
  // production from 2015 on.
  const yearsTitle = (rowsFailed || rowsLoading) ? rowsTitle
    : nYears == null ? 'A contagem dos anos deste recorte não está disponível.'
    : nYears === 0 ? 'Nenhum ano com valor ou quantidade acima de zero neste recorte.'
    : nYears === 1 ? `1 ano com valor ou quantidade acima de zero neste recorte: ${yearsCovered[0]}.`
    : `${nYears} anos com valor ou quantidade acima de zero neste recorte, entre ${yearsCovered[0]} e ${yearsCovered[nYears - 1]}.`;

  // ---- Data views ----
  const ViewComponent = window.viewComponent(view) || window.ViewOverview;
  // A selection with NO product (applyFilters' emptySelection, v1.108.31): a perspective whose
  // every number comes from it (views.js `readsBasket`) shows one sentence in its place — the
  // reason, and where to change it — and the notes about its numbers go with them. Until
  // v1.108.31 the UF grid and the readers that take the basket read an empty one as every
  // product: under "Produtos 0 / 14" the Visão geral of PPM drew MG at R$ 29 bi on its map, and
  // Fluxos summed R$ 3.794 bi. The controls stay above, since the sentence points to them.
  const semProduto = !!(viewMeta && viewMeta.readsBasket && _f && _f.emptySelection);

  return (
    <div className="screen">
      <window.MaturityBanner banco={banco} />
      <div className="page-hero">
        <div>
          <div className="overline">Pesquisa histórica · {BANCO_LABEL[database]}</div>
          <h1 className="page-title">{VIEW_LABEL[view]}</h1>
          <p className="page-sub">
            {BANCO_SUB[database]}{_vm && _vm.desc ? <>{'. '}{window.comItalico(_vm.desc)}</> : ''}
          </p>
        </div>
        <div className="hero-meta">
          <div className="meta-group">
            <div className="meta-group-head">Proveniência</div>
            <div className="meta-row">
              <span className="meta-label">Banco</span>
              <span className="meta-val">
                {prov.source} ·{' '}
                <code title="Tabela de referência do banco na camada Gold (a base analítica). Os gráficos do painel leem tabelas pré-agregadas (camada Serving, pronta para o painel) derivadas dela — veja a linhagem completa na perspectiva 'Estrutura de dados'.">
                  {prov.table}
                </code>
              </span>
            </div>
            <div className="meta-row">
              <span className="meta-label">Status</span>
              <span className="meta-val" style={{ display: 'flex', gap: '6px', alignItems: 'center', justifyContent: 'flex-end' }}>
                <window.MaturityTag banco={banco} size="sm" />
                <window.UsageTag active={true} size="sm" />
              </span>
            </div>
            <div className="meta-row">
              <span className="meta-label">Última safra</span>
              <span className="meta-val tnum">{metaProv.lastCrop || '—'}</span>
            </div>
            <div className="meta-row">
              <span className="meta-label">Atualização da base analítica</span>
              <span className="meta-val tnum">{metaProv.refresh || '—'}</span>
            </div>
          </div>

          <div className="meta-group">
            <div className="meta-group-head">Seleção ativa</div>
            <div className="meta-row">
              <span className="meta-label">Linhas</span>
              <span className="meta-val tnum" title={rowsTitle}>
                <strong>{rowsAfterLabel}</strong> <small>de {rowsTotalLabel}</small>
              </span>
            </div>
            <div className="meta-row">
              <span className="meta-label">Produtos</span>
              <span className="meta-val tnum">{productsSelected ?? '—'} / {productsTotal ?? '—'}</span>
            </div>
            <div className="meta-row">
              <span className="meta-label">UFs cobertas</span>
              {semUf ? (
                <span className="meta-val" title="Este banco não tem dados por UF.">não se aplica</span>
              ) : (
                <span className="meta-val tnum" title={ufsCoveredTitle}>{ufsCoveredLabel} / {ufsTotalReal}</span>
              )}
            </div>
            <div className="meta-row">
              <span className="meta-label">Anos cobertos</span>
              <span className="meta-val tnum" title={yearsTitle}>{yearsLabel} / {metaProv.yearsTotal ?? '—'}</span>
            </div>
          </div>
        </div>
      </div>

      {controls}

      {/* The periods the active convention does not reach, cut to the screen's period: the most
          recent COMEX month with no correction index (v1.79.0) and the IBGE years that the
          index series does not reach — PAM and PPM have no IPCA in 1974–1979, the first index
          offered for R$ (v1.80.0; the panel opens on Nominal since v1.88.0). The three trade screens have their
          own note, with the fraction of the recorte; Qualidade, Dados, Rebanho and Produtividade
          do not show a value in currency. */}
      {window.ValueGapNote && window.windowValueGap && !semProduto
        && !['flows_partners', 'flows_territorial', 'seasonality', 'quality', 'dados', 'rebanho', 'productivity'].includes(view) && (
        <window.ValueGapNote
          gap={window.windowValueGap(
            window.valueGapFor ? window.valueGapFor(database) : null,
            filters && filters.startDate,
            filters && filters.endDate,
          )}
          unit={((window.CURRENCY_FX || {})[(conventions || window.DEFAULT_CONVENTIONS || {}).currency] || {}).symbol}
          correcao={(conventions || window.DEFAULT_CONVENTIONS || {}).correction}
          alvo="somas" />
      )}

      {/* Years of very high inflation: the corrected value up to 1994 is indicative (v1.103.0). It only
          appears in R$ corrected by a Brazilian index and when the screen shows 1994 or earlier —
          COMEX (1997) and COMTRADE (2000) never show it. Screens with no value in currency are left
          out, as in the gap note. The start comes from the filtered series (see inicioNaTela). */}
      {window.HighInflationNote && !semProduto
        && !['quality', 'dados', 'rebanho', 'productivity'].includes(view) && (
        <window.HighInflationNote
          conventions={conventions || window.DEFAULT_CONVENTIONS}
          start={inicioNaTela} />
      )}

      {/* A recorte below the UF sums the município cube, which reads the analytical base directly, and
          a narrowed basket sums the per-UF cube, which reads the pre-aggregated tables in a read
          of its own; the conventions strip's sentence names the snapshot's month. All three come from the
          same build, but each read stays 10 minutes on the server: between one build and
          another they may arrive at different months, and the screen says so instead of naming a single month
          (v1.105.0). With no cube in use, nothing to compare. The perspectives that make reads
          of their own (Perfil do território, Geografia) sum theirs in a notice of their own. */}
      {/* v1.108.3: under a UF subset the per-product series are a read of their own too
          (productPriceBase), and the screens that stack or chart them sit right below. The
          same list goes to the perspectives' own notes as `jaComparadas`. */}
      {window.PriceBaseSkewNote && !semProduto && _f && (_f.muniPriceBase || _f.geoPriceBase || _f.productPriceBase) && (
        <window.PriceBaseSkewNote
          bases={[_f.muniPriceBase, _f.geoPriceBase, _f.productPriceBase]}
          database={database}
          conventions={conventions || window.DEFAULT_CONVENTIONS} />
      )}

      {/* Registry lookup, not a component created during render — see the note on the
          cross-source branch above. Identity changes only when `view` changes, and that
          remount is intended. */}
      {semProduto ? (
        <window.EmptySelectionNote filtered={_f} database={database} summary={filters} />
      ) : (
        // eslint-disable-next-line react-hooks/static-components
        <ViewComponent
          families={families}
          summary={filters}
          database={database}
          conventions={conventions || window.DEFAULT_CONVENTIONS}
          // Only ViewTerritoryCompare reads these; the other views ignore them.
          territoryCompare={territoryCompare}
          setTerritoryCompare={setTerritoryCompare}
        />
      )}
    </div>
  );
}

Object.assign(window, { MainScreen });
