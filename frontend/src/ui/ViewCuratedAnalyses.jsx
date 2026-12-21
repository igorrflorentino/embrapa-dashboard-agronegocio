// ViewCuratedAnalyses.jsx — the two Engenharia de Atributos analyses (Multi-fonte).
//   · ViewValueAdded   — exports split across the 8 industrialization levels (Commodity Pura
//                        → Manufaturado Especializado), from the researcher-editable per-code
//                        classification (subscribes to the enrichment store so editing
//                        re-renders it live).
//   · ViewMarketNature — COMTRADE value by economic purpose (consumo × processamento), from
//                        the researcher-editable (customs procedure × flow) matrix ("Tipo de
//                        Mercado"), carried as the serving mart's market_nature column. The
//                        analysis reflects a matrix edit after the next dbt build.
// Both read real Gold/COMTRADE data and degrade to an honest empty state when absent.

// The rules this file calls, imported where they are used, as MaterialityFloorNote does:
// main.jsx loads both earlier, so in the app this is a no-op, and a test that mounts the view
// alone runs the real coverage rule (window.pricedShareLow) instead of an undefined global.
import './seriesUtils.js';
import './CollapsingNameList.jsx';
// window.crossAnalysis / window.useAnalysisSelection: Valor agregado's selection, its link keys
// and the read its detailed reference shares (v1.108.64).
import './crossAnalysis.js';

const { useState: useCaState, useEffect: useCaEffect } = React;

// Hoisted to module scope: it closes over nothing (series arrives via props). Defined
// inside the render body it was a NEW component type on every render, so React threw the
// legend away and rebuilt it instead of updating it (react-hooks/static-components).
function Legend({ series }) {
  return (
    <div className="pc-legend">
      {series.map(s => (
        <span key={s.name} className="pc-legend-item"><span className="pc-legend-dot" style={{ background: s.color }}></span>{s.name}</span>
      ))}
    </div>
  );
}

function useEnrichmentTick() {
  const [, force] = useCaState(0);
  useCaEffect(() => window.enrichment.subscribe(() => force(n => n + 1)), []);
}

const caNum = window.numBR, caPct = window.pctBR;
// The banco Valor agregado reads (seam_attribute_engineering.value_added: COMEX exports).
const COMEX = 'mdic_comex';

// The note on the partial latest year: how many months it covers and, when the recorte exported
// nothing in them, that its zero is the published months' and the rest of the year can change it.
function NotaAnoParcial({ parcial, rotulo, semExportacao }) {
  const banco = (window.bancoById && window.bancoById(COMEX)?.short) || 'MDIC COMEX';
  const m = parcial.meses;
  const cobre = m ? `${m} ${m === 1 ? 'mês' : 'meses'} no ${banco}` : `parte do ano no ${banco}`;
  const falta = !m || m >= 12 ? 'o restante do ano ainda pode mudar esse número'
    : 12 - m === 1 ? 'o mês que falta ainda pode mudar esse número'
      : `os ${12 - m} meses que faltam ainda podem mudar esse número`;
  return (
    <p className="caption" style={{ padding: '8px 4px 0' }}>
      <strong>{rotulo}:</strong> o ano mais recente cobre apenas {cobre}. O valor, o volume e o preço
      de {parcial.ano} refletem esses meses, e a comparação com os anos completos não é direta.
      {semExportacao && ` Nenhuma exportação do recorte foi registrada nesse período: ${parcial.ano} aparece em zero, e ${falta}.`}
    </p>
  );
}

// ── Value added: exports across the 8 industrialization levels ─────────
function ViewValueAdded({ pick = null, onPick }) {
  useEnrichmentTick();
  // The chips are the agrupamentos of the classification worklist (window.ENRICH_GROUPS), and
  // only a read of the worklist fills them. Opened directly, by a link or from the menu without
  // passing through the classification editor, nothing read it, and the chips stayed empty:
  // "Todas curadas" was the only choice. This is the read the editor and Finalidade econômica
  // make; its arrival re-renders the view (useEnrichmentTick).
  window.enrichment.worklist();
  const [sel, choose] = window.useAnalysisSelection(pick, onPick);
  const { ag: group, uf } = window.crossAnalysis.effective('curated_value_added', sel);
  const setGroup = (id) => choose({ ag: id });
  // Per-UF scoping ('' = Brasil). The COMEX export side honours it.
  const setUf = (v) => choose({ uf: v || '' });
  // window.valueAddedAnalysis(agrupamento, UFs), the call the detailed reference also makes.
  const data = window.crossAnalysis.read('curated_value_added', sel);
  const levels = data.levels || [];
  // The year the indicators read: the latest one WITH exports (seam_attribute_engineering
  // value_added). A later year of COMEX's single zero rule, with no export of any level, is a
  // point of the charts at 0, and has no predominant level to name.
  const last = [...(data.series || [])].reverse()
    .find((pt) => pt.levels && Object.keys(pt.levels).length) || null;

  // COMEX publishes month by month, so the series' latest year can still be open (2026 had 11
  // months on 2026-12-18). Its numbers stay, as on every screen (CLAUDE.md: "a partial year is
  // not a full year"), and the screen MARKS it wherever it writes the year: the indicators, the
  // axis and hover of the three charts, the price coverage list, and a note under the value
  // chart (v1.108.58). Inside the classified codes' period a year with no export is the zero of
  // COMEX's single rule; in the open year that zero covers only the months published, so the
  // note says so instead of letting a 0 pass for the whole year.
  const fim = (data.series || [])[(data.series || []).length - 1] || null;
  const anoParcial = fim ? window.anoParcial(COMEX, fim.y) : null;
  const rotuloAno = (y) => window.rotuloDoAno(COMEX, y);
  const xLabelAlias = anoParcial ? { [String(anoParcial.ano)]: rotuloAno(anoParcial.ano) } : null;
  const anoParcialSemExportacao = !!anoParcial && !Object.keys(fim.levels || {}).length;
  // The year the indicators read, marked when it is the open one.
  const anoLido = rotuloAno(last?.y) ?? '—';

  // One chart series per PRESENT level, in ordinal order (least→most processed),
  // coloured + labelled from the shared ENRICH_LEVELS registry.
  const levelMeta = (id) => window.ENRICH_LEVELS.find(l => l.id === id) || { label: id, color: 'var(--fg-3)' };
  const mkSeries = (byLevel) => levels.map(id => ({ name: levelMeta(id).label, color: levelMeta(id).color, data: (byLevel || {})[id] || [] }));
  const areaSeries = mkSeries(data.byLevel);       // value · US$ bi
  const areaSeriesW = mkSeries(data.byLevelWeight); // volume · mil t
  // unit price · US$/kg. A level with no shipment in a year has NO price there (null, a gap
  // in its line), never US$ 0/kg: the 0 drew a fall to the floor that never happened.
  const priceSeries = mkSeries(data.byLevelPrice);

  // Each level's price divides the value and the weight of the SAME shipments (v1.108.40), so
  // a level-year whose shipments with both measures hold too little of its value says so, as
  // Preço: porteira vs. FOB does (window.PRICED_SHARE_MIN). None does today: no COMEX
  // shipment has a value without a weight.
  const parcialPorAno = {};
  levels.forEach(id => ((data.byLevelPrice || {})[id] || []).forEach(p => {
    if (p.v == null || !window.pricedShareLow(p.pricedShare)) return;
    (parcialPorAno[p.y] = parcialPorAno[p.y] || []).push(`${levelMeta(id).label} ${window.fmtPctSig(p.pricedShare)}`);
  }));
  const precoParcial = Object.keys(parcialPorAno).map(Number).sort((a, b) => a - b)
    .map(y => `${y} (${[...(anoParcial && y === anoParcial.ano ? ['parcial'] : []), ...parcialPorAno[y]].join(' · ')})`);

  const predom = data.predominant;
  const predomLabel = predom ? levelMeta(predom.level).label : '—';


  return (
    <>
      <window.LoadErrorNote error={data.loadError} />
      <div className="pp-selector">
        <span className="pp-selector-label">Agrupamento</span>
        <div className="pp-chips">
          <button className={'pp-chip ' + (!group ? 'on' : '')} onClick={() => setGroup(null)}
            style={!group ? { background: 'var(--embrapa-green)', borderColor: 'var(--embrapa-green)', color: '#fff' } : null}>Todas curadas</button>
          {window.ENRICH_GROUPS.map(g => {
            const on = group === g.id;
            return (
              <button key={g.id} className={'pp-chip ' + (on ? 'on' : '')} onClick={() => setGroup(g.id)}
                style={on ? { background: 'var(--embrapa-green)', borderColor: 'var(--embrapa-green)', color: '#fff' } : null}>{g.label}</button>
            );
          })}
        </div>
      </div>

      <window.UfScopePicker value={uf} onChange={setUf} />

      <div className="kpi-row">
        <window.KpiCardSpark label="Níveis presentes" value={levels.length} sub={`de ${window.ENRICH_LEVELS.length} na escala`} />
        <window.KpiCardSpark label="Nível predominante" value={predomLabel} sub={predom ? `${caPct(predom.shareV)} do valor em ${anoLido}` : 'sem exportação classificada'} />
        <window.KpiCardSpark label="Prêmio de processamento" value={data.premium ? '×' + caNum(data.premium, 1) : '—'}
          sub={data.premium ? `preço do mais ÷ menos processado em ${anoLido}` : 'preço do mais ÷ menos processado'} />
        <window.KpiCardSpark label="Códigos na análise" value={data.nCodes} sub="incluídos e classificados" />
      </div>

      <div className="card">
        <window.SectionHeader overline="Valor exportado por nível · US$ bi nominais" title="Quanto sai em cada nível de industrialização"
          action={<span className="caption">classificação da Curadoria</span>} />
        {data.nCodes < 1 ? (
          // Suppress the "nenhum código classificado" claim on a settled fetch failure — the
          // LoadErrorNote above already explains it (mirrors ViewMarketNature/ViewSeasonality).
          !data.loadError && (
            <p className="caption" style={{ padding: '24px 4px', textAlign: 'center' }}>
              Nenhum código classificado incluído para esta seleção. Ajuste em <strong>Engenharia de atributos → Nível de industrialização</strong>.
            </p>
          )
        ) : (
          <>
            <window.StackedArea series={areaSeries} valueKey="v" label="US$ bi nominais" height={300} showLegend={false}
              xLabelAlias={xLabelAlias} />
            <Legend series={areaSeries} />
            <window.NominalSeriesNote />
            {anoParcial && (
              <NotaAnoParcial parcial={anoParcial} rotulo={rotuloAno(anoParcial.ano)} semExportacao={anoParcialSemExportacao} />
            )}
          </>
        )}
      </div>

      {data.nCodes >= 1 && (
        <div className="card">
          <window.SectionHeader overline="Volume exportado por nível · mil t" title="Quanto sai em cada nível (em peso)"
            action={<span className="caption">composição por nível</span>} />
          <window.StackedArea series={areaSeriesW} valueKey="v" label="mil t" height={260} showLegend={false}
            xLabelAlias={xLabelAlias} />
          <Legend series={areaSeriesW} />
        </div>
      )}

      {data.nCodes >= 1 && (
        <div className="card">
          <window.SectionHeader overline="Preço médio por nível · US$/kg nominais" title="Quanto vale o quilo em cada nível"
            action={<span className="caption">{data.premium ? 'prêmio ×' + caNum(data.premium, 1) : '—'}</span>} />
          <window.MultiLineChart series={priceSeries} valueKey="v" label="US$/kg nominais" height={260} trend
            xLabelAlias={xLabelAlias} />
          <window.CollapsingNameList
            titulo="Preço apoiado em parte do valor"
            itens={precoParcial}
            substantivo="anos"
            regra={
              <>
                Nesses anos, parte do valor exportado no nível está em embarques sem peso líquido. Um
                preço só pode ser calculado onde valor e peso existem juntos, e a porcentagem é quanto
                do valor do nível no ano sustenta o preço exibido.
              </>
            } />
          <p className="caption" style={{ padding: '8px 4px 0' }}>
            O prêmio de processamento é o quociente entre o preço do nível <strong>mais processado</strong> e o do
            <strong> menos processado</strong> presentes — agregar valor é vender o quilo mais caro.
            Reclassifique um código em <strong>Engenharia de atributos → Nível de industrialização</strong> e esta
            análise se atualiza — é o conhecimento do pesquisador entrando no dado.
          </p>
        </div>
      )}
    </>
  );
}

// ── Economic purpose: consume × process ───────────────────────────────
function ViewMarketNature() {
  useEnrichmentTick();
  const [group, setGroup] = useCaState(null);
  window.enrichment.worklist(); // kick the code worklist so ENRICH_GROUPS (the commodity chips) populates
  const data = window.marketNatureAnalysis(group);

  // Scope the analysis to one commodity's COMTRADE codes (or all curated).
  const selector = (
    <div className="pp-selector">
      <span className="pp-selector-label">Agrupamento</span>
      <div className="pp-chips">
        <button className={'pp-chip ' + (!group ? 'on' : '')} onClick={() => setGroup(null)}
          style={!group ? { background: 'var(--embrapa-green)', borderColor: 'var(--embrapa-green)', color: '#fff' } : null}>Todas curadas</button>
        {window.ENRICH_GROUPS.map(g => {
          const on = group === g.id;
          return (
            <button key={g.id} className={'pp-chip ' + (on ? 'on' : '')} onClick={() => setGroup(g.id)}
              style={on ? { background: 'var(--embrapa-green)', borderColor: 'var(--embrapa-green)', color: '#fff' } : null}>{g.label}</button>
          );
        })}
      </div>
    </div>
  );

  // Seed-driven: the series is empty when this commodity's COMTRADE trade has no rows whose
  // (regime × fluxo) pair maps to a market nature (or while the fetch is in flight). Guard
  // before reading series[0]/latest — show an honest empty state, never a crash.
  if (!data.series || !data.series.length) {
    return (
      <>
        {selector}
        {/* A failed fetch also lands here (empty series) — show the error, not the
            "sem finalidade classificada" claim (which would be a false statement). */}
        <window.LoadErrorNote error={data.loadError} />
        {!data.loadError && (
          <div className="card subtle">
            <window.SectionHeader overline="Valor por finalidade econômica · US$ bi"
              title="Sem finalidade econômica classificada para este recorte" />
            <p className="caption" style={{ padding: '24px 4px', textAlign: 'center' }}>
              O COMTRADE deste recorte não tem operações cujo par <strong>regime aduaneiro × fluxo</strong>
              {' '}esteja classificado como consumo ou processamento em <strong>Tipo de Mercado</strong>
              (Engenharia de atributos). A maioria do comércio é reportada apenas no agregado, sem regime.
            </p>
          </div>
        )}
      </>
    );
  }

  const L = data.latest;
  // Sem total positivo não há composição: um donut de zeros rotula "0%" em cada
  // fatia (Donut.jsx desenha o rótulo), afirmando participação nula onde não há dado.
  const total = window.sumPresent(window.ENRICH_MARKETS.map(m => L[m.id]));
  const areaSeries = window.ENRICH_MARKETS.map(m => ({
    name: m.short, color: m.color, data: data.series.map(d => ({ y: d.y, v: d[m.id] })),
  }));
  const donut = total
    ? window.ENRICH_MARKETS.map(m => ({
        name: m.short, value: L[m.id], share: window.ratioPresent(L[m.id], total), color: m.color,
      }))
    : [];

  return (
    <>
      {selector}

      <div className="kpi-row">
        {window.ENRICH_MARKETS.map(m => (
          <window.KpiCardSpark key={m.id} label={m.label}
            value={'US$ ' + caNum(L[m.id], 1) + ' bi'}
            // ratioPresent: quando não há total, `L[m.id] / null` dá Infinity — pior que
            // o "0,0% do total" que o `|| 1` produzia antes da v1.61.0, e foi ELA que
            // introduziu isto aqui, ao tornar `total` anulável vinte linhas acima sem
            // olhar este bloco. pctBR devolve '—' para null.
            sub={caPct(window.scalePresent(window.ratioPresent(L[m.id], total), 100)) + ' do total'} />
        ))}
        <window.KpiCardSpark label="Janela" value={`${data.series[0].y}–${L.y}`} sub="cobertura comparável" />
      </div>

      <div className="card">
        <window.SectionHeader overline="Valor por finalidade econômica · US$ bi" title="Comprando/vendendo para consumir ou para processar"
          action={<span className="caption">classificação em Tipo de Mercado (Engenharia de atributos)</span>} />
        <window.StackedArea series={areaSeries} valueKey="v" label="US$ bi" height={300} showLegend={false} />
        <div className="pc-legend">
          {areaSeries.map(s => (
            <span key={s.name} className="pc-legend-item"><span className="pc-legend-dot" style={{ background: s.color }}></span>{s.name}</span>
          ))}
        </div>
      </div>

      <div className="card">
        <window.SectionHeader overline={`Composição · ${L.y}`} title="Quanto vai para consumo vs. processamento" />
        <window.Donut data={donut} valueKey="share" size={170} />
        <p className="caption" style={{ padding: '8px 4px 0' }}>
          A direção (comprar/vender) vem do fluxo; a <strong>finalidade</strong> (consumo ou processamento)
          vem da classificação por par regime aduaneiro × fluxo em <strong>Tipo de Mercado</strong>.
        </p>
      </div>
    </>
  );
}

Object.assign(window, { ViewValueAdded, ViewMarketNature });
