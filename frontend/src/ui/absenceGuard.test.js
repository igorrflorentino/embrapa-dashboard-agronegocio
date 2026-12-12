// absenceGuard.test.js — a VARREDURA que impede a instância nº 16.
//
// A v1.49.0 encontrou o mesmo defeito em 15 pontos: `x ? a/x : 0` — responder ZERO a uma
// pergunta INDEFINIDA. Corrigi os 15 e centralizei as primitivas em seriesUtils. Mas o
// padrão desta base de código é justamente esse: em TODOS os casos a regra certa já
// existia em algum lugar e não tinha se propagado (o Gini recusava com "n/d" 27 linhas
// antes do HHI que não recusava; `price` já preservava `None` no serializer; o
// `latestYearComplete` já resolvia isto na outra ponta da série).
//
// Sem guarda, o 16º é questão de tempo. Este arquivo falha quando um call site NOVO
// reintroduz a forma, e obriga quem o escreveu a ou usar as primitivas, ou registrar aqui
// por que aquele caso é benigno. É o mesmo idioma de test_filter_axes_wiring.py e
// producers.axes.wiring.test.js — varrer o domínio, não somar casos.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';

const AQUI = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(AQUI, '..');

function fontes(dir) {
  const saida = [];
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) { saida.push(...fontes(caminho)); continue; }
    if (!/\.jsx?$/.test(nome) || /\.test\./.test(nome)) continue;
    saida.push(caminho);
  }
  return saida;
}

// ── O que conta como benigno, e POR QUÊ ──────────────────────────────────────
// Cada entrada é um trecho literal + a razão. Uma razão só é aceitável se o zero for
// MEDIDO (uma contagem de verdade) ou se não houver divisão por medida ausente.
// "Não deu problema até agora" NÃO é razão.
const PERMITIDOS = [
  // ── Os `= ... || 1;` que são GEOMETRIA, não afirmação ──────────────────────
  // O total mascarado é legítimo quando o resultado vira desenho: um total zero desenha
  // nada, e nada é o certo. É ilegítimo quando vira NÚMERO NA TELA — foi por isso que os
  // outros seis do mesmo padrão foram corrigidos, não permitidos.
  {
    trecho: 'const span = max - min || 1;',
    razao: 'Sparkline: `span` é a ESCALA VERTICAL do traço, não um valor exibido. Série ' +
           'plana tem span 0, e dividir por 1 desenha a linha reta que é a leitura certa ' +
           'dela — nenhum número sai daqui para a tela.',
  },
  {
    trecho: 'const total = data.reduce((s, d) => s + val(d), 0) || 1;',
    razao: 'Donut: `total` normaliza os ÂNGULOS das fatias. Quem decide se existe ' +
           'composição é o chamador — e desde a v1.61.0 os quatro chamadores devolvem ' +
           'lista vazia quando não há total, então o Donut nunca recebe um anel de zeros.',
  },
  {
    trecho: 'const total = sorted.reduce((s, v) => s + v, 0) || 1;',
    razao: 'LorenzCurve: `total` normaliza o eixo acumulado da CURVA. Um conjunto vazio ' +
           'desenha a diagonal, que é a leitura correta de "sem desigualdade medida"; a ' +
           'afirmação numérica ao lado é o Gini, que recusa com "n/d" por conta própria.',
  },
  {
    trecho: "v >= 1000 ? _nf(v / 1000, 1) + ' bi'",
    razao: 'ViewPartners: troca de ESCALA (bi vs mi), não guarda de denominador — o `: 0` ' +
           'que o padrão casa é o argumento de casas decimais do _nf, não um fallback.',
  },
  {
    trecho: 'allProducts.length ? (selectedProducts.length / allProducts.length) : 0',
    razao: 'dataFilters.productShare: denominador é uma CONTAGEM de produtos. Zero produtos ' +
           'no banco realmente é participação zero, não ausência de medida.',
  },
  {
    trecho: 'return (da && db) ? num / Math.sqrt(da * db) : 0;',
    razao: 'seriesUtils.pearson: variância zero é uma propriedade MEDIDA da série (ela é ' +
           'plana), não um dado que falta. Correlação 0 = "sem relação linear" é a leitura ' +
           'convencional e honesta aqui.',
  },
  {
    trecho: 'const max = positives.length ? positives[positives.length - 1] : 0;',
    razao: 'BrazilTileMap: é um MÁXIMO sobre uma lista já filtrada para positivos, sem ' +
           'divisão. Lista vazia → escala vazia, que o coroplético pinta como "sem dado".',
  },
];

// Ternário cujo ramo verdadeiro divide e cujo ramo falso é 0.
const RAZAO_FALLBACK = /\?[^?:\n]*\/[^?:\n]*:\s*0(?![.0-9])/;
// Denominador mascarado: `/ (algo || 1)`.
const DENOMINADOR_MASCARADO = /\/\s*\([^()\n]*\|\|\s*1\s*\)/;

// O MESMO denominador mascarado, uma linha antes: `const total = ... || 1;` e a divisão
// depois. Escapava da regex acima, que exige o `|| 1` dentro da própria divisão — e foi
// exatamente por aí que a concentração top-N devolvia "0%" para um conjunto vazio, no
// mesmo arquivo em que o HHI já recusava com null, 20 linhas acima.
//
// O `|| 1` é LEGÍTIMO quando o resultado vira geometria (largura de barra, ângulo de
// fatia, amplitude de sparkline): ali um total zero desenha nada, e nada é o certo. É
// ilegítimo quando o resultado vira NÚMERO NA TELA, porque "0% concentrado" se lê como
// "perfeitamente disperso" — a afirmação oposta de "não há o que concentrar".
const TOTAL_MASCARADO = /\b(?:const|let|var)\s+\w+\s*=[^;\n]*\|\|\s*1\s*;/;

// ── AS DUAS FAMÍLIAS QUE ESCAPARAM DA VARREDURA ACIMA ────────────────────────
//
// A varredura das 22 perspectivas (v1.61.0–v1.67.0) achou 15 defeitos, e duas famílias
// passaram por TODAS as guardas existentes:
//
//   1. Aritmética CRUA sobre uma medida que pode faltar — `null * fator`,
//      `Math.round(null)` e `null / fator` são todos 0 em JS. Três instâncias, três
//      versões. As regex acima procuram RAZÕES (`x ? a/x : 0`, `|| 1`), e nenhuma delas
//      é uma razão: multiplicar e arredondar não são dividir.
//   2. `.toFixed()` sobre um valor anulável — `null.toFixed` LEVANTA, e derrubou a
//      perspectiva inteira duas vezes (Comparação entre fontes, na v1.66.1).
//
// As duas famílias têm a mesma origem: um contrato virou anulável e os consumidores dele
// não foram varridos. Estas varreduras são o passo que faltava nesse procedimento.

// Os campos que os serializers emitem por uma função ANULÁVEL. A lista é derivada do
// Python em tests/test_absence_contract_fields.py, que falha se ela divergir — assim ela
// não apodrece quando um serializer novo emitir outro campo anulável.
// `q`, `vPriced` and `qPriced` (the per-product series) reach their dict through a local
// variable, a form the derivation recognizes only since v1.108.10: `q` was nullable since
// v1.108.8, and the per-product CSV's `(d.q || 0)` went through this sweep unseen. `shareV`
// (Valor agregado) came in the same way; its function returns null whole before it could emit
// it null, and listing it only makes the sweep check who reads it.
// `q_mass`, `q_vol` and `q_count` (products by UF and by município) and `areaHa` and `prodT`
// (Produtividade) are nullable since v1.108.26: until then `_num` zeroed them on the server, so
// a herd counted in heads carried a mass of 0, and the sweep had nothing to look at.
// `w` (the weight of an industrialization level in Valor agregado) is nullable since v1.108.40:
// it was `wt.get(y, 0.0)`, a weight of 0 kg for a year whose shipments carried none.
// The UF and município grids carry the same `q_mass`/`q_vol` and the two count totals,
// `q_count_stock`/`q_count_flow`, all nullable once the grids stopped going through `_num`
// too: a family the place has no row of is absent, and the client sums it with addPresent.
const CAMPOS_ANULAVEIS = [
  'areaHa', 'coefPct', 'fobPricedShare', 'gatePricedShare', 'markup', 'price', 'pricedShare',
  'prodT', 'production', 'productionCrop', 'productionExtractive', 'q', 'q_count', 'q_count_flow',
  'q_count_stock', 'q_mass', 'q_vol', 'qPriced', 'share', 'shareV', 'v', 'vPriced', 'value',
  'valueShare', 'w', 'yieldKgHa', 'yieldShare',
];
const _campos = CAMPOS_ANULAVEIS.join('|');

// `<algo>.<campo anulável> * x` ou `/ x` — aritmética direta sobre o que pode faltar.
const ARITMETICA_CRUA = new RegExp(`\\.(?:${_campos})\\s*[*/]\\s*[A-Za-z0-9_$(]`);
// `Math.round(<algo>.<campo anulável>)` — Math.round(null) === 0.
const ARREDONDA_AUSENTE = new RegExp(`Math\\.round\\([A-Za-z_$][\\w$]*\\.(?:${_campos})\\b`);
// `<identificador ou índice>.toFixed(` — o receptor NÃO é uma expressão entre parênteses
// (essas sempre produzem número). É a forma exata dos dois crashes.
const TOFIXED_NU = /(?<!\))\b[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*|\[[^\]]+\])*\.toFixed\(/;

const PERMITIDOS_ARITMETICA = [
  {
    trecho: "width: (l.value / max * 100) + '%'",
    razao: 'ViewFlows: LARGURA DE BARRA, não número exibido — e `l.value` vem de ' +
           'serialize_flow, que usa _num sobre USD nominal do comércio (sem lacuna de ' +
           'índice). Geometria sobre um campo que não fica nulo.',
  },
  {
    trecho: 'const share = u.value / total;',
    razao: 'ViewConcentration: vive DENTRO do .map sobre ufSorted, filtrado a value > 0 — ' +
           'o corpo não roda com a lista vazia, e cada linha que chega tem valor positivo ' +
           'por construção. A divisão nunca vê ausência.',
  },
];

const PERMITIDOS_TOFIXED = [
  {
    trecho: "return (n >= 0 ? '+' : '') + n.toFixed(digits).replace('.', ',') + suffix;",
    razao: 'data.fmtSigned: a linha ANTERIOR é `if (n == null) return \'—\';`. O guarda ' +
           'existe, só não cabe na mesma linha — é o formatador central de variação, e ' +
           'recusar a ausência é literalmente a função dele.',
  },
  {
    trecho: "return 'US$ ' + n.toFixed(0);",
    razao: 'enrichment.fmtUsdShort: `const n = Number(v || 0)` no topo da função, então n ' +
           'é sempre número. O `|| 0` ali é sobre um TOTAL de matriz (contagem de valor ' +
           'agregado), não sobre uma medida que possa faltar.',
  },
  {
    trecho: "value: g.toFixed(2).replace('.', ','), ...giniBand(g) };",
    razao: 'ViewConcentration.giniInfo: só roda no ramo `count >= 2`, e window.gini ' +
           'devolve número sempre (0 nos casos degenerados, por decisão registrada). O ' +
           'ramo count < 2 devolve "n/d" sem tocar em g.',
  },
];

describe('varredura: aritmética crua sobre medida ausente', () => {
  const arquivos = [...fontes(join(SRC, 'ui')), ...fontes(join(SRC, 'charts')), ...fontes(join(SRC, 'data'))];

  it('a lista de campos anuláveis não está vazia (a varredura precisa de alvos)', () => {
    expect(CAMPOS_ANULAVEIS.length).toBeGreaterThan(5);
  });

  it('nenhum campo anulável entra em aritmética direta', () => {
    const achados = [];
    for (const caminho of arquivos) {
      readFileSync(caminho, 'utf-8').split('\n').forEach((linha, i) => {
        const t = linha.trimStart();
        if (t.startsWith('//') || t.startsWith('*')) return;
        if (!ARITMETICA_CRUA.test(linha) && !ARREDONDA_AUSENTE.test(linha)) return;
        if (linha.includes('Present(')) return;  // já passa por uma primitiva
        // Guarda na MESMA linha: o ternário que recusa a ausência antes de operar.
        if (/Number\.isFinite|== *null|!= *null/.test(linha)) return;
        if (PERMITIDOS_ARITMETICA.some((p) => linha.includes(p.trecho))) return;
        achados.push(`${relative(SRC, caminho)}:${i + 1}\n      ${linha.trim()}`);
      });
    }
    expect(achados, [
      'Aritmética direta sobre um campo que o serializer pode emitir NULO.',
      'Em JS `null * f`, `null / f` e `Math.round(null)` são todos 0 — o zero que o',
      'serializer acabou de recusar volta na tela. Use scalePresent / ratioPresent /',
      'roundPresent. Se o campo aqui não puder ser nulo, registre em',
      'PERMITIDOS_ARITMETICA com a razão.',
      '', ...achados,
    ].join('\n')).toEqual([]);
  });

  it('nenhum `.toFixed` sobre um receptor que pode ser nulo', () => {
    const achados = [];
    for (const caminho of arquivos) {
      readFileSync(caminho, 'utf-8').split('\n').forEach((linha, i) => {
        const t = linha.trimStart();
        if (t.startsWith('//') || t.startsWith('*')) return;
        if (!TOFIXED_NU.test(linha)) return;
        // Guarda na MESMA linha: o ternário que já recusa a ausência.
        if (/Number\.isFinite|== *null|!= *null/.test(linha)) return;
        if (PERMITIDOS_TOFIXED.some((p) => linha.includes(p.trecho))) return;
        achados.push(`${relative(SRC, caminho)}:${i + 1}\n      ${linha.trim()}`);
      });
    }
    expect(achados, [
      '`.toFixed()` sobre um identificador que pode ser null — e `null.toFixed` LEVANTA,',
      'derrubando a perspectiva inteira no error boundary (aconteceu duas vezes).',
      'Use numBR/pctBR, que já rendem "—", ou guarde na mesma linha com Number.isFinite.',
      'Uma expressão entre parênteses — `(a / b).toFixed(1)` — sempre produz número e',
      'não é sinalizada. Se o receptor aqui não puder ser nulo, registre em',
      'PERMITIDOS_TOFIXED com a razão.',
      '', ...achados,
    ].join('\n')).toEqual([]);
  });

  it('cada permissão declara uma razão de verdade', () => {
    for (const p of [...PERMITIDOS_ARITMETICA, ...PERMITIDOS_TOFIXED]) {
      expect(p.razao.length, `sem razão: ${p.trecho}`).toBeGreaterThan(60);
      expect(p.razao, `razão vazia: ${p.trecho}`).not.toMatch(/não deu problema|por enquanto|TODO/i);
    }
  });

  it('toda permissão ainda corresponde a código existente', () => {
    const todo = arquivos.map((c) => readFileSync(c, 'utf-8')).join('\n');
    for (const p of [...PERMITIDOS_ARITMETICA, ...PERMITIDOS_TOFIXED]) {
      expect(todo, `permissão obsoleta, remova: ${p.trecho}`).toContain(p.trecho);
    }
  });
});

describe('varredura: ausência não pode voltar a virar zero', () => {
  const arquivos = [...fontes(join(SRC, 'ui')), ...fontes(join(SRC, 'charts')), ...fontes(join(SRC, 'data'))];

  it('encontra os arquivos a varrer (a varredura precisa varrer algo)', () => {
    // Guarda do próprio varredor: se o glob quebrar, os testes abaixo passam vazios.
    expect(arquivos.length).toBeGreaterThan(40);
  });

  it('nenhum call site NOVO responde zero a uma razão indefinida', () => {
    const achados = [];
    for (const caminho of arquivos) {
      const linhas = readFileSync(caminho, 'utf-8').split('\n');
      linhas.forEach((linha, i) => {
        if (linha.trimStart().startsWith('//') || linha.trimStart().startsWith('*')) return;
        if (!RAZAO_FALLBACK.test(linha) && !DENOMINADOR_MASCARADO.test(linha)
            && !TOTAL_MASCARADO.test(linha)) return;
        if (PERMITIDOS.some((p) => linha.includes(p.trecho))) return;
        achados.push(`${relative(SRC, caminho)}:${i + 1}\n      ${linha.trim()}`);
      });
    }
    expect(achados, [
      'Um call site respondeu 0 a uma razão indefinida — o defeito da v1.49.0.',
      'Use as primitivas de seriesUtils (deltaPct / ratioPresent / scalePresent / addPresent),',
      'que devolvem null e chegam à tela como "—". Se o zero aqui for MEDIDO de verdade,',
      'registre o trecho em PERMITIDOS neste arquivo, com a razão.',
      '', ...achados,
    ].join('\n')).toEqual([]);
  });

  it('cada permissão declara uma razão de verdade (a lista não vira despejo)', () => {
    for (const p of PERMITIDOS) {
      expect(p.razao.length, `sem razão: ${p.trecho}`).toBeGreaterThan(60);
      expect(p.razao, `razão vazia de conteúdo: ${p.trecho}`).not.toMatch(/não deu problema|por enquanto|TODO/i);
    }
  });

  it('toda permissão ainda corresponde a código existente (a lista não apodrece)', () => {
    const todo = arquivos.map((c) => readFileSync(c, 'utf-8')).join('\n');
    for (const p of PERMITIDOS) {
      expect(todo, `permissão obsoleta, remova de PERMITIDOS: ${p.trecho}`).toContain(p.trecho);
    }
  });
});

// ── A terceira forma: a ausência com SETA e COR ───────────────────────────────
//
// O mesmo defeito, uma camada acima do número. `fmtSigned(null)` devolve '—' — uma
// STRING, não null — então o KpiCardSpark renderiza o bloco da variação; e `null >= 0`
// é `true` em JS. Resultado: a variação que NÃO EXISTE aparecia com seta para cima e
// fundo verde, ao lado do próprio travessão que a declara ausente.
//
// Havia três respostas diferentes espalhadas por 11 call sites, e as três erravam:
//   `d >= 0`                        → null vira VERDE
//   `d != null && d >= 0`           → null vira false, e false é VERMELHO no átomo
//   `last.q >= prev.q`              → colore a seta a partir de OUTRA grandeza
// A última é a mais traiçoeira: o número no card vem de uma conta e a seta de outra,
// e as duas só divergem exatamente onde importa.
//
// `window.deltaUp` é a única resposta, e o átomo trata `null` como neutro sem seta.
describe('varredura: a variação ausente não pode apontar direção', () => {
  const arquivos = [...fontes(join(SRC, 'ui')), ...fontes(join(SRC, 'charts')), ...fontes(join(SRC, 'data'))];

  it('a varredura encontra os call sites de deltaPositive (senão passa vazia)', () => {
    const total = arquivos
      .map((c) => (readFileSync(c, 'utf-8').match(/deltaPositive=/g) || []).length)
      .reduce((a, b) => a + b, 0);
    // Âncora externa: 12 call sites, enumerados nas 6 views que mostram variação em
    // KPI — Produtividade 2, Visão geral 4, Rebanho 1, Perfil do produto 3, multi-fonte
    // 1, Perfil do território 1. Se este número cair, alguém apagou um card; se subir
    // sem esta linha mudar, um card novo entrou sem passar pela varredura abaixo.
    expect(total).toBe(12);
  });

  it('todo deltaPositive passa por window.deltaUp', () => {
    const achados = [];
    for (const caminho of arquivos) {
      readFileSync(caminho, 'utf-8').split('\n').forEach((linha, i) => {
        if (!linha.includes('deltaPositive=')) return;
        if (linha.includes('window.deltaUp(')) return;
        achados.push(`${relative(SRC, caminho)}:${i + 1}\n      ${linha.trim()}`);
      });
    }
    expect(achados, [
      'Um call site decidiu a direção da seta por conta própria.',
      'Use window.deltaUp(<a MESMA variação que o card mostra>): devolve true, false ou',
      'null — e null é "não há variação a apontar", que o átomo pinta neutro e sem seta.',
      'Comparar as medidas cruas (last.q >= prev.q) colore a seta a partir de outra',
      'grandeza, e `d >= 0` pinta de verde o travessão da ausência.',
      '', ...achados,
    ].join('\n')).toEqual([]);
  });
});

// ── A QUARTA FAMÍLIA: coerção da ausência para zero ANTES de qualquer conta ─────
//
// `Number(x) || 0` e `Number(x || 0)` não dividem, não multiplicam um campo anulável
// conhecido e não arredondam, então passavam por todas as regex acima. Mas é a mesma
// ausência virando medida, e na tela ela lê "0": os popups dos dois mapas (v1.93.1), os
// tooltips do mapa de calor mês × ano e do Sankey, a rota de fluxo sem valor ("US$ 0") e
// o parceiro de comércio sem peso líquido ("0 t", com 79 mil linhas assim no COMTRADE)
// (v1.93.3). A metade Python da mesma regra é `float(x or 0)`, em test_absence_guard.py.
const COERCAO_ZERO = /\bNumber\([^()\n]*\)\s*\|\|\s*0(?![.0-9])|\bNumber\([^()\n]*\|\|\s*0\s*\)/;

const PERMITIDOS_COERCAO = [
  {
    trecho: 'const sliceValue = (d, valueKey) => Number(d[valueKey]) || 0;',
    razao: 'Donut: é o ÂNGULO da fatia, não um número exibido. Os chamadores passam ' +
           'contagens e shares que o serializer já recusou, e desde a v1.61.0 devolvem ' +
           'lista vazia quando não há total. Uma fatia sem valor tem ângulo zero, que é o ' +
           'desenho certo.',
  },
  {
    trecho: '...rows.map((r) => series.reduce((s, f) => s + (Number(r[f.id]) || 0), 0)),',
    razao: 'StackedBars: é o MÁXIMO do eixo (a soma das faixas de cada barra), geometria. ' +
           'Somar os presentes é a leitura certa de um total, e nenhum número sai daqui.',
  },
  {
    trecho: 'x: rows.map((r) => Number(r[f.id]) || 0),',
    razao: 'StackedBars: a faixa ausente numa barra cuja outra faixa existe é um zero ' +
           'MEDIDO (um estado que só extrai tem lavoura zero), como diz o comentário logo ' +
           'acima. Quem não tem produção nenhuma não vira linha.',
  },
  {
    trecho: 'const n = Number(v || 0);',
    razao: 'enrichment.fmtUsdShort: formata um TOTAL da matriz de valor agregado (soma ' +
           'de contagem de valor), não uma medida que possa faltar. O mesmo trecho já está ' +
           'registrado em PERMITIDOS_TOFIXED com essa razão.',
  },
];

describe('varredura: coerção da ausência para zero', () => {
  const arquivos = [...fontes(join(SRC, 'ui')), ...fontes(join(SRC, 'charts')), ...fontes(join(SRC, 'data'))];

  it.each([
    ['const n = Number(v) || 0;', true],
    ["`${(Number(v) || 0).toLocaleString('pt-BR')}`", true],
    ['Number(v || 0).toLocaleString()', true],
    ['const x = Number(v) || 0.5;', false],   // um piso não-zero é outra coisa
    ['const n = Number(v);', false],
    ['if (!Number.isFinite(n)) return;', false],
  ])('a regex reconhece %s → %s', (linha, pega) => {
    // Uma regex que não casa nada deixa a varredura passar vazia, sem ninguém notar.
    expect(COERCAO_ZERO.test(linha)).toBe(pega);
  });

  it('nenhum valor ausente vira zero por Number(…) || 0', () => {
    const achados = [];
    for (const caminho of arquivos) {
      readFileSync(caminho, 'utf-8').split('\n').forEach((linha, i) => {
        const t = linha.trimStart();
        if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
        const codigo = linha.replace(/\/\/.*$/, '');   // um comentário no fim da linha não conta
        if (!COERCAO_ZERO.test(codigo)) return;
        if (PERMITIDOS_COERCAO.some((p) => linha.includes(p.trecho))) return;
        achados.push(`${relative(SRC, caminho)}:${i + 1}\n      ${linha.trim()}`);
      });
    }
    expect(achados, [
      '`Number(x) || 0` transforma a ausência em uma medida ANTES de qualquer conta, e a',
      'tela mostra "0" onde deveria dizer "sem dado". Teste Number.isFinite e devolva',
      "null / '—' / 'sem dado'. Se o zero aqui for MEDIDO, ou se o número for geometria e",
      'não aparecer na tela, registre em PERMITIDOS_COERCAO com a razão.',
      '', ...achados,
    ].join('\n')).toEqual([]);
  });

  it('cada permissão declara uma razão de verdade e ainda corresponde a código', () => {
    const todo = arquivos.map((c) => readFileSync(c, 'utf-8')).join('\n');
    for (const p of PERMITIDOS_COERCAO) {
      expect(p.razao.length, `sem razão: ${p.trecho}`).toBeGreaterThan(60);
      expect(p.razao).not.toMatch(/não deu problema|por enquanto|TODO/i);
      expect(todo, `permissão obsoleta, remova: ${p.trecho}`).toContain(p.trecho);
    }
  });
});

// ── A QUINTA FAMÍLIA: campo anulável zerado por `|| 0`, sem Number(…) ────────────
//
// A quarta família só pega a coerção embrulhada em Number(…). A forma nua,
// `pts[n]?.v || 0`, passou por todas: no Cruzamento de fontes ela zerava o último ponto
// ausente e a tabela publicava "−100%" de variação e de CAGR (v1.94.1); no Fluxos,
// "US$ 0" como valor da maior origem; no perfil do território, a trajetória descia a zero
// nos anos que a correção não alcança (v1.95.1). Foram todas achadas por leitura, uma a
// uma, que é justamente o que a varredura existe para evitar.
//
// Uma linha de ORDENAÇÃO (`.sort(`) é isenta por construção: ali a ausência só decide a
// posição (vai para o fim), e nenhum número sai para a tela.
const CAMPO_ZERADO = new RegExp(`\\.(?:${_campos})\\s*\\|\\|\\s*0(?![.0-9])`);

const PERMITIDOS_CAMPO_ZERADO = [
  {
    trecho: 'return [s.slice(-1)[0]?.v || 0, window.lastRecordedPoint(s)?.v || 0];',
    razao: 'window.openingOrder, a abertura do Comparativo e do Perfil do produto: é a CHAVE ' +
           'que escolhe os produtos padrão (o último ponto da série, com o zero da regra do ' +
           'COMEX, e o último ponto com linha como desempate), e as linhas seguintes ordenam ' +
           'por ela. Um produto sem valor vai para o fim da escolha, junto dos zeros; nenhum ' +
           'número desta linha aparece na tela.',
  },
  {
    trecho: 'acc.set(r.uf, (acc.get(r.uf) || 0) + (r.value || 0));',
    razao: 'Perfil do território: total de cada UF na janela, para a participação e a ' +
           'posição. A lacuna do deflator é por ANO e vale igual para toda UF, então as ' +
           'duas metades da participação cobrem as mesmas linhas; se a janela inteira cai na ' +
           'lacuna, o total nacional dá 0 e a participação já recusa (`nationalTotal ?`).',
  },
];

describe('varredura: campo anulável zerado por || 0', () => {
  const arquivos = [...fontes(join(SRC, 'ui')), ...fontes(join(SRC, 'charts')), ...fontes(join(SRC, 'data'))];

  it.each([
    ['const vT = pts[pts.length - 1]?.v || 0;', true],
    ['sub={fmt(topOrigin?.value || 0)}', true],
    ['msPct(bottom?.coefPct || 0)', true],
    ['const v0 = pts[0]?.v ?? null;', false],
    ['const t = d.v || 0.5;', false],            // um piso não-zero é outra coisa
    ['const n = row.count || 0;', false],        // contagem não é campo anulável
  ])('a regex reconhece %s → %s', (linha, pega) => {
    expect(CAMPO_ZERADO.test(linha)).toBe(pega);
  });

  it('nenhuma medida anulável vira zero por `|| 0`', () => {
    const achados = [];
    for (const caminho of arquivos) {
      readFileSync(caminho, 'utf-8').split('\n').forEach((linha, i) => {
        const t = linha.trimStart();
        if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
        const codigo = linha.replace(/\/\/.*$/, '');
        if (!CAMPO_ZERADO.test(codigo)) return;
        if (codigo.includes('.sort(')) return;   // ordenação: a ausência só decide a posição
        if (PERMITIDOS_CAMPO_ZERADO.some((p) => linha.includes(p.trecho))) return;
        achados.push(`${relative(SRC, caminho)}:${i + 1}\n      ${linha.trim()}`);
      });
    }
    expect(achados, [
      '`<medida>?.v || 0` transforma a ausência em zero, e o zero vira "−100%", "US$ 0" ou',
      'uma linha descendo a zero. Preserve a ausência (`?? null`, addPresent, deltaPctIn) e',
      "deixe o formatador escrever '—'. Se o zero aqui for MEDIDO, ou se o valor só decide",
      'uma ordem ou um teste booleano, registre em PERMITIDOS_CAMPO_ZERADO com a razão.',
      '', ...achados,
    ].join('\n')).toEqual([]);
  });

  it('cada permissão declara uma razão de verdade e ainda corresponde a código', () => {
    const todo = arquivos.map((c) => readFileSync(c, 'utf-8')).join('\n');
    for (const p of PERMITIDOS_CAMPO_ZERADO) {
      expect(p.razao.length, `sem razão: ${p.trecho}`).toBeGreaterThan(60);
      expect(p.razao).not.toMatch(/não deu problema|por enquanto|TODO/i);
      expect(todo, `permissão obsoleta, remova: ${p.trecho}`).toContain(p.trecho);
    }
  });
});

// ── A SEXTA FAMÍLIA: cor decidida pelo sinal, fora do deltaColor ──────────────────
//
// A terceira família guarda a SETA (deltaPositive → deltaUp). A cor tem a mesma
// armadilha e passava ao lado: `accum >= 0 ? 'var(--ok)' : 'var(--err)'` pintava de
// verde o "—" de uma variação que não existe, porque `null >= 0` é true (Cruzamento de
// fontes, v1.94.1; barras de variação anual, v1.95.1). window.deltaColor é a resposta:
// neutro para a ausência, verde/vermelho para o que existe.
const COR_POR_SINAL = /(?:>=|<=|>|<)\s*0\s*\?\s*(?:['"`]var\(--(?:ok|err)\)['"`]|(?:ok|err|pos|neg)\b)/;

const PERMITIDOS_COR = [
  {
    trecho: "(!Number.isFinite(v) ? 'var(--fg-4)' : v >= 0 ? 'var(--ok)' : 'var(--err)');",
    razao: 'É o próprio window.deltaColor, o lugar sancionado da regra: a ausência é ' +
           'desviada para o neutro na MESMA linha, antes de o sinal ser consultado.',
  },
  {
    trecho: "const token = r >= 0 ? 'var(--ok)' : 'var(--err)';",
    razao: 'window.corrColor: a linha anterior devolve o neutro quando a correlação não é ' +
           'finita, então aqui r é sempre um número. É o gêmeo do deltaColor para a matriz.',
  },
  {
    trecho: 'hasBest && d.lag === best.lag ? green : d.corr >= 0 ? pos : neg,',
    razao: 'LagBars: é a cor de uma barra cuja ALTURA é o mesmo d.corr. Uma correlação ' +
           'ausente não desenha barra no Plotly, então a cor escolhida para ela nunca aparece ' +
           'na tela, e o número exibido (o hover) só existe onde a barra existe.',
  },
];

describe('varredura: a cor de uma variação ausente não pode ser verde', () => {
  const arquivos = [...fontes(join(SRC, 'ui')), ...fontes(join(SRC, 'charts')), ...fontes(join(SRC, 'data'))];

  it.each([
    ["style={{ color: it.accum >= 0 ? 'var(--ok)' : 'var(--err)' }}", true],
    ['marker: { color: bars.map((d) => (d.pct >= 0 ? ok : err)) }', true],
    ['const c = d.corr >= 0 ? pos : neg;', true],
    ['style={{ color: window.deltaColor(it.accum) }}', false],
    ["return i < 0 ? 'var(--heat-0)' : STOPS[i];", false],   // índice de faixa, não sinal de medida
  ])('a regex reconhece %s → %s', (linha, pega) => {
    expect(COR_POR_SINAL.test(linha)).toBe(pega);
  });

  it('toda cor decidida pelo sinal passa por deltaColor (ou tem razão registrada)', () => {
    const achados = [];
    for (const caminho of arquivos) {
      readFileSync(caminho, 'utf-8').split('\n').forEach((linha, i) => {
        const t = linha.trimStart();
        if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
        if (!COR_POR_SINAL.test(linha.replace(/\/\/.*$/, ''))) return;
        if (PERMITIDOS_COR.some((p) => linha.includes(p.trecho))) return;
        achados.push(`${relative(SRC, caminho)}:${i + 1}\n      ${linha.trim()}`);
      });
    }
    expect(achados, [
      'A cor saiu do sinal por conta própria. `null >= 0` é true, então a variação AUSENTE',
      "sai verde, ao lado do '—' que a declara ausente. Use window.deltaColor(v): neutro",
      'para a ausência, verde/vermelho para o que existe.',
      '', ...achados,
    ].join('\n')).toEqual([]);
  });

  it('cada permissão declara uma razão de verdade e ainda corresponde a código', () => {
    const todo = arquivos.map((c) => readFileSync(c, 'utf-8')).join('\n');
    for (const p of PERMITIDOS_COR) {
      expect(p.razao.length, `sem razão: ${p.trecho}`).toBeGreaterThan(60);
      expect(p.razao).not.toMatch(/não deu problema|por enquanto|TODO/i);
      expect(todo, `permissão obsoleta, remova: ${p.trecho}`).toContain(p.trecho);
    }
  });
});

// ── THE SEVENTH FAMILY: the raw sum ──────────────────────────────────────────────
//
// `s + u.q_mass` does not divide, multiply or round, and has no `|| 0`, so it went past every
// family above. In JS `0 + null === 0`. With SOME terms absent the sum skips them by accident
// (null adds nothing), which is why the shape survives a reading: it is wrong only when EVERY
// term is absent, and then it answers 0 where the answer is "no data". The regions of Geografia
// had this shape twice, in the value (v1.108.25) and in the quantities (v1.108.45), and both
// were found on screen, not by a sweep.
//
// This family reads the code's TREE (the same @babel/parser as editorialGuard), not its lines:
// `+` also joins text, and a reduce can break its sum across lines. It flags every `+` and `+=`
// with a nullable field read directly as a term (`u.q_mass`, `p?.v`, `(d.value)`). Joining the
// field to text is flagged too, since `'R$ ' + null` writes "null" on screen. A field read by
// index (`r[k]`) or through a local name (`const v = r.v`) is not seen, the same boundary as
// the regex families; a guard on the SAME line (`!= null`, `Number.isFinite`) exempts, as there.
const PERMITIDOS_SOMA = [
  {
    trecho: '? filteredFlags.reduce((s, f) => s + f.share, 0)',
    razao: 'dataFilters.flagShare: este `share` é a fração de LINHAS de uma marca de ' +
           'qualidade, que o serializer emite por _num (nunca nula; só o nome coincide com ' +
           'a participação anulável de outros contratos). E a soma vazia TEM de dar 0: ' +
           'nenhuma marca selecionada é nenhuma linha, um zero contado; sumPresent daria null.',
  },
];

const CAMPOS_SET = new Set(CAMPOS_ANULAVEIS);

// A term that reads a nullable field directly. Babel keeps `(d.value)` as the same node with a
// `parenthesized` flag, so the parentheses need no case of their own. Not `r[k]` (computed), not
// `x.v.length` (the term's own property is `length`).
const leCampoAnulavel = (no) => (no.type === 'MemberExpression' || no.type === 'OptionalMemberExpression')
  && !no.computed && no.property.type === 'Identifier' && CAMPOS_SET.has(no.property.name);

// The lines of `codigo` holding a `+` or `+=` with a nullable field as a term, and how many sums
// the tree had at all (the sweep's own guard: a walker that saw none would pass empty). The parse
// is strict on purpose: a file the parser cannot read fails the sweep instead of leaving it.
function somasCruas(codigo) {
  const ast = parse(codigo, { sourceType: 'module', plugins: ['jsx'] });
  const linhas = new Set();
  let somas = 0;
  const visitar = (no) => {
    if (!no || typeof no.type !== 'string') return;
    if ((no.type === 'BinaryExpression' && no.operator === '+')
        || (no.type === 'AssignmentExpression' && no.operator === '+=')) {
      somas += 1;
      const termo = [no.left, no.right].find(leCampoAnulavel);
      if (termo) linhas.add(termo.loc.start.line);
    }
    for (const chave of Object.keys(no)) {
      if (chave === 'loc' || chave.endsWith('Comments')) continue;
      const filho = no[chave];
      if (Array.isArray(filho)) filho.forEach(visitar);
      else if (filho && typeof filho.type === 'string') visitar(filho);
    }
  };
  visitar(ast.program);
  return { linhas: [...linhas].sort((a, b) => a - b), somas };
}

describe('varredura: a soma crua sobre um campo anulável', () => {
  const arquivos = [...fontes(join(SRC, 'ui')), ...fontes(join(SRC, 'charts')), ...fontes(join(SRC, 'data'))];
  // Every file is parsed once, while the suite is collected, as editorialGuard builds its TEXTO:
  // the tree walk is the slow step here (0.2 s alone, 12.6 s under four parallel suites), and a
  // per-test timeout would measure the machine's load, not the code. A file the parser cannot
  // read is kept with its error, and the test below fails on it.
  const lidas = arquivos.map((caminho) => {
    const codigo = readFileSync(caminho, 'utf-8');
    try {
      return { caminho, codigo, ...somasCruas(codigo) };
    } catch (erro) {
      return { caminho, codigo, erro: erro.message, linhas: [], somas: 0 };
    }
  });

  it.each([
    ['const t = rows.reduce((s, u) => s + u.q_mass, 0);', 1],
    ['total += d.v;', 1],
    ['acc.value += x;', 1],
    ['const v = (a.value) + 1;', 1],
    ['const v = p?.v + 1;', 1],
    ["const r = 'US$ ' + d.v;", 1],                  // writes "null" on screen
    ['const t = rows.reduce(\n  (s, u) =>\n    s +\n    u.share,\n  0,\n);', 1],   // across lines
    ['const t = window.sumPresent(rows.map((u) => u.q_mass));', 0],
    ['const n = rows.length + 1;', 0],
    ['const k = d.vNominal + 1;', 0],                // the exact name, not a prefix
    ['const t = x.v.length + 1;', 0],                // the term is the length, not the field
    ["const t = '1 + d.v';", 0],                     // inside a text
    ['// s + u.value', 0],                           // inside a comment
    ["const z = r['v'] + 1;", 0],                    // by index: out of reach, declared above
  ])('a árvore reconhece %j → %i', (codigo, n) => {
    // A walker that matches nothing lets the sweep pass empty, with nobody noticing.
    expect(somasCruas(codigo).linhas.length).toBe(n);
  });

  it('o parser lê todos os arquivos varridos (um arquivo não lido ficaria fora da varredura)', () => {
    expect(lidas.filter((l) => l.erro).map((l) => `${relative(SRC, l.caminho)}: ${l.erro}`)).toEqual([]);
  });

  it('nenhuma soma crua sobre um campo anulável', () => {
    const achados = [];
    for (const { caminho, codigo, linhas: achadas } of lidas) {
      const linhas = codigo.split('\n');
      for (const n of achadas) {
        const linha = linhas[n - 1];
        // A guard on the SAME line refuses the absence before the sum happens.
        if (/Number\.isFinite|== *null|!= *null/.test(linha)) continue;
        if (PERMITIDOS_SOMA.some((p) => linha.includes(p.trecho))) continue;
        achados.push(`${relative(SRC, caminho)}:${n}\n      ${linha.trim()}`);
      }
    }
    // The sweep's own guard: the swept code holds hundreds of sums, and a tree that saw none
    // would pass empty.
    expect(lidas.reduce((s, l) => s + l.somas, 0)).toBeGreaterThan(100);
    expect(achados, [
      'Soma crua sobre um campo que o serializer pode emitir NULO. Em JS `0 + null === 0`:',
      'quando toda parcela falta, a soma devolve 0, e a tela mostra uma medida onde devia',
      "dizer que não há dado. Use sumPresent / addPresent, que devolvem null e chegam à tela",
      "como '—'. Se o campo aqui não puder ser nulo, ou se a soma vazia tiver de ser um zero",
      'contado, registre em PERMITIDOS_SOMA com a razão.',
      '', ...achados,
    ].join('\n')).toEqual([]);
  });

  it('cada permissão declara uma razão de verdade e ainda corresponde a código', () => {
    const todo = lidas.map((l) => l.codigo).join('\n');
    for (const p of PERMITIDOS_SOMA) {
      expect(p.razao.length, `sem razão: ${p.trecho}`).toBeGreaterThan(60);
      expect(p.razao).not.toMatch(/não deu problema|por enquanto|TODO/i);
      expect(todo, `permissão obsoleta, remova: ${p.trecho}`).toContain(p.trecho);
    }
  });
});
