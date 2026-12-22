// ViewValueVolume — historic evolution of value and quantity,
// with quantity strictly segregated by unit family.
// All currency / correction / mass / volume formatting goes through
// the global metric conventions (props.conventions).

// window.seriesPorUf + SeriesPorUfNote — imported for real, so the view's tests load them.
import './RecorteNote.jsx';
// The list that names the layers a stack leaves out, collapsed past 10 names.
import './CollapsingNameList.jsx';

// The layers a stack leaves out, named under it by reason, with the Concentração's titles and
// order: no measure, then no record in the window, then the herd (v1.108.60).
function ForaDoEmpilhamento({ fora, medida }) {
  const um = (l) => l.length === 1;
  const entra = (l) => (um(l) ? 'entra' : 'entram');
  const dele = (l) => (um(l) ? 'dele' : 'deles');
  const { semMedida, semRegistro, rebanho } = fora;
  return (
    <>
      <window.CollapsingNameList
        titulo={medida === 'valor' ? 'Sem valor nesta convenção' : 'Sem quantidade na janela'}
        itens={semMedida} substantivo="produtos"
        regra={medida === 'valor'
          ? `${um(semMedida) ? 'Não tem' : 'Não têm'} valor nesta convenção em nenhum ano da `
            + `janela, por isso não ${entra(semMedida)} no empilhamento.`
          : `A fonte não traz a quantidade ${dele(semMedida)} em nenhum ano da janela, por isso `
            + `não ${entra(semMedida)} no empilhamento.`} />
      <window.CollapsingNameList
        titulo="Sem registro na janela" itens={semRegistro} substantivo="produtos"
        regra={`Nenhum ano da janela selecionada traz registro ${dele(semRegistro)}, por isso não `
          + `${entra(semRegistro)} no empilhamento.`} />
      <window.CollapsingNameList
        titulo="Efetivo de rebanho" itens={rebanho} substantivo="espécies"
        regra="O efetivo é um estoque, sem valor monetário, e não entra no empilhamento." />
    </>
  );
}

// One stack card's body: the chart of the layers the stack draws, and under it the ones it leaves
// out. A stack with no layer left draws no chart, which would be an empty frame: the names under
// it say why. When the recorte has no product of the stack at all, there is no name to give, and
// one sentence says so (v1.108.60). The value stack takes every family, so its sentence names no
// family. It shows only when two reads disagree: the total sums a UF grid (a UF subset, or a
// basket's cube) and the products come from another read, which nothing but the data keeps from
// answering empty beside a total above zero. Read from the snapshot alone, a total above zero
// brings its product.
function Empilhamento({ pilha, fora, valueKey, medida, height }) {
  const ninguemFora = !fora.semMedida.length && !fora.semRegistro.length && !fora.rebanho.length;
  return (
    <>
      {pilha.layers.length > 0 && (
        <window.StackedArea series={pilha.layers} valueKey={valueKey} label={pilha.label} height={height} />
      )}
      {pilha.layers.length === 0 && ninguemFora && (
        <p className="caption" style={{ marginTop: 10 }}>
          {medida === 'valor'
            ? 'Nenhum produto tem registro no recorte.'
            : 'Nenhum produto desta família de unidades tem registro no recorte.'}
        </p>
      )}
      <ForaDoEmpilhamento fora={fora} medida={medida} />
    </>
  );
}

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

  // Per-product stacked series — split by family, scaled by current units. A product's colour
  // comes from its place among ALL the codes of productTS, so it keeps one colour across the
  // three stacks whichever layers each one draws.
  const PRODS = filtered.products || [];
  const COLORS = [...window.VIZ_SCALE, 'var(--pres-gray-200)', 'var(--pres-gray-300)'];
  const linhas = Object.entries(filtered.productTS || {}).map(([code, data]) => {
    const prod = PRODS.find(p => p.code === code) || {};
    return { code, data, prod, name: prod.name || code, tabela: prod.tabela };
  });
  // Labelled together, so a name both halves of a PEVS table share reads its half in the legend,
  // the hover and the notes (labelProductRows). Madeira em tora, Lenha and Carvão vegetal each
  // read twice in the legend, with nothing to tell the extração from the silvicultura (v1.108.60).
  const nomes = window.labelProductRows(linhas, database).map(r => r.name);
  const entradas = linhas.map((l, i) => ({
    ...l,
    name: nomes[i],
    // The product's family, not its first point's: a window with no point has no first point,
    // and the quantity stacks dropped that product without a word (v1.108.60).
    family: l.prod.family || l.data[0]?.family,
    color: COLORS[i % COLORS.length],
  }));

  // The layers a stack draws, and the ones it leaves out, by reason. A layer stays when some year
  // of the window carries its measure, a measured zero included: absence is not zero, and a zero
  // is not absence. One that carries none drew nothing and took a place in the legend. With no
  // basket every code the recorte operated in ANY year was a layer, those that operated only
  // outside the window included: applyFilters gives them an empty window under COMEX's single
  // rule. MDIC COMEX, import, 2015–2018: in ES 31 of the 40 layers of the value stack, in Brazil
  // 33 of 109 (prod, 2026-12-18; v1.108.54's readings had 31 of 39 in ES). The quantity stacks
  // took them out with no word instead (`family` above). A herd leaves the value stack by its
  // kind, first, as in the Concentração: a stock has no money value in any convention
  // (v1.108.60).
  //   scalePresent, not `d[key] * mul`: a year with no quantity in the product's unit (UN
  //   Comtrade, since v1.108.8) has q null, and `null * mul === 0` drew it as a layer at zero.
  const separar = (lista, key, mul) => {
    const camadas = [];
    const fora = { semMedida: [], semRegistro: [], rebanho: [] };
    lista.forEach((e) => {
      if (key === 'v' && e.prod.measure_kind === 'stock') { fora.rebanho.push(e.name); return; }
      const data = e.data.map(d => ({ ...d, [key]: window.scalePresent(d[key], mul) }));
      if (!data.length) fora.semRegistro.push(e.name);
      else if (!data.some(d => Number.isFinite(d[key]))) fora.semMedida.push(e.name);
      else camadas.push({ code: e.code, name: e.name, family: e.family, data, color: e.color });
    });
    Object.values(fora).forEach(l => l.sort((a, b) => a.localeCompare(b, 'pt-BR')));
    return { camadas, fora };
  };

  // Value-stacked applies currency + correction (base-aware).
  const cvf = window.convFactor(conv);
  // PRODUCT_TS.v is in base-currency mi internally; multiply 1e6 to absolute.
  const valorPorProduto = separar(entradas, 'v', 1e6 * cvf);
  // PRODUCT_TS.q is in mil units (mil t / mi m³); scale to display unit.
  const massaPorProduto = separar(entradas.filter(e => e.family === 'mass'), 'q', massMul);
  const volumePorProduto = separar(entradas.filter(e => e.family === 'volume'), 'q', volMul);

  // ---- Scale series for charts when auto-scale is enabled ----------
  const valueMax = Math.max(...valueSeries.map(d => d.v), 0);
  const valueScaled = window.scaleSeries(valueSeries, valueMax, conv, 'v', fx.symbol);

  const massMax = Math.max(...massSeries.map(d => d.q_mass), 0);
  const massScaled = window.scaleSeries(massSeries, massMax, conv, 'q_mass', massAx);

  const volMax = Math.max(...volSeries.map(d => d.q_vol), 0);
  const volScaled = window.scaleSeries(volSeries, volMax, conv, 'q_vol', volAx);

  // Stacked: scale each layer using the same factor (sum-based ref)
  const _scaleStack = (layers, key, unit) => {
    // Every layer has a point now (separar). Until v1.108.60 the FIRST layer decided: an empty
    // one returned the whole stack unscaled, whatever the others held.
    if (!layers.length) return { layers, label: unit };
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
      // ratioPresent, not `d[key] / factor`: in JS `null / factor === 0`, and the division
      // undid the scalePresent of `separar`, above — the year that the currency or the deflator
      // does not reach came back as a band stuck at zero, inside the stacked area.
      data: l.data.map(d => ({ ...d, [key]: window.ratioPresent(d[key], factor) })),
    }));
    return { layers: out, label: window.scaleLabel(unit, suffix) };  // shared grammar (DEDUP-9)
  };

  const valueStackScaled = _scaleStack(valorPorProduto.camadas, 'v', fx.symbol);
  const massStackScaled  = _scaleStack(massaPorProduto.camadas, 'q', massAx);
  const volStackScaled   = _scaleStack(volumePorProduto.camadas, 'q', volAx);

  // Empty series → ABSENT extremes (v: null), not an invented zero: deltaTitle
  // refuses with a reason instead of claiming "+0%".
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
  // WHY there is no value — and that distinction is what separates an honest refusal from
  // misinformation. `valueMax > 0` is false in TWO cases that have nothing to do with each other: a herd
  // (stock, no monetary value by nature) and a window that the currency or the deflator
  // does not reach (the euro only exists since 1999, the IPCA since 1980). Measured on screen:
  // madeira, carvão and lenha in euro before 1999 received the REBANHO note, sending the
  // researcher to look at "cabeças" and the Rebanho perspective — for forest products.
  // `hasStock` reads measure_kind, which is the true signal.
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
        <Empilhamento pilha={valueStackScaled} fora={valorPorProduto.fora} valueKey="v" medida="valor" height={280} />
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
            <Empilhamento pilha={massStackScaled} fora={massaPorProduto.fora} valueKey="q" medida="quantidade" height={240} />
          </div>
        )}
        {volFamily && !recorteSubUf && !composicaoSegura && (
          <div className="card">
            <window.SectionHeader
              overline={<>Composição histórica · quantidade <window.UnitFamilyTag family="volume" conv={conv}/></>}
              title={`Produtos em volume · ${volStackScaled.label}`}
            />
            <Empilhamento pilha={volStackScaled} fora={volumePorProduto.fora} valueKey="q" medida="quantidade" height={240} />
          </div>
        )}
      </div>
    </>
  );
}

window.ViewValueVolume = ViewValueVolume;
