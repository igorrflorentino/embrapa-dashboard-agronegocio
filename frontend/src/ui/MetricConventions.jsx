// MetricConventions — display-time metric configuration strip.
// Sits BELOW the active-filter chips, ABOVE the dashboard views.
//
// Filters reduce *which rows* enter the visualization.
// Conventions decide *how those rows are displayed*: which currency,
// whether values are nominal or inflation-adjusted, and which units
// are used for mass / volume readouts.
//
// Controlled component:
//   <MetricConventions value={...} onChange={fn(next)} expanded={bool} onToggleExpanded={fn} />
// where value is:
//   { currency: 'BRL'|'USD'|'EUR',
//     correction: 'Nominal'|'IPCA'|'IGP-M'|'IGP-DI'|'CPI'|'HICP'  // offered per currency:
//                 see window.correctionsFor
//     units: { mass: 't', volume: 'm³', … }  // display unit per family }
//
// `expanded`/`onToggleExpanded` are lifted to the root (main.jsx), NOT local useState —
// unlike a typical collapsible, every onChange here re-triggers a snapshot load
// (contract map §0.2), and DataGate swaps ALL of its children (this component included)
// for a loading placeholder while that fetch is in flight. Local state would be wiped by
// that unmount on every single toggle, slamming the panel shut after each click. Lifting
// it above DataGate (same reasoning as filterOpen) survives the remount.

import { magnitudeParts } from '../charts/magnitude.js';
// window.COUNT_UNKNOWN — what formatCountQty calls a count nobody named.
import './countUnits.js';

// ── Which economy each correction measures ──────────────────────────────────────
//
// An inflation index measures the prices of ONE economy, so it can only say how much a
// thing was worth in THAT currency. Two different operations come out of that, and the bar must
// show both instead of merging them into a single "correção" axis:
//
//   • index of the SAME currency shown → converts at the exchange rate of the YEAR OF RECORD and only then
//     deflates. "Dólares da época, trazidos aos preços do mês mais recente do CPI." In a
//     customs banco, whose source value IS ALREADY US$, no exchange rate enters at all.
//   • index of ANOTHER economy → deflates in the index's currency and converts at ONE PTAX day,
//     the most recent (fx_<currency>_base_date). The number measures Brazilian purchasing power
//     and is only printed with a foreign symbol — a legitimate reading, and one that is NOT "o dólar
//     corrigido pela inflação".
//
// Neither is "em dinheiro de hoje": each is at the prices of ONE month, the latest
// of the index when the analytical base was built, and the sentence names it (v1.105.0).
//
// Until v1.82.0 only the second existed, labelled as if it were the first: "US$ · IPCA" reads
// as dollars corrected by Brazilian inflation, which is not a thing that exists.
// Mirrors webapi/format.py (CORRECTION_ECONOMY / ECONOMY_CURRENCY) — both sides have
// to agree, because the server chooses the column and this screen names it.
window.CORRECTION_ECONOMY = { 'IPCA': 'BR', 'IGP-M': 'BR', 'IGP-DI': 'BR', CPI: 'US', HICP: 'EA' };
window.ECONOMY_CURRENCY = { BR: 'BRL', US: 'USD', EA: 'EUR' };
window.ECONOMY_LABEL = { BR: 'Brasil', US: 'EUA', EA: 'zona do euro' };
window.ECONOMY_DA = { BR: 'do Brasil', US: 'dos EUA', EA: 'da zona do euro' };

// Does the correction measure the prices of the currency being shown?
window.deflatesOwnCurrency = (currency, correction) => {
  const eco = window.CORRECTION_ECONOMY[correction];
  return !!eco && window.ECONOMY_CURRENCY[eco] === currency;
};

// The catalog of corrections, in the order the bar presents them. `sub` is the publisher
// (what the researcher needs in order to cite), `economy` is what decides everything else.
window.CORRECTIONS = [
  { id: 'Nominal', sub: 'sem correção', economy: null },
  { id: 'IPCA',    sub: 'IBGE',         economy: 'BR' },
  { id: 'IGP-M',   sub: 'FGV',          economy: 'BR' },
  { id: 'IGP-DI',  sub: 'FGV',          economy: 'BR' },
  { id: 'CPI',     sub: 'BLS',          economy: 'US' },
  { id: 'HICP',    sub: 'BCE',          economy: 'EA' },
];

// Which economy each currency belongs to — the inverse of ECONOMY_CURRENCY.
window.CURRENCY_ECONOMY = { BRL: 'BR', USD: 'US', EUR: 'EA' };

// The corrections the painel OFFERS for a currency: no correction, or the indices of ITS
// OWN economy — R$ → IPCA · IGP-M · IGP-DI; US$ → CPI; € → HICP. It is the single
// rule: the bar shows only these options, clampConvention fixes any other, and the
// deep-link decoder goes through clampConvention.
//
// Until v1.87 the painel also offered a Brazilian index under US$/€ (val_real_ipca_usd:
// "poder de compra brasileiro, impresso em dólares"). The reading is legitimate, but the choice
// confused more than it served — whoever asks for dollars corrected by inflation expects the
// dollar's inflation — and the bar needed three bands and a negation sentence to
// sustain it. Maintainer's decision (2026-09-23, v1.88.0): the index follows the currency.
// The crossed columns remain in Gold (Looker, "Estrutura de dados") and the BFF still
// serves them to whoever asks by URL; the painel just does not offer them. webapi/format.py
// (correction_offered) mirrors this rule for the valueGap's gap suggestions.
window.correctionsFor = (currency) =>
  window.CORRECTIONS.filter(c => !c.economy || window.ECONOMY_CURRENCY[c.economy] === currency);

window.offeredConvention = (currency, correction) =>
  window.correctionsFor(currency).some(c => c.id === correction);

// Hoisted to module scope: it closes over nothing (everything arrives via props).
// Defined inside the render body it was a NEW component type on every render, so
// React unmounted and remounted the whole segmented control each time instead of
// updating it (react-hooks/static-components).
function Group({ label, options, active, onPick, mono }) {
  return (
    <div className="mc-group">
      <span className="mc-label">{label}</span>
      {/* A 4-option group lays out as a balanced 2×2 grid (e.g. Massa kg/t/@/sc) instead of
          wrapping 3+1 with a lopsided lone item; ≤3 options stay on one row. */}
      <div className={'seg' + (options.length === 4 ? ' seg-2x2' : '')}>
        {options.map(o => (
          <button key={o.id}
                  type="button"
                  aria-pressed={active === o.id}
                  className={'seg-opt ' + (active === o.id ? 'on' : '')}
                  onClick={() => onPick(o.id)}>
            <span className={mono ? 'tnum' : ''}>{o.id}</span>
            {o.sub && <small>{o.sub}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}

// The correction is ONE row of options, and the options depend on the currency (window.correctionsFor):
// the painel only offers what makes sense, instead of showing everything and disabling half. The
// economy's name goes beside the label — "inflação do Brasil", "dos EUA" — because it is what
// explains why the options change when the currency changes.
function CorrectionGroup({ currency, active, onPick }) {
  const eco = window.CURRENCY_ECONOMY[currency];
  return (
    <div className="mc-group mc-group-corr">
      <div className="mc-label-row"
           title="Cada índice corrige apenas a moeda da economia cujos preços ele mede — por isso as opções acompanham a moeda escolhida.">
        <span className="mc-label">Correção monetária</span>
        {eco && <span className="mc-label-note">inflação {window.ECONOMY_DA[eco]}</span>}
      </div>
      <div className="seg">
        {window.correctionsFor(currency).map(o => (
          <button key={o.id}
                  type="button"
                  aria-pressed={active === o.id}
                  className={'seg-opt ' + (active === o.id ? 'on' : '')}
                  onClick={() => onPick(o.id)}>
            <span>{o.id}</span>
            {o.sub && <small>{o.sub}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}

function MetricConventions({ value, onChange, families, banco, expanded, onToggleExpanded }) {
  const set = (patch) => onChange({ ...value, ...patch });

  // Currency + monetary-correction only apply to a banco that carries a monetary
  // value (window.isMonetaryBanco — derived from its metrics/baseCurrency). All
  // current bancos are monetary, so this is forward-looking: a future physical-only
  // source (e.g. a pure energy-volume series) would show the unit groups only,
  // never an inapplicable moeda/correção the user can't meaningfully change.
  const monetary = window.isMonetaryBanco ? window.isMonetaryBanco(banco) : true;

  // Physical-unit groups are REGISTRY-DRIVEN: one group per family present
  // in the data (familiesInBasket). Mass/volume keep their dedicated conv
  // fields for back-compat; any other family stores its unit in value.units.
  const physFams = ((families && families.length ? families : ['mass', 'volume']))
    .filter(f => window.UNIT_FAMILIES[f]);
  const unitFor = (fid) => (value.units && value.units[fid]) || window.defaultUnitOf(fid);
  const setUnitFor = (fid, id) => set({ units: { ...(value.units || {}), [fid]: id } });


  // Picking a currency must not leave a correction the new currency does not offer: R$ ·
  // IGP-M → US$ becomes US$ · CPI in the SAME update (a correction was on, so it stays on,
  // by the new currency's own index), and Nominal stays Nominal. Reuses
  // window.clampConvention — the strip, the deep-link decoder and the banco-switch default
  // share one rule.
  const setCurrency = (id) => onChange(window.clampConvention({ ...value, currency: id }));

  // Collapsed-state summary chips — read-only, mirror FilterTriggerBar's
  // .fm-chip-filter/.fm-chip-k pattern so the compact row reads consistently with the
  // filter chips above it. Every current convention gets a chip (unlike filter chips,
  // which are capability-gated per banco) since there's no "default/inactive" state to
  // omit here — moeda/correção/unit/escala always have a value.
  const chips = [
    monetary && { k: 'Moeda', v: (window.CURRENCY_FX[value.currency] || {}).symbol || value.currency },
    // The collapsed chip carries the ECONOMY along with the index: "IPCA · Brasil" under a
    // dollar symbol already says, without opening the bar, that the correction is not American.
    monetary && {
      k: 'Correção',
      v: window.correctionChip(value),
      t: window.conventionExplain(value, banco),
    },
    ...physFams.map((fid) => ({ k: window.UNIT_FAMILIES[fid].label, v: unitFor(fid) })),
    { k: 'Escala', v: value.autoScale ? 'Automática' : 'Fixa' },
  ].filter(Boolean);

  return (
    <div className="mc-bar">
      {!expanded ? (
        // Same two areas as .fm-trigger-bar (chips that wrap · action that does not wrap),
        // so that "Editar métricas" and "Editar filtros" anchor at the SAME point of the block.
        // The two bars sit one over the other: a button at a different height from the other
        // reads as a hierarchy that does not exist.
        <div className="mc-head mc-head-compact">
          <div className="fm-tb-chips">
            <span className="mc-overline">Convenções métricas</span>
            {chips.map((c, i) => (
              <span key={i} className="fm-chip-filter" title={c.t}>
                <span className="fm-chip-k">{c.k}</span>{c.v}
              </span>
            ))}
          </div>
          <div className="fm-tb-acoes">
            <button type="button" className="fm-edit-btn" aria-expanded="false" onClick={onToggleExpanded}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                   strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 20h4l10-10-4-4L4 16zM14 6l4 4"/>
              </svg>
              Editar métricas
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Expanded uses the SAME two areas as collapsed: "Recolher" takes the exact place
              where "Editar métricas" was, so opening and closing does not move the button. */}
          <div className="mc-head">
            <div className="fm-tb-chips mc-head-info">
              <span className="mc-overline">Convenções métricas</span>
              <span className="mc-caption">
                Como os valores e quantidades são exibidos — não altera quais linhas entram na visualização.
              </span>
              <label className="mc-check" title="Reescala automaticamente entre mil/mi/bi para evitar números longos">
                <input type="checkbox"
                       checked={!!value.autoScale}
                       onChange={(e) => set({ autoScale: e.target.checked })} />
                <span>Auto-escala (mil/mi/bi)</span>
              </label>
            </div>
            <div className="fm-tb-acoes">
              <button type="button" className="fm-edit-btn" aria-expanded="true" onClick={onToggleExpanded}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                     strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="18 15 12 9 6 15"/>
                </svg>
                Recolher
              </button>
            </div>
          </div>

          {/* Two areas: MONETARY VALUE (currency + correction + what the number is) and UNITS.
              Each has the height of its own content — the single grid before left the
              tall correction in one column and pushed Volume onto a second, empty row. */}
          <div className="mc-groups">
            {monetary && (
              <section className="mc-block mc-block-money" aria-label="Valor monetário">
                <div className="mc-block-row">
                  <Group
                    label="Moeda"
                    mono
                    options={[
                      // BRL/USD/EUR are real Gold columns (BCB PTAX series).
                      { id: 'BRL', sub: 'R$'  },
                      { id: 'USD', sub: 'US$' },
                      { id: 'EUR', sub: '€'   },
                    ]}
                    active={value.currency}
                    onPick={setCurrency}
                  />
                  <CorrectionGroup
                    currency={value.currency}
                    active={value.correction}
                    onPick={(id) => set({ correction: id })}
                  />
                </div>
                {/* What the number IS, in one sentence — under the two groups, because it depends on both. */}
                <p className="mc-corr-explain">{window.conventionExplain(value, banco)}</p>
              </section>
            )}

            <section className={'mc-block mc-block-units' + (monetary ? '' : ' mc-block-solo')}
                     aria-label="Unidades de medida">
              {physFams.map(fid => {
                const fam = window.UNIT_FAMILIES[fid];
                return (
                  <Group key={fid}
                    label={fam.label}
                    mono
                    options={(fam.units || []).map(u => ({ id: u.id, sub: u.long }))}
                    active={unitFor(fid)}
                    onPick={(id) => setUnitFor(fid, id)}
                  />
                );
              })}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

// Helpers — exported on window for use by views ----------------------

// The painel opens WITHOUT correction: nominal values, in the currency of each year. It is the state that does not
// presume any methodological choice — the correction is a researcher's decision, and the
// sentence under the bar says, from the first load, what nominal is good for and what
// it is not. It also applies when the previous state cannot be recognised (a link without
// `corr`, or with a value that does not exist). It was IPCA until v1.87.
window.DEFAULT_CONVENTIONS = {
  currency:   'BRL',
  correction: 'Nominal',
  units:      { mass: 't', volume: 'm³' },
  autoScale:  false,
};

// The single source of the offered combinations is window.correctionsFor (at the top). The bar only
// shows those, and the deep-link decoder (urlState.readStateFromURL) and the banco
// switch go through here — a ?cur=USD&corr=IPCA kept in the bookmarks cannot slip in
// under the screen.
// It ALWAYS returns an offered convention, and the SAME REFERENCE when nothing changes (main.jsx
// relies on this so as not to re-render the conventions needlessly).
//
// The currency is the user's; it is the correction that yields. Which correction comes in depends on what can
// be recognised in the request:
//   • a known INDEX that the currency does not offer (US$ · IPCA, R$ · CPI, € · IGP-M) → the
//     first index of the currency's own. The intent was "corrigir pela inflação", and it
//     is kept — by the inflation of the economy whose currency is on the screen.
//   • something that is no index at all → Nominal, the default: without knowing what the person wanted,
//     the painel does not presume a correction.
window.clampConvention = (conv) => {
  if (!conv) return conv;
  const { currency, correction } = conv;
  if (window.offeredConvention(currency, correction)) return conv;
  const pedidoDeCorrecao = !!window.CORRECTION_ECONOMY[correction];
  const propria = window.correctionsFor(currency).find(c => c.economy);
  return { ...conv, correction: pedidoDeCorrecao && propria ? propria.id : 'Nominal' };
};

// What the number IS, in one sentence — the line the whole bar exists to be able to say.
// `banco` (id or the registry object) is optional: in a banco whose source currency is already the
// one shown (customs in US$), the correction by its own currency goes through NO exchange rate, and it is worth
// saying so. Until v1.105.0 the bar passed the OBJECT and canonCurrencyFor expected the id: the
// COMEX in US$ · CPI said "convertido pelo câmbio do ano de registro" with no exchange rate at all.
//
// `base` is the server's `priceBase` (the month at whose prices the value is). Omitted, the sentence
// reads it from the loaded snapshot (window.priceBaseFor); null, it falls to the text that does not name the month.
// The correction changes the unit of measure — "a preços de" a month — and does not add interest: the sentence
// never says "valor presente" nor "dinheiro de hoje".
window.conventionExplain = (conv, banco, base) => {
  if (!conv) return '';
  const { currency, correction } = conv;
  const sym = (window.CURRENCY_FX[currency] || {}).symbol || currency;
  const moeda = { BRL: 'reais', USD: 'dólares', EUR: 'euros' }[currency] || sym;
  if (correction === 'Nominal') {
    return `Valores em ${moeda} de cada ano, sem correção pela inflação. Servem para conferir `
      + `um ano ou comparar valores do mesmo ano, e não para comparar anos distantes.`;
  }
  const eco = window.CORRECTION_ECONOMY[correction];
  if (!eco) return '';
  const bancoId = banco && typeof banco === 'object' ? banco.id : banco;
  const pb = base !== undefined
    ? base
    : (bancoId && window.priceBaseFor ? window.priceBaseFor(bancoId, conv) : null);
  const precos = window.precosDe ? window.precosDe(pb) : 'a preços do mês mais recente do índice';
  if (eco === 'BR' && currency === 'BRL') {
    return `Corrigido pela inflação do Brasil (${correction}), ${precos}.`;
  }
  if (eco === 'BR') {
    // The explicit negation is the point: without it, the reader completes the sentence alone, and
    // completes it wrong. It names the inflation this number is NOT, by the currency on screen.
    const outra = window.ECONOMY_DA[{ USD: 'US', EUR: 'EA' }[currency]] || 'de fora';
    const cambio = window.cambioDe ? window.cambioDe(pb) : 'ao câmbio mais recente';
    return `Corrigido pela inflação do Brasil (${correction}), ${precos}, e convertido ${cambio}. `
      + `Mede o poder de compra brasileiro escrito em ${moeda}, e não a inflação ${outra}.`;
  }
  const origem = window.canonCurrencyFor && bancoId ? window.canonCurrencyFor(bancoId) : 'BRL';
  const semCambio = origem === currency;
  return semCambio
    ? `Corrigido pela inflação ${window.ECONOMY_DA[eco]} (${correction}), ${precos}. `
      + `O valor já vem em ${sym} da fonte, então não passa por câmbio nenhum.`
    : `Convertido pelo câmbio do ano de registro e corrigido pela inflação `
      + `${window.ECONOMY_DA[eco]} (${correction}), ${precos}.`;
};

// The value of the collapsed chip: the index plus the economy it measures, because it is the economy
// that the currency symbol beside it does not reveal.
window.correctionChip = (conv) => {
  if (!conv || conv.correction === 'Nominal') return 'Sem correção';
  const eco = window.CORRECTION_ECONOMY[conv.correction];
  return eco ? `${conv.correction} · ${window.ECONOMY_LABEL[eco]}` : conv.correction;
};
// Display unit chosen for a family (falls back to the registry default).
window.unitOf = (conv, fam) => (conv && conv.units && conv.units[fam]) || window.defaultUnitOf(fam);

// Auto-scale helper — picks a (factor, suffix) so the number sits in a readable
// magnitude. Used only when conv.autoScale === true. The bi/mi/mil ladder is the SHARED
// kernel (magnitude.js), identical to the chart axis's ptBrMagnitude so the two can't
// drift (DEDUP-7).
window.autoScaleNum = magnitudeParts;

function _fmtRescaled(v, conv, unitSuffix) {
  if (conv.autoScale) {
    const { factor, suffix } = window.autoScaleNum(v);
    const scaled = v / factor;
    const txt = scaled.toLocaleString('pt-BR', {
      maximumFractionDigits: scaled < 10 ? 2 : scaled < 100 ? 1 : 0,
    });
    return suffix
      ? `${txt} ${suffix} ${unitSuffix}`.trim()
      : `${txt} ${unitSuffix}`.trim();
  }
  return v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' ' + unitSuffix;
}

// Currency display SYMBOLS (R$ / US$ / €). This is a label table ONLY — there is
// deliberately NO numeric FX rate here. Every live banco (PEVS/PAM production AND
// COMEX/Comtrade trade) now serves its snapshot value IN the requested currency
// SERVER-side, at the REAL year-FX / deflated Gold columns (val_*_brl / val_*_usd /
// val_*_eur, real BCB PTAX). So no client-side conversion of real data exists — the
// old frozen mock rates (USD 0.205 / EUR 0.187) used to cross-convert a USD-native
// trade banco were a wrong-number path on explicit BRL/EUR selection and are gone.
window.CURRENCY_FX = {
  BRL: { symbol: 'R$', long: 'Real'  },
  USD: { symbol: 'US$', long: 'Dólar' },
  EUR: { symbol: '€',   long: 'Euro'  },
};

// Multiplicative display factor for a server-backed *value*. ALWAYS 1: currency ×
// correction now select the REAL deflated value column SERVER-side
// (val_real_{ipca,igpm,igpdi}_{brl,usd,eur}, val_yearfx_{brl,usd,eur} for Nominal —
// the scientific core, real BCB PTAX), so the snapshot value already ARRIVES in the
// requested currency for EVERY live banco (production AND trade). There is no client
// multiplier left; this helper exists so the manual value-scaling sites (views
// building chart series by hand) read a single factor that agrees with applyConv /
// formatValue. (Edge, BFF-only since v1.88.0 — the strip no longer offers it: USD +
// IGP-M/IGP-DI has no _usd column → the BFF falls back to the real BRL column and the
// value_label flags "moeda indisponível → R$"; the figure is still real, never a mock
// conversion.)
window.convFactor = (_conv) => 1;

// Base-aware value multiplier — kept for the views that call it (ViewGeography /
// ViewOverview UF map) so their call sites need no change. It is now ALWAYS 1: a
// trade banco's snapshot (ufData/overview) no longer arrives in a fixed US$ that the
// client must cross-convert — the BFF serves it IN the requested display currency
// (the real BRL/USD/EUR Gold column). Cross-converting again via a frozen mock rate
// was the wrong-number bug on explicit BRL/EUR selection; that path is removed. The
// `base` arg is ignored on purpose — server-native values need no base→display rate.
window.convFactorFor = (_base, conv) => window.convFactor(conv);

// Convert a BRL-canonical value through the active currency + correction.
window.applyConv = (val, conv) => {
  if (val == null) return null;
  return val * window.convFactor(conv);
};

// Format a BRL-canonical value through the active convention.
// Auto-scale (mil/mi/bi) only when conv.autoScale === true.
window.formatValue = (brl, conv) => {
  if (brl == null) return '—';
  const sym = window.CURRENCY_FX[conv.currency].symbol;
  const v = window.applyConv(brl, conv);
  if (conv.autoScale) {
    const { factor, suffix } = window.autoScaleNum(v);
    const scaled = v / factor;
    const txt = scaled.toLocaleString('pt-BR', {
      maximumFractionDigits: scaled < 10 ? 2 : scaled < 100 ? 1 : 0,
    });
    return suffix ? `${sym} ${txt} ${suffix}` : `${sym} ${txt}`;
  }
  return sym + ' ' + v.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
};

// Axis label — when auto-scale is ON, append the picked suffix for the
// passed reference magnitude; otherwise just the currency symbol.
window.valueAxisLabel = (conv, refMagnitude) => {
  const sym = window.CURRENCY_FX[conv.currency].symbol;
  if (conv.autoScale && refMagnitude != null) {
    const { suffix } = window.autoScaleNum(refMagnitude);
    return suffix ? `${sym} ${suffix}` : sym;
  }
  return sym;
};

// Convert a series {y, v: value in banco base currency} to displayed currency.
window.convertSeries = (series, conv, key = 'v') => {
  const factor = window.convFactor(conv);
  // scalePresent, not `*`: in JS `null * factor === 0`, and these two functions are the
  // last place every value series passes through before the chart. Multiplying
  // directly here re-fabricated, on the way to Plotly, exactly the zero that the
  // serializer had just eliminated — the KPI said '—' and the line stayed
  // glued to the axis, asserting zero production in years the convention does not cover.
  return series.map(d => ({ ...d, [key]: window.scalePresent(d[key], factor) }));
};

// Mass / volume: native data is in t (mass) and m³ (volume) at internal scale.
// OVERVIEW_TS.q_mass holds *thousands of tonnes*; PRODUCT_TS.q (mass) same.
// OVERVIEW_TS.q_vol holds *millions of m³*; PRODUCT_TS.q (volume) same.
//
// Display rule (per user request): never auto-rescale to abbreviated units.
// The user picks t or kg → we render in t or kg. Same for m³ vs L.

window.formatMassQty = (milT, conv) => {
  if (milT == null) return '—';
  const v = milT * window.massQtyMul(conv);
  return _fmtRescaled(v, conv, window.unitOf(conv, 'mass'));
};
window.formatVolumeQty = (miM3, conv) => {
  if (miM3 == null) return '—';
  const v = miM3 * window.volumeQtyMul(conv);
  return _fmtRescaled(v, conv, window.unitOf(conv, 'volume'));
};
// Contagem (head / eggs — PPM livestock): internal q_count holds *millions of units*
// (mi un), the same ÷1e6 scaling the serializer applies. Mirrors mass/volume so the
// herd reads in the user-picked count unit (un / dz / milheiro / cabeça). `unitLabel`
// names what is counted (window.countGroupUnit for a total, window.countProductUnit for
// one product: "cabeças", "ovos", "frutos"); the multiplier stays the convention's.
// A caller that names nothing gets "unidade não identificada", never the convention's
// bare 'un' or 'cab': until v1.108.7 that fallback put "un" beside every herd on Perfil do
// produto and Rebanho.
window.formatCountQty = (miUn, conv, unitLabel) => {
  if (miUn == null) return '—';
  const v = miUn * window.countQtyMul(conv);
  return _fmtRescaled(v, conv, unitLabel || window.COUNT_UNKNOWN);
};
// ONE product's quantity (its productTS `q`), in its family's unit: mass and volume in the
// unit the strip picked, a count in the thing the product counts (countProductUnit). For
// the per-product screens, where every figure belongs to a single product. A family with no
// display scale has no `q` (the serializer sends none) and reads '—'.
window.formatProductQty = (product, q, conv) => {
  const family = product && product.family;
  if (family === 'count') return window.formatCountQty(q, conv, window.countProductUnit(product, conv));
  if (family === 'volume') return window.formatVolumeQty(q, conv);
  if (family === 'mass') return window.formatMassQty(q, conv);
  return '—';
};

// Multipliers: internal dataset units (mil t / mi m³) → selected display
// unit, via the registry factors so any member unit (kg/t/@/sc, L/m³/hL…)
// converts correctly. internal mass = mil t (×1000 t); internal vol = mi m³.
window.massQtyMul    = (conv) => 1000 / window.unitToBase('mass', window.unitOf(conv, 'mass'));
window.volumeQtyMul  = (conv) => 1e6  / window.unitToBase('volume', window.unitOf(conv, 'volume'));
// internal count = mi un (×1e6 un); convert to the picked count unit via the registry.
window.countQtyMul   = (conv) => 1e6  / window.unitToBase('count', window.unitOf(conv, 'count'));
window.massAxisLabel   = (conv) => window.unitOf(conv, 'mass');
window.volumeAxisLabel = (conv) => window.unitOf(conv, 'volume');
// No count counterpart, on purpose: the convention's count unit ('un', 'cab') does not say
// what is counted, and a count axis is named by its product or its total (countUnits.js).

// Human label for the active monetary convention (e.g. "USD · IPCA (Brasil)").
// The economy goes in parentheses when the index is NOT the one of the currency shown — that is where
// the short label misleads: "USD · IPCA" reads as dollar corrected by American inflation.
window.conventionMonetaryLabel = (conv) => {
  if (conv.correction === 'Nominal') return conv.currency + ' · nominal';
  const eco = window.CORRECTION_ECONOMY[conv.correction];
  const propria = window.deflatesOwnCurrency(conv.currency, conv.correction);
  const onde = eco && !propria ? ` (${window.ECONOMY_LABEL[eco]})` : '';
  return `${conv.currency} · ${conv.correction}${onde}`;
};

// scaleLabel — axis/series label grammar for a magnitude-scaled unit: a currency symbol
// sits BEFORE the magnitude suffix ("R$ bi"), a physical unit AFTER ("bi t"). Single
// source for the symbol list + ordering so the three scalers (scaleSeries, ValueVolume
// _scaleStack, Geography heatScaled) can't drift when a symbol changes — the CNY removal
// showed the list does churn (DEDUP-9). Pure string / label-only — never touches a value.
window.SCALE_CURRENCY_SYMS = ['R$', 'US$', '€'];
window.scaleLabel = (unit, suffix) =>
  window.SCALE_CURRENCY_SYMS.includes(unit) ? `${unit} ${suffix}` : `${suffix} ${unit}`.trim();

// scaleSeries — rescales a series + returns the matching axis label.
// When conv.autoScale is OFF, returns the data as-is and unitSuffix only.
// When ON, divides every value by autoScale(refMagnitude).factor and
// builds the label respecting unit grammar (see scaleLabel).
window.scaleSeries = (series, refMag, conv, valueKey, unitSuffix) => {
  if (!conv.autoScale) {
    return { data: series, label: unitSuffix };
  }
  const { factor, suffix } = window.autoScaleNum(refMag);
  if (!suffix) return { data: series, label: unitSuffix };
  const data = series.map(d => ({ ...d, [valueKey]: window.scalePresent(d[valueKey], 1 / factor) }));
  return { data, label: window.scaleLabel(unitSuffix, suffix) };
};

window.MetricConventions = MetricConventions;
