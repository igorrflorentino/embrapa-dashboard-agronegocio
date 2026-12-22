// contracts.js — THE SINGLE SOURCE OF TRUTH FOR DATA SHAPE.
//
// The dashboard has ONE seam between data and UI: a per-banco serving
// snapshot, four preview adapters, the cross-source/analytics/chain builders
// and the enrichment layer. Every one of those returns a fixed SHAPE; to go
// live the backend swaps the *body* of the producer and keeps the shape.
//
// "Single source of truth for the SHAPE" means the docs and code agree on what
// the frontend expects — it does NOT make the frontend an absolute authority
// over the real data. If the backend genuinely cannot produce a shape here, the
// rule is NOT to silently bend either side: the backend agent asks the project's
// LEAD DEVELOPER (final word), then changes the contract or adapts the backend.
// See design_handoff_commodities_backend/01_CONTRACT.md → "Escalation rule".
//
// This file is where that shape is DEFINED ONCE — in code, executable and
// enforced — so it can never silently drift from prose docs:
//
//   1. @typedef blocks below  → the human-readable shape reference. The API-backed
//      producers (src/data/producers.js + src/data/enrichment.js) and the handoff
//      doc (design_handoff_commodities_backend/02_SNAPSHOT_CONTRACTS.md) POINT
//      here instead of re-typing keys — no duplication, no drift.
//
//   2. window.SNAPSHOT_CONTRACTS  → the machine-readable required-keys
//      registry. One entry per producer; lists the keys a view depends on.
//
//   3. window.auditSnapshotContracts()  → a runtime drift LINT. It calls each
//      live producer and console.warns (once) if the returned object is
//      missing a contracted key. Mirrors window.auditBancoCoverage: console
//      only, never touches data. So if a builder loses a key the contract
//      promises, you see it in the console instead of a broken chart.
//
// The CONCRETE demo values (castanha chain etc.) live in the preview shells
// returned by src/data/producers.js and are NOT part of the contract — only the
// shape is normative.

// ════════════════════════════════════════════════════════════════════════
//  SHAPE REFERENCE (@typedef) — the canonical definition the docs point to
// ════════════════════════════════════════════════════════════════════════
//
// ── Per-banco serving snapshot — window.snapshotFor(bancoId) ─────────────
//    PEVS-shaped pre-aggregated result a pushdown query returns. IBGE PEVS is
//    the reference (served from data.js globals via dataStore.datasetFor);
//    every other banco produces the SAME keys from window.snapshotFor.
//
// @typedef {Object} BancoSnapshot
// @property {{code:string,name:string,unit:string,family:string,measure_kind?:string,unit_native?:string}[]} products       Product universe (family ∈ mass|volume|count|…). `measure_kind` (stock|flow) is present ONLY for livestock (PPM): 'stock' = herd headcount (value-less), 'flow' = animal product (eggs/milk). Lets the UI gate the herd ('Rebanho') view. `unit_native` is the unit as the source publishes it ("Cabeças", "Mil dúzias", "Mil frutos"): `unit` is the family's base, and every count's base is 'un', so only `unit_native` says WHAT a count counts (window.countGroups, countUnits.js).
// @property {Object.<string,{y:number,v:number,q:(number|null),vPriced:(number|null),qPriced:(number|null),family:string,rows?:(number|null)}[]>} productTS  Per-product annual series, keyed by code. v=value (canonical), q=quantity in the family base unit (mass→mil t, volume→mi m³, count→mi un i.e. millions of head/eggs), from the rows in that unit only; q is null (absent, never 0) for families with no display scale (energia/área/desconhecida) and for a year with no quantity in the product's unit (a COMTRADE year whose rows are in another unit or carry none). vPriced/qPriced (v1.108.10) = the value (scale of v) and the quantity (scale of q) of the rows that carry BOTH measures in the product's unit — the two halves of the implied price, over the same rows: the price is vPriced ÷ qPriced, NEVER v ÷ q (v adds rows q does not cover), and vPriced ÷ v is how much of the year's value stands behind it (named on screen below window.PRICED_SHARE_MIN). Both null when no row has both, or when the family has no display scale. `family` is the PRODUCT's, as `products` lists it, in every point (v1.108.8). `rows` (v1.108.9) = the analytical-base rows behind the point, which applyFilters sums into `rowsInView`, the hero's "Linhas" counter; absent on a payload from before it, and the counter then falls back to its marked estimate. NATIONAL: the snapshot sums the UF grain away, so under a UF subset applyFilters swaps it for the selected UFs' own series (window.productTSByUf, v1.108.3) — no screen reads this one directly under a geography filter. COMEX's single zero rule (data contract §3.9, with `codePeriods` + `hiddenCells`): the client adds to each code's series a point in every year of that code's OWN period with no point — v 0 (null in a year the convention values in no row), q 0 when the product has a quantity family, no price halves, `rows: 0`, `noRow: true`, `noOperation` (comexPeriod.censusProductSeries). A product line is never guarded.
// @property {{y:number,v:number,q:(number|null),q_mass:(number|null),q_vol?:(number|null)}[]} overviewTS  Annual aggregate from the snapshot (v in bi; q_* per family, null in a year with no product of the family — never 0). It carries NO count (v1.108.0): a yearly total over every product would add the herd's heads to the eggs. The displayed count series (filtered.ts.q_count_stock / q_count_flow) is computed client-side in dataFilters from productTS, one total per nature, and a screen draws one of them only through a count group that counts one thing (window.countGroups).
// @property {{uf:string,name:string,region:string,col:number,row:number,value:(number|null),q_mass:(number|null),q_vol?:(number|null),q_count_stock?:(number|null),q_count_flow?:(number|null),noOperation?:string[],rows?:(number|null),noRow?:boolean,guardedOrigins?:string[],real?:boolean}[]} ufData  Per-UF tile-map rows. ONLY for bancos providing `geo` (empty otherwise). Each quantity is null where the UF has no row of that family (the server pivots by family, and its NULL is not a zero the source wrote). In a banco that records every operation (bancos.js `recordsEveryOperation`, COMEX), with the snapshot's `codePeriods` + `hiddenCells` (data contract §3.9): `ufData` is the latest year of the census'd `ufYearly` — a UF-year with no row inside the period of the codes is CREATED (value 0, or null in a year the convention values in no row; each family 0 inside its own period; `rows: 0`, `noRow: true`, `noOperation` naming the zeroed fields, `guardedOrigins` = that year's guarded origins, which a total reads through window.guardedZeroTotal, field by field), a family a row lacks is 0 inside its own period and null outside it, and a cell a hidden code holds gets no row; a row that exists there keeps a family it lacks null, and every row that exists in a year with a guarded cell carries `guardedOrigins` too. Without both fields, the reading from before the rule: such a quantity is 0, named in `noOperation`, when some row of the grid carries the family (decorate.applyOperationCensus), and a UF-year with no row stays absent. The count is TWO totals, never one (sql._count_split, v1.108.0): q_count_stock = mi heads of the herd (measure_kind 'stock', PPM only), q_count_flow = mi un of every other count (eggs, PAM's counted fruits). Nothing adds them; window.countGroups says which products each one holds and refuses a total whose products count different things. `region` is the canonical 2-letter region CODE (N/NE/CO/SE/S, window.REGIONS ids) — decorateUfRows normalizes a display-name region ("Norte") to its code so RegionBars matches.
// @property {{year:number,uf:string,name:string,region:string,col:number,row:number,value:(number|null),q_mass:(number|null),q_vol?:(number|null),q_count_stock?:(number|null),q_count_flow?:(number|null),noOperation?:string[],rows?:(number|null),noRow?:boolean,guardedOrigins?:string[]}[]} [ufYearly]  Per-(UF, year) Gold history backing the geography 'ano × UF' heatmap. Same two count totals, the same null quantities and the same `noOperation` as ufData, and in COMEX the same created rows (`noRow`, `guardedOrigins`) in every year of the period. `rows` (v1.108.9) = the analytical-base rows behind the cell, counted under a UF subset by the hero's "Linhas" counter. ONLY for geo bancos with a per-year-by-UF mart (null otherwise). col/row decorated client-side.
// @property {{id:string,label:string,color:string,count:number,share:number,valueShare:(number|null)}[]} quality  Quality-flag distribution (shared taxonomy). `share` is the fraction of ROWS; `valueShare` the same fraction weighted by MONEY, and the two differ by orders of magnitude — measured on prod 2026-09-07, PEVS is 81,6% UNSCORED by rows and 0,7% by value. Showing only `share` tells the researcher two thirds of the acervo went unexamined: true of the rows, false of the subject. `valueShare` is null when the source has no monetary value at all (no base for the fraction).
// @property {{y:number,ok:number,missing_value:number,missing_quantity:number,missing_weight?:number,incomplete?:number,outlier_quantity?:number,problematic_quantity?:number,outlier_value?:number,problematic_value?:number,inferred_quantity?:number,inferred_value?:number,area_inconsistent?:number,isolated_spike?:number,unscored?:number}[]} [qualityTs]  Quality over coverage years. Each flag is a per-year SHARE (fraction 0–1, NOT a raw count) — the views multiply by 100 for %. Flags: OK/MISSING_VALUE/MISSING_QUANTITY/INCOMPLETE (+COMEX MISSING_WEIGHT); the OUTLIER_*/PROBLEMATIC_* tiers appear only when the dbt var enable_quality_outliers is on; INFERRED_QUANTITY/INFERRED_VALUE are reserved for a future auto-fill pipeline (accepted-but-absent, always 0 today); UNSCORED marks a row the outlier detector had no basis to examine — a measured zero, a value under the materiality floor, a year the deflator does not reach, a product under the sample floor, or (PPM herd) a stock with no price at all — kept apart from OK so "examined and cleared" is not confused with "never examined". It is usually the MAJORITY flag by rows and a rounding error by value.
// @property {Object[]} [qualityByProduct]  Per-product flag shares (keys = flag ids), RANKED by row volume. It is the banco's FULL produto list (bounded only by a payload guard), not a top-N: the readability cut belongs after the researcher's product selection, on the client. Cutting server-side meant a 110-NCM banco returned 20 rows, so selecting the 50th-largest code opened an empty panel and the view's "N de 20 produtos" caption presented 20 as the whole universe.
// @property {number[]}  [valueEraBreaks]  Years the BRL changed identity (currency reform), for the ACTIVE value column — EMPTY for every convention except nominal BRL. Read from the `historical_currency_factors` seed by the seam, which already resolved the column, so the UI never re-derives which conventions are affected: it just asks whether a break falls inside its window. Drives the refusal of "variação acumulada" between two ends in DIFFERENT currencies (1974 mil cruzeiros vs 2024 reais = +5,2e15%), which is distinct from a missing value: both ends exist, they are just not commensurable.
// @property {({years:number[],partial:number[],months:Object.<string,number[]>,valuedRange:(number[]|null),coveredBy:string[],share:null}|null)} [valueGap]  `coveredBy` (v1.81.0) = the other corrections, same currency, that DO value every whole year of the gap, asked of the data (PAM/PPM in IPCA: IGP-DI covers 1974–1979 once ingested from 1974); [] when none.  Every banco: the periods of the history the ACTIVE convention cannot value — COMEX month by month (the latest month before its deflator index is ingested); the annual bancos year by year (IBGE/COMTRADE deflate by the MEAN of the year's monthly indices, v1.103.0, and only a year the index covers in full: PAM and PPM have no IPCA in 1974–1979 — the first index offered for R$; the panel opens on Nominal since v1.88.0 — and no IGP-M before 1990); € sem correção before 1999 everywhere. `partial` = years with some valued period, `months` names COMEX's missing months (2026 → [8]), `valuedRange` = first and last year WITH value (lets the note say why: an index series that starts later vs one not ingested yet). Global — a missing index nulls every row of its period — so exact for any client-side selection; no `share` (it depends on the selection). The screens MUST name it (window.ValueGapNote, cut to the period by window.windowValueGap).
// @property {Object[]} [topMunis]          Municipality table (may be empty).
// @property {Object[]} [regions]           Region registry passthrough.
// @property {string}   [table]             Backend-reported Gold table name.
// @property {boolean}  [_synthetic]        Marker: representative, not real Gold.
// @property {Object.<string,number[]>} [codePeriods]  COMEX only — `{ncm: [first, last]}`, the first and the last year each code the snapshot sums has a row in the annual pre-aggregated table, in either flow and from any origin: the PERIOD of COMEX's single zero rule (data contract §3.9). Inside a series' period (the union of its codes' periods) a cell with no row is 0; outside it, absent. Comes WITH `hiddenCells` or not at all, and the client applies the rule only with both (comexPeriod.comexRule).
// @property {Object.<string,{codes:string[],hidden:string[],export:Array<[number,string]>,import:Array<[number,string]>}>} [hiddenCells]  COMEX only — the guard of the rule: per agrupamento with a code the visibility gate hides, its visible codes, its hidden codes and, per flow, the (year, origin) cells where a hidden code has a row ('' = hidden codes with no agrupamento; origin '' = no state). Such a cell stays a gap in every series that touches the agrupamento: the gate took that operation out of the numbers, and a 0 would deny it. `{}` = nothing hidden.
// @property {(PriceBase|null)} [priceBase]  The month the snapshot's corrected values are at (v1.105.0). Null under a nominal convention, and until the pre-aggregated tables carry the base columns (the app can deploy before the dbt build that adds them; the screens then say "a preços do mês mais recente do índice"). Read through window.priceBaseFor, which returns it only when its `column` is the one the ACTIVE convention asks for.
//
// @typedef {Object} PriceBase           The month a corrected value is at (v1.105.0) — "o mês-base viaja com o dado".
// @property {(string|null)} column   The value column it dates ('val_real_ipca_brl'). Null on the bare-frame readers (the UF and município cubes, products by UF/município), whose callers already know which convention they asked for.
// @property {string}        month    'AAAA-MM': the latest month of the index when the analytical base was built — val_real = val × I(month) ÷ mean of I over the year. It FLOATS with every build: the next index release moves it one month on, and every corrected value with it.
// @property {(string|null)} fxDate   'AAAA-MM-DD': the PTAX day a CROSS column (a Brazilian index under US$ or €) converts at; null for a column deflated in its own currency.
// Every payload that sums a corrected column carries one, read off the same select that sums it. Two reads on one screen can come back at different months across a build (each is cached 10 min server-side): window.PriceBaseSkewNote says so instead of naming one. The UF cube (the `priceBase` field of window.geoYearly's GeoYearlyState) and the município cube (the same field of window.municipioYearly's MunicipioCubeState) expose theirs from the same response as the rows.
//
// ── Territorial loaders (src/data/producers.js) ──────────────────────────
// All three report their read's state in the shape productsByUf/productsByMunicipio use (v1.107.0). Only the last state is a measurement: loading and loadError are reasons nothing is shown, never "sem dados".
//
// @typedef {Object} GeoMeshState        window.geoMeshState()  (window.geoMesh() returns just `municipios`, as a name lookup)
// @property {(Object[]|null)} municipios  Every município with its UF and both sub-UF divisions; null until the response lands (loading or failed), [] only when it landed empty.
// @property {boolean}        loading      In flight, or a transient failure still being retried.
// @property {(string|null)}  loadError    Set once every retry failed.
//
// @typedef {Object} GeoYearlyState      window.geoYearly(bancoId, summary)  — the basket's (UF × year) cube (v1.108.2; it returned the bare rows before, null for loading AND for failed, so a failure pended forever)
// @property {(Object[]|null)}   rows       The (UF × year) cube of the selected products, each cell with ufYearly's fields (`rows` included, v1.108.9); null until it lands (loading or failed), [] when the basket records nothing in any UF — a measurement, so applyFilters treats it as loaded.
// @property {(PriceBase|null)}  priceBase  The month its corrected values are at — same response as the rows; null until it lands and under a nominal convention.
// @property {boolean}          loading
// @property {(string|null)}    loadError  applyFilters turns it into `geoComboLoadError` (the screens say the cross failed) instead of `geoComboPending`.
//
// @typedef {Object} MunicipioCubeState  window.municipioYearly(bancoId, summary, cityCodes, years?)
// @property {(Object[]|null)}   rows       The (município × year) cube, each cell with the analytical-base rows behind it (`rows`, a count(*), v1.108.9), which survive the rollup to (UF, year); null until it lands, [] when the selected municípios record nothing in the window.
// @property {(PriceBase|null)}  priceBase  The month its corrected values are at — same response as the rows; null until it lands and under a nominal convention.
// @property {boolean}          loading
// @property {(string|null)}    loadError
//
// @typedef {Object} ProductTSByUfState  window.productTSByUf(bancoId, summary)  — the per-product series of a UF subset (v1.108.3, GET /api/product-ts). Null when no UF subset is in the summary.
// @property {(Object.<string,{y:number,v:number,q:(number|null),vPriced:(number|null),qPriced:(number|null),family:string}[]>|null)} productTS  The snapshot's productTS shape, summed over the selected UFs only, every year (applyFilters slices the window); null until it lands (loading or failed) and when unavailable, {} when the UFs record none of the banco's products — a measurement.
// @property {(PriceBase|null)}  priceBase  The month its corrected values are at — same response as the series.
// @property {boolean}          loading
// @property {(string|null)}    loadError
// @property {boolean}          unavailable  The banco has no geography (COMTRADE): there is nothing to narrow, and applyFilters keeps the NATIONAL series, flagged `productUfUnavailable`, which the screens name.
//
// ── Preview adapters (src/data/producers.js) ─────────────────────────────
//
// @typedef {Object} FlowData            window.flowData(bancoId, summary)
// @property {boolean} preview
// @property {string}  unit        currency symbol of the column the server ACTUALLY summed (R$/US$/€) — follows the conventions strip; a combo the mart lacks (US$ × IGP-M) falls back to R$
// @property {(string|null)} valueLabel  the convention on screen, e.g. "Valor real (IPCA) — US$ · FOB"
// @property {({years:number[],partial:number[],share:(number|null)}|null)} valueGap  years inside the window the convention cannot value (€ sem correção before 1999; the latest COMEX month before its deflator index is ingested), which of them are missing only IN PART (`partial` — the note says "parte de 2026", never "2026"), and the share of the window's trade — in the declared US$ — they leave out of the sum; null when nothing is missing. The view MUST name them (window.ValueGapNote).
// @property {string}  originLabel        Dimension label for the origin side.
// @property {string}  destLabel          Dimension label for the destination side.
// @property {{id:string,label:string,side:'origin'|'dest',value:number}[]} nodes
// @property {{source:string,target:string,value:number}[]} links   The largest routes only (the diagram's legibility cut).
// @property {(number|null)} [total]      `unit` mi over ALL routes, summed before the cut (v1.105.0). Until then the "Fluxo total" card summed the drawn nodes — the top 40 routes presented as the total. Null while loading: the card shows '—', never "US$ 0".
// @property {(number|null)} [routeCount] How many routes the total sums; the card says "40 de 512 rotas no diagrama" when the diagram shows fewer.
// @property {({label:string,value:number}|null)} [topOrigin]  The origin with the largest total over ALL routes, `unit` mi (v1.105.0). The largest NODE sums only the drawn routes: Mato Grosso read US$ 292,7 bi there against US$ 373,9 bi in all (2026-11-17).
// @property {({label:string,value:number}|null)} [topDest]    The same for the destination side.
// @property {([number,number]|null)} [sumRange]  First and last year WITH value inside the window — the years the total actually adds (years the convention cannot value are out of the sum, and valueGap names them).
// @property {(PriceBase|null)} [priceBase]
//
// @typedef {Object} PartnerData         window.partnerData(bancoId, summary, metric)
// @property {boolean} preview
// @property {string}  flowLabel
// @property {string}  unit        currency symbol of the column the server ACTUALLY summed (R$/US$/€) — it follows the conventions strip, and a combo the mart lacks (US$ × IGP-M) falls back to R$
// @property {(string|null)} valueLabel  the convention on screen, e.g. "Valor real (IPCA) — US$ · FOB"
// @property {({years:number[],partial:number[],share:(number|null)}|null)} valueGap  years inside the window the convention cannot value (€ sem correção before 1999; the latest COMEX month before its deflator index is ingested), which of them are missing only IN PART (`partial` — the note says "parte de 2026", never "2026"), and the share of the window's trade — in the declared US$ — they leave out of the sum; null when nothing is missing. The view MUST name them (window.ValueGapNote).
// @property {{name:string,exp:number,imp:number,value:number,weight:number,price:(number|null),pricedShare:(number|null)}[]} partners  value/exp/imp = `unit` mi · weight = mil t (net) · price = `unit`/kg, null when no weight. The price divides ONLY the value of rows that have a weight: COMTRADE publishes 79.528 rows (3,87% of the mart, measured 2026-09-07) with a value and no net weight, and dividing the WHOLE value by the weight of part of it inflated the number — Guam ranked 6th at US$ 1,251/kg and belongs 41st at US$ 0,567 (+121%). `pricedShare` is how much of that partner's trade backs the price (null when there is no base); below 0,9 the view names the partner, because the number then describes a part of what they trade. Row order = the server-side ranking metric (Capital/Volume/Preço médio).
// @property {([number,number]|null)} [sumRange]  First and last year WITH value in the window — the years each partner total adds (v1.105.0); the caption says "soma de 1997 a 2026".
// @property {(PriceBase|null)} [priceBase]
//
// @typedef {Object} MonthlyData         window.monthlyData(bancoId, summary)
// @property {boolean} preview
// @property {string}  unit               Value (Capital) unit — symbol of the column the server ACTUALLY summed (R$/US$/€); follows the conventions strip.
// @property {(string|null)} valueLabel   the convention on screen — and says so when the monthly mart cannot serve the chosen correction yet and the server fell back to nominal US$.
// @property {({years:number[],partial:number[],share:(number|null)}|null)} valueGap  years with months the convention cannot value (€ sem correção before 1999; the latest COMEX month before its deflator index is ingested) — those months are null in `matrix` and out of `monthlyAvg`; `partial` = the years with some valued month. The view MUST name them (window.ValueGapNote).
// @property {string}  weightUnit         Volume unit — 'mil t' (net weight).
// @property {number[]} years
// @property {number[]} months           [1..12]
// @property {Object.<number,(number|null)[]>} matrix  year → 12 monthly VALUE (`unit` mi) values. 0 = no trade recorded that month; null = trade the convention cannot value (see valueGap) or, with `zeroRule`, a month the source has not published yet, or a month with no visible row in a year of `guardedYears` — never drawn as a zero.
// @property {number[]} monthlyAvg       12 value (`unit` mi) values. With `zeroRule`, a month with no trade (0) enters the average; before the rule it was drawn as 0 and left out.
// @property {Object.<number,(number|null)[]>} weightMatrix   year → 12 monthly WEIGHT (mil t) values; with `zeroRule`, null in a month the source has not published yet, and in a month with no visible row in a year of `guardedYears`.
// @property {number[]} weightMonthlyAvg 12 weight (mil t) values.
// @property {{ym:string,y:number,m:number,v:number,w:number}[]} series   v = value (`unit` mi), w = weight (mil t).
// @property {(PriceBase|null)} [priceBase]
// @property {boolean} [zeroRule]         True when the payload follows COMEX's single zero rule (data contract §4.3): inside the period a month with no row is 0 and enters the averages, a year of the period with no row is a row of zeros, the months not yet published are null, and so is a month with no visible row in a year in which a hidden code operated (`guardedYears`). Absent when a reader of the rule failed (the payload from before the rule); the view then writes no note about it.
// @property {number[]} [guardedYears]  With `zeroRule`: the years of the window, inside the period, in which the guard ACTED (data contract §4.3). A code the Curadoria hid operated in them, among the selected UFs and in the flow, and the hidden cells are annual: a published month with no visible row is null in both matrices and out of the averages, a month with one keeps its value, and a year with no visible row at all is not in `years`. A guarded year whose every published month has a visible row is not listed, since nothing on screen changes there (with no basket and no UF chosen, that is every guarded year of COMEX). The view MUST name them ("Código indisponível em …").
//
// @typedef {Object} ProductivityData    window.productivityData(bancoId, cropCode, summary)
// @property {boolean} preview
// @property {string}  yieldUnit         'kg/ha', or 'frutos/ha' for a COUNTED crop (abacaxi, coco-da-baía — v1.100.0); intensity, area-weighted mean, NEVER summed.
// @property {string}  prodUnit          'mil frutos' for a COUNTED crop, 't' otherwise: the unit of `prodT` (the field name keeps the 't' of the weight case).
// @property {string}  areaUnit          e.g. 'ha'.
// @property {{code:string,name:string}}   crop
// @property {{code:string,name:string}[]} crops
// @property {boolean} [loading]          Only on the producer's frame while the read is on its way (no series yet); a failed read has `loadError` instead.
// @property {{yieldKgHa:(number|null),areaHa:(number|null),prodT:(number|null),yieldCagr:(number|null),yieldShare:(number|null)}} national   The latest year's totals and the yield CAGR. null when the rows do not give them (v1.108.25): an empty window has no totals, and ONE year has no growth rate — the 0.0 defaults read "CAGR +0,0%". `yieldShare` is the latest year's, as in `series`.
// @property {{y:number,yieldKgHa:(number|null),areaHa:(number|null),prodT:(number|null),yieldShare:(number|null)}[]} series   An area or a production the source does not record is null, never 0 (v1.108.26), and the yield over it is null too. The yield divides the production and the area of the SAME rows, the mart rows that record both (v1.108.40; until then a UF's yield divided two sums over their own rows, and only the national one was paired, by UF), while prodT and areaHa stay the totals: prodT = yieldKgHa × areaHa ÷ 1000 wherever every row records both, which is all of the PAM today (0 of 18.158 crop × year × UF groups lack either, measured 2026-11-29). The null and the pairing hold by construction. `yieldShare` (v1.108.41) is the share of the production behind the yield: the paired rows' production over the whole, null with no production. Below window.PRICED_SHARE_MIN the view names the year; it is 1 in every point of the PAM today (15.943 year × UF cells, measured 2026-12-04).
// @property {{uf:string,name:string,region:string,col:number,row:number,yieldKgHa:(number|null),areaHa:(number|null),prodT:(number|null),yieldShare:(number|null)}[]} byUF   col/row decorated client-side (decorateUfRows). Same nulls as `series`, and the same `yieldShare`, below which the view names the UF.
// While a read is on its way the producer's frame carries `crop` and `crops` from the banco's previous read (v1.108.26): the crop list belongs to the banco, not to the window, so the selector and the titles keep the crop a click asked for. Empty only before the banco's first read.
//
// ── Cross-source builders (src/data/producers.js) ────────────────────────
//
// @typedef {Object} SeriesResult        window.crossSeries(bancoId, metricId, {y0,y1})
// @property {string}  banco
// @property {string}  metric
// @property {Object}  bancoMeta          Registry object (bancos.js).
// @property {Object}  metricMeta         Registry object (bancos.js).
// @property {string}  key                'banco:metric' — stable id.
// @property {string}  label
// @property {string}  unit               DISPLAY unit incl. magnitude (e.g. 'US$ bi', 'mil t'). Two series share an axis IFF unit strings match.
// @property {string}  family             currency | mass | volume | ratio | area | rendimento
// @property {boolean} preview
// @property {[number,number]} coverage
// @property {{y:number,v:(number|null),pricedShare?:(number|null)}[]} points  `pricedShare` only on `mdic_comex:exp_price` (v1.108.13): the price divides the value (corrected by the US CPI since v1.108.44) and the weight of the SAME export rows, and this is how much of the year's value they hold (null when the year has no price). v is null for a year with no row carrying both.
// @property {(PriceBase|null)} [priceBase]  Only a corrected series has one, and every money series is corrected since v1.108.44: the two PEVS value series (`prod_value`, `silv_value`) at the IPCA's month, the trade value series and the export price at the US CPI's (no PTAX day); a quantity has none. The legend and the picker's hint name its month.
// @property {(string|null)} [valueColumn]  The column the value is read from (v1.108.42): 'val_real_ipca_brl' for the PEVS value series, 'val_real_cpi_usd' for the trade ones and the export price (v1.108.44; 'val_yearfx_usd' until then — decided 2026-12-05: the Cruzamento compares years, so each money series is corrected by its own currency's index), null for a quantity. It says what the number IS where `priceBase` cannot: a null base reads the same for a nominal series and for a corrected one whose tables lack the base columns. Absent on the shell while the read is on its way.
// @property {({years:number[],partial:number[],shares:Object<string,number>,valuedRange:[(number|null),(number|null)]}|null)} [valueGap]  The years of the window whose declared trade has no corrected value (v1.108.44): a COMEX month can land before the US CPI of that month, Gold leaves its corrected value NULL, and the year's corrected sum would skip it in silence. `partial`: those with a corrected value for the rest of the year; `shares`: the share of each year's declared US$ left out, keyed by the year as a string; `valuedRange`: the first and last year with a corrected value ([null, null] for none). null when no year lacks anything (none did, measured 2026-12-05), and for the PEVS and the quantities. window.SeriesValueGapNote names it.
// @property {boolean} loading            The read is on its way, in flight or a failure being retried (v1.108.42): the view reads nothing off the shell until it lands. Not `!loadError`, as other shells infer it: the BFF ANSWERS null for a banco with no served span, a measurement.
//
// ── Cross analytics (src/data/producers.js) ──────────────────────────────
//
// @typedef {Object} ExportCoefficient   window.exportCoefficient(productCode)
// @property {boolean} preview
// @property {string}  unit
// @property {{uf:string,name:string,region:(string|null),col:number,row:number,production:(number|null),productionExtractive:(number|null),productionCrop:(number|null),productionByTable:(Object<string,number>|null),exportV:number,coefPct:(number|null),missing:{tabela:string,years:number[]}[]}[]} byUf   Cumulative over `window`. `productionExtractive` and `productionCrop` are the PEVS and PAM halves that sum to `production` (v1.58.0). `productionByTable` splits the same production by SIDRA table ({'289': mil t, '291': …}; the keys are the tables of `sideTables`), null exactly where the halves are (v1.108.53): the composition draws one slice per table from it, carvão vegetal's extração and silvicultura apart. A survey of one table has there its half, to the last bit. A UF missing a production component (code × table) in a year of the window is refused (v1.108.41): production, halves and coefficient null, `exportV` kept, and `missing` says which table lacks which years; the view names it, paints it neutral and leaves it out of the ranking and the composition. Except its `coefPct` when it exported NOTHING (decided 2026-12-05): 0, exact, with a measured zero weight and a published part of its production above zero; the view lists it apart ("Coeficiente 0% por UF") and writes 0 on its tile, by `coefPct`, never by `exportV`. A COMEX origin that is no UF (ND…) has a null production and an empty `missing`.
// @property {{production:(number|null),productionExtractive:(number|null),productionCrop:(number|null),productionByTable:(Object<string,number>|null),ufs:number,exportV:number,coefPct:(number|null)}} national  `coefPct` é null quando não há produção a dividir — uma UF que exporta sem produzir não exporta "0% do que produz", o coeficiente NÃO EXISTE para ela (v1.54.0). O mesmo vale para `share` (participação mundial), `markup`, `spread`, `price` e a série `discrepancy`: todos passaram a recusar em vez de responder 0. Os formatadores pt-BR já renderizam null como '—', e os gráficos desenham lacuna. Since v1.108.41 `production` sums what IBGE published in each year of `window`, refused UFs included, and `ufs` counts the UFs it sums; `{}` when there is no `window`. In a UF recorte (`states`), `window` is the country's and `byUf` holds its UFs' rows of "Brasil" (decided 2026-12-05); `production` and its halves are null when a year of the window lacks a component in the recorte, and `coefPct` is then 0 where it exported nothing over a published part above zero and null otherwise: the view reads "—" with the reason, never "— mil t".
// @property {{y:number,v:(number|null)}[]} timeseries   v is null in a refused year (`incompleteYears`) and where there is no production to divide: a gap in the chart. A UF recorte has the country's years (decided 2026-12-05).
// @property {({y0:number,y1:number}|null)} [window]   The span of the cumulative figures (v1.108.41), no longer derivable from `timeseries` once a year is refused; null with no complete year. The country's, in every UF recorte too (decided 2026-12-05).
// @property {{y:number,missing:string[]}[]} [incompleteYears]   The refused years, each with the tables that lack it ('289', '291', '5457'; 'pevs'/'pam' for a code with rows in no table). Ids, not sentences: the view writes the names.
// @property {({pevs:string[],pam:string[]}|null)} [sideTables]   The tables in which each survey of the agrupamento has a production code (v1.108.41); an empty list is no half there. Every text that names a half derives from it, with the names of window.TABELA_OPTIONS (the PAM's lives in the view); without it, the halves the view always assumed (the 289 and the PAM). Without `productionByTable` in `national` (a server before v1.108.53) the composition draws the halves.
// @property {number[]} [noOperationYears]   The years of a UF recorte's series in which it has no export row (v1.108.41, decided 2026-12-05): the source registers every operation, so the export is a measured zero, and the year is 0% over a published production above zero, a gap over a production of zero (0 ÷ 0), and refused, in `incompleteYears`, where the production is incomplete and what IBGE published sums to zero. The view says why ("Nenhuma operação registrada em …"). Under COMEX's single zero rule (data contract §3.9, decided 2026-12-07) the years are the agrupamento's COMEX period, "Brasil" lists its own years of the period with no national export too ("o país não exportou…"), and a year a hidden code of the agrupamento holds in the recorte's UFs is a gap, not one of these. Without the rule (a reader of it down) [] in "Brasil", whose years are then those it exported; absent from a server before it, and the view then makes no claim about the recorte's window.
// @property {number[]} [hiddenCodeYears]   The years the guard of COMEX's single zero rule keeps as gaps in the scope (data contract §3.9, decided 2026-12-07): the scope exported the agrupamento only under codes the Curadoria hid, operations the pre-aggregated tables do not carry and a 0% would deny. In a UF recorte, points of its series with `v: null`; in "Brasil", years the series skips inside its span (carvão vegetal, 2008–2017). The view names them ("Exportação só em código indisponível em …"). [] without the rule.
// @property {number[]} [countryHiddenCodeYears]   The COUNTRY's such years, in every scope (in "Brasil" the same list): the series, which is the country's, skips them in a UF recorte too, and the recorte's note on the country's years names them. [] without the rule.
// @property {(number|null)} [countryProduction]   The country's production over `window` (mil t), "Brasil"'s `national.production`, in every scope (v1.108.41, decided 2026-12-05): the base the ranking's floor weighs each UF against, so that a recorte's floor drops the UFs the map drops, and the recorte's own non-zero coefficient below it reads "—" with the reason. null with no window; absent from a server before it, and the view then weighs against the scope's own production.
// @property {number[]} [exportsWithoutProductionYears]   The years of the series in which the scope exported over a complete production of zero (v1.108.41, decided 2026-12-05): x ÷ 0 is no coefficient, a gap the view names ("Exportação sem produção em …"). An export is a registered operation with a known weight, 0 kg included; a year whose rows all lack a weight is an unknown, not listed. [] where there is none.
//
// @typedef {Object} MarketShare         window.marketShare(productCode)
// @property {boolean} preview
// @property {string}  unit
// @property {{y:number,br:number,world:number,share:number}[]} series
// @property {{code:string,name:string,share:number}[]} byProduct
//
// @typedef {Object} PriceSpread         window.priceSpread(productCode)
// @property {boolean} preview
// @property {string}  unit
// @property {{y:number,gate:(number|null),fob:number,spread:(number|null),markup:(number|null),fobPricedShare:(number|null),gatePricedShare:(number|null)}[]} series  US$/kg nominal. Each price divides the value and the quantity of the SAME rows (v1.108.13): the FOB, export rows with a value AND a net weight; the farm gate, PEVS + PAM rows with a value AND a mass, summed before the division. `fobPricedShare`/`gatePricedShare` are how much of each side's value those rows hold (null when the side has no price that year); below window.PRICED_SHARE_MIN the view names the year and the side. A year appears only when it has a FOB price, and, in a UF scope, when that price stands on a material export base (`belowFloor`).
// @property {{y:number,weightKg:number,share:(number|null)}[]} [belowFloor]  The years whose FOB price was left out by the materiality floor (v1.108.40, window.PRICE_SPREAD_FLOOR ↔ seam_cross._FOB_PRICE_FLOOR): the scope exported less than 100 t (`weightKg`, the weight behind the price) AND less than 0.1% of what Brazil exported of the agrupamento that year (`share`). Never on the national scope, where the share is 100%. Absent from the loading shell; the view reads it as [].
//
// @typedef {Object} TradeMirror         window.tradeMirror(productCode)
// @property {boolean} preview
// @property {string}  unit
// @property {{y:number,mdic:number,comtrade:number,partners:(number|null)}[]} series   BR exports as seen by MDIC (SECEX), by UN Comtrade (reporter = Brazil), AND the partner-reported mirror (partners = partners' reported imports FROM Brazil, un_comtrade:partner_exp; null when that year has no partner data). All three series are plotted in ViewsMultiSource ("Reportado pelos parceiros").
// @property {{y:number,v:number}[]} discrepancy
//
// ── Cross chain — EXTENDED contracts (src/data/producers.js) ─────────────
//
// @typedef {Object} ChainBalance        window.chainBalance(productCode, year)
// @property {boolean} preview
// @property {string}  unit
// @property {number}  year
// @property {number}  produced          produced = exported + internal + domestic (mass conserved).
// @property {number}  exported
// @property {number}  internal
// @property {number}  domestic
// @property {number}  expFrac
// @property {number}  intFrac
// @property {number}  domFrac
// @property {number}  worldShare
// @property {number}  worldTotal
// @property {number}  exportUsd
// @property {{nodes:{id:string,label:string,side:string,value:number}[],links:{source:string,target:string,value:number}[]}} sankey
//
// @typedef {Object} HarvestShipmentLag  window.harvestShipmentLag(productCode)
// @property {boolean}  preview
// @property {string[]} months           12 labels.
// @property {number[]} production        12 monthly values (peak=100; MODELED from annual PEVS).
// @property {number[]} shipments         12 monthly values (peak=100; MDIC monthly).
// @property {number}   peakHarvest       Month index 0–11.
// @property {number}   peakShip          Month index 0–11.
// @property {number}   lagMonths         Best cross-correlation lag.
// @property {number}   corrAtLag
// @property {{lag:number,corr:number}[]} lagProfile   lag −6…+6.
//
// ── Enrichment analyses (src/data/enrichment.js) ─────────────────────────
//
// @typedef {Object} ValueAddedAnalysis  window.valueAddedAnalysis(groupId)
// Since v1.9.4 the industrialization axis is an open-vocabulary 8-level ordinal scale
// (no longer the fixed {bruta, processada} pair). The by-level maps are pivoted
// DYNAMICALLY over `levels`, keyed by each level id — the frontend reads byLevel[l.id]
// (see enrichment.js / producers.js).
// @property {boolean}  preview
// @property {string[]} levels         Ordered level ids present in the analysis (least→most processed).
// @property {number[]} years
// @property {Object.<string,{y:number,v:number}[]>} byLevel        {<levelId>: [{y,v}]} — value (US$ bi) per level, a point per year; 0 in a year with no shipment of the level, a MEASURED zero (COMEX records every export).
// @property {Object.<string,{y:number,v:(number|null)}[]>} byLevelWeight  {<levelId>: [{y,v}]} — volume (mil t) per level, 0 where the level has no shipment; null only when its shipments carry no weight at all.
// @property {Object.<string,{y:number,v:(number|null),pricedShare:(number|null)}[]>} byLevelPrice   {<levelId>: [{y,v,pricedShare}]} — unit price (US$/kg) per level over the shipments with a value AND a weight (v1.108.40); null in a year with no shipment of the level (never US$ 0/kg). `pricedShare` is how much of the level's value those shipments hold; below window.PRICED_SHARE_MIN the view names the year and the level.
// @property {Object[]} series          One row per year: {y, levels:{<levelId>:{v,w,price,pricedShare}}, totalV, totalW} — the raw per-level pivot source. Under COMEX's single zero rule (data contract §3.9) a year of the classified codes' period with no export of any level is a point with `levels: {}`, totalV 0 and totalW 0.
// @property {?number}  premium         Price premium of the most- vs least-processed level, at the latest year WITH exports (the card names it); null with fewer than two priced levels.
// @property {?string}  predominant     Level id with the largest value share, at the same year.
// @property {number}   nCodes   Count of classified COMEX codes included in the analysis (the "Códigos na análise" KPI).
//
// @typedef {Object} MarketNatureAnalysis  window.marketNatureAnalysis()
// @property {boolean}  preview
// @property {number[]} years
// @property {Object[]} series            One row per year; a key per ENRICH_MARKETS id.
// @property {Object}   latest            Last series row.
//
// ── Researcher writes (src/data/enrichment.js → POST /api/attributes/code-level) ──
//
// @typedef {Object} CodeLevelWrite  the answer to one level write (docs/frontend_data_contract.md §10)
// The request is {source, code, tabela, level, change_id}, `tabela` being the worklist row's
// own, so the level lands on the half the row shows. enrichment.js reads only the status.
// @property {string}  source
// @property {string}  code
// @property {?string} tabela        The table the level LANDED on, as the log stores it (v1.108.78): the SIDRA id on PEVS and PPM, null on a single-table banco (the worklist's `ncm`/`hs`/`5457` is its default, stored as null).
// @property {string}  industrialization_level
// @property {?string} note
// @property {string}  edited_by     The author from the IAP header.
// @property {string}  change_id     The idempotency key: a retry with the same one echoes the stored row; the same one for another produto, (source, code, tabela), is a 409.
// @property {boolean} deduped       True when the answer is that echo, not a new write.

(function () {
  // ── Machine-readable required-keys registry ──────────────────────────
  // One entry per producer. `required` = the keys a VIEW depends on (the
  // contracted surface, not every incidental field). `produce` calls the
  // live builder so the lint validates the real output. `appliesTo` gates
  // per-banco contracts to the bancos that declare the capability. `extra`
  // adds conditional checks (e.g. geo bancos must ship a non-empty ufData).
  const has = (b, cap) => !!(b && b.provides && b.provides.includes(cap));

  window.SNAPSHOT_CONTRACTS = {
    // ── per-banco producers ──────────────────────────────────────────
    perBanco: {
      snapshot: {
        typedef: 'BancoSnapshot',
        required: ['products', 'productTS', 'overviewTS', 'quality'],
        // PEVS serves from data.js globals (snapshotFor returns null) → skipped
        // here; it is the reference shape this contract is modelled on.
        produce: (b) => (window.snapshotFor ? window.snapshotFor(b.id) : null),
        extra: (o, b) => (has(b, 'geo') && !(o.ufData && o.ufData.length))
          ? ['ufData vazio (banco provê `geo`)'] : [],
      },
      flow: {
        typedef: 'FlowData',
        required: ['preview', 'unit', 'originLabel', 'destLabel', 'nodes', 'links'],
        appliesTo: (b) => has(b, 'flow'),
        produce: (b) => (window.flowData ? window.flowData(b.id, {}) : null),
      },
      partner: {
        typedef: 'PartnerData',
        required: ['preview', 'flowLabel', 'unit', 'partners'],
        appliesTo: (b) => has(b, 'partner'),
        produce: (b) => (window.partnerData ? window.partnerData(b.id, {}) : null),
      },
      monthly: {
        typedef: 'MonthlyData',
        required: ['preview', 'unit', 'years', 'months', 'matrix', 'monthlyAvg',
          'weightMatrix', 'weightMonthlyAvg', 'series'],
        appliesTo: (b) => has(b, 'monthly'),
        produce: (b) => (window.monthlyData ? window.monthlyData(b.id, {}) : null),
      },
      productivity: {
        typedef: 'ProductivityData',
        required: ['preview', 'yieldUnit', 'areaUnit', 'crop', 'crops', 'national', 'series', 'byUF'],
        appliesTo: (b) => has(b, 'yield'),
        produce: (b) => (window.productivityData ? window.productivityData(b.id, null, {}) : null),
      },
    },

    // ── global (commodity-level) producers — validated once on a sample ──
    global: {
      crossSeries: {
        typedef: 'SeriesResult',
        required: ['banco', 'metric', 'key', 'label', 'unit', 'family', 'preview', 'coverage', 'points'],
        produce: () => {
          const b = (window.visibleBancos ? window.visibleBancos() : (window.BANCOS || []))
            .find(x => x.metrics && x.metrics.length);
          return (b && window.crossSeries) ? window.crossSeries(b.id, b.metrics[0].id, {}) : null;
        },
      },
      exportCoefficient: {
        typedef: 'ExportCoefficient',
        required: ['preview', 'unit', 'byUf', 'national', 'timeseries'],
        produce: () => (window.exportCoefficient ? window.exportCoefficient(null) : null),
      },
      marketShare: {
        typedef: 'MarketShare',
        required: ['preview', 'unit', 'series', 'byProduct'],
        produce: () => (window.marketShare ? window.marketShare(null) : null),
      },
      priceSpread: {
        typedef: 'PriceSpread',
        required: ['preview', 'unit', 'series'],
        produce: () => (window.priceSpread ? window.priceSpread(null) : null),
      },
      tradeMirror: {
        typedef: 'TradeMirror',
        required: ['preview', 'unit', 'series', 'discrepancy'],
        produce: () => (window.tradeMirror ? window.tradeMirror(null) : null),
      },
      chainBalance: {
        typedef: 'ChainBalance',
        required: ['preview', 'unit', 'year', 'produced', 'exported', 'internal', 'domestic',
          'expFrac', 'intFrac', 'domFrac', 'worldShare', 'worldTotal', 'exportUsd', 'sankey'],
        produce: () => (window.chainBalance ? window.chainBalance(null, 2024) : null),
      },
      harvestShipmentLag: {
        typedef: 'HarvestShipmentLag',
        required: ['preview', 'months', 'production', 'shipments', 'peakHarvest', 'peakShip',
          'lagMonths', 'corrAtLag', 'lagProfile'],
        produce: () => (window.harvestShipmentLag ? window.harvestShipmentLag(null) : null),
      },
      valueAddedAnalysis: {
        typedef: 'ValueAddedAnalysis',
        required: ['preview', 'years', 'byLevel', 'byLevelWeight', 'series'],
        produce: () => (window.valueAddedAnalysis ? window.valueAddedAnalysis(null) : null),
      },
      marketNatureAnalysis: {
        typedef: 'MarketNatureAnalysis',
        required: ['preview', 'years', 'series', 'latest'],
        produce: () => (window.marketNatureAnalysis ? window.marketNatureAnalysis() : null),
      },
    },
  };

  // ── Runtime drift LINT ───────────────────────────────────────────────
  // Calls each live producer and collects any CONTRACTED key that is absent
  // from the returned object. Warns ONCE (console only — never touches data),
  // mirroring window.auditBancoCoverage. A null producer result is SKIPPED
  // (the banco doesn't serve that producer yet — e.g. snapshotFor for PEVS,
  // which is the data.js reference). Run it after the data layer has loaded.
  const missingKeys = (obj, required) => required.filter(k => !(k in obj));

  window.auditSnapshotContracts = function () {
    if (window.__contractsAudited) return;
    window.__contractsAudited = true;
    const C = window.SNAPSHOT_CONTRACTS;
    const bancos = window.visibleBancos ? window.visibleBancos() : (window.BANCOS || []);
    const problems = [];

    Object.entries(C.perBanco).forEach(([name, spec]) => {
      bancos.forEach(b => {
        if (spec.appliesTo && !spec.appliesTo(b)) return;
        let obj;
        try { obj = spec.produce(b); } catch (e) { problems.push(`${name}(${b.id}) threw: ${e.message}`); return; }
        if (obj == null) return;                       // not served here — skip
        const miss = missingKeys(obj, spec.required);
        const extra = spec.extra ? spec.extra(obj, b) : [];
        if (miss.length || extra.length) {
          problems.push(`${name}(${b.id}) [${spec.typedef}] → ${[...miss.map(k => 'missing `' + k + '`'), ...extra].join(', ')}`);
        }
      });
    });

    Object.entries(C.global).forEach(([name, spec]) => {
      let obj;
      try { obj = spec.produce(); } catch (e) { problems.push(`${name} threw: ${e.message}`); return; }
      if (obj == null) return;
      const miss = missingKeys(obj, spec.required);
      if (miss.length) problems.push(`${name} [${spec.typedef}] → ${miss.map(k => 'missing `' + k + '`').join(', ')}`);
    });

    if (problems.length) {
      console.warn(
        '[contract] shape drift detected in ' + problems.length + ' producer(s):\n  ' +
        problems.join('\n  ') +
        '\n→ align the builder with contracts.js (SNAPSHOT_CONTRACTS + matching @typedef), ' +
        'the single source of shape.'
      );
    }
  };

  // Defer the audit until the full data layer has executed (all sync <script>
  // builders run before window 'load'). The Babel/JSX views run later but the
  // lint only needs the plain-JS producers, all loaded by now.
  if (document.readyState === 'complete') window.auditSnapshotContracts();
  else window.addEventListener('load', () => window.auditSnapshotContracts());
})();
