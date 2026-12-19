# Valor agregado: o ano aberto do COMEX em zero — medição de 2026-12-18

> **HISTÓRICO** — medição pontual, feita em 18/12/2026 na produção, só com leituras, para a
> v1.108.58 (número provisório até o merge; PR #663). Vale para os dados daquele dia: 2026 com 11
> meses publicados no MDIC COMEX. A decisão que ela sustentou está no `CHANGELOG.md`, na mesma
> versão: o zero de um ano aberto continua desenhado como zero, marcado "(parcial)", com uma nota
> que diz quantos meses faltam e que eles podem mudar o número.

## As perguntas

1. **Em 2026, em quais recortes da perspectiva o ano aberto aparece em zero?** Um recorte é um
   agrupamento, no país ou numa UF, ou "Todas curadas". Pela regra da v1.108.54, dentro do período
   dos códigos a falta de linha de exportação é zero.
2. **Esse zero pode ser desenhado como zero?** Os meses ainda não publicados não são zero. A medida:
   nos anos completos, com que frequência um recorte sem exportação de janeiro a novembro exportou
   em dezembro.

## Resultados

### Em 2026, com 11 meses publicados

Os 19 agrupamentos com códigos classificados e "Todas curadas" exportam no país em 2026, e "Todas
curadas" exporta nas 27 UFs. Por UF, dos 513 pares agrupamento × UF (19 × 27), **307 exportam e 206
têm 2026 em zero**. Nenhum par fica fora do período dos códigos nem sob a guarda do código
indisponível.

| agrupamento | códigos | período dos códigos | UFs que exportam em 2026 | UFs com 2026 em zero |
|---|---:|---|---:|---:|
| `abacaxi` | 1 | 1997–2026 | 19 | 8 |
| `acai` | 1 | 2018–2026 | 8 | 19 |
| `arroz` | 10 | 1997–2026 | 21 | 6 |
| `bambu` | 2 | 1997–2026 | 7 | 20 |
| `banana` | 2 | 1997–2026 | 18 | 9 |
| `carvao_vegetal` | 4 | 1997–2026 | 17 | 10 |
| `castanha_de_caju` | 2 | 1997–2026 | 18 | 9 |
| `castanha_do_para` | 2 | 1997–2026 | 16 | 11 |
| `coco` | 3 | 1997–2026 | 19 | 8 |
| `cupuacu` | 1 | 2018–2026 | 1 | 26 |
| `laranja` | 4 | 1997–2026 | 18 | 9 |
| `lenha` | 12 | 1997–2026 | 13 | 14 |
| `limao` | 2 | 1997–2026 | 20 | 7 |
| `madeira` | 55 | 1997–2026 | 17 | 10 |
| `mandioca` | 4 | 1997–2026 | 20 | 7 |
| `milho` | 2 | 1997–2026 | 25 | 2 |
| `semente_de_milho` | 1 | 1997–2026 | 10 | 17 |
| `soja` | 9 | 1997–2026 | 24 | 3 |
| `tangerina` | 4 | 1997–2026 | 16 | 11 |
| **total** | | | **307** | **206** |

### Dezembro, nos anos completos de 1997 a 2025

Um caso é um recorte num ano completo, dentro do período dos códigos e fora dos anos da guarda, sem
exportação de janeiro a novembro: o que 2026 mostra num recorte em zero.

| recortes | casos | exportaram em dezembro | proporção |
|---|---:|---:|---:|
| agrupamento × UF | 8.196 | 103 | 1,26% |
| no país (agrupamentos e "Todas curadas") | 5 | 2 | 40% |
| **todos** | **8.201** | **105** | **1,28%** |
| todos, de 2015 em diante | 2.580 | 45 | 1,74% |

- No país, os 2 que exportaram em dezembro são do cupuaçu, de exportação esporádica: 2018 (US$ 1) e
  2023 (US$ 234).
- A semente de milho em MS, a cena com 2026 em zero nas leituras de tela, é um dos 103: em 2023
  exportou só em dezembro (US$ 26.621).
- Os cinco maiores valores de dezembro entre os 105:
  - `milho` em BA, 2017: US$ 3.537.139;
  - `milho` em PI, 2012: US$ 3.200.826;
  - `semente_de_milho` em MT, 2006: US$ 306.100;
  - `milho` em PE, 2017: US$ 299.824;
  - `soja` em RJ, 2017: US$ 256.860.
- Nos recortes e anos com exportação (6.962), dezembro tem 5,44% do valor anual na mediana, 25,22%
  no percentil 90 e 10,55% na média.

Um zero de janeiro a novembro virou exportação em dezembro em 1 caso a cada 78: é raro e não é
impossível.

## Como se contou

- **Os códigos de cada recorte** vêm da função que a perspectiva usa,
  `seam_attribute_engineering._value_added_codes_by_level`: os códigos do COMEX com nível de
  industrialização, de um agrupamento ou de todos ("Todas curadas", 121 códigos).
- **A regra do zero** vem de `comex_period.load()`: o período de cada código e as células da guarda.
  Um ano é zero (`comex_period.zero_years`) quando está no período dos códigos, não tem linha de
  exportação no recorte e não está sob a guarda.
- **Em 2026**: um par exporta quando tem linha de exportação em 2026, e tem 2026 em zero quando 2026
  é um ano da regra do zero.
- **Dezembro**: para cada recorte e ano completo, dentro do período e fora dos anos da guarda, é
  caso quando não há linha de janeiro a novembro, e virou exportação quando há linha em dezembro. A
  parte de dezembro é o valor de dezembro dividido pelo do ano, nos pares com valor anual positivo;
  o percentil 90 é o do posto mais próximo abaixo.
- **No país** soma toda origem, inclusive as que não são UF (`MN`, `ND`, `RE`, `ZN`); **por UF** são
  as 27 UFs.
- O código do servidor é o da `a71f7f3`: o PR #663 não muda o servidor.

## As consultas

Seis textos distintos, em dez execuções, cinco em cada medida. Cada texto foi buscado no BigQuery
pelo id do job (`jobs.get`, sem custo) e conferido pelo hash SHA-256 (16 primeiros dígitos) contra o
registrado na hora da medida: os dez conferem, assim como os bytes faturados e o uso do cache.
Abaixo, cada texto está como o job o rodou, só sem o recuo comum das linhas e as linhas em branco
das pontas; o hash vale para o texto com o recuo. As quatro primeiras são leituras que o próprio
painel faz; as duas últimas são as medidas.

### 1. A ponte agrupamento × código — `67ecf55c69a7b525`

`seam_base._crosswalk_df`: os códigos de cada agrupamento, sem os produtos ocultos
(`dim_produto_visibility`). Execuções: censo_2026.py, consulta 1: 20,0 MiB faturados; dezembro.py,
consulta 1: do cache.

```sql
select x.agrupamento_id, x.agrupamento_nome, x.source, x.code from `embrapa-dashboard-commodities.gold.gold_produto_agrupamento` x where not exists (select 1 from `embrapa-dashboard-commodities.gold.dim_produto_visibility` v where v.source = x.source and x.code = v.code)
```

### 2. A classificação vigente — `063fe08423ca6616`

`gateway.fetch_current_code_industrialization`: o nível de industrialização de cada código.
Execuções: censo_2026.py, consulta 2: do cache; dezembro.py, consulta 2: do cache.

```sql
select
    source,
    code,
    industrialization_level,
    edited_by,
    valid_from
from `embrapa-dashboard-commodities.serving.dim_code_industrialization_scd2`
where is_current
order by source, code
```

### 3. O período de cada código — `169dc494f7d14044`

`gateway.fetch_comex_code_periods`, por `comex_period.load()`: o primeiro e o último ano de cada
código NCM. Execuções: censo_2026.py, consulta 3: do cache; dezembro.py, consulta 3: do cache.

```sql
select
    ncm_code,
    min(reference_year) as first_year,
    max(reference_year) as last_year
from `embrapa-dashboard-commodities.serving.serving_comex_annual`
where ncm_code is not null
group by ncm_code
order by ncm_code
```

### 4. A guarda do código indisponível — `c6b9e744dc710afe`

`gateway.fetch_comex_hidden_cells`, por `comex_period.load()`: as células de códigos que a base
analítica tem e as tabelas pré-agregadas não. Execuções: censo_2026.py, consulta 4: do cache;
dezembro.py, consulta 4: do cache.

```sql
with mart_codes as (
    select distinct ncm_code from `embrapa-dashboard-commodities.serving.serving_comex_annual` where ncm_code is not null
),
hidden_cells as (
    select distinct
        g.reference_year,
        g.flow,
        coalesce(g.state_acronym, '') as origin,
        g.ncm_code
    from `embrapa-dashboard-commodities.gold.gold_comex_flows` g
    left join mart_codes m on m.ncm_code = g.ncm_code
    where g.ncm_code is not null and m.ncm_code is null
),
bridge as (
    select distinct code, agrupamento_id
    from `embrapa-dashboard-commodities.gold.gold_produto_agrupamento`
    where source = 'comex' and agrupamento_id is not null
),
hidden_agrupamentos as (
    select distinct b.agrupamento_id
    from hidden_cells h
    join bridge b on b.code = h.ncm_code
)
select
    'cell' as kind,
    b.agrupamento_id,
    h.ncm_code,
    h.reference_year,
    h.flow,
    h.origin
from hidden_cells h
left join bridge b on b.code = h.ncm_code
union all
select
    'visible' as kind,
    b.agrupamento_id,
    b.code as ncm_code,
    cast(null as int64) as reference_year,
    cast(null as string) as flow,
    cast(null as string) as origin
from bridge b
join hidden_agrupamentos a on a.agrupamento_id = b.agrupamento_id
join mart_codes m on m.ncm_code = b.code
order by agrupamento_id, kind, ncm_code, reference_year, flow, origin
```

### 5. Medida 1: as exportações de cada ano — `a116241eb437fe75`

`censo_2026.py`: exportações por ano, UF e código, dos códigos classificados. Execuções:
censo_2026.py, consulta 5: 10,0 MiB faturados.

Parâmetros: `@codes` (ARRAY<STRING>, os 121 códigos listados abaixo), `@flow` = `'export'`.

```sql
select reference_year, state_acronym, ncm_code,
       sum(val_yearfx_usd) as v, sum(net_weight_kg) as w, count(*) as n
from `embrapa-dashboard-commodities.serving.serving_comex_annual`
where ncm_code IN UNNEST(@codes) and flow = @flow
group by reference_year, state_acronym, ncm_code
```

### 6. Medida 2: as exportações de cada mês — `7c256aaf7372ef25`

`dezembro.py`: exportações por ano, mês, UF e código, dos códigos classificados. Execuções:
dezembro.py, consulta 5: 10,0 MiB faturados.

Parâmetros: `@codes` (ARRAY<STRING>, os 121 códigos listados abaixo), `@flow` = `'export'`.

```sql
select reference_year, reference_month, state_acronym, ncm_code,
       sum(val_yearfx_usd) as v, count(*) as n
from `embrapa-dashboard-commodities.serving.serving_comex_seasonality`
where ncm_code IN UNNEST(@codes) and flow = @flow
group by reference_year, reference_month, state_acronym, ncm_code
```

Os 121 códigos de `@codes`, iguais nas duas medidas:

```
07141000 08011100 08011200 08011900 08012100 08012200 08013100 08013200 08031000 08039000
08043000 08051000 08052000 08052100 08052200 08052900 08053000 08055000 10051000 10059010
10059090 10061010 10061091 10061092 10062010 10062020 10063011 10063019 10063021 10063029
10064000 11062000 11081400 12011000 12019000 14011000 15071000 15079010 15079011 15079019
15079090 19030000 20059100 20079921 20079926 20091100 20091200 20091900 23040010 23040090
44011000 44011100 44011200 44012100 44012200 44013000 44013100 44013200 44013900 44014000
44014100 44014900 44020000 44021000 44022000 44029000 44031000 44031100 44031200 44032000
44032100 44032200 44032300 44032400 44032600 44034200 44034900 44039100 44039200 44039400
44039500 44039700 44039800 44039900 44071000 44071100 44071200 44071300 44071900 44072100
44072200 44072300 44072410 44072420 44072490 44072500 44072600 44072700 44072800 44072910
44072920 44072930 44072940 44072950 44072960 44072990 44079100 44079200 44079300 44079400
44079500 44079600 44079700 44079910 44079920 44079930 44079940 44079950 44079960 44079970
44079990
```

## Custo

| script | consulta | o que lê | hash | bytes faturados | do cache |
|---|---:|---|---|---:|---|
| `censo_2026.py` | 1 | A ponte agrupamento × código | `67ecf55c69a7b525` | 20.971.520 | não |
| `censo_2026.py` | 2 | A classificação vigente | `063fe08423ca6616` | 0 | sim |
| `censo_2026.py` | 3 | O período de cada código | `169dc494f7d14044` | 0 | sim |
| `censo_2026.py` | 4 | A guarda do código indisponível | `c6b9e744dc710afe` | 0 | sim |
| `censo_2026.py` | 5 | Medida 1: as exportações de cada ano | `a116241eb437fe75` | 10.485.760 | não |
| `dezembro.py` | 1 | A ponte agrupamento × código | `67ecf55c69a7b525` | 0 | sim |
| `dezembro.py` | 2 | A classificação vigente | `063fe08423ca6616` | 0 | sim |
| `dezembro.py` | 3 | O período de cada código | `169dc494f7d14044` | 0 | sim |
| `dezembro.py` | 4 | A guarda do código indisponível | `c6b9e744dc710afe` | 0 | sim |
| `dezembro.py` | 5 | Medida 2: as exportações de cada mês | `7c256aaf7372ef25` | 10.485.760 | não |

O censo de 2026 faturou 30,0 MiB (5 consultas, 3 do cache) e a medida de dezembro, 10,0 MiB (5
consultas, 4 do cache): ao todo, 40,0 MiB em 3 consultas faturadas. Os três faturamentos são o
mínimo do BigQuery, 10 MiB por tabela lida; a ponte lê duas (`gold_produto_agrupamento` e, pela
visão `dim_produto_visibility`, `research_inputs.produto_catalog_log`). Buscar o texto das consultas
pelo id do job não fatura nada.
