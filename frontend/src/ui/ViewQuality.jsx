// ViewQuality — data-quality diagnostics across the banco.
// Scope is stated HONESTLY per panel (the backend exposes quality only as a
// banco-level summary, not per product/UF/year): the flag KPI strip is the banco's
// FULL-coverage distribution (all products, UFs and years), narrowed only by the
// flag chips; the per-product / per-UF panels are a fixed snapshot summary, narrowed
// by the product / UF chips but NOT year-windowed; only the time-series panels honour
// the selected year window. We never present a whole-acervo figure as if it were
// scoped to the active product/UF/year filter.

// Maps each data_quality_flag id to its key in window.QUALITY_TS (the qualityTs
// contract keys — see contracts.js). Every real Gold flag is just the lowercased
// id; the map is kept explicit so a future flag must be added deliberately rather
// than silently rendering flat-zero in the temporal stack.
const QTS_KEY = {
  OK: 'ok',
  MISSING_VALUE: 'missing_value', MISSING_QUANTITY: 'missing_quantity',
  MISSING_WEIGHT: 'missing_weight', INCOMPLETE: 'incomplete',
  OUTLIER_VALUE: 'outlier_value', OUTLIER_QUANTITY: 'outlier_quantity',
  PROBLEMATIC_VALUE: 'problematic_value', PROBLEMATIC_QUANTITY: 'problematic_quantity',
  // Reserved for a future auto-fill pipeline (0 today) — added deliberately so the
  // temporal stack resolves their series-key when a pipeline finally emits them.
  INFERRED_VALUE: 'inferred_value', INFERRED_QUANTITY: 'inferred_quantity',
  // PAM-only: planted < harvested area (a SIDRA source error surfaced in-product).
  AREA_INCONSISTENT: 'area_inconsistent',
  // IBGE bancos: a large value in one year that makes the state's series jump (v1.92.0).
  ISOLATED_SPIKE: 'isolated_spike',
  // The row the implied-price detector could not examine. It was MISSING from this map
  // and only resolved through the `f.id.toLowerCase()` fallback below — which happens to
  // be right for every key, and so quietly voided the "add a new flag deliberately"
  // guarantee this map exists for. It is the MAJORITY flag in four of the five bancos.
  UNSCORED: 'unscored',
};

// How many bars the per-product panel draws. The cut is for LEGIBILITY and so lives
// here, AFTER the per-product recorte — on the server it cut before, and a banco of 110
// codes (COMEX) returned 20: choosing the 50th largest opened an empty panel, without saying
// why. As the rows arrive sorted by volume, the cut drops the least voluminous ones FROM THE
// SELECTION, and the legend says when it acted — a silent recorte is the defect, not the cut.
const TOP_PRODUTOS = 20;

function ViewQuality({ summary, database }) {
  const filtered = window.applyFilters(summary || {}, database);
  const flags    = filtered.qualityFlags;
  const ts       = filtered.qualityTs;
  // No `|| 1`: it fabricated a denominator. With no flag at all the line read
  // "— de 1 linhas examinadas sem ressalva", inventing a row that does not exist.
  //
  // Sums the COMPLETE list, not the narrowed one: this is the acervo's total ("X de Y linhas"),
  // and it cannot shrink because the reader unticked a chip. With the narrowed one, ticking
  // only OK made the denominator become the numerator itself and the line read "X de X".
  const total    = window.sumPresent((filtered.qualityFlagsFull || flags).map(f => f.count));
  const okFlag   = flags.find(f => f.id === 'OK');
  const okCount  = okFlag ? okFlag.count : 0;

  // Plain-pt-BR description per flag (from the QUALITY_FLAGS registry) → hover tooltips
  // + the always-on legend panel below. Empty string when a flag has no desc.
  const flagDesc = (id) => (window.QUALITY_FLAGS.find(x => x.id === id) || {}).desc || '';

  // The legend's groups (QUALITY_FLAG_GROUPS in data.js) resolved to registry entries. A flag
  // that no group lists lands in a trailing "Outras marcas" group instead of vanishing from
  // the one place that explains every flag.
  const legendGroups = (() => {
    const byId = new Map(window.QUALITY_FLAGS.map(f => [f.id, f]));
    const listed = new Set();
    const groups = (window.QUALITY_FLAG_GROUPS || [])
      .map(g => ({
        title: g.title,
        flags: g.ids.map(id => { listed.add(id); return byId.get(id); }).filter(Boolean),
      }))
      .filter(g => g.flags.length > 0);
    const rest = window.QUALITY_FLAGS.filter(f => !listed.has(f.id));
    if (rest.length > 0) groups.push({ title: 'Outras marcas', flags: rest });
    return groups;
  })();

  const flagSet = new Set(flags.map(f => f.id));
  // Restrict per-product breakdown to selected products AND selected flags.
  // We zero out unselected flag columns and re-normalize each row.
  //
  // The join key is the CODE. It used to be the product NAME (codes → names, then match
  // by name), and three PEVS produtos carry the same name in both halves — madeira em
  // tora (3435/3457), lenha (3434/3456) and carvão vegetal (3433/3455). Selecting the
  // native-extraction half therefore also dragged in the silviculture one, and the two
  // rendered as two bars under an IDENTICAL label. A name is a label; only the code
  // identifies. `labelProductRows` then adds the "· Silvicultura" suffix, but ONLY when
  // the same name really appears twice in what is on screen — one half selected alone
  // stays unsuffixed, because there is nothing to disambiguate.
  const selectedCodes = new Set(filtered.selectedProducts);
  const qaSelecionados = filtered.qualityByProduct.filter(r => selectedCodes.has(r.code));
  // The legibility cut falls HERE, over what the researcher chose — and BEFORE
  // labelling: `labelProductRows` disambiguates what is ON SCREEN, so a half that the
  // cut dropped cannot keep suffixing the other.
  const qaOcultos = Math.max(0, qaSelecionados.length - TOP_PRODUTOS);
  const qaByProduct = window.labelProductRows(
    qaSelecionados.slice(0, TOP_PRODUTOS), database,
  )
    .map(r => {
      const row = { code: r.code, name: r.name };
      let sum = 0;
      window.QUALITY_FLAGS.forEach(f => {
        const v = flagSet.has(f.id) ? (r[f.id] || 0) : 0;
        row[f.id] = v; sum += v;
      });
      // re-normalize to 100% of the selected flag world
      if (sum > 0) window.QUALITY_FLAGS.forEach(f => { row[f.id] = row[f.id] / sum; });
      return row;
    });

  // Stock/flow facet: when the banco carries measure_kind (livestock), split the
  // per-product breakdown into Estoque (herd — value-less, so its quality story is the
  // HEADCOUNT: OK vs MISSING_QUANTITY) vs Fluxo (animal products — value + quantity, so
  // MISSING_VALUE applies). The two have structurally different flag profiles, so
  // reading them in one list blurs the diagnosis. Hook-free: measure_kind rides on
  // filtered.products (PPM-only); other bancos fall through to the single list.
  const mkOf = (code) => (filtered.products.find(p => p.code === code) || {}).measure_kind;
  const facetByMeasureKind = qaByProduct.some(r => mkOf(r.code));
  const stockRows = facetByMeasureKind ? qaByProduct.filter(r => mkOf(r.code) === 'stock') : [];
  const flowRows  = facetByMeasureKind ? qaByProduct.filter(r => mkOf(r.code) !== 'stock') : [];

  return (
    <>
      {/* Flag KPI strip */}
      <div className="qa-flag-row">
        {flags.length === 0 ? (
          <div className="qa-flag-card" style={{ gridColumn: '1 / -1' }}>
            <span className="qa-flag-label">Nenhuma marca selecionada nos filtros.</span>
          </div>
        ) : flags.map(f => (
          <div key={f.id} className="qa-flag-card" title={flagDesc(f.id)}>
            <div className="qa-flag-head">
              <span className="qa-dot" style={{ background: f.color }}></span>
              <span className="qa-flag-label">{f.label}</span>
            </div>
            {/* fmtPctPart (v1.108.28): with one decimal a marca under 0,05% read "0,0%" above
                its own "17 linhas" — PEVS's "Valor provavelmente errado", among 12 marcas in
                four bancos. A share rounds neither to zero nor to the whole. */}
            <div className="qa-flag-val tnum" style={{ color: f.id === 'OK' ? 'var(--ok)' : 'var(--fg-1)' }}>
              {window.fmtPctPart(f.share)}
            </div>
            <div className="qa-flag-sub tnum">
              {f.count.toLocaleString('pt-BR')} linhas
            </div>
          </div>
        ))}
      </div>
      {flags.length > 0 && (
        <p className="caption" style={{ padding: '0 4px 4px', marginTop: -4 }}>
          Distribuição no <strong>acervo completo</strong> do banco (todos os produtos, UFs e anos),
          recortada apenas pelas <strong>marcas</strong> selecionadas. Os filtros de produto, UF e ano
          não recortam estes percentuais — a evolução temporal abaixo respeita a janela de anos.
        </p>
      )}

      {/* Always-on taxonomy legend — documents EVERY flag (iterating the full registry,
          not the present-only `flags`), so the reserved INFERRED_* tiers and any tier
          with 0 rows are still explained. This is the canonical "o que cada flag
          significa" reference in the Qualidade window. */}
      <details className="qa-flag-legend card">
        <summary className="qa-flag-legend-summary">
          <span>O que significa cada marca?</span>
          <span className="caption">{window.QUALITY_FLAGS.length} marcas de qualidade</span>
        </summary>
        <p className="qa-flag-legend-intro">
          Cada linha da base recebe uma destas marcas. Elas dizem se o sistema conseguiu
          conferir o registro e, quando conseguiu, o que encontrou.
        </p>
        {/* Flow in columns (CSS columns), not a grid: in a grid, the two items of a row
            share the same height, and the short paragraph beside a long one left a gap. */}
        <div className="qa-flag-legend-grid">
          {legendGroups.map(g => (
            <React.Fragment key={g.title}>
              <h4 className="qa-flag-legend-group">{g.title}</h4>
              {g.flags.map(f => (
                <div key={f.id} className="qa-flag-legend-item">
                  <span className="qa-dot" style={{ background: f.color }}></span>
                  <div className="qa-flag-legend-text">
                    <span className="qa-flag-legend-label">
                      {f.label}
                      {f.reserved && <span className="qa-flag-legend-badge">reservada</span>}
                    </span>
                    <span className="qa-flag-legend-desc caption">{f.desc}</span>
                  </div>
                </div>
              ))}
            </React.Fragment>
          ))}
        </div>
      </details>

      {/* Quality over time */}
      <div className="card">
        <window.SectionHeader
          overline="Evolução temporal · qualidade dos dados"
          title={`% de linhas examinadas sem ressalva · ${filtered.yearStart}–${filtered.yearEnd}`}
          action={
            <span className="caption">
              {okCount ? okCount.toLocaleString('pt-BR') : '—'} de {window.numBR(total)} linhas examinadas sem ressalva
            </span>
          }
        />
        {okFlag ? (
          <window.LineChart
            data={ts.map(d => ({ y: d.y, v: d.ok * 100 }))}
            label="% sem ressalva"
            valueKey="v"
            color="var(--ok)"
            height={240}
          />
        ) : (
          <p className="caption" style={{ padding: '24px 4px', textAlign: 'center' }}>
            A marca <strong>Sem ressalva</strong> não está entre as selecionadas nos filtros.
          </p>
        )}
      </div>

      {/* Quality flag distribution by product */}
      <div className="card">
        <window.SectionHeader
          overline="Distribuição das marcas · acervo"
          title="Por produto"
          action={
            <span className="caption">
              {qaByProduct.length} de {filtered.qualityByProduct.length} produtos
              {/* The cut, when it acts, is SAID. The denominator is now the real universe of the
                  banco (the server returns all the products); before it was 20, and a banco of
                  110 codes presented 20 as if it were everything that exists. */}
              {qaOcultos > 0 && ` · os ${TOP_PRODUTOS} com mais linhas (${qaOcultos} não exibidos)`}
            </span>
          }
        />
        {qaByProduct.length === 0 ? (
          <p className="caption" style={{ padding: '24px 4px', textAlign: 'center' }}>
            Nenhum produto selecionado nos filtros.
          </p>
        ) : facetByMeasureKind ? (
          <>
            {stockRows.length > 0 && (
              <div className="qa-facet">
                <p className="caption" style={{ margin: '2px 2px 6px' }}>
                  <strong>Estoque · efetivo dos rebanhos</strong>. O rebanho é contado em cabeças e
                  não tem preço, então fica como Sem base para avaliar, ou como Sem quantidade quando
                  falta a contagem.
                </p>
                <window.FlagBars rows={stockRows} flags={flags} labelKey="name" showLegend={false} />
              </div>
            )}
            {flowRows.length > 0 && (
              <div className="qa-facet" style={{ marginTop: 14 }}>
                <p className="caption" style={{ margin: '2px 2px 6px' }}>
                  <strong>Fluxo · produção de origem animal</strong> — qualidade de valor + quantidade
                  (leite, ovos, mel, lã).
                </p>
                <window.FlagBars rows={flowRows} flags={flags} labelKey="name" showLegend={false} />
              </div>
            )}
          </>
        ) : (
          <window.FlagBars rows={qaByProduct} flags={flags} labelKey="name" showLegend={false} />
        )}
        <div className="qa-legend">
          {flags.map(f => (
            <span key={f.id} className="qa-legend-item" title={flagDesc(f.id)}>
              <span className="qa-dot" style={{ background: f.color }}></span>
              {f.label}
            </span>
          ))}
        </div>
      </div>


      {/* Stacked area of flag share over time */}
      {flags.length > 0 && (
        <div className="card">
          <window.SectionHeader
            overline="Composição no tempo · marcas"
            title={`Participação de cada marca · ${filtered.yearStart}–${filtered.yearEnd}`}
          />
          <window.StackedArea
            series={flags.slice().reverse().map(f => ({
              code: f.id,
              name: f.label,
              color: f.color,
              data: ts.map(d => ({ y: d.y, v: (d[QTS_KEY[f.id] || f.id.toLowerCase()] || 0) * 100 })),
            }))}
            valueKey="v"
            label="% linhas"
            height={260}
            showLegend={false}
          />
          <div className="qa-legend">
            {flags.map(f => (
              <span key={f.id} className="qa-legend-item">
                <span className="qa-dot" style={{ background: f.color }}></span>
                {f.label}
              </span>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

window.ViewQuality = ViewQuality;
