// ViewValueVolume — historic evolution of value and quantity,
// with quantity strictly segregated by unit family.
// All currency / correction / mass / volume formatting goes through
// the global metric conventions (props.conventions).

// window.seriesPorUf + SeriesPorUfNote — imported for real, so the view's tests load them.
import './RecorteNote.jsx';

function ViewValueVolume({ families, conventions, summary, database }) {
  const conv      = conventions || window.DEFAULT_CONVENTIONS;
  const ccyLabel  = window.conventionMonetaryLabel(conv);
  const fx        = window.CURRENCY_FX[conv.currency];
  const ccyColor  = { BRL: 'var(--viz-1)', USD: 'var(--viz-2)', EUR: 'var(--viz-3)' }[conv.currency];
  const massMul   = window.massQtyMul(conv);
  const volMul    = window.volumeQtyMul(conv);
  const massAx    = window.massAxisLabel(conv);
  const volAx     = window.volumeAxisLabel(conv);

  // Scale internal units to absolute (no auto-rescale on display).
  //   ts.v       : R$ bi  → R$
  //   d.q_mass   : mil t  → t   (× massQtyMul handles t→kg too)
  //   d.q_vol    : mi m³  → m³  (× volumeQtyMul handles m³→L too)
  const filtered = window.applyFilters(summary || {}, database);
  const ts = filtered.ts.map(d => ({ ...d, v: window.scalePresent(d.v, 1e9) }));
  const valueSeries = window.convertSeries(ts, conv);
  // The currency reforms inside the series (nominal R$ only; a deflated or foreign-currency
  // convention sends none). YoYBars draws no bar for a pair that crosses one, and the card
  // names those years, so a missing bar is never a silent gap.
  const yoyBreaks = window.valueEraBreaksFor(database);
  const yoyCortes = yoyBreaks.filter((b) =>
    valueSeries.some((d) => d.y === b) && valueSeries.some((d) => d.y === b - 1));
  // massMul / volMul map (mil t, mi m³) → (t/kg, m³/L). The COUNT family (herd cabeças /
  // eggs) is deliberately NOT aggregated here: heads are not additive across species, so a
  // national "total contagem" line would be a meaningless blend (see the Rebanho view,
  // which keeps each species separate). A herd basket is redirected there below.
  // scalePresent, not `d.q_mass * massMul`: `null * mul === 0` (v1.108.26, the same rule as the
  // per-product layers below). The grid sums these as numbers today; a quantity the source
  // does not record would draw as a point at zero.
  const massSeries  = ts.map(d => ({ y: d.y, q_mass: window.scalePresent(d.q_mass, massMul) }));
  const volSeries   = ts.map(d => ({ y: d.y, q_vol:  window.scalePresent(d.q_vol, volMul) }));

  // Per-product stacked series — split by family, scaled by current units
  const PRODS = filtered.products;
  const COLORS = [...window.VIZ_SCALE, 'var(--pres-gray-200)', 'var(--pres-gray-300)'];
  const productSeries = (family) => Object.entries(filtered.productTS)
    .map(([code, data], i) => ({
      code,
      name: PRODS.find(p => p.code === code)?.name || code,
      family: data[0]?.family,
      // PRODUCT_TS.q is in mil units (mil t / mi m³); scale to display unit. scalePresent, not
      // `d.q * mul`: a year with no quantity in the product's unit (UN Comtrade, since v1.108.8)
      // has q null, and `null * mul === 0` drew it as a layer at zero inside the stack.
      data: data.map(d => ({
        ...d,
        q: window.scalePresent(d.q, family === 'mass' ? massMul : volMul),
      })),
      color: COLORS[i % COLORS.length],
    }))
    .filter(s => s.family === family);

  // Value-stacked applies currency + correction (base-aware).
  const cvf = window.convFactor(conv);
  // PRODUCT_TS.v is in base-currency mi internally; multiply 1e6 to absolute.
  const valueStacked = Object.entries(filtered.productTS)
    .map(([code, data], i) => ({
      code,
      name: PRODS.find(p => p.code === code)?.name || code,
      data: data.map(d => ({ ...d, v: window.scalePresent(d.v, 1e6 * cvf) })),
      color: COLORS[i % COLORS.length],
    }));

  // ---- Scale series for charts when auto-scale is enabled ----------
  const valueMax = Math.max(...valueSeries.map(d => d.v), 0);
  const valueScaled = window.scaleSeries(valueSeries, valueMax, conv, 'v', fx.symbol);

  const massMax = Math.max(...massSeries.map(d => d.q_mass), 0);
  const massScaled = window.scaleSeries(massSeries, massMax, conv, 'q_mass', massAx);

  const volMax = Math.max(...volSeries.map(d => d.q_vol), 0);
  const volScaled = window.scaleSeries(volSeries, volMax, conv, 'q_vol', volAx);

  // Stacked: scale each layer using the same factor (sum-based ref)
  const _scaleStack = (layers, key, unit) => {
    if (!layers.length || !layers[0].data.length) return { layers, label: unit };
    if (!conv.autoScale) return { layers, label: unit };
    // Aggregate the per-year stacked total BY YEAR, not by array index: product layers
    // are ragged (a product introduced later has a shorter series), so the old
    // index-aligned sum threw a TypeError on the short layer (blanking the view) or
    // silently dropped a longer layer's tail years. (shared helper · seriesUtils.js)
    const max = window.stackYearMax(layers, key);
    const { factor, suffix } = window.autoScaleNum(max);
    if (!suffix) return { layers, label: unit };
    const out = layers.map(l => ({
      ...l,
      // ratioPresent, não `d[key] / factor`: em JS `null / factor === 0`, e a divisão
      // desfazia o scalePresent de vinte linhas acima — o ano que a moeda ou o deflator
      // não alcança voltava como uma faixa colada no zero, dentro da área empilhada.
      data: l.data.map(d => ({ ...d, [key]: window.ratioPresent(d[key], factor) })),
    }));
    return { layers: out, label: window.scaleLabel(unit, suffix) };  // shared grammar (DEDUP-9)
  };

  const valueStackScaled = _scaleStack(valueStacked, 'v', fx.symbol);
  const massStackScaled  = _scaleStack(productSeries('mass'),   'q', massAx);
  const volStackScaled   = _scaleStack(productSeries('volume'), 'q', volAx);

  // Série vazia → extremos AUSENTES (v: null), não um zero inventado: deltaTitle
  // recusa com motivo em vez de afirmar "+0%".
  const last       = valueSeries[valueSeries.length - 1] || { v: null };
  const first      = valueSeries[0] || { v: null };
  const yearStart  = filtered.yearStart;
  const yearEnd    = filtered.yearEnd;

  const massFamily = families.includes('mass');
  const volFamily  = families.includes('volume');
  const countFamily = families.includes('count');
  // Only a STOCK (herd head-count) is non-summable across species; count-family FLOWS
  // (ovos/mel) DO carry monetary value and ARE summable. Gate the "veja Rebanho" note on a
  // stock actually being in the selection (mirrors ViewOverview) — not on the count family
  // alone, which would falsely flag an egg/honey basket and point to an empty Rebanho view.
  const hasStock = (filtered.products || []).some(
    (p) => p.measure_kind === 'stock' && (filtered.selectedProducts || []).includes(p.code),
  );
  // A value-less basket (the livestock herd — a stock) has R$ 0 every year; show the
  // monetary cards only when there IS value, and explain the absence honestly.
  const hasValue = valueMax > 0;
  // POR QUE não há valor — e essa distinção é o que separa uma recusa honesta de uma
  // desinformação. `valueMax > 0` é falso em DOIS casos que nada têm a ver: um rebanho
  // (estoque, sem valor monetário por natureza) e uma janela que a moeda ou o deflator
  // não alcança (o euro só existe desde 1999, o IPCA desde 1980). Medido na tela:
  // madeira, carvão e lenha em euro pré-1999 recebiam a nota do REBANHO, mandando o
  // pesquisador ver "cabeças" e a perspectiva Rebanho — para produtos florestais.
  // `hasStock` lê measure_kind, que é o sinal de verdade.
  //
  // A banco whose finest grain is the UF (MDIC COMEX, applyFilters' recorteSemMunicipio) has none
  // of a sub-UF recorte's municípios, so every series below is empty, and the RecorteNote above
  // says why. Nothing else is said or drawn then (v1.108.49). Until then the screen drew two empty
  // quantity charts under the convention's note, which blamed the convention and promised "as
  // quantidades abaixo seguem completas" (COMEX, Marajó + Breves, measured 2026-12-07).
  const semMunicipio = !!filtered.recorteSemMunicipio;
  // The convention's note says the quantities stand, so it needs a quantity. A selection that
  // produced nothing in the window — a recorte with no município, a basket the chosen UFs never
  // grew — has neither value nor quantity, and the absence is not the convention's: the note
  // said "Não é produção zero" over PAM's açaí × RS, whose rows are all zero (v1.108.49).
  const temProducao = ts.some((d) => d.v > 0 || d.q_mass > 0 || d.q_vol > 0
    || d.q_count_flow > 0 || d.q_count_stock > 0);
  // The herd explains a selection with no value only when EVERY product in it is a herd. Beside
  // milk or eggs, which have value, a window with none is the convention's (PPM in US$ before
  // 1994, in € before 1999), and until 2026-12-12 the screen blamed the herd for it: PPM with no
  // basket read "estoque sem valor monetário (efetivo dos rebanhos)" over every product it has.
  // `hasStock` (SOME herd) stays the gate of the "veja Rebanho" note below.
  const selecionados = filtered.selectedProducts || [];
  const soEstoque = selecionados.length > 0 && selecionados.every(
    (c) => ((filtered.products || []).find((p) => p.code === c) || {}).measure_kind === 'stock');
  const semValorPorEstoque = !semMunicipio && !hasValue && soEstoque;
  const semValorPorConvencao = !semMunicipio && !hasValue && !soEstoque && temProducao;
  const semProducao = !semMunicipio && !hasValue && !soEstoque && !temProducao;
  // Basket × UF transient: filtered.ts sums ALL products over the selected UFs (the
  // basket is silently dropped) until the product×UF cube lands. Hold the ts-derived
  // aggregate value/quantity/YoY series at an honest loading note rather than render a
  // number that disregards the basket (mirrors ViewOverview's comboPending guard). The
  // per-product composition charts below read productTS and stay basket-correct.
  const comboPending = !!filtered.geoComboPending;
  // A sub-UF narrowing whose mesh or município cube FAILED (v1.108.1), or the basket's UF cube
  // failing beside a UF subset (v1.108.2): nothing is coming, and the ts-derived series would
  // be the un-narrowed ones — data the filter excludes. Held like the pending state; the note
  // says it failed instead of "cruzando…" forever.
  const falha = filtered.subUfLoadError || filtered.geoComboLoadError || null;
  const segura = comboPending || !!falha;
  // The per-product compositions below exist per whole UF at the finest: under a sub-UF recorte
  // they would put products from outside the chosen municípios beneath its chip, so they are
  // not drawn, in any state of the recorte, and the screen says why (v1.108.2).
  const recorteSubUf = !!filtered.subUfRequested;
  // Under a UF subset they are the selected UFs' (v1.108.3). While that read is on its way or
  // after it failed they are held — the national ones would be Brazil's under the UF chip — and
  // SeriesPorUfNote says which; a banco with no per-UF series draws the national ones, and the
  // same note says they are national.
  const porUf = window.seriesPorUf(filtered);
  const composicaoSegura = !!porUf && porUf.estado !== 'nacional';

  return (
    <>
      <window.UnitFamilyBanner families={families} comCesta={!!filtered.basketNarrows} />
      {/* The recorte, named above the series it sums (v1.108.49), as Visão geral, Geografia and
          Concentração name it above theirs. Until then only the chip and the citation said whose
          these sums were. */}
      <window.RecorteNote recorte={filtered.recorteFormas} semMunicipio={semMunicipio} alvo="serie" />

      <window.LoadErrorNote error={falha} />

      {/* Not on a banco with UF data only: its município read answers nothing by construction,
          so "os totais aparecem assim que os municípios carregam" would promise what never comes. */}
      {comboPending && !falha && !semMunicipio && (
        <div className="card subtle" style={{ marginBottom: 12 }}>
          <p className="caption" style={{ padding: '10px 12px' }}>
            {recorteSubUf ? (
              <>
                Carregando o <strong>recorte territorial</strong>… os totais de valor e
                quantidade aparecem assim que os municípios escolhidos carregam.
              </>
            ) : (
              <>
                Cruzando <strong>produto × UF</strong>… os totais de valor e quantidade aparecem
                assim que o cubo territorial carrega.
                {/* Only once the UFs' own series are here (no per-UF note pending): until
                    then the composition below is held, or national, and says so itself. */}
                {!porUf && (filtered.basketNarrows
                  ? ' A composição por produto abaixo já reflete a cesta e as UFs selecionadas.'
                  : ' A composição por produto abaixo já reflete as UFs selecionadas.')}
              </>
            )}
          </p>
        </div>
      )}

      {semValorPorEstoque && (
        <div className="card subtle" style={{ marginBottom: 12 }}>
          <p className="caption" style={{ padding: '10px 12px' }}>
            {filtered.basketNarrows ? 'Esta cesta é um ' : 'O recorte só tem '}
            <strong>estoque sem valor monetário</strong> (efetivo dos rebanhos) — não
            há série de valor. Veja a quantidade em <strong>cabeças</strong> abaixo, ou a perspectiva
            <strong> Rebanho</strong> para a composição por espécie.
          </p>
        </div>
      )}

      {semValorPorConvencao && (
        <div className="card subtle" style={{ marginBottom: 12 }}>
          <p className="caption" style={{ padding: '10px 12px' }}>
            Nenhum ano do período tem valor em <strong>{ccyLabel}</strong> na correção
            escolhida — o índice ou a moeda não alcançam esta janela (o euro existe desde
            1999; o IPCA, desde 1980). Não é produção zero: as <strong>quantidades abaixo
            seguem completas</strong>. Escolha outra convenção métrica, ou um período que a
            convenção atual cubra.
          </p>
        </div>
      )}

      {/* The hero's "Anos cobertos 0" in this screen's words. Held while the selection loads or
          failed: the series then is not the selection's, and the screen already says which. */}
      {semProducao && !segura && (
        <div className="card subtle" style={{ marginBottom: 12 }}>
          <p className="caption" style={{ padding: '10px 12px' }}>
            Nenhum ano do período tem valor ou quantidade acima de zero neste recorte.
          </p>
        </div>
      )}

      {/* Value historic series — ts-derived; held during the basket×UF cube load. */}
      {hasValue && !segura && (
      <div className="card">
        <window.SectionHeader
          overline={`Série histórica · ${ccyLabel}`}
          title={`Valor total · ${valueScaled.label} · ${yearStart}–${yearEnd}`}
          action={
            <span className="caption">{window.deltaTitle('Variação acumulada', first, last, {
              breaks: window.valueEraBreaksFor(database),
              motivo: window.valueGapMotivo && window.valueGapMotivo(window.valueGapFor(database), conv),
            })}</span>
          }
        />
        <window.LineChart data={valueScaled.data} label={valueScaled.label} valueKey="v" color={ccyColor} height={260} />
      </div>
      )}

      {/* A herd STOCK may be in a value-bearing basket but is not summable across species,
          so it is not aggregated here — point to the Rebanho view. Count-family FLOWS
          (ovos/mel) are summable and value-bearing, so they don't trigger this note. */}
      {hasValue && countFamily && hasStock && (
        <div className="card subtle" style={{ marginBottom: 12 }}>
          <p className="caption" style={{ padding: '10px 12px' }}>
            O <strong>efetivo dos rebanhos</strong> (cabeças) está na seleção mas não é exibido aqui —
            cabeças não são somáveis entre espécies. Veja a perspectiva <strong>Rebanho</strong>.
          </p>
        </div>
      )}

      {/* Quantity historic series — one per family. ts-derived → held during cube load. */}
      <div className={'grid-' + (families.length === 2 ? '2' : '1')}>
        {massFamily && !segura && !semMunicipio && (
          <div className="card">
            <window.SectionHeader
              overline={<>Série histórica · <window.UnitFamilyTag family="mass" conv={conv}/></>}
              title={`Quantidade · ${massScaled.label}`}
            />
            <window.LineChart data={massScaled.data} label={massScaled.label} valueKey="q_mass" color="var(--viz-2)" height={220} />
          </div>
        )}
        {volFamily && !segura && !semMunicipio && (
          <div className="card">
            <window.SectionHeader
              overline={<>Série histórica · <window.UnitFamilyTag family="volume" conv={conv}/></>}
              title={`Quantidade · ${volScaled.label}`}
            />
            <window.LineChart data={volScaled.data} label={volScaled.label} valueKey="q_vol" color="var(--viz-4)" height={220} />
          </div>
        )}
      </div>

      {/* YoY variation — ts-derived; held during the basket×UF cube load. */}
      {hasValue && !segura && (
      <div className="card">
        <window.SectionHeader
          overline={`Variação interanual · valor (${ccyLabel})`}
          title={`Crescimento ano a ano · ${yearStart + 1}–${yearEnd}`}
        />
        <window.YoYBars data={valueSeries} valueKey="v" height={200} breaks={yoyBreaks} />
        {yoyCortes.length > 0 && (
          <p className="caption" style={{ margin: '8px 2px 0' }}>
            Sem barra em {window.listaAnosBR(yoyCortes)}: a moeda mudou {yoyCortes.length === 1 ? 'nesse ano' : 'nesses anos'}, e
            sem correção pela inflação a variação mediria a troca de moeda, não a produção. Com
            uma correção em Convenções métricas, todos os anos aparecem.
          </p>
        )}
      </div>
      )}

      {/* Under semMunicipio the card above already says nothing is shown, the composition too. */}
      {recorteSubUf && !semMunicipio && (
        <window.NotApplicableNote note={{
          recorte: 'A composição histórica por produto não aparece com um recorte territorial '
            + 'abaixo da UF: as séries por produto existem por UF inteira, não por município, e '
            + 'ela mostraria números de fora dos municípios escolhidos.',
        }} />
      )}

      {/* The UFs' per-product series held (loading, failed) or national — said once, here. */}
      {!recorteSubUf && <window.SeriesPorUfNote filtered={filtered} />}

      {/* Composition by product · value */}
      {hasValue && !recorteSubUf && !composicaoSegura && (
      <div className="card">
        <window.SectionHeader
          overline={`Composição histórica · valor (${valueStackScaled.label})`}
          title={`Empilhamento por produto · ${yearStart}–${yearEnd}`}
        />
        <window.StackedArea series={valueStackScaled.layers} valueKey="v" label={valueStackScaled.label} height={280} />
      </div>
      )}

      {/* Composition by quantity — per family */}
      <div className={'grid-' + (families.length === 2 ? '2' : '1')}>
        {massFamily && !recorteSubUf && !composicaoSegura && (
          <div className="card">
            <window.SectionHeader
              overline={<>Composição histórica · quantidade <window.UnitFamilyTag family="mass" conv={conv}/></>}
              title={`Produtos em massa · ${massStackScaled.label}`}
            />
            <window.StackedArea series={massStackScaled.layers} valueKey="q" label={massStackScaled.label} height={240} />
          </div>
        )}
        {volFamily && !recorteSubUf && !composicaoSegura && (
          <div className="card">
            <window.SectionHeader
              overline={<>Composição histórica · quantidade <window.UnitFamilyTag family="volume" conv={conv}/></>}
              title={`Produtos em volume · ${volStackScaled.label}`}
            />
            <window.StackedArea series={volStackScaled.layers} valueKey="q" label={volStackScaled.label} height={240} />
          </div>
        )}
      </div>
    </>
  );
}

window.ViewValueVolume = ViewValueVolume;
