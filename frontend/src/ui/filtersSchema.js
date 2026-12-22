// filtersSchema.js — declarative per-banco filter dimensions.
//
// The FilterMenu is scoped to the banco selected in the sidebar and
// renders the dimensions declared here. Adding/curating a banco's
// filterable dimensions = editing this file (no FilterMenu rewrite).
//
// tier:
//   'universal' → exists in every banco (e.g. período)
//   'shared'    → exists in several, possibly at different granularity
//   'specific'  → unique to this banco
//
// type: hints how the dimension is rendered / what control it uses.
//   'products' | 'date-range' | 'value-range' | 'geo-cascade' | 'flags'
//   'multi' | 'multi-search' | 'multi-tree' | 'segment'
// The preview of a banco with no data names each type in the researcher's words
// (DIM_TYPE_LABEL, below), never by the token.
//
// column: the column(s) of the schema's `table` that the dim filters on, joined by ' · '
//   when it spans several (the geography cascade narrows by UF and by município). A column
//   of another dbt model is written `model.column`: the industrialization level is curated
//   per produto in dim_code_industrialization_scd2, and Gold does not store it.
//   tests/test_filter_schema_columns.py holds every name to the dbt YAML. Until v1.108.71
//   most of them were the prototype's names (`ano`, `uf`, `municipio`, `uf_origem`…),
//   columns of no model, which only the preview of a banco with no data prints.
//
// planned (schema level): the banco's Gold table does not exist yet. Its dims are what the
//   menu previews for it, so their columns are provisional names (the preview says so) and
//   none can be backed. The same test fails when a planned table becomes a dbt model, and
//   the coverage lint below fails on a backed dim in a planned schema, and on a filterable
//   capability the banco provides with no dim in the preview.
//
// unfilteredCapabilities (schema level): a capability the banco provides with no filter by
//   it, listed so the coverage lint does not report it as drift. The comment beside each
//   entry says why; the lint reports the entry as stale once a backed dim filters by it.
//
// ── CAPABILITY METADATA (the "make every filter dynamic" contract) ───────
// Each dim self-declares what makes it APPLICABLE and whether it is actually
// FILTERABLE today, so the FilterMenu can gate purely from the schema (one
// source of truth) instead of hard-coding sections:
//
//   requires : capability token (window.CAPABILITIES) the banco must `provides`
//              for this dim to even apply — null/absent = universal (every banco,
//              e.g. período). Mirrors the view requires/provides crossing in
//              views.js (window.viewAppliesTo).
//   backed   : true  → a real, working filter path exists (client-side narrowing
//                       in dataFilters.js, or a server param — see serverParam).
//              false → the dimension EXISTS in the source but is NOT filterable
//                       yet (the snapshot/serving mart doesn't carry it as a
//                       filter axis — e.g. via/CFOP/CNAE summed away in Silver,
//                       partner/reporter only in the dedicated flow/partner
//                       endpoints). A non-backed dim is HIDDEN (we only show what
//                       the user can actually use) rather than shown read-only.
//   serverParam : for SERVER-SIDE filters (the snapshot is pre-aggregated over
//                 this axis, so changing it re-fetches the snapshot). 'flow' is
//                 the first: the serving marts carry `flow` in their grain and the
//                 gateway already accepts a flow param, so picking export/import
//                 re-queries the snapshot. Client-side dims (product/geo/quality/
//                 period) have no serverParam.

import './sidraTables.js';

// The SIDRA TABLE of a multi-table banco — the third component of a produto's identity,
// `(banco, tabela, código)`. The `value` is the TABLE ID, not a word about it: until
// v1.46.0 the data kept the prose ('extrativa'/'silvicultura') in a parallel column, and
// the id existed only as a Bronze table NAME — so a screen that had to tell two halves
// apart could not reach the identity, and merged two legitimate produtos into one bar.
//
// `label`/`short` are the HUMAN NAME of that table. They come from window.SIDRA_TABLES
// (sidraTables.js), the one registry of the SIDRA table names, so that no second
// vocabulary is born in another file. `short` serves where the room is the size of a chart
// category. No `short` for 'all': 'Ambas' never labels a row, only the filter.
//
// These are the options of the "Origem da produção" FILTER, so they list the PEVS alone:
// the menu offers that filter, and the chip, the citation and the CSV name it, for every
// banco listed here. The registry also names the PPM tables, for the screens that NAME a
// table (the Cadastro de produtos, the industrialization editor), and listing them here
// would switch on a PPM table filter that no decision asked for.
//
// `all` sums ALL the banco's tables, which in PEVS is the survey's own total — the halves
// are DISJOINT (no row is in both), so nothing is counted twice. What it may never be is
// silent: a total that mixes native extraction with planted forest has to say so, which
// is why the table reaches the chip, the ABNT citation and the CSV. See
// PLANS/silvicultura_source.md.
window.TABELA_OPTIONS = {
  ibge_pevs: [
    { value: 'all', label: 'Ambas' },
    ...window.sidraTablesOf('ibge_pevs').map((t) => ({ ...t })),
  ],
};

// Flow (fluxo) option universes per banco — the segment control reads these so
// the menu offers exactly the directions the source declares. `value` is the
// canonical Gold `flow` token the serving query filters on; `label` is pt-BR.
// `all` (no filter) sums the directions the snapshot defaults to.
window.FLOW_OPTIONS = {
  mdic_comex: [
    { value: 'all',    label: 'Todos' },
    { value: 'export', label: 'Exportação' },
    { value: 'import', label: 'Importação' },
  ],
  // TOTALS-ONLY (2026-07): the base ingests only the two direction TOTALS — X→export,
  // M→import. The sub-flows (re-export/re-import/…) are subsets of X/M and are no longer
  // ingested (they would double-count), so the picker offers only the two totals; 'all'
  // sums export+import (total turnover). Values are the readable `flow` tokens Gold/serving
  // carry verbatim (silver_comtrade_flows maps X/M → export/import).
  un_comtrade: [
    { value: 'all',        label: 'Todos' },
    { value: 'export',     label: 'Exportação' },
    { value: 'import',     label: 'Importação' },
  ],
};

// Customs-procedure (regime aduaneiro) options for the COMTRADE server-side regime
// Customs-procedure (regime aduaneiro) options for the COMTRADE server-side regime filter.
// FROZEN (2026-07, totals-only): the base now ingests ONLY customsCode=C00, so customs_code
// is a constant — a regime filter would offer a single value. Empty ⇒ customsOptionsFor()
// returns null ⇒ FilterMenu never renders the "Regime aduaneiro" segment (it gates on the
// options, not the schema dim). The option list is kept, commented, for easy revival.
window.CUSTOMS_OPTIONS = {
  // un_comtrade: [
  //   { value: 'all', label: 'Todos os regimes' },
  //   { value: 'C00', label: 'C00 · Total' }, { value: 'C01', label: 'C01' },
  //   { value: 'C02', label: 'C02' }, { value: 'C03', label: 'C03' },
  //   { value: 'C04', label: 'C04' }, { value: 'C05', label: 'C05' },
  //   { value: 'C06', label: 'C06' }, { value: 'C07', label: 'C07' },
  //   { value: 'C08', label: 'C08' }, { value: 'C14', label: 'C14' },
  //   { value: 'C15', label: 'C15' }, { value: 'C20', label: 'C20' },
  // ],
};

// Tipo de mercado (economic purpose) options for the COMTRADE server-side market filter.
// FROZEN (2026-07): "Tipo de mercado" needs the customs-procedure detail the totals-only
// base no longer carries. Empty ⇒ marketOptionsFor() returns null ⇒ FilterMenu never renders
// the "Tipo de mercado" segment. See the frozen-feature memo. Kept, commented, for revival.
window.MARKET_OPTIONS = {
  // un_comtrade: [
  //   { value: 'all', label: 'Todos' },
  //   { value: 'consumo', label: 'Consumo' },
  //   { value: 'processamento', label: 'Processamento' },
  // ],
};

window.FILTER_SCHEMAS = {
  ibge_pevs: {
    table: 'gold_pevs_production',
    dims: [
      { id: 'produtos',  tier: 'shared',    type: 'products',
        requires: 'product', backed: true,
        label: 'Produtos · PEVS',          column: 'product_code',
        hint: 'Produtos da extração vegetal (floresta nativa) e da silvicultura '
              + '(floresta plantada).' },
      { id: 'nivel',     tier: 'shared',    type: 'multi',
        requires: 'product', backed: true, serverParam: 'niveis',
        label: 'Nível de industrialização',
        column: 'dim_code_industrialization_scd2.industrialization_level',
        hint: 'Do bruto ao manufaturado, pela classificação curada de cada código.' },
      { id: 'tabela', tier: 'specific', type: 'segment',
        requires: null, backed: true, serverParam: 'tabela',
        label: 'Origem da produção',       column: 'tabela',
        hint: 'Metade da pesquisa, pela tabela SIDRA: t289 extração de floresta nativa · '
              + 't291 silvicultura (plantada).' },
      { id: 'periodo',   tier: 'universal', type: 'date-range',
        requires: null, backed: true,
        label: 'Período',                  column: 'reference_year',
        hint: 'Janela temporal (anual).' },
      { id: 'geografia', tier: 'shared',    type: 'geo-cascade',
        requires: 'geo', backed: true,
        label: 'Geografia',                column: 'state_acronym · city_code',
        hint: 'Cascata nação ▸ região ▸ estado ▸ meso/microrregião · intermediária/imediata ▸ município.' },
      { id: 'qualidade', tier: 'specific',  type: 'flags',
        requires: 'quality', backed: true,
        label: 'Qualidade dos dados',      column: 'data_quality_flag',
        hint: 'Marca de qualidade de cada linha. Recorta só a perspectiva Qualidade dos dados. As séries das outras perspectivas não mudam, e nenhuma linha sai do acervo.' },
      // ── Declared in the source but NOT filterable (backed:false → hidden) ──
      // Until v1.108.71 the value cut rode inside the BACKED `periodo` dim (type
      // 'period-value', label "Período & faixa de valor"), while no filter by value exists
      // (FilterMenu.jsx says why). It is a dim of its own now, documented like the trade
      // bancos' one.
      { id: 'valor',     tier: 'universal', type: 'value-range',
        requires: null, backed: false,
        label: 'Faixa de valor (R$)',      column: 'val_yearfx_brl',
        hint: 'Corte pelo valor da produção, em reais.' },
    ],
  },

  ibge_pam: {
    table: 'gold_pam_production',
    dims: [
      { id: 'produtos',  tier: 'shared',    type: 'products',
        requires: 'product', backed: true,
        label: 'Lavouras · PAM',           column: 'product_code',
        hint: 'Culturas temporárias e permanentes da Produção Agrícola Municipal.' },
      // The menu offers the level to every banco with products (nivelOptionsFor) and the
      // seam applies it to each (seam._codes_for_levels); until v1.108.71 only PEVS
      // declared the dim here.
      { id: 'nivel',     tier: 'shared',    type: 'multi',
        requires: 'product', backed: true, serverParam: 'niveis',
        label: 'Nível de industrialização',
        column: 'dim_code_industrialization_scd2.industrialization_level',
        hint: 'Do bruto ao manufaturado, pela classificação curada de cada código.' },
      { id: 'periodo',   tier: 'universal', type: 'date-range',
        requires: null, backed: true,
        label: 'Período',                  column: 'reference_year',
        hint: 'Janela temporal (anual).' },
      { id: 'geografia', tier: 'shared',    type: 'geo-cascade',
        requires: 'geo', backed: true,
        label: 'Geografia',                column: 'state_acronym · city_code',
        hint: 'Cascata nação ▸ região ▸ estado ▸ meso/microrregião · intermediária/imediata ▸ município.' },
      { id: 'qualidade', tier: 'specific',  type: 'flags',
        requires: 'quality', backed: true,
        label: 'Qualidade dos dados',      column: 'data_quality_flag',
        hint: 'Marca de qualidade de cada linha. Recorta só a perspectiva Qualidade dos dados. As séries das outras perspectivas não mudam, e nenhuma linha sai do acervo.' },
      // ── Declared in the source but NOT filterable (backed:false → hidden) ──
      { id: 'valor',     tier: 'universal', type: 'value-range',
        requires: null, backed: false,
        label: 'Faixa de valor (R$)',      column: 'val_yearfx_brl',
        hint: 'Corte pelo valor da produção, em reais.' },
    ],
  },

  ibge_ppm: {
    table: 'gold_ppm_production',
    dims: [
      { id: 'produtos',  tier: 'shared',    type: 'products',
        requires: 'product', backed: true,
        label: 'Rebanho/Produtos · PPM',   column: 'product_code',
        hint: 'Tipos de rebanho e produtos de origem animal da Pesquisa da Pecuária Municipal.' },
      { id: 'nivel',     tier: 'shared',    type: 'multi',
        requires: 'product', backed: true, serverParam: 'niveis',
        label: 'Nível de industrialização',
        column: 'dim_code_industrialization_scd2.industrialization_level',
        hint: 'Do bruto ao manufaturado, pela classificação curada de cada código.' },
      { id: 'periodo',   tier: 'universal', type: 'date-range',
        requires: null, backed: true,
        label: 'Período',                  column: 'reference_year',
        hint: 'Janela temporal (anual).' },
      { id: 'geografia', tier: 'shared',    type: 'geo-cascade',
        requires: 'geo', backed: true,
        label: 'Geografia',                column: 'state_acronym · city_code',
        hint: 'Cascata nação ▸ região ▸ estado ▸ meso/microrregião · intermediária/imediata ▸ município.' },
      { id: 'qualidade', tier: 'specific',  type: 'flags',
        requires: 'quality', backed: true,
        label: 'Qualidade dos dados',      column: 'data_quality_flag',
        hint: 'Marca de qualidade de cada linha. Recorta só a perspectiva Qualidade dos dados. As séries das outras perspectivas não mudam, e nenhuma linha sai do acervo.' },
      // ── Declared in the source but NOT filterable (backed:false → hidden) ──
      { id: 'valor',     tier: 'universal', type: 'value-range',
        requires: null, backed: false,
        label: 'Faixa de valor (R$)',      column: 'val_yearfx_brl',
        hint: 'Corte pelo valor da produção animal, em reais.' },
    ],
  },

  mdic_comex: {
    table: 'gold_comex_flows',
    // DECIDED (v1.108.79): 'partner' stays view-only in COMEX, and no COMEX country filter is
    // built. The menu's country pickers stay COMTRADE's alone (hasCountryFilters). Why:
    //   - Among the COMEX serving tables, only serving_comex_annual has country_code in its
    //     grain (the per-UF reads come from it too). serving_comex_seasonality does not, and
    //     it backs the Sazonalidade e tendências perspective and the coverage (valueGap) of
    //     the partner ranking, of the Sankey and of the snapshot. Honoring the filter there
    //     means adding the country to that grain: one row per partner country where there is
    //     one per flow × NCM × UF × month today, in every read and every build.
    //   - A filter honored by some COMEX perspectives and ignored by others would contradict
    //     its own chip, which the filter bar picks by banco, not by perspective.
    //   - The partner question already has its perspective: Parceiros comerciais ranks
    //     country_code from serving_comex_annual (gateway.fetch_comex_partners).
    // The coverage lint keeps the entry honest: it reports it as stale the day a backed dim
    // here requires 'partner'.
    unfilteredCapabilities: ['partner'],
    dims: [
      { id: 'periodo',   tier: 'universal', type: 'date-range',
        requires: null, backed: true,
        label: 'Período',                  column: 'reference_year',
        hint: 'Mensal, de 1997 ao presente.' },
      { id: 'ncm',       tier: 'shared',    type: 'multi-tree',
        requires: 'product', backed: true,
        label: 'Produto · NCM / SH',       column: 'ncm_code',
        hint: 'Hierarquia SH2 ▸ SH4 ▸ SH6 ▸ NCM 8 dígitos.' },
      { id: 'nivel',     tier: 'shared',    type: 'multi',
        requires: 'product', backed: true, serverParam: 'niveis',
        label: 'Nível de industrialização',
        column: 'dim_code_industrialization_scd2.industrialization_level',
        hint: 'Do bruto ao manufaturado, pela classificação curada de cada código.' },
      { id: 'fluxo',     tier: 'specific',  type: 'segment',
        requires: 'flow', backed: true, serverParam: 'flow',
        label: 'Fluxo',                    column: 'flow',
        hint: 'Direção da operação (exportação ou importação).' },
      { id: 'uf_origem', tier: 'shared',    type: 'multi',
        requires: 'geo', backed: true,
        label: 'UF de origem',             column: 'state_acronym',
        // Always the BRAZILIAN side of the operation (the establishment UF), for both
        // flows — not the foreign counterpart. On import there is no Brazilian
        // "exporter", so spell out the per-flow meaning to avoid a directional misread.
        hint: 'UF brasileira da operação — origem na exportação, destino na importação (sempre o lado nacional).' },
      // The quality section is rendered for every banco that provides 'quality' and filters
      // the Qualidade dos dados perspective alike; until v1.108.71 the trade schemas did
      // not declare it.
      { id: 'qualidade', tier: 'specific',  type: 'flags',
        requires: 'quality', backed: true,
        label: 'Qualidade dos dados',      column: 'data_quality_flag',
        hint: 'Marca de qualidade de cada linha. Recorta só a perspectiva Qualidade dos dados. As séries das outras perspectivas não mudam, e nenhuma linha sai do acervo.' },
      // ── Declared in the source but NOT filterable (backed:false → hidden) ──
      // País parceiro: view-only by decision (`unfilteredCapabilities` above says why). `via`
      // (transport route) is summed away at the SERVING layer (serving_comex_annual); Silver
      // and Gold both keep transport_route_code, so a filter by it needs a backend pass
      // first. Both stay here as documentation, hidden from the menu.
      { id: 'pais',      tier: 'specific',  type: 'multi-search',
        requires: 'partner', backed: false,
        label: 'País parceiro',            column: 'country_code',
        hint: 'Destino (exportação) ou origem (importação).' },
      { id: 'via',       tier: 'specific',  type: 'multi',
        requires: 'flow', backed: false,
        label: 'Via de transporte',        column: 'transport_route_code',
        options: ['Marítima', 'Aérea', 'Rodoviária', 'Ferroviária', 'Fluvial', 'Dutos'],
        hint: 'Modalidade logística da operação.' },
      { id: 'valor',     tier: 'universal', type: 'value-range',
        requires: null, backed: false,
        label: 'Faixa de valor (FOB)',     column: 'val_yearfx_usd',
        hint: 'Corte por valor FOB em dólares.' },
    ],
  },

  un_comtrade: {
    table: 'gold_comtrade_flows',
    dims: [
      { id: 'periodo',  tier: 'universal', type: 'date-range',
        requires: null, backed: true,
        label: 'Período',                  column: 'reference_year',
        hint: 'Anual, de 2000 ao presente.' },
      { id: 'hs6',      tier: 'shared',    type: 'multi-tree',
        requires: 'product', backed: true,
        label: 'Produto · HS6',            column: 'cmd_code',
        hint: 'Sistema Harmonizado a 6 dígitos.' },
      { id: 'nivel',    tier: 'shared',    type: 'multi',
        requires: 'product', backed: true, serverParam: 'niveis',
        label: 'Nível de industrialização',
        column: 'dim_code_industrialization_scd2.industrialization_level',
        hint: 'Do bruto ao manufaturado, pela classificação curada de cada código.' },
      { id: 'flow',     tier: 'specific',  type: 'segment',
        requires: 'flow', backed: true, serverParam: 'flow',
        label: 'Fluxo',                    column: 'flow',
        hint: 'Direção do fluxo internacional.' },
      // FROZEN (2026-07, totals-only): the base now ingests ONLY the customsCode=C00
      // ("todos os regimes / total") aggregate, so customs_code is a constant — a filter
      // over it would offer a single value. Hidden until/unless the base carries the
      // per-regime customs breakdown again. Kept as scaffold; CUSTOMS_OPTIONS stays defined.
      // { id: 'regime',   tier: 'specific',  type: 'segment',
      //   requires: 'flow', backed: true, serverParam: 'customs',
      //   label: 'Regime aduaneiro',         column: 'customs_code',
      //   hint: 'Procedimento aduaneiro (customsCode). C00 = todos os regimes / total.' },
      // FROZEN (2026-07): "Tipo de mercado" (natureza econômica consumo/processamento) —
      // needs the customs-procedure detail the totals-only base no longer carries. See the
      // frozen-feature memo. Scaffold (MARKET_OPTIONS, the matrix editor) kept dormant.
      // { id: 'mercado',  tier: 'specific',  type: 'segment',
      //   requires: 'flow', backed: true, serverParam: 'market',
      //   label: 'Tipo de mercado',          column: 'market_nature',
      //   hint: 'Natureza econômica (consumo/processamento) classificada por regime×fluxo.' },
      // País declarante / parceiro: SERVER-SIDE filters (serverParam), an IN-list over the
      // ISO columns that serving_comtrade_annual carries (serving/sql.py, _in_array).
      { id: 'reporter', tier: 'specific',  type: 'multi-search',
        requires: 'partner', backed: true, serverParam: 'reporters',
        label: 'País declarante',          column: 'reporter_iso_a3',
        hint: 'País cujo comércio é analisado (quem declarou à UNSD). Padrão: Brasil.' },
      { id: 'partner',  tier: 'specific',  type: 'multi-search',
        requires: 'partner', backed: true, serverParam: 'partners',
        label: 'País parceiro',            column: 'partner_iso_a3',
        hint: 'Contraparte do fluxo (destino/origem). Padrão: todos.' },
      { id: 'qualidade', tier: 'specific', type: 'flags',
        requires: 'quality', backed: true,
        label: 'Qualidade dos dados',      column: 'data_quality_flag',
        hint: 'Marca de qualidade de cada linha. Recorta só a perspectiva Qualidade dos dados. As séries das outras perspectivas não mudam, e nenhuma linha sai do acervo.' },
      // ── Declared in the source but NOT filterable (backed:false → hidden) ──
      { id: 'valor',    tier: 'universal', type: 'value-range',
        requires: null, backed: false,
        label: 'Faixa de valor (US$)',     column: 'val_yearfx_usd',
        hint: 'Corte por valor declarado.' },
    ],
  },

  sefaz_nf: {
    table: 'gold_nfe_flows',
    // SEFAZ NFe is not ingested yet (maturity 'planejado'): gold_nfe_flows is no dbt model,
    // so the menu shows these dims as a read-only preview and none is backed. Their columns
    // are the names the table was planned with, provisional until it exists. There is no
    // quality dim because no quality mark is planned, and since v1.108.79 the banco does not
    // claim the capability either (bancos.js says where that was checked).
    planned: true,
    dims: [
      { id: 'periodo',     tier: 'universal', type: 'date-range',
        requires: null, backed: false,
        label: 'Período',                column: 'ano_mes',
        hint: 'Diária (defasagem 24h), de 2010 ao presente.' },
      { id: 'ncm',         tier: 'shared',    type: 'multi-tree',
        requires: 'product', backed: false,
        label: 'Produto · NCM',          column: 'ncm',
        hint: 'Classificação fiscal da mercadoria.' },
      { id: 'cfop',        tier: 'specific',  type: 'multi',
        requires: 'flow', backed: false,
        label: 'Natureza · CFOP',        column: 'cfop',
        hint: 'Código fiscal de operações e prestações.' },
      { id: 'geo_origem',  tier: 'shared',    type: 'geo-cascade',
        requires: 'geo', backed: false,
        label: 'Origem',                 column: 'uf_origem · municipio_origem',
        hint: 'Localização do remetente da NFe.' },
      { id: 'geo_destino', tier: 'shared',    type: 'geo-cascade',
        requires: 'geo', backed: false,
        label: 'Destino',                column: 'uf_destino · municipio_destino',
        hint: 'Localização do destinatário da NFe.' },
      { id: 'cnae',        tier: 'specific',  type: 'multi-search',
        requires: 'partner', backed: false,
        label: 'Setor · CNAE',           column: 'cnae_remetente · cnae_destino',
        hint: 'Atividade econômica das partes.' },
      { id: 'valor',       tier: 'universal', type: 'value-range',
        requires: null, backed: false,
        label: 'Faixa de valor (R$)',    column: 'val_operacao',
        hint: 'Corte pelo valor total da operação.' },
    ],
  },
};

window.filterSchemaFor = (bancoId) =>
  window.FILTER_SCHEMAS[bancoId] || window.FILTER_SCHEMAS.ibge_pevs;

window.TIER_LABEL = {
  universal: 'Universal',
  shared:    'Compartilhada',
  specific:  'Específica do banco',
};

// Each dim `type` in the researcher's words. The preview of a banco with no data
// (FilterMenu's FilterPreview) printed the tokens themselves ('multi-tree',
// 'geo-cascade'…) until v1.108.71, English on a pt-BR screen. filtersSchema.test.js
// requires a label for every type the schemas use.
window.DIM_TYPE_LABEL = {
  products:       'lista de produtos',
  'multi-tree':   'seleção em árvore',
  'date-range':   'intervalo de datas',
  'value-range':  'faixa de valor',
  'geo-cascade':  'cascata geográfica',
  flags:          'marcas de qualidade',
  multi:          'seleção múltipla',
  'multi-search': 'seleção múltipla com busca',
  segment:        'escolha única',
};

// ── Capability gating (the single source of truth for dim availability) ──
// A dim APPLIES to a banco when the banco `provides` the dim's `requires`
// capability (null requires = universal). It is FILTERABLE (shown as a live
// control) only when it ALSO `backed` is true. Mirrors window.viewAppliesTo.
window.dimAppliesTo = (banco, dim) => {
  const b = (typeof banco === 'string') ? (window.bancoById && window.bancoById(banco)) : banco;
  if (!b || !dim) return false;
  if (!dim.requires) return true;               // universal (e.g. período)
  return (b.provides || []).includes(dim.requires);
};

// The dims a banco can actually FILTER ON today: applies AND backed. This is
// what the menu renders — nothing the user can't use. Non-backed dims (declared
// but data-blocked) and non-applicable dims (capability the banco lacks) drop out.
window.bancoFilterDims = (bancoId) => {
  const b = window.bancoById ? window.bancoById(bancoId) : null;
  const schema = window.filterSchemaFor(bancoId);
  return (schema.dims || []).filter(d => d.backed && window.dimAppliesTo(b, d));
};

// Flow (server-side filter) options for a banco, or null when the banco has no
// flow dimension (its snapshot isn't flow-separated → no fluxo control).
window.flowOptionsFor = (bancoId) => window.FLOW_OPTIONS[bancoId] || null;

// The SIDRA tables of a banco, or null when the banco has only one (nothing to tell apart).
// Espelha flowOptionsFor.
window.tabelaOptionsFor = (bancoId) => window.TABELA_OPTIONS[bancoId] || null;

/**
 * Names the rows of a product ranking, disambiguating ONLY when it has to.
 *
 * Madeira em tora, lenha and carvão vegetal exist in BOTH halves of PEVS with the SAME
 * name and different codes (3457/3435, 3456/3434, 3455/3433). A chart that uses the name
 * as its category merges the two: Plotly puts same-named categories in one position, so
 * ONE bar appeared (the larger) with BOTH labels printed on top of each other, which the
 * researcher saw as "números borrados" in "O que <lugar> produz".
 *
 * Summing the two would be worse than blurring: the halves are far apart in value (the
 * planted one was 7.2× the native one in 2025, nominal, measured 2026-12-18), and CLAUDE.md
 * says a total that mixes them silently is "a wrong number wearing a right label".
 *
 * The suffix goes in only when the name APPEARS MORE THAN ONCE in the displayed set. With
 * the filter on one half, each name is unique and the label stays clean, and the "Origem
 * da produção" chip already says which half it is. A row whose `tabela` has no short label
 * in the banco's `TABELA_OPTIONS` (a banco without halves, like COMEX) never gets a
 * suffix, even with homonyms, because there is nothing to say about it.
 */
window.labelProductRows = (rows, bancoId) => {
  const lista = rows || [];
  const curto = Object.fromEntries(
    ((window.TABELA_OPTIONS || {})[bancoId] || [])
      .map((o) => [o.value, o.short]).filter((p) => p[1]),
  );
  const vezes = {};
  for (const r of lista) {
    const n = r.name || r.code;
    vezes[n] = (vezes[n] || 0) + 1;
  }
  return lista.map((r) => {
    const n = r.name || r.code;
    const sufixo = curto[r.tabela];
    return vezes[n] > 1 && sufixo ? { ...r, name: `${n} · ${sufixo}` } : r;
  });
};

// The place a sentence about the products of a UF subset names, from the selection itself
// (summary.states): "na UF escolhida" for one UF, "nas UFs escolhidas" for several, as the
// Rebanho says it. With ES alone, the plural named UFs nobody chose.
window.naUfEscolhida = (summary) =>
  (((summary && summary.states) || []).length === 1 ? ' na UF escolhida' : ' nas UFs escolhidas');

// Nível de industrialização — a CURATED per-code axis (Engenharia de Atributos), offered
// wherever codes have been classified. The 8 levels themselves live in ENRICH_LEVELS
// (data/enrichment.js), which is the editor's own registry: one source of truth for the
// scale, so the filter can never drift from what the editor writes.
// Offered wherever the banco has PRODUCTS to classify — derived from the capability, not
// from a hand-kept list of bancos. The first version WAS such a list, and it shipped
// without IBGE PAM (2026-08-29): it had been built from a query whose output I truncated,
// and `ibge_pam` sorts just before `ibge_pevs`, so the row that would have included it was
// the one cut off. A capability cannot go stale that way.
window.nivelOptionsFor = (bancoId) => {
  // DIRECT lookup in the registry, not via bancoById: that one falls back to the first banco when the id
  // is unknown, and the gate would end up answering about another banco instead of saying
  // "não se aplica".
  const banco = (window.BANCOS || []).find((b) => b.id === bancoId);
  if (!banco || !(banco.provides || []).includes('product')) return null;
  const niveis = (window.ENRICH_LEVELS || []).map((l) => ({ value: l.id, label: l.label }));
  // "Sem classificação" is an EXPLICIT option, never an implicit exclusion: the axis is
  // curated by hand and therefore never complete, so a researcher must be able to see
  // what has no level instead of having it vanish from every slice.
  return niveis.concat([{ value: 'sem_classificacao', label: 'Sem classificação' }]);
};

// Customs-procedure (regime aduaneiro) options for a banco, or null when the banco has
// no customs_code dimension (only COMTRADE carries it). Mirrors flowOptionsFor.
window.customsOptionsFor = (bancoId) => window.CUSTOMS_OPTIONS[bancoId] || null;

// Tipo de mercado (consumo/processamento) options, or null when the banco has no
// market_nature dimension (only COMTRADE carries it). Mirrors flowOptionsFor.
window.marketOptionsFor = (bancoId) => window.MARKET_OPTIONS[bancoId] || null;

// COMTRADE país reporter / parceiro country multi-selects. Gated to un_comtrade — the only
// banco whose mart carries the reporter/partner ISO columns (it declares provides:['partner']
// AND has no Brazilian geo cascade, geoLevel=null). The FilterMenu renders the two GeoColumn
// pickers when this is true AND window.comtradeCountries() has loaded the universe. Unlike
// flow/customs/market, the option list is NOT a static OPTIONS map — it comes from the
// /api/countries endpoint (203 reporters × 246 partners).
window.hasCountryFilters = (bancoId) => bancoId === 'un_comtrade';

// ── Dev-time COVERAGE LINT (mirrors window.auditBancoCoverage) ────────────
// Catches the drift the dual capability sources invite (bancos.js `provides` and the
// `requires` of the dims here), with three checks:
//   1. a dim whose `requires` is not a known capability token;
//   2. a serverParam:'flow' dim with no FLOW_OPTIONS for its banco;
//   3. a banco that `provides` a FILTERABLE capability with no backed dim for it.
// Plus the consistency of a `planned` schema (no backed dim, and a dim in its preview for
// each filterable capability the banco provides) and of each `unfilteredCapabilities`
// entry (not stale). Console-only, once per run — never touches data. Check 3 was
// described here from the lint's first version and written only in v1.108.71.
//
// FILTERABLE is derived from the schemas, not listed by hand: a capability is filterable
// when some banco has a BACKED dim requiring it, that is, when a working filter by it
// exists somewhere. A capability that appears only on dims with backed:false has no
// filter anywhere, so no banco can be missing one; a capability that no dim requires
// (monthly, area, yield, herd, monetary) gates perspectives, not filters. Today the set is
// product, geo, flow, partner and quality. A hand-kept list would go stale the day a
// filter is added; this one moves with the dims.
//
// Check 3 walks BANCOS, not FILTER_SCHEMAS, and reads each schema directly instead of
// through filterSchemaFor, whose PEVS fallback would hide a banco with no schema at all.
// A `planned` schema is held to its preview instead: with no Gold table no dim can be
// backed, so check 3 would report every capability and none of it would be drift. What
// does drift there is a capability the banco claims with no dim previewed for it, which is
// how SEFAZ claimed 'quality' until v1.108.79 (the lint skipped planned schemas whole).
window.__filterSchemaAudited = false;
window.auditFilterSchemaCoverage = () => {
  if (window.__filterSchemaAudited) return;
  // An absent registry is not an empty one. Read as `{}`, a missing CAPABILITIES
  // turned every `requires` into an unknown token and the lint listed every dim as
  // drift, in each test harness that loads this file without views.js. With nothing
  // to audit against, the lint waits instead, unlatched, so a later call runs it. The
  // same holds for BANCOS (bancos.js), which check 3 walks.
  const caps = window.CAPABILITIES;
  const bancos = window.BANCOS;
  if (!caps || !bancos) return;
  window.__filterSchemaAudited = true;
  const schemas = window.FILTER_SCHEMAS;
  const problems = [];
  const filterable = new Set();
  Object.entries(schemas).forEach(([bancoId, schema]) => {
    (schema.dims || []).forEach(d => {
      if (d.requires && !caps[d.requires]) {
        problems.push(`${bancoId}.${d.id}: requires '${d.requires}' is not a known capability (CAPABILITIES in views.js)`);
      }
      if (d.serverParam === 'flow' && !window.flowOptionsFor(bancoId)) {
        problems.push(`${bancoId}.${d.id}: serverParam 'flow' but no FLOW_OPTIONS[${bancoId}]`);
      }
      if (schema.planned && d.backed) {
        problems.push(`${bancoId}.${d.id}: backed, but the schema is planned (no Gold table to filter)`);
      }
      if (d.backed && d.requires) filterable.add(d.requires);
    });
  });
  bancos.forEach(b => {
    const schema = schemas[b.id];
    const dims = (schema && schema.dims) || [];
    const provides = b.provides || [];
    if (schema && schema.planned) {
      provides.filter(c => filterable.has(c) && !dims.some(d => d.requires === c)).forEach(c => {
        problems.push(`${b.id}: provides '${c}' but its planned schema previews no dim for it`);
      });
      return;
    }
    const unfiltered = (schema && schema.unfilteredCapabilities) || [];
    const backedFor = (c) => dims.some(d => d.backed && d.requires === c);
    provides.filter(c => filterable.has(c) && !unfiltered.includes(c) && !backedFor(c)).forEach(c => {
      problems.push(`${b.id}: provides '${c}' but no backed dim requires it`
        + (schema ? '' : ' (the banco has no FILTER_SCHEMAS entry)'));
    });
    unfiltered.forEach(c => {
      if (!provides.includes(c)) {
        problems.push(`${b.id}: unfilteredCapabilities lists '${c}', which the banco does not provide (stale)`);
      } else if (!filterable.has(c)) {
        problems.push(`${b.id}: unfilteredCapabilities lists '${c}', which no banco filters by (stale)`);
      } else if (backedFor(c)) {
        problems.push(`${b.id}: unfilteredCapabilities lists '${c}', which a backed dim now filters by (stale)`);
      }
    });
  });
  if (problems.length) {
    console.warn(
      '[filter-schema] coverage drift detected:\n  ' + problems.join('\n  ') +
      '\n→ align filtersSchema.js requires/backed/serverParam/planned/unfilteredCapabilities'
      + ' with CAPABILITIES (views.js) + bancos.js provides.'
    );
  }
};

// Run the coverage lint once the registries have loaded (window 'load', mirroring
// contracts.js). bancos.js (BANCOS) and views.js (CAPABILITIES) import before this file
// in main.jsx, so the checks are valid even on an immediate run. A harness that loads
// this file without either gets no audit, not a false drift (see above). Console-only;
// never blocks.
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (document.readyState === 'complete') window.auditFilterSchemaCoverage();
  else window.addEventListener('load', () => window.auditFilterSchemaCoverage());
}
