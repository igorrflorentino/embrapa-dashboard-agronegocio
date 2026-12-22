# Frontend data contract — Gold → snapshot mapping

**Audience:** anyone maintaining the dashboard's data-access layer (the Flask BFF
in `src/embrapa_dashboard/serving/` + `webapi/`). **Purpose:** spell out, field
by field, how the frontend's in-memory snapshot shapes (defined in
`dataStore.js` / `contracts.js`) are produced from the
**Gold** tables — so the BFF is a thin mapping and the UI lights up without rework.

> This is a **data contract**. **Update (2026-06 Dash→React migration):** both
> halves now EXIST — the BFF / data-access layer (`src/embrapa_dashboard/serving/`
> queries the pre-aggregated `serving` marts in `dbt/models/serving/` instead of
> loading Gold in memory) **and** the React SPA + Flask REST UI (`frontend/` +
> `src/embrapa_dashboard/webapi/`), live on Cloud Run behind IAP. What the
> backend guarantees is below: column names, **magnitudes**, units, and the few
> transforms (family vocab, region code, `world_exp`) the BFF must apply.

The single seam is `dataset_for(banco_id)` + the generic adapters + the
cross-source layer. Everything here feeds those; no view/chart/router changes.

---

## 1. Gold tables (the only things the BFF reads)

| Table | Grain | Backs |
|---|---|---|
| `gold.gold_pevs_production` | year × UF × city × product × **tabela** (`289` / `291`) | IBGE PEVS (production) |
| `gold.gold_pam_production` | year × UF × city × product × tabela (`5457`) | IBGE PAM (production), with area/yield columns `area_planted_ha`, `area_harvested_ha`, `yield_kg_ha`, served via the `/api/productivity` seam |
| `gold.gold_ppm_production` | year × UF × city × product × **tabela** (`3939` / `74`) | IBGE PPM (production: herds + animal products) |
| `gold.gold_comex_flows` | flow × year × **month** × NCM × tabela (`ncm`) × country × UF × **via** | MDIC COMEX (Brazil trade) |
| `gold.gold_comtrade_flows` | flow × customs (`C00`) × year × reporter × partner × cmd(HS6) × tabela (`hs`) | UN Comtrade (global trade) |
| `gold.gold_produto_agrupamento` | (source, code, tabela) → agrupamento_id | cross-source product bridge |
| `gold.gold_source_metadata` | one row per source | provenance for `dataStore.meta(id)` (§9) |

**Capabilities** (drive the brief's view gating; match `bancos.js`):

| bank | geo (UF) | monthly | product detail | flows/partners | productivity/yield |
|---|---|---|---|---|---|
| `ibge_pevs` | ✅ (UF+city) | ❌ annual | product_code | ❌ (production, not flows) | ❌ |
| `ibge_pam` | ✅ (UF+city) | ❌ annual | product_code | ❌ (production, not flows) | ✅ |
| `mdic_comex` | ✅ (UF origin) | ✅ (`reference_month`) | NCM8 | ✅ | ❌ |
| `un_comtrade` | ❌ (country↔country) | ❌ annual | HS6 | ✅ | ❌ |

→ COMTRADE has **no** `ufData` and **no** `monthlyData` (Geografia / Concentração-
geográfica / Sazonalidade resolve to "Não se aplica"). COMEX has both.

---

## 2. Magnitude & unit rules (read this first — it's what breaks integrations)

Gold stores **raw** numbers in base units. The BFF scales to the snapshot's display
magnitude. Get this wrong and axes/KPIs break.

| Gold column | Raw unit | Snapshot field | Display magnitude | BFF transform |
|---|---|---|---|---|
| `val_real_ipca_brl` (PEVS) | R$ | `overviewTS.v` | **R$ bi** | ÷ 1e9 |
| `val_yearfx_usd` (COMEX/COMTRADE) | US$ | `overviewTS.v` | **US$ bi** | ÷ 1e9 |
| `val_*` (productTS) | R$ / US$ | `productTS.v` | **mi** | ÷ 1e6 |
| `net_weight_kg` | kg | `q_mass` | **mil t** | ÷ 1e6 |
| `qty_base` (family=massa) | t | `q_mass` (PEVS) | **mil t** | ÷ 1e3 |
| `qty_base` (family=volume) | m³ | `q_vol` (PEVS) | **mi m³** | ÷ 1e6 |
| cross `exp_value`/`imp_value`/`world_exp` | US$ | `points[].v` | **US$ bi** | ÷ 1e9 |

> **A VALUE field may be `null`, and that is not zero (v1.49.0).** A banco's year range is
> not its MEASURE's year range: PAM/PPM start in 1974 but IPCA/IGP-DI only reach back to
> 1980, IGP-M to 1990 (the series starts in 1989-06 and a year needs its twelve months), USD to 1994 and EUR to **1999** — in EUR, 25 of PAM's 51 years have
> no value at all. The BFF serializes those as JSON `null` (`serializers._measure`), NOT
> 0.0, so the chart draws a GAP and the KPI formatters render '—'. Consumers must never do
> plain arithmetic on these fields: in JS `null * 1e9 === 0`, which silently re-fabricates
> the very zero the BFF just removed. Use the `seriesUtils` primitives
> (`scalePresent`/`ratioPresent`/`addPresent`/`deltaPct`). A QUANTITY field may be `null`
> too, for another reason. No row lacks its quantity (`qty_base` is NULL in 0 of 42.529 mart
> rows, against 13.430 for `val_real_ipca_brl`), but every reader splits it by family
> (`sum(case when family = … then qty_base end)`), and a GROUP with no row of a family sums
> to NULL. That NULL is not a zero the source wrote: PAM has no volume product at all, and a
> PEVS município can gather açaí and no timber. Only a banco that records every operation
> (COMEX) reads a missing row or family as a zero, and only inside the period of the codes
> the series sums (§3.9). The client applies it to the snapshot's grids and series (§3.3,
> §3.4), the BFF to the views it builds (§4.3, §5).
| cross `exp_weight` | kg | `points[].v` | **mil t** | ÷ 1e6 |

**Axis/ratio rule (brief §4):** two cross series share a Y-axis (or form a ratio)
**iff their `unit` strings are identical**. Keep display units consistent:
`'US$ bi'`, `'mil t'`, `'US$/kg'`. So `exp_value` and `world_exp` (both `'US$ bi'`)
mix; `exp_weight` (`'mil t'`) never mixes with them.

---

## 3. `dataset_for(banco_id)` → snapshot (brief §2)

### 3.1 `products` — `[{ code, tabela, name, unit, family }]`
`SELECT DISTINCT` the product key from the bank's Gold table.

| field | PEVS | COMEX | COMTRADE |
|---|---|---|---|
| `code` | `product_code` | `ncm_code` | `cmd_code` (HS6) |
| `tabela` | `289` / `291` | `ncm` | `hs` |
| `name` | `product_description` | `ncm_description` | `cmd_description` |
| `unit` | `base_unit` | `base_unit` | `base_unit` |
| `family` | `family` → **en** (see §7) | idem | idem |

> `code` MUST match the keys of `productTS`. They do — both come from the same Gold
> product column.

> **One entry per produto, `(code, tabela)` (v1.108.69).** The list is grouped by the code
> AND the table at every level of `sql.products`, so a code in both tables of a banco is two
> entries, each with its own unit and family. None is today (measured on prod 2026-12-21: PEVS
> 7 codes in `289` and 3 in `291`, PPM 8 in `3939` and 6 in `74`, none in both), and
> `embrapa doctor` (`shared-code`) fails the day one appears. Until v1.108.69 the list was
> grouped by the code, with the table lifted by `any_value` behind a `with_tabela` flag: such
> a code would have been ONE entry, under either half's table and with one half's unit.
> What is still keyed by the code alone: `productTS` (a series per code, read from one table
> under the `tb` chip), the picker's selection and the basket. A code in two tables would list two rows
> that select together and share one series; the serializer then leaves the code out of the
> product-family map (`serializers._product_families`), so each point of the series keeps the
> family its own rows were ranked into.

> **A code whose rows mix units names ONE of them, taken from one row (v1.108.8).** `unit`,
> `unit_native` and `family` leave together, as one
> `array_agg(struct(family, base_unit, unit_native) order by … limit 1)` per produto (per
> code until v1.108.69) (`sql.products`), in a total order: a known family before an unknown
> one (a row in "Sem unidade (N/A)" carries no quantity and says nothing of how the code is
> measured), then the family with the most rows, the family name, the unit with the most rows
> inside that family, then `base_unit` and `unit_native`. The rows are grouped by the produto
> and the three fields first, so two candidates always differ in one of them and nothing can
> tie. `name` and `measure_kind` stay `any_value`: they are constant per code (0 codes with
> more than one value in the five marts, measured on prod 2026-11-23).
>
> Until v1.108.8 each of the three was an independent `any_value`, which skips NULLs and
> returns whichever row BigQuery reads first. In the UN COMTRADE mart, where 99 of the 100
> codes mix units (measured on prod 2026-11-23: the real unit beside "Sem unidade (N/A)",
> and two real units in 20 codes), three identical reads with the result cache off gave
> 6 codes different answers. 9 codes came out with a combination none of their rows has:
> 440331–440334 and 440723 as family `desconhecida` with unit `m³`, which left them with no
> quantity axis at all. COMEX and the three IBGE marts have one unit per code, so the rule
> changes nothing there.

> **`tabela` travels for EVERY banco since v1.47.2** — including the single-table ones,
> where the value is constant (PAM `5457`, COMEX `ncm`, COMTRADE `hs`). It
> was emitted only for PEVS/PPM until then, behind a `_TABELA_SOURCES` set; that set was
> the last *"does this banco have a table?"* branch on the read path, and it is gone. A
> consumer reads the identity the same way in all five bancos — **constant is simpler than
> absent**.
>
> Why it matters even where it looks redundant: a produto's identity is
> `(banco, tabela, código)`, and in PEVS three products exist in BOTH halves under the same
> NAME with different codes (Carvão vegetal, Lenha, Madeira em tora). Without the field the
> Donut and the product comparison show two identical entries. `window.labelProductRows`
> uses it to suffix a name only when it repeats.
>
> The UI does **not** show a table filter for single-table bancos — a one-option segment
> would be noise. The symmetry is in the data and the code, not on screen.

> **Under a PEVS origin (`tb=289|291`) the COUNTS follow the origin (v1.108.5).** The list
> stays banco-wide (both halves), so the hero keeps the banco's denominator ("PRODUTOS
> 7 / 10"). ONE rule narrows it, `window.productsInOrigin(products, tabela)`
> (`ui/productOrigin.js`): `applyFilters` returns it as **`productUniverse`** and counts
> `selectedProducts` inside it, the filter chip counts over it ("Todos (7)"), and the picker
> offers only it. A table that no produto of the banco carries (a hand-edited `tb=289` on
> COMEX, whose readers ignore it) narrows nothing. Inside the menu the selection keeps what
> it holds of the other origin, unseen: switching the origin back and forth, or "Selecionar
> tudo" / "Limpar" / "Inverter" (which act on what is listed), lose nothing. Only the
> origin's part is counted and applied, and a URL basket that crosses the halves is counted
> the same way. Until v1.108.5 the NUMBERS followed the origin (v1.108.4) and the counts did
> not: under "Extração vegetal" the screen read "PRODUTOS 10 / 10", "LINHAS 1,4 mi de
> 1,4 mi", "Todos (10)" and "10 de 10 produtos", and the picker listed all 10.

> **Livestock (IBGE PPM) adds two things.** (1) `products` carries an extra
> **`measure_kind`** (`stock` | `flow`) — emitted ONLY for PPM (the gateway's
> `with_measure_kind` flag; the column lives only in `serving_ppm_annual`). `stock` =
> the herd (efetivo, a value-less headcount); `flow` = animal products (eggs/milk, with
> value). It lets the UI gate the **Rebanho** view and tell the two apart. (2) The
> **`count`** family (heads, eggs, PAM's counted fruits) gets its own quantity track,
> in mi un, and it is **never one total** (v1.108.0). Per product, one product counts one
> thing: `productTS` carries it as `q`, and `serving.product_uf` / `products_by_uf` /
> `products_by_municipio` as `q_count`. Every reader that sums ACROSS products (`ufData`,
> `ufYearly`, `municipioYearly`) returns two totals instead (`sql._count_split`):
> **`q_count_stock`**, the herd (`measure_kind = 'stock'`, PPM only), and
> **`q_count_flow`**, every other count. Nothing adds them, and `overviewTS` carries no
> count at all. Until v1.108.0 one `q_count` summed both, and the Geografia map put
> Mato Grosso 2025 at 3,88 bi "cabeças": 80,4 mi heads of eight species plus 3,80 bi eggs.
>
> One total can still hold products that count different things (eggs and fruits would
> share `q_count_flow` in a banco that had both), so `products` also carries
> **`unit_native`**, the unit as the source publishes it ("Cabeças", "Mil dúzias",
> "Mil frutos"): `unit` is the family's base, and every count's base is `un`. The client
> groups the basket's counts by total and by what they count (`countUnits.js`), names
> each group from it ("Efetivo (cabeças)", "Quantidade (ovos)") and refuses to draw a group
> whose products count different things, naming them instead.

### 3.2 `overviewTS` — annual `[{ y, v, q_mass, q_vol, q }]`
Aggregate to the year. **COMEX is monthly in Gold → SUM over months for the annual
overview** (monthly detail is served by `monthlyData`, §4.3).

| field | PEVS | COMEX | COMTRADE |
|---|---|---|---|
| `y` | `reference_year` | `reference_year` | `reference_year` |
| `v` | `SUM(val_real_ipca_brl)` ÷1e9 | `SUM(val_yearfx_usd)` ÷1e9 | `SUM(val_yearfx_usd)` ÷1e9 |
| `q_mass` | `SUM(qty_base WHERE family='massa')` ÷1e3 | idem | idem |
| `q_vol` | `SUM(qty_base WHERE family='volume')` ÷1e6 | idem | idem |
| `q` | = `q_mass` (back-compat alias) | idem | idem |

> Both are summed from the per-product series (`seam._with_overview_quantities`), in the
> family's base unit (t / m³): the trade bancos mix kg- and t-native codes inside 'massa'. A
> year with no product of the family is `null`, never 0 (`sum(min_count=1)`): PAM has no
> volume product, so its `q_vol` is null in every year. COMEX does carry `q_vol`, from its
> codes measured in m³: positive in all 30 years nationally, and in 616 of the 868 UF-years of
> `ufYearly` (prod, 2026-12-04).

> The national series the screens draw is summed by the client from `productTS` (§3.3), and in
> COMEX it follows the single zero rule (§3.9): a year inside the basket's period with no row
> is 0 in `v`, each family 0 inside its own period, and before the first year or after the
> last it is absent. A year whose points are all rule-created, in which a hidden code of a
> basket agrupamento has a cell, stays absent in every measure (the guard).

### 3.3 `productTS` — `{ [code]: [{ y, v, q, vPriced, qPriced, family, rows }] }`
One annual series per product, keyed by the same `code` as `products`.

- `v` = `SUM(value)` ÷ 1e6 (**mi**) — PEVS `val_real_ipca_brl`, trade `val_yearfx_usd`.
  (`overviewTS.v` in bi = Σ `productTS.v` ÷ 1000 — keep the factor.) It sums EVERY row of
  the code-year, whatever its unit.
- `family` = the product's `family` (→ en), as `products` lists it, in EVERY point
  (v1.108.8) — in the snapshot and in `GET /api/product-ts` alike.
- `q` = the quantity in that family's display unit (mass → mil t, volume → mi m³,
  count → mi un), read from the family's own track (`q_mass` / `q_vol` / `q_count`, each a
  `SUM(qty_base)` over the rows of that family only). Rows in another unit add nothing to
  it. `null` — absent, never 0 — when the year has no quantity in the product's unit (a
  COMTRADE year with no row in it, or rows in it that carry no quantity), and for the
  families with no display scale (energia/área/desconhecida).
- `vPriced` / `qPriced` (v1.108.10) = the two halves of the implied price, over the SAME rows:
  the value (mi, like `v`) and the quantity (the scale of `q`) of the rows of the product's
  family track that carry BOTH measures (`priced_value_<track>` / `priced_qty_<track>`, from
  `sql._priced_sums`, one condition for both). The price is `vPriced ÷ qPriced`, never
  `v ÷ q`; `vPriced ÷ v` is how much of the year's value stands behind it. Both `null` —
  absent, never 0 — when no row of the year has both, and for the families with no display
  scale. PPM's herd rows have no value, so they add to neither half (the value side reads
  the flow rows only, like `v`).
- `rows` = `SUM(source_rows)`, the Gold rows behind the point (v1.108.9). Only the
  snapshot's read asks for it (`with_rows=True`); the per-UF read of §3.6 does not, since
  the counter reads the UF grid there. The hero's "Linhas" counter sums it (§3.5). Like `v`,
  it counts every row of the code-year, whatever its unit.

> **The point's family is the product's, not its year's (v1.108.8).** The SQL still ranks a
> family per year, by the same keys `products` ranks with and over the rows the series sums;
> the serializer keeps it only as the fallback for a code the list does not name. A year can
> be in another unit than its product under a reporter filter: with the United States as
> reporter, 440311 (listed in m³) has more rows in "Número de itens" than in m³ in
> 2018–2021. Each point used to carry its year's family (`any_value`), so those years could
> come out as counts. Perfil do produto, which labels the axis from `products` and plots each
> point's `q`, then drew item counts on the m³ axis, and `applyFilters`, which routes each
> point's `q` by the POINT's family, added them to the count total. Measured on prod
> 2026-11-23: in the Brazil scope the year's family is the product's in every code-year with
> a known unit. It is `desconhecida` in 3 of 1.404 code-years (Brazil) and 32 of 1.792
> (every reporter).
>
> **"The most rows" counts Gold rows (v1.108.40).** Both the product's unit (`products`) and
> the year's family rank by `SUM(source_rows)`, the Gold rows behind the mart rows. Until then
> they counted the mart's rows, and since v1.108.33 one Gold group can fold into two mart rows
> (the `absent_measures` column splits the rows that disagree on which measures they carry),
> so the split added one to its unit. No pick changed in production (measured 2026-12-04, 256
> codes and 5.784 code-years): in PEVS, PAM, PPM and COMEX every code has one candidate unit,
> and in UN Comtrade, the one mart whose codes mix units, each mart row is one Gold row.

> **Why the price has its own pair (v1.108.10).** `v` covers every row and `q` only the rows
> in the product's unit, so `v ÷ q` — what Perfil do produto drew until v1.108.10 — divided
> more rows than the quantity covers wherever a year mixes units: the shape CLAUDE.md calls
> *"the two halves of a ratio must cover the same rows"*. Measured on prod 2026-11-23 with the
> readers' own SQL (COMTRADE, export + import, nominal US$):
> - Brazil scope: 15 of 1.401 priced code-years were above 1,5× (38 above 1,1×, 2,11% of the
>   value). Worst, 200919 in 2002: US$ 69.906/t before, US$ 5.649/t now, with 8,08% of the
>   year's value behind it;
> - every reporter: 81 of 1.760 above 1,5× and 227 above 1,1×, holding 7,09% of the value.
>   Worst, 440310 in 2022: US$ 52.514/m³ before (3.158×), US$ 16,63/m³ now, over 0,03% of
>   the value. The three code-years v1.108.8 gave a quantity axis: 440332/2000 7,4×,
>   440333/2001 367×, 440334/2000 315×.
>
> In all 227, most of the excess was value in rows without the product's unit, not rows in it
> without a quantity. Now Perfil do produto and the per-product CSV
> (`preco_implicito_<moeda>`, `parcela_do_valor_no_preco`) divide `vPriced ÷ qPriced`, and a
> year whose `vPriced ÷ v` is below 0,9 (`window.PRICED_SHARE_MIN`, shared with the
> partners' `pricedShare`, §4.2) is named on screen with its share — 36 code-years in
> the Brazil scope, 218 over every reporter. In PEVS, PAM, PPM and COMEX the two forms give
> the same number (0 code-years differ under the nominal, IPCA and IGP-DI columns, measured
> the same day), so there the change is one of construction. The pair reads no column the
> series did not already read: every read processes the same bytes as before.
> The per-product CSV writes an absent quantity as an empty cell (until v1.108.10,
> `(d.q || 0)` wrote 0).
> A present value is not written 0 either (v1.108.38): every number in every CSV keeps at least
> four significant digits (`numeroCsv` in `csvExport.js`): whole units from 1.000 up, decimals
> below, with the comma as the decimal mark the price column always used. `Math.round` wrote
> 0 for PAM's soja in nominal R$, worth R$ 0,003 to R$ 0,15 a year from 1974 to 1982 once the
> old currencies are carried to reais, and wrote its price as 0 through 1988. The quality
> file's share column follows the quality screen (`fmtPctPart`), where a rare tag used to read
> "0,00%".

The snapshot's series are **national**: the marts carry a UF grain and the snapshot sums it
away. Under a UF subset `applyFilters` swaps them for the selected UFs' own series from
`GET /api/product-ts` (§3.6, v1.108.3), so no screen draws this national one under a
geography filter. Until v1.108.3 four perspectives did: Pará's Leite stacked at Brazil's
~R$ 90 bi under a "1 UF" chip, beside a Pará total of R$ 1,6 bi.

Both reads of the series, this national one and the per-UF one, follow the screen's SIDRA
table (`tabela`, the `tb` chip) since v1.108.4. Every other production read of the snapshot
already did. Until then neither passed it. Under "Extração vegetal" the PEVS series summed
BOTH halves of the survey beside a total that read one: R$ 43,00 bi of series under a
R$ 5,87 bi total in 2024, measured on prod 2026-11-19. The `q_mass`/`q_vol` of `overviewTS`
are summed FROM these series (`seam._with_overview_quantities`), so under either half they
were the whole survey's. Without a table (absent or `all`) the read carries no `tabela`
key, and its SQL and cache key are unchanged.

**In COMEX, each code's series gets its zeros in that code's OWN period** (§3.9,
`comexPeriod.censusProductSeries`), in the snapshot and in the per-UF series of
`GET /api/product-ts` alike. In every year of the period with no point, the client adds one:
`v` 0 (`null` in a year the convention values in no row), `q` 0 when the product has a
quantity family, no price halves (0 kg sold has no price), `rows: 0`, `noRow: true` and
`noOperation`. A product line answers for its own code only, so the guard never applies to
it. Reading the basket's period for every line would put zeros in years in which that code
had no row anywhere yet: 1.349 / 1.609 / 1.715 code-years instead of 101 / 361 / 467 (all
flows / export / import, the 19 agrupamento baskets, prod 2026-12-07).

**With no basket, a per-product reading shows only the codes the recorte operated**
(`dataFilters`' `listsOperated`). The census gives every code of the banco a series, and the
totals need them all: a year in which no code has a row is a measured 0, not a gap. A layer, a
chip, a legend entry or a row of a list, though, shows a code only when its series has a point
with a row (no `noRow`), as before the rule. In the window, its points keep their period's
zeros when one of them has a row, and are the empty window otherwise. `allProductTS` is that
set. With a basket nothing changes: a code the researcher chose reads its zero. Measured on
prod 2026-12-12, ES, import, no basket: the Valor e volume stack draws the 39 codes ES
imported (31 in mass, 8 in volume), not the banco's 118.

**The Perfil do produto and the Comparativo entre produtos open on the products with the
largest value at the series' last point, the rule's zero counting** (`window.openingOrder`).
A code whose period outlives the recorte's last row of it has a measured zero there, so the
screen opens on what the recorte operated in the window's last year. Among products tied at
that point (all at zero), the latest point with a row decides (`window.lastRecordedPoint`).
Measured on prod 2026-12-12, ES, import, no basket: `main` opened the Perfil on Milho em grão
(10059010) by its 2016 value, its last year with a row (R$ 41.641.367). The Perfil now opens on
10063021 (R$ 7.683.321 in 2026), and the Comparativo on 10063021, 08011100 (R$ 6.125.703) and
10063029 (R$ 513.889). Milho em grão, at the rule's zero in 2026, comes 9th, the first of the
31 codes that end at zero. A reading of the window's last point (the Perfil's cards, the
Comparativo's magnitude, the Concentração's cross-section) reads that zero too: it is the
code's value in that year.

**What a cross-section leaves out, it names** (`CollapsingNameList`, one list per reason):
- **The Concentração's product half.** It keeps the products above zero at their last point
  in the window. Under the curve it lists the rest:
  - "Efetivo de rebanho", on value: every stock (`measure_kind = 'stock'`, which the snapshot's
    products and the município recorte's rows both carry), with the sentence "O efetivo é um
    estoque, sem valor monetário, e não entra na curva." It is asked first, so a herd never
    lands in "Sem valor nesta convenção" or "Valor zero" (it has no monetary value in any
    convention), and it stays out of the curve whatever value its row carries. On the
    efetivo's own count nothing changes: there the herd IS the curve;
  - "Nenhuma operação registrada": the rule's zero (`noRow`);
  - "Valor zero": a row at zero;
  - "Sem valor nesta convenção": a value the convention cannot give;
  - "Sem registro na janela": no point in the window.

  On a count, the titles speak of the count, not the value. A list names its year when its
  products share one. Otherwise it says "no ano mais recente de cada um na janela". In ES,
  import, no basket (2026-12-12): 8 products above zero and 31 under "Nenhuma operação
  registrada", 23 of them at 2026 and 8 at the last year of their code's period. In PPM,
  Brasil, no basket (2026-12-12): the 8 herds under "Efetivo de rebanho", and the curve's 6
  products and 99,3% in the 3 largest as on `main`. With no basket the KPI counts "de N
  produtos com valor acima de zero" (quantidade or efetivo on a count), never "na cesta".
- **The Visão geral's composition, with a basket.** A product at the rule's zero in the
  composition's year gets a list of its own, "Nenhuma operação registrada em ANO", with the
  Geografia's sentence: "A fonte registra toda operação, e não há operação dele nesse ano. O
  valor é zero, por isso não entra na composição." A UF subset names its place: "na UF
  escolhida" for one UF, "nas UFs escolhidas" for several (`window.naUfEscolhida`). A row the
  source published at zero stays under "Valor zero", whose sentence says the source records it
  at zero; for a year with no row that sentence would be false. Without a basket the
  composition reads only the points with a row, as on `main`. Measured with the client over
  the prod snapshots of 2026-12-12: with a basket of one agrupamento, the rule's zero reaches
  the composition's year (2026) in 9 of the 19 agrupamentos on import (castanha-de-caju:
  08013100), in 1 on export (madeira), and in none over all flows.

**"Na cesta" only where a basket narrows the products** (`applyFilters.basketNarrows`): the
researcher chose a proper, non-empty part of the origin's products, in any banco. `basketActive`
stays the narrower flag the UF grid reads (`hasGeoData && basketNarrows`). UN Comtrade has no UF
grid, so a basket there narrows the products while `basketActive` stays false, and a text keyed
on `basketActive` would drop "na cesta" from a basket that is there. The Concentração's KPI and
every share text of the Perfil do produto read `basketNarrows`. Without a basket, the Perfil's
share divides by the value of every product of the recorte in the year (a stock's, by the
efetivo of every stock of its family), and its texts say so:
- the card "Participação no valor total" over "N produtos com valor acima de zero em ANO" (the
  products the year's total sums; one at zero adds nothing);
- the chart "Participação no valor total · % do valor de todos os produtos", "Participação de X
  no valor total", "% do valor total"; the data sheet "Participação no valor total";
- a stock: "Participação no efetivo" over "N produtos com efetivo acima de zero em ANO", and "%
  do efetivo de todos os rebanhos".

The perspective's description under the page title (`views.js`), the same with a basket or
without, says "evolução da participação no total do recorte". Measured on prod 2026-12-12, no
basket: ES, import, 10063021's card went from "118 produtos na cesta" (the banco's codes: a basket
nobody chose) to "8 produtos com valor acima de zero em 2026 (parcial)", at the same 53,2%; PPM,
Brasil, Leite's from "14 produtos na cesta" to "6 produtos com valor acima de zero em 2025", at
69,9%, and Bovino's from "14 produtos na cesta" to "8 produtos com efetivo acima de zero em 2025",
at 12,0%.

**Every other text that names the basket reads the same flag** (2026-12-12). With no basket the
products on screen are the whole banco's, and a "cesta" there names a choice nobody made:
- the unit-family banner (`UnitFamilyBanner`, on Visão geral, Geografia and Valor e volume) takes
  `comCesta={filtered.basketNarrows}`. With none, its families are the whole banco's
  (`familiesInBasket(null, …)`), the mixed label reads "Famílias de unidades" instead of "Cesta
  mista", and a single family says "Todos os produtos do banco…". No banco is single-family with
  no basket (prod snapshots, 2026-12-12: PEVS 5 mass + 5 volume of 10 products; PAM 12 mass + 2
  count of 14; PPM 10 count + 3 mass + 1 volume of 14; COMEX 63 mass + 55 volume of 118 codes, in
  every flow; UN Comtrade 50 mass + 49 volume of 100, plus 1 of unknown family, which the banner
  drops), so every banco opens on the mixed banner;
- Visão geral's composition sentences: "Nenhum produto[ da cesta] tem valor…", "Os produtos
  selecionados|do banco não têm valor registrado…", the herd-only sentence ("A cesta|O recorte
  só tem efetivo de rebanho…") and the two sub-UF ones;
- the Concentração's count note: "Esta cesta|O recorte não tem valor…";
- Valor e volume's UF sentence ("…já reflete [a cesta e ]as UFs selecionadas") and its stock
  note. That note also needs EVERY selected product to be a stock now (`soEstoque`; `hasStock`,
  SOME stock, still gates the "veja Rebanho" note): beside milk or eggs, which have value, a
  window with no value is the convention's (PPM in € before 1999), and the convention note says
  so. Until 2026-12-12 one herd was enough to blame the herd;
- the CSV column `escopo_produto` of the Geografia and Concentração exports: "cesta selecionada"
  with a basket, "todos os produtos" with none.

A text that holds with a basket or without names the products instead (Sazonalidade: "Ajuste o
período ou os produtos"; Comparativo entre territórios: "os produtos do recorte"), and an
agrupamento of the cross-source views is never a "cesta" (their refusal: "agrupamento … que
mistura famílias de unidade"). Two sweeps impose it: `frontend/src/ui/cestaGuard.test.js` (every
on-screen string of the SPA with the word sits under a condition that holds only with a basket,
read from the syntax tree) and `tests/test_cesta_guard_backend.py` (no server string has it: the
server cannot tell whether a basket narrows the banco).

### 3.4 `ufData` — COMEX + PEVS only (`geo` capability)
`[{ uf, name, region, col, row, value, q_mass, q_vol, q_count_stock, q_count_flow }]`,
grouped by UF. The two count totals are §3.1's: the herd and every other count, never
added.

| field | source |
|---|---|
| `uf` | `state_acronym` |
| `name` | `state_name` |
| `region` | `region` → **abbrev** (see §7): Norte→`N`, Nordeste→`NE`, Centro-Oeste→`CO`, Sudeste→`SE`, Sul→`S` |
| `col`, `row` | **frontend's** `frontend/src/ui/data.js` `UF_DATA` tile-map — NOT in Gold; the BFF copies the grid |
| `value` | `SUM(val_yearfx_usd)` (COMEX) / `SUM(val_real_ipca_brl)` (PEVS) |
| `q_mass` | `SUM(qty_base WHERE family='massa')` (every banco; COMEX's `net_weight_kg` stays in `total_weight_kg`, for the export coefficient) |
| `q_vol` | `SUM(qty_base WHERE family='volume')` |

**A quantity is `null` where the UF has no row of that family**, in `ufData`, `ufYearly`,
the basket cube and the município cube (§3.6) alike, the two count totals included
(`serializers._measure_scaled`; it was `_num`, which made it 0). The BFF cannot tell what that
NULL means, so it never turns it into a number. The client does, once, in the data layer
(`decorate.applyOperationCensus`):
- **a survey (PEVS, PAM, PPM): absent.** A PEVS município that gathers açaí and no timber has
  no volume, which is not a volume of zero; the Geografia lists it under "Sem dado". A year
  with no row at all is a gap in every quantity summed from the grid (`sumStates`,
  `rollupMuniCubeToUf`, the regions), as it is in the value;
- **a banco that records every operation (`recordsEveryOperation` in `bancos.js`, COMEX
  only): zero, inside the period of the codes the grid sums (§3.9).** A UF-year with no row
  inside the period is created by the client (`comexPeriod.censusGrid`): value 0, each family
  0 inside its own period, all named in `noOperation`, with `rows: 0`, `noRow: true` and the
  year's `guardedOrigins`. A UF-year that has rows but none of a family is 0 in that family
  inside the family's period too (measured on prod 2026-12-04, with no basket in 2026: MA, PI,
  DF, SE and PB for volume). Outside its period a family stays `null` (a basket of soja and
  44032000, a timber code with rows until 2016, has no volume from 2017 on); a cell a hidden
  code holds gets no row and stays a gap (`hiddenCells`), and a real row in such a cell keeps
  a family it lacks `null`, never 0, and carries the year's `guardedOrigins` too, so a total
  is decided measure by measure (§3.9). The Geografia lists a created UF
  under "Nenhuma operação registrada em ANO", with the value's sentence ("…não há operação
  dela nesse ano. O valor é zero…"; under a basket, "…nenhuma operação dela nesse ano é de
  produto da cesta…"). `ufData` is the latest year of the census'd `ufYearly`: the server's
  rows plus the created ones, so when the period runs past the last row of the flow, that
  year holds created rows only (cupuaçu, import: 2026, its 27 UFs at 0). The basket cube
  (`/api/geo-yearly`, `producers.basketGridRows`) gets the same census over the basket's codes.
  Without both fields of §3.9 (an older server, or one of the two readers down), the reading
  from before the rule: the families come from every grid together, and a UF-year with no row
  stays a gap;
- a family no row carries stays `null` everywhere: the metric is not offered
  (`geoDimensions`), and the CSV cell is empty.

"A fonte as registra com quantidade zero" is said only of a row the source wrote with 0.

**`ufData` is the banco's LATEST year, whatever the screen's period.** The snapshot request
carries no period. `applyFilters` uses these rows only when the map year is that latest year;
at that year they equal the all-products `ufYearly` grid field by field (measured on PAM, PEVS,
PPM and COMEX, prod 2026-11-27). Any other map year reads one of two grids at that year:
- with no basket, the snapshot's `ufYearly`;
- under a basket, its cube (`GET /api/geo-yearly`, §3.6).

Until v1.108.21, the latest year's rows stood for every map year when no basket was chosen.
PAM over 1990–2000 drew Mato Grosso at R$ 133 bi under "· 2000": that is its 2025 value, against
R$ 3,07 bi in 2000. The same 2025 rows reached the Visão geral, Geografia and Concentração maps
and their CSVs. `frontend/src/ui/ufCoverage.test.jsx` holds the case.

**The one-product UF ranking names its year (v1.108.25).** `GET /api/product-uf` (Perfil do
produto's ranking, Rebanho's map) returns `{ uf: [...], year }`. The rows hold ONE year: the
latest of the requested period with a row for the product under the same filters
(`serving.sql._latest_year_condition`), and `year` is that year (`max(reference_year)` under
the pin, `_pinned_year_select`). It is `null` for an empty read, and absent from a server older
than the field. The screens print it with `window.rotuloDoAno(banco, year)`, which marks a
partial year "(parcial)" and returns `null` when there is no year, and then the card writes no
year at all, never the period. Until v1.108.25 both cards printed the period: bovino over
2015–2024 read "Ranking de UFs criadoras · 2015–2024" above Mato Grosso's 32.853.368 cabeças,
the 2024 herd alone.

> **COMTRADE → do not produce `ufData`** (no Brazilian UF; `geo` absent in `bancos.js`).

### 3.5 `quality` — `[{ id, label, color, count, share }]`
`GROUP BY data_quality_flag`.

- `id` = `data_quality_flag` (see §7 for the exact id set — **not** the brief's
  example `ESTIMATED`/`OUTLIER`).
- `count` = row count; `share` = count ÷ total (Σ ≈ 1).
- `label`, `color` = mapped by the React frontend from `id` (keep the palette in
  the frontend; backend ships only `id`+`count`).

**`qualityByProduct` — `[{ code, tabela, name, rows, <flag id>: share, … }]`**, one entry
per produto (matched on `(code, tabela)`, its identity), ranked by `rows`; banco-wide, like
`quality`. The flag shares divide by `rows`, and since v1.108.5 `rows` itself travels too.
`_shares.productShare` is the selection's share of the banco's ROWS (Σ `rows` of the
selected produtos ÷ Σ `rows`), no longer its share of PRODUCTS, because products are far
from even (prod, 2026-11-23): a COMEX NCM code holds from 1 to 32,549 of the 496,160 rows
the panel reads; PAM's açaí, which starts in 2015, 60,557 beside 257,294 for most crops; the
3 PEVS silvicultura produtos are 3 of 10 but 20.6% of the rows. Σ `rows` equals Σ
`quality[].count`, and every `products` entry finds its `rows` by `(code, tabela)` (checked
in all five bancos, prod 2026-11-23, PPM's two tables included). A payload without `rows`
falls back to the count share. Since v1.108.9 the share only backs the counter's fallback
estimate (below).

**The hero's "Linhas" counter COUNTS (v1.108.9).** It shows `applyFilters.rowsInView`, the
sum of `rows` over the points of `filtered.ts`, the series the screen draws, which is already
cut to the selection: produtos, period and territory. Every read that can feed `ts` carries
the Gold rows behind each of its points:

| `ts` comes from | read | `rows` is |
|---|---|---|
| no UF subset, no basket (or a basket whose UF cube is not in yet) | snapshot `productTS` (§3.3), summed over the selected produtos | `SUM(source_rows)` |
| a UF subset, no basket | snapshot `ufYearly` | `SUM(source_rows)` |
| a basket, with or without a UF subset | `GET /api/geo-yearly` (§3.6) | `SUM(source_rows)` |
| a sub-UF recorte | `POST /api/municipio-yearly` (§3.6) | `count(*)` on Gold |

A mart's `source_rows` is the `count(*)` of the Gold rows it folded, so the sum equals Gold's
`count(*)` under the same visibility gate (`tests/test_source_rows.py` derives the five marts
from the gateway and fails if one stops carrying it). The sum is STRICT (`addCount` in
`dataFilters.js`): one point without a count makes the whole count `null`, never a smaller
number. A value total is lenient on purpose (summing the present ones is the right reading);
a count that skipped a point would be a wrong number, not a partial one. A produto with no
point in a year adds 0: the marts hold only the (produto, year) groups that exist.

Checked against prod Gold `count(*)` on 2026-11-23, counter = Gold in every case:

| recorte | before (estimate) | counted |
|---|---|---|
| PAM, açaí, 1990–2000 (açaí starts in 2015) | 13 mil | 0 |
| PEVS, Pará, 2010–2020: both origins / extração / silvicultura | 14 mil / – / 3 mil | 11,170 / 10,801 / 369 |
| PEVS, Portel + Breves, every year | 497 | 560 |
| COMEX, 44079990, export, 2015–2024, Pará | 402 | 1,716 |
| COMTRADE, the default (Brazil as reporter, export + import) | 2,6 mi | 36,963 |

**What the count follows.** Period, produtos (the basket) and industrialization level (`ni`)
in every banco; the PEVS origin (`tb`) on every read of the table above; UFs and every sub-UF
level down to the município in the IBGE bancos; UFs and flow (`fx`) in COMEX; flow, partners
and reporters in COMTRADE (the national path, whose reporter pin is Brazil by default). **Not
the data-quality selection**, by a decision older than the count (recorded in
`MainScreen.jsx`): no pre-aggregated table carries `data_quality_flag`, so the quality
selection cuts no series, and a counter that followed it would claim a recorte no chart
draws. `_shares.flagShare` stays exposed as a number, never as a multiplier. The estimate
also kept a `valueShare` multiplier, always 1 since `_shares` lost the key in v1.45.0; it is
gone.

**When it cannot count.** `rowsInView` is `null` when a point arrives without `rows` (a
payload from before v1.108.9) or a UF subset meets a snapshot with no UF grid. The counter
then falls back to the old estimate, total × `productShare` × `yearShare` × (`muniShare` ??
`stateShare`), and marks it: "≈ 61 mil", with a tooltip that says it is an estimate. A counted
number carries the exact figure in its tooltip ("60.557 linhas da base analítica neste
recorte."). While the territory is loading (`subUfLoading`, `geoComboPending`) it reads "…",
and after a failure (`subUfLoadError`, `geoComboLoadError`) "—": never the estimate, which
would count whole states (Portel and Breves would read as all of Pará).

**"Anos cobertos" and "UFs cobertas" count PRODUCTION (v1.108.21).** Production means a value
or a quantity above zero. Both counts come from `applyFilters`. The hero and the Visão geral
quality card ("Cobertura geográfica da seleção") show the same `ufsCovered`.

- **`yearsCovered`** — the years of `yearsWithRows` whose point has production.
  - `yearsWithRows` (v1.108.15) is the points of `ts` with `rows > 0`.
  - `yearsCovered` is `null` exactly when `rowsInView` is, and `[]` with no produto selected.
- **`ufsCovered`** — the real UFs with production in some year of the period, read from the grid
  that honours the selection: the basket's cube, the sub-UF cube, or the snapshot's `ufYearly`.
  - Real UFs are the canonical 27; COMEX's `ND` is not one.
  - It is `null` while that grid is on its way (`ufsCoveredLoading`, "…") or after it failed
    (`ufsCoveredLoadError`, "—").
  - `ufsTotal` is its denominator: the banco's real UFs over its whole history, capped at 27.

Rows are not production. PAM and PPM publish a zero row for every município, so every product
of theirs has rows in all 27 UFs (28 of 28 products, prod 2026-11-27). Before v1.108.21 the two
counters used different criteria:
- "UFs cobertas" counted the UFs with a value in the map year;
- "Anos cobertos" counted the years with rows.

So PAM's açaí × RS read "UFs cobertas 0 / 27" beside "Anos cobertos 11 / 52". With no
geographic filter, the years with rows and the years with production coincide for all 156
products of PAM, PEVS, PPM and COMEX (prod 2026-11-27).

### 3.6 Sub-UF geography cascade — `geo-mesh` + município cube (IBGE PEVS/PAM/PPM)
The geography filter descends BELOW UF via three dedicated endpoints (the snapshot stays
UF-grained) — the mesh, the per-(município, year) cube, and the per-product breakdown
WITHIN a município selection (`POST /api/products-by-municipio`, added v1.29.0: the cube
groups by city and sums the produtos away, so it can draw a place's trajectory but never
name what is behind it). Two PARALLEL IBGE divisions sit between UF and município and do **not** nest:
classic **mesorregião → microrregião** and 2017 **região intermediária → imediata**; a
município passes the cascade iff it clears every active facet (intersection).

- **`GET /api/geo-mesh`** → `{ municipios: [{ cityCode, cityName, uf, region, meso, micro,
  intermediaria, imediata }] }`. Each sub-UF level is a `{ code, name }` pair — blank
  `{code:'',name:''}` for a município with no grouping at that level (e.g. a post-2017
  município has no classic meso/micro). The static IBGE mesh (~5570 rows, from
  `dim_geo_municipio`), fetched once + cached; the cascade builds its level option-lists +
  the `cityCode → ancestry` map from it. `{ municipios: [] }` if the dim isn't built.
- **`POST /api/municipio-yearly`** — body `{ cityCodes: [...] }`; `banco` / `codes` /
  `currency` / `correction` in the query string → `{ municipioYearly: [{ year, cityCode,
  uf, value, q_mass, q_vol, q_count_stock, q_count_flow, rows }] }` (`rows`, since v1.108.9:
  the Gold rows behind the cell, a `count(*)` in the same select). The basket + **city-scoped** per-(município,
  year) cube, read straight from Gold (`maximum_bytes_billed`-guarded). **POST, not GET**:
  the resolved city set can be hundreds of codes — too large for a query string (gunicorn's
  ~4 KB request-line limit → 414). A **non-empty `cityCodes` is required** (so the backend
  never scans the full ~146k-row município grid). Same `/1e6`-style scaling as `ufData`
  (§3.4). The client rolls these city rows up to whichever sub-UF level is active.
  `{ municipioYearly: [], priceBase: null }` for a banco with no município grain
  (COMEX/COMTRADE) or a not-built table. `priceBase` (§3.8) is the cube's OWN: it reads
  Gold, not the snapshot's mart, so a build landing between the two requests can date them
  differently — the screen names both rather than borrowing one.
- **Client side of the two município reads (v1.108.1).** `window.geoMeshState()` →
  `{ municipios, loading, loadError }` and `window.municipioYearly(...)` →
  `{ rows, priceBase, loading, loadError }` (`contracts.js` § Município-level loaders).
  `municipios`/`rows` are `null` while the answer is NOT known — pending, or failed after the
  cache's retries — and `[]` only for a measured empty answer, so a screen never reads a
  failed request as "carregando" forever or as "sem dados". `rows` and `priceBase` come from
  the same response by construction (the separate `municipioYearlyPriceBase` accessor is
  gone). `window.geoMesh()` is kept as a bare name lookup (`municipios` or `null`) for code
  that only resolves a city code to its name.
- **`GET /api/products-by-uf`** (`states` required) and **`POST /api/products-by-municipio`**
  (body `{ cityCodes }`) → `{ products: [{ code, name, tabela, measure_kind, value, q_mass,
  q_vol, q_count }], priceBase, available }` — what a place produces, one row per produto,
  `(code, tabela)`, value in currency mi and quantities at the §3.4 magnitudes. Both readers
  group by the code and the table in every banco since v1.108.69, so COMEX's rows carry `ncm`
  (they came with `tabela: null` until then: its reader was the one called without the
  table), and a code in both tables of a banco would be two rows, never one summing both
  halves. The by-UF reader serves PEVS, PAM and
  PPM from their serving marts and COMEX from its export side (PAM and PPM since v1.107.0).
  `measure_kind` is `'stock' | 'flow'` on PPM rows and `null` elsewhere: a herd arrives with
  `value: null` BY NATURE, a flow the convention does not reach with `value: null` too, and only
  this field tells the two apart. Each quantity family is summed apart (`sum(case when family =
  … then qty_base end)`), so `q_mass` / `q_vol` / `q_count` are `null` in every family but the
  product's own (v1.108.26): a product counted in heads has no mass, not a mass of zero. Until
  then the serializer zeroed them (`_num`), and a screen ranking by mass could not name the
  products the source records at zero without naming every product of another unit beside them.
  `GET /api/productivity` follows the same rule for `areaHa` and `prodT` (§ `ProductivityData` in
  `contracts.js`), and since v1.108.40 its `yieldKgHa` divides the production and the area of
  the same mart rows, the ones recording both (`sql._priced_pair`), by UF and nationally. Since
  v1.108.41 the share of the production behind each yield travels with it, `yieldShare` (the
  paired production over the whole production; `null` with no production), on the national
  figure, each series point, the latest year and each UF. Below 0,9
  (`window.PRICED_SHARE_MIN`) the view names the year or the UF whose yield it shows. Exactly 1
  in every point of the 14 crops on prod (all 15.943 year × UF cells, 2026-12-04): the rule
  holds by construction, and no note shows today.
  **`available` is whether the banco has a reader at that grain
  at all** — an empty `products` with `available: false` was never measured (COMTRADE; COMEX by
  município); with `available: true` it is a measured "nothing registered". The producers
  (`productsByUf`, `productsByMunicipio`) add `loading` and `loadError` on top, so a screen never
  reads a pending or failed request as an empty place.
- **The basket's UF cube on the client (v1.108.2).** `window.geoYearly(banco, summary)` — the
  `GET /api/geo-yearly` cube `applyFilters` reads when a basket subset meets the UF grid —
  returns `{ rows, priceBase, loading, loadError }`, in the same three states as the two
  município reads (`contracts.js` § GeoYearlyState; the separate `geoYearlyPriceBase` accessor
  is gone). Until then it returned the bare rows, `null` both in flight and after a failure,
  so a failed cube left `geoComboPending` pending for good ("cruzando produto × UF…" forever).
  `applyFilters` now reports a failure as `basketGeoLoadError`, and as `geoComboLoadError` when
  a UF subset needed the cross; `geoComboPending` is pending-only.
- **The per-product series of a UF subset (v1.108.3).** `GET /api/product-ts` — `banco`,
  `states` (required, comma-separated), `currency` / `correction` and the filter axes
  (`flow`, `customs`, `market`, `tabela`, `niveis`, the country lists) in the query string →
  `{ productTS, priceBase, available }`. `productTS` has the §3.3 shape, summed over the
  selected UFs only, over every year (the client slices the window). It is the snapshot's
  per-product read with ONE more predicate, `state_acronym IN UNNEST(@uf_codes)`, and the
  same filter arguments by construction (`seam._product_ts_filter_kwargs`, pinned by
  `tests/test_product_ts_by_uf.py`): COMEX follows the selected flow, like the hero and the
  UF cube. Since v1.108.4 the production bancos also follow the SIDRA table the total reads
  (`tests/test_series_por_produto_tabela.py`, §3.3). The two reads had agreed with each
  other only because both left the table out, so agreeing proved nothing. **Cost, measured on prod 2026-11-19** (one real run per banco, nominal R$, every
  year): 0,49 MB (PEVS) · 0,92 MB (PAM) · 1,05 MB (PPM) · 6,78 MB (COMEX) processed, each
  billed at BigQuery's 10 MB per-query floor, exactly like the national read beside it.
  `available: false` with an empty `productTS` for COMTRADE, which has no UF. The client side
  is `window.productTSByUf(banco, summary)` → `{ productTS, priceBase, loading, loadError,
  unavailable }` (`contracts.js` § ProductTSByUfState). `applyFilters` uses it for
  `productTS`, `allProductTS` and `topProducts` whenever a UF subset is selected, and
  reports its state as `productUfRequested` / `productUfLoading` / `productUfLoadError` /
  `productUfUnavailable` and its month as `productPriceBase`:
  - *loading* and *failed* leave the three EMPTY — the national series under the UF chip is
    the defect itself — and every screen that reads them says which (`window.seriesPorUf`,
    `window.SeriesPorUfNote`); the CSV is refused with `carregando-series-uf` /
    `falha-series-uf`;
  - *unavailable* (no reader for the banco) keeps the NATIONAL series, and the screens say
    plainly that the numbers per product are Brazil's;
  - *resolved* is a measurement: `{}` means the UFs record none of the banco's products.
  Both series files carry an `abrangencia_geografica` column, since a file has no chip beside
  it: the per-product one (Perfil do produto, Comparativo entre produtos) and, since v1.108.38,
  the aggregate one (Visão geral, Valor e volume). One rule writes it for both (`abrangenciaDe`
  in `csvExport.js`):
  - In UN COMTRADE, whose series are a reporter's, the column names the reporter from the
    resolver behind the chip row (`window.axisScopeChips(...).reporter`). That is the label
    ("Brasil", "Mundo (N)" with N the size of the reporter universe, one country's name), or
    the countries' names when the label only counts them ("2 países", from
    `chipFmt.countryNames`).
  - Under a sub-UF recorte the aggregate series is the recorte's (summed from the município
    cube), and the column names it in the words of the grid files' `recorte_geografico`. The
    per-product series go no finer than a whole UF, and their file refuses a recorte
    (`recorte-nao-se-aplica`, below).
  - Under a UF subset the column holds the UF acronyms when the series is theirs
    (`applyFilters.tsFromGrid` for the aggregate, `!productUfUnavailable` per product).
    Otherwise it says "Brasil (este banco não tem séries por UF)".
  - Anything else is "Brasil".

  Until v1.108.38 the per-product file read only the UF filter and said "Brasil" under every
  reporter. The aggregate file had no such column at all, while holding the world's series
  under every reporter and the UFs' under a UF subset. The same version closed the files'
  other unnamed axes. One list in `csvExport.js` (`eixosDaLinha`) ends every row of the series,
  grid and territory files, in this order, before `correcao_monetaria`:
  - `tabela_sidra`, in PEVS. It has ONE definition in every file: the half, or the halves, that
    the row's numbers come from.
    - A row of the per-product file is one product, so the cell names that product's own
      half, whatever the filter: "Extração vegetal (nativa)" or "Silvicultura (plantada)", the
      filter's labels. Under both halves madeira em tora, lenha and carvão vegetal appear twice
      a year under one name (3435/3457, 3434/3456, 3433/3455). Besides the code, this column is
      what tells those two rows apart.
    - A row of the files that sum products (the aggregate series, the grid files, the
      territory comparison) sums what the filter chose, so the cell names the filter: one half,
      or "ambas as metades".
    - A product whose half the payload does not carry gets the chosen half, or an empty cell
      under both. The file does not guess a half.
  - `nivel_industrializacao`, in every banco with products: one level's label, several joined
    by " + ", or "todos os níveis". It says the filter in every file, the per-product one
    included: the products list carries no level, and a level never makes two rows share a
    name;
  - `fluxo`, in COMEX and UN COMTRADE: "Exportação", "Importação" or "Todos os fluxos", from
    the resolver behind the chip row;
  - `parceiro`, in UN COMTRADE: "Todos (N)", one country, or the countries' names where the
    chip says "2 de N", from the same resolver.

  Before v1.108.38 the grid and territory files carried the first two and the series files
  did not, though the server narrows the series reads by both, as it narrows the grid reads
  (`routes._with_filter_axes`). The quality file takes none of the four, because the server
  reads quality for the whole banco, whatever the half, level, flow, partner or reporter.
  `recorte_geografico` is the long form of the recorte (`geoDrill.recorteTerritorial`,
  v1.108.39), which the "Recorte territorial ativo" card and the citation also state. It names
  every facet: one level as a list ("Marajó e Metropolitana de Belém (PA)", since a município is
  in ONE of them), levels joined by " · " ("Nordeste Paraense · Belém (PA)", since it must be in
  each). Then come the municípios the numbers cover, each with its UF as
  `territoryCompare.labelOf` writes it ("Marajó (PA) · Breves (PA)"), joined as one level's
  facets are ("Breves (PA) e Melgaço (PA)"): the citation is prose. Those are the
  intersection the município cube is read by (`window.municipiosDoRecorte`, in
  `dataFilters.js`), inside the chosen UFs: a hand-edited link that pairs the Marajó with Belém
  covers none and says "Marajó (PA) · 0 municípios". The chip and the map popup state the short
  form of the same recorte, which counts ("Marajó (PA) · 1 município", "1 UF · 2 municípios",
  "3 recortes (PA)"). Until v1.108.38 a selection of municípios alone was written "sem recorte
  sub-UF" over those municípios' numbers. Until v1.108.39 three facets or more were written
  "3 recortes (PA)", a município outside the facets was named though no number covered it, and
  the municípios were joined by commas ("Ananindeua (PA), Breves (PA)").
- **What a sub-UF recorte can and cannot narrow (v1.108.2).** `applyFilters.subUfRequested` is
  true whenever a sub-UF recorte is ASKED for — loading, failed or resolved. Three rules hang
  on it:
  - *The recorte's products.* `window.recorteProducts(filtered, summary, banco, conv)`
    (`frontend/src/ui/recorteProducts.js`) answers what the chosen municípios produce: one
    `POST /api/products-by-municipio` for the latest year of the selected period with a row in
    the município cube, over the cities with a row that year. `null` without a recorte; the
    recorte's own `loading`/`loadError` while it resolves; `products: []` only when measured.
    Visão geral's composition and Concentração's product half read it instead of the national
    per-product series.
  - *Series that exist only nationally, or only by whole UF* (`productTS` — by whole UF since
    v1.108.3 —, the herd by species, PAM's area and yield): Perfil do produto, Comparativo
    entre produtos, Rebanho, Produtividade and Valor × Volume's per-product compositions cannot
    narrow to municípios in ANY state.
    They keep their numbers and say so (`window.recorteNaoSeAplica`), or withhold the chart
    (Valor × Volume), and their CSV is refused with `recorte-nao-se-aplica` — waiting would not
    help, so `carregando-recorte` would promise a file that never comes.
  - *Row counts.* Under a resolved recorte "Linhas" COUNTS (v1.108.9, §3.5): the município
    cube's `rows` survive the rollup to (UF, year) (`rollupMuniCubeToUf`), so Portel and Breves
    read 560, Gold's own `count(*)`. Until then `_shares.muniShare` (the municípios in scope
    over the whole mesh) sized an estimate — 497 for the same two — and it now backs only the
    fallback for a payload without `rows`. While the recorte loads the counter shows "…", after
    a failure "—", in every case: never the estimate, and never a count of the UF grid.
- **A recorte on a banco without the município grain (v1.108.39).** The geography filter is
  shared, so a sub-UF recorte survives a banco switch (the link keeps `me=`/`mn=`).
  - *UF grain (MDIC COMEX, `geoLevelFor` = `'uf'`).* The município cube answers `[]` by
    construction, and the grid stays EMPTY: the whole state would answer another question
    under the recorte's name. `applyFilters.recorteSemMunicipio` is then true, and the
    "Recorte territorial ativo" card says why there are no values, where it described a sum of
    municípios. It is true only when the registry SAYS the grain is the UF: a banco the
    registry does not know gets no such sentence. Geografia's trail names the facet from the
    mesh `applyFilters` resolved the recorte with, since the view itself reads the mesh only at
    município scope ("Brasil › Pará › 1502" until v1.108.39).
  - *No UF grid at all (UN COMTRADE).* The recorte narrows nothing and the series stays the
    national one, so `recorte`/`recorteFormas` are `null` there, as `subUfLoadError` already
    was: nothing may name a recorte over national numbers. Nor may it shrink the hero's
    "Seleção ativa": `rowsInView` and `yearsCovered` count the national series with the recorte
    as without it (a UF filter narrows nothing there either), and `_shares.muniShare` is `null`.
    Until v1.108.39 the recorte stopped the count, and the estimate that stood in multiplied the
    total by the recorte's share of the mesh ("Linhas ≈ 458 de 2,6 mi · Anos cobertos —"
    beside "37 mil · 26 / 26" without the recorte). Before a snapshot lands every banco looks
    gridless (`hasGeoData` is false); no product is known yet then, so the count is 0 either
    way, and the município cube's early read is untouched (the gate sits on the count, not on
    `subUfActive`).

### 3.7 `valueGap` — the periods the active convention cannot value (every banco)
`{ years, partial, months, valuedRange, share: null }` or `null`.

Since v1.80.0 every banco carries it, not only COMEX. The annual bancos (IBGE PEVS/PAM/PPM,
COMTRADE) deflate by the MEAN of the year's monthly indices (v1.103.0; December's before)
and only when the index covers all twelve months, so where the index series does not reach, a
whole year has no corrected value — measured on the serving marts 2026-09-13: **PAM and PPM
have no R$ · IPCA in 1974–1979** (the first index offered for R$; the dashboard opens on
Nominal since v1.88.0), no IGP-M in 1974–1989 (1974–1988 until v1.102.0); PEVS has no IGP-M
in 1986–1989; all three have no € sem correção before 1999. They are read by `gateway.fetch_annual_value_gap` from their annual
mart; a row only counts when it has a value in the banco's own currency (`val_yearfx_brl`,
or `val_yearfx_usd` for COMTRADE), so PPM's herd — valueless in every convention — is not a
gap. `valuedRange` (first and last year with value) lets the note say WHY: a hole at the
START is an index series that begins later ("A série do IPCA não alcança esses anos"), one
at the END an index not ingested yet. COMEX (below) is read month by month.

`coveredBy` (v1.81.0) lists the OTHER corrections, in the same currency, that value every
whole year of the gap — asked of the data (`seam._value_gap_alternatives` fetches their gaps
only when the active convention has one; `serializers._covering` keeps a correction only if
each year has valued rows and no valueless one). PAM/PPM in R$ · IPCA get `["IGP-DI"]` once
the inflation is ingested from `BCB_START_YEAR=1974`, and the note adds "IGP-DI alcança
esses anos". `[]` when none — before that backfill IGP-DI has the same hole, so nothing is
offered. Annual bancos with a corrected convention only.

The COMEX snapshot readers all sit on annual marts, whose build SUMs the months — and a
SUM swallows the month a convention cannot value. Two such holes exist: the **latest
month before its deflator index is ingested** (measured 2026-09-13: all 2.275 rows of
2026-08 without IPCA/IGP-DI; IGP-M was already in) and **€ sem correção before 1999**.
Until v1.79.0 the corrected 2026 total covered Jan–Jul under a "2026" label while the
nominal one covered through August, on every COMEX screen but the three trade views.

- Read by `gateway.fetch_comex_value_gap_by_month` from the MONTHLY mart, unfiltered: Gold
  joins the deflator and the FX by year + month, so a missing index nulls EVERY row of its
  month — exact for any product/UF/flow the browser selects.
- `partial` = years with some valued month; `months` names their missing ones
  (`{"2026": [8]}`) so the note says "parte do comércio de 2026 (agosto)", never "2026".
- No `share`: it depends on the client-side selection.
- The screens cut it to the selected period (`window.windowValueGap`) and MUST name it;
  `MainScreen` renders one `ValueGapNote` under the conventions strip for every COMEX
  view except the three trade views, which carry their own (with the share — §4).

### 3.8 `priceBase` — the month a corrected value is at (every value payload, v1.105.0)
`{ column, month: 'YYYY-MM', fxDate: 'YYYY-MM-DD' | null }` or `null`.

A deflated value is not "in today's money": it is at the prices of ONE month, the latest
month of its index when Gold was built, and that month moves with every build that ingests
a new one (the 2026-11-17 build moved every IPCA value from September's prices to October's,
+0,14%). So the base travels WITH the data:

- Gold stamps it on every row — `{ipca,igpm,igpdi,cpi,hicp}_base_month` (the first day of
  the latest month of EACH index: they follow different publisher calendars) and
  `fx_{usd,eur}_base_date` (the single PTAX day a cross column converts at). The marts carry
  them as `max()`; `assert_price_base_single_valued` fails the build if one ever holds two.
- Each reader that sums a corrected column reads it back with `max()` in the SAME select
  (`serving.sql._price_base_select`), opted in with `with_price_base=True`. `price_base.take`
  reads it off the frame and DROPS the two columns, so nothing downstream ever meets them.
- `column` names the value column the base dates, so the screen can refuse to borrow a base
  for a different convention (`window.priceBaseFor`). It is `null` on the bare-frame
  payloads (`products`, `municipioYearly`), whose serializer never learns the column — the
  base still belongs to the request's own convention.
- `fxDate` is set only for a cross column (a Brazilian index under US$ or €). An
  own-currency column converts at each period's rate and has no single day.

`null` means unknown, never a guess: a nominal or quantity column (no month to name), an
empty frame, two distinct months in one frame, or a mart that predates v1.105.0 — the app and
the marts deploy in parallel, so the reader asks the table schema first (free metadata) and
fails closed. The screen then prints the honest fallback, "a preços do mês mais recente do
índice". Where the payload carries its own `valueLabel` (snapshot, §4.1–§4.3) the server
already appended " · a preços de outubro de 2026" — or that fallback — as its LAST clause.

What a price base is NOT: an interest rate. Deflating changes the unit of measure; it adds no
return and is not the present value of finance.

**Which payloads carry one.** Every request of its own that sums a corrected column: the
snapshot (from its overview read), flows, partners, the monthly profile, the cross series,
the município cube, the two product rankings (by UF and by município) and the UF cube
(`geo-yearly` → `{ ufYearly, priceBase }`). Not the one-product UF ranking of Perfil do
produto (`/api/product-uf`), a single card read from the same mart as the snapshot.

**What can still disagree, and for how long.** The server caches each READ for 10 minutes,
per instance (`CACHE_DEFAULT_TIMEOUT`). Only a build that ingests a new index month moves the
base, and for up to 10 minutes after it two reads can sit on either side of it. Between
separate requests the screen sees it and says so: `window.PriceBaseSkewNote` compares the
snapshot with the cubes `applyFilters` reads (in `MainScreen`) and with a perspective's own
reads (Perfil do território, Geografia, Comparação de territórios), and the CSV names no month
when they differ. Inside ONE payload it cannot: the snapshot is assembled from several cached
reads (overview, per-product series, per-UF rows), and only the overview's base is stamped.
The difference is one month of the index while it lasts.

### 3.9 `codePeriods` + `hiddenCells` — COMEX's single zero rule (decided 2026-12-07)
COMEX registers every operation, so a missing row is a measured zero: nothing was exported or
imported. It is one only while the code exists, and only where no hidden code operated. The
`mdic_comex` snapshot carries the two halves of the rule; no other banco carries either.

- `codePeriods` = `{ [ncm_code]: [first, last] }`: the first and the last year each code the
  snapshot sums has a row in `serving_comex_annual`, in either flow and from any origin
  (`sql.comex_code_periods` → `gateway.fetch_comex_code_periods`; 2,29 MB processed on
  2026-12-07, the 10 MiB billing minimum). Any flow and any origin prove the code existed, so
  the period does not move when the researcher switches the flow.
- `hiddenCells` = `{ [agrupamento_id]: { codes, hidden, export: [[year, origin]…], import:
  […] } }`: for each agrupamento with a code the visibility gate hides, its visible codes
  (`codes`), its hidden ones (`hidden`) and, per flow, the (year, origin) cells where a hidden
  code has a row; `''` holds the hidden codes with no agrupamento, and origin `''` a row with
  no state (`sql.comex_hidden_cells` → `gateway.fetch_comex_hidden_cells`). A hidden code is
  one Gold carries and the annual mart does not: the set the mart excluded WHEN IT WAS BUILT,
  not the gate's live state, so an un-hide keeps the guard until the next build brings the
  rows back. It is a direct Gold read, so it carries its own `maximum_bytes_billed`, 128 MiB
  (`gateway.COMEX_HIDDEN_CELLS_MAX_BYTES`; on 2026-12-07 its job processed 16,37 MB and billed
  30 MiB, the 10 MiB minimum of each of its three tables, for 430 cells of three hidden
  codes). An empty `{}` is valid: nothing hidden.

**The rule** has one implementation per language, held to the same answers by a parity test
over one fixture (`webapi/comex_period.py` ↔ `frontend/src/data/comexPeriod.js`,
`tests/fixtures/comex_period_parity.json`):
- the period of a series is the UNION of the periods of the codes it sums: a basket's series,
  every code of the basket (no basket: every code of `codePeriods`); a product line, its own
  code; a quantity family, the codes of the series measured in it. Each code proves its own
  existence, so the years between two disjoint code periods stay a gap;
- inside the period a cell with no row is 0, named in `noOperation`: a UF-year, a national
  year, a month (§4.3), and a family a row does not carry, inside that family's own period.
  Outside it, the missing row is absent;
- still absent inside the period: a row the convention cannot value (€ before 1999, §3.7), a
  year the convention values in no row (the created value is `null` there, the quantities 0),
  the months the source has not published in the latest year (§4.3), a guarded cell, and, in
  a guarded cell, a family its real row does not carry;
- **the guard**: a (year, origin) cell where a hidden code of an agrupamento the series touches
  has a row stays a gap. The gate took that operation out of every number, and a 0 there would
  deny an operation the source registered: 44029000 ("outro carvão vegetal", hidden) is 95,3%
  of carvão vegetal's export value from 2007 to 2025 (US$ 49,29 mi of 51,74 mi, measured on
  2026-12-11) and all of it from 2008 to 2017. A series touches
  an agrupamento when it sums one of its codes; with no code filter it touches every one, `''`
  included. The guard is decided **measure by measure**: a TOTAL over several origins is a gap
  in a measure when no point it sums carries that measure as a real one (every point of it is
  a created 0, or null) and a guarded origin of that year is among those it covers
  (`comexPeriod.guardedZeroTotal(rows, covers, field)`; a region covers all its UFs). In a
  basket that mixes families, a real row of one family no longer makes the other one 0: the
  basket of carvão vegetal and 44032000 read 0 t of mass in Brazil's exports from 2009 to 2016,
  when only 44029000 shipped carvão and 44032000 had volume rows. A measure with a real point
  sums as before, and so does the value of a year with a real row. A product line is never
  guarded, and the Sazonalidade guards each month with no visible row of a guarded year
  (§4.3);
- the origins that are not UFs (MN, ND, RE, ZN) count for the period and in the sums, but get
  no created row: they are not places;
- **both or neither.** The snapshot sends both fields or none (`comex_period.load` is `None`
  when either reader fails; an empty read is valid), and the client applies the rule only with
  both (`comexRule`); each server view does the same, reading the rule once and the series
  under it (`seam_base._xyear_census(..., rule=)`). Without them COMEX reads as before the
  rule, with no new zero: a period without its guard would write the very zeros the guard
  exists to stop.

**Where it applies.** In the client: the snapshot's grids (§3.4) and series (§3.2, §3.3), the
basket cube, the per-UF product series, Comparação de territórios (a place with no row in a
year of the period reads 0, and the view says why) and the Geografia (its map year is the
latest year with a value, row or rule zero). In the BFF: the Sazonalidade (§4.3), Valor
agregado, the export coefficient, market share and the trade mirror (all through the annual
series of `seam_base._xyear_census`), and the Cruzamento entre fontes (§5).

**Conservative limits, on purpose.**
- The end of the period is the code's last row, not its revocation, which the base does not
  carry (no NCM validity dates). A code still in force that stopped trading is a gap after its
  last row, never an extra zero.
- A basket of only the VISIBLE codes of an agrupamento with a hidden one (only 44021000, say)
  is guarded all the same: a true zero of that code shows as a gap in the basket's series,
  while its product line, never guarded, shows the zero.
- The guard holds every family, not only the hidden code's own: `hiddenCells` names the
  (year, origin) cells, not the family of the code that holds them. Carrying the family would
  change the field's shape, the parity fixture and the grid's created rows (a guarded cell
  would need created rows in the other families). So a true zero of a family the hidden code
  does not measure shows as a gap in a guarded cell too.
- Each read is cached for 10 minutes per instance (§3.8): for that long after a build that adds
  a code's first row or a hidden cell, two reads can disagree on a period or a guard.

---

## 4. Generic adapters (brief §3)

### 4.1 `flowData` → Sankey origin→destination
`{ preview, unit, valueLabel, priceBase, originLabel, destLabel, nodes, links, total,
routeCount, topOrigin, topDest, sumRange }`.
- COMEX: origin = `state_acronym` (UF), dest = `country_name` — exports only.
- COMTRADE: origin = `reporter_name`, dest = `partner_name`.
- value = `SUM(<value column>)`, the column `currency` + `correction` resolve through
  `seam.effective_value_column` — the same rule as §4.2. Until v1.77.0 it was fixed at
  `val_yearfx_usd`, so the Sankey was nominal US$ under any convention.
- `unit` = symbol of the column ACTUALLY summed (a US$ × IGP-M request falls back to R$);
  `valueLabel` = the convention as the view prints it.
- `node.value` = Σ of the links touching it (pre-summed), in **`unit` mi**.
- `valueGap` = `{ years, share }` or `null` — same meaning as in §4.2. A link with no value
  in the convention (traded only in those years) is not drawn: it lies wholly inside the
  gap the view names.
- `total` = Σ of EVERY route's value in **`unit` mi** (`null` when none has one), and
  `routeCount` = how many routes have a value — both computed BEFORE the diagram's cut to
  the 40 largest. Until v1.105.0 the "Fluxo total" card summed only the drawn routes.
- `topOrigin` / `topDest` = `{ label, value }` of the origin and destination with the largest
  total over EVERY route (`unit` mi), or `null`. The largest NODE sums only the drawn routes:
  on 2026-11-17 the "Maior origem" card read Mato Grosso US$ 292,7 bi against US$ 373,9 bi
  over all 3.063 routes (COMEX exports, US$ · CPI).
- `sumRange` = `[first, last]` year actually summed, or `null` (v1.105.0): a multi-year sum
  must say its period. The years the convention cannot value are `valueGap`'s, not these.
- `priceBase` = §3.8, and `valueLabel` already ends with it.

### 4.2 `partnerData` → partner ranking
`{ preview, flowLabel, unit, valueLabel, priceBase, sumRange, partners: [{ name, exp, imp,
value, weight, price, pricedShare }], belowFloor: [...] }`.

The ranking DIMENSION is chosen server-side (`/api/partners?metric=value|weight|price` →
`rank_by`), because the row order IS the top-N cut: the SQL has no `LIMIT` and the
serializer's `head(max_rows)` does the cutting, so re-sorting a value-ranked page in the
client would drop the niche high-price buyer the price ranking exists to find.

The VALUATION follows the conventions strip: `currency` + `correction` (default R$ · Nominal
since v1.88.0, same as `/snapshot`) resolve the summed column through
`seam.effective_value_column`, and
every monetary measure — exp, imp, value, the priced share and the price numerator — reads
that ONE column. Until v1.77.0 the endpoint took neither and always summed nominal US$
while the strip claimed "IPCA"; a historical ranking is where that hurts most, because the
oldest flows get the largest correction and the order itself can change.

- `unit` = symbol of the column ACTUALLY summed (R$ / US$ / €) — not of the request: a
  combo the mart lacks (US$ × IGP-M) falls back to R$, and the unit follows it.
- `valueLabel` = the convention as the view prints it, e.g. "Valor real (CPI · inflação dos
  EUA) — US$ · FOB … · a preços de outubro de 2026" — the price base (§3.8) is always the
  LAST clause, after the FOB/CIF note.
- `priceBase` = §3.8. `sumRange` = `[first, last]` year actually summed, or `null` — the
  ranking is a multi-year sum, and a sum must say its period (v1.105.0).
- `valueGap` = `{ years, partial, share }` or `null`: the years inside the window the
  convention cannot value, which of them are missing only IN PART (`partial`), and the share
  of the window's trade — measured in the declared US$, which never goes missing — they
  leave out of the sum. A partial year is the latest COMEX month before its deflator index
  is ingested (Gold deflates month by month; measured 2026-09-13, every August 2026 row had
  no `val_real_ipca_*`): the view says "parte do comércio de 2026", never "2026". For
  COMEX the coverage comes from the MONTHLY mart (`gateway.fetch_comex_value_gap`, same
  filters): the annual mart's build SUMs the months, so a month without a deflator vanishes
  inside a non-null year total — measured at the annual grain the gap was 0,2% of Acre ×
  castanha, at the monthly grain 2,05%. COMTRADE's Gold is annual, so its own frame sees it. € sem correção only exists from 1999
  and COMEX starts in 1997: a SUM skips the NULL in silence, so a "1997–2026" euro total
  was a 1999–2026 total (v1.78.0). Computed over the whole window, before the top-N cut.
  The view MUST name it. A partner traded only in those years gets `value: null`, never 0,
  and the price divides value by the weight of the SAME rows (both halves conditioned).
- `name` = `country_name` (COMEX) / `partner_name` (COMTRADE).
- `exp` = `SUM(<value column> WHERE flow='export')`, `imp` = import; `value` = exp+imp,
  all in **`unit` mi**. `weight` = net weight in **mil t**.
- `price` = **`unit`/kg**, `null` when the partner has no weight (never 0 — see §2).
- `pricedShare` (0–1, nullable) = how much of that partner's trade BACKS the price. The
  price divides only the value of rows that HAVE a weight, because the two halves of a
  ratio must cover the same rows: COMTRADE publishes 79.528 rows (3,87% of the mart,
  measured 2026-09-07) with a value and no net weight, and dividing the WHOLE value by
  the weight of part of it inflated the number (Guam ranked 6th at US$ 1,251/kg and
  belongs 41st at US$ 0,567). Below **0,9** the view names the partner — a value computed
  over a subset must say which. COMEX is immune by DATA (zero rows without weight), not
  by construction.
- `belowFloor` = partners the materiality floor set aside BEFORE the top-N cut, non-empty
  only for `metric=price` (100 t + 0,001% of the window's weight; a ratio over a tiny base
  is not a measurement — the old top was Lesoto with 1 kg). The view MUST name them; the
  additive rankings need no floor and get an empty list.
- **Self-trade is excluded server-side**: the row where the partner is the declaring
  country itself is returned merchandise, not a market. COMEX has a country code for it
  (105, ISO BRA); COMTRADE simply has `reporter = partner`.
- COMTRADE: **World is already excluded** in Silver (no `partner_code='0'`), so the
  ranking is clean — no extra filter needed.

### 4.3 `monthlyData` → seasonality (**COMEX only**)
COMEX Gold has `reference_month`. Build `matrix[year][1..12]`, `monthlyAvg[12]`,
`series[{ym,y,m,v}]` from `SUM(<value column>)` by (year, month), in **`unit` mi**.
- The column follows the conventions strip like §4.1/§4.2: `unit` = symbol of the column
  actually summed, `valueLabel` = the convention on screen, `priceBase` = §3.8 (COMEX
  deflates month by month, but every month is brought to the prices of the same base month).
- `valueGap` = `{ years, share }` or `null` (§4.2). A month whose rows exist but the
  convention cannot value (€ sem correção before 1999) is `null` in `matrix` and out of
  `monthlyAvg`. Until v1.78.0 it was `0`, and the fake zeros pulled every monthly average
  down.
- **The single zero rule of COMEX** (§3.9; `seam._monthly_census` →
  `serializers._monthly_under_census`), over the codes the profile sums, the selected UFs
  (every origin with none) and the flow:
  - inside the period, a month with no row is `0` and ENTERS `monthlyAvg`. Until this rule it
    was drawn as `0` and left out of the average, which every month with nothing traded pulled
    up;
  - a year of the period with no row at all is a row of zeros in both matrices;
  - in a year the convention values in no month of the banco (€ before 1999) every value is
    `null`, a gap of the convention, in the months with rows and in those without: a 0 there
    would be a value the convention cannot give, and it would enter `monthlyAvg`. The weight
    follows the rule as in any other year;
  - the months after the published ones in the latest year (`fetch_comex_months_per_year`;
    on 2026-12-11, 11 of 2026) are `null` in both matrices and out of the averages. They were
    drawn as `0`;
  - **the guard**: in a year in which a hidden code holds a cell of the selected UFs in the
    flow, a month with no visible row is `null` in both matrices and out of the averages, like
    a month not yet published. The hidden cells are annual and cannot say in which months the
    hidden code operated, and a 0 would deny the operation in every one of them. A month with a
    visible row keeps its value, as a year with a visible row does in the annual series, and a
    guarded year with no visible row at all is not drawn;
  - `guardedYears` lists the guarded years in which the guard ACTED: a year not drawn, and a
    year with a published month with no visible row. A guarded year whose every published month
    has a visible row changes nothing on screen and is not listed: with no basket and no UF
    chosen, that is every guarded year of COMEX, in every flow (measured on prod 2026-12-12);
    in carvão vegetal, with every UF, the export lists 2007–2018 (2008–2017 not drawn) and the
    import 2007–2022 and 2024 (2011–2013 and 2021 not drawn);
  - `zeroRule: true` says the payload follows the rule, and the view says, under the heat map,
    that an empty month is one the source has not published and a month with no operation is 0
    and enters the average, "exceto nos anos com código oculto" when `guardedYears` is not
    empty. A note then names those years ("Código oculto em ANOS: …"), says the panel does not
    sum the operations of the codes the Curadoria hid ("que a Curadoria ocultou", the Cadastro de
    produtos' own word since v1.108.76) and that a 0 would deny them, and which of the years are
    out of the heat map. With a basket it speaks of "códigos do agrupamento de um produto da
    cesta"; with none (no `codes` sent), of "códigos".

  When either reader of the rule fails, or the published months cannot be read, or (in any
  convention but the declared US$) the years the column values no month of the banco cannot be
  read, the payload is the one from before it (no `zeroRule`): a month with no row is drawn as
  `0` and left out of `monthlyAvg`.
- The mart only carries the full currency matrix since v1.77.0, and a merge deploys the
  app and rebuilds the marts IN PARALLEL (on 2026-09-09 the app was live 3m32s before the
  mart). So while `serving_comex_seasonality` lacks the requested column, the seam serves
  the nominal US$ it always had and `valueLabel` says so — instead of the query failing
  for everyone on the default BRL·IPCA. The schema check is table metadata (free), cached
  at the mart TTL.
> COMTRADE is annual → never call this for `un_comtrade` (Sazonalidade = "Não se aplica").

---

## 5. Cross-source metrics (brief §4)

`crossSeries(banco, metric, {y0,y1,states})` → annual `points:[{y,v}]` in the **DISPLAY_UNIT
magnitude**.

The SPA asks only for the pairs the series picker offers. A link's `?xs=` is checked
against the registry by strict membership (`window.crossRefProblem`, v1.108.36; never
`bancoById`/`metricById`, which resolve an unknown banco to IBGE PEVS), and the view drops
a banco whose maturity says it has no data once that maturity loads. Until then nothing is
refused on a guess, so such a pair is still asked for once (13 s on a cold production cache,
measured 2026-12-04). `/api/cross/series` answers 200 `null` to a pair it does not serve.

| metric.id | source | formula (per year, in scope) | DISPLAY_UNIT |
|---|---|---|---|
| `ibge_pevs:prod_value` | serving_pevs_annual | `SUM(val_real_ipca_brl WHERE tabela='289')` ÷1e9 | `R$ bi` |
| `ibge_pevs:prod_mass` | serving_pevs_annual | `SUM(qty_native WHERE tabela='289' AND family='massa')` ÷1e3 | `mil t` |
| `ibge_pevs:prod_volume` | serving_pevs_annual | `SUM(qty_native WHERE tabela='289' AND family='volume')` ÷1e6 | `mi m³` |
| `ibge_pevs:silv_value` | serving_pevs_annual | `SUM(val_real_ipca_brl WHERE tabela='291')` ÷1e9 | `R$ bi` |
| `ibge_pevs:silv_mass` | serving_pevs_annual | `SUM(qty_native WHERE tabela='291' AND family='massa')` ÷1e3 | `mil t` |
| `ibge_pevs:silv_volume` | serving_pevs_annual | `SUM(qty_native WHERE tabela='291' AND family='volume')` ÷1e6 | `mi m³` |
| `mdic_comex:exp_value` | gold_comex_flows | `SUM(val_real_cpi_usd WHERE flow='export')` ÷1e9 | `US$ bi` |
| `mdic_comex:imp_value` | gold_comex_flows | import, `val_real_cpi_usd` ÷1e9 | `US$ bi` |
| `mdic_comex:exp_weight` | gold_comex_flows | `SUM(net_weight_kg WHERE flow='export')` ÷1e6 | `mil t` |
| `mdic_comex:exp_price` | serving_comex_annual | `SUM(val_real_cpi_usd)` ÷ `SUM(net_weight_kg)` over the export rows with BOTH (one condition, `sql.cross_price_annual`) | `US$/kg` |
| `un_comtrade:exp_value` | gold_comtrade_flows | `SUM(val_real_cpi_usd WHERE flow='export')` ÷1e9 | `US$ bi` |
| `un_comtrade:imp_value` | gold_comtrade_flows | import, `val_real_cpi_usd` ÷1e9 | `US$ bi` |
| `un_comtrade:world_exp` | gold_comtrade_flows | **see below**, `val_real_cpi_usd` | `US$ bi` |

**Every money series of the Cruzamento is corrected, by its own currency's index**
(v1.108.44; decided 2026-12-05). The Cruzamento compares YEARS, and a value in the money of
each year compares two currencies, so the PEVS value is read in R$ corrected by the IPCA
(since v1.106.0) and the trade values and the export price in US$ corrected by the US CPI-U
(`val_real_cpi_usd`, at `cpi_base_month`, no PTAX day) — never a Brazilian index printed in
dollars (`val_real_ipca_usd` measures Brazilian purchasing power at the latest exchange rate).
Until v1.108.44 the trade was read in declared dollars. The column comes from ONE place,
`seam_cross._CROSS_CORRECTED_COLUMN`; `gateway.fetch_cross_series(value_column=…)` reads it
(money by money only: a weight read as money, or money as a weight, is refused). The other
cross views keep the metric's own declared column (`seam_base._xyear`, the gateway's default):
market share, the trade mirror and the export coefficient compare within one year, where the
inflation cancels, and Preço: porteira vs. FOB and Valor agregado keep the declared US$/kg
(`seam_base._export_price_halves`).

**The COMEX series of the Cruzamento follow the single zero rule** (§3.9,
`seam_cross._comex_zero_points`). The Cruzamento reads the whole banco, so the period is every
code's; a year of the window inside it with no row among the selected UFs is a point at 0,
unless a hidden code holds a cell of them in the metric's flow. Nationally every year has
rows, so only a UF recorte gets such points (prod 2026-12-07, the whole window: 3 in the export
series, AP 1997, DF 1998 and PB 2000; 105 in the import one; AL 2008 is guarded). The export
price gets none: 0 kg sold has no price. A money series also skips a year in which its
corrected column (`val_real_cpi_usd`) values no row of COMEX, as the Sazonalidade does
(`seam_base._comex_years_without_value`): the country's point is a gap there, and a 0 beside it
would be a value the convention cannot give. That happens while a new year's only published
months wait for their CPI-U; the weight series is 0 there all the same. When those years
cannot be read, the money series gets no zero, as when a reader of the rule fails. A series
whose window holds only such zeros moves from "Sem dados na janela" to "Nenhum ano acima de
zero na janela" (AP, export, a window of 1997 alone).

**`world_exp` (world total exports)** — the World partner (`W00`) is dropped in
Silver, so the world total is **derived by summing over all reporters**:
```sql
SELECT reference_year, SUM(val_yearfx_usd)/1e9 AS world_exp_usd_bi
FROM gold.gold_comtrade_flows
WHERE flow = 'export'          -- (filter cmd to the commodity for market share)
GROUP BY reference_year
```
This is the denominator for `cross_market_share` (Brazil ÷ world), in declared dollars; the
Cruzamento's `world_exp` series sums `val_real_cpi_usd` the same way.

**The cross-source prices divide the value and the quantity of the SAME rows** (v1.108.13).
`exp_price` and the two prices of Preço: porteira vs. FOB (`priceSpread`) are value ÷
quantity per year, and until v1.108.11 each half was a sum over its own rows: `exp_price`
and the FOB price divided the `exp_value` series by the `exp_weight` series, and the
farm-gate price divided the production value by the native quantity of PEVS + PAM. A row
with a value and no quantity entered the numerator alone. Now both halves come from one
condition (`sql._priced_pair`: the row has the quantity AND the value): the COMEX side reads
`sql.cross_price_annual` (`total_value`, `priced_value`, `priced_qty` per year), and the
farm-gate side reads the mass track of the per-product series (`priced_value_mass`,
`priced_qty_mass`, §3.3), summed over PEVS and PAM before the division. With the data of
2026-11-23 no published number moves: no COMEX row has a value without a weight, and no
IBGE row a value without a quantity — the halves agreed by data, and now agree by
construction (`tests/test_cross_prices_same_rows.py` runs the real SQL with an unpaired row).

The share of the value behind each price travels with it, nullable (null when the year has
no price, or no value to divide): `exp_price` points are `{y, v, pricedShare}`, and each
`priceSpread.series` point carries `fobPricedShare` and `gatePricedShare`. Below 0,9
(`window.PRICED_SHARE_MIN`, shared with §3.3 and the partners' `pricedShare`, §4.2) Preço:
porteira vs. FOB names the year and the side, and its KPI says "apoiado em X% do valor".
Cruzamento entre fontes reads `exp_price`'s `pricedShare` too (v1.108.36): each plotted
point below 0,9 is named under the chart, by year and share, in the note "Preço apoiado em
parte do valor" (e.g. `2023 (61,0%)`), and the price in the first or last year of the
metrics table carries "apoiado em X% do valor". A null share (no price that year, or a
payload from before v1.108.13) is never read as low (`window.pricedShareLow`).

**The price per industrialization level (Valor agregado) reads the same pair** (v1.108.40):
one `sql.cross_price_annual` read per level, the read behind the FOB price, instead of the
`exp_value` and `exp_weight` series divided apart. `byLevelPrice[<level>]` points are
`{y, v, pricedShare}`, with `v` null in a year with no shipment of the level: the pivot read
that year as US$ 0/kg until then, a fall of the price line to the floor in 4.172 level-years of
the scopes the screen offers (measured 2026-12-04). The value and the weight of that year stay
0 in `byLevel` / `byLevelWeight`, a measured zero, because COMEX records every export; the
weight (`w`, `totalW` and `byLevelWeight`'s `v`) is null only when the level's shipments carry
no weight at all. `premium` is null with fewer than two priced levels. Below 0,9 the view
names the level and the year whose price stands on part of the value, as Preço: porteira vs.
FOB does.

**Valor agregado's years follow the single zero rule of COMEX** (§3.9,
`seam_attribute_engineering._value_added_zero_years`): a year inside the period of the
classified codes, with no export of any level among the scope's UFs and no hidden code holding
a cell of them in the export flow, is a point with every level at 0 (`levels: {}`, `totalV` 0,
`totalW` 0). `premium` and `predominant` read the latest year WITH exports, which the card
names ("… do valor em AAAA"); nothing exported has neither, and before the rule the latest
point was the latest year with exports anyway.

**A UF's FOB price needs a base of exports** (v1.108.40). On a UF scope, Preço: porteira vs.
FOB keeps a year's FOB price only if the UF exported at least 100 t of the agrupamento that
year, OR at least 0,1% of the weight Brazil exported of it (`seam_cross._FOB_PRICE_FLOOR` ↔
`window.PRICE_SPREAD_FLOOR`, parity in `tests/test_price_spread_floor_parity.py`; the weight is
the one behind the price, the shipments with a value and a weight). A year that fails both
leaves the series and comes back in `priceSpread.belowFloor: [{y, weightKg, share}]`, which the
view names ("Fora da comparação por peso exportado"). The national scope never has one: Brazil
is all of its own exports. The measurement behind the two numbers is next to the constant.

**The export coefficient divides by a complete production, or refuses and names what it
lacks** (v1.108.41). `GET /api/cross/export-coef` divides the weight exported (COMEX) by the
mass produced, PEVS + PAM. The production is read per COMPONENT, one `(code, table)` of the
agrupamento (the product identity): one memoized `gateway.fetch_production_by_uf_yearly` read
per component over its whole history, with no UF scope, so every scope shares it and what is
summed and what is checked for completeness are the same rows.
- A survey with NO code in the agrupamento has no component and lacks nothing (carvão vegetal
  has no PAM half). A code with no row in any table is a component missing in every year.
- A year is complete when every component has a quantity in it: nationally in some UF (the
  survey's national figure), in a recorte in every selected UF. An incomplete year is a `null`
  point of `timeseries` and comes back in `incompleteYears: [{y, missing: [tabela]}]`; in
  "Brasil" it also stays out of the cumulative figures (a recorte takes the country's window,
  and there the UF's row is refused instead: below). `missing` carries table ids (`'289'`,
  `'291'`, `'5457'`; `'pevs'`/`'pam'` for a code with no row anywhere), and the view writes the
  names.
- `window: {y0, y1}` is the span of the cumulative figures (by UF, national, composition,
  ranking). It ends at the last complete year of the country's series and walks back while
  every calendar year is complete, years without exports included; `null` when no year is
  complete. Every UF recorte has the same one.
- `byUf`: a UF missing a component in a year of the window is refused: `production`,
  `productionExtractive`, `productionCrop`, `productionByTable` and `coefPct` are `null`,
  `exportV` stays, and
  `missing: [{tabela, years}]` says what and when. A COMEX origin that is no UF (`ND` and the
  like) has `production: null` and no `missing`. A missing (UF, year) is an absence, never a
  zero: SIDRA's `-` is a Gold row with 0.0 and its `...` is no row, and every missing (UF, year)
  inside the window of the 12 mass agrupamentos is `...` at SIDRA itself (measured 2026-12-04:
  RJ 2013–2015 and DF 1997–2016 in the 289, 115 carvão vegetal cells of 11 UFs in the 291). On
  prod that refuses 17 UF × agrupamento pairs, 13 of them in carvão vegetal.
- The one exception is `coefPct` (decided 2026-12-05): a refused UF that exported NOTHING in the
  window has `coefPct: 0`, since zero over any production is zero; its production and halves stay
  `null`, and `missing` still names what lacks. Two conditions keep that 0 exact
  (`seam_cross._export_coef_by_uf`): the export weight is a measurement (a NULL weight at the
  source is an unknown, and the UF stays refused), and the quantity IBGE did publish for the UF
  over the window, a lower bound of its production (`_uf_known_mass`), is above zero (at zero the
  ratio may be 0 ÷ 0). Measured on prod 2026-12-05: 12 of the 13 carvão vegetal UFs, the smallest
  published part RO's 8,069 mil t, and no export row of the window without a weight. A refused UF
  that exported something (RJ in carvão vegetal, 0,28 t; DF and RJ in the two castanhas) keeps
  `coefPct: null`.
- `national.production` sums what the survey published in each year of the window, the
  published components of a refused UF included (1,89% of carvão vegetal's production).
  `national.ufs` counts the UFs it sums with production above zero, refused ones included.
- The view names every refused year ("Anos fora do coeficiente") and UF ("Fora do coeficiente
  por UF", one list per table, years as ranges by `window.faixasAnosBR`), paints a refused UF
  neutral on the map and leaves it out of the ranking and the composition. A UF at `coefPct: 0`
  joins a list of its own ("Coeficiente 0% por UF", with a rule of its own: the "the coefficient
  would come out larger" of the other list is not true of it), keeps "0" on its tile, and leaves
  the ranking and the composition all the same, which need its production. Which list a UF joins
  is the server's `coefPct`, never its `exportV`. The ranking's floor weighs each UF against
  the country's production over the window (`countryProduction`, `materialityFloor`'s `base`;
  in a UF recorte too since 2026-12-05, below), not against the rows that kept a
  coefficient. Below the floor a UF at `coefPct: 0` keeps "0" on its tile as well (the floor is
  for a non-zero ratio over a small base), and the floor note says so; "—" is left for what is no
  measurement, 0 ÷ 0 and a non-zero ratio below the floor.
- **Every UF recorte takes the country's years and window** (decided 2026-12-05, in two steps;
  `seam_cross._export_coef_recorte`, one path for every recorte, of one UF or several). A
  scope's series used to have only the years it exported, and its window ended inside them. A
  recorte that exported nothing came back empty (`timeseries: []`, `byUf: []`, `national: {}`)
  while "Brasil" showed its UFs at 0%: 62 of the 324 UF recortes of the 12 mass agrupamentos on
  prod (2026-12-05). One that exported in part of the years left the others out of its
  cumulative figure, which then disagreed with the UF's row on the map: 159 of the other 262
  (milho in PB, 44.25% over 2019 alone against the map's 1.04%).
  - The years are the country's (`_serie_do_pais` → `_SeriePais`, which "Brasil" uses too):
    under the single zero rule of COMEX (§3.9, decided 2026-12-07), the agrupamento's COMEX
    period, from the first to the last year some code of it has a customs row, in either flow.
    Before and after it the country has no customs row: a missing code, not a zero, out of the
    series and of the cumulative figures (açaí's period starts in 2018). Inside it, a year with
    no national export is a 0% point over a production above zero, listed in "Brasil"'s
    `noOperationYears` too. In the 12 agrupamentos with a coefficient the period's years are the
    years with exports (prod, 2026-12-07), so no national number moved. The exception is a year
    a hidden code holds: it stays out of the series, and the cumulative figure keeps counting it
    at 0, as before the rule (carvão vegetal, 2008–2017, all of it exported under the hidden
    44029000). Those years are named, in `hiddenCodeYears` (below).
    Without the rule (one of its readers down) the years are those in which the country exported
    some code of the agrupamento, and "Brasil" has no `noOperationYears` (the serializer sends
    `[]`).
  - Inside them, a year in which the recorte has no export row is a measured zero (the source
    registers every operation) and a point like any other, inside the recorte's own span or
    before or after it, listed in `noOperationYears`, unless a hidden code of the agrupamento
    holds a cell of the recorte's UFs that year: then the marts lost an operation the source
    registered, and the year is a `null` point (the guard), listed in `hiddenCodeYears` instead
    of `noOperationYears`. Each year follows the
    one rule of the rows, `_coeficiente`: 0% over a production above zero; a `null` point over a
    complete production of zero (0 ÷ 0); refused and named in `incompleteYears` where the
    production is incomplete in the recorte, unless nothing was exported over a published part
    above zero (then 0%). A year whose rows all lack a weight is an unknown, a `null` point out
    of `noOperationYears`; none on prod (the census of the COMEX export rows of the 12
    agrupamentos, 80,694 rows in 9,420 UF × year × NCM groups, has no NULL weight). A national
    point in which the country exported nothing is refused in the recorte too.
  - `window` is the country's, and `byUf` gives each UF of the recorte the row it has in
    "Brasil": the cumulative figures filter "Brasil"'s read of the exports by UF (`_acumulado`,
    `_exportacao_por_uf`) instead of reading the recorte's own. `national` sums those rows, the
    exports over the productions of the recorte's UFs, and is refused like a row: `production`
    and its halves are `null` when one of its UFs lacks a component in the window, and
    `coefPct` follows `_coeficiente` (0 when they exported nothing over a published part above
    zero, `null` otherwise).
  - The view says it for every UF recorte (`AnosDoPais`): "A série e o acumulado cobrem os anos
    em que o país exportou algum código do agrupamento, de 1997 a 2025: o coeficiente desta UF é
    o mesmo que ela tem no recorte Brasil." ("cada UF do recorte tem aqui o mesmo coeficiente que
    no recorte Brasil" with several UFs), and adds, with no production over the window, that
    there is no coefficient. The years with no operation take the phrase the COMEX views use
    for a year with no row (`AnosSemOperacao`): "Nenhuma operação registrada em 1997–2018 e
    2020–2025: nesses anos esta UF não exportou nenhum código do agrupamento, e a exportação é
    zero. Zero dividido por uma produção acima de zero é zero: o coeficiente desses anos é 0%.",
    with the 0 ÷ 0 gaps named apart. A refused year of a recorte is never "out of the
    cumulative" (the window is the country's, and the UF's row names it), and with no operation
    its reason is the 0 ÷ 0, not "larger than it is". A refused production reads "—" on the KPI
    with "incompleta · falta uma das quantidades", and the "Coeficiente 0% por UF" list does not
    close with the country's sum, no figure of a recorte.
  - Reads: those of "Brasil" (the national series, the exports by UF over the window, the
    production per component: the same SQL and cache keys) and the recorte's own series, which
    it always read. The read of the exports by UF scoped to the recorte, which 320 of the 384
    recortes made, is gone. Measured on milho with the real readers (2026-12-05): after
    "Brasil" in the same instance a recorte goes from 2 queries (21.0 MB billed uncached) to 1
    (10.5 MB, its own series), PB and the nine UFs of the Nordeste alike; as the instance's
    first request, from 3 to 4 (31.5 → 41.9 MB), the fourth being the country's series by
    "Brasil"'s key, which "Brasil" then finds in the cache.
  - Measured over 396 payloads (Brasil, the 27 UFs and the 5 regions × 12 agrupamentos),
    replayed with the code of d3d7f0f and with this one from one census of the COMEX rows and
    the real production readers: "Brasil" identical byte for byte; each of the 324 UF recortes
    equal to its UF's row in "Brasil" (window, years, `byUf`, and `national` to float rounding:
    5.6e-17 in the coefficient, 2.8e-14 in the production); each of the 60 region recortes with
    "Brasil"'s window and rows, 52 with the cumulative figure the sum of the exports over the
    sum of the productions and 8 refused (a UF incomplete in the window, with exports). The 62
    that exported nothing come out as in the first step (53 at 0%, 9 without a coefficient, the
    9 UFs the map shows with "—"). Of the 262 that exported, 221 change: 964 years inside their
    own span and 2,622 before or after it join the series, and 159 cumulative coefficients
    change. 153 fall (new ÷ old from 0.001 to 0.9993, median 0.70: 24 below 0.1, 40 from 0.1
    to 0.5, 57 from 0.5 to 0.9 and 32 above 0.9); carvão vegetal in RJ is refused, as on the
    map (0.01% before); and 5 get a coefficient from the production the country's window gives
    them (castanha-de-caju in ES and RO, castanha-do-pará in MG, soja in RN, tangerina in MA).
    The 3,267 points that had a value keep it.
- **`countryProduction` and `exportsWithoutProductionYears`**, in every scope (decided
  2026-12-05, after the recorte took the country's window). No new read: the country's
  production comes from the components already in memory.
  - `countryProduction` is the country's production over `window` (mil t,
    `seam_cross._producao_na_janela`): "Brasil"'s `national.production` to the last bit, `null`
    with no window. The ranking's floor weighs each UF against it, in a recorte too, as the map
    does. Weighed against the recorte's own production, a lone UF is all of it and always
    passed, so the KPI published the coefficient the map leaves out: castanha-do-pará in MG,
    825.58% over 5 t, 0.0005% of the country's 936.1 mil t. Now a non-zero `national.coefPct`
    below the floor reads "—" on the KPI ("produção pequena demais para a fração representar a
    UF", or "o recorte"), and the floor note names the dropped UFs against "da produção do
    país". `materialityFloor` gains `allowEmpty`, set only in a UF recorte with the field: the
    fallback that keeps every row when all of them drop is what let the lone UF through. The
    fallback stays in "Brasil" and with a server before the field, where the view weighs against
    the scope's own production as before. A 0% stays 0% below the floor.
  - `exportsWithoutProductionYears` lists the years of the series in which the scope exported
    over a complete production of zero: x ÷ 0 is no coefficient, a `null` point that was a
    silent gap. The view names them (`AnosExportacaoSemProducao`): "Exportação sem produção em
    2017–2025: nesses anos esta UF exportou algum código do agrupamento, mas a produção que o
    IBGE publicou para ela é zero. Exportação dividida por produção zero não é coeficiente:
    esses anos ficam como lacuna no gráfico." An export is a registered operation with a known
    weight, 0 kg included (4 of the 367 UF-years weigh 0 kg); a year whose rows all lack a
    weight stays an unknown, out of the list. `[]` where there is none.
  - Measured over the same 396 payloads, replayed with the code of f7d5be4 and with this one:
    every field that existed is identical in all 396, from the same reads (22 queries, all from
    BigQuery's cache); `countryProduction` equals "Brasil"'s `national.production` in all 396;
    the floor turns 18 KPIs from a number into "—" (17 UF recortes and açaí in the
    Centro-Oeste) and keeps the 6 at 0%; none of the 538 UF rows weighed inside the recortes
    gets a verdict other than its "Brasil" one. `exportsWithoutProductionYears` holds 367 years
    in 52 UF recortes, 98 in 6 region recortes and none in "Brasil", equal in all 396 to the
    list derived from the census of the COMEX rows. With it every `null` point of every series
    has its note: refused (`incompleteYears`), no operation (`noOperationYears`) or exports
    without production. The single zero rule of COMEX adds a fourth, the year a hidden code
    holds (`hiddenCodeYears`, below).
  - Not covered: the floor is the cumulative figure's and the ranking's, not each year's. 5 of
    the 18 floored recortes still plot yearly points above 100% (20 points; soja in AM, 3,375.74%
    in 2013).
- **`hiddenCodeYears` and `countryHiddenCodeYears`**, in every scope (decided 2026-12-07, with
  the single zero rule of COMEX, §3.9; `comex_period.guarded_gap_years`). They are the years the
  guard alone keeps from a zero: inside the period, with no export row of the scope, and with a
  cell (year, origin) of a hidden code of the agrupamento among the scope's origins (in
  "Brasil", any origin).
  - `hiddenCodeYears` is the scope's own list, inside the span of its series. In "Brasil" those
    years are out of the series (above). In a UF recorte they are `null` points of it, which
    until the rule were 0% points listed in `noOperationYears`. A guarded year whose production
    is also incomplete in the recorte is in `incompleteYears` too: both are true.
  - `countryHiddenCodeYears` is the country's list, in every scope; in "Brasil" it equals
    `hiddenCodeYears`. A recorte draws over the country's years, and those are years the
    country's series skips.
  - Both are `[]` without the rule (one of its readers down) and from a server before the fields
    (the serializer's default).
  - The view names them. Under the chart, `AnosComCodigoIndisponivel`: "Exportação só em código
    oculto em 2018–2025: nesses anos esta UF só exportou códigos do agrupamento que a Curadoria
    ocultou, e o painel não soma essas operações. Um zero as negaria: esses anos ficam como
    lacuna no gráfico." ("o país só exportou" in "Brasil", "as UFs do recorte só exportaram"
    with several UFs). In every UF recorte `AnosDoPais` adds: "Em 2008–2017 o país só exportou
    códigos do agrupamento que a Curadoria ocultou, e esses anos ficam fora da série." Until
    v1.108.76 both said "código indisponível" and "marcou como indisponíveis", a second name for
    the gate the Cadastro de produtos calls "Oculto".
  - Measured on prod (2026-12-07) through the route of both trees:
    - "Brasil": carvão vegetal 2008–2017, `[]` in the other 18 agrupamentos, no other field moving;
    - the UF recortes: 62 points of carvão vegetal go from 0% to `null`, in 15 of the 27 (AL and
      AM 8, AP 7, PE 6, RJ and SC 5, CE, ES and MS 4, MG and RS 3, BA 2, GO, PA and PR 1), all in
      2018–2025 but ES's 2007. AM's 2020–2025 also join `incompleteYears` (no silvicultura
      production);
    - the region recortes: 7 (Norte 2018, also in `incompleteYears`; Sul 2018; Centro-Oeste
      2018–2021 and 2024).
    The census of the hidden cells gives the same points in the same 15 UFs, and none in the
    other 9. The hidden codes of arroz and lenha always operate beside a visible export of the
    same UF, so they guard no year.
- `sideTables: {pevs: [tabela], pam: [tabela]}` lists the tables in which each survey has a
  production code of the agrupamento, from the same components; an empty list is no half there.
  The view names every half from it: the composition's series, title and legend, the map's
  caption, the KPI's "só …" and the tables in `missing`, with the names of the registry of the
  SIDRA table names (`window.SIDRA_TABLES`, `frontend/src/ui/sidraTables.js`; before v1.108.84
  the PEVS names came from `window.TABELA_OPTIONS.ibge_pevs` and the PAM's, "lavoura
  plantada", lived in the view). On prod
  (2026-12-05) carvão vegetal is `{pevs: ['289', '291'], pam: []}`, castanha-do-pará
  `{pevs: ['289'], pam: []}`, açaí and castanha-de-caju `{pevs: ['289'], pam: ['5457']}`, and the
  8 PAM-only agrupamentos `{pevs: [], pam: ['5457']}`. Until then the view named the PEVS half
  "extração nativa" for every agrupamento, drew it for the PAM-only ones, and their KPI read
  "extração 0,0".
- `productionByTable: {tabela: mil t}` (v1.108.53), in `national` and in each `byUf` row, splits
  the same production by SIDRA table, from the same components and with no read of its own. Its
  keys are the tables of `sideTables`, and it is `null` exactly where the halves are (a refused
  UF or recorte, a COMEX origin that is no UF). A survey of one table sums there the terms of its
  half in the same order, so the two are the same float: the PAM, and the PEVS of every mass
  agrupamento but carvão vegetal. The composition draws one slice per table from it, and its
  title and the KPI's sub count tables, while its legend and the map's caption still count
  surveys. On prod (2026-12-07) carvão vegetal's 165.307,4 mil t of 1997–2025 are 36.793,9 of
  extração (289) and 128.513,5 of silvicultura (291), until then one series; AP's silvicultura is
  a zero in every year (SIDRA `-`), a measured 0 the view writes as 0. Without the field (a
  server before it) the view draws the halves.
- Until v1.108.41 a year summed `mass_extractive.get(y, 0.0) + mass_crop.get(y, 0.0)`, and a UF
  without a row produced "zero" (`_uf_mass`): a survey or a table that had not published shrank
  the denominator and inflated the coefficient.

**Each PEVS metric is ONE half of the survey** (v1.106.0): `prod_*` is native-forest
extraction (SIDRA 289) and `silv_*` is planted-forest silviculture (SIDRA 291). The
registry's `tabela` is pinned on EVERY read behind the series, and a PEVS metric that
declares none is refused by the seam (`seam_cross._pevs_tabela`), never defaulted. A
default is exactly what failed before: until v1.106.0 the three `prod_*` series summed
both halves under an extraction label, and `prod_value` served R$ 47.7 bi for 2024,
7.3× the extraction value. `tests/test_cross_pevs_tabela_guard.py` sweeps every read
behind every PEVS cross series and checks that the SPA and backend registries agree.
The two value series carry a `priceBase` (IPCA); the four quantity series carry none.

**What each series' value IS: `valueColumn`** (v1.108.42). The Cruzamento does not follow
the convention strip: the BFF fixes each series' convention (the table above), and every
payload names the column it summed — `val_real_ipca_brl` for the two PEVS value series,
`val_real_cpi_usd` for the trade values and the export price (`val_yearfx_usd` until
v1.108.44), `null` for a quantity. The legend, the chip's hint and the citation write their
phrase from it (`window.correcaoDaSerie`: "corrigido pelo IPCA, a preços de outubro de 2026" /
"corrigido pelo CPI, a preços de outubro de 2026"; "valores nominais" for a series served in
declared money, which no Cruzamento series is since v1.108.44), and the high-inflation note
appears beside a series corrected by a Brazilian index whose first value on screen is 1994 or
before (the PEVS value; the CPI is not a high-inflation index). `priceBase` alone could not
say it: `null` is both a nominal series and a corrected one served by tables without the base
columns. Until v1.108.42 the citation wrote the GLOBAL convention over both ("BRL · Nominal"
over a series corrected by the IPCA).
`tests/test_webapi_seam.py::test_cross_series_value_column_is_the_column_its_reader_sums`
drives every pair through its reader down to the SQL builder and checks that the field is
the column summed, not a second copy of it.

**A year whose declared trade has no corrected value is named: `valueGap`** (v1.108.44). Gold
leaves a COMEX month's `val_real_cpi_usd` NULL until the US CPI-U of that month is ingested,
and nothing makes the index arrive first (the IPCA came after its COMEX month in five of the
six months from May to October 2026, `macros/absent_measures.sql`). The year's corrected sum
would skip that month in silence. So a corrected trade read also sums the declared coverage
pair (`total_usd`, `unvalued_usd`: `sum(val_yearfx_usd)` and its part with no corrected
value, `sql._declared_coverage_select`, exact at the annual marts because `absent_measures` is
in their grain), and the payload carries `valueGap: {years, partial, shares, valuedRange}`:
the years with declared US$ and no corrected value, those of them with a corrected value for
the rest of the year, the share of each year's declared US$ left out (keyed by the year as a
string — each year is a point of the series), and the first and last year with a corrected
value. `null` when no year lacks anything (none did, measured 2026-12-05 on both trade marts)
and for the PEVS and the quantities. `window.SeriesValueGapNote` names it under the chart, per
series: the share, the reason when the facts settle it ("O CPI desse período ainda não entrou
na base"), and what it does to the point — a value sums only the rest, a price stands on the
rest only, a whole year has no point. The export price's month with no CPI is in neither half
of the price (`sql._priced_pair` conditions both on the corrected value).

**A read on its way is not an answer: `loading`** (v1.108.42). While `/api/cross/series` is
in flight, or a failure is being retried, `crossSeries` returns a shell with `loading:
true`, no unit and no points; the view says "Lendo as séries…" and reads nothing off it.
The BFF answers 200 `null` for a banco with no served span, so a settled `null` is an
answer, and `resource.isPending(key)` is what tells the two apart.

**The selection, UF included, is one reading** (v1.108.42). `crossState.uf` (`''` = Brasil)
is part of the selection: each series is asked for with `states=[uf]` (a COMTRADE series
ignores it, and the screen says so), the link carries it as `?xu=` (only a UF of
`window.UF_DATA`, the picker's own list), and the citation names it. Until then it was the
view's own state, and a Cruzamento of one UF was cited and shared as national.
`window.crossReading(crossState)` computes what the view draws — the pairs it can draw, the
window in effect, the UF and one `crossSeries` per pair — and the citation calls it with the
same arguments, so it reads the same cached responses and describes the series on screen:
"Recorte" is the window (with "(parcial)"), "Território" the UF, and "Convenções métricas"
each series' unit and phrase.

> `crossSeries.preview` **derives from the source banks' maturity** — true if any
> source lacks real data (`MATURITY[b.maturity].hasData` is false), not a hardcoded
> literal (see §9). Flip the real builder and the source's `maturity` together so a
> synthetic series never reads as real.

---

## 6. Product crosswalk (brief §6) — `gold_produto_agrupamento`

The keystone for every cross-source join (export coefficient, market share, price
spread, trade mirror, harvest→shipment lag). Resolved table, grain `(source, code, tabela)`:
the product identity of every banco since v1.47.0, guarded by the
`unique_combination_of_columns` in `dbt/models/gold/_gold.yml`. A code is an identity only
together with its table: a join on `(source, code)` alone could fan a code out over two tables
of a banco and double a sum.

| column | meaning |
|---|---|
| `agrupamento_id` | stable slug: `castanha_do_para`, `carvao_vegetal`, `soja` |
| `agrupamento_nome` | display name |
| `source` | `pevs` \| `pam` \| `ppm` \| `comex` \| `comtrade` (PAM and PPM since v1.24.18) |
| `code` | exact code in that source (SIDRA product code / NCM8 / HS6) |
| `tabela` | the table the code is in: `289` (native extraction) or `291` (silviculture) for `pevs`, `5457` for `pam`, `3939` (herds) or `74` (animal products) for `ppm`; `ncm` and `hs`, ids the project chose, for `comex` and `comtrade` |

Measured in prod on 2026-12-05 (the columns by `bq show --schema`, the values by one read-only
`group by source`): 259 rows, all with a table. `comex` has 121 rows over 19 agrupamentos,
`comtrade` 100 over 17, `pam` 14 over 14, `ppm` 14 over 14 and `pevs` 10 over 6, with codes in
both the 289 and the 291. No code repeats across the tables of a banco today; the grain allows
it.

**Usage** — join each fact's product code, and its table, to get a comparable agrupamento:
```sql
SELECT x.agrupamento_id, SUM(c.val_yearfx_usd) AS comex_exp_usd
FROM gold.gold_comex_flows c
JOIN gold.gold_produto_agrupamento x
  ON x.source = 'comex' AND x.code = c.ncm_code AND x.tabela = c.tabela
WHERE c.flow='export'
GROUP BY x.agrupamento_id
```
A product code matching no agrupamento is simply absent from the crosswalk →
**"não vinculado"** (graceful), never an error. Register a new produto by its exact
source code via the **"Cadastro de produtos"** admin view (writes to `research_inputs`
→ `core/dim_produto_catalog` → `gold_produto_agrupamento`) when the product scope grows.

Verified (2023): the crosswalk links castanha and roundwood across all three
sources, so e.g. the export coefficient (COMEX exports ÷ PEVS production) and the
trade mirror (COMEX vs COMTRADE Brazil) compute on a common agrupamento.
Today the export coefficient divides by the PEVS + PAM production (since v1.58.0), read per
(code, table) of the agrupamento since v1.108.41 (§5).

---

## 7. Vocabulary the BFF must reconcile

### 7.1 Physical-unit `family` — Gold is Portuguese
Gold emits `family` in pt. Map to the frontend `UNIT_FAMILIES` ids (`frontend/src/ui/data.js`).
Proposed mapping (confirm the right-hand ids against the registry; if they differ
it is a one-line BFF map, never a Gold change):

| Gold `family` | base_unit | → `UNIT_FAMILIES` id |
|---|---|---|
| `massa` | t | `mass` |
| `volume` | m³ | `volume` |
| `energia` | MWh | `energy` |
| `contagem` | un | `count` |
| `area` | ha | `area` |
| `desconhecida` | (NULL) | `unknown` |

> Rule (brief §2.1): the backend **always carries** `family` — the frontend never
> guesses the dimension. `net_weight_kg` is a parallel always-massa measure; never
> `SUM(qty_base)` across families (GROUP BY `family`).

### 7.2 `data_quality_flag` — exact id set
The flags the macro emits (the frontend color map must cover **these**). The last four
(the implied-price tiers) are emitted only when the dbt var `enable_quality_outliers` is
`true` (on in prod):

| id | meaning | tables |
|---|---|---|
| `OK` | has quantity + value, and the detector EXAMINED the row and found the implied price plausible | all |
| `MISSING_VALUE` | quantity but no monetary value | all |
| `MISSING_QUANTITY` | value but no quantity (0 rows today: IBGE absences blank the whole cell and are dropped; trade marks the missing weight) | PEVS, PAM, PPM, COMTRADE (legacy flag) |
| `MISSING_WEIGHT` | value but no net weight — the detector prices trade per kilo (COMTRADE since v1.90.0: 79.536 rows, 92% chapter 44) | COMEX, COMTRADE |
| `INCOMPLETE` | neither | all |
| `OUTLIER_VALUE` / `OUTLIER_QUANTITY` | high-magnitude but price-consistent — a valid large value | all (gated) |
| `PROBLEMATIC_VALUE` / `PROBLEMATIC_QUANTITY` | implied price >100× or <1/100× the product median ⇒ likely typo | all (gated) |
| `INFERRED_QUANTITY` / `INFERRED_VALUE` | **reserved** auto-fill tiers (accepted-but-absent) — plumbed through `contracts.js` / `_gold.yml` but always 0 today; no Gold CASE emits them yet | all (gated) |
| `ISOLATED_SPIKE` | a value in ONE year (none the year before or after) that makes its state's series jump — the price detector cannot see it (v1.92.0, `macros/isolated_spike.sql`) | PEVS, PAM, PPM (gated) |
| `UNSCORED` | the detector had **no basis to examine** the row: value/qty non-positive (a measured zero — SIDRA's `-`, or a COMEX weight of 0), small by both measures (value and quantity × median price below the materiality floor), fewer than `quality_min_obs` rows for the product, or (PPM herd) a stock that has no price to score at all. (Until v1.90.0 also "value absent": PAM/PPM 1974–1979, before the IPCA the IBGE detector scored on; it scores on IGP-DI now.) **Not a defect** — until v1.49.0 these fell into `OK` and were indistinguishable from rows actually cleared (PAM: only 33,6% of `OK` had been scored). Display it as "Não avaliada", never as damage | all (gated) |

### 7.3 `region` — Gold is full names
Gold `region` ∈ {Norte, Nordeste, Centro-Oeste, Sudeste, Sul}. The brief's `ufData`
wants the abbreviations {N, NE, CO, SE, S} — map in the BFF.

---

## 8. Gold column reference

Both flows tables share the monetary conventions: `val_yearfx_*` (nominal at the
year/month FX), `val_real_{ipca,igpm,igpdi}_*` (deflated by a Brazilian index, then
converted at the latest PTAX in the base) and `val_real_cpi_usd` / `val_real_hicp_eur`
(converted at the record's FX, then deflated by the foreign index). This is **not** a
`correction × currency` grid — a foreign index pairs with its own currency only. Use any
`val_real_*` for cross-year comparison, naming which — and at which base month: every
Gold carries `{ipca,igpm,igpdi,cpi,hicp}_base_month` and `fx_{usd,eur}_base_date` (§3.8).
See `dbt/models/gold/_gold.yml` for per-column docs.

- **gold_pevs_production**: reference_year, reference_date, state_acronym, state_name,
  region, city_code, city_name, product_code, tabela, product_description, family,
  unit_native, qty_native, qty_base, base_unit, val_yearfx_{brl,usd,eur},
  val_real_{ipca,igpm,igpdi}_{brl,usd,eur}, val_real_cpi_usd, val_real_hicp_eur,
  data_quality_flag, last_refresh.
- **gold_pam_production**: the PEVS columns + area_planted_ha, area_harvested_ha,
  yield_kg_ha, qty_is_estimated.
- **gold_ppm_production**: the PEVS columns + measure_kind.
- **gold_comex_flows**: + reference_month, ncm_code, tabela, hs_chapter, ncm_description,
  country_code/name/iso_a3, transport_route_code, via_name, stat_unit_code,
  unit_native_symbol, net_weight_kg, val_freight_usd, val_insurance_usd, source_rows.
- **gold_comtrade_flows**: cmd_code, tabela, customs_code, hs_chapter, cmd_description,
  reporter_code/name/iso_a3, partner_code/name/iso_a3, partner_is_group,
  qty_unit_code, unit_native_symbol, net_weight_kg, gross_weight_kg,
  val_cif_usd, val_fob_usd, source_rows. (annual — no reference_month.)
- **gold_produto_agrupamento**: agrupamento_id, agrupamento_nome, source, code, tabela
  (one row per `(source, code, tabela)`; see §6).
- **gold_source_metadata**: source, gold_table, cadence, year_start, year_end,
  total_rows, products_total, ufs_total, last_refresh. (view; see §9.)

---

## 9. Status & provenance the BFF reports (brief CHANGELOG)

These are **runtime/BFF concerns — NOT in the Gold fact tables**. The data layer is
status-agnostic; what follows is what the BFF must report and how to derive it.

### 9.1 Status — three axes (the old `status:'live'|'soon'` is DERIVED, never set)

| Axis | What | Source |
|---|---|---|
| `maturity` | backend readiness, one of `planejado · desenvolvimento · ingestao · beta · estavel · manutencao · descontinuado` (+ optional `maturityNote`, `maturityDate`) | BigQuery `research_inputs.banco_metadata` (below) |
| `visible` | bool — hide the bank from the whole UI when false | BFF/`bancos.js` |
| *uso* (active) | derived at runtime (the bank feeding the current view) | not a field |

Per-source `maturity` is DATA, in `research_inputs.banco_metadata` (columns `maturity`,
`maturity_note`, `maturity_date`): one sparse row per banco, changed in place by a MERGE with
no redeploy (`docs/operations_runbook.md` § "Changing a banco's maturity / note / coverage
without a redeploy"). `gateway.fetch_banco_metadata` reads the banco's row,
`seam._apply_banco_metadata` copies it into the banco's metadata, `/api/source-meta` serves it
as `maturity`, `maturityNote` and `maturityDate` (`serializers.py`), and
`dataStore.overlayBancoMetadata` writes it onto the SPA's banco. Neither registry
(`registries.py`, `bancos.js`) holds a per-banco maturity, so nothing falls back: a banco with
no row reports `maturity: null`, and the SPA keeps the neutral loading stage
(`MATURITY_LOADING`, a "…" tag). The values below were read on prod 2026-12-22 (`banco_id`,
`maturity` and `maturity_date` of `embrapa-dashboard-commodities.research_inputs.banco_metadata`,
one row per banco). They record that reading; the table is what decides:

| source | maturity | maturity_date |
|---|---|---|
| `ibge_pevs` | `beta` | — |
| `ibge_pam` | `beta` | — |
| `ibge_ppm` | `beta` | — |
| `mdic_comex` | `beta` | — |
| `un_comtrade` | `beta` | — |
| `sefaz_nf` | `planejado` (no Gold table yet) | — |

`status:'live'` is derived from `MATURITY[b.maturity].hasData` (`bancos.js`), so a banco whose
maturity has not arrived reads `'soon'`. A cross series carries no such flag:
`crossSeries.preview` is always `false` (the BFF's `serialize_cross_series`, and the SPA's
loading shell), and a banco with no data has no series to flag, since `/api/cross/series`
answers `null` outside the five bancos with a Gold table (`seam_base._LIVE_SOURCES`).
`preview: true` belongs to the two data-blocked producers, `chainBalance` and
`harvestShipmentLag`.

### 9.2 Provenance seam — `dataStore.meta(id)` ← `gold_source_metadata`

The UI reads ALL bank provenance from the backend (never frontend literals), via
`dataStore.meta(id)` → `bancoMeta(id)`. `gold.gold_source_metadata` (one row per
source, a view → always current) supplies it, derived from the Gold tables so a
rename / new cadence / extended coverage / fresh load propagates to the whole UI:

| meta / `prov` field | gold_source_metadata column |
|---|---|
| table name (`bancoTable`) | `gold_table` |
| cadence (annual/monthly) | `cadence` |
| coverage / `yearStart`,`yearEnd` | `year_start`, `year_end` |
| `totalRows` | `total_rows` |
| `productsTotal` | `products_total` |
| `ufsTotal` | `ufs_total` (NULL for COMTRADE — no UF) |
| `lastCrop` (PEVS) | `year_end` |
| `refresh` / `goldVersion.at` / `isStale` | `last_refresh` |

`maturity` / `visible` are **not** in this table: maturity comes from
`research_inputs.banco_metadata`, visible from the registries (§9.1). `source`,
`granularity/scope`, and the human source name are constants the BFF maps from `source` +
this contract.

---

## 10. Researcher writes — the industrialization level (`POST /api/attributes/code-level`)

The one write this contract covers, because its key is a produto's: `(source, code, tabela)`.
The "Nível de industrialização" editor (`frontend/src/ui/ViewCuration.jsx`) stages a level per
worklist row and `frontend/src/data/enrichment.js` posts one request per staged row; the
writer is `serving/attribute_engineering.record_code_industrialization`. Typedef:
`CodeLevelWrite` in `frontend/src/ui/contracts.js`.

**Request** — `{source, code, tabela, level, change_id}`. `tabela` is the worklist row's own
(`GET /api/attributes/worklist` carries it on every row, a single-table banco's default
included), so the level lands on the half the row shows. Omitted on PEVS (`289`/`291`) or PPM
(`3939`/`74`), the writer reads it from the catalog and answers **400** for a code the catalog
has in both tables: either half would be a guess.

**Response** — the row as stored:

| key | meaning |
|---|---|
| `source`, `code` | the produto, as sent |
| `tabela` | the table the level **landed on**, as the log stores it (v1.108.78): the SIDRA id on PEVS and PPM, `null` on a single-table banco — the worklist's `ncm`/`hs`/`5457` is that banco's default, stored as `null` |
| `industrialization_level`, `note` | the values written |
| `edited_by` | the author, from the IAP header |
| `change_id` | the idempotency key |
| `deduped` | `true` when the answer echoes a row stored earlier under the same `change_id` |

**Idempotency** — a retry with the same `change_id` writes nothing and echoes the stored row,
`tabela` included. The same `change_id` for another produto, a different table of the same code
included, is **409**. Until v1.108.78 the echo read the stored row without its table, so every
retry of a PEVS or PPM write was a 409 too.

Other statuses: **401** (no IAP identity), **403** (an invalid IAP assertion, or not an
allowlisted attribute editor).
