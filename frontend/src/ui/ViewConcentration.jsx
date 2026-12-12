// ViewConcentration — how concentrated production is, geographically
// and by product. Lorenz curve + Gini + HHI. Applies to any banco
// (requires no special capability). Honours active filters.
//
// Gini: 0 = perfectly even, 1 = all in one unit.
// HHI:  sum of squared percentage shares (0–10000). >2500 = highly
//       concentrated (US DoJ convention).

// A count fallback names what it leaves out (countUnits.js).
import './CountUnitNotes.jsx';
// window.cestaPorUf (where an active basket's UF grid stands, v1.108.26), and the recorte's
// own products (window.recorteProducts).
import './RecorteNote.jsx';
import './recorteProducts.js';

function ViewConcentration({ summary, conventions, database }) {
  const filtered = window.applyFilters(summary || {}, database);
  const hasGeo = filtered.ufDataFull.length > 0;
  const conv = conventions || window.DEFAULT_CONVENTIONS;

  // A sub-UF recorte on its way, or failed, leaves the UF grid EMPTY for want of data, not of
  // production: "sem dados", "n/d" and "de 0 UFs" read as measurements of an empty recorte
  // (until v1.108.2). The geographic half waits, or says it failed.
  // An active basket's UF grid is the same (v1.108.26): until its cube lands, or after it
  // failed, it has no row. Until then the geographic Gini and HHI measured the whole banco under
  // the basket's chip, with a note beside them saying so.
  const cesta = window.cestaPorUf(filtered);
  const geoEspera = !!filtered.subUfLoading || (!!cesta && cesta.estado === 'carregando');
  const geoFalhou = filtered.subUfLoadError || (cesta && cesta.estado === 'falha' ? cesta.erro : null)
    || null;
  // Under a sub-UF recorte the product cross-section is the recorte's own — one year of the
  // município reader (recorteProducts.js) — never the national per-product series, which
  // answered for the whole country beneath the recorte's chip. Null without a recorte.
  const recorteProds = window.recorteProducts
    ? window.recorteProducts(filtered, summary || {}, database, conv) : null;
  // Without a recorte, under a UF subset, the cross-section is the selected UFs' per-product
  // series (v1.108.3): held while that read is on its way or after it failed — the national
  // series would answer for Brazil beneath the UF chip — and national, said in a note, for a
  // banco with no per-UF series.
  const porUf = recorteProds ? null : window.seriesPorUf(filtered);
  const ufEspera = !!porUf && porUf.estado === 'carregando';
  const ufFalhou = (porUf && porUf.estado === 'falha') ? porUf.erro : null;
  const prodEspera = !!(recorteProds && recorteProds.loading) || ufEspera;
  const prodFalhou = (recorteProds && recorteProds.loadError) || ufFalhou || null;
  const prodIndisponivel = !!(recorteProds && recorteProds.unavailable);
  const prodSegura = prodEspera || !!prodFalhou || prodIndisponivel;
  // The point each product enters the cross-section with:
  // { code, name, tabela, measure_kind, y, v, q, noRow }. Nationally, its latest in-window point
  // (`y` null with none, `noRow` when COMEX's single rule wrote it); under a recorte, the
  // recorte's year (q there is the count — the only quantity this view reads, for a value-less
  // basket). `measure_kind` travels on both paths: a herd is a stock ('stock'), and on value it
  // is named apart instead of read as a product with no value (below).
  const prodPoints = recorteProds
    ? (recorteProds.products || []).map((p) => ({
        code: p.code, name: p.name, tabela: p.tabela, measure_kind: p.measure_kind,
        y: recorteProds.year, v: p.value, q: p.q_count,
      }))
    : Object.entries(filtered.productTS).map(([code, s]) => {
        const last = s[s.length - 1];
        const prod = filtered.products.find(p => p.code === code) || {};
        return {
          code,
          name: prod.name || code,
          tabela: prod.tabela,
          measure_kind: prod.measure_kind,
          y: last ? last.y : null,
          v: last ? last.v : null,
          q: last ? last.q : null,
          noRow: !!(last && last.noRow),
        };
      });

  // Concentration is a point-in-time cross-section. Label each panel with the year
  // it is ACTUALLY computed over (never a different year): the geo distribution uses
  // the latest UF year present in the window (filtered.ufLatestYear, which can lag the
  // requested yearEnd); the product distribution uses each product's latest in-window
  // value (≈ yearEnd). Mark "(parcial)" when that latest year is incomplete (a monthly
  // banco's current year) or when the UF data stops short of the window end.
  const meta = (window.dataStore && window.dataStore.meta) ? window.dataStore.meta(database) : null;
  const lm = (meta && meta.latest) || null;
  // Align with ViewOverview/ViewGeography: a null completeYear still counts as partial
  // (the backend never emits yearComplete=false with completeYear=null today, but keep
  // the three views robust to that) (DOC-8).
  const yearPartialCal = !!lm && lm.yearComplete === false
    && (lm.completeYear == null || filtered.yearEnd > lm.completeYear);
  // The product cross-section takes each product's LATEST in-window value; a product
  // discontinued before yearEnd contributes an EARLIER year, so — unlike the geo panel,
  // a true single-year snapshot — this can MIX terminal years. Only claim the exact year
  // when every product actually reaches yearEnd; otherwise label it honestly as the most
  // recent available per product (avoids over-claiming a synchronized yearEnd cross-section).
  const prodTerminalYears = Object.values(filtered.productTS)
    .map((s) => s[s.length - 1]?.y)
    .filter((y) => y != null);
  const prodRagged = prodTerminalYears.some((y) => y !== filtered.yearEnd);
  // Under a recorte the cross-section is ONE year, the recorte's, and the tag says whose.
  const prodYearTag = recorteProds
    ? (recorteProds.year != null ? `${recorteProds.year} · municípios do recorte` : 'municípios do recorte')
    : prodRagged
      ? `mais recente disponível · ≤ ${filtered.yearEnd}`
      : `${filtered.yearEnd}${yearPartialCal ? ' (parcial)' : ''}`;
  const geoYear = filtered.ufLatestYear;
  const geoPartial = filtered.ufYearPartial || (yearPartialCal && geoYear === filtered.yearEnd);
  const geoYearTag = `${geoYear}${geoPartial ? ' (parcial)' : ''}`;

  // ── Geographic distribution (by UF) ─────────────────────────────────
  // Count ONLY real Brazilian UFs. Trade bancos (COMEX) carry non-state pseudo-
  // origins (EX/ND/ZN/MN/RE…) flagged real:false; folding them in would inflate
  // the unit count and distort the geographic Gini/HHI/top-5/Lorenz. Mirrors the
  // isRealUf guard ViewOverview already applies; falls back to the canonical 27-UF
  // registry for older payloads lacking the `real` flag.
  const isRealUf = u => (u.real != null ? u.real : window.isCanonicalUf(u.uf));
  const realUf   = filtered.ufData.filter(isRealUf);

  // Concentration is computed on VALUE by default. A value-less basket (the livestock
  // herd — a stock with no money) falls back to a COUNT so the Gini/HHI/Lorenz are real
  // instead of all-zero. The metric formulas are measure-agnostic; we feed them ONE count
  // group (countUnits.js) — the herd's heads, else the counted production — and relabel
  // "valor" with what it counts. Never the whole family: heads plus eggs is not a measure.
  // `> 0` already answers false for an absent value (null > 0, undefined > 0): no `|| 0`.
  const anyValue = realUf.some(u => u.value > 0)
    || prodPoints.some(p => p.v > 0);
  const countGroups = filtered.countGroups || [];
  // Only ever compared with `> 0` below, which answers false for an absent quantity too.
  const lastQ = (code) => (prodPoints.find(p => p.code === code) || {}).q;
  const countGroup = anyValue ? null
    : (window.countGroupWithData(countGroups, realUf)
      || countGroups.find(g => !g.mixed && g.products.some(p => lastQ(p.code) > 0))
      || null);
  const onCount = !!countGroup;
  const inCountGroup = new Set(onCount ? countGroup.products.map(p => p.code) : []);
  // A basket of herds has no money BY NATURE; anything else in it has value, just not in
  // this convention (eggs in € before 1999). The note says which of the two it is.
  const selected = filtered.selectedProducts || [];
  const soRebanho = onCount && selected.length > 0 && selected.every(
    c => (filtered.products.find(p => p.code === c) || {}).measure_kind === 'stock');
  // Whose value is missing: the basket's when one narrows the banco, else the recorte's. With no
  // basket, `selected` is the whole banco, and until 2026-12-12 a convention with no value (eggs
  // in € before 1999) read "Esta cesta não tem valor" over a basket nobody chose.
  const quemNaoTem = filtered.basketNarrows ? 'Esta cesta não tem' : 'O recorte não tem';
  const measureLabel = onCount ? countGroup.plural : 'valor';
  const ufMeasure   = u => (onCount ? (u[countGroup.key] || 0) : u.value);
  // The quantity as it came: an absent one is dropped by the `> 0` filter below, exactly as the
  // value is, instead of standing in as a counted zero.
  const prodMeasure = pt => (onCount ? pt.q : pt.v);

  const ufValues = realUf.map(ufMeasure).filter(v => v > 0);
  // Override `value` with the active measure so every downstream consumer (bars,
  // topNShare, Lorenz) reads the same field regardless of the value-vs-headcount basis.
  const ufSorted = realUf.filter(u => ufMeasure(u) > 0)
    .map(u => ({ ...u, value: ufMeasure(u) }))
    .sort((a, b) => b.value - a.value);

  // ── Product distribution (latest year, by product) ──────────────────
  // On a count, only the group's own products enter (each by its own count): the rest of
  // the basket counts something else, and is named on screen (CountLeftOutNote).
  // On value, a herd never enters: it is a stock, with no money value in any convention (the SQL
  // sums value over flow rows only), and it is named apart ("Efetivo de rebanho"), as the Visão
  // geral names it beside its donut (dataFilters.js, isHerd). On the herd's own count it IS the
  // curve. The same predicate keeps it out of the curve and puts it in the list, so the two never
  // disagree, whatever value a stock row would carry.
  const ehEstoque = (p) => p.measure_kind === 'stock';
  const prodValues = prodPoints
    .filter(p => (onCount ? inCountGroup.has(p.code) : !ehEstoque(p)))
    .map(p => ({ code: p.code, name: p.name, value: prodMeasure(p) }))
    .filter(p => p.value > 0)
    .sort((a, b) => b.value - a.value);

  // The products the curve leaves out, named under it by reason, as the Visão geral names the
  // ones its donut leaves out. ES, import, with no basket: 31 of the 39 codes ES imported end the
  // window at zero, and they left the curve unnamed (measured 2026-12-12). `semOperacao`: the
  // zero COMEX's single rule wrote (inside the code's period the source registers every
  // operation, and there was none); `zero`: a zero the source registered; `semMedida`: no
  // measure in this convention; `semPonto`: no point in the window; `rebanho`: on value, a herd
  // (a stock), tested FIRST, as the Visão geral does: its value is absent by nature, not for want
  // of a convention, and "Sem valor nesta convenção" named eight herds of PPM as if another
  // convention would give them one (Brasil, no basket, measured 2026-12-12). Each product enters
  // with its latest point in the window, so a list names a year only when its products share it.
  const foraDaCurva = { semOperacao: [], zero: [], semMedida: [], semPonto: [], rebanho: [] };
  prodPoints
    .filter(p => !onCount || inCountGroup.has(p.code))
    .forEach((p) => {
      const m = prodMeasure(p);
      if (!onCount && ehEstoque(p)) foraDaCurva.rebanho.push(p);
      else if (p.y == null) foraDaCurva.semPonto.push(p);
      else if (!Number.isFinite(m)) foraDaCurva.semMedida.push(p);
      else if (m > 0) return;
      else if (p.noRow) foraDaCurva.semOperacao.push(p);
      else foraDaCurva.zero.push(p);
    });
  // Labelled together, so a name both halves of a table share reads its half (labelProductRows).
  const rotuloDe = new Map(window.labelProductRows(prodPoints, database)
    .map((p, i) => [prodPoints[i], p.name || p.code]));
  const nomesFora = (lista) => lista.map(p => rotuloDe.get(p))
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const anoFora = (lista) => {
    const anos = [...new Set(lista.map(p => p.y))];
    return anos.length === 1 ? window.rotuloDoAno(database, anos[0]) : null;
  };
  // What the product half measures, in words: the value, or the count it falls back to.
  const medidaProd = !onCount ? 'valor' : countGroup.total === 'stock' ? 'efetivo' : 'quantidade';
  // Under a UF subset the products are the selected UFs' (seriesPorUf): the sentence names them.
  const ondeProd = !recorteProds && filtered.productUfRequested ? window.naUfEscolhida(summary) : '';
  const notasForaDaCurva = () => {
    const um = (l) => l.length === 1;
    const entra = (l) => (um(l) ? 'entra' : 'entram');
    const dele = (l) => (um(l) ? 'dele' : 'deles');
    const substantivo = onCount && countGroup.total === 'stock' ? 'espécies' : 'produtos';
    // The year in the title when the list shares one; else the sentence says whose year it is.
    const quando = (ano) => (ano ? 'nesse ano' : 'no ano mais recente de cada um na janela');
    const emAno = (ano) => (ano ? ` em ${ano}` : '');
    const { semOperacao, zero, semMedida, semPonto, rebanho } = foraDaCurva;
    const [anoOp, anoZero, anoSem] = [semOperacao, zero, semMedida].map(anoFora);
    return (
      <>
        <window.CollapsingNameList
          titulo={`Nenhuma operação registrada${emAno(anoOp)}`} itens={nomesFora(semOperacao)}
          substantivo={substantivo}
          regra={`A fonte registra toda operação, e não há operação ${dele(semOperacao)}${ondeProd} `
            + `${quando(anoOp)}. ${onCount ? 'A quantidade' : 'O valor'} é zero, por isso não `
            + `${entra(semOperacao)} na curva.`} />
        <window.CollapsingNameList
          titulo={`${onCount ? `Sem ${countGroup.plural}` : 'Valor zero'}${emAno(anoZero)}`}
          itens={nomesFora(zero)} substantivo={substantivo}
          regra={`A fonte ${um(zero) ? 'o registra' : 'os registra'} ${quando(anoZero)} com `
            + `${medidaProd} zero, por isso não ${entra(zero)} na curva.`} />
        <window.CollapsingNameList
          titulo={onCount ? `Sem dado${emAno(anoSem)}` : 'Sem valor nesta convenção'}
          itens={nomesFora(semMedida)} substantivo={substantivo}
          regra={onCount
            ? `A fonte não traz ${medidaProd === 'efetivo' ? 'o efetivo' : 'a quantidade'} `
              + `${dele(semMedida)} ${quando(anoSem)}, por isso não ${entra(semMedida)} na curva.`
            : `${um(semMedida) ? 'Não tem' : 'Não têm'} valor nesta convenção `
              + `${anoSem ? `em ${anoSem}` : quando(null)}, por isso não ${entra(semMedida)} na curva.`} />
        <window.CollapsingNameList
          titulo="Sem registro na janela" itens={nomesFora(semPonto)} substantivo={substantivo}
          regra={`Nenhum ano da janela selecionada traz registro ${dele(semPonto)}, por isso não `
            + `${entra(semPonto)} na curva.`} />
        <window.CollapsingNameList
          titulo="Efetivo de rebanho" itens={nomesFora(rebanho)} substantivo="espécies"
          regra="O efetivo é um estoque, sem valor monetário, e não entra na curva." />
      </>
    );
  };
  // Where the products the KPI counts come from: the recorte's, the basket's, or, with no
  // basket, every product above zero (the subtitle said "na cesta" with no basket chosen).
  // `basketNarrows`, the Perfil do produto's question too: a basket in UN Comtrade, a banco with
  // no UF grid, narrows the products all the same.
  const deProdutos = (n) => `de ${n} ${n === 1 ? 'produto' : 'produtos'} `
    + (recorteProds ? 'no recorte'
      : filtered.basketNarrows ? 'na cesta'
      : `com ${medidaProd} acima de zero`);

  // ── Metrics ──────────────────────────────────────────────────────────
  const gini = (vals) => {
    const s = vals.slice().filter(v => v > 0).sort((a, b) => a - b);
    const n = s.length;
    if (n < 2) return 0;
    const total = s.reduce((a, b) => a + b, 0);
    if (!total) return 0;
    let cum = 0;
    s.forEach((v, i) => { cum += (i + 1) * v; });
    return (2 * cum) / (n * total) - (n + 1) / n;
  };
  // HHI devolve NULL sem unidades — não 0. Um 0 aqui era lido pela faixa como "baixa
  // concentração", em VERDE, para um conjunto vazio: um sinal de tudo-certo sobre nada.
  // O Gini ao lado já recusava com "n/d" (giniInfo, abaixo) e o comentário dele explica
  // por quê; a mesma regra faltava no gêmeo, no mesmo arquivo, 27 linhas depois.
  const hhi = (vals) => {
    const total = window.sumPresent(vals);
    if (!total || !vals.length) return null;
    return vals.reduce((s, v) => s + Math.pow((v / total) * 100, 2), 0);
  };
  // A MESMA regra do HHI acima, que faltava aqui: `total = ... || 1` devolvia 0/1 = 0
  // para um conjunto vazio, e "0% concentrado" se lê como "perfeitamente disperso" — a
  // afirmação oposta de "não há o que concentrar". `hasGeo` só exige LINHAS de UF, não
  // valores positivos, então um recorte cujos produtos não produzem nada em UF alguma
  // chega até aqui com a lista cheia e os valores zerados. null vira '—' no fmtPct.
  //
  // Uma UF só NÃO é recusa: 100% é a resposta certa, e o piso aqui é sobre a ausência
  // de base, não sobre base pequena.
  const topNShare = (sorted, n) => {
    const total = window.sumPresent(sorted.map(x => x.value));
    if (!total || total <= 0) return null;
    return window.ratioPresent(window.sumPresent(sorted.slice(0, n).map(x => x.value)), total);
  };

  const ufGini = gini(ufValues);
  const ufHHI  = hhi(ufValues);
  const prodGini = gini(prodValues.map(p => p.value));
  const prodHHI  = hhi(prodValues.map(p => p.value));
  const top5UF = topNShare(ufSorted, 5);
  const top3Prod = topNShare(prodValues, 3);

  const hhiBand = (h) =>
    !Number.isFinite(h) ? { label: 'sem dados', color: 'var(--fg-4)' }
    : h > 2500 ? { label: 'alta concentração', color: 'var(--err)' }
    : h > 1500 ? { label: 'concentração moderada', color: 'var(--warn)' }
    : { label: 'baixa concentração', color: 'var(--ok)' };
  // O número do HHI na tela: 'n/d' quando não há conjunto para medir.
  const hhiValue = (h) => (Number.isFinite(h) ? Math.round(h).toLocaleString('pt-BR') : 'n/d');
  const giniBand = (g) =>
    g > 0.6 ? { label: 'muito desigual', color: 'var(--err)' }
    : g > 0.4 ? { label: 'desigual', color: 'var(--warn)' }
    : { label: 'relativamente uniforme', color: 'var(--ok)' };

  // Gini/Lorenz need ≥2 units to mean anything. With a single product/UF the
  // formula degenerates to 0 ("relativamente uniforme"), which contradicts the
  // HHI reading (max concentration). Surface "n/d" instead of a false reading.
  const giniInfo = (count, g) => count < 2
    ? { value: 'n/d', label: count === 1 ? 'unidade única' : 'sem dados', color: 'var(--fg-4)' }
    : { value: g.toFixed(2).replace('.', ','), ...giniBand(g) };
  const ufG   = giniInfo(ufValues.length, ufGini);
  const prodG = giniInfo(prodValues.length, prodGini);

  // What a held number shows — "…" on its way, "—" failed or unanswerable — and why. Same
  // marks as the Visão geral strip, so one recorte reads the same on every screen.
  const geoSegura = geoEspera || !!geoFalhou;
  const geoKpi = (val) => (geoFalhou ? '—' : geoEspera ? '…' : val);
  const geoSub = (txt) => (filtered.subUfLoadError ? 'recorte sub-UF não carregado'
    : filtered.subUfLoading ? 'carregando o recorte sub-UF…'
    : cesta ? cesta.curto : txt);
  const prodKpi = (val) => ((prodFalhou || prodIndisponivel) ? '—' : prodEspera ? '…' : val);
  // The product half never reads the basket's UF grid: only the recorte's failure reaches it.
  const prodSub = (txt) => (filtered.subUfLoadError ? 'recorte sub-UF não carregado'
    : ufFalhou ? 'séries das UFs não carregadas'
    : prodFalhou ? 'produtos do recorte não carregados'
    : prodIndisponivel ? 'sem composição por produto abaixo da UF'
    : ufEspera ? 'carregando as séries das UFs…'
    : prodEspera ? 'carregando os produtos do recorte…' : txt);
  const aviso = (texto) => (
    <p className="caption" style={{ padding: '24px 4px', textAlign: 'center' }}>{texto}</p>
  );
  const geoAviso = () => aviso(filtered.subUfLoadError
    ? 'Não foi possível carregar o recorte territorial.'
    : cesta ? cesta.texto
    : 'Carregando o recorte territorial…');
  const prodAviso = () => aviso(filtered.subUfLoadError ? 'Não foi possível carregar o recorte territorial.'
    : (ufEspera || ufFalhou) ? porUf.texto
    : prodFalhou ? 'Não foi possível carregar os produtos dos municípios do recorte.'
    : prodIndisponivel ? 'Este banco não tem a composição por produto abaixo da UF.'
    : 'Carregando os produtos dos municípios do recorte…');

  return (
    <>
      <window.RecorteNote recorte={filtered.recorteFormas} semMunicipio={filtered.recorteSemMunicipio} />
      {/* The basket's own failure has its own alert: LoadErrorNote's "podem estar incompletos"
          would be wrong, since no number by UF is shown at all. */}
      <window.LoadErrorNote error={filtered.subUfLoadError || prodFalhou} />
      <window.CestaPorUfNote filtered={filtered}
                             efeito="A concentração geográfica (por UF) fica sem números" />
      {/* The product half's loading and failure are said in its own card; a banco with no
          per-UF series draws the national ones, and that is said here. */}
      {porUf && porUf.estado === 'nacional' && <window.SeriesPorUfNote filtered={filtered} />}
      {onCount && (
        <div style={{ margin: '0 2px 4px' }}>
          <p className="caption" style={{ margin: 0 }}>
            {soRebanho
              ? <>ⓘ {quemNaoTem} valor monetário (efetivo dos rebanhos) — a concentração
                  é calculada sobre as <strong>cabeças</strong>.</>
              : <>ⓘ {quemNaoTem} valor nesta convenção — a concentração é calculada sobre
                  {countGroup.total === 'stock' ? ' o efetivo' : ' a quantidade'}, em{' '}
                  <strong>{countGroup.plural}</strong>.</>}
          </p>
          <window.CountLeftOutNote groups={countGroups} shown={countGroup} database={database}
                                   marginTop={4} />
        </div>
      )}

      {/* KPI strip */}
      <div className="kpi-row">
        {hasGeo ? (
        <>
        <window.KpiCardSpark
          label="Gini · geográfico (UF)"
          value={geoKpi(ufG.value)}
          sub={geoSub(ufG.label)}
        />
        <window.KpiCardSpark
          label="HHI · geográfico (UF)"
          value={geoKpi(hhiValue(ufHHI))}
          sub={geoSub(hhiBand(ufHHI).label)}
        />
        {/* fmtPctCum (v1.108.27): the five largest of sixteen read "100,0%" over a sub line that
            counts the sixteen. Only when the five are every UF is the share the whole. */}
        <window.KpiCardSpark
          label="Concentração nas 5 maiores UFs"
          value={geoKpi(window.fmtPctCum(top5UF, ufSorted.length <= 5))}
          sub={geoSub(`de ${ufSorted.length} ${ufSorted.length === 1 ? 'UF' : 'UFs'} com produção`)}
        />
        <window.KpiCardSpark
          label="Concentração nos 3 maiores produtos"
          value={prodKpi(window.fmtPctCum(top3Prod, prodValues.length <= 3))}
          sub={prodSub(deProdutos(prodValues.length))}
        />
        </>
        ) : (
        <>
        <window.KpiCardSpark
          label="Gini · por produto"
          value={prodG.value}
          sub={prodG.label}
        />
        <window.KpiCardSpark
          label="HHI · por produto"
          value={hhiValue(prodHHI)}
          sub={hhiBand(prodHHI).label}
        />
        <window.KpiCardSpark
          label="Concentração nos 3 maiores produtos"
          value={window.fmtPctCum(top3Prod, prodValues.length <= 3)}
          sub={deProdutos(prodValues.length)}
        />
        </>
        )}
      </div>

      {/* Lorenz curves */}
      <div className="grid-2">
        {hasGeo && (
        <div className="card">
          <window.SectionHeader
            overline={geoSegura ? 'Curva de Lorenz · geográfica' : `Curva de Lorenz · geográfica · ${geoYearTag}`}
            title={`Desigualdade entre UFs · Gini ${geoKpi(ufG.value)}`}
            action={geoSegura ? null
              : <span className="caption" style={{ color: ufG.color }}>{ufG.label}</span>}
          />
          {geoSegura ? geoAviso()
            : <window.LorenzCurve values={ufValues} color="var(--viz-2)" xLabel="UFs" yLabel={measureLabel} height={300} />}
        </div>
        )}
        <div className="card">
          <window.SectionHeader
            overline={`Curva de Lorenz · por produto · ${prodYearTag}`}
            title={`Desigualdade entre produtos · Gini ${prodKpi(prodG.value)}`}
            action={prodSegura ? null
              : <span className="caption" style={{ color: prodG.color }}>{prodG.label}</span>}
          />
          {prodSegura ? prodAviso()
            : <window.LorenzCurve values={prodValues.map(p => p.value)} color="var(--viz-5)" xLabel="produtos" yLabel={measureLabel} height={300} />}
          {!prodSegura && notasForaDaCurva()}
        </div>
      </div>

      {/* Top-5 UF concentration bars + HHI gauges */}
      <div className="grid-2">
        {hasGeo && (
        <div className="card">
          <window.SectionHeader
            overline={geoSegura ? 'Participação acumulada · UFs' : `Participação acumulada · UFs · ${geoYearTag}`}
            title="Quem concentra a produção"
          />
          {geoSegura ? geoAviso() : (() => {
            // v1.108.27: a UF above zero with a share under 0,05% read "0,0%" (PAM · açaí, 2025:
            // "#9 CE 0,0% · #10 ES 0,0%"), and the running total "100,0%" from #9 on, with six UFs
            // still to add. fmtPctSig keeps a digit of the share; fmtPctCum keeps the running total
            // below 100% until the last UF; and the cut at ten is said, with what the rest adds.
            // sumPresent / addPresent, not a raw `+`: ufSorted holds only UFs above zero, so these
            // are the same numbers, and an absent value could never come back as a measured 0.
            // The old `|| 1` was dead code: with no UF the rows below never run.
            const total = window.sumPresent(ufSorted.map(u => u.value));
            const LIMITE = 10;
            let somado = 0;
            const linhas = ufSorted.slice(0, LIMITE).map((u, i) => {
              const share = u.value / total;
              somado = window.addPresent(somado, u.value);
              // The sum over the total, not a running sum of shares: the same values added in the
              // same order as `total`, so the complete list ends on exactly 1.
              const acc = somado / total;
              return (
                <div key={u.uf} className="conc-row">
                  <span className="conc-rank tnum">#{i + 1}</span>
                  <span className="conc-name">{u.uf} · {u.name}</span>
                  <div className="conc-bar"><div style={{ width: (share * 100).toFixed(1) + '%', background: 'var(--viz-2)' }}></div></div>
                  <span className="conc-share tnum">{window.fmtPctSig(share)}</span>
                  <span className="conc-acc tnum">{window.fmtPctCum(acc, i === ufSorted.length - 1)}</span>
                </div>
              );
            });
            const fora = ufSorted.length - LIMITE;
            const resto = window.ratioPresent(total - somado, total);
            return (
              <div className="conc-list">
                {linhas}
                <div className="conc-head-note">
                  <span></span><span></span><span></span>
                  <span className="caption">indiv.</span>
                  <span className="caption">acum.</span>
                </div>
                {fora > 0 && (
                  <p className="caption conc-cut" style={{ margin: '8px 0 0' }}>
                    As {LIMITE} maiores das {ufSorted.length} UFs com {measureLabel} acima de zero
                    em {geoYearTag}. {fora === 1
                      ? `A outra soma ${window.fmtPctSig(resto)}.`
                      : `As outras ${fora} somam ${window.fmtPctSig(resto)}.`}
                  </p>
                )}
              </div>
            );
          })()}
        </div>
        )}

        <div className="card">
          <window.SectionHeader
            overline="Índice Herfindahl-Hirschman (HHI)"
            title="Leitura da concentração"
          />
          <div className="conc-hhi">
            {hasGeo && (
            <div className="conc-hhi-row">
              <span className="conc-hhi-label">Geográfico (UF)</span>
              <div className="conc-hhi-track">
                <div className="conc-hhi-fill" style={{ width: (geoSegura ? 0 : Math.min(100, ((ufHHI || 0) / 10000) * 100)) + '%', background: hhiBand(ufHHI).color }}></div>
                <span className="conc-hhi-mark" style={{ left: '15%' }} title="1500"></span>
                <span className="conc-hhi-mark" style={{ left: '25%' }} title="2500"></span>
              </div>
              <span className="conc-hhi-val tnum">{geoKpi(hhiValue(ufHHI))}</span>
            </div>
            )}
            <div className="conc-hhi-row">
              <span className="conc-hhi-label">Por produto</span>
              <div className="conc-hhi-track">
                <div className="conc-hhi-fill" style={{ width: (prodSegura ? 0 : Math.min(100, ((prodHHI || 0) / 10000) * 100)) + '%', background: hhiBand(prodHHI).color }}></div>
                <span className="conc-hhi-mark" style={{ left: '15%' }}></span>
                <span className="conc-hhi-mark" style={{ left: '25%' }}></span>
              </div>
              <span className="conc-hhi-val tnum">{prodKpi(hhiValue(prodHHI))}</span>
            </div>
            <dl className="conc-scale">
              <dt><span className="conc-dot" style={{ background: 'var(--ok)' }}></span>&lt; 1500</dt><dd>baixa concentração</dd>
              <dt><span className="conc-dot" style={{ background: 'var(--warn)' }}></span>1500–2500</dt><dd>concentração moderada</dd>
              <dt><span className="conc-dot" style={{ background: 'var(--err)' }}></span>&gt; 2500</dt><dd>alta concentração</dd>
            </dl>
            <p className="caption conc-note">
              HHI = soma dos quadrados das participações percentuais. As marcas no trilho indicam os limiares 1500 e 2500 (convenção US DoJ).
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

window.ViewConcentration = ViewConcentration;
