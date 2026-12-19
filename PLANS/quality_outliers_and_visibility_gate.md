# PLANS — Q1 Outlier/Problemático quality flags + F7 Ciclo-de-Vida visibility gate

> Status: **F7 + Q1 IMPLEMENTED + Q1 ENABLED (2026-06-27).** The MAGNITUDE FLOOR
> (`quality_value_floor`, default 100000 deflated BRL/USD) made a single global threshold work for
> ALL 5 sources — it removes the tiny-municipality rounding noise that over-flagged PAM/PPM at ~2%,
> leaving only genuine typos. Materialized problemático rates (of **all rows**, from
> `serving.serving_quality_by_source`): PEVS 0.0009% / COMEX 0.0057% / PAM 0.020% / PPM 0.0003% /
> COMTRADE 0.15% (the last all `weight=1` placeholders, spot-checked). So `enable_quality_outliers`
> is now **true** for all 5 sources (revert to legacy 4-value by setting it false — still compiles
> byte-identical). The
> F7 direct-Gold readers (município / quality timeseries+by-product) now thread the visibility gate
> too (`serving/sql.visibility_clause`). All layers wired + tested: dbt compile + sqlfluff (ON) clean,
> 950 pytest / 275 vitest green.
> Designed data-grounded (adversarial workflow validated on live BigQuery, 2026-06-26/27).
>
> **Later changes, not in the design below** (audit: `docs/audits/qualidade_dados_audit_2026-09-24.md`):
> v1.90.0 scores IBGE on `val_real_igpdi_brl` (IPCA left 1974–1979 unscoreable), makes the
> floor test `greatest(value, qty × median price)` and emits `MISSING_WEIGHT` in COMTRADE;
> v1.92.0 adds `ISOLATED_SPIKE` (`macros/isolated_spike.sql`), the time-series tier the price
> detector cannot see. The taxonomy is now 14 values, 12 emittable. The rates quoted in this
> status block are the 2026-06-27 ones; `embrapa doctor` (`quality-drift`, v1.91.0) now
> watches them build by build.
> Origin: the "Contrato de Dados" sheet verification (`docs/audits/curadoria_pr_audit_2026-06-26.md`
> is the catalog audit; this doc is the spreadsheet-vs-code integration follow-up).

## The decisive data finding (magnitude alone fails; the implied-price test + magnitude floor wins)

Every **magnitude-only** statistical fence tested on live Gold false-accuses legitimate records:
- PEVS quantity max log-z = **4.51** (z>6 unreachable); robust log-Tukey k>4 flags **722** rows,
  all legitimate recurring Amazon timber (Paragominas/Carauari 1989–1996).
- COMEX value z>6 = **2 rows**, both ~US$281k banana→Uruguay (trivial, not typos), while
  billion-dollar rows clear. Within-series ratio over-flags (4.8% at ≥10×); ≥1000× spikes are real
  regime shifts.

**Conclusion:** no magnitude threshold separates "typo" from "legitimate giant" on this data — a real
big number and a placeholder both read as "high." The working signal is the **implied price**
(`value ÷ quantity`, scale-invariant): a typo breaks it, a legit giant does not (detector below).
Paired with the **magnitude floor** (`quality_value_floor`), which drops the tiny-municipality rounding
noise that had over-flagged PAM/PPM, a **single global** `quality_price_k` now isolates typos cleanly
across all 5 sources. The detector is still gated behind `var('enable_quality_outliers', true)`: when
set OFF the gold models compile **byte-identical** to the legacy 4-value flag (the revert path); in prod
it is **true for all 5 sources**, validated on a live build (rates above).

## FEATURE A — F7 visibility gate (DONE)

`ciclo_de_vida = 'Fazer Ingestão mas deixar indisponível'` hides a commodity everywhere a researcher
sees it, but NEVER from the Curadoria admin editor / orphan / crosswalk. At delivery: 46 active
prefixes, all visible → the gate was a **data no-op**. What it holds then moved with the catalog:
on 2026-08-30, 3 comex codes were hidden in prod, filtering 6,688 Gold rows; on 2026-12-19, none
was (`gold.dim_produto_visibility` had no row). Read the "no-op" claims below as the history of the
original delivery, and measure the view before stating what it holds.

**Single source of truth:** `dbt/models/core/dim_produto_visibility.sql` (view) emits only HIDDEN
`(source, code, tabela)` rows — the EXACT commodity code (latest-wins, active, indisponível;
`code_prefix` was eliminated in v1.10.0, so this is now `codigo_produto`). Gate predicate =
`NOT EXISTS … <code_column> = v.code` over it (was `LIKE code_prefix||'%'`; behavior-preserving since
every entry's prefix already equalled its exact leaf code). A code with no row stays visible (handles
PPM=0, partial coverage).

**The TABLE enters the predicate (v1.46.5).** A produto's identity is `(banco, tabela, código)`,
and in the multi-table bancos (pevs 289×291, ppm 3939×74) the predicate matches the table too:
hiding the extração half leaves silvicultura visible. Before, it matched only `(source, code)` and
the two halves vanished together — latent, because the codes of the two tables are disjoint and the
case never happened. A gate row with NO table is a **wildcard** (it hides both), preserving the
untagged entries. Both sides — the `hidden_code_predicate` macro and its mirror
`serving/sql.visibility_clause` — rename the gate's column to `_vis_tabela`: without it, an
unqualified `tabela` resolves to the inner scope of the `NOT EXISTS` and the comparison becomes a
tautology (measured against BigQuery). Guarded by the dbt unit tests in `_gold.yml` over
`gold_source_metadata`.
`dim_produto_catalog` is untouched (admin/crosswalk still see hidden-but-active rows).

Files: `dim_produto_visibility.sql` (new), `macros/hidden_code_predicate.sql` (new); predicate added to
serving marts (pevs/pam/ppm/comex+seasonality/comtrade annual) + `serving_quality_by_source.sql`;
`serving/sql.py` `visibility_clause()` for direct-Gold readers (quality_timeseries, quality_by_product,
production_by_municipio_yearly, Dados raw on `gold_*` facts); `seam_base._crosswalk_df()` anti-joins it.
Admin readers (`fetch_produto_catalog`, orphan, lifecycle, crosswalk) are EXEMPT by design.

Tests: a `dim_produto_visibility` unit_test (disponível/indisponível/tombstone fixture, latest-wins);
pytest gate tests + admin-exemption regression + `visibility_clause` / direct-reader string tests. The
conservation test `assert_serving_conserved_gold.sql` gates BOTH the serving AND the Gold side with
`hidden_code_predicate`, so hiding a commodity can never false-fail it; no vitest (rows-only change).

## FEATURE B — Q1 outlier/problemático (detection ENABLED in prod via the magnitude floor)

**10-value emitted enum:** `OK, MISSING_VALUE, MISSING_QUANTITY, MISSING_WEIGHT, INCOMPLETE, OUTLIER_QUANTITY,
PROBLEMATIC_QUANTITY, OUTLIER_VALUE, PROBLEMATIC_VALUE, UNSCORED`. COMEX/COMTRADE weight reuses the QUANTITY ids.
(**v1.10.2:** the accepted-value domain grew to **11** — two RESERVED tiers `INFERRED_QUANTITY`/`INFERRED_VALUE`
were added to every `_gold.yml` accepted_values list + the frontend/backend taxonomy, for a future auto-fill
pipeline. No Gold CASE emits them, so they're accepted-but-absent, 0 today; they do NOT participate in the
precedence below. **v1.49.0:** `UNSCORED` brought the domain to **12** — and unlike the reserved tiers it IS
emitted, in bulk.)

### UNSCORED — "the detector could not run" is not "the detector found nothing" (v1.49.0)

`_q_guard` returns null both for a CLEAN row and for one it could not score, and the `ELSE 'OK'` merged the
two. Measured on prod 2026-09-06: of PAM's 2.511.800 `OK` rows, only **844.250 (33,6%)** had actually been
through the detector. The rest were presented as verified.

`quality_scored(value_expr, qty_expr)` (macros/quality_outlier_ctes.sql) is the missing predicate; the var
`quality_unscored_scope` picks how much of the guard it covers:

| scope | covers | effect |
|---|---|---|
| `'all'` (**prod**, rebuilt 2026-09-07) | every guard clause: value absent, value/qty non-positive (the empty cube cells), sample floor, materiality floor | PAM 33,5% OK / 66,3% UNSCORED |
| `'absent'` | only rows whose scored value does not exist (the deflator gap: PAM/PPM 1974–1979) | 355.644 rows in PAM+PPM |
| `false` | nothing | the old `OK` |

Post-rebuild, measured: **PEVS 18,2% OK · PAM 33,5% · COMTRADE 33,7% · COMEX 33,8% · PPM 69,7%.** PPM is
higher because its ~2,02M herd rows are stock — `measure_kind = 'stock'` takes its own branch in
`gold_ppm_production` and never reaches the detector, correctly: a headcount has no price to score.

**A `UNSCORED` row is NOT a defect.** The UI has to say so, or the honest fix reads as an alarm: "Linhas
íntegras · 33,5%" would mean two thirds of the acervo is broken, when most of it is empty cube cells and
sub-floor values. The KPI is **"Linhas examinadas sem ressalva"** with **"X% sem base para avaliar"** beside
it. Any metric derived from this flag inherits that obligation — in particular a `not_ok = 1 - OK`
numerator would now map cube sparsity as damage. (The per-UF quality map that would have used
one was dead code — no producer, no endpoint — and was removed in v1.51.0 rather than left as a
trap for whoever wired the endpoint.)

**Precedence (donut stays a partition):** MISSING_*/INCOMPLETE > PROBLEMATIC_VALUE > PROBLEMATIC_QUANTITY
> OUTLIER_VALUE > OUTLIER_QUANTITY > UNSCORED > OK. UNSCORED sits LAST before OK on purpose: a row the
detector did manage to flag stays flagged.

**Detector (REVISED — VALIDATED on live BigQuery, 2026-06-26).** The magnitude-only fence the first
workflow proposed CANNOT split outlier from problemático (both are "high") — proven false-positives on
legit Amazon timber. The working method is an **implied-price (unit-value) consistency test**: a typo
breaks `value ÷ quantity` (scale-invariant), a legit giant does not. Confirmed on real data:
- COMEX: within a product the VALUE tail is 26.5× the median but the PRICE tail is 10.5× (P99); the
  extreme price tail is unambiguous typos (charcoal $1,440/**1 kg**; rice $13,800/**1 kg**; soybean meal
  $3 for 2,500 t) — all `weight=1` placeholders / dropped digits, NONE legit giants.
- The **deflation requirement is load-bearing**: IBGE price MUST use `val_real_ipca_brl` — nominal
  `val_yearfx_brl` manufactured a fake 20% near-zero-price tail (66,826 rows, ALL pre-1995 hyperinflation).
  With deflation, PEVS >100× rate = **0.003%**.

Rule, per group (IBGE `(product_code, family, unit_native)`; trade `(flow, code)`), sample gate `n>=MIN_OBS`:
- `price = real_value / quantity` — IBGE `val_real_ipca_brl/qty_native`; trade `val_yearfx_usd/net_weight_kg`
  (USD, post-1989, no BR-inflation issue). Compute `ln_med = median(LN(price))` per group (APPROX_QUANTILES).
- `price_dev = LN(price) - ln_med`.
- **PROBLEMATIC** iff `ABS(price_dev) >= LN(k_price)` — the implied price is economically absurd → a value
  or quantity typo. Attribute: `price_dev > 0` (value-too-high or qty-too-low) → if the value is the high
  outlier `PROBLEMATIC_VALUE` else `PROBLEMATIC_QUANTITY`; `price_dev < 0` → the opposite. (Both QUANTITY
  ids also cover trade `net_weight_kg`.) Needs a small magnitude floor to skip trivia.
- **OUTLIER_{QUANTITY,VALUE}** iff the measure is in the product's high tail (one-sided log fence,
  `(LN(measure)-p50)/(p75-p50) >= k_outlier`, `n>=MIN_OBS`, `p75>p50`) AND the row is NOT problemático
  (price consistent) → "bem acima do esperado mas válido."
- Precedence (donut partition): MISSING_*/INCOMPLETE > PROBLEMATIC_VALUE > PROBLEMATIC_QUANTITY >
  OUTLIER_VALUE > OUTLIER_QUANTITY > OK.

**dbt vars (prod):** `enable_quality_outliers=true` (false ⇒ legacy 4-value flag, compiled byte-identical),
**`quality_price_k=100`** (implied price >100× or <1/100× the product median = typo), `quality_outlier_k=4.0`
(magnitude fence for the OUTLIER tier), `quality_min_obs=100`, **`quality_value_floor=100000`** (the magnitude
floor — skip rows below this deflated BRL / USD value so tiny-municipality rounding noise can't over-flag).
PPM `measure_kind='stock'` (herd) has NO value → quantity OUTLIER only, never a price/value flag.

**Files:** `dbt_project.yml` (vars); `macros/data_quality_flag.sql` (extend signature, 2-arg back-compat,
precedence); `macros/quality_outlier_ctes.sql` (new — bounds CTE + `quality_level_expr` compile-gated by
the var → null when off); the 5 gold models (bounds CTEs + level exprs; PPM stock skips value; COMEX
migrates inline CASE keeping MISSING_WEIGHT); `_gold.yml` accepted_values += 4 ids + new unit_tests +
singular `assert_quality_flag_in_enum.sql`; `serializers.py` `_FLAG_KEY`/`_FLAG_LABEL_PT` += 4 pt-BR;
`data.js` QUALITY_FLAGS += 4; `ViewQuality.jsx` QTS_KEY += 4; `contracts.js` qualityTs keys; `glossary.js`
prose. pt-BR labels: "Quantidade/Valor atípica(o) (válida/o)" + "… problemática(o) (provável erro)".

## Per-source validation on live prod — the magnitude floor makes price_k generalize

The first pass measured the raw |ln(price)−ln(product median)| rate WITHOUT a magnitude floor and found a
single `quality_price_k` over-flagged PAM/PPM at ~2% — agricultural value-per-unit spans regions / years /
sub-crops within one `product_code`, so tiny-municipality rounding produced erratic implied prices. The fix
was NOT per-source thresholds but the **magnitude floor** (`quality_value_floor`, default 100000 deflated
BRL / USD): dropping sub-floor rows removes that rounding noise, after which a **single global**
`quality_price_k=100` isolates genuine typos across all 5 sources. Validated on the live rebuild —
problemático rate **of all rows** (from `serving.serving_quality_by_source`):

| source | rows | problemático | outlier (valid tail) |
|---|---|---|---|
| PEVS | 331,544 | **0.0009%** | 0.42% |
| COMEX | 352,157 | **0.0057%** | 0.61% |
| PAM | 1,124,058 | **0.020%** | 0.29% |
| PPM | 2,405,516 | **0.0003%** | 0.46% |
| COMTRADE | 2,294,874 | **0.15%** | 0.24% |

Spot-checked: the flagged rows are genuine typos (overwhelmingly trade `weight=1` placeholders, e.g.
US$80M for 1 kg of plywood). `enable_quality_outliers` is therefore **true for all 5 sources** in prod.

> **Correction (2026-09-24).** The PAM and PPM rows of this table were measured BEFORE the 1985
> currency fix (`80464a3`, same day). 219 of PAM's 223 flagged rows were 1985 soybean, whose value
> was 1.000× too small: IBGE labels 1985 "Mil Cruzeiros" at Cruzado magnitude. They were not typos;
> they were the first pipeline defect this detector found. Once fixed, PAM fell to 4 rows (0,00036%)
> and PPM to 1. PEVS/COMEX/COMTRADE are unaffected and reproduce from the 2026-07-05 backup.
> Reconstruction: `docs/audits/qualidade_dados_audit_2026-09-24.md` § A6.
*(The earlier "per-source threshold needed / ships OFF" conclusion is SUPERSEDED — it predated the floor.)*

## Operator runbook (prod)

1. `make dbt-build-prod-with-backup` (rewrites `data_quality_flag` on every gold fact — backup-first).
2. F7 check: `SELECT * FROM gold.dim_produto_visibility` → **0 rows** at delivery, 3 (comex) on
   2026-08-30, 0 on 2026-12-19. Check that the number matches what the curation hid, not that it
   is zero or any count written here.
3. Q1 check: `SELECT source, data_quality_flag, COUNT(*) FROM serving_quality_by_source GROUP BY 1,2` → the
   `OUTLIER_*` / `PROBLEMATIC_*` tiers appear; sanity-check the per-source rates against the table above.
4. Revert (if ever needed): set `enable_quality_outliers: false` in `dbt_project.yml` + rebuild → the gold
   models compile byte-identical to the legacy 4-value flag. Fully reversible — `data_quality_flag` is
   recomputed from Silver on every build (no data loss). The scheduled `dbt-build-prod` picks up the
   `dbt_project.yml` setting automatically.

## Sandbox vs operator

Sandbox-verifiable: `dbt parse`/`compile` (PYTHONUTF8=1), dev-target unit_tests, pytest, vitest,
ruff/sqlfluff; **offline-compile the gold models with the flag OFF and diff `data_quality_flag` against
`main` to prove byte-identical**. Operator-only (no `*.googleapis.com` in sandbox): every prod
`dbt build`/`test`, the F7 no-op confirmation + live hide/restore smoke test, all
`enable_quality_outliers: true` validation/enable builds.
