// seriesUtils.js — shared series analytics + the categorical viz scale.
//
// Single source of truth for the comparison perspectives (ViewProductCompare,
// ViewCrossSource) and any chart that paints a categorical series. These
// helpers used to be COPY-PASTED verbatim across those views (growth /
// pearson / cagr / corrColor) and the 10-stop color array was duplicated in
// dataFilters.js and ViewValueVolume.jsx. Centralised here so a fix lands in
// one place. Loaded right after data.js (see src/main.jsx import order).

// ── Categorical color scale (the 10-stop --viz ramp) ───────────────────
// Token references only — never raw hex (see colors_and_type.css · --viz-*).
// Consumers that need overflow stops append their own grays.
window.VIZ_SCALE = [
  'var(--viz-1)', 'var(--viz-2)', 'var(--viz-3)', 'var(--viz-4)', 'var(--viz-5)',
  'var(--viz-6)', 'var(--viz-7)', 'var(--viz-8)', 'var(--viz-9)', 'var(--viz-10)',
];
// ── Ausência vs. zero ──────────────────────────────────────────────────
// Uma medida AUSENTE (o deflator ou a moeda escolhida não alcança aquele ano — IPCA
// começa em 1980 e a PAM em 1974; o euro só existe desde 1999) chega como `null` do
// serializer (_measure) e tem de CONTINUAR null até a tela. Coagir para 0 fazia o
// gráfico desenhar uma reta no zero por 6 a 25 anos e a "variação acumulada" dividir
// por esse zero e imprimir "+0%" — uma afirmação que o dado nunca fez.
//
// Estes três helpers são o único lugar onde essa distinção mora. Todo somatório e
// toda razão entre extremos passam por aqui; nenhum call site reimplementa a guarda.

// Acumulador que PRESERVA a ausência: soma o que existe e devolve `null` enquanto
// nada existir. Começa de `null` (não de 0), por isso um ano sem NENHUM produto
// presente termina ausente em vez de virar um zero afirmativo.
window.addPresent = (acc, v) => (Number.isFinite(v) ? (acc == null ? 0 : acc) + v : acc);

// A forma de array do acumulador acima. `null` só quando não havia NADA a somar —
// uma cesta em que só ALGUNS produtos existem naquele ano soma os presentes, que é a
// leitura correta (dado parcial), não ausência.
window.sumPresent = (values) => (values || []).reduce((acc, v) => window.addPresent(acc, v), null);

// Reescala uma medida PRESERVANDO a ausência. Existe porque em JS `null * 1e9 === 0`:
// toda view que convertia a série para a escala absoluta (`d.v * 1e9`) re-fabricava
// silenciosamente o zero que o serializer tinha acabado de eliminar. Aritmética direta
// sobre uma medida que pode faltar é sempre um bug; passe por aqui.
window.scalePresent = (v, factor) => (Number.isFinite(v) ? v * factor : null);

// Arredonda PRESERVANDO a ausência. Existe porque `Math.round(null) === 0`: toda view
// que arredondava uma medida para exibir ou desenhar re-fabricava o zero que o
// serializer tinha acabado de eliminar — o mesmo defeito de `null * fator === 0`, numa
// forma que a varredura de razões não cobre (arredondamento não é divisão).
window.roundPresent = (v) => (Number.isFinite(v) ? Math.round(v) : null);

// Razão entre duas medidas (preço = valor/quantidade, participação = parte/total),
// preservando a ausência e recusando denominador não-positivo. Devolve null — que a
// tela mostra como '—' — em vez do 0 que os call sites usavam como fallback.
window.ratioPresent = (num, den) => {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return null;
  return num / den;
};

// The n largest rows by `valueOf`, among the rows that PRODUCED: a measure that is zero,
// negative, absent or not a number never enters a ranking, so it never names a "3 maiores"
// entry or a leader (v1.108.22). Visão geral and Rebanho used to sort every row: PAM
// publishes a zeroed row for every município, and açaí × RS read "3 maiores: RS" with RS at
// R$ 0 in every year. Concentração already dropped `<= 0` before ranking; this is that rule,
// in one place. An empty result is the caller's "—".
window.topPositive = (rows, valueOf, n) => (rows || [])
  .filter((r) => {
    const v = valueOf(r);
    return Number.isFinite(v) && v > 0;
  })
  .sort((a, b) => valueOf(b) - valueOf(a))
  .slice(0, n);

// The "Pico histórico" of a yearly series: its largest point above zero, and the earliest
// of the years that tie for it (the sort above is stable and the series runs by year). With
// no such point there is no peak, and `why` is what the card writes under its "—": every
// year with a figure at zero, or no year with a figure at all (v1.108.23). Until then each
// screen took its own maximum, which named the FIRST year of a window of zeros: codornas ×
// AP read "0 cabeças em 2015" in Rebanho and in Perfil do produto, açaí × RS "R$ 0 em 2015"
// in Perfil do território.
window.peakOf = (rows, valueOf) => {
  const [peak] = window.topPositive(rows, valueOf, 1);
  if (peak) return { peak, why: null };
  const anyFigure = (rows || []).some((r) => Number.isFinite(valueOf(r)));
  return { peak: null, why: anyFigure ? 'nenhum ano acima de zero' : 'sem dados na janela' };
};

// The latest point of a per-product series with a row behind it, or undefined. COMEX's single
// zero rule writes points with none (`noRow`, comexPeriod.censusProductSeries).
window.lastRecordedPoint = (series) => [...(series || [])].reverse().find((p) => p && !p.noRow);

// The order Perfil do produto and the Comparativo entre produtos open in: the largest products by
// the LAST point of their series, COMEX's rule zero counting — a code with no operation in the
// last year is not among the largest of it. A tie there (every code at zero) goes to the larger
// latest point with a row. Measured on ES's imports (2026-12-12): before the rule the screens
// opened on Milho em grão (10059010) by its 2016 value, the last year ES imported it, and they now
// open on 10063021, 08011100 and 10063029, the largest of 2026; 31 of the 39 codes ES imported
// end at zero, 23 of them in 2026. The key only sorts: an absent value goes to the end with the
// zeros, and no number of it reaches the screen.
window.openingOrder = (codes, tsMap) => {
  const key = (c) => {
    const s = (tsMap || {})[c] || [];
    return [s.slice(-1)[0]?.v || 0, window.lastRecordedPoint(s)?.v || 0];
  };
  return (codes || []).map((c) => [c, ...key(c)])
    .sort((a, b) => (b[1] - a[1]) || (b[2] - a[2]))
    .map(([c]) => c);
};

// Piso de materialidade sobre uma razão. Uma razão (rendimento = t/ha, preço =
// valor/quantidade) mede INTENSIDADE, e intensidade medida sobre uma base minúscula
// não é uma medida — é o arredondamento da fonte. Medido na PAM 2024: o DF aparecia
// como a UF mais produtiva em cana-de-açúcar com 205 ha, 0,002% da área nacional, e
// "85.000 kg/ha" redondo; o abacaxi tinha o mesmo DF no topo com 6 ha.
//
// DUAS provas, e passar em UMA basta — porque há duas razões diferentes para uma UF
// merecer entrar num ranking nacional, e exigir as duas exclui quem tem direito:
//   · minShare — ela PESA na lavoura (fração do recorte). Um piso só absoluto seria
//     cego à escala: 1.000 ha é muita castanha de caju e nada de soja.
//   · minAbs  — a base é grande o bastante para a medida se sustentar SOZINHA, ainda
//     que a UF seja coadjuvante nacional. Um piso só relativo derrubava Sergipe com
//     50 mil ha de cana (0,49% de uma lavoura de 10,1 mi ha) e o Tocantins com 36
//     mil — rendimentos perfeitamente medidos, e o TO é o líder REAL da lavoura.
//
// A calibração de minAbs não é chute: varrendo as 11 lavouras da PAM 2024, um
// rendimento múltiplo EXATO de 1.000 kg/ha — assinatura do arredondamento da fonte —
// aparece em 20% das UFs abaixo de 100 ha, 6,7% entre 100 e 300 ha e em ZERO acima
// de 300 ha. 1.000 ha fica com folga do outro lado dessa fronteira. Remedido em
// 2026-10-21 com as 14 lavouras (entraram laranja, limão e tangerina; o abacaxi e o
// coco, contados, ficam de fora porque seu rendimento é em frutos/ha): 23% abaixo de
// 100 ha (6 de 26), 5% entre 100 e 300 ha (1 de 19) e zero acima de 300 ha (0 de 235).
// A fronteira não se mexeu.
//
// Devolve { kept, dropped, total, shareOf } — nunca esconde: quem chama é obrigado a
// receber os descartados para poder NOMEÁ-LOS na tela (regra do projeto: filtragem
// invisível é proibida). Base ausente ou não-positiva ⇒ o piso não discrimina e tudo
// passa; se o piso derrubasse TODO mundo ele também não discrimina, e devolver tudo
// é melhor que um gráfico vazio.
// `base` is the total the shares are taken of, when it is not the sum of `rows`: a screen that
// leaves rows out for another reason (the export coefficient's refused UFs, v1.108.41) still
// asks how much each one weighs in the WHOLE recorte, the base its note names. Absent or not
// positive, the base is the sum, as always.
// `allowEmpty` lets the floor leave nobody (v1.108.41). A UF recorte of the export coefficient
// weighs its UFs against the COUNTRY's production (decided 2026-12-05), and its verdict must
// be the map's, where the floor never takes every UF: with the fallback, a recorte of one UF
// below the floor kept it, and its coefficient with it (castanha-do-pará in MG, 825,58%).
window.materialityFloor = (rows, key, {
  minShare = 0, minAbs = 0, base = null, allowEmpty = false,
} = {}) => {
  const list = Array.isArray(rows) ? rows : [];
  const total = Number.isFinite(base) && base > 0
    ? base
    : window.sumPresent(list.map((r) => Number(r && r[key])));
  const shareOf = (r) => window.ratioPresent(Number(r && r[key]), total);
  if (!Number.isFinite(total) || total <= 0) return { kept: list, dropped: [], total: null, shareOf };
  // Um piso não configurado é uma prova INEXISTENTE, não uma prova que todo mundo
  // passa: com `minAbs = 0`, `area >= 0` é verdade sempre e a metade relativa morreria
  // em silêncio — um piso ligado que não filtra nada é pior que piso nenhum.
  const provas = [];
  if (minShare > 0) provas.push((r) => { const sh = shareOf(r); return sh != null && sh >= minShare; });
  if (minAbs > 0) provas.push((r) => { const v = Number(r && r[key]); return Number.isFinite(v) && v >= minAbs; });
  if (!provas.length) return { kept: list, dropped: [], total, shareOf };
  const kept = [], dropped = [];
  list.forEach((r) => { (provas.some((f) => f(r)) ? kept : dropped).push(r); });
  if (!kept.length && !allowEmpty) return { kept: list, dropped: [], total, shareOf };
  return { kept, dropped, total, shareOf };
};

// A calibração do piso para ÁREA COLHIDA, ao lado da regra que o aplica em vez de
// escondida no cálculo. Medido nas 11 lavouras da PAM 2024: nenhuma UF excluída
// chega a 1.000 ha (a maior tem 972), nenhum ranking de 12 fica vazio, e o topo muda
// em 3 das 11 — sempre tirando de lá uma UF de área desprezível. Remedido em 2026-10-21
// com as 14 lavouras, 2024 e 2025: a maior excluída continua sendo 972 ha (2024, café em
// PE) e 962 ha (2025, laranja no CE), nenhuma excluída chega a 1.000 ha, e nenhum ranking
// fica vazio (o menor, a tangerina, mantém 12 UFs de 23).
window.AREA_FLOOR = { minShare: 0.005, minAbs: 1000 };

// A calibração do piso para PRODUÇÃO — e ela tem SÓ a prova relativa, de propósito.
//
// A pergunta aqui é outra que a do rendimento. "Qual UF mais exporta o que produz" só
// faz sentido para quem PRODUZ aquilo, e isso é inerentemente relativo à lavoura; já o
// rendimento é uma medida física, cuja validade depende do tamanho ABSOLUTO da amostra
// (daí o minAbs de 1.000 ha em AREA_FLOOR). Um piso absoluto aqui não teria valor
// possível: os agrupamentos vão de 910 mil t (castanha-do-pará) a 2,17 bilhões de mil t
// (soja) — quatro ordens de grandeza. Pernambuco tem 1.000 t de soja, o que passaria
// folgado em qualquer absoluto razoável, e é 0,00005% da soja do país.
//
// 0,01% medido em produção 2026-09-07 sobre os 10 agrupamentos calculáveis: coeficientes
// acima de 100% se concentram abaixo de 0,001% de participação (7 de 11 linhas, mediana
// 747%), somem a partir de 0,01% (zero em 63 linhas entre 0,01% e 0,5%) e a única
// exceção acima do piso é São Paulo na soja — 127,9% com 2,9% da produção nacional, que
// é o porto de Santos reexportando, exatamente o caso legítimo que o aviso do card
// descreve. O piso separa o artefato do fenômeno, e não os dois do resto.
window.PRODUCAO_FLOOR = { minShare: 0.0001 };

// A calibração do piso do PREÇO MÉDIO por parceiro, em mil t (a unidade que o serializer
// entrega). Espelha `_PARTNER_PRICE_FLOOR` no serializers.py, que é quem APLICA o corte
// — o SQL não tem LIMIT e o `head` do serializer é o top-N, então um piso a jusante
// receberia uma página já feita só de artefatos. Aqui os números existem para a nota
// poder enunciar a regra que o servidor aplicou, e o teste de paridade prende os dois.
window.PARTNER_PRICE_FLOOR = { minShare: 0.00001, minAbs: 0.1 };

// A calibração do piso do PREÇO FOB de uma UF em "Preço: porteira vs. FOB", em kg (a unidade
// de `belowFloor[].weightKg`). Espelha `_FOB_PRICE_FLOOR` no seam_cross.py, que é quem APLICA
// o corte, ano a ano, e a medição que o justifica mora lá; aqui os números existem para a nota
// enunciar a regra que o servidor aplicou, e o teste de paridade prende os dois. A metade
// relativa compara a UF com o que o BRASIL exportou do agrupamento no mesmo ano, não com a
// soma das linhas: por isso o servidor usa `materiality_floor_against_whole`, e não esta
// `materialityFloor`, feita para rankings.
window.PRICE_SPREAD_FLOOR = { minShare: 0.001, minAbs: 100000 };

// Below this share of the value, an implied price is NAMED on screen: it divides only the value
// of the rows that carry both measures, so it describes part of what was traded. Calibrated in
// Parceiros (v1.70.0: of the 247 partners with material weight, 75.3% sit above 95% and the
// tail reaches 56%) and shared with the per-product series since v1.108.10 (UN Comtrade with
// Brazil as reporter: 36 of 1,401 code-years below 90%, measured 2026-11-23), so the two
// screens cannot drift apart. `null < 0.9` is true in JS, hence the type test: an UNKNOWN share
// must never be named as a low one.
window.PRICED_SHARE_MIN = 0.9;
window.pricedShareLow = (c) => Number.isFinite(c) && c < window.PRICED_SHARE_MIN;

// A share as a percentage with at least one significant digit. fmtPct's fixed decimals print
// a coverage of 0.03% as "0,0%", which reads as nothing at all behind the price: the rounding
// re-creates a zero the data does not have. Measured on prod 2026-11-23, every reporter:
// 440310 in 2022 has 0.03% of its value behind its price. Below 1% it adds the decimals the
// first significant digit needs; `minDigits` is the floor (2 in the CSV, like its share column).
window.fmtPctSig = (x, minDigits = 1) => {
  if (!Number.isFinite(x)) return '—';
  const pct = Math.abs(x * 100);
  const digits = pct > 0 && pct < 1 ? Math.max(minDigits, Math.ceil(-Math.log10(pct))) : minDigits;
  return window.fmtPct(x, digits);
};

// A cumulative share (a running total down a ranking, the N largest's share) that never reads
// "100%" while a unit is still outside it: the mirror of the zero fmtPctSig keeps from
// appearing. fmtPct's one decimal rounds 99,97% up to "100,0%", a whole the data does not have
// (Concentração, PAM · açaí, 2025: "100,0%" at #9 of 16 UFs, v1.108.27). Short of the whole it
// adds decimals until the rounding stays below 100%; `complete` (every unit added) prints the
// whole as it is. Below 5·10⁻¹³ % the remainder is past what a double tells apart from the
// whole, and the plain rounding stands. `minDigits` is the floor, as in fmtPctSig: 0 for a
// display of whole percentages (the donut's legend, v1.108.29), where 99,5% already reads "100%".
window.fmtPctCum = (x, complete, minDigits = 1) => {
  if (!Number.isFinite(x)) return '—';
  if (complete || !(x < 1)) return window.fmtPct(x, minDigits);
  let digits = minDigits;
  while (digits < 12 && Number((x * 100).toFixed(digits)) >= 100) digits += 1;
  return Number((x * 100).toFixed(digits)) >= 100 ? window.fmtPct(x, minDigits) : window.fmtPct(x, digits);
};

// A part of a whole (one quality marca's share of the acervo, one segment of a 100%-stacked
// bar) that rounds neither to zero nor to the whole: below half it keeps the first significant
// digit (fmtPctSig), from half on the digits that keep it short of 100% while another part is
// above zero (fmtPctCum). Each guard alone covers one end: through fmtPctSig alone, a product
// at 99,98% "Sem ressalva" would read "100,0%". The two agree between 1% and 99,95%. The
// quality views write every marca's share through it (v1.108.28). Measured on prod 2026-11-29
// with every marca selected: every banco has product segments above zero and under 0,05% (the
// PEVS chart alone draws 26), and none has one between 99,95% and 100% — that end is reached
// by narrowing the marcas, which renormalizes each product's bar. `minDigits` is the floor of
// both guards (0 in the donut's legend, v1.108.29, whose whole percentages put the high end at
// 99,5%): the two then agree between 1% and 99,5%, where a whole percentage prints as before.
window.fmtPctPart = (x, minDigits = 1) => (Number.isFinite(x) && x >= 0.5
  ? window.fmtPctCum(x, false, minDigits)
  : window.fmtPctSig(x, minDigits));

// Diferença entre duas medidas, preservando a ausência. Para grandezas que já são
// percentuais (uma participação de mercado, por exemplo), onde a variação se declara em
// PONTOS PERCENTUAIS e não em variação relativa — deltaPct responderia outra pergunta.
window.diffPresent = (a, b) => {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return a - b;
};

// Variação entre dois extremos, em PERCENTUAL — ou `null` quando a pergunta não tem
// resposta. Não tem resposta quando falta um dos extremos, ou quando a base não é
// positiva: nesses casos a razão é indefinida, e o `: 0` que estava aqui antes a
// respondia com "não variou". Os formatadores (fmtSigned/numBR/pctBR) já renderizam
// null como '—', então devolver null é o que faz a tela dizer a verdade.
//
// A INCOMENSURABILIDADE entre moedas (nominal cruzando uma reforma monetária) NÃO é
// tratada aqui de propósito: ela não é ausência, e o usuário precisa do MOTIVO, não
// só de um traço. Quem decide isso é window.spanComparable, com a fronteira vinda do
// seed historical_currency_factors via /api (nunca um 1994 chumbado no código).
window.deltaPct = (v0, vT) => {
  if (!Number.isFinite(v0) || !Number.isFinite(vT) || v0 <= 0) return null;
  return ((vT - v0) / v0) * 100;
};

// A segunda razão para uma variação não ter resposta: os extremos EXISTEM mas estão em
// MOEDAS DIFERENTES. Em valores nominais, 1974 está em mil cruzeiros e 2024 em reais;
// a razão entre eles é aritmeticamente exata e semanticamente lixo (+5.237.412.820.780.295%
// para o abacaxi, medido em produção). `breaks` são os anos de reforma que o backend
// manda em snapshot.valueEraBreaks — VAZIO em toda convenção deflacionada ou em moeda
// estrangeira, então esta checagem só morde onde deve.
window.spanComparable = (y0, yT, breaks) => {
  const cortes = (breaks || []).filter((b) => Number.isFinite(y0) && Number.isFinite(yT) && y0 < b && b <= yT);
  if (!cortes.length) return null;
  const de = Math.min(...cortes), ate = Math.max(...cortes);
  return de === ate
    ? `moeda mudou em ${de} — valores nominais não são comparáveis`
    : `moeda mudou ${cortes.length}× (${de}–${ate}) — valores nominais não são comparáveis`;
};

// O primeiro ano da ÚLTIMA moeda dentro da janela [y0, yT], ou null quando nenhuma
// reforma a corta. spanComparable recusa uma razão que atravessa a reforma; uma tela que
// precisa de um ano-base (índice 100, variação acumulada, crescimento médio, correlação)
// parte daqui em vez de recusar tudo, e diz que partiu. `breaks` vem vazio em convenção
// deflacionada ou em moeda estrangeira, então isto só age em valores nominais em R$.
window.currentEraStart = (y0, yT, breaks) => {
  const cortes = (breaks || []).filter((b) => Number.isFinite(y0) && Number.isFinite(yT) && y0 < b && b <= yT);
  return cortes.length ? Math.max(...cortes) : null;
};

// O ano mais recente de um banco mensal pode estar INCOMPLETO (o COMEX em setembro cobre
// 8 meses). Devolve { ano, meses } quando `ano` é esse ano parcial, senão null. A regra do
// produto é a do Visão geral: a conta segue a janela escolhida, com o ano parcial dentro,
// e a tela MARCA esse ano e diz que a comparação com anos completos não é direta.
// `meses` pode vir null (o servidor não informou): a tela diz "parte do ano".
window.anoParcial = (bancoId, ano) => {
  const meta = window.dataStore && window.dataStore.meta ? window.dataStore.meta(bancoId) : null;
  const latest = meta && meta.latest;
  if (!latest || latest.yearComplete !== false || ano == null) return null;
  if (latest.completeYear != null && ano <= latest.completeYear) return null;
  return { ano, meses: latest.monthsInLatestYear || null };
};

// O ano que um corte de UM ano mede (um ranking por UF, um mapa, uma composição), escrito como
// a tela o mostra (v1.108.25). Esses cartões escreviam o período inteiro: o leitor por UF
// (/api/product-uf) soma o ano mais recente do período com dado do produto, e o Perfil do
// produto dizia "Ranking de UFs criadoras · 2015–2024" sobre o efetivo de 2024 só. Um ano
// parcial leva a marca do Visão geral. Sem ano (leitura vazia, servidor anterior ao campo,
// período sem dado) devolve null, e a tela não escreve ano nenhum em vez de escrever o período.
window.rotuloDoAno = (bancoId, ano) => {
  if (!Number.isFinite(ano)) return null;
  return window.anoParcial(bancoId, ano) ? `${ano} (parcial)` : String(ano);
};

// Os cortes de moeda do banco ativo, lidos do snapshot já carregado. Um banco ainda
// sem snapshot devolve [] — sem checagem é o comportamento antigo (permissivo), nunca
// um KPI em branco por causa de um dado auxiliar que não chegou.
window.valueEraBreaksFor = (bancoId) => {
  const snap = window.dataStore && window.dataStore.get ? window.dataStore.get(bancoId) : null;
  return (snap && snap.valueEraBreaks) || [];
};

// Os meses que a convenção ativa não alcança (COMEX: o último mês antes de o índice de
// correção entrar; € sem correção antes de 1999), lidos do snapshot já carregado
// (v1.79.0). Sem snapshot, sem lacuna conhecida: null — nunca uma nota inventada.
window.valueGapFor = (bancoId) => {
  const snap = window.dataStore && window.dataStore.get ? window.dataStore.get(bancoId) : null;
  return (snap && snap.valueGap) || null;
};

// A coluna CORRIGIDA que uma convenção pede: 'val_real_ipca_brl' para R$ · IPCA. Espelha
// webapi/format.monetary_column, mas só para as colunas com mês-base — Nominal (ou uma
// correção desconhecida) devolve null, porque um valor nominal está a preços do próprio ano.
const _INDICE_NA_COLUNA = { 'IPCA': 'ipca', 'IGP-M': 'igpm', 'IGP-DI': 'igpdi', CPI: 'cpi', HICP: 'hicp' };
const _MOEDA_NA_COLUNA = { BRL: 'brl', USD: 'usd', EUR: 'eur' };
window.valueColumnFor = (conv) => {
  const indice = conv && _INDICE_NA_COLUNA[conv.correction];
  const moeda = conv && _MOEDA_NA_COLUNA[conv.currency];
  return indice && moeda ? `val_real_${indice}_${moeda}` : null;
};

// O mês a cujos preços estão os valores corrigidos (v1.105.0): `{ column, month: 'AAAA-MM',
// fxDate }`, lido do snapshot já carregado, ou null. Só devolve a base quando ela data a
// coluna que a convenção pede — um snapshot de outra convenção, ou uma coluna que o servidor
// trocou por falta da pedida, não empresta o mês dele. Sem base, quem escreve a frase cai no
// texto que não nomeia o mês (window.precosDe), nunca num mês adivinhado.
window.priceBaseFor = (bancoId, conv) => {
  const snap = window.dataStore && window.dataStore.get ? window.dataStore.get(bancoId) : null;
  const pb = snap && snap.priceBase;
  const alvo = conv || (window.dataStore && window.dataStore.conv ? window.dataStore.conv() : null);
  const coluna = window.valueColumnFor(alvo);
  return pb && coluna && pb.column === coluna ? pb : null;
};

// O primeiro e o último ano que uma soma de vários anos de fato SOMA (v1.105.0): os da janela
// [y0, y1] com valor PRESENTE em `valueKey`. Uma soma pula a ausência calada — os anos que a
// convenção não alcança (IPCA antes de 1980, euro antes de 1999) ficam fora dela —, então o
// período escrito ao lado da soma sai das mesmas linhas somadas, não da janela pedida. Um zero
// presente conta: é medida. Sem ano com valor, null, e a tela não afirma período nenhum.
window.faixaComValor = (rows, yearKey, valueKey, y0, y1) => {
  let primeiro = null;
  let ultimo = null;
  for (const r of rows || []) {
    const ano = r ? r[yearKey] : null;
    const v = r ? r[valueKey] : null;
    if (ano == null || v == null || !Number.isFinite(Number(ano)) || !Number.isFinite(Number(v))) continue;
    const y = Number(ano);
    if ((y0 != null && y < y0) || (y1 != null && y > y1)) continue;
    if (primeiro == null || y < primeiro) primeiro = y;
    if (ultimo == null || y > ultimo) ultimo = y;
  }
  return primeiro == null ? null : [primeiro, ultimo];
};

// A frase de uma variação que não existe porque a janela tem UM ano só da série: os dois
// extremos são o mesmo ponto (v1.108.25). Escrita uma vez, porque seis perspectivas a usam.
window.UNICO_ANO_NA_JANELA = 'único ano da série na janela';

// Names in a sentence: "A", "A e B", "A, B e C" — the panel's one prose list (v1.108.48).
// The multi-source views, MonetaryNotes and geoDrill each kept a private copy of it until
// then, the same code under three names; proseListGuard.test.jsx now fails on a new one.
// Read it at call time: MonetaryNotes and geoDrill load before this module (main.jsx), so a
// copy taken when they load would be undefined.
window.listaComE = (nomes) => (nomes.length < 2 ? nomes.join('')
  : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`);

// A sentence about the years [a, b] of a window, in the form its length asks for: "Nenhum ano
// de 2015–2024 tem dados" over a range, "O ano de 2024 não tem dados" over a single year. A
// one-year window read "Nenhum ano de 2024 …", as if 2024 held several years. `faixa` and
// `umAno` are the predicates of the two forms, e.g. 'tem dados.' and 'não tem dados.'.
window.nenhumAnoDe = (a, b, faixa, umAno) => (a === b
  ? `O ano de ${a} ${umAno}`
  : `Nenhum ano de ${a}–${b} ${faixa}`);

// Why a comparison's common base year is also its last year: the clause that follows the year
// in the note under the table, where the two growth columns have no second year to compare.
// Three causes, each in its own words:
//  - a window of one year: "é o único ano da série na janela";
//  - nominal R$ with a currency reform in the last year, which leaves the current currency a
//    single year of the window (`era`, window.currentEraStart): "é o único ano da janela na
//    moeda atual";
//  - the series compared (`nomes`) are above zero together only in the last year, as with a
//    município installed in it: "é o primeiro ano em que A e B estão acima de zero ao mesmo
//    tempo, e o último da janela", counted from the cut when there is one.
// The first sentence stood for all three, and it was false for the other two: Mato Grosso has
// soja in each of the nine years of 1985–1993, and the base is 1993 because the cruzeiro real
// starts there.
window.baseNoUltimoAno = (ano, { inicio, era = null, nomes = [] }) => {
  if (ano === inicio) return `é o ${window.UNICO_ANO_NA_JANELA}`;
  if (era === ano) return 'é o único ano da janela na moeda atual';
  const desde = era != null ? ` desde ${era}` : '';
  return nomes.length === 1
    ? `é o primeiro ano${desde} em que ${nomes[0]} está acima de zero, e o último da janela`
    : `é o primeiro ano${desde} em que ${window.listaComE(nomes)} estão acima de zero ao mesmo tempo, `
      + 'e o último da janela';
};

// A variação entre dois PONTOS, ciente das três razões de recusa: ausência, moeda e o mesmo
// ano. É o que as views chamam; window.deltaPct continua sendo o primitivo numérico puro.
// Dois extremos no MESMO ano são um ponto só (uma janela de um ano, ou uma série com um ano
// dentro dela), e a conta dava 0%: "+0,0% · 2024 vs. 2024", que afirma que nada mudou onde
// não há o que comparar (v1.108.25).
window.deltaPctIn = (p0, pT, breaks) => {
  if (!p0 || !pT) return null;
  if (p0.y === pT.y) return null;
  if (window.spanComparable(p0.y, pT.y, breaks)) return null;
  return window.deltaPct(p0.v, pT.v);
};

// A variação de UMA medida (`key`) entre dois pontos da série, com as recusas de deltaPctIn.
// Recebe o ponto inteiro, e não o número, porque sem o ano a regra do ano único não tem como
// agir: `deltaPct(prev.q, last.q)` com `prev` caindo em `last` dava o "+0%" de uma janela de
// um ano. Uma quantidade não tem moeda, então `breaks` só se passa para um valor.
window.deltaPctOf = (p0, pT, key, breaks = null) => (p0 && pT
  ? window.deltaPctIn({ y: p0.y, v: p0[key] }, { y: pT.y, v: pT[key] }, breaks)
  : null);

// O subtítulo de um KPI que compara o último ano da janela com o anterior: "2025 vs. 2024";
// com um ano só da série na janela, "2024 · único ano da série na janela", nunca "2024 vs.
// 2024" (v1.108.25); sem ano nenhum, "sem dados na janela", as palavras de window.peakOf.
// `p0` é o penúltimo ponto, ou null; um p0 no ano de pT é o mesmo ponto. `tag` escreve o ano
// (o Visão geral marca o ano parcial).
window.subVsAnterior = (p0, pT, tag = (y) => String(y)) => {
  if (!pT || pT.y == null) return 'sem dados na janela';
  if (!p0 || p0.y == null || p0.y === pT.y) return `${tag(pT.y)} · ${window.UNICO_ANO_NA_JANELA}`;
  return `${tag(pT.y)} vs. ${tag(p0.y)}`;
};

// POR QUE a variação entre dois extremos não pôde ser calculada — em pt-BR, pronto
// para concatenar no título. Devolve null quando ela PÔDE ser calculada, então o call
// site não precisa de condicional. Um traço sozinho ("Variação acumulada: —") deixa o
// pesquisador sem saber se o dado falta, se a base é zero ou se a tela quebrou; o
// motivo é a diferença entre uma recusa honesta e um silêncio.
// `motivo` (opcional) diz POR QUE um ano não tem valor na convenção — (ano) → frase ou
// null, montado por window.valueGapMotivo a partir do valueGap do snapshot (v1.80.0):
// "sem valor em 1974 nesta convenção — a série do IPCA não alcança esse ano".
window.deltaWhyNot = (p0, pT, breaks, motivo = null) => {
  // Um extremo sem ano não existe: a série vazia chega aqui como o ponto de reserva de quem
  // chama ({ y: null }), e a frase saía "sem valor em null nesta convenção".
  if (!p0 || !pT || p0.y == null || pT.y == null) return 'série sem extremos';
  // A moeda vem ANTES da ausência: quando os dois extremos existem mas em moedas
  // diferentes, o motivo verdadeiro é a reforma, não a falta de dado.
  const moeda = window.spanComparable(p0.y, pT.y, breaks);
  if (moeda) return moeda;
  const semValor = (y) => {
    const porque = typeof motivo === 'function' ? motivo(y) : null;
    return porque ? `sem valor em ${y} nesta convenção — ${porque}` : `sem valor em ${y} nesta convenção`;
  };
  // Os dois extremos no mesmo ano são um ponto só (deltaPctIn): sem valor nele, o motivo é o
  // desse ano; com valor, não há um segundo ano a comparar (v1.108.25).
  if (p0.y === pT.y) return Number.isFinite(pT.v) ? window.UNICO_ANO_NA_JANELA : semValor(pT.y);
  if (window.deltaPct(p0.v, pT.v) != null) return null;
  if (!Number.isFinite(p0.v)) return semValor(p0.y);
  if (p0.v <= 0) return `valor nulo em ${p0.y}`;
  if (!Number.isFinite(pT.v)) return semValor(pT.y);
  return 'extremos não comparáveis';
};

// O título completo de uma métrica de variação: o número quando existe, o traço MAIS o
// motivo quando não existe. Centralizado para que as quatro perspectivas que mostram
// "Variação acumulada" não divirjam na forma de recusar.
window.deltaTitle = (rotulo, p0, pT, opts = {}) => {
  const { digits = 0, breaks = null, motivo = null } = opts;
  const why = window.deltaWhyNot(p0, pT, breaks, motivo);
  const valor = window.fmtSigned(window.deltaPctIn(p0, pT, breaks), digits);
  return why ? `${rotulo}: ${valor} · ${why}` : `${rotulo}: ${valor}`;
};

// Média que IGNORA os ausentes (não os conta como zero no numerador nem no
// denominador). null quando nada existe — 'sem média', não 'média zero'.
window.meanPresent = (values) => {
  const presentes = (values || []).filter((v) => Number.isFinite(v));
  return presentes.length ? presentes.reduce((s, v) => s + v, 0) / presentes.length : null;
};

// A DIREÇÃO de uma variação para o KPI: true (subiu), false (caiu) ou `null` — que
// não é "caiu", é "não há variação a apontar". Irmão de deltaColor: mesma pergunta,
// saída para a seta em vez de para a cor.
//
// Existe porque cada call site respondia isso à mão, de três formas diferentes e
// todas erradas na ausência: `d >= 0` (null vira VERDE), `d != null && d >= 0` (null
// vira FALSE, e o átomo lê false como vermelho) e — pior — comparando as MEDIDAS
// CRUAS em vez da variação (`last.q >= prev.q`), que colore a seta a partir de uma
// grandeza diferente da que o número mostra. As três só divergem onde importa.
window.deltaUp = (d) => (Number.isFinite(d) ? d >= 0 : null);

// A cor de uma variação: verde/vermelho quando ela EXISTE, neutra quando não. Existe
// porque `null >= 0` é true em JS — a comparação ingênua pintava o travessão de uma
// métrica indisponível com a cor de crescimento positivo.
window.deltaColor = (v) =>
  (!Number.isFinite(v) ? 'var(--fg-4)' : v >= 0 ? 'var(--ok)' : 'var(--err)');

// ── Índice base 100 ────────────────────────────────────────────────────
// O ano-base de um gráfico "base 100" tem de ser um ano em que TODAS as séries
// exibidas têm medida. Antes, cada série era indexada pelo seu próprio primeiro ponto
// da janela e, quando esse ponto faltava, o `: 0` fazia a série INTEIRA virar uma reta
// no zero — sem número suspeito na tela, só uma linha plausível e falsa. Comparar duas
// séries indexadas a anos-base DIFERENTES também não compara nada, então a base é uma
// só, comum, e o rótulo do gráfico diz qual é.
window.commonBaseYear = (seriesList, key = 'v') => {
  const listas = (seriesList || []).map((pts) =>
    new Set((pts || []).filter((d) => Number.isFinite(d && d[key]) && d[key] > 0).map((d) => d.y)));
  if (!listas.length || listas.some((s) => s.size === 0)) return null;
  const [primeira, ...resto] = listas;
  const comuns = [...primeira].filter((y) => resto.every((s) => s.has(y)));
  return comuns.length ? Math.min(...comuns) : null;
};

// Indexa uma série a 100 no ano-base, PRESERVANDO a ausência (ano sem medida continua
// sem ponto, virando lacuna). Base ausente ⇒ a série inteira é ausente — o que a tela
// mostra como "sem linha", nunca como uma linha no zero.
window.indexTo100 = (pts, baseYear, key = 'v') => {
  const base = (pts || []).find((d) => d.y === baseYear);
  const b = base && base[key];
  return (pts || []).map((d) => ({
    y: d.y,
    v: window.scalePresent(window.ratioPresent(d[key], b), 100),
  }));
};

// ── Series statistics ──────────────────────────────────────────────────
// Pearson correlation between two equal-intent arrays (truncated to the shorter length).
// Correlação de Pearson — ou `null` quando não há base para calculá-la.
//
// Devolvia 0 nos dois casos degenerados, e 0 é uma AFIRMAÇÃO forte: "estas duas séries
// não têm relação alguma". A verdade nos dois é "não há como dizer". Medido na tela: com
// a janela em 2023–2024 há UM par de crescimento, e a matriz inteira do PEVS mostrava
// "0,00" entre madeira, carvão e lenha — descorrelação perfeita, declarada com duas
// casas decimais, sobre um único ponto.
//
// Os dois casos:
// Só o caso da FALTA DE DADOS muda. A variância zero segue devolvendo 0, e não por
// omissão: a permissão que a cobre em absenceGuard.test.js argumenta que uma série plana
// é uma propriedade MEDIDA, não um dado que falta, e que "correlação 0 = sem relação
// linear" é a leitura convencional ali. Discordar disso seria outra discussão; o defeito
// medido não depende dela, e sobrescrever uma decisão deliberada de passagem seria pior
// que o defeito.
window.pearson = (a, b) => {
  const n = Math.min(a.length, b.length);
  if (n < 2) return null;
  const ma = a.reduce((s, x) => s + x, 0) / n;
  const mb = b.reduce((s, x) => s + x, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { const xa = a[i] - ma, xb = b[i] - mb; num += xa * xb; da += xa * xa; db += xb * xb; }
  return (da && db) ? num / Math.sqrt(da * db) : 0;
};

// Year-aware Pearson on YoY growth: aligns the two point series by their YEAR
// (point.y), NOT by array index, then correlates growth over the common,
// calendar-adjacent year pairs. (O pareamento por ÍNDICE que existia antes desalinhava
// assim que uma série tinha lacuna interna de ano; foi removido na v1.51.0 junto com o
// helper morto que o alimentava.) Para séries sem lacuna e nos mesmos anos, o resultado
// é idêntico ao daquele caminho.
window.pearsonByYear = (ptsA, ptsB, key = 'v') => {
  const ma = new Map((ptsA || []).map(d => [d.y, d[key]]));
  const mb = new Map((ptsB || []).map(d => [d.y, d[key]]));
  const years = [...ma.keys()].filter(y => mb.has(y)).sort((x, y) => x - y);
  const ga = [], gb = [];
  for (let i = 1; i < years.length; i++) {
    if (years[i] - years[i - 1] !== 1) continue;  // growth only across adjacent years
    const a0 = ma.get(years[i - 1]), a1 = ma.get(years[i]);
    const b0 = mb.get(years[i - 1]), b1 = mb.get(years[i]);
    // Um par sem crescimento DEFINIDO (extremo ausente ou base não-positiva) é
    // DESCARTADO, não empurrado como 0. Injetar zeros inventava pares "sem
    // variação" e puxava a correlação para dentro — a série de 1974-79 sem
    // deflator viraria seis anos de "cresceu 0%" correlacionando com qualquer coisa.
    const gaV = window.deltaPct(a0, a1), gbV = window.deltaPct(b0, b1);
    if (gaV == null || gbV == null) continue;
    ga.push(gaV / 100);
    gb.push(gbV / 100);
  }
  return window.pearson(ga, gb);
};

// Compound annual growth rate, in PERCENT, over `periods` intervals. `periods` MUST be
// the calendar-YEAR span (last.y - first.y), NOT the array length: per-product series are
// ragged (the backend emits only existing (code, year) rows, no padding to a common axis),
// so an internal year gap makes the element count smaller than the true span and would
// overstate the annualized rate. Derive it via window.spanYears(pts).
// A span of zero years (one point, or none) has no rate: null, never the 1-year fallback that
// stood here, which turned a one-year window into "CAGR +0,0%" (v1.108.25).
window.cagrPct = (v0, vT, periods) => {
  if (!(periods > 0)) return null;
  // Mesma guarda de deltaPct: sem os dois extremos, ou com base não-positiva, a taxa
  // é indefinida — devolve null ('—' na tela), nunca 0 ("cresceu 0% ao ano").
  if (!Number.isFinite(v0) || !Number.isFinite(vT) || v0 <= 0) return null;
  return (Math.pow(vT / v0, 1 / periods) - 1) * 100;
};
// Accumulated change from v0 to vT, in PERCENT, over `periods` calendar years — null when the
// pair is not comparable, and null over zero years: two extremes in one year are one point, and
// "Variação acumulada +0%" claimed a stability nobody measured (v1.108.25). The span is the same
// argument cagrPct takes, so the two columns cannot disagree about it.
window.accumPct = (v0, vT, periods) => (periods > 0 ? window.deltaPct(v0, vT) : null);
// Calendar-year span of a year-sorted points array (last.y - first.y) — the correct
// `periods` argument for cagrPct and accumPct. 0 for a single or empty series: there is no span,
// and the `|| 1` that stood here made one up. Centralizes the expression so ViewProductCompare
// and ViewCrossSource cannot drift apart.
window.spanYears = (pts) => {
  const a = pts || [];
  const s = a.length ? a[a.length - 1]?.y - a[0]?.y : 0;
  return Number.isFinite(s) && s > 0 ? s : 0;
};
// Per-year stacked total max across ragged layers, aligned BY YEAR (.y) not by array
// index. Layers can differ in length (a product introduced later has a shorter series),
// so index-summing either throws on the short layer (`l.data[i]` undefined) or silently
// drops the longer layer's tail years. Mirrors the StackedArea axis-max computation.
window.stackYearMax = (layers, key = 'v') => {
  const totals = {};
  (layers || []).forEach((l) => (l.data || []).forEach((d) => {
    const v = Number(d[key]);
    if (Number.isFinite(v)) totals[d.y] = (totals[d.y] || 0) + v;
  }));
  return Math.max(0, ...Object.values(totals));
};

// Ordinary-least-squares linear trend over points keyed by `.y` (x = year) and a
// value key. Returns { slope, intercept, predict(x), line } where `line` is the
// two endpoints [{y:xmin,…},{y:xmax,…}] ready to plot as a straight dashed trace
// (the "linha de tendência" overlay). Returns null when fewer than 2 finite points
// or zero x-variance — the caller then simply draws no trend line.
window.linearFit = (pts, key = 'v') => {
  const xs = [], ys = [];
  (pts || []).forEach((d) => {
    // `Number(null) === 0` e `Number.isFinite(0)` é true: o par (ano, null) passava
    // por esta peneira COMO ZERO e puxava a reta para baixo — a tendência da PAM em
    // BRL/IPCA era ajustada sobre seis anos de zero que ninguém mediu. Descartar a
    // ausência ANTES de converter é o que separa "não medido" de "medido zero".
    if (d == null || d[key] == null) return;
    const x = Number(d.y), y = Number(d[key]);
    if (Number.isFinite(x) && Number.isFinite(y)) { xs.push(x); ys.push(y); }
  });
  const n = xs.length;
  if (n < 2) return null;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx; num += dx * (ys[i] - my); den += dx * dx; }
  if (!den) return null;
  const slope = num / den;
  const intercept = my - slope * mx;
  const predict = (x) => slope * x + intercept;
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  return { slope, intercept, predict, line: [{ y: x0, [key]: predict(x0) }, { y: x1, [key]: predict(x1) }] };
};

// Correlation-cell tint. Positive → institutional green, negative → terracotta
// error token, alpha scaled by |r| (0.12 floor → 0.72 at |r|=1). Token-driven
// via color-mix so it tracks the palette — never a raw rgba() literal.
window.corrColor = (r) => {
  // TRÊS estados, pelo mesmo motivo de deltaUp: `null >= 0` é true em JS, então uma
  // correlação INEXISTENTE vinha pintada de verde — fraca, mas positiva. Sem base para
  // correlacionar, a célula é neutra.
  if (!Number.isFinite(r)) return 'var(--bg-surface-2)';
  const token = r >= 0 ? 'var(--ok)' : 'var(--err)';
  const pct = Math.round((0.12 + Math.abs(r) * 0.6) * 100);
  return `color-mix(in srgb, ${token} ${pct}%, transparent)`;
};
