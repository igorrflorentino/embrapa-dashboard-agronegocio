// ViewProductivity — agricultural AREA × YIELD perspective. Meaningful only
// for bancos that provide the 'yield' capability (IBGE PAM). Pick a crop and
// see its national yield/area trajectory plus the per-UF productivity geography.
//
// Self-data view: it reads its own data producer (window.productivityData),
// exactly like ViewFlows/ViewSeasonality. That producer is API-backed — it queries
// the real /api/productivity endpoint (rendimento = produção ÷ área colhida,
// computed server-side from the PAM Gold table) — so this is live, not synthetic.
// The beta caveat banner is rendered globally by MainScreen (window.MaturityBanner),
// so it is intentionally NOT repeated here.

// window.recorteNaoSeAplica — imported for real, so the view's tests load it on their own.
import './RecorteNote.jsx';
// window.CollapsingNameList, for the same reason: the coverage note below is the half of the
// yield's pairing that says who stands on part of the production, and a stub would keep the
// test green with the screen silent.
import './CollapsingNameList.jsx';

const { useState: useProdState } = React;

function ViewProductivity({ summary, conventions, database }) {
  const [crop, setCrop] = useProdState(null);
  const data = window.productivityData(database, crop, summary);
  // Only for whether a sub-UF recorte is asked for (window.recorteNaoSeAplica): this view
  // reads its own producer, never applyFilters' series.
  const recorteState = window.applyFilters ? window.applyFilters(summary || {}, database) : null;
  // The UF filter now reaches this reader, and yield is a RATIO — so the aggregate
  // becomes the SELECTED states' yield, not a smaller slice of a national one.
  // Labelling it "nacional" would then be a wrong number, so the scope word follows
  // the filter (the payload echoes `states` back from the seam).
  const scopeWord = window.geoScopeLabel ? window.geoScopeLabel(data && data.states) : 'nacional';

  if (!data) {
    return (
      <window.EmptyCard>
        Esta fonte não expõe rendimento agrícola. Selecione um banco com a dimensão de produtividade.
      </window.EmptyCard>
    );
  }

  const activeCrop = data.crop.code;
  // The crop's name, or none while the very first read of the banco is on its way (the
  // producer remembers the list from then on): the titles then name no crop, instead of
  // reading " · produtividade nacional" and "Onde  rende mais" (v1.108.26).
  const cropName = data.crop.name || '';
  const yUnit = data.yieldUnit;

  // roundPresent, não Math.round: `Math.round(null) === 0` transformava um rendimento
  // AUSENTE (UF sem área colhida) em "0 kg/ha", uma afirmação que ninguém mediu.
  const fmtY    = (v) => window.numBR(window.roundPresent(v), 0) + ' ' + yUnit;
  // Sub-1000 values get the bare unit — without this tier they'd divide by 1e3 and round,
  // so 500 ha rendered as "1 mil ha" and the empty/loading frame (0) as "0 mil ha". An absent
  // area or production is '—': `null >= 1e3` is false and `Math.round(null)` is 0, so it fell to
  // the last tier and read "0 ha" (the serializer keeps the absence since v1.108.26).
  const fmtArea = (v) => !Number.isFinite(v) ? '—' : v >= 1e6 ? window.numBR(v / 1e6, 1) + ' mi ha' : v >= 1e3 ? window.numBR(v / 1e3, 0) + ' mil ha' : window.numBR(Math.round(v), 0) + ' ha';
  // Abacaxi e coco-da-baía são CONTADOS (mil frutos), não pesados: o payload diz a unidade da
  // produção (`prodUnit`) e do rendimento (`yUnit`, frutos/ha). Sem isto, a tela os chamaria de
  // "t" e "kg/ha" — o rótulo errado que a fonte traz e que a base analítica deixou de repetir.
  // A produção chega em MIL frutos: 1 mi dela = 1 bi de frutos.
  const counted = data.prodUnit === 'mil frutos';
  const fmtProd = counted
    ? (v) => !Number.isFinite(v) ? '—' : v >= 1e6 ? window.numBR(v / 1e6, 1) + ' bi frutos' : v >= 1e3 ? window.numBR(v / 1e3, 0) + ' mi frutos' : window.numBR(Math.round(v), 0) + ' mil frutos'
    : (v) => !Number.isFinite(v) ? '—' : v >= 1e6 ? window.numBR(v / 1e6, 1) + ' mi t'  : v >= 1e3 ? window.numBR(v / 1e3, 0) + ' mil t'  : window.numBR(Math.round(v), 0) + ' t';

  const series = data.series;
  // No series: the read is on its way, it failed, or the window has no year of the crop. Each
  // card says which, and none shows a number. The frame used to be a stub of zeros, and while
  // the read was on its way the strip read "0 kg/ha · 0 vs. 0", "safra 0" and "CAGR +0,0%"
  // (v1.108.25).
  const semSerie = series.length === 0;
  const vazio = data.loading ? '…' : '—';
  const subVazio = data.loadError ? 'não foi possível carregar a série'
    : data.loading ? 'carregando a série…' : 'sem dados na janela';
  const last = series[series.length - 1] || null;
  // The year before the last, or null with one year in the window (window.subVsAnterior).
  const prev = series.length >= 2 ? series[series.length - 2] : null;
  const first = series[0] || null;
  // Mesma regra de toda variação no projeto (seriesUtils.deltaPctIn): base ausente ou
  // não-positiva ⇒ null ⇒ '—', nunca um "+0%" que se lê como "não mudou"; um ano só, idem.
  const yDelta = window.deltaPctOf(prev, last, 'yieldKgHa');
  const aDelta = window.deltaPctOf(prev, last, 'areaHa');
  // One year has no growth rate, whatever the payload says (the serializer sends None there
  // since v1.108.25; a cached payload from before sends 0.0).
  const umAno = !!first && !!last && first.y === last.y;
  const yieldCagr = umAno ? null : data.national.yieldCagr;
  // Each chart card, with no series, says why instead of drawing an empty frame.
  const semSerieNota = (
    <p className="caption" style={{ padding: '40px 4px', textAlign: 'center' }}>
      {data.loadError ? 'Não foi possível carregar a série.'
        : data.loading ? 'Carregando a série…' : 'Nenhum ano da janela tem dados desta lavoura.'}
    </p>
  );

  // Piso de materialidade sobre a área colhida (window.materialityFloor). Sem ele, a UF
  // com MENOS lavoura ganhava o ranking de produtividade: medido na PAM 2024, a cana
  // tinha o DF no topo com 205 ha (0,002% da área nacional) e "85.000 kg/ha" redondo —
  // o arredondamento da fonte sobre uma base minúscula, não produtividade.
  const floor = window.materialityFloor(data.byUF, 'areaHa', window.AREA_FLOOR);
  const comparavel = new Set(floor.kept.map(u => u.uf));
  // As UFs de fora CONTINUAM no mapa — saem do gradiente, não do mapa. `null` cai no
  // índice -1 do quantil e a célula pinta neutra com '—'; zerar afirmaria rendimento
  // zero, que é uma medida que ninguém fez.
  const mapData = data.byUF.map(u => ({
    ...u,
    yieldKgHa: comparavel.has(u.uf) ? window.roundPresent(u.yieldKgHa) : null,
  }));
  const byUFTop = floor.kept.slice()
    .sort((a, b) => b.yieldKgHa - a.yieldKgHa)
    .slice(0, 12)
    .map(u => ({ uf: u.uf, name: u.name, yieldKgHa: window.roundPresent(u.yieldKgHa), areaHa: u.areaHa, yieldShare: u.yieldShare }));
  // O piso relativo convertido em hectares DESTA lavoura, para o leitor comparar com
  // as áreas listadas. Vira null quando a metade absoluta é a que está mordendo.
  const floorHa = Number.isFinite(floor.total) ? floor.total * window.AREA_FLOOR.minShare : null;

  // How much of the production stands behind each yield (`yieldShare`, v1.108.41): the rows
  // that also record a harvested area, over the whole production. A yield that stands on too
  // little of it says so by name, as the prices do (window.PRICED_SHARE_MIN). None does today:
  // the share is exactly 1 in every point of the 14 PAM crops (all 15.943 year × UF cells,
  // measured on prod 2026-12-04), so no note shows. Only a yield on screen is named: a UF out
  // of the map's colour (the area floor) shows none.
  const apoioBaixo = (d) => !!d && d.yieldKgHa != null && window.pricedShareLow(d.yieldShare);
  const comApoio = (nome) => (d) => `${nome(d)} (${window.fmtPctSig(d.yieldShare)})`;
  const anosParciais = series.filter(apoioBaixo).map(comApoio((d) => d.y));
  const ufsParciais = (lista) => lista.filter(apoioBaixo).map(comApoio((u) => u.name));
  const regraUF = (
    <>
      Nessas UFs, parte da produção do ano está em registros sem área colhida. O rendimento só
      pode ser calculado onde produção e área existem juntas, e a porcentagem é quanto da
      produção da UF sustenta o rendimento exibido.
    </>
  );

  return (
    <>
      {/* Honest note when the FilterMenu product basket is active: this view picks
          its own crop (selector below), so the basket cannot narrow it — the data
          layer withholds it and surfaces WHY here instead of ignoring it silently.
          Likewise a sub-UF recorte: the area and the yield are read by whole UF
          (v1.108.2). */}
      <window.NotApplicableNote note={{
        ...(data.notApplicable || {}),
        recorte: window.recorteNaoSeAplica(recorteState,
          'a área e o rendimento existem aqui só por UF inteira.'),
      }} />
      {/* Distinct error state when /api/productivity FAILED (not "0% CAGR / sem histórico"). */}
      <window.LoadErrorNote error={data.loadError} />

      {/* Crop selector. With no list yet (the first read of the banco) it says why it is
          empty instead of showing a bare label. */}
      <div className="pp-selector">
        <span className="pp-selector-label">Lavoura em análise</span>
        <div className="pp-chips">
          {data.crops.length === 0 && (data.loading || data.loadError) ? (
            <span className="caption">
              {data.loadError ? 'não foi possível carregar as lavouras' : 'carregando as lavouras…'}
            </span>
          ) : data.crops.map(c => (
            <button key={c.code}
                    className={'pp-chip ' + (c.code === activeCrop ? 'on' : '')}
                    onClick={() => setCrop(c.code)}>
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {/* KPI strip */}
      <div className="kpi-row">
        <window.KpiCardSpark
          label={<>Rendimento {scopeWord} · {counted ? yUnit : <window.UnitFamilyTag family="rendimento" conv={conventions}/>}</>}
          value={semSerie ? vazio : fmtY(last.yieldKgHa)}
          delta={prev ? window.fmtSigned(yDelta) : null}
          deltaPositive={window.deltaUp(yDelta)}
          sub={semSerie ? subVazio
            : apoioBaixo(last)
              ? `${window.subVsAnterior(prev, last)} · apoiado em ${window.fmtPctSig(last.yieldShare)} da produção`
              : window.subVsAnterior(prev, last)}
          spark={series.slice(-12).map(d => ({ y: d.y, v: d.yieldKgHa }))}
          sparkKey="v"
          sparkColor="var(--viz-6)"
        />
        <window.KpiCardSpark
          label="Área colhida"
          value={semSerie ? vazio : fmtArea(last.areaHa)}
          delta={prev ? window.fmtSigned(aDelta) : null}
          deltaPositive={window.deltaUp(aDelta)}
          sub={semSerie ? subVazio : `safra ${last.y}`}
          spark={series.slice(-12).map(d => ({ y: d.y, v: d.areaHa }))}
          sparkKey="v"
          sparkColor="var(--viz-10)"
        />
        {/* O sub-rótulo dizia "rendimento × área", uma conta que este card NÃO faz: o
            valor é a produção somada da fonte, e é dela que o rendimento é DERIVADO
            (rendimento = produção ÷ área), não o contrário. O rótulo descrevia a origem
            do número invertida; "safra" espelha o card de área colhida. */}
        <window.KpiCardSpark
          label="Produção"
          value={semSerie ? vazio : fmtProd(last.prodT)}
          sub={semSerie ? subVazio : `safra ${last.y}`}
          spark={series.slice(-12).map(d => ({ y: d.y, v: d.prodT }))}
          sparkKey="v"
          sparkColor="var(--viz-2)"
        />
        <window.KpiCardSpark
          label="CAGR do rendimento"
          value={semSerie ? vazio : window.fmtSigned(yieldCagr)}
          sub={semSerie ? subVazio
            : umAno ? `${last.y} · ${window.UNICO_ANO_NA_JANELA}`
              : `ganho de produtividade · ${first.y}–${last.y}`}
          spark={series.slice(-12).map(d => ({ y: d.y, v: d.yieldKgHa }))}
          sparkKey="v"
          sparkColor="var(--viz-7)"
        />
      </div>

      {/* National yield + area trajectories */}
      <div className="grid-2">
        <div className="card">
          <window.SectionHeader
            overline={`Rendimento médio · ${yUnit}`}
            title={cropName ? `${cropName} · produtividade ${scopeWord}` : `Produtividade ${scopeWord}`}
          />
          {semSerie ? semSerieNota : (
            <window.LineChart
              data={series.map(d => ({ y: d.y, v: window.roundPresent(d.yieldKgHa) }))}
              label={yUnit} valueKey="v" color="var(--viz-6)" height={230} />
          )}
          <window.CollapsingNameList
            titulo="Rendimento apoiado em parte da produção"
            itens={anosParciais}
            substantivo="anos"
            regra={
              <>
                Nesses anos, parte da produção está em registros sem área colhida. O rendimento só
                pode ser calculado onde produção e área existem juntas, e a porcentagem é quanto da
                produção do ano sustenta o rendimento exibido. A produção e a área somam o ano
                inteiro.
              </>
            } />
        </div>
        <div className="card">
          <window.SectionHeader
            overline={`Área colhida · ${data.areaUnit}`}
            title={cropName ? `${cropName} · área colhida` : 'Área colhida'}
          />
          {/* roundPresent, as the yield beside it: Math.round(null) === 0 would draw an
              absent area as a harvest of zero. */}
          {semSerie ? semSerieNota : (
            <window.LineChart
              data={series.map(d => ({ y: d.y, v: window.roundPresent(d.areaHa) }))}
              label={data.areaUnit} valueKey="v" color="var(--viz-10)" height={230} />
          )}
        </div>
      </div>

      {/* Per-UF productivity geography */}
      <div className="grid-2">
        <div className="card">
          <window.SectionHeader
            overline={last ? `Produtividade por UF · ${last.y}` : 'Produtividade por UF'}
            title={cropName ? `Onde ${cropName} rende mais` : 'Onde a lavoura rende mais'}
            action={<span className="caption">{yUnit}</span>}
          />
          {semSerie ? semSerieNota
            : <window.BrazilTileMap data={mapData} valueKey="yieldKgHa" label={yUnit} height={420} compact={false} />}
          <window.MaterialityFloorNote
            dropped={floor.dropped} valueKey="areaHa" fmt={fmtArea}
            floor={window.AREA_FLOOR} floorRel={floorHa}
            titulo="Fora da comparação por área" substantivo="UFs"
            base="da área colhida do recorte"
            porque="base pequena demais para o rendimento médio representar a UF"
            segue="Seguem no mapa em cinza, sem cor de intensidade." />
          <window.CollapsingNameList
            titulo="Rendimento apoiado em parte da produção"
            itens={ufsParciais(mapData)} substantivo="UFs" regra={regraUF} />
        </div>
        <div className="card">
          <window.SectionHeader
            overline={last ? `Ranking de rendimento · ${last.y}` : 'Ranking de rendimento'}
            title="UFs mais produtivas"
            action={<span className="caption">12 maiores · {yUnit}</span>}
          />
          {/* compact=false: yield is a UNIT metric (kg/ha) — show the exact figure
              ("3.500"), not the misleading magnitude word ("3,5 mil"); matches the
              per-UF tile map above, which is also compact=false (audit CORR-1). */}
          {/* hoverKey: a área ao lado do rendimento, para o leitor julgar a base de cada
              barra sozinho em vez de confiar no piso no escuro. */}
          {semSerie ? semSerieNota : (
            <window.BarChart data={byUFTop} valueKey="yieldKgHa" color="var(--viz-6)" height={360} compact={false}
                             hoverKey="areaHa" hoverLabel="área colhida (ha)" />
          )}
          <window.MaterialityFloorNote
            dropped={floor.dropped} valueKey="areaHa" fmt={fmtArea}
            floor={window.AREA_FLOOR} floorRel={floorHa}
            titulo="Fora da comparação por área" substantivo="UFs"
            base="da área colhida do recorte"
            porque="base pequena demais para o rendimento médio representar a UF"
            segue="Seguem no mapa em cinza, sem cor de intensidade." />
          <window.CollapsingNameList
            titulo="Rendimento apoiado em parte da produção"
            itens={ufsParciais(byUFTop)} substantivo="UFs" regra={regraUF} />
        </div>
      </div>
    </>
  );
}

window.ViewProductivity = ViewProductivity;
