# Changelog

All notable changes to this project will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/lang/pt-BR/).

---

## [1.108.24] - 2026-11-28

**O zero deixa de contar como produção nos rankings, contagens e composições que ainda o
contavam, e uma participação acima de zero deixa de ser escrita como "0%".** Fecha as pendências
das Notas da v1.108.23. A PAM e a PPM publicam uma linha zerada para cada município, e a tela a
tratava como produção: uma posição no ranking, uma barra de R$ 0, uma fatia de "0%", uma espécie
contada. A regra é a das v1.108.21 a v1.108.23: os desenhos (linhas, mapas) mostram tudo; as
contagens, os rankings e as composições mostram só o que está acima de zero e nomeiam o resto,
com o motivo. Os seletores continuam listando tudo o que a cesta tem.

### Corrigido
- **Perfil do território: uma UF sem valor acima de zero não tem posição no ranking.**
  - Exemplo: PAM, açaí × RS. O RS não tem valor de açaí em ano nenhum da janela, e o indicador
    dizia "Posição no ranking: 24º de 27 UFs no banco". Agora diz "—" e, embaixo, "nenhum ano
    acima de zero".
  - Uma UF sem número nenhum na janela também ganhava posição: a ausência entrava na soma como
    zero. Agora diz "—" e "sem dados na janela". São os dois motivos de `window.peakOf`.
  - O universo conta só as UFs com valor acima de zero: o subtítulo passa de "de 27 UFs no
    banco · por valor" para "de N UFs com valor acima de zero".
- **Perfil do território, "O que <UF> produz": sem barra de R$ 0.**
  - Açaí × RS desenhava uma barra de R$ 0. Na PPM, o AP (2015–2024) desenhava três: casulos do
    bicho-da-seda, ovos de codorna e lã. Agora esses produtos são nomeados embaixo, em "Valor
    zero na janela".
  - O efetivo dos rebanhos, no mesmo cartão, listava as codornas do AP, com zero cabeças em
    todos os anos. Agora elas ficam em "Sem cabeças na janela".
  - Quando só há zeros, o cartão não desenha gráfico, diz por quê e nomeia os produtos. Nunca
    diz "sem produtos".
- **Rebanho: uma espécie sem cabeças não entra no efetivo.**
  - Exemplo: PPM, AP, 2015–2024. "Espécies no efetivo: 8" contava as codornas. Agora diz "7" e,
    no subtítulo, "2015–2024 · sem cabeças: Codornas". Uma espécie sem número nenhum na janela
    aparece como "sem dado".
  - A composição do efetivo não desenha mais as codornas a "0%". Ela as nomeia embaixo, em "Sem
    cabeças em 2024", e o cartão diz "7 espécies".
  - Cada espécie mantém a cor da sua linha no gráfico da evolução, ao lado.
- **Visão geral: a composição não tem fatia de zero.**
  - Exemplo: PAM, açaí + soja × RS. A legenda dizia "Açaí 0%" ao lado de "Soja 100%". Agora a
    composição desenha só a soja e diz "Valor zero em 2025: Açaí."
  - A regra vive em `compositionSlices` (`frontend/src/ui/dataFilters.js`). A nova
    `compositionZeros` devolve os nomes.
- **Perfil do produto: o ranking "Onde X é criado" não desenha UF em zero.** Achado ao conferir
  esta versão, pela mesma regra.
  - Codornas × AP desenhava o AP como uma barra de 0 cabeças entre os "10 maiores". Agora o
    cartão diz "Nenhuma UF registra cabeças, e o ranking é pelo efetivo." e nomeia o AP em "Sem
    cabeças".
  - Com UFs acima de zero, as de zero saem das barras e são nomeadas embaixo. Vale também para
    o ranking por valor de um produto ("Valor zero").
- **Uma participação acima de zero nunca é escrita como "0%".** É a regra espelho de "zero não é
  produção".
  - Legenda das composições (`frontend/src/charts/Donut.jsx`): arredondava para a porcentagem
    inteira. No efetivo do AP em 2024, ovinos (2.007 cabeças) e caprinos (1.970) apareciam com
    "0%". Agora aparecem com "0,4%".
  - Abaixo de 1%, a legenda mostra o primeiro algarismo significativo (`window.fmtPctSig`);
    acima, a porcentagem inteira, como antes.
  - Uma participação ausente aparece como "—", não mais como "0%".
  - Perfil do território, "Participação no país": o AP na PPM, com R$ 18 mi por ano, aparecia
    com "0,0%". Agora aparece com "0,02%".
- **Eixo de uma série só de zeros: uma marca só, "0".**
  - O Plotly estende uma série constante em zero de 0 a 1 e a marca em quintos. O formato de
    reserva escrevia as frações com o prefixo de milésimo: "200m … 800m cabeças" (Perfil do
    produto, codornas × AP) e "R$ 500m" (Perfil do território, açaí × RS). "200m" quer dizer
    0,2, e se lê como 200 mil ou 200 milhões.
  - A regra está no núcleo de todos os gráficos de valor (`ptBrLinearAxis` e `seriesMax`, em
    `frontend/src/charts/_base.jsx`): linha, várias linhas, área empilhada e barras.
  - Ausência não é zero. Um gráfico sem número nenhum não ganha um eixo que afirma zero, e fica
    com as marcas do próprio Plotly, como antes. Zeros ao lado de valores negativos também.
  - Na área empilhada, um ponto ausente deixa de entrar na soma do ano como zero.
- **Perfil do produto numa janela sem nenhum ano da série** (PPM, bovino, 1950–1960; a PPM
  começa em 1974):
  - "Efetivo" e "Quantidade" diziam "undefined vs. undefined". "Valor" dizia "sem valor em
    undefined nesta convenção". Agora os três dizem "sem dados na janela", como o "Pico
    histórico" já dizia.
  - A ficha técnica dizia "Efetivo ()" e "Valor ()". Agora diz "Efetivo" e "Valor", sem ano.
- As frases das listas concordam em número com os nomes. Com um nome: "o efetivo dessa espécie
  é zero nesse ano, por isso não entra". Com vários: "dessas espécies… não entram". O precedente
  é `ViewProductCompare.jsx`.
- Conferido numa prévia local contra a produção (só leitura), em 2026-11-28, com o código do
  `main` e o desta versão:

  | onde | antes | agora |
  |---|---|---|
  | Rebanho, PPM · AP, 2015–2024 | "Espécies no efetivo: 8"; legenda com Ovino 0%, Caprino 0% e Codornas 0%; "8 espécies" | "7", "sem cabeças: Codornas"; Ovino 0,4%, Caprino 0,4%; "7 espécies"; "Sem cabeças em 2024: Codornas." |
  | Visão geral, PAM · açaí + soja × RS | "Soja 100%", "Açaí 0%" | "Soja 100%"; "Valor zero em 2025: Açaí." |
  | Perfil do território, PAM · açaí × RS | "24º", "de 27 UFs no banco · por valor"; eixo "R$ 500m"; barra "Açaí 0" | "—", "nenhum ano acima de zero"; eixo "0"; sem barra, "Valor zero na janela: Açaí." |
  | Perfil do território, PPM · AP, 2015–2024 | "Participação no país: 0,0%"; barras de R$ 0 para casulos, ovos de codorna e lã; codornas no efetivo | "0,02%"; três barras (leite, mel, ovos de galinha); "Valor zero na janela: …"; "Sem cabeças na janela: Codornas." |
  | Perfil do produto, PPM · codornas × AP, 2015–2024 | eixo "200m … 800m … 1"; barra "AP 0" | eixo "0"; "Nenhuma UF registra cabeças…"; "Sem cabeças: AP." |
  | Perfil do produto, PPM · bovino, 1950–1960 | "undefined vs. undefined"; ficha "Efetivo ()" | "sem dados na janela"; ficha "Efetivo" |

  - Controle: no AP da PPM, onde as 27 UFs têm valor, a posição é "27º de 27 UFs com valor
    acima de zero". Sem UF em zero, o universo é o mesmo de antes.
- Nada muda na API, no BFF nem no dbt. O merge não dispara a reconstrução da base analítica.

### Testes
- vitest, 41 testes novos:
  - 9 em `frontend/src/charts/zeroAxis.test.jsx` (arquivo novo):
    - linha, várias linhas, área empilhada e barras, cada uma só de zeros: uma marca, "0";
    - zeros com anos ausentes no meio: continua sendo um zero medido;
    - série sem número nenhum: as marcas do Plotly, como antes;
    - controles: com um valor acima de zero, a escala de antes.
  - 5 em `_base.test.jsx`, sobre `ptBrLinearAxis` e `seriesMax`: o eixo do zero; zero medido;
    nenhum número; zeros ao lado de negativos; série mista.
  - 2 em `Donut.test.jsx`: o primeiro algarismo significativo abaixo de 1%; um zero de verdade
    continua "0%".
  - 3 em `ViewOverview.test.jsx` e 1 em `dataFilters.cov.test.js`: o produto com valor zero não
    é fatia e é nomeado, e o ausente não vai para nenhuma das duas listas.
  - 8 em `ViewTerritoryProfile.cov.test.jsx`: posição de uma UF em zero e de uma UF sem número;
    o universo sem as UFs em zero; uma UF que produziu em um ano só entra entre as produtoras; a
    participação com algarismo significativo; as duas listas novas da composição; só zeros.
  - 6 em `ViewRebanho.test.jsx`: a contagem das espécies, com os dois motivos; a composição sem
    as espécies sem cabeças; a cor de cada espécie; "1 espécie".
  - 7 em `ViewProductProfile.test.jsx`: a janela sem nenhum ano (rebanho e fluxo, mais um
    controle) e o ranking por UF (só zeros, rebanho, fluxo, mais um controle).
- 5 testes ajustados, de propósito:
  - 3 do `Donut` (uma participação ausente aparece como "—", não mais "0%");
  - 1 de `_base` (`seriesMax` de uma lista vazia devolve `NaN`, não mais 0);
  - 1 do Perfil do território (o subtítulo novo da posição).
  - Um fixture do Perfil do território ganhou `q_count`, que a API sempre manda. Sem ele, o
    rebanho não teria cabeças e sairia do efetivo.
- Contraprova com o código do `main` (as telas de lá, com os testes novos):
  - 30 dos 41 testes novos falham, e os 5 ajustados também;
  - o que o `main` imprime, nos que falham:
    - Rebanho: "3" espécies, com "2020–2021", contando as codornas;
    - Perfil do território, UF em zero: "3º"; UF sem número: "3º de 3 UFs no banco"; a
      participação: "0,0%";
    - Perfil do produto, janela sem ano: "undefined vs. undefined" e "sem valor em undefined
      nesta convenção"; ranking: barras `MT, GO, RS, SC` e `MT, RS`;
    - legenda: `65%, 0%, 0%`; eixo: o formato de reserva `~s`;
    - composição: `Produto 1, Produto 2`; na Visão geral, `compositionZeros` não existe.
  - Os 11 que passam no `main` são os controles: valores acima de zero, séries sem número nenhum,
    um zero de verdade. A regra nova não muda nada que já estava certo. Um 12º controle falha no
    `main` só pela redação nova do subtítulo: a posição e o universo são os mesmos.
- vitest: 2.318 passando em 111 arquivos (41 a mais que na v1.108.23), com a
  cobertura acima dos mínimos, numa rodada só e sem tempo limite estourado. pytest:
  2.656 passando (15 pulados no Windows, que só rodam no Linux), cobertura
  de 99,33%. `npm run lint`, `npm run build`, `uv lock --check`, `ruff check` e
  `ruff format --check` passam.

### Notas
- Achados vizinhos, fora desta versão, medidos na mesma prévia:
  - **Janela de um ano só** (de 2024 a 2024):
    - "+0,0% · 2024 vs. 2024" na Visão geral, no Perfil do produto, no Rebanho e na
      Produtividade;
    - "Variação acumulada: +0%" na Visão geral, e "CAGR +0,0% · 2024–2024" na Produtividade;
    - o eixo de anos repete marcas ("2023 2024 2024 2025 2025");
    - a Produtividade, enquanto carrega, mostra o quadro em zeros ("0 kg/ha — 0 vs. 0",
      "safra 0").
  - **Janela sem nenhum ano da série** (Perfil do produto, bovino, 1950–1960): os gráficos do
    efetivo e da participação desenham quadros vazios, com o eixo de anos em "0, 2, 4, 6".
  - **Gráfico de participação sem participação** (Perfil do produto, codornas × AP): com o
    efetivo total zero, a participação não existe, e o cartão desenha um quadro vazio de 0 a 4.
    Para um fluxo sem valor na janela, a tela já troca esse quadro por uma frase
    (`semValorNaJanela`). Falta o mesmo para o estoque.
  - **Rankings da Geografia com barra de zero.** "Maiores estados produtores · 2025" (PAM,
    açaí, AP + RS) desenha o RS com R$ 0 ao lado do AP, com R$ 92 mi. Ali o valor ausente já vira
    0 antes do ranking (`u[valueKey] * mul`), então a correção precisa separar as duas coisas,
    nos rankings por UF, por região e por município.
  - **O ranking por UF do Perfil do produto mede o último ano da janela, e o cartão nomeia a
    janela inteira.** O leitor (`fetch_production_by_uf`, com `latest_year_only=True`) fixa o ano
    mais recente. O cartão diz "Ranking de UFs criadoras · 2015–2024", e o MT aparece com
    32.853.368 cabeças: o efetivo de 2024, não uma soma. O mapa do Rebanho lê o mesmo endereço
    (`/api/product-uf`) com o mesmo tipo de rótulo. A correção precisa que a API devolva o ano.
  - A composição da Visão geral continua deixando de fora, sem nomear, os produtos sem valor no
    ano (ausentes, não zero). É um defeito anterior, mantido como está nesta versão.

## [1.108.23] - 2026-11-28

**O indicador "Pico histórico" passa a nomear só um ano acima de zero, nas quatro perspectivas que o
mostram.** Fecha a pendência das Notas da v1.108.22. Cada perspectiva fazia a própria conta, que
partia do primeiro ano da janela e só trocava de ano diante de um valor maior. Numa janela só de
zeros, nenhum ano é maior, e o "pico" era o primeiro ano, com valor zero.

### Corrigido
- **Rebanho e Perfil do produto: "Pico histórico: 0 cabeças em 2015".**
  - Exemplo: PPM, codornas × AP, 2015–2024. O efetivo de codornas no AP é zero em todos os anos
    da janela. Agora o indicador diz "—" e, embaixo, "nenhum ano acima de zero".
  - No Perfil do produto, uma janela sem nenhum ano da série dizia "0 cabeças em undefined" (PPM,
    bovino, 1950–1960; a PPM começa em 1974). Agora diz "—" e "sem dados na janela".
- **Perfil do território: "Pico histórico: R$ 0 em 2015".**
  - Exemplo: PAM, açaí × RS, 1974–2025. O RS não tem valor de açaí em ano nenhum. Agora o
    indicador diz "—" e "nenhum ano acima de zero".
- **Participação no mercado mundial: a mesma conta, sem caso na produção hoje.**
  - Em 2026-11-28, os 17 agrupamentos tinham participação acima de zero no último ano, e nenhum
    chegava ao defeito. O indicador segue agora a regra comum, que o protege mesmo assim.
- **Uma regra só, em `frontend/src/ui/seriesUtils.js`: `window.peakOf(serie, medida)`.**
  - Devolve o maior ponto acima de zero. No empate, o ano mais antigo, como antes.
  - Sem ponto acima de zero, não há pico, e a função diz por quê:
    - "nenhum ano acima de zero", quando a janela tem números e todos são zero;
    - "sem dados na janela", quando não tem número nenhum.
  - São ausências diferentes, e a tela as distingue. É a regra da `topPositive` da v1.108.22
    (zero não é produção) aplicada ao pico.
- A Sazonalidade não muda: o "Mês de pico" só aparece quando algum mês tem média acima de zero.
- Conferido numa prévia local contra a produção (só leitura), em 2026-11-28, com o código do `main`
  e o desta versão:

  | onde | antes | agora |
  |---|---|---|
  | Rebanho, PPM · codornas × AP, 2015–2024 | "0 cabeças", "em 2015" | "—", "nenhum ano acima de zero" |
  | Perfil do produto, PPM · codornas × AP, 2015–2024 | "0 cabeças", "em 2015" | "—", "nenhum ano acima de zero" |
  | Perfil do produto, PPM · bovino, 1950–1960 | "0 cabeças", "em undefined" | "—", "sem dados na janela" |
  | Perfil do território, PAM · açaí × RS, 1974–2025 | "R$ 0", "em 2015" | "—", "nenhum ano acima de zero" |

  - Controle: codornas no Brasil, 2015–2024, lê "18.971.342 cabeças em 2015", o maior ponto da
    série desenhada no gráfico ao lado.
- Nada muda na API, no BFF nem no dbt. O merge não dispara a reconstrução da base analítica.

### Testes
- vitest, 17 testes novos:
  - 5 em `seriesUtils.test.js`, sobre `peakOf`:
    - o maior ponto acima de zero, pulando zeros e ausências;
    - no empate, o ano mais antigo;
    - todos os números em zero: sem pico, e "nenhum ano acima de zero";
    - nenhum número (só ausências, lista vazia ou indefinida): sem pico, e "sem dados na janela";
    - negativo e `NaN` nunca viram pico.
  - 4 em `ViewRebanho.test.jsx`: efetivo zero em todos os anos; anos sem número; zeros e
    ausências entre anos com efetivo; empate.
  - 3 em `ViewProductProfile.test.jsx`: efetivo zero em todos os anos; janela sem nenhum ano da
    série; zeros, ausências e empate.
  - 3 em `ViewTerritoryProfile.cov.test.jsx`: valor zero em todos os anos; zeros, ausências e
    empate; um território que produziu.
  - 2 em `ViewsMultiSource.cov.test.jsx` (Participação no mercado mundial): participação zero em
    todos os anos; empate.
- Contraprova com o código do `main` (o `seriesUtils.js` e as quatro telas de lá, com os testes
  novos):
  - 11 dos 17 testes falham;
  - os 5 de `peakOf` falham porque a função não existe no `main`;
  - os outros 6 leem, no `main`:
    - Rebanho, efetivo zero: "0 cabeças", "em 2015";
    - Rebanho, anos sem número: "—", "em 2015";
    - Perfil do produto, efetivo zero: "0 cabeças", "em 2015";
    - Perfil do produto, janela sem nenhum ano da série: "0 cabeças", "em undefined";
    - Perfil do território, valor zero: o zero formatado, "em 2019";
    - Participação no mercado mundial, participação zero: "0.0%", "em 2019" (o formatador do
      teste é simplificado).
  - Os 6 que passam no `main` são os controles: pico acima de zero, ausências e empate. A regra
    nova não muda nenhum pico que já estava certo.
- vitest: 2.277 passando em 110 arquivos (17 a mais que na v1.108.22), com a cobertura acima dos
  mínimos, numa rodada só e sem tempo limite estourado. pytest: 2.656 passando (15 pulados no
  Windows, que só rodam no Linux), cobertura de 99,33%. `npm run lint`, `npm run build`,
  `uv lock --check`, `ruff check` e `ruff format --check` passam.

### Notas
- Achados vizinhos, fora desta versão, medidos na mesma prévia:
  - **Zero contado como produção**, a regra das v1.108.21 e v1.108.22, em mais dois lugares:
    - Perfil do território, açaí × RS: "Posição no ranking: 24º de 27 UFs", para uma UF sem
      valor em ano nenhum; e a "Composição" desenha o açaí como uma barra de R$ 0.
    - Rebanho, AP, 2015–2024: "Espécies no efetivo: 8" conta as codornas, cujo efetivo é zero em
      todos os anos, e a composição do efetivo as lista com 0%.
  - **Eixo com prefixo de milésimo numa série só de zeros.** O eixo vai de 0 a 1, e o Plotly
    escreve as frações com o prefixo de milésimo: "200m … 800m cabeças" (Perfil do produto,
    codornas × AP) e "R$ 500m" (Perfil do território, açaí × RS). "200m" quer dizer 0,2, e se lê
    como 200 mil ou 200 milhões.
  - **Perfil do produto numa janela sem nenhum ano da série** (PPM, bovino, 1950–1960): o "Pico
    histórico" é corrigido aqui, mas o indicador "Efetivo" ainda escreve "undefined vs.
    undefined", e a ficha técnica, "Efetivo ()".

## [1.108.22] - 2026-11-28

**O "3 maiores" dos mapas da Visão geral e do Rebanho e o indicador "UF líder" do Rebanho passam a
nomear só UFs que produziram.** Fecha a pendência das Notas da v1.108.21. O PAM e o PPM publicam uma
linha zerada para cada município, e por isso toda UF da seleção chega ao mapa com uma linha, mesmo a
que nunca produziu. As duas perspectivas ordenavam todas as linhas e nomeavam as primeiras, com
produção ou sem.

### Corrigido
- **Visão geral: o "3 maiores" do mapa nomeava UFs com valor zero.**
  - Exemplo: PAM, açaí × RS, 1974–2025. A tela dizia "Os produtos selecionados não têm valor
    registrado nas UFs escolhidas no período." e, logo abaixo, no mapa, "3 maiores: RS". Agora o
    mapa diz "—".
  - Vale também para o efetivo de rebanho ("Efetivo por UF · cabeças"): uma UF sem cabeças não
    entra na lista.
- **Rebanho: o indicador "UF líder" e o "3 maiores" nomeavam UFs onde a espécie não é criada.**
  - Exemplo: PPM, codornas × AP, 2015–2024. O indicador dizia "UF líder · Codornas: AP, 0
    cabeças", e o mapa, "3 maiores: AP". Agora o indicador não aparece, e o mapa diz "—".
  - Enquanto a distribuição por UF carrega, o "3 maiores" diz "…", como o corpo do cartão
    ("Carregando distribuição por UF…"). Antes dizia "—", a marca de falha (regra da v1.108.1).
- **Uma regra só, em `frontend/src/ui/seriesUtils.js`: `window.topPositive(linhas, medida, n)`.**
  - Devolve as n maiores linhas entre as que têm a medida acima de zero.
  - Zero, negativo, ausente (`null`, `undefined`) e o que não é número (`NaN`) ficam de fora:
    ausência não é zero, e zero não é produção.
  - A Concentração já descartava as UFs com medida `<= 0` antes de classificar. É a mesma regra,
    agora num lugar só.
  - O mapa continua desenhando todas as UFs da seleção. Só a lista e o indicador mudam.
- Conferido numa prévia local contra a produção (só leitura), em 2026-11-28, com o código do `main`
  e o desta versão:

  | onde | antes | agora |
  |---|---|---|
  | Visão geral, PAM · açaí × RS, 1974–2025 | "3 maiores: RS", abaixo do aviso de que não há valor nas UFs escolhidas | "—" |
  | Rebanho, PPM · codornas × AP, 2015–2024 | "UF líder · Codornas: AP, 0 cabeças" e "3 maiores: AP" | sem "UF líder", e "—" |

  - Sem filtro de UF, a Visão geral do açaí lê "3 maiores: PA · AM · AP".
- Nada muda na API, no BFF nem no dbt. O merge não dispara a reconstrução da base analítica.

### Testes
- vitest, 12 testes novos:
  - 4 em `seriesUtils.test.js`, sobre `topPositive`:
    - zero, negativo, `null`, `undefined` e `NaN` ficam de fora, e o resto vem do maior para o
      menor;
    - no máximo n linhas;
    - nada produzido, ou nenhuma linha: lista vazia, que a tela escreve "—";
    - a lista recebida não é reordenada.
  - 4 em `ViewOverview.test.jsx`, lidos na lista do mapa:
    - a única UF da seleção em R$ 0;
    - UFs em zero ou sem número entre as produtoras;
    - quatro produtoras, com as três maiores nomeadas;
    - o efetivo de rebanho, com uma UF sem cabeças.
  - 4 em `ViewRebanho.test.jsx`, lidos no indicador e na lista do mapa:
    - nenhuma UF cria a espécie;
    - UFs em zero ou sem número entre as criadoras;
    - a distribuição por UF carregando;
    - a distribuição por UF em falha.
- Contraprova com o `seriesUtils.js`, a `ViewOverview.jsx` e a `ViewRebanho.jsx` do `main`:
  - 10 dos 12 testes falham;
  - os 2 que passam são guardas: as quatro produtoras e a falha da leitura;
  - os 4 de `topPositive` falham porque a função não existe no `main`;
  - os outros 6 leem, no `main`:
    - "3 maiores: RS", com o RS em R$ 0;
    - "3 maiores: MT · SP · RS", com o RS em R$ 0;
    - "3 maiores: GO · MT", com o MT sem cabeças;
    - "UF líder" RS, com todas as UFs em zero;
    - "3 maiores: MT · GO · RS", com o RS em zero;
    - "—" enquanto a distribuição por UF carrega.
- vitest: 2.260 passando em 110 arquivos (12 a mais que na v1.108.21), com a cobertura acima dos
  mínimos, numa rodada só e sem tempo limite estourado. pytest: 2.656 passando (15 pulados no
  Windows, que só rodam no Linux), cobertura de 99,33%. `npm run lint`, `npm run build`,
  `uv lock --check`, `ruff check` e `ruff format --check` passam.

### Notas
- **No Rebanho, o indicador "Pico histórico" mostra um pico de zero.**
  - Codornas × AP, 2015–2024: "Pico histórico: 0 cabeças em 2015". Todos os anos da janela são
    zero, e a conta (`fPeak`, em `ViewRebanho.jsx`) fica com o primeiro ponto.
  - A janela sem ponto nenhum já diz "—". A janela só de zeros, não.
  - Fica para outra versão.

## [1.108.21] - 2026-11-28

**"UFs cobertas" e "Anos cobertos", em "Seleção ativa", passam a contar onde e quando houve produção
no recorte. Sem cesta de produtos, os mapas e os CSV deixam de mostrar o último ano do banco sob o
rótulo de outro ano.** Fecha as pendências das Notas da v1.108.15. Havia três problemas:
- sem cesta, o contador e os mapas liam o último ano do banco, qualquer que fosse o período;
- com cesta, o contador não esperava a distribuição por UF da cesta;
- cada contador contava uma coisa:
  - "UFs cobertas", as UFs com valor no ano do mapa;
  - "Anos cobertos" e "Linhas", as linhas do período, inclusive as células vazias da pesquisa
    municipal.

Os dois primeiros eram defeitos. O critério do terceiro foi uma decisão de produto, tomada em
2026-11-27 entre duas opções medidas.

### Corrigido
- **Sem cesta de produtos, os mapas mostravam o último ano do banco sob o rótulo do ano do mapa.**
  - Exemplo: PAM, 1990–2000, sem cesta. O mapa da Visão geral dizia "Distribuição geográfica ·
    2000" e mostrava Mato Grosso com R$ 133 bi, o valor de 2025. Em 2000, Mato Grosso teve
    R$ 3,07 bi, e o Brasil inteiro, R$ 34,6 bi.
  - A causa:
    - o resumo do banco não depende do período, e a grade por UF dele é sempre a do último ano;
    - a grade UF × ano, que segue o período, já vinha no mesmo resumo;
    - `applyFilters` (`frontend/src/ui/dataFilters.js`) passa a usá-la quando o ano do mapa é
      anterior ao último.
  - No último ano do banco, as linhas são as mesmas de antes, campo a campo (comparadas no PAM, no
    PEVS, no PPM e no COMEX), e o período padrão não muda.
  - Conferido numa prévia local contra a produção (só leitura), em 2026-11-27, com o PAM de 1990 a
    2000, sem cesta:

    | onde | antes | agora |
    |---|---|---|
    | Visão geral, mapa "· 2000" | Mato Grosso com R$ 133 bi | Mato Grosso com R$ 3,07 bi; as UFs somam R$ 34,55 bi, o "Valor total" de 2000 |
    | Geografia, mapa por região | de R$ 60 bi a 245 bi | de R$ 1,8 bi a 12 bi |
    | Concentração, classificação das UFs | Mato Grosso em 1º, com 17,9% (a participação de 2025) | SP 16,8%, PR 13,8%, MG 12,8%, RS 11,1%, MT 8,9% |
    | CSV da Concentração (`ibge_pam_concentracao_2000.csv`) | ano 2000 com os valores de 2025 | Mato Grosso com 3.069.996.000 |

  - As curvas de Lorenz, o índice Herfindahl-Hirschman (HHI) e o CSV da Geografia leem as mesmas
    linhas, e foram corrigidos junto.
- **"UFs cobertas" não esperava a distribuição por UF da cesta.**
  - Com o açaí do PAM e o período 1990–2000, a faixa lia "27 / 27", do banco inteiro, até a
    distribuição chegar; aí assentava em "0 / 27".
  - Se a distribuição falhasse, a faixa ficava em "27 / 27".
  - Agora mostra "…" enquanto carrega e "—" se falhar (regra da v1.108.1). A dica diz qual dos
    dois: "A distribuição por UF da cesta selecionada ainda está carregando." ou "Não foi possível
    carregar a distribuição por UF da cesta selecionada.".
- **A faixa e o cartão "Cobertura geográfica da seleção", da Visão geral, contavam cada um a seu
  modo.** Agora `applyFilters` faz uma conta só (`ufsCovered`). Os dois leem o mesmo número, com as
  mesmas marcas de espera e de falha.

### Alterado
- **"UFs cobertas" e "Anos cobertos" contam a produção: valor ou quantidade acima de zero, em algum
  ano do período.**
  - "UFs cobertas" contava antes as UFs com valor acima de zero no ano do mapa.
  - "Anos cobertos" contava antes os anos com linhas da base analítica (v1.108.15).
    - Sem filtro geográfico, o número não muda em nenhum dos 156 produtos medidos nos quatro
      bancos.
    - Com filtro, as linhas zeradas deixam de contar.
  - "Linhas" continua contando todas as linhas do recorte.
  - A quantidade conta mesmo sem valor. No PEVS, o pinheiro brasileiro tem, em 2025, quantidade em
    3 UFs e valor em nenhuma.
  - Contar as UFs com linhas não serviria. O PAM e o PPM publicam uma linha zerada para cada
    município, e todo produto deles teria linhas nas 27 UFs (28 de 28, medido na produção).
  - Medido em 2026-11-27, com consultas na base analítica:
    - cada produto no período inteiro, sem filtro de UF;
    - sem os produtos ocultos pelo ciclo de vida, como toda leitura do painel.

    | banco | produtos | "UFs cobertas" muda em |
    |---|---|---|
    | PAM | 14 | 7 |
    | PEVS | 10 | 10 |
    | PPM | 14 | 3 |
    | COMEX | 118 | 108 |
    | total | 156 | 128 |

    | recorte, período inteiro | antes | agora |
    |---|---|---|
    | PAM · açaí | 15 / 27 | 16 / 27 |
    | PAM · castanha de caju | 11 / 27 | 16 / 27 |
    | PEVS · açaí (fruto) | 9 / 27 | 14 / 27 |
    | PEVS · pinheiro brasileiro (madeira em tora) | 0 / 27 | 7 / 27 |
    | PPM · lã | 6 / 27 | 14 / 27 |
    | COMEX · bambus para cestaria | 6 / 27 | 23 / 27 |
    | PAM · açaí × RS, "UFs" e "Anos" | 0 / 27 · 11 / 52 | 0 / 27 · 0 / 52 |

  - No COMEX, o ano do mapa costuma ser o ano em curso, ainda parcial. Os bambus para cestaria
    tiveram comércio em 6 UFs em 2026 e em 23 no período.
  - As dicas dizem o critério:
    - "16 UFs com valor ou quantidade acima de zero em algum ano do período.";
    - "11 anos com valor ou quantidade acima de zero neste recorte, entre 2015 e 2025.".
- `applyFilters` devolve `ufsCovered`, `ufsCoveredLoading`, `ufsCoveredLoadError`, `ufsTotal` e
  `yearsCovered`. `yearsWithRows` continua, e `yearsCovered` são os anos dele com produção: os dois
  esperam e falham juntos.
- `docs/frontend_data_contract.md`:
  - o §3.4 diz que `ufData` é o último ano do banco;
  - o §3.5 passa a descrever "Anos cobertos" e "UFs cobertas", o que fecha a outra pendência das
    Notas da v1.108.15.
- Nada muda na API, no BFF nem no dbt. O merge não dispara a reconstrução da base analítica.

### Testes
- vitest, `frontend/src/ui/ufCoverage.test.jsx`, novo, com 22 testes. Eles rodam sobre uma base
  analítica em miniatura: linhas por produto, UF e ano, com as leituras derivadas dela como o
  servidor as deriva.
  - 5 sobre as linhas por UF do ano do mapa:
    - os valores de 2000;
    - as regiões;
    - a posição no mosaico;
    - as linhas do resumo no último ano;
    - nenhuma UF num período sem grade.
  - 7 sobre a espera e a conta:
    - a distribuição da cesta carregando ou em falha, com e sem filtro de UF;
    - a cesta pronta;
    - sem cesta;
    - sem produto;
    - o denominador.
  - 4 sobre o critério:
    - açaí × RS, com linhas em todo ano e nenhuma produção;
    - uma UF que produziu no período e não no ano do mapa;
    - uma quantidade sem valor;
    - os anos esperam onde "Linhas" espera.
  - 6 na tela, com o `MainScreen` e a `ViewOverview` de verdade, lidos de uma mesma renderização:
    - a faixa e o cartão com o mesmo número;
    - "…" e "—", com as dicas;
    - açaí × RS;
    - o café de 1999–2000.
- Contraprova com o `dataFilters.js`, o `MainScreen.jsx` e a `ViewOverview.jsx` do `main`:
  - 19 dos 22 testes falham;
  - os 3 que passam são guardas: a posição no mosaico, o último ano e a cesta pronta;
  - açaí × RS lê "Anos cobertos 3 / 3";
  - o café lê "UFs cobertas 0 / 4".
- `MainScreen.cov.test.jsx` e `ViewOverview.test.jsx`:
  - os substitutos de `applyFilters` passam a trazer os campos novos;
  - as dicas de "Anos cobertos" passam a dizer "com valor ou quantidade acima de zero".
- vitest: 2.248 passando em 110 arquivos (22 a mais que na v1.108.20), com a cobertura acima dos
  mínimos, numa rodada só e sem tempo limite estourado. pytest: 2.656 passando (15 pulados no
  Windows, que só rodam no Linux), cobertura de 99,33%. `npm run lint`, `npm run build`,
  `uv lock --check`, `ruff check` e `ruff format --check` passam.

### Notas
- **O "3 maiores" do mapa da Visão geral lista UFs com valor zero.**
  - O açaí × RS lê "3 maiores: RS", com o RS em R$ 0.
  - Na perspectiva Rebanho, o mesmo cálculo alimenta o "3 maiores" e o indicador "UF líder"
    (`ViewRebanho.jsx`).
  - Fica para outra versão.

## [1.108.20] - 2026-11-28

**A suíte do vitest passa a rodar no máximo 6 arquivos de teste ao mesmo tempo, e a matriz da
citação ABNT vira um teste por caso.** Fecha a pendência das Notas da v1.108.11: sob a carga daquela
medição, três suítes completas ao mesmo tempo, 35 das 48 rodadas tiveram alguma falha por tempo
limite, em nove arquivos que aquela versão não tocava. A análise achou duas causas, uma na
configuração do vitest e outra no formato de um teste, e esta versão corrige as duas. Sob a mesma
carga, em 24 rodadas de cada lado, falharam todas as de antes e nenhuma das de depois. Muda só teste
e configuração de teste; nada chega ao painel (sem tag, pela política de release).

### Corrigido
- **O vitest abria um processo de teste por processador lógico, menos um, e na estação de trabalho
  o que acaba primeiro é a memória.** São 19 processos numa máquina de 20 processadores lógicos e
  16 GB, dividida com outras sessões de trabalho que também rodam testes. Medido com a rodada
  completa do CI (`vitest run --coverage`):
  - Sozinha, com 19 processos, a suíte levou de 50 a 65 s, e a memória livre desceu a 8 MB numa
    das duas rodadas e a 134 MB na outra; com 12, levou de 49 a 50 s; com 8, de 53 a 57 s; com 6,
    de 58 a 61 s; com 4, de 78 a 79 s.
  - Com três suítes ao mesmo tempo, num piloto com os testes antigos e dois grupos para cada número
    de processos: com 19, a máquina chegou a 74 processos do node e a 0–1 MB de memória livre,
    passou a ler do disco mais de 100 mil páginas por segundo, e as 6 rodadas falharam, com 7 a 23
    testes estourando o tempo limite em 2 a 6 arquivos por rodada. Com 8, as 6 rodadas passaram,
    mas a memória livre desceu a 65 MB num dos grupos; com 6, passaram, com ao menos 683 MB livres
    e no mesmo tempo (de 138 a 143 s, contra 136 a 146 s com 8).
  - `maxWorkers` agora é 6, ou um a menos que os processadores lógicos, quando isso for menos: o
    CI, com 4, mantém os 3 de hoje. `--maxWorkers` na linha de comando continua valendo por cima
    da configuração.
- **A matriz da citação ABNT fazia num teste só o trabalho de 27.** N1 a N5 desenhavam o
  `AppShell`, abriam a citação e escolhiam o nível 27 vezes cada (9 estados × 3 níveis), dentro dos
  5 s de tempo limite de um teste. Na medição da v1.108.11, foram eles 64 das 65 falhas do
  `AppShell.cov`.
  - Cada um leva de 0,4 a 0,8 s com o arquivo sozinho; de 1,3 a 3,2 s na suíte completa sem outra
    carga; e, sob três suítes com 19 processos, de 4,4 a 7,4 s na mediana, com até 26,1 s. Com 6
    processos e os testes antigos, continuavam os mais lentos da suíte: até 3,8 s, 76% do tempo
    limite.
  - Agora cada caso é um teste (`it.each`), com o próprio tempo limite, e o estado e o nível no
    nome. N1, N2, N3 e N5 viram 27 testes cada; N4 e N6 ficam um por estado, 9 cada, porque N4
    compara os três níveis entre si e N6 não depende do nível. Os 6 testes viram 126, com os mesmos
    casos, as mesmas asserções e o mesmo trabalho, um desenho por caso.

### Testes
- **Diagnóstico por arquivo, antes de mudar.** Um executor de testes temporário, fora do
  repositório, marcou o tempo de cada etapa de cada teste: a carga do arquivo, a preparação
  (`beforeEach`), o corpo, cada desenho (`render`) e cada espera (`waitFor`). Nas 24 rodadas do lado
  de antes da medição abaixo, sob a carga da v1.108.11 e com os 19 processos:

  | arquivo | falhas na v1.108.11 / aqui | onde está o tempo |
  |---|---|---|
  | `AppShell.cov` | 65 / 66 | a matriz ABNT, com 27 desenhos por teste (61 das 66 falhas) |
  | `ViewCadastroProdutos` | 20 / 23 | fluxos de edição do catálogo: nos testes de 2 s ou mais, 4 esperas por teste na mediana, que somam 33% do corpo, e o desenho, 19% |
  | `FilterMenu.cov` | 6 / 3 | o desenho do menu, 85% do corpo nos testes de 2 s ou mais |
  | `absenceGuard` | 4 / 1 | as varreduras, que releem os 106 arquivos-fonte a cada teste: até 5,8 s, contra 0,33 s com a suíte sozinha |
  | `ViewCrossSource.cov` | 3 / 0 | o desenho, 83% do corpo nos testes de 2 s ou mais; uma preparação de 2,6 s |
  | `Heatmap` | 2 / 4 | o primeiro desenho do Plotly no processo, no primeiro teste do arquivo, que teve as 4 falhas: 3,0 s na mediana, até 6,2 s |
  | `ViewCuration.cov` | 1 / 0 | a primeira preparação (até 1,4 s) e o primeiro desenho (0,9 s na mediana) |
  | `ViewGeography.cov` | 1 / 0 | o primeiro desenho (1,0 s na mediana); uma preparação de 3,6 s |
  | `ViewTerritoryCompare` | 1 / 0 | o primeiro desenho (1,5 s na mediana), com corpo de até 3,3 s |

  - Falharam também, aqui e não na v1.108.11, três arquivos de gráficos do Plotly: `BarChart` (2),
    `SankeyChart` (2) e `LineChart` (1). No `AppShell.cov`, as 5 falhas fora da matriz foram do
    redimensionamento da barra lateral (4) e da confirmação da exportação em CSV (1).
  - Todas as 102 falhas foram do corpo do teste, "Test timed out in 5000ms"; nenhuma preparação
    estourou os 10 s que tem. A carga do arquivo, que não corre contra tempo limite nenhum, levou
    3,7 s na mediana e até 14,8 s.
  - Fora a matriz ABNT, nenhum desses testes tem defeito de formato: é o mesmo trabalho, alongado
    pela paginação. Com 6 processos, o teste mais lento de cada arquivo ficou abaixo de 1,25 s, e
    esses arquivos não mudam nesta versão.
- **Medição, antes e depois, com a mesma carga e o método da v1.108.11**: rodadas completas da
  suíte (`vitest run --coverage`) em grupos de três ao mesmo tempo, cada grupo todo de um lado só, e
  a ordem dos lados alternada (antes e depois, depois e antes), para que a carga da máquina, que
  muda ao longo da hora, pese igual nos dois. Foram 8 grupos de cada lado, em dois lotes, o segundo
  começando pelo lado em que o primeiro terminou: 24 rodadas de cada lado. O lado de antes é o
  `main`, com os 19 processos e a matriz ABNT; o de depois, esta versão.

  | | antes | depois |
  |---|---|---|
  | rodadas com alguma falha | 24 de 24 | 0 de 24 |
  | testes que falharam, todos por tempo limite | 102 | 0 |
  | arquivos com falha numa mesma rodada, no máximo | 4 | 0 |
  | tempo da rodada, mediana (mínimo–máximo) | 175 s (138–186) | 134 s (117–147) |
  | memória livre, mínimo de cada grupo | 0–1 MB | 24–1.911 MB |
  | páginas lidas do disco por segundo, pico de cada grupo | 62–124 mil | 19–65 mil |
  | processos do node, pico | 72–74 | 31–32 |
  | memória dos processos do node, pico | 8,4–9,0 GB | 4,3–4,8 GB |
  | carga de um arquivo, mediana / máximo | 3,7 s / 14,8 s | 1,0 s / 4,9 s |
  | corpo de um teste, mediana / percentil 99 / máximo | 18 ms / 2,3 s / 26,1 s | 14 ms / 0,55 s / 1,25 s |
  | preparação de um teste, percentil 99 / máximo | 253 ms / 4,7 s | 30 ms / 0,56 s |

  Falhas por arquivo, somadas nas 24 rodadas: `AppShell.cov` 66 → 0, `ViewCadastroProdutos` 23 → 0,
  `Heatmap` 4 → 0, `FilterMenu.cov` 3 → 0, `BarChart` 2 → 0, `SankeyChart` 2 → 0, `LineChart` 1 → 0
  e `absenceGuard` 1 → 0. Os arquivos da lista da v1.108.11, com todos os testes de cada um:

  | arquivo | preparação, máximo | corpo, mediana | corpo, máximo |
  |---|---|---|---|
  | `AppShell.cov` | 2.541 → 272 ms | 254 → 110 ms | 26.143 → 747 ms |
  | `ViewCadastroProdutos` | 1.278 → 165 ms | 519 → 246 ms | 8.603 → 1.246 ms |
  | `FilterMenu.cov` | 164 → 10 ms | 461 → 284 ms | 6.151 → 839 ms |
  | `absenceGuard` | 37 → 7 ms | 1 → 1 ms | 5.828 → 397 ms |
  | `ViewCrossSource.cov` | 2.645 → 146 ms | 199 → 79 ms | 3.076 → 568 ms |
  | `Heatmap` | 83 → 10 ms | 129 → 39 ms | 6.245 → 1.042 ms |
  | `ViewCuration.cov` | 1.445 → 468 ms | 152 → 66 ms | 2.943 → 571 ms |
  | `ViewGeography.cov` | 3.621 → 322 ms | 76 → 30 ms | 2.640 → 425 ms |
  | `ViewTerritoryCompare` | 556 → 161 ms | 277 → 72 ms | 3.303 → 690 ms |

  E a matriz ABNT, cada teste de antes (27 casos; N6, 9) contra cada teste de depois (um caso; N4,
  os três níveis de um estado):

  | teste | antes, mediana / máximo | depois, mediana / máximo |
  |---|---|---|
  | N1 | 7,4 s / 26,1 s | 114 / 230 ms |
  | N2 | 6,3 s / 18,1 s | 114 / 262 ms |
  | N3 | 5,0 s / 10,0 s | 107 / 296 ms |
  | N4 | 4,7 s / 12,1 s | 348 / 482 ms |
  | N5 | 4,4 s / 15,2 s | 110 / 252 ms |
  | N6 | 1,4 s / 2,6 s | 81 / 217 ms |

  - Os dois lotes concordam: as 12 rodadas de antes falharam em cada um (64 falhas no primeiro, 38
    no segundo), e nenhuma de depois.
  - No segundo lote, os dois lados ficaram mais rápidos juntos (antes, de 175–186 s para 138–147 s;
    depois, de 134–147 s para 117–122 s): a máquina começou o lote com 4,5 GB livres, contra 2,7 GB
    no primeiro.
- **Contraprova.**
  - **O limite de processos.** O lado de antes é o próprio `main`, e falhou nas 24 rodadas. No
    piloto, com os testes antigos, 19 processos falharam nas 6 rodadas e 6 processos passaram nas
    6: o que tira as falhas é o limite. A divisão da matriz, sozinha, não as tiraria: 41 das 102
    falhas de antes foram fora da matriz ABNT, em 8 arquivos.
  - **A divisão da matriz, com o tempo limite encurtado.** O `AppShell.cov` sozinho, com
    `--testTimeout=300`: com os testes antigos, N1 a N5 reprovam, 5 de 5, com "Test timed out in
    300ms"; com os novos, os 199 testes passam. Sozinho, cada teste antigo de matriz leva de 0,4 a
    0,8 s, e cada caso novo, até 0,12 s.
  - **As asserções são as mesmas.** Seis mutantes do montador da citação em `AppShell.jsx`, um por
    invariante, rodaram contra os testes antigos (numa cópia temporária do arquivo do `main`) e
    contra os novos:

    | mutante | testes antigos que reprovam | casos novos que reprovam |
    |---|---|---|
    | nenhum | nenhum dos 6 | nenhum dos 126 |
    | `undefined` no nível "Por banco de dados" | N1 | N1: 8 de 27 |
    | espaço duplo no nível detalhado das perspectivas de um banco só | N2 | N2: 6 de 27 |
    | a entidade sem caixa alta | N3 | N3: 27 de 27 |
    | o nível detalhado com um título próprio | N4 | N4: 9 de 9 |
    | a referência sem o ponto final | N5 | N5: 27 de 27 |
    | a citação no texto em caixa alta, a regressão da v1.31.0 | N6 | N6: 9 de 9 |

    Cada mutante reprova o mesmo invariante nos dois lados, e só ele. Os testes novos dizem também
    em que casos: o N1 reprova nos 8 estados que têm uma fonte a nomear no nível "Por banco de
    dados" (o cruzamento sem séries não tem), e o N2, nos 6 estados de um banco só.
- vitest: 2.226 passando em 109 arquivos (2.106 no `main`: os 6 testes da matriz viram 126), com
  a cobertura acima dos mínimos (instruções 88,36%, ramos 78,92%, funções 86,44%, linhas 90,94%).
  pytest: 2.656 passando (15 pulados no Windows, que só rodam no Linux). `npm run lint` e `ruff`
  limpos. `npm run build` gera o mesmo `dist` com a configuração do `main` e com a desta versão:
  os 69 arquivos, byte a byte.

### Notas
- **O tempo limite de 5 s não muda.** Com o limite de processos, o teste mais lento da suíte, sob
  três suítes ao mesmo tempo, levou 1,25 s, um quarto dele. Subir o tempo limite não tiraria a
  paginação, só a esconderia, e um teste que ficasse lento de verdade deixaria de aparecer.
- **O `pool` continua o padrão, `forks`.** Trocar para `threads` não foi medido: o limite de
  processos já tira as falhas, e a troca mudaria como os arquivos de teste se isolam uns dos
  outros, o que pediria uma medição própria.
- **No modo de observação** (`npm run test:watch`), o padrão do vitest era metade dos processadores
  lógicos, 10 nesta máquina, e passa também a 6. No CI, a suíte continua com 3 processos.
- **Outras sessões durante a medição.** No começo de cada grupo ficou registrado o que mais rodava
  testes na máquina: um pytest de outra sessão (`pytest tests/ -q --tb=short --maxfail=1`, na
  cópia principal do repositório) rodava no começo de 5 dos 8 grupos de antes e de 6 dos 8 de
  depois, e nenhum outro vitest. O grupo de depois com menos memória livre, 24 MB, foi um desses.

## [1.108.19] - 2026-11-27

**A ficha técnica do Perfil do produto diz a unidade em que a fonte publica o produto, e o produto
do UN COMTRADE sem unidade não derruba mais o Perfil nem o Comparativo entre produtos.** Fecha a
segunda pendência das Notas da v1.108.7. Para um produto de massa ou de volume, a linha "Unidade
nativa" mostrava a unidade-base da família com o nome longo dela, "t (toneladas)" ou "m³ (metros
cúbicos)", qualquer que fosse a unidade da fonte. O produto já chega com `unit_native`, o rótulo
da fonte, e a ficha passa a mostrá-lo como a fonte o escreve.

Medido na produção em 2026-11-27, só leitura, pela lista de produtos que o próprio painel recebe
(`products` de `/api/snapshot`):

| banco | produtos | a fonte publica em | a ficha dizia |
|---|---|---|---|
| COMEX | 55 | QUILOGRAMA LIQUIDO | t (toneladas) |
| COMEX | 8 | TONELADA METRICA LIQUIDA | t (toneladas) |
| COMEX | 55 | METRO CUBICO | m³ (metros cúbicos) |
| UN COMTRADE | 50 | Peso em quilogramas | t (toneladas) |
| UN COMTRADE | 49 | Volume em metros cúbicos | m³ (metros cúbicos) |
| UN COMTRADE | 1 (440335) | Sem unidade (N/A) | a perspectiva quebrava |
| PPM | 3 (casulos do bicho-da-seda, lã, mel de abelha) | Quilogramas | t (toneladas) |
| PPM | 1 (leite) | Mil litros | m³ (metros cúbicos) |
| PEVS | 5 | Toneladas | t (toneladas) |
| PEVS | 5 | Metros cúbicos | m³ (metros cúbicos) |
| PAM | 12 | Toneladas | t (toneladas) |

Em 109 dos 243 produtos de massa ou de volume, a fonte publica em outra unidade (quilogramas ou
mil litros); nos outros 134, a unidade é a mesma, dita com outras palavras. As 12 contagens (10 da PPM,
2 da PAM) já mostravam o rótulo da fonte desde a v1.108.7 e não mudam.

### Corrigido
- **Unidade nativa.** A linha mostra `unit_native` como a fonte o escreve: "QUILOGRAMA LIQUIDO" na
  mandioca do COMEX (07141000), "Mil litros" no leite da PPM. As quantidades na tela continuam na
  unidade escolhida nas convenções métricas, que cada cartão e cada eixo nomeia: a mandioca de 2026
  segue "244 t", ou "243.954 kg" com kg escolhido, e a ficha diz a unidade da fonte nos dois casos.
  Um produto que chegue sem `unit_native` mostra "—", nunca a unidade-base. As contagens mantêm a
  regra da v1.108.7: uma unidade que a tela não sabe nomear aparece como "unidade não
  identificada".
- **Produto com família de unidade desconhecida.** No UN COMTRADE, as linhas do 440335 (toras de
  tiama, mansonia, ilomba, dibetou, limba e azobé) não publicam unidade, e o produto chega com a
  família `desconhecida`, que o registro de famílias do painel não tem. Com ele na cesta (todos os
  países declarantes, valor em 2000–2005), o Perfil inteiro dava lugar a "Cannot read properties of
  undefined (reading 'long')", erro na leitura da própria linha "Unidade nativa", e o Comparativo
  a "… (reading 'label')", na coluna Família. Agora:
  - a ficha mostra "Unidade nativa: Sem unidade (N/A)" e "Família de unidade: não identificada", e
    a coluna Família do Comparativo diz "não identificada";
  - a quantidade e o preço, que não existem para esse produto, mostram "—" com o rótulo "unidade
    não identificada", e não mais "t", que o Perfil tomava emprestado da família de massa.

### Testes
- `ViewProductProfile.test.jsx`: 6 testes novos, com os produtos e os números que a produção serve
  (a mandioca do COMEX, o leite e o mel da PPM, o 440335 do UN COMTRADE), e o teste da soja passa a
  esperar "Toneladas".
- `ViewProductCompare.cov.test.jsx`: 1 teste novo, a família desconhecida na coluna Família.
- `ViewProductProfile.cov.test.jsx`: a ficha do produto de fluxo passa a conferir "Toneladas", e o
  comentário que dava a família desconhecida como latente agora registra o 440335.
- Contraprova: com as duas perspectivas do `main` no lugar, os 9 testes novos ou alterados
  reprovam, os da família desconhecida pela mesma falha da prévia, e os outros 50 dos três arquivos
  passam.

### Notas
- A primeira pendência das Notas da v1.108.7 (um produto sem valor na janela é desenhado como
  rebanho) está em outra mudança, porque a causa é outra.
- Visto de passagem, fora dos arquivos desta mudança: o `UnitFamilyTag` (`UnitFamily.jsx`) supõe
  que toda família está no registro. As outras telas o chamam com uma família fixa (massa, volume,
  contagem, rendimento), então só o Perfil o chamava com a família de um produto, e a correção foi
  na chamada.

## [1.108.18] - 2026-11-27

**Um produto sem valor na janela continua sendo o que é: no Perfil do produto e no Comparativo
entre produtos, a lavoura não vira rebanho, e a tela diz por que falta o valor.** Fecha a primeira
pendência das Notas da v1.108.7. As duas perspectivas decidiam se um produto era estoque (o
efetivo dos rebanhos) pelo valor: sem valor positivo na janela, era rebanho. Só a PPM informa a
natureza da medida (`measure_kind`), e só o efetivo é estoque; toda lavoura, toda extração e
silvicultura e todo código de comércio são fluxo. Bastava uma janela inteira dentro da lacuna da
convenção para a soja de 1974–1979 sob o IPCA aparecer com "Efetivo", "Pico histórico" e "Onde
Soja (em grão) é criado", com um zero para cada UF, e para o Comparativo indexar soja, milho e
arroz pela tonelagem sob o título "Evolução relativa do efetivo (cabeças)".

Onde isso acontecia, medido na produção em 2026-11-27, só leitura, pela lacuna que o próprio
painel recebe (`valueGap` de `/api/snapshot`):

| banco | convenção | anos sem valor | correção que alcança esses anos |
|---|---|---|---|
| PAM (14 produtos, nenhum com `measure_kind`) | R$ · IPCA | 1974–1979 | IGP-DI |
| PAM | R$ · IGP-M | 1974–1989 | IGP-DI |
| PAM | US$, nominal e CPI | 1974–1993 | — |
| PAM | €, nominal e HICP | 1974–1998 | — |
| PEVS (10 produtos, nenhum com `measure_kind`) | R$ · IGP-M | 1986–1989 | IPCA e IGP-DI |
| PEVS | US$, nominal e CPI | 1986–1993 | — |
| PEVS | €, nominal e HICP | 1986–1998 | — |
| COMEX (118 produtos, nenhum com `measure_kind`) | €, nominal e HICP | 1997–1998 | — |

Uma janela toda dentro de uma dessas faixas bastava. O UN COMTRADE não tem lacuna em R$ nem em €.
Na PPM os 14 produtos trazem a natureza da medida (8 rebanhos, 6 fluxos), e o Perfil a lia
primeiro; o Comparativo não, e um produto da PPM que não é rebanho, numa janela sem valor, também
era indexado como efetivo.

### Corrigido
- **Perfil do produto.** A natureza da medida vem só de `measure_kind`. Um fluxo sem valor na
  janela mostra os cartões de um fluxo:
  - o cartão "Valor" mostra "—" e diz por quê, com a frase da "Variação acumulada"
    (`deltaWhyNot`): "sem valor em 1979 nesta convenção — a série do IPCA não alcança esse ano (o
    IGP-DI alcança)". Com valor no último ano e sem valor no anterior, a variação é recusada com o
    mesmo motivo ("1980 vs. 1979 · sem valor em 1979 nesta convenção — …"); até aqui o subtítulo
    só explicava a recusa por reforma monetária;
  - a quantidade segue em t, nunca multiplicada como contagem (a trava da v1.108.7 continua);
  - os gráficos de valor, de preço e de participação dizem "Nenhum ano de 1974–1979 tem valor
    nesta convenção." em vez de desenhar um eixo vazio de 0 a 4 "R$";
  - no ranking por UF, uma UF sem valor nesta convenção não é mais uma barra de zero: o `|| 0` da
    ordenação e da medida a trazia de volta. Sem nenhuma UF com valor, o cartão diz "Nenhuma UF tem
    valor nesta convenção em 1974–1979, e o ranking é pelo valor." em vez de "Sem dados por UF
    para este produto."; com só algumas, as que ficam de fora são nomeadas sob o gráfico;
  - a ficha técnica perde a linha "Tipo de medida: Estoque (efetivo)".
- **Comparativo entre produtos.** A mesma regra. Um fluxo sem valor na janela fica fora do
  índice, do ano-base, da correlação e da legenda, mostra "—" na tabela e é nomeado sob o gráfico
  ("Sem valor nesta convenção: …", com o que isso custa). Ele sai da lista ANTES do cálculo do
  ano-base: `commonBaseYear` precisa de valor em cada série que recebe, e um único produto sem
  valor apagaria o índice de todos os outros. Sem nenhum produto para desenhar, o cartão não
  desenha eixos. A correlação de um produto sem valor é "—", nunca a da tonelagem no lugar da do
  valor.
- **O minigráfico dos cartões do Perfil.** Ele desenhava um ano ausente como zero
  (`Sparkline.jsx` lê `Math.min(null, …)` como 0). Cada cartão passa a receber só os anos com a
  medida, e com menos de dois anos não há traço.

### Testes
- `ViewProductProfile.test.jsx`: 7 testes, com os números da soja medidos na produção (1978–1981
  sob o IPCA). Um deles substitui o teste da v1.108.7 que aceitava o leiaute de rebanho para a
  lavoura sem valor, e mantém a trava dele: a quantidade em t.
- `ViewProductCompare.cov.test.jsx`: 2 testes novos e 1 reescrito, pelo mesmo motivo.
- Contraprova: com as duas perspectivas do `main` no lugar, os 10 testes novos ou reescritos
  reprovam, e os outros 50 dos três arquivos passam.

### Notas
- A segunda pendência das Notas da v1.108.7, a "Unidade nativa" da ficha técnica, segue em
  outra mudança, porque a causa é outra.
- Visto de passagem, fora dos arquivos desta mudança:
  - o minigráfico (`Sparkline.jsx`) desenha ausência como zero também nas outras perspectivas
    que o usam (Visão geral, Produtividade, Rebanho); aqui a correção foi nas chamadas;
  - com a soja de 1974–1979 sob o IPCA, o cabeçalho diz "UFs cobertas 0 / 27";
  - a ficha técnica mostra "Valor ausente 0,0%" ao lado de "Valor (1979) —": a primeira linha é a
    marca de qualidade da fonte (o IBGE publicou o valor), a segunda é a convenção escolhida.

## [1.108.17] - 2026-11-27

**Um ponto sem vizinho passa a aparecer nos gráficos de linha.** Fecha a pendência das Notas da
v1.108.10, "Um ano isolado não desenha linha". Os três gráficos de linha (`LineChart`,
`MultiLineChart` e `DualAxisLineChart`) desenham só a linha, e o Plotly desenha cada trecho de
pontos consecutivos com valor como um caminho que vai de um ponto ao seguinte. Um trecho de um
ponto só é um caminho sem segmento: não aparece nada, e o preenchimento sob a linha fecha uma área
zero. A dica ao passar o mouse mostrava o valor, e o cartão ficava em branco. Medido em 2026-11-27
no Perfil do produto, UN COMTRADE com todos os países, código 440333: a quantidade em m³ e o preço
implícito só existem em 2001, e os dois cartões desenhavam os caminhos `M579,9.15` e `M579,8.65`,
e nada mais.

### Corrigido
- **Um ponto com valor e sem vizinho com valor ganha um marcador**, na cor da série e no eixo dela,
  desenhado depois das linhas e da tendência (`frontend/src/charts/isolatedPoints.js`, novo).
  Vizinho é a entrada ao lado no vetor de dados, não o ano ao lado no calendário, porque é isso que
  o Plotly liga: um ano que falta no vetor (em vez de vir nulo) é atravessado pela linha, e os
  pontos dos dois lados aparecem. O zero é um valor. O resto não muda:
  - a linha continua com o mesmo modo, preenchimento, dica e tendência, e uma lacuna continua
    aberta: o marcador só vai onde a linha não desenha nada, e nada é desenhado entre dois pontos
    que a linha não liga;
  - o marcador não responde à dica (`hoverinfo: 'skip'`): a linha já responde naquele ano, e uma
    segunda resposta repetiria o valor na caixa. Medido no navegador: no preço de 440333, a caixa
    de 2001 traz uma entrada só, "2001  177,45";
  - um gráfico sem ponto isolado recebe as mesmas séries e o mesmo leiaute de antes, objeto a
    objeto.
- **A legenda.** Com a legenda do Plotly à mostra (o padrão do `MultiLineChart` e do
  `DualAxisLineChart`), a série e os seus marcadores dividem um grupo de legenda: esconder a série
  na legenda esconde os pontos também. Qualquer grupo muda a ordem padrão da legenda do Plotly
  para `'grouped'`, que espaça grupo a grupo a legenda e a caixa da dica, que copia a ordem dela;
  por isso a legenda pede `traceorder: 'normal'`, a ordem de antes. Sem a legenda do Plotly
  (`showLegend={false}`, e o `LineChart`, que não tem legenda), nada é agrupado.
- **O eixo dos anos fica onde estava.** O Plotly deixa uma margem em volta de marcadores, 5% do
  eixo mais o raio, e não em volta de uma linha, então um marcador no primeiro ou no último ano
  alargava aquela ponta do eixo dos anos em cerca de 6%: no 440392 com todos os países, o cartão
  da quantidade passava a ir de 2000 a 2025,44, e o do valor, logo acima, ficava em 2000 a 2024.
  O eixo passa a ser recortado de volta aos anos das próprias linhas
  (`autorangeoptions.clipmin`/`clipmax`), e o marcador é desenhado inteiro na borda
  (`cliponaxis: false`); num zoom, o Plotly continua escondendo o marcador cujo ano fica de fora.
  Medido no navegador, os cartões de 440333 vão de 2000 a 2001 e os de 440392 de 2000 a 2024, como
  no `main`. O eixo dos valores mantém a reserva do marcador: quando o ponto isolado é o extremo
  da série, aquela ponta anda 3,75 px (no 440333, o ponto de 2001 desceu de 9,15 px para 12,9 px
  do topo na quantidade, e de 8,65 px para 12,4 px no preço), e os rótulos do eixo não mudam,
  porque `ptBrLinearAxis` os fixa pelo dado. Quando o ponto isolado não é o extremo, nada anda: o
  preço de 2024 de 440392 fica a 16,73 px do topo antes e agora.

### Medido na produção
Em 2026-11-27, só leitura, pela prévia local: em cada banco, as três séries que o Perfil do produto
desenha para cada produto (valor, quantidade e preço implícito), no recorte nacional (no UN
COMTRADE, com o Brasil e com todos os países como país reporter), em R$ nominal e no período
inteiro, contadas com a regra do gráfico. Cada célula diz quantas séries têm um ponto isolado e,
entre parênteses, quantas delas não desenhavam nada, porque todos os seus pontos eram isolados:

| banco | produtos | valor | quantidade | preço |
|---|---|---|---|---|
| IBGE PEVS | 10 | 0 | 0 | 0 |
| IBGE PAM | 14 | 0 | 0 | 0 |
| IBGE PPM | 14 (6 com valor) | 0 | 0 | 0 |
| MDIC COMEX | 118 | 7 (7) | 7 (7) | 11 (5) |
| UN COMTRADE, Brasil | 90 | 7 (7) | 7 (6) | 7 (6) |
| UN COMTRADE, todos os países | 100 | 0 | 5 (4) | 5 (4) |

São 56 séries, cada uma com um ponto isolado, e 46 delas eram um cartão em branco. Exemplos: no
COMEX, 44032300 só tem valor e quantidade em 2018, e o preço de 08011900 (cocos frescos) tem 29
anos, com 1997 isolado; no UN COMTRADE com todos os países, 440331, 440332, 440333 e 440334 têm
quantidade e preço num ano só, e 440392 tem quantidade e preço de 2000 a 2017 e, depois, só em
2024.

### Testes
- vitest, 40 casos novos:
  - `isolatedPoints.test.js` (novo, 24): o que o Plotly desenha (o zero é valor; nulo, `NaN`,
    infinito e texto em branco são lacuna); quais pontos ficam sem vizinho (o vetor, não o
    calendário; um `x` nulo também quebra o trecho; vale o menor de `x` e `y`); o formato exato do
    marcador; o grupo de legenda só com legenda, em cópias, sem alterar o objeto de quem chama; o
    recorte do eixo dos anos, que cobre todas as linhas, conta o ano sem valor e não existe com um
    ano só;
  - `LineChart.test.jsx` (novo, 8): o caso de 440333, o ponto único, as lacunas abertas, o zero, o
    `valueKey`, o traço e o eixo idênticos quando nada fica isolado, a tendência intacta e o
    marcador por último;
  - `MultiLineChart.test.jsx` (5) e `DualAxisLineChart.test.jsx` (3): cor e eixo do marcador, a
    ordem (linhas, tendências, marcadores), o grupo e a ordem normal com legenda, nada agrupado
    sem ela, nada acrescentado (séries, legenda e eixo) quando todo ponto tem vizinho.
- Contraprova, com os três gráficos do `main` no lugar e os testes desta versão: 11 dos 25 casos
  dos três arquivos de gráfico falham, todos porque não há marcador ou grupo; os 14 que passam
  são os 9 que já existiam e os 5 novos que conferem o que não muda (a série vazia, nada agrupado
  sem legenda, nada acrescentado quando todo ponto tem vizinho).

### Notas
- **Um ano que falta no vetor é atravessado pela linha.** O gráfico liga entradas consecutivas do
  vetor; um ano sem linha nenhuma na base (em vez de um ano com valor nulo) não está no vetor, e a
  linha passa reto por cima dele, como se houvesse um valor ali (no 440392 com todos os países,
  2022). Medido na mesma rodada, na série de valor: no COMEX, 26 séries com 43 anos atravessados;
  no UN COMTRADE com o Brasil, 17 séries com 32; com todos os países, 6 com 6; no IBGE, nenhum.
  Quem monta a série sabe se o ano ausente é "sem registro" ou "fora do período"; o gráfico não, e
  por isso esta versão não mexe nisso.
- **O preenchimento sob a linha atravessa as lacunas.** No `LineChart`, o Plotly junta os trechos
  do preenchimento até o zero (`fill: 'tozeroy'`) num polígono só, ignorando as lacunas da linha:
  entre dois trechos, a área fica sob uma reta que liga o fim de um ao começo do outro. A tarefa
  desta versão pedia o preenchimento intocado, e ele não mudou.
- **Rótulos de ano repetidos num eixo curto.** Num eixo de 2000 a 2001, o Plotly escolhe um passo
  de fração de ano, e o formato inteiro (`tickformat: 'd'`, em `yearAxis`, `_base.jsx`) imprime
  "2000 2000 2000 2001 2001". Vale para todo gráfico de anos com poucos anos, antes e agora.
- **O que a medição não cobriu.** Só as séries nacionais de cada produto no Perfil do produto (e,
  no UN COMTRADE, as de todos os países). Séries por UF, por parceiro e as das outras perspectivas
  não foram contadas; a correção vale para todas, porque mora nos três gráficos.

## [1.108.16] - 2026-11-27

**Na barra de cor vertical, a unidade deixa de invadir o rótulo de cima.** Fecha o achado das
Notas da v1.108.6. Nos mapas de calor com barra vertical (o da Geografia, de 6 linhas em diante, e
o de "Sazonalidade e tendências", sempre), a caixa da unidade invadia a do rótulo do valor mais
alto da escala, e uma unidade larga ficava colada sobre ele ("R$ mi" sobre "543", "US$ mi" sobre
"271"). A barra horizontal do mapa de calor curto, corrigida na v1.108.6, não muda.

### Corrigido
- **A unidade da barra vertical passa a ser uma anotação acima da barra, e não mais o título
  dela.** A causa foi medida numa prévia local contra a produção (só leitura), em 2026-11-27, com o
  Plotly 4.3.0, a tela de 1280 px e as caixas lidas depois de `document.fonts.ready`. Com o título
  no alto, o Plotly desce a ponta de cima da barra pela altura do título mais 5 px fixos
  (`colorbar/draw.js`, onde o próprio código marca "TODO: configurable") e centra o rótulo de cima
  nessa ponta: o rótulo sobe 6 px, e a parte de baixo das letras do título já ocupa metade desses 5
  px. Os atributos `ypad`, `len` e `y` movem o título e a barra juntos; só com o título vazio dá
  para posicionar os dois separadamente. A invasão no `main`, medida num Edge sem janela, em escala
  1:1 (no navegador do app, em escala 1,5, a vertical é de 2,1 px, o número das Notas da v1.108.6):

  | perspectiva | recorte | unidade sobre o rótulo | vertical | horizontal |
  |---|---|---|---|---|
  | Geografia | PEVS extração, 7 UFs | "R$ mi" sobre "543" | 1,8 px | 14,3 px |
  | Geografia | o mesmo, em US$ | "US$ mi" sobre "271" | 1,8 px | 17,7 px |
  | Geografia | PAM, 6 UFs | "R$ bi" sobre "150" | 1,8 px | 9,2 px |
  | Geografia | PAM, 12 UFs | "R$ bi" sobre "150" | 1,8 px | 10 px |
  | Sazonalidade e tendências | COMEX, US$ | "US$" sobre "10 bi" | 1,8 px | 5,5 px |

- **A unidade fica entre a barra de ferramentas do gráfico e o rótulo de cima, e a barra se afasta
  20 px das bordas de cima e de baixo do gráfico.** Com a correção, nos cinco casos da tabela: 3,5
  px entre a unidade e o rótulo de cima, e 2,7 px entre a barra de ferramentas (zoom, download),
  que aparece ao passar o mouse, e a unidade. Num celular (375 px, tela de toque), onde a barra de
  ferramentas fica sempre visível: 3,5 px e 3,1 px. A unidade mais larga, "US$ mi", cabe na figura
  com 28,5 px de sobra a 1280 px e 41,5 px a 375 px. O afastamento é o mesmo em cima e embaixo
  porque o Plotly não oferece um afastamento só da ponta de cima que não dependa da altura do
  gráfico.
- **Os números ficam num lugar só.** `VERTICAL_COLORBAR` e `verticalColorbarUnit`, em
  `frontend/src/charts/_base.jsx`, servem aos dois mapas de calor, que deixam de poder divergir; o
  comentário ao lado traz a conta, pixel a pixel.
- **As linhas mantêm a altura.** No mapa de calor da Geografia, a margem de cima passa de 22 para
  32 px e a figura cresce os mesmos 10 px, então o gráfico continua com 24 × linhas − 14 px (130 px
  com 6 UFs, 154 com 7, 274 com 12). No de Sazonalidade, a margem declarada passa de 30 para 32 px,
  que é o que o Plotly já usava para caber os meses no alto, e o gráfico continua com 180 px. A
  barra fica 2 px mais curta (6 UFs: 92 → 90 px; 7 UFs: 116 → 114; 12 UFs: 236 → 234;
  Sazonalidade: 142 → 140) e passa a ficar centrada na altura do gráfico.
- **A barra horizontal (até 5 linhas) não mudou.** Medida com o `main` e com a correção, nas mesmas
  condições (PAM, 5 regiões), dá as mesmas caixas: figura, gráfico, barra, unidade e rótulos.

### Testes
- vitest, 19 testes novos e 2 reescritos, em 3 arquivos:
  - `frontend/src/charts/_base.colorbar.test.js`, 5 novos (de 7 para 12): a conta das duas folgas,
    com as alturas de caixa medidas no navegador (a unidade a pelo menos 3 px do rótulo de cima e a
    pelo menos 2 px da barra de ferramentas); a forma da anotação; a unidade começando na borda
    esquerda da barra; nenhuma anotação sem unidade.
  - `frontend/src/charts/Heatmap.test.jsx`, 6 novos e 2 reescritos (de 31 para 37): na varredura de
    1 a 15 linhas, nenhuma barra tem título, em nenhuma orientação; num bloco novo, de 6 a 15
    linhas, a anotação, o afastamento de 20 px, a altura do gráfico sob a margem de 32 px, a falta
    de unidade e a altura fixada por quem chama o componente. Os reescritos ("a unidade fica acima
    da barra nas duas orientações" e "de 6 linhas em diante") descreviam a unidade como título da
    barra vertical.
  - `frontend/src/charts/MonthYearHeatmap.test.jsx`, arquivo novo, 8 testes: este mapa de calor não
    tinha nenhum. Cinco tratam da unidade; três fixam o que não podia mudar (as três marcas da
    escala; o ano mais recente no alto e o mês sem dado como "sem dado"; o gráfico vazio).
- **O que esses testes não veem.** O Plotly é simulado nos testes e o jsdom não mede texto: eles
  conferem a configuração que o painel envia e a conta das folgas, com as caixas medidas no
  navegador. A prova de que a unidade não encosta mais no rótulo são as medições acima.
- Contraprova: com os três arquivos de origem do `main`, 11 testes falham pelo motivo esperado (a
  unidade como título da barra, `'R$'` e `'US$'` onde deveria estar vazio; a anotação ausente; o
  afastamento ausente, `ypad` indefinido; as margens de 22 e 30 px), e `_base.colorbar.test.js` nem
  carrega, porque `VERTICAL_COLORBAR` não existe no `main`. Os outros 34 passam: são comportamentos
  que não podem mudar.
- vitest: 2017 passando em 107 arquivos (eram 1998 em 106), com a cobertura acima dos mínimos.
  pytest: 2640 passando (15 pulados no Windows, que só rodam no Linux). eslint, `vite build`, ruff e
  `uv lock --check` sem erro.

### Notas
- As capturas de antes e depois (o canto da barra ampliado 4 vezes e o cartão inteiro, nos cinco
  recortes da tabela e nas 5 regiões, com as medidas em JSON) estão na pasta de notas das sessões,
  no computador local (`mapa-calor-unidade-screens/`).
- **Achado no caminho, fora do escopo:** na Geografia, o console registra `maplibre error:
  layers.uf-selected.paint.line-color: color expected, "var(--embrapa-green-darker, #003c1d)"
  found`. O mapa do Brasil (`BrazilChoropleth.jsx`) passa uma variável CSS como cor do contorno da
  UF selecionada, e o maplibre não lê variáveis CSS. Quando a validação falha, o `addLayer` do
  maplibre 6.18 sai sem criar a camada, então o contorno da seleção não é desenhado (lido no código
  do maplibre, não conferido na tela). O mapa municipal (`MunicipioChoropleth.jsx`) faz o mesmo com
  o contorno do município selecionado. É anterior a esta versão e igual no `main`.

## [1.108.15] - 2026-11-27

**"Anos cobertos", em "Seleção ativa", passa a contar os anos com linhas do recorte, das mesmas
contagens que "Linhas" soma.** Fecha a pendência das Notas da v1.108.9. O contador contava os anos
do período, com linhas ou sem elas. Com o açaí do PAM e o período 1990–2000, a tela lia "Linhas 0"
ao lado de "Anos cobertos 11 / 52", e o açaí não tem nenhuma linha antes de 2015. Um código do
COMEX com uma única linha, em 2010, lia "30 / 30".

### Corrigido
- **O contador conta os anos da série da tela cujo ponto soma ao menos uma linha da base
  analítica.** A série que a tela desenha tem um ponto para cada ano do banco dentro do período,
  com linhas ou sem elas, e o contador era o número de pontos. Desde a v1.108.9, cada ponto traz
  quantas linhas da base analítica ele soma, e "Linhas" é a soma dessas contagens. `applyFilters`
  (`frontend/src/ui/dataFilters.js`) passa a devolver também os anos dos pontos com contagem maior
  que zero (`yearsWithRows`), e "Anos cobertos" é quantos eles são. Os dois contadores saem das
  mesmas contagens e não se contradizem: sem linha, nenhum ano; e onde as linhas não são
  conhecidas, os anos também não são.

  Medido numa prévia local contra a produção (só leitura), em 2026-11-27, e conferido em cada caso
  com `count(distinct reference_year)` na base analítica, sem os produtos ocultos pelo ciclo de
  vida, como toda leitura do painel.

  | recorte | antes | agora | anos com linhas na base analítica | linhas |
  |---|---|---|---|---|
  | PAM · açaí · 1990–2000 | 11 / 52 | 0 / 52 | nenhum | 0 |
  | PAM · açaí · 2010–2020 | 11 / 52 | 6 / 52 | de 2015 a 2020 | 33.024 |
  | PAM · açaí · Pará · 2010–2020 | 11 / 52 | 6 / 52 | de 2015 a 2020 | 847 |
  | COMEX · 08013100 (castanha de caju com casca) · todo o período | 30 / 30 | 25 / 30 | de 1997 a 2026, sem 1998, 2001 e 2003 a 2005 | 1.382 |
  | COMEX · 44039200 (madeira de faia em bruto) · todo o período | 30 / 30 | 1 / 30 | 2010 | 1 |
  | PEVS · Portel + Breves (PA) · silvicultura (291) | 40 / 40 | 0 / 40 | nenhum | 0 |
  | PAM · abertura, sem filtro | 52 / 52 | 52 / 52 | os 52 | 3.349.171 |
  | PEVS · Pará · 2010–2020 | 11 / 40 | 11 / 40 | os 11 | 11.170 |
  | PEVS · Portel + Breves (PA) · todos os anos | 40 / 40 | 40 / 40 | os 40 | 560 |

- **A dica do número diz quais são esses anos**, o que o período sozinho não diz: o açaí de 2010 a
  2020 só tem linhas a partir de 2015. A dica lê "6 anos com linhas da base analítica neste
  recorte, entre 2015 e 2020."; com um ano só, "1 ano com linhas da base analítica neste recorte:
  2010."; sem nenhum, "Nenhum ano com linhas da base analítica neste recorte."
- **Onde "Linhas" espera, "Anos cobertos" espera junto; onde "Linhas" só estima, "Anos cobertos"
  diz que não sabe.**
  - Enquanto o território carrega (um recorte abaixo da UF, ou o cubo da cesta × UF), os dois
    mostram "…"; depois de uma falha, os dois mostram "—", com as mesmas dicas.
  - Sem contagem (uma resposta de antes da v1.108.9, ou um filtro de UF num banco cujo resumo não
    traz a grade por UF), "Linhas" mostra a estimativa marcada com "≈", e "Anos cobertos" mostra
    "— / 52", com a dica "A contagem dos anos deste recorte não está disponível.". Nenhuma
    proporção dá um ano, e os anos do período eram justamente a contagem a mais.
- **Sem produto escolhido, nenhum ano**, como "Linhas" lê 0. A série desse caso soma todos os
  produtos do banco, e contar os anos dela afirmaria anos de produtos que ninguém escolheu.
- O denominador não muda: os anos do banco inteiro, que vêm da fonte (`/api/source-meta`).

### Alterado
- `applyFilters` devolve `yearsWithRows`: os anos com linhas, em ordem crescente; uma lista vazia
  sem produto escolhido; e `null` exatamente quando `rowsInView` é `null`.
- Nada muda na API, no BFF nem no dbt: a contagem de cada ponto já chegava desde a v1.108.9. O
  merge não dispara a reconstrução da base analítica.

### Testes
- vitest, 27 testes novos:
  - `frontend/src/ui/rowsInView.test.js`, 19 novos. A base analítica em miniatura da v1.108.9 passa
    a ser conferida também pelos anos distintos das suas linhas (`count(distinct year)`, contado à
    mão), e cada caminho de `applyFilters` é conferido contra ela:
    - 9 com anos: sem filtro; o açaí num período anterior às suas linhas (nenhum ano, com dois
      pontos na série); o açaí; o milho num município; um período com UFs; cesta × UF, inclusive a
      UF sem linha do produto (nenhum ano, e "Linhas" 0); mesorregião; nenhum produto escolhido; a
      origem do PEVS;
    - 5 sem contagem, e portanto sem anos: o cubo da cesta carregando ou em falha; o recorte abaixo
      da UF carregando ou em falha; sem a grade por UF; respostas sem `rows`; um único ponto sem
      contagem;
    - 5 cenários (cubos prontos, cubo da cesta carregando, cubo por município em falha, respostas
      sem contagem, resumo sem a grade por UF), cada um sobre os mesmos 14 recortes, conferem que
      os dois contadores nunca se contradizem: `null` nos dois ao mesmo tempo, nenhum ano
      exatamente quando "Linhas" é 0, e as linhas dos anos contados somando "Linhas".
  - `frontend/src/ui/MainScreen.cov.test.jsx`, 8 novos, na tela: "0 / 52", "6 / 52" e "1 / 52",
    com as dicas; "— / 52" sem contagem, ao lado da estimativa de "Linhas"; "…" e "—" na espera e
    na falha do cubo da cesta × UF e do recorte abaixo da UF.
- Contraprova: com o `MainScreen.jsx` e o `dataFilters.js` do `main`, os 27 testes novos falham, e
  os 69 que já existiam nos dois arquivos passam. Com o código do `main`, os 8 testes da tela leem
  "11 / 52".
- vitest: 2025 passando em 106 arquivos, 27 a mais que na v1.108.11, com a cobertura acima dos
  mínimos. Na primeira rodada completa, com o pytest rodando ao mesmo tempo, 4 testes da matriz da
  citação ABNT em `AppShell.cov.test.jsx` falharam por tempo limite. Rodado sozinho, o arquivo
  passou inteiro (79 testes), e a segunda rodada completa passou sem falha. pytest: 2640 passando
  (15 pulados no Windows, que só rodam no Linux).

### Notas
- **Uma linha da base analítica pode ter produção zero, e "Anos cobertos" conta o ano dela.** As
  células vazias da pesquisa municipal chegam à base analítica como linhas, e "Linhas" já as conta
  desde a v1.108.9. "Anos cobertos" segue a mesma base, por decisão: os dois contadores falam das
  mesmas linhas. Ano com linha, porém, não é o mesmo que ano com produção, e a diferença foi medida
  na produção. Das combinações de produto, UF e ano com linhas, as que só têm linhas sem produção
  são:
  - PAM: 2.215 de 18.158 (12,2%);
  - PEVS: 3.727 de 9.891 (37,7%);
  - PPM: 2.752 de 19.628 (14,0%).

  O açaí tem, em 11 UFs, 11 anos com linhas e nenhum com produção. No Rio Grande do Sul, em todo o
  período, a tela lê "Linhas 5 mil" (5.455 na dica), "UFs cobertas 0 / 27" e "Anos cobertos
  11 / 52"; o código do `main` leria "52 / 52". Contar os anos com produção seria outro contador,
  e uma decisão à parte.
- **"UFs cobertas" segue outro critério.** Conta as UFs com valor maior que zero na grade do mapa,
  que é a do último ano do período, e não as UFs com linhas. E só espera o recorte abaixo da UF,
  não o cubo da cesta: na primeira leitura do açaí de 1990 a 2000, no `main`, chegou a mostrar
  "27 / 27" antes de assentar em "0 / 27". Alinhar esse contador aos outros dois fica para uma
  próxima versão.
- **O contrato (`docs/frontend_data_contract.md`, §3.5) ainda não descreve "Anos cobertos".** O
  arquivo tem outra mudança em andamento nesta rodada; a descrição entra depois dos merges.

## [1.108.14] - 2026-11-27

**No CSV por produto, a coluna `familia` passa a trazer o nome que o painel dá à família de
unidade, e a coluna `unidade` só diz a unidade que se sabe.** Fecha a pendência das Notas da
v1.108.7 sobre esse arquivo, o do Perfil do produto e do Comparativo entre produtos. A terceira
parte dela, a quantidade ausente gravada como `0`, já tinha saído na v1.108.10. Mudam duas coisas:
- A coluna `familia` trazia os nomes internos do código, em inglês (`mass`, `volume`, `count`), ou
  o identificador cru da base analítica (`desconhecida`). Passa a trazer os nomes que o painel
  mostra: Massa, Volume, Contagem.
- Um produto de família sem escala na série por produto era tratado como massa, e a coluna
  `unidade` dizia `t`, um palpite. A série só traz quantidade para massa, volume e contagem. Nas
  outras famílias (energia, área e a que a fonte deixou sem unidade, `desconhecida`), a quantidade
  chega sempre vazia. Agora a unidade fica vazia também, e a família fica vazia quando o painel não
  tem nome para ela.

Medido na produção em 2026-11-27, só leitura, pela prévia local, com as leituras que o próprio
painel faz: dos 256 produtos dos cinco bancos, um só está fora das três famílias com escala.

| banco | produtos | massa | volume | contagem | fora das três |
|---|---|---|---|---|---|
| IBGE PEVS | 10 | 5 | 5 | 0 | 0 |
| IBGE PAM | 14 | 12 | 0 | 2 | 0 |
| IBGE PPM | 14 | 3 | 1 | 10 | 0 |
| MDIC COMEX | 118 | 63 | 55 | 0 | 0 |
| UN COMTRADE | 100 | 50 | 49 | 0 | 1 |

O de fora é o 440335 (toras de tiama, mansonia, ilomba, dibetou, limba e azobé), que a fonte publica
"Sem unidade (N/A)". Com o Brasil como país reporter, ele não tem série; com todos os países, tem
valor em 5 anos (2000, 2001 e de 2003 a 2005) e nenhuma quantidade. Eram essas 5 linhas que saíam em
`t`. O nome da família em inglês saía em toda linha de todo CSV por produto.

### Corrigido
- **A coluna `familia` do CSV por produto** lê o nome em `window.UNIT_FAMILIES`, o registro de onde a
  faixa de convenções e a ficha técnica do Perfil do produto tiram o nome da família, sem guardar
  cópia: uma família renomeada ali muda também no arquivo. Uma família sem nome no registro
  (`desconhecida`) deixa a célula vazia, porque nenhuma tela tem nome para ela.
- **A coluna `unidade`** diz a unidade em que o arquivo traz a quantidade do produto: t, m³ ou a
  coisa contada (cabeças, ovos, frutos, desde a v1.108.7). Numa família sem escala, ficam vazias a
  unidade, a quantidade, o preço implícito e a parcela do valor no preço, mesmo que uma quantidade
  chegasse: com o multiplicador da massa, ela viraria um número numa unidade que ninguém mediu. O
  valor continua no arquivo.
- **A janela de confirmação do CSV listava o `t` do palpite.** Ela lista as unidades lidas das linhas
  montadas (v1.108.7). Com o 440335 e uma madeira em m³ (440320), de 2000 a 2005 e com todos os
  países, dizia "Unidades: m³ · t" para um arquivo sem tonelada nenhuma; agora diz "m³". Uma célula
  vazia não entra na lista.

### Testes
- vitest, 5 casos novos e 1 reescrito, em `csvExport.cov.test.js`:
  - a família pelo nome do painel, igual ao rótulo de `window.UNIT_FAMILIES` (o registro real,
    carregado por `vitest.setup.js`);
  - o 440335 medido: valor presente; quantidade, unidade, preço, parcela e família vazios;
  - uma quantidade que chegue numa família sem escala não é escrita;
  - energia e área: o nome que o painel dá (Energia, Área) e a unidade vazia;
  - a lista de unidades da janela de confirmação, sem o palpite;
  - o caso reescrito: as três famílias com os nomes do painel, e o produto sem família, que saía
    `;;t;;;` e agora traz só o valor.
- Contraprova: com o `csvExport.js` do `main` e os testes desta versão, os 6 reprovam, cada um pelo
  motivo que testa (`mass` no lugar de `Massa`, `t` no lugar da célula vazia, `5000` na escala do
  palpite, `energia` cru, `['t', 'm³']` na lista).
- Na prévia local, com dados de produção, o CSV por produto saiu da janela de confirmação com o
  código de cada lado (o do `main` e o deste ramo), e o arquivo foi lido no navegador antes de
  chegar ao disco:
  - UN COMTRADE, com todos os países, 440320, 440335 e 080121 (castanha-do-pará com casca), de 2000
    a 2005: as 17 linhas mudam só na coluna `familia` e, nas 5 do 440335, na coluna `unidade`;
    valores, quantidades e preços não mudam;
  - IBGE PPM, com bovino, ovos de galinha, leite e mel de abelha, de 2022 a 2024: as 12 linhas
    mudam só na coluna `familia` (Contagem, Volume, Massa).
- vitest: 2003 passando em 106 arquivos (1998 na v1.108.11, mais os 5 novos), com a cobertura
  acima dos mínimos. pytest: 2640 passando (15 pulados no Windows, que só rodam no Linux).

### Notas
- **Achado no caminho, fora do escopo desta versão: a coluna `abrangencia_geografica` do CSV por
  produto diz "Brasil" com outro país reporter.** No UN COMTRADE, a série por produto é a dos países
  reporter escolhidos, e a coluna só olha o filtro de UF. Com todos os países, ou com um país que não
  é o Brasil, o arquivo traz a série desse conjunto e diz "Brasil" em cada linha. Visto na prévia,
  na exportação de teste desta versão: com todos os países, as 17 linhas do 440320, do 440335 e do
  080121 dizem "Brasil", e o 440335 nem tem série com o Brasil.
- **A unidade de uma família sem escala fica vazia, e não a unidade da fonte.** Em toda linha, a
  coluna `unidade` diz a unidade em que o arquivo traz a quantidade, que nem sempre é a da fonte: a
  castanha do UN COMTRADE sai em `t`, e a fonte publica "Peso em quilogramas". Pôr a unidade da fonte
  (`unit_native`) só onde não há quantidade daria dois sentidos à mesma coluna.

## [1.108.13] - 2026-11-27

**Os preços da Análise cruzada passam a dividir o valor e a quantidade das mesmas linhas, por
construção, e a tela diz quanto do valor sustenta cada preço quando é pouco.** Fecha a pendência
das Notas da v1.108.10. Os dois preços de "Preço: porteira vs. FOB" e o preço de exportação do
Cruzamento entre fontes (`mdic_comex:exp_price`) dividiam duas somas independentes, cada uma sobre
as próprias linhas: uma linha com valor e sem quantidade entrava só no numerador. Hoje nenhuma
linha assim existe nas tabelas que esses preços leem, e por isso **nenhum número publicado muda**:
medido na produção, com o código antigo e o novo sobre o mesmo build, 3.225 valores comparados e
3.225 idênticos. A mudança é de construção: a próxima linha de valor sem quantidade não altera mais
um preço em silêncio.

### Corrigido
- **Preço FOB e preço de exportação.** Até a v1.108.11, os dois liam duas séries anuais do COMEX,
  o valor de todas as exportações e o peso de todas, e dividiam uma pela outra; um embarque com
  valor e sem peso líquido entrava só no numerador. Agora uma leitura só (`sql.cross_price_annual`)
  traz, por ano, o valor e o peso dos embarques que têm as duas medidas, sob uma única condição
  (`sql._priced_pair`), e o valor de todos os embarques do ano, base da cobertura. No teste, um
  embarque de US$ 500 sem peso, ao lado de US$ 1.300 com 130 kg, fazia o preço sair US$ 13,85/kg;
  agora sai US$ 10,00/kg.
- **Preço na porteira.** Somava, em cada pesquisa de produção (PEVS e PAM), o valor de todas as
  linhas e a quantidade de todas, cada soma sobre as próprias linhas. Agora lê o par da família de
  massa que a série por produto já calcula desde a v1.108.10 (`priced_value_mass` e
  `priced_qty_mass`): o valor e a massa das mesmas linhas. A diferença de preço só existe para um
  agrupamento todo em massa (`_is_mass_basis`), então o par de massa é o lado inteiro da produção.
  A regra entre as pesquisas continua: cada uma entra com as duas metades ou com nenhuma. No teste,
  uma linha de US$ 40 mil sem quantidade levava o preço de US$ 2,00/kg a US$ 2,20/kg; agora não
  leva.
- **A tela diz quanto do valor sustenta o preço, quando é pouco.** Abaixo de 90%
  (`window.PRICED_SHARE_MIN`, o limiar do Perfil do produto e de Parceiros), o indicador do preço
  FOB ou do preço na porteira diz "apoiado em X% do valor" no último ano, e uma nota sob o gráfico
  "Onde o valor é capturado" nomeia os anos, com o lado e a porcentagem de cada um: "2019 (FOB
  82,0%), 2022 (FOB 86,0% · porteira 74,0%)". Acima de 10 anos a lista recolhe. Hoje nenhum ano
  fica abaixo de 90% (a cobertura é de 100% nos 1.392 pontos medidos), então nada aparece.

### Alterado
- `sql._priced_pair` (novo): as duas metades de um preço sob uma só condição. `sql._priced_sums`
  passa a montá-lo por família, e o SQL da série por produto sai idêntico, caractere por caractere
  (conferido).
- `sql.cross_price_annual` (novo): o par por ano no COMEX. `seam_base._export_price_by_year` o lê
  (memoizado em `_export_price_halves`) e devolve o preço, o valor por trás dele e o valor do ano.
- A resposta de "Preço: porteira vs. FOB" ganha `fobPricedShare` e `gatePricedShare` em cada ano, e
  os pontos de `exp_price` ganham `pricedShare`. Contrato em `docs/frontend_data_contract.md` §5 e
  em `frontend/src/ui/contracts.js`; os três campos entram na lista de campos que podem chegar
  nulos (`absenceGuard.test.js`, derivada do Python).

### Medição na produção (só leitura)
- **Nenhuma linha desemparelhada.** Linha a linha, em todos os anos e fluxos, nas três tabelas
  pré-agregadas que os preços leem (`serving_comex_annual`, `serving_pevs_annual`,
  `serving_pam_annual`) e nas três da base analítica de onde elas vêm (`gold_comex_flows`,
  `gold_pevs_production`, `gold_pam_production`): zero linhas com valor e sem quantidade (no COMEX,
  sem peso líquido) e zero com peso e sem valor. Linhas com quantidade e sem valor em dólar só
  existem nos anos do IBGE anteriores a 1994 (PEVS 1986–1993, PAM 1974–1993), em que nenhuma linha
  tem valor em dólar; ali as duas formas não dão preço, e esses anos não chegam à tela, que cruza
  com o COMEX a partir de 1997. Sem linha desemparelhada, as somas emparelhadas são iguais às somas
  simples em qualquer recorte de código, UF e ano.
- **Os mesmos números, antes e agora.** O código do `main` (fe1aa51) e o deste ramo, um logo após o
  outro, chamando as funções que o painel chama, contra a mesma produção: "Preço: porteira vs. FOB"
  no Brasil para os 12 agrupamentos de massa com lado aduaneiro e de produção, e em 13 recortes por
  UF de 5 deles (25 séries, 611 pontos); o preço de exportação no Brasil e em cada uma das 27 UFs
  (28 séries, 781 pontos). Dos 3.225 valores comparados (FOB, porteira, diferença, multiplicador e
  preço de exportação), os 3.225 são idênticos, sem nem o ruído de ponto flutuante. O catálogo e o
  índice de famílias foram lidos uma vez e dados aos dois códigos, e a data de modificação das
  tabelas é a mesma antes e depois das duas rodadas.
- Medido duas vezes, com os mesmos resultados: em 2026-11-23, sobre o build das 22:51 UTC, e em
  2026-11-27, sobre o build de 2026-11-26, 20:24 UTC.

### Custo (BigQuery)
O preço FOB e o preço de exportação passam de duas consultas (a série de valor e a de peso) a uma,
que processa menos que as duas somadas: no Brasil, 4,08 MB contra 6,12 MB; soja em Mato Grosso,
5,86 MB contra 9,68 MB (por `--dry_run`, que não fatura). Como cada consulta fatura no mínimo
10 MB, ler um desses preços custa a metade. O preço na porteira lê o mesmo SQL de antes.

### Testes
- pytest:
  - `tests/test_cross_prices_same_rows.py` (novo, 5 casos): o código de produção inteiro (leitores,
    memoização, costura) sobre um sqlite que executa o SQL que os próprios construtores montam, com
    uma linha de valor sem quantidade em cada tabela: o preço FOB, o da porteira e o de exportação,
    a cobertura de cada um, e um ano sem nenhuma linha completa, que fica sem preço;
  - `tests/test_ratio_same_rows_guard.py`: regra estrutural nova sobre o SQL GERADO por cada
    construtor (a lista deles é derivada do código): uma coluna `priced_value…` exige a
    `priced_qty…` de mesmo sufixo, sob a mesma condição, e a condição exige as duas medidas;
  - `tests/test_monetary_conventions_guard.py`: a regra 2 passa a ver também a coluna que uma
    costura passa a um construtor (`sqlbuild.<construtor>(value_column=...)`), onde o preço novo
    escolhe o dólar declarado;
  - `tests/test_cov_sql_cross.py`, `tests/test_gate_price_pairs_halves.py`,
    `tests/test_webapi_seam.py` e `tests/test_cross_empty_codes_guard.py` acompanham o leitor novo
    (o último, com a barreira no leitor das metades).
- vitest: 2 casos novos em `ViewsMultiSource.cov.test.jsx` (a nota nomeia os anos por lado e o
  indicador diz a porcentagem; a partir de 90%, nada aparece), e `absenceGuard.test.js` com os três
  campos.
- Contraprova: o arquivo de testes novo contra o `src/` do `main` (fe1aa51) falha nos 5 casos (FOB
  de US$ 13,85/kg em vez de 10; porteira de 2,2 em vez de 2,0; exportação de 13,85; e a cobertura,
  que não existia); contra este ramo, os 5 passam. Quebrar `_priced_pair` (uma condição em cada
  metade) faz a regra nova da guarda reprovar todos os pares.
- pytest: 2.656 passando (15 pulados no Windows). Cobertura total de 99,33%; das 53 linhas
  alteradas, 100% (`diff-cover`). vitest: 2.000 passando, em 106 arquivos.

### Notas
- **A cobertura do preço de exportação ainda não aparece na tela.** Os pontos de `exp_price` trazem
  `pricedShare`, mas a perspectiva Cruzamento entre fontes os lê como `{y, v}`. A cobertura é hoje
  de 100% nos 781 pontos medidos; nomeá-la ali fica para uma versão própria (`ViewCrossSource.jsx`).
- **O preço do Valor agregado tem a forma antiga.** O preço de exportação por nível de
  industrialização divide a série de valor pela de peso (`seam_attribute_engineering`), como faziam
  o FOB e o preço de exportação até esta versão. Está imune hoje pelo mesmo dado; fica para uma
  versão própria.
- **O par vale sobre as tabelas pré-agregadas.** Elas somam valor e quantidade da base analítica,
  cada um sobre as próprias linhas, e uma linha da base com valor e sem quantidade ficaria escondida
  dentro da soma. A medição acima conferiu a base analítica também (zero linhas); levar o par para
  dentro das tabelas pré-agregadas é mudança de dbt, fora desta versão.
- **Peso zero é medida, não ausência.** O COMEX registra o peso em quilos inteiros, e 618 linhas de
  exportação têm valor e 0 kg: embarques de menos de meio quilo. Elas entram nas duas metades,
  antes e agora, como devem: o valor é real e o peso, quase nulo. Pesam no máximo 0,19% do valor
  de um agrupamento-ano no Brasil e 1,6% do valor de uma UF-ano no preço de exportação.
- **No recorte por UF, a diferença de preço sai de bases mínimas.** Soja no Ceará em 2022: US$ 2.139
  exportados no ano inteiro, 60% deles em embarques de 0 kg, e US$ 6,90/kg no porto contra
  US$ 0,55/kg na porteira. Em Alagoas, no mesmo ano, US$ 48,73/kg contra US$ 0,36/kg (135 vezes);
  em Pernambuco em 2021, US$ 138/kg contra US$ 0,37/kg (372 vezes). A diferença de preço não tem
  piso de materialidade (a regra de `materialityFloor` no CLAUDE.md); é anterior a esta versão,
  igual nas duas formas, e fica para uma versão própria.
- **No Cruzamento entre fontes, a série do COMEX termina em 2024.** O registro declara a cobertura
  das métricas do COMEX como `[1997, 2024]` (`webapi/registries.py`), embora 2025 esteja completo, e
  "Preço: porteira vs. FOB" vá até 2025. Vale conferir se a janela fixa é intencional.

## [1.108.12] - 2026-11-27

Reúne num PR só os nove PRs que o Dependabot abriu em 23/11 (#582 a #590), e entram todos. No lock
do Python, 6 pacotes sobem e nenhum desce, entra ou sai. No do painel, a única mudança que chega ao
navegador é o maplibre 6.18 → 6.19, que traz uma dependência nova (`zustand`); o resto é ferramenta
de teste. Cinco das atualizações são de versão principal, e as que rodam em produção foram conferidas
pelo que fazem, não pelo CI: o gunicorn 27 nas duas imagens de produção, lado a lado; o pyarrow 26 na
sonda de execução dos dois locks; o maplibre 6.19 no painel, contra o build do `main`. Fica de fora o
#528 (`source-map-js` 1.2.2): o `main` já tem essa versão desde o #565.

### Alterado
- **Python** (`uv.lock`):
  - `gunicorn` 26.2.0 → 27.0.1 (#590), o servidor HTTP da imagem do painel;
  - `pyarrow` 25.0.1 → 26.0.1 (#588), que grava o Parquet do Bronze bruto (`land_raw`);
  - `pydantic` 2.14.3 → 2.14.4, com o `pydantic-core` 2.50.4 → 2.50.5 (#587);
  - ferramentas: `ruff` 0.17.5 → 0.17.6 (#587, nenhum ajuste de código) e `diff-cover` 10.5.1 →
    11.0.4 (#589), a cobertura das linhas alteradas que o CI exige de cada PR.
- **Painel** (`frontend/`):
  - `maplibre-gl` 6.18.0 → 6.19.0 (#584), os dois mapas da Geografia. A câmera do mapa passou a
    guardar o próprio estado com o `zustand` 5.1.0, dependência nova (licença MIT, sem nenhuma
    dependência obrigatória). Os arquivos do mapa, baixados só quando a Geografia abre, somam 28 KB a
    mais (1,62 → 1,65 MB sem compressão). O arquivo principal do painel muda só no `package.json`
    que ele embute e nos nomes dos arquivos do mapa.
  - testes: `jsdom` 30.1.0 → 31.0.1 (#585), `@babel/parser` 7.29.9 → 8.1.3 (#586) e `vitest` com
    `@vitest/coverage-v8` 5.1.0 → 5.1.1 (#582, no mesmo grupo, porque um exige a versão exata do
    outro).
    - O jsdom 31 deixa de depender da pilha de CSS de terceiros: saem do lock `css-tree`,
      `mdn-data`, `@csstools/*`, `@asamuzakjp/*` e `@bramus/specificity` (12 entradas), e entram
      seis pacotes pequenos (`bcp-47`, `bcp-47-match`, `is-alphabetical`, `is-alphanumerical`,
      `is-decimal` e `parse5-parser-stream`). O resto da árvore dele sobe junto (`whatwg-url` 17,
      `parse5` 8.1 e outros).
    - O Babel 8 entra só na varredura editorial (`editorialGuard.test.js`), o único arquivo que
      importa o `@babel/parser` diretamente. O build (`@babel/core`), o ESLint e os demais seguem na
      7.29.15, cada um com a sua cópia (seis cópias aninhadas novas no lock).
- **CI** (`.github/workflows/`): `astral-sh/setup-uv` 10.3.3 → 10.4.0 (#583), nos quatro arquivos
  que instalam o uv (`ci.yml`, `dbt-build-prod.yml`, `dbt-source-freshness.yml` e `release.yml`),
  fixado pelo SHA do commit da tag (`1db35dd8`, conferido na API do GitHub). A versão traz correções
  e um parâmetro opcional novo (`require-checksums`) que nenhum workflow usa; o uv instalado continua
  sendo a última versão.

### Validação (antes do merge)
- **Os locks.** O deste PR é exatamente a união dos nove, pacote a pacote, nos dois sentidos.
  - Python: 6 sobem; nenhum desce, entra ou sai.
  - Painel: 17 sobem, 16 entram e 12 saem; nenhum desce. Das 45 mudanças, só duas chegam ao
    navegador (`maplibre-gl` e `zustand`).
  - `uv lock --check` sem divergência e `npm ci` limpo.
- **gunicorn 27.** As duas imagens de produção construídas do mesmo `Dockerfile` (uma com os locks
  do `main`, outra com os deste PR), lado a lado, contra os dados de produção:
  - as 67 rotas da sonda de execução: mesmo status (200), mesmo corpo byte a byte (igual também ao do
    cliente de teste do Flask) e os mesmos cabeçalhos;
  - o HTML do painel, os arquivos estáticos, a rota inexistente (404), a conexão reaproveitada
    (*keep-alive*, 5 pedidos) e 48 pedidos de 32 clientes simultâneos (6,78 s contra 6,79 s):
    iguais;
  - desligamento: com um pedido em andamento, o `podman stop` espera a resposta, e o processo sai
    com código 0 nas duas.
  - **O que muda é a leitura de pedido malformado, mais estrita no 27.** Uma linha de pedido acima
    de ~4 KB recebe 414 (era 400); um caractere não ASCII cru no caminho ou na consulta recebe 400
    (era 200); um `Transfer-Encoding` que não termina em `chunked` recebe 400 (era 200). Nenhum
    navegador manda isso: ele codifica o endereço (`a%C3%A7a%C3%AD` continua 200), a lista longa de
    municípios já vai no corpo de um POST, e o painel não distingue 400 de 414.
- **pyarrow 26 e pydantic 2.14.4.** A sonda de execução nos dois locks (receita em
  `docs/testing.md`), com saídas idênticas:
  - as 67 rotas da API, pelo próprio app, contra os dados de produção;
  - a trilha do Bronze bruto do BCB no GCS (câmbio e inflação): lista, metadados e bytes;
  - o Parquet que o `land_raw` grava, ida e volta, em quatro casos (câmbio, inflação, um CSV do
    COMEX e uma tabela sintética): o mesmo conteúdo; só muda a versão do pyarrow que o próprio
    arquivo registra (`created_by`);
  - a carga de um Bronze de teste pelo `load_dataframe` num dataset de dev (442 linhas, mesmo
    esquema e mesma partição), lida de volta pelo gateway.
- **diff-cover 11.** Os mesmos relatórios do 10.5.1 sobre quatro trechos reais do histórico do
  `main`, e a mesma falha, com o mesmo código de saída, quando a cobertura fica abaixo do piso.
- **Babel 8.** A varredura editorial extrai o mesmo texto com as duas versões: 3.308 linhas de 84
  arquivos, idênticas.
- **jsdom 31 e vitest 5.1.1.** A suíte do painel passa inteira nas duas árvores, com os mesmos
  testes: 1.998 testes em 106 arquivos.
- **maplibre 6.19.** No painel servido pelo Flask com dados de produção (só leitura), a Geografia do
  IBGE PAM com o build do `main` (6.18) e com o deste PR (6.19), na mesma janela (1366 × 900):
  - o enquadramento inicial (zoom 2,264671), a posição em pixels de seis pontos de teste e o estado
    que cada um acerta, as cores dos estados, e o texto e a posição da caixa que aparece ao passar o
    mouse;
  - o clique em Pernambuco, que seleciona o Nordeste e reenquadra o mapa (zoom 3,561683), e o clique
    no oceano, que volta ao Brasil;
  - tudo idêntico até a sexta casa decimal. Com o 6.19, o mapa por município de Pernambuco também
    abre: 185 municípios, o valor de Petrolina na caixa e o console sem erro.
  - **Limite:** a janela da prévia estava oculta, e assim o navegador não chama
    `requestAnimationFrame`; nas duas versões ele foi trocado por um temporizador de 16 ms. Ficou
    medido o estado em que cada animação termina, não a animação quadro a quadro.
- **Verificações completas neste PR:** `ruff` 0.17.6 limpo; 2.640 testes Python passando, com os
  mesmos 15 pulados de antes, e cobertura de 99,32% (o piso é 98%); `diff-cover` sem linha de Python
  a cobrir; ESLint limpo; 1.998 testes do painel passando; `npm run build` sem erro.

### Notas
- O merge publica o painel e o Job de ingestão (os gatilhos de publicação olham `frontend/**` e
  `uv.lock`) e **dispara um build de produção do dbt**: o `dbt-build-prod.yml` está entre os
  arquivos alterados, e a impressão digital do build (v1.97.0) conta o próprio workflow, então este
  push não é pulado. É o mesmo build de todo merge em `dbt/**`; o dbt e o adaptador não mudam de
  versão.
- `npm audit` acusa um aviso de gravidade alta, anterior a este PR e só de desenvolvimento: o `zod`
  4.4.3 (GHSA-mrhx-c7xc-m3w5, corrigido no 4.6.6), que chega pelo `eslint-plugin-react-hooks`. O
  alerta do GitHub (#34) foi descartado automaticamente por ser de desenvolvimento, e por isso o
  Dependabot não abre PR para ele. Nas dependências de produção, `npm audit --omit=dev` não acusa
  nada.

---

## [1.108.11] - 2026-11-23

**Os testes dos dois mapas carregam o componente uma vez, antes do primeiro teste, e a espera pelo
mapa passa a caber no tempo limite do teste.** Fecha a pendência das Notas da v1.108.1:
`BrazilChoropleth.test.jsx` falhou uma vez sob carga numa rodada completa. A falha não se
reproduziu em 35 rodadas completas, 25 delas sob carga, em que outros seis arquivos falharam por
tempo limite. A análise achou dois defeitos nos próprios testes dos mapas, e esta versão corrige os
dois. Muda só teste; nada chega ao painel (sem tag, pela política de release).

### Corrigido
- **O primeiro teste de cada arquivo pagava sozinho a primeira carga do componente.** O vitest
  busca e transforma um módulo na primeira vez que um processo de teste o pede e guarda essa cópia
  através de cada `vi.resetModules()`, então os testes seguintes só a executam de novo. Essa
  primeira vez caía no `beforeEach` do primeiro teste, que tem 10 s de tempo limite, e com 40
  processos de teste chegou a levar 6,7 s ali. Agora `BrazilChoropleth.test.jsx` e
  `MunicipioChoropleth.test.jsx` importam o componente e chamam o carregador do maplibre
  (`loadMaplibre`) uma vez, quando o arquivo é carregado, onde nenhum tempo limite corre. Duas
  coisas não mudam:
  - cada teste ainda importa o componente de novo depois de `vi.resetModules()`, e nenhum herda o
    estado de outro: o carregador começa vazio em cada teste, como pedem os testes de
    `setWorkerUrl` e do carregamento único;
  - um componente que não carrega continua reprovando cada teste com o próprio erro, e não o
    arquivo inteiro: a carga antecipada ignora a falha, e cada teste a encontra de novo.
- **A espera pelo mapa nunca podia vencer antes do teste.** Os testes esperam o mapa existir por
  até 5 s (`waitFor`), e o comentário prometia essa folga a uma máquina ocupada. Só que o teste
  também tinha 5 s, o padrão do vitest, contados desde o `render`, que vem antes da espera. O tempo
  limite do teste vencia sempre primeiro, com o genérico "Test timed out in 5000ms" no lugar da
  asserção que diz o que não aconteceu. A espera continua com 5 s, e os testes desses dois arquivos
  passam a ter 10 s (`vi.setConfig({ testTimeout: 10_000 })`, que vale só para o arquivo que o
  chama).
  - A outra saída, encurtar a espera para caber nos 5 s, foi descartada pela medição. Com três
    suítes ao mesmo tempo, os testes antigos chegaram à espera até 1,8 s depois do fim do
    `beforeEach`, então a espera teria de ficar abaixo de 3,2 s, e os testes ficariam mais
    sensíveis à carga, não menos.

### Testes
- **Medição, antes e depois, com a mesma carga da análise**: rodadas completas da suíte
  (`vitest run --coverage`) em grupos de três ao mesmo tempo, cada grupo todo com os testes antigos
  dos mapas ou todo com os novos, e a ordem dos lados alternada (antigos e depois novos, novos e
  depois antigos), para que a carga da máquina, que muda ao longo da hora, pese igual nos dois.
  Foram 8 grupos de cada lado, em dois lotes: 24 rodadas de cada lado, cada uma executando os dois
  arquivos uma vez. Os tempos vêm de marcas postas em cópias temporárias dos dois arquivos, fora do
  repositório. O primeiro teste de cada arquivo:

  | primeiro teste | Brasil, antes | Brasil, depois | municipal, antes | municipal, depois |
  |---|---|---|---|---|
  | `beforeEach`, mediana | 494 ms | 26 ms | 399 ms | 13 ms |
  | `beforeEach`, máximo | 1.800 ms | 188 ms | 2.036 ms | 338 ms |
  | corpo, mediana | 1.450 ms | 1.685 ms | 1.629 ms | 1.895 ms |
  | corpo, máximo | 3.577 ms | 6.138 ms | 3.349 ms | 5.465 ms |
  | `beforeEach` e corpo, mediana | 2.308 ms | 1.695 ms | 2.179 ms | 1.903 ms |
  | `beforeEach` e corpo, máximo | 4.262 ms | 6.151 ms | 3.966 ms | 5.540 ms |

  - A primeira carga saiu do `beforeEach`. Ela agora acontece quando o arquivo é carregado, fora de
    qualquer tempo limite: mediana de 445 ms no mapa do Brasil e de 534 ms no municipal, máximo de
    3,1 s e 5,3 s. O `beforeEach` dos outros testes não mudou (mediana de 21 ms e de 5 ms, antes e
    depois).
  - O corpo do primeiro teste não encolheu, nem devia: a carga antecipada importa o componente, mas
    não o desenha, e a primeira renderização do processo continua no primeiro teste, cujo corpo
    leva, na mediana, de 7 a 10 vezes o dos outros testes do arquivo na mesma rodada, antes e
    depois. A mediana do corpo subiu 0,24 s e 0,27 s. Descontada a carga (o corpo dividido pela
    mediana dos outros testes do arquivo na mesma rodada), a razão desce num arquivo e sobe no outro
    (de 7,6 para 6,7 vezes e de 8,3 para 9,6 vezes): a medição não separa essa diferença da carga.
  - Os máximos do lado novo vêm de uma única rodada, em que o primeiro teste dos dois arquivos
    passou de 5 s (6,1 s e 5,5 s). Os dois pararam ao mesmo tempo, em processos diferentes, com
    2,7 s de parada em comum antes da espera pelo mapa: foi a carga, não o teste. Passaram, como
    todos os testes dos mapas nas 48 rodadas.
- **Contraprova**: os testes antigos e os novos rodaram contra o código antigo do componente e
  contra três mutantes do carregador.
  - Código antigo: o componente e os módulos locais que ele importa (`choroplethScale`,
    `geoSanitize`, `brazilUfGeo`, `maplibreLoader`), como estavam em cada revisão anterior do
    componente: 10 do mapa do Brasil, do #185 à v1.93.1, e 5 do mapa municipal, da v1.26.0 à
    v1.93.1.
  - Mutantes do carregador: sem o cache da v1.93.1, com o `.default` da v1.24.22, sem
    `setWorkerUrl`.
  - Nas 21 variantes, os dois lados reprovam exatamente os mesmos testes: 181 falhas de cada lado.
    Muda a mensagem. Os testes antigos davam 86 dessas falhas como "Test timed out in 5000ms", e os
    novos, nenhuma: cada uma traz a asserção que diz o que faltou. O mapa municipal da v1.32.1, que
    chamava um `setFailed` inexistente, agora reprova com "expected … to contain 'Mapa indisponível
    neste navegador.'".
- vitest: 1998 passando em 106 arquivos, os mesmos da v1.108.10 (nenhum teste novo nesta versão),
  com a cobertura acima dos mínimos. pytest: 2640 passando (15 pulados no Windows, que só rodam no
  Linux).

### Notas
- **Sob essa carga, outros arquivos falham por tempo limite, e os mapas não.** Nas 48 rodadas
  medidas, nenhum teste dos mapas falhou, e 35 rodadas tiveram alguma falha em outros arquivos,
  todas "Test timed out in 5000ms": `AppShell.cov` (65 falhas, 64 delas na matriz da citação ABNT),
  `ViewCadastroProdutos` (20), `FilterMenu.cov` (6), `absenceGuard` (4), `ViewCrossSource.cov` (3),
  `Heatmap` (2), `ViewCuration.cov`, `ViewGeography.cov` e `ViewTerritoryCompare` (1 cada).
  - Foram 15 das 24 rodadas com os testes antigos dos mapas e 20 das 24 com os novos, mas a direção
    se inverteu de um lote para o outro: 4 de 12 contra 11 de 12 no primeiro lote, 11 de 12 contra
    9 de 12 no segundo. É a carga da máquina, dividida com outras sessões de trabalho, e não esta
    mudança, que só toca os dois arquivos dos mapas.
  - A sensibilidade da suíte inteira à carga (limite de processos, tempos limite globais) é uma
    decisão à parte, fora do escopo desta versão.

## [1.108.10] - 2026-11-23

**O preço implícito por produto passa a dividir o valor e a quantidade das mesmas linhas, e o CSV
por produto deixa vazia a quantidade que não existe.** Fecha as duas pendências das Notas da
v1.108.8. No UN COMTRADE, o valor de um ano soma todas as linhas do código, e a quantidade, só as
que estão na unidade do produto. O Perfil do produto dividia um pelo outro, então, num ano que
mistura unidades, o preço carregava o valor de linhas em outra unidade ou sem quantidade alguma.
Medido na produção em 2026-11-23, só leitura, com o SQL que o próprio painel monta (exportação +
importação, US$ nominal):

| produto-ano | país reporter | antes | agora | parte do valor por trás do preço |
|---|---|---|---|---|
| 200919 em 2002 | Brasil | US$ 69.906/t | US$ 5.649/t | 8,08% |
| 440332 em 2000 | todos | US$ 362/m³ | US$ 49/m³ | 13,56% |
| 440333 em 2001 | todos | US$ 27.726/m³ | US$ 75/m³ | 0,27% |
| 440334 em 2000 | todos | US$ 46.298/m³ | US$ 147/m³ | 0,32% |
| 440310 em 2022 | todos | US$ 52.514/m³ | US$ 17/m³ | 0,03% |
| 440311, de 2018 a 2021 | EUA | US$ 226 a 618/m³ | US$ 138 a 322/m³ | 48% a 61% |

Com o Brasil, 15 dos 1.401 produto-anos com preço passavam de 1,5× o preço das linhas com as duas
medidas, e 38 passavam de 1,1× (2,11% do valor). Com todos os países, 81 de 1.760 passavam de
1,5× e 227 de 1,1× (7,09% do valor). As Notas da v1.108.8 citavam 200919, os três anos de
madeira em tora e 440311 com os EUA; o pior caso com todos os países, 440310 em 2022 (3.158×), não
estava nelas.

### Corrigido
- **O preço implícito por produto (`sql.product_timeseries`, Perfil do produto).** A série por
  produto passa a trazer, em cada família de unidade, as duas metades do preço sobre as mesmas
  linhas: o valor e a quantidade das linhas que têm as duas medidas na unidade do produto
  (`priced_value_<família>` e `priced_qty_<família>`, sob uma só condição). O servidor as entrega
  em cada ponto como `vPriced` e `qPriced`, e o Perfil do produto divide uma pela outra no
  indicador "Preço médio implícito" e na série de preço. O valor do ano continua somando todas as
  linhas, e a série de valor não muda. A regra vale para os cinco bancos: no PEVS, na PAM, na PPM
  e no COMEX as duas formas dão hoje o mesmo número (nenhum produto-ano difere sob as colunas
  nominal, IPCA e IGP-DI, medido em 2026-11-23), e ali a mudança é de construção.
- **A tela diz quanto do valor sustenta o preço, quando é pouco.** Abaixo de 90%, o indicador diz
  "apoiado em X% do valor", e uma nota sob a série de preço nomeia os anos, com a porcentagem de
  cada um; acima de 10 anos a lista recolhe, como em Parceiros. O limiar é o de Parceiros e passa
  a morar num lugar só (`window.PRICED_SHARE_MIN`). Ficam abaixo de 90% 36 produto-anos com o
  Brasil e 218 com todos os países. Uma porcentagem pequena guarda o primeiro algarismo
  significativo: 0,03% não sai "0,0%", que diria que nada sustenta o preço.
- **O CSV por produto.** Um ano sem quantidade na unidade do produto sai com a célula `quantidade`
  vazia, nunca 0: `(d.q || 0)` escrevia um zero que ninguém mediu. O arquivo ganha duas colunas,
  `preco_implicito_<moeda>`, calculado como na tela, e `parcela_do_valor_no_preco`, a parte do
  valor do ano que sustenta esse preço. Dividir `valor` por `quantidade` no próprio arquivo
  refaria o erro que a tela deixou de cometer.
- **A varredura de ausência não via o `q`.** A lista de campos que podem chegar nulos ao painel é
  derivada do Python (`tests/test_absence_contract_fields.py`), e a derivação só reconhecia a
  forma `"chave": função(...)`. A série por produto escreve `"q": q`, com o `q` calculado duas
  linhas acima; ele pode ser nulo desde a v1.108.8, e o `(d.q || 0)` do CSV passou pela varredura
  sem ser visto. A derivação passa a ler a árvore do código e a seguir a variável local até a
  chamada, e acrescenta `q`, `vPriced`, `qPriced` e `shareV` à lista. Com eles, a varredura das
  telas apontou mais 7 pontos além do CSV, todos corrigidos:
  - Valor × Volume: no UN COMTRADE, um ano sem quantidade na unidade do produto (3 com o Brasil,
    27 com todos os países) entrava no empilhamento como zero (`null × fator` vale 0 em JS);
  - Rebanho (a série por espécie, o total e a composição) e Concentração (a medida por produto):
    uma quantidade ausente valia zero. Nos bancos do IBGE nenhum produto-ano tem quantidade vazia
    (medido na v1.108.8), então ali a mudança é de construção.

### Alterado
- `window.PRICED_SHARE_MIN`, `window.pricedShareLow` e `window.fmtPctSig` (novos, em
  `seriesUtils.js`). Parceiros passa a ler o limiar dali, em vez de uma cópia local.
- Contrato em `docs/frontend_data_contract.md` §3.3: o par `vPriced`/`qPriced`, a medição e as
  colunas novas do CSV, no lugar da lacuna registrada na v1.108.8. O comentário de `productTS` em
  `frontend/src/ui/contracts.js` acompanha.

### Custo (BigQuery)
Medido em 2026-11-23 por `--dry_run`, que não fatura, com o SQL que o gateway monta, antes e agora:
a série por produto processa exatamente os mesmos bytes nos cinco bancos e no UN COMTRADE com
todos os países, de 0,45 MB (PEVS) a 152,74 MB (UN COMTRADE com o Brasil). O par lê só colunas que
a série já lia.

### Testes
- pytest, 8 casos novos e 2 ajustados:
  - `tests/test_serving.py`: as duas metades do preço sob a mesma condição, em cada família, no
    UN COMTRADE e na PPM (que lê só o valor dos fluxos); o valor do ano continua somando todas as
    linhas;
  - `tests/test_webapi_serializers.py`: o ponto traz o par da família do produto (num ano de
    teste de 440311, com números ilustrativos, o preço sai US$ 18,57/m³, não os US$ 41,78/m³ de
    `v ÷ q`); o par sai ausente sem linha com as duas medidas, sem as colunas e numa família sem
    escala; o formato completo do ponto no `snapshot`;
  - `tests/test_absence_contract_fields.py`: a derivação segue a variável local até a chamada e
    não toma uma lista pelo que ela contém.
- vitest, 9 casos novos e 1 ajustado; os dados de 7 casos do Perfil do produto ganham o par:
  - Perfil do produto: o preço é `vPriced ÷ qPriced`; o indicador e a nota nomeiam o ano abaixo de
    90%, com a porcentagem; 90% não é nomeado; um ano sem o par é lacuna; 0,03% sai "0,03%";
  - CSV por produto: o cabeçalho, o preço e a parcela, a célula vazia, "0,003%";
  - `seriesUtils`: `pricedShareLow` recusa uma parcela desconhecida; `fmtPctSig`.
- Contraprova, com as fontes do `main` no lugar e os testes desta versão:
  - Python (`sql.py` e `serializers.py`): 9 falham. São 6 dos 8 novos (os outros 2 testam a
    própria derivação, que mora no arquivo de teste), o ajustado do `snapshot`, a âncora nova da
    derivação e a paridade com a lista do JS. A derivação antiga (regex), rodada sobre este ramo,
    não enxerga `q`, `vPriced`, `qPriced` nem `shareV`;
  - JS (as 8 fontes alteradas): 12 falham, os 9 novos, o ajustado e as duas varreduras de
    ausência, que apontam exatamente os 8 pontos corrigidos.
- pytest: 2640 passando (15 pulados no Windows). Cobertura total de 99,32%; das 20 linhas
  alteradas, 100% (`diff-cover`). vitest: 1.998 passando, em 106 arquivos.

### Notas
- **O que esta versão não muda: os preços da Análise cruzada.** Os dois preços de "Preço: porteira
  vs. FOB" e o preço de exportação do Cruzamento entre fontes também dividem valor por
  quantidade, por agrupamento e ano, sobre o PEVS, a PAM e o COMEX. Cada pesquisa já entra com as
  duas metades ou com nenhuma (`tests/test_gate_price_pairs_halves.py`). Dentro dela, porém, as
  duas metades cobrem as mesmas linhas por dado, não por construção: nenhuma linha do IBGE tem
  valor sem quantidade, e nenhuma do COMEX tem valor sem peso (medido em 2026-11-23). Passá-los
  ao par fica para uma versão própria.
- **Um preço apoiado em pouco valor aparece, nomeado.** 440310 em 2022 tem preço sobre 0,03% do
  valor do ano. A tela mostra o preço e diz a porcentagem; a série de preço por produto não tem
  piso de materialidade, como tem o ranking de preço de Parceiros.
- **Um ano isolado não desenha linha.** 440333 com todos os países só tem preço em 2001, e o
  gráfico de linha não desenha um ponto sozinho, antes e agora. O indicador e a nota dão o número.

## [1.108.9] - 2026-11-23

**"Linhas", em "Seleção ativa", passa a contar as linhas do recorte, em vez de estimá-las.** Fecha
a pendência das Notas da v1.108.5. O contador multiplicava o total do banco pela fração de linhas
dos produtos escolhidos e pelas frações de anos e de UFs (ou de municípios) do banco inteiro, como
se todo produto tivesse linhas em todos os anos e em todo o território. Só o açaí do PAM, de 1990 a
2000, lia "13 mil", e o açaí não tem nenhuma linha antes de 2015. O UN COMTRADE, que abre com o
Brasil como reportante, lia "2,6 mi", as linhas de todos os reportantes, ao lado de gráficos que
desenham as 36.963 do Brasil (exportação e importação).

### Corrigido
- **O contador soma as linhas da base analítica por trás de cada ponto da série que a tela
  desenha.** As tabelas pré-agregadas já guardavam, em cada linha, quantas linhas da base analítica
  ela soma. As leituras que alimentam a série passam a devolver essa soma, e o contador a acumula
  pelo mesmo caminho que a série já seguia:
  - sem UF escolhida: a série por produto do resumo do banco, somada nos produtos escolhidos;
  - com UFs: a grade UF × ano do resumo, somada nas UFs escolhidas;
  - com uma cesta de produtos: o cubo UF × ano da cesta (`/api/geo-yearly`);
  - abaixo da UF, da mesorregião ao município: o cubo por município (`/api/municipio-yearly`), que
    lê a base analítica e passa a contar as linhas no mesmo `select` que soma o valor.

  Medido numa prévia local contra a produção (só leitura), em 2026-11-23, e conferido em cada caso
  com `count(*)` na base analítica, sem os produtos ocultos pelo ciclo de vida, como toda leitura do
  painel. A tela arredonda ("11 mil"); a dica do número traz a contagem por inteiro.

  | recorte | antes | agora | dica = `count(*)` |
  |---|---|---|---|
  | PAM · açaí · 1990–2000 | 13 mil | 0 | 0 |
  | PEVS · Pará · 2010–2020 · as duas origens | 14 mil | 11 mil | 11.170 |
  | PEVS · Pará · 2010–2020 · extração vegetal (289) | não medido | 11 mil | 10.801 |
  | PEVS · Pará · 2010–2020 · silvicultura (291) | 3 mil | 369 | 369 |
  | PEVS · Portel + Breves (PA) · todos os anos | 497 | 560 | 560 |
  | PEVS · Portel + Breves · 2010–2020 | não medido | 154 | 154 |
  | PEVS · Portel + Breves · silvicultura | não medido | 0 | 0 |
  | COMEX · exportação · 2020–2024 | não medido | 152 mil | 152.335 |
  | COMEX · 44079990 · exportação · 2015–2024 · Pará | 402 | 2 mil | 1.716 |
  | UN COMTRADE · abertura (Brasil reportante, exportação e importação) | 2,6 mi | 37 mil | 36.963 |

  A exportação do COMEX em 2020–2024 tem 155.030 linhas contando os 3 códigos ocultos; o contador
  lê as 152.335 que o painel mostra.
- **O que o contador segue.** Em todo banco, o período, os produtos e, onde houver, o nível de
  industrialização.
  No PEVS, a origem (`tb`), em todas as leituras acima. Nos bancos do IBGE, as UFs e todos os níveis
  abaixo delas, até o município. No COMEX, as UFs e o fluxo. No UN COMTRADE, que não tem UF, o fluxo,
  os parceiros e os reportantes. A seleção de qualidade continua de fora, pela decisão já registrada
  em `MainScreen.jsx`: nenhuma tabela pré-agregada carrega a marca de qualidade, então ela não
  recorta série alguma, e o contador afirmaria um recorte que nenhum gráfico desenha.
- **A soma é estrita.** Se um único ponto chega sem contagem, a contagem inteira fica desconhecida,
  e nunca vira um número menor. Um total de valor soma os pontos presentes, por decisão; uma
  contagem que pulasse um ponto seria um número errado, não parcial.
- **A estimativa sobra só como reserva, e marcada.** Sem contagem (uma resposta de antes desta
  versão, ou um filtro de UF num banco cujo resumo não traz a grade por UF), o contador volta à
  fórmula antiga e mostra "≈ 61 mil", com a dica "Estimativa: a contagem exata deste recorte não
  está disponível, e o número vem da proporção de produtos, anos e território selecionados." Com
  contagem, a dica traz o número inteiro: "60.557 linhas da base analítica neste recorte."
- **Enquanto o território carrega, "…"; depois de uma falha, "—".** Já valia para o recorte abaixo
  da UF (v1.108.2) e passa a valer para o cubo da cesta × UF, a caminho ou em falha, em que o
  contador mostrava a estimativa.

### Alterado
- Os leitores que alimentam a série ganham a opção de contar (`rows` no SQL; `with_rows` no
  `gateway`, onde entra na chave do cache). `product_timeseries`, `production_by_uf_yearly` e
  `comex_by_uf_yearly` somam a coluna `source_rows` das tabelas pré-agregadas;
  `production_by_municipio_yearly` conta com `count(*)` na base analítica. Desligada, a opção deixa
  o SQL e os parâmetros idênticos aos de antes (teste). O resumo do banco, `/api/geo-yearly` e
  `/api/municipio-yearly` a ligam, e os serializadores entregam o campo `rows` em cada ponto de
  `productTS` e em cada linha de `ufYearly` e `municipioYearly`.
- **Custo, medido na produção em 2026-11-23:** a coluna acrescenta de 0,08 a 1,02 MB processados a
  cada leitura das tabelas pré-agregadas do PEVS, PAM, PPM e COMEX, e 20,4 MB à do UN COMTRADE.
  Nada à leitura por município, em que `count(*)` não lê coluna.
- Nada muda no dbt: as cinco tabelas pré-agregadas já tinham a coluna. O merge não dispara a
  reconstrução da base analítica.
- A estimativa perde o fator `valueShare`, que valia sempre 1 desde que a v1.45.0 o tirou de
  `_shares`.
- O contrato está em `docs/frontend_data_contract.md` (§3.3, §3.5 e §3.6) e em
  `frontend/src/ui/contracts.js`.

### Testes
- vitest, 30 testes novos:
  - `frontend/src/ui/rowsInView.test.js`, novo, com 20. Uma base analítica em miniatura (4
    municípios em 2 UFs, 4 anos, o açaí só no Pará e só a partir de 2015, uma célula com duas
    linhas) é contada à mão, e cada caminho de `applyFilters` é conferido contra ela: sem filtro,
    cesta, período, UFs, cesta × UF (carregado, aguardando, em falha), mesorregião, dois
    municípios, a origem do PEVS. A seleção de qualidade não muda a contagem. Dão `null`: uma
    resposta sem `rows`, um ponto sem contagem, o recorte carregando ou em falha, e um filtro de UF
    sem a grade por UF.
  - `frontend/src/ui/MainScreen.cov.test.jsx`, 10 novos, e 4 que passam a esperar a estimativa
    marcada: o número contado e a dica, 0 e 1 (no singular), a estimativa com "≈", "…" e "—" na
    espera e na falha do cubo da cesta × UF, e o recorte abaixo da UF contado.
- pytest, 11 novos em `tests/test_source_rows.py`: cada leitor só conta quando pedido (desligado,
  SQL e parâmetros iguais aos de antes); a contagem convive com o mês-base; as cinco tabelas
  pré-agregadas que o `gateway` lê contam as linhas da base analítica (derivadas dos registros do
  `gateway`, não listadas à mão); o serializador; e o `seam` pede a contagem nas duas leituras de
  cubo. Os testes do resumo em `tests/test_webapi_seam.py` e `tests/test_product_ts_by_uf.py`
  conferem que ele também a pede.
- Contraprova: com o código do `main`, os 20 testes de `rowsInView.test.js` falham, e 12 dos 14
  novos ou alterados de `MainScreen.cov.test.jsx`. Os 2 que passam são os casos que não podiam
  mudar: "—" sem total, e "…" enquanto um recorte abaixo da UF carrega. Com o `src/` do `main`, 18
  dos 19 testes de pytest novos ou alterados falham; o que passa é a guarda das tabelas
  pré-agregadas, que lê o SQL do dbt, que esta versão não muda.
- pytest: 2632 passando (15 pulados no Windows, que só rodam no Linux). vitest: 1989 passando em
  106 arquivos.

### Notas
- **"Anos cobertos" ainda conta os anos do período, não os anos com linhas.** Com o açaí do PAM e o
  período 1990–2000, "Seleção ativa" lê "Linhas 0" ao lado de "Anos cobertos 11 / 52". Fica para
  uma próxima versão.

## [1.108.8] - 2026-11-23

**No UN COMTRADE, a família e a unidade de cada produto passam a sair de uma regra fixa e de uma
só linha.** Fecha a pendência das Notas da v1.108.0, que citava quatro códigos (080119, 080520,
440311, 440399). O alcance era maior. Na tabela pré-agregada do UN COMTRADE, 99 dos 100 códigos
têm linhas em mais de uma unidade, quase sempre a unidade real ao lado de "Sem unidade (N/A)", e
20 têm duas unidades reais. A lista de produtos escolhia a família, a unidade e a unidade de
origem com três `any_value` independentes, que pulam o vazio e devolvem a linha que o BigQuery ler
primeiro. Medido na produção em 2026-11-23, com três leituras idênticas da lista, sem reaproveitar
resultados (`use_query_cache=False`):

| | antes | agora |
|---|---|---|
| códigos cuja resposta mudou entre as três leituras | 6 | 0 |
| códigos com uma combinação de família e unidade que nenhuma linha deles tem (1ª leitura) | 9 | 0 |

Todos são madeira. Em 440331, 440332, 440333, 440334 e 440723, a lista dizia família
"desconhecida" com unidade m³, também em duas leituras seguintes: a família vinha das linhas sem
unidade, e a unidade, das linhas em m³. Sem família conhecida, o painel não desenhava a
quantidade desses produtos; agora desenha, em m³. Os quatro códigos das Notas saíram iguais nas
três leituras (080119 e 080520 em toneladas, 440311 e 440399 em m³) pela ordem em que o BigQuery
lia as linhas, não por uma regra. Agora saem assim por construção.

### Corrigido
- **A regra (`sql.products`).** A família, a unidade e a unidade de origem saem juntas, de uma só
  linha (`array_agg(struct(family, base_unit, unit_native) order by … limit 1)`), nesta ordem:
  1. família conhecida antes da desconhecida: uma linha em "Sem unidade (N/A)" não tem quantidade
     e não diz como o código é medido (em 440331–440334 elas são a maioria);
  2. a família com mais linhas (440311: 7.038 em m³ contra 107 em "Número de itens");
  3. o nome da família;
  4. dentro dela, a unidade com mais linhas; por fim, a unidade e a unidade de origem.

  As linhas são agrupadas pelas três colunas antes da escolha, então dois candidatos sempre
  diferem em alguma delas e não há empate: a resposta é a mesma em toda leitura por construção,
  não por amostra. A contagem de linhas foi preferida ao valor porque existe em todo banco (o
  rebanho não tem valor) e porque, nos 20 códigos com duas unidades reais, as duas apontam a mesma
  unidade. No COMEX e nos bancos do IBGE cada código tem uma unidade só (medido), e nada muda.
- **Cada ponto da série por produto passa a ter a família do produto.** Cada ano trazia a família
  do próprio ano, por outro `any_value`, e um ano pode misturar unidades. Os efeitos possíveis
  eram dois:
  - num ano com linhas na unidade e linhas sem unidade (180 dos 1.404 produto-anos com o Brasil
    como país reporter, que é o padrão), o ano podia sair como "desconhecida" e perder a
    quantidade;
  - num ano em outra unidade que o produto, a quantidade podia sair na unidade errada. Com os EUA
    como país reporter, 440311 (m³ na lista) tem mais linhas em "Número de itens" do que em m³ de
    2018 a 2021. O Perfil do produto rotula o eixo pela família do produto e desenha a quantidade
    de cada ponto, então esses anos podiam aparecer como itens no eixo de m³. O total nacional
    (`applyFilters`) soma a quantidade pela família do ponto, e os punha na contagem.

  Agora o servidor dá a cada ponto a família da lista de produtos, no `snapshot` e em
  `/api/product-ts`, e a quantidade é a das linhas nessa unidade: as linhas em outra unidade não
  somam nada a ela (`q_mass`, `q_vol` e `q_count` já eram separados). Numa prévia local contra a
  produção (só leitura), 440311 com os EUA mostra 140.351, 234.044, 215.400 e 199.139 m³ de 2018
  a 2021, no eixo de m³; e os quatro códigos das Notas, com o Brasil, com os EUA e com todos os
  países, têm em todo ponto a família da lista. O mesmo vale para o que já se nomeava pelo
  produto: a coluna `unidade` do CSV por produto e, desde a v1.108.7, a unidade do preço no Perfil
  do produto ("por m³", "por ovo"). Agora a quantidade de todo ano está na unidade que esses
  rótulos dizem.
- **A família do ano segue a mesma ordem da lista** (`sql.product_timeseries`), contada sobre as
  linhas que a série soma. Ela só vale para um código que a lista não traz.
- **Um ano sem quantidade na unidade do produto sai ausente ("—"), nunca 0.** Esta regra não muda
  nenhum número com o Brasil nem com todos os países: os anos sem linha na unidade do produto (3
  com o Brasil, 27 com todos os países) só têm linhas sem unidade e já saíam sem quantidade. Ela
  protege um filtro que deixe num ano só linhas de outra unidade, como outro país reporter ou um
  fluxo. Nos bancos do IBGE e no COMEX, nenhum produto-ano tem quantidade vazia, nacional ou por
  UF.

### Alterado
- `seam.product_list` (novo) devolve a lista de produtos que o `snapshot` lê
  (`gateway.fetch_products`, guardada em memória), e a rota `/api/product-ts` a pede só quando há
  série.
- Contrato em `docs/frontend_data_contract.md`: §3.1 (a regra da unidade) e §3.3 (a família e a
  quantidade de cada ponto, e o que `v ÷ q` não é). O comentário de `productTS` em
  `frontend/src/ui/contracts.js` acompanha (uma linha).

### Custo (BigQuery)
Medido em 2026-11-23 por `--dry_run`, que não fatura, com o SQL que o gateway monta, antes e
agora: as 13 leituras medidas (lista de produtos e série por produto nos cinco bancos; no UN
COMTRADE, também todos os países, EUA e exportação desde 2010) processam exatamente os mesmos
bytes, de 0,45 MB (série do PEVS) a 350,78 MB (lista do UN COMTRADE). A escolha ordenada e a
contagem por família leem só colunas que a consulta já lia.

### Testes
- pytest, 18 casos novos e 2 ajustados:
  - `tests/test_serving.py`: a família e as unidades saem de um único `struct` nos quatro formatos
    da lista (UN COMTRADE, COMEX, PEVS com tabela, PPM com `measure_kind`); a ordem da escolha é a
    da regra e termina nas três colunas; a família do ano usa as mesmas chaves da lista;
  - `tests/test_webapi_serializers.py`: o ponto leva a família do produto, não a do ano (440311
    com os EUA em 2020: 215.400 m³ e 36.141 itens saem como 0,2154 mi m³); um ano sem quantidade
    na unidade sai ausente, sem linha na unidade ou com linhas sem quantidade; a série e a lista do
    `snapshot` dizem a mesma família;
  - `tests/test_product_ts_by_uf.py`: o serializador por UF e `/api/product-ts` dão a cada ponto a
    família da lista; `seam.product_list` é a mesma leitura do `snapshot`.
- Contraprova: com `sql.py`, `serializers.py`, `seam.py` e `routes.py` do `main` no lugar, 18
  casos falham nos três arquivos: os 16 novos que descrevem o comportamento novo e os 2 ajustados.
  Os 2 casos novos que passam dos dois lados são os que não podem mudar: sem lista de produtos, o
  ponto mantém a família do ano, e a rota sem série não lê a lista.
- pytest: 2621 passando (15 pulados no Windows). Cobertura total de 99,32%; das 24 linhas
  alteradas, 100% (`diff-cover`).

### Notas
- **O que esta versão não conserta: o preço implícito por produto no UN COMTRADE.** O valor de um
  ano soma todas as linhas; a quantidade, só as que estão na unidade do produto. O Perfil do
  produto divide um pelo outro, então, num ano que mistura unidades, divide o valor de mais linhas
  do que a quantidade cobre: o caso que o CLAUDE.md chama de "as duas metades de uma razão".
  Medido na produção (exportação + importação):
  - com o Brasil, 15 dos 1.401 produto-anos com preço passam de 1,5×. O pior é 200919 em 2002,
    12,4×, com 91,9% do valor em linhas sem a unidade do produto;
  - com todos os países, 81 de 1.760 passam de 1,5× e 227 de 1,1×, somando 7,09% do valor. Nos
    227, a maior parte do excesso vem de linhas sem a unidade do produto, e não de linhas nela sem
    quantidade.

  Esta versão faz o problema aparecer em três produto-anos que antes não tinham eixo de
  quantidade, só com todos os países: 440332 em 2000 (7,4×), 440333 em 2001 (367×) e 440334 em
  2000 (315×). E mostra 440311 com os EUA em m³ de 2018 a 2021, com o preço 1,6–2,1× acima do das
  linhas em m³ (antes esses anos podiam sair em itens no eixo de m³). O conserto é o numerador
  condicionado, o valor só das linhas com quantidade na unidade do produto, como `pricedShare` já
  faz em Parceiros. Ele pede uma coluna nova na série e uma mudança no Perfil do produto, e fica
  para uma versão própria. A v1.108.7 mudou o nome da unidade do preço, não a conta.
- **O CSV por produto ainda escreve 0 num ano sem quantidade** (`(d.q || 0)` em `csvExport.js`). O
  arquivo não muda com esta versão, porque esses anos já saíam sem quantidade ou com 0; mas o
  certo é a célula vazia. A v1.108.7 alterou `csvExport.js` (a unidade das contagens), mas não
  essa linha.

## [1.108.7] - 2026-11-23

**Nas perspectivas por produto e no CSV por produto, a contagem se nomeia pelo que o produto
conta.** Fecha a pendência das Notas da v1.108.0. O Perfil do produto, o Rebanho e o Comparativo
entre produtos escreviam a unidade de contagem da convenção (`un`, `cab`) ao lado de cada número, e o
CSV por produto dizia `un` na coluna `unidade`. Os ovos de galinha de 2025 apareciam como
"68.830.404.000 un" a "R$ 0,53 /un", e a ficha técnica dizia "Unidade nativa: un (unidades)" de um
produto que o IBGE publica em "Mil dúzias". Nenhum número somava coisas diferentes: faltava o nome. A
ordem de grandeza não muda, porque a contagem já chega em UMA unidade da coisa contada: a quantidade
de base (`qty_base`) multiplica "Mil dúzias" por 12.000 e "Mil frutos" por 1.000, segundo o arquivo
de referência `unit_family_conversions`. Nenhum fator novo por produto.

### Corrigido
- **Perfil do produto.** A quantidade, o eixo, a etiqueta da família ("Contagem · ovos"), o preço e a
  ficha técnica dizem o que o produto conta. Medido numa prévia local contra a produção (só
  leitura), em 2026-11-23, com o código do `main` e com o desta versão:

  | produto, 2025 | antes | depois |
  |---|---|---|
  | Ovos de galinha (PPM) | 68.830.404.000 un · R$ 0,53 /un · "R$ por un" · "un (unidades)" | 68.830.404.000 ovos · R$ 0,53 /ovo · "R$ por ovo" · "Mil dúzias" |
  | Abacaxi (PAM) | 1.596.703.000 un · R$ 3,07 /un · "un (unidades)" | 1.596.703.000 frutos · R$ 3,07 /fruto · "Mil frutos" |

  A conta confere com a fonte: 5.735.867 mil dúzias × 12.000 = 68.830.404.000 ovos. Com "cab" na
  faixa de convenções, os ovos continuam "ovos" (antes, "cab"). Com um múltiplo escolhido (`dz`,
  `milheiro`), o número está nesse múltiplo e a tela diz `dz`.
- **Rebanho.** Galináceos, 2025: o efetivo e o pico passam de "1.607.487.573 un" a "1.607.487.573
  cabeças", a UF líder (PR) de "463.493.696 un" a "463.493.696 cabeças", e a etiqueta da evolução e a
  legenda do mapa por UF, de "un" a "cabeças". A composição e a evolução põem todas as espécies numa
  unidade só. Se uma espécie tiver unidade não reconhecida, as duas são recusadas e as espécies são
  nomeadas, como nas outras telas desde a v1.108.0. Hoje as 8 espécies da PPM são publicadas em
  "Cabeças", e nada é recusado.
- **CSV por produto** (Perfil do produto e Comparativo entre produtos). A coluna `unidade` diz
  `cabeças`, `ovos` ou `frutos`, no lugar de `un`. Medido na prévia, sem gravar arquivo:
  - PPM, com Bovino, os dois ovos e Galináceos: 208 linhas, nenhuma com `un`. Em 2025, 234.251.041
    `cabeças` (Bovino), 68.830.404.000 `ovos` (galinha) e 3.494.304.000 `ovos` (codorna).
  - PAM: 1.596.703.000 `frutos` (abacaxi) e 2.018.298.000 `frutos` (coco-da-baía).
- **A janela de confirmação do CSV listava as unidades da faixa de convenções como se o arquivo as
  seguisse.** Nenhum CSV segue: todos saem em t, m³ e na coisa contada. Com kg na faixa, a janela
  dizia "Unidades: kg · m³" ao lado de um arquivo em cabeças e ovos. "Convenções métricas" passa a
  listar só a moeda e a correção, que o arquivo segue, e o arquivo por produto ganha a linha
  "Unidades: cabeças · ovos", lida das linhas montadas. Achado no caminho.
- **Perfil do produto: o preço dizia a unidade de base, não a escolhida.** Com kg na faixa, a soja de
  2025 lia "R$ 1,91 /t" e "R$ por t" sobre um número calculado por quilo (a tonelada sai a R$ 1.907).
  Agora lê "R$ 1,91 /kg". Achado no caminho.
- **Perfil do produto e Comparativo entre produtos: uma lavoura sem valor na janela era contada como
  cabeças.** Sob o IPCA, que começa em 1980, a PAM de 1974 a 1979 tem quantidade e não tem valor
  corrigido. A tela desenha esse produto com os cartões do rebanho, e esses cartões formatavam toda
  quantidade como contagem: mil vezes maior e sem unidade. A soja de 1979 lia "10.240.306.000 un", e
  a coluna "Magnitude (1979)" do Comparativo lia "10.240.306.000 un" (soja) e "16.306.380.000 un"
  (milho). Agora lê "10.240.306 t" e "16.306.380 t". Achado no caminho.

### Alterado
- `countUnits.js` ganha dois nomes, para não haver uma segunda tabela de nomes:
  - `countNameOf`: o que UM produto conta, por extenso ("ovos"; "ovo" no singular, para um preço);
  - `countProductUnit`: a unidade em que o produto aparece. É a coisa contada quando a unidade da
    convenção vale uma dela (`un`, `cab`), e o múltiplo escolhido quando vale mais (`dz`,
    `milheiro`).
- Uma contagem de unidade não reconhecida diz "unidade não identificada" em toda convenção. Quando
  há um múltiplo, aparece ao lado dele ("dz (unidade não identificada)"), como nas demais telas desde
  a v1.108.0.
- `MetricConventions.jsx`:
  - sai `window.countAxisLabel`, que dava a unidade da convenção a um eixo de contagem;
  - entra `window.formatProductQty`, que escreve a quantidade de UM produto na unidade da sua
    família;
  - sem unidade, `formatCountQty` passa a dizer "unidade não identificada", e não mais a unidade da
    convenção. Uma tela nova que esqueça de nomear a contagem diz que não sabe, em vez de afirmar
    `un`.
- Nada muda no servidor. Os números só mudam na lavoura sem valor (acima).

### Testes
- vitest: 28 testes novos e 3 reescritos, de 1931 para 1959 testes em 105 arquivos.
  - `ViewProductProfile.test.jsx`, novo, com 9: roda os módulos de unidade reais, sem trocá-los por
    imitações, e confere ovos, abacaxi, rebanho, "cab", `dz`, unidade não reconhecida, t, kg e a
    lavoura sem valor.
  - `ViewRebanho.test.jsx`, com 6: cartões, eixo, etiqueta, mapa e UF líder em "cabeças", `dz`, e a
    espécie de unidade não reconhecida recusada e nomeada.
  - `countUnits.test.js`, com 6 novos e 1 reescrito; `csvExport.cov.test.js`, com 2 novos e 1
    reescrito.
  - `CsvExportModal.test.jsx`, com 2; `MetricConventions.cov.test.jsx`, com 2 novos e 1 reescrito;
    `ViewProductCompare.cov.test.jsx`, com 1.
- Contraprova: com as 8 fontes do `main` no lugar e os testes desta versão, 29 testes falham (26 dos
  28 novos e os 3 reescritos), todos pelo motivo esperado:
  - a unidade nua da convenção onde a coisa deveria ser nomeada (`un`, `cab`, "un (unidades)");
  - "/t" no preço calculado por quilo;
  - a lavoura sem valor mil vezes maior e em `un`;
  - a janela do CSV com "kg · dz" e sem a linha das unidades do arquivo;
  - `countAxisLabel` ainda exportado, e os nomes novos ausentes.

  Os 2 novos que passam no `main` são os casos que não podiam mudar: o preço em t sob a convenção em
  t, e o Rebanho em `dz`, que o `main` já escrevia certo.
- A primeira contraprova mostrou que três verificações de "nenhuma unidade nua" eram fracas.
  Liam o texto inteiro da tela, que cola os vizinhos ("234 un2021"), e com isso uma fronteira de
  palavra da expressão regular nunca cai entre duas letras ou dígitos. Elas passaram a ler cada
  texto impresso isolado, e a do CSV passou a ler as convenções elemento por elemento.
- vitest: 1959 passando em 105 arquivos, com a meta de cobertura. pytest: 2603 passando (15
  pulados no Windows, que só rodam no Linux). eslint, `vite build`, ruff e `uv lock --check` sem
  erro.

### Notas
- **Pendências achadas no caminho, fora do escopo desta versão:**
  - Perfil do produto: uma lavoura sem valor na janela é desenhada como rebanho. Na soja de
    1974–1979 sob o IPCA, a tela mostra:
    - "Efetivo" e "Pico histórico";
    - "Participação no efetivo", que sai "—";
    - "Tipo de medida: Estoque (efetivo)";
    - "Onde Soja (em grão) é criado";
    - um ranking de UFs que lê a contagem de cabeças e mostra zero em toda UF.

    Esta versão corrige só a ordem de grandeza e a unidade dessa quantidade. O Comparativo entre
    produtos tem a mesma troca: uma cesta só dessas lavouras ganha o título "Evolução relativa do
    efetivo (cabeças)".
  - A ficha técnica de um produto de massa ou volume diz como "Unidade nativa" a unidade de base da
    família ("t (toneladas)", "m³ (metros cúbicos)"), e não a que a fonte publica. No COMEX, que mede
    o peso em quilogramas, ela diz "t (toneladas)".
  - No CSV por produto:
    - uma quantidade ausente sai como `0` (já registrado nas Notas do PR #593);
    - uma família desconhecida sai em `t`;
    - a coluna `familia` traz os nomes internos, em inglês (`mass`, `volume`, `count`).

---

## [1.108.6] - 2026-11-23

**O mapa de calor da Geografia passa a desenhar com qualquer número de linhas.** Fecha a
pendência das Notas da v1.108.1. Com 2 municípios em 40 anos, o cartão dizia "Não foi possível
renderizar este gráfico", e o console registrava o erro do Plotly `Something went wrong with axis
scaling`. Com 3 linhas, o mesmo. Com 4 e 5 linhas o mapa desenhava, mas a unidade caía abaixo da
barra de cor, no pé do cartão, e a faixa do gráfico perdia até 20,6 px. O caso de 5 linhas é o das
5 regiões: é o que a Geografia mostra quando não há filtro de UF.

### Corrigido
- **A barra de cor horizontal (até 5 linhas) deixa de ter título, e a unidade passa a ser uma
  anotação logo acima dela.** A causa foi medida numa prévia local contra a produção (só leitura)
  em 2026-11-23, com o Plotly 4.3.0 e o cartão de 659 px. Na barra horizontal presa à base da
  figura (`yref: 'container'`), o Plotly posiciona o título a uma fração da altura do GRÁFICO
  multiplicada pela altura da FIGURA (`colorbar/draw.js`). A barra reserva margem inferior até o
  título, essa margem encolhe o gráfico, e um gráfico menor empurra o título mais para baixo. Num
  gráfico curto o ciclo segue até a altura do gráfico ficar negativa, e o Plotly desiste
  (`set_convert.js`). Com linhas de 40 anos:

  | linhas | altura da figura | margem reservada pela barra | altura do gráfico | no `main` |
  |---|---|---|---|---|
  | 1 | 132 | 50,7 (cabe na margem) | 16 | desenhava |
  | 2 | 156 | 171,1 | −23,1 | erro |
  | 3 | 180 | 307,4 | −165,3 | erro |
  | 4 | 204 | 98,8 | 67,4, no lugar de 88 | desenhava, com a unidade abaixo da barra |
  | 5 | 228 | 83,4 | 106,7, no lugar de 112 | desenhava, com a unidade abaixo da barra |

  Sem título, a barra reserva sempre os mesmos 50,7 px (a barra de 12 px, os traços, os rótulos e o
  respiro do próprio Plotly), que cabem nos 108 px de margem inferior. A altura do gráfico passa a
  ser exatamente 24 × linhas − 8 px, a mesma conta que já dimensionava o cartão. Nenhuma altura,
  margem ou limiar mudou.
- **A unidade fica à mesma distância da barra em qualquer contagem de linhas.** A anotação está 61
  px abaixo da borda inferior do gráfico: ancorada ao gráfico, porque anotações não aceitam
  referência à figura, e deslocada em pixels. Medido nos cartões reais, com a prévia reconstruída
  (PAM, 1985–2024, R$ nominal; px a partir do topo da figura):

  | recorte | altura do gráfico | unidade | barra |
  |---|---|---|---|
  | 1 município (Belém) | 16 | 70–82,7 | 91,3–103,3 |
  | 2 municípios (Belém, Ananindeua) | 40 | 94–106,7 | 115,3–127,3 |
  | 5 municípios (mais Santarém, Marabá e Paragominas) | 112 | 166–178,7 | 187,3–199,3 |
  | 5 regiões | 112 | 166–178,7 | 187,3–199,3 |

  Em todos, abaixo do gráfico: os anos terminam a 22 px, a unidade ocupa de 46 a 59 px e a barra
  começa a 67 px. No `main`, as 5 regiões tinham a faixa com 106,3 px e a unidade em 205,3–218 px,
  39 px abaixo da barra (154,1–166,1) e dos rótulos dela.
- **A barra vertical (6 linhas ou mais) não mudou.** Medidas com o `main` e com a correção, nas
  mesmas condições, 6 e 12 UFs dão as mesmas caixas até 0,1 px: gráfico, barra, título "R$" e os
  três rótulos (6 UFs: gráfico de 130 px e barra de 92 px; 12 UFs: 274 px e 236 px).
- O comentário do `main` justificava o título no lado de baixo com uma medição de **1 linha**
  (título em 72–85 px, barra em 92–104 px), em que a reserva ainda cabe na margem. Ela não valia de
  2 a 5 linhas. O comentário novo traz a tabela inteira.

### Testes
- vitest, `frontend/src/charts/Heatmap.test.jsx`, 7 testes novos e 1 reescrito (de 24 para 31):
  - na varredura de 1 a 15 linhas (v1.31.5), 2: nenhuma barra horizontal presa à figura tem
    título; a unidade aparece exatamente uma vez, como título da barra vertical ou como anotação;
  - num bloco novo, de 1 a 6 linhas de 40 anos (o caso da pendência), 5: a condição medida não
    ocorre; a unidade é uma anotação só, 61 px abaixo do gráfico; o gráfico tem 24 × linhas − 8 px
    sobre a faixa de 108 px; de 6 linhas em diante a barra é vertical e a unidade volta a ser o
    título dela; sem unidade, não há nem anotação nem título;
  - reescrito: "a unidade fica acima da barra nas duas orientações" passa a conferir a anotação no
    ramo horizontal.
- **O que esses testes não veem.** Nos testes, o Plotly é simulado: a biblioteca 4.x não carrega no
  vitest, e o jsdom não mede texto. Os testes conferem o leiaute que o painel envia, não o que o
  Plotly calcula com ele, e por isso a varredura da v1.31.5 nunca viu a altura negativa. Os testes
  novos fixam a condição que, medida no navegador, a produz (um título numa barra horizontal presa
  à figura). A prova de que o mapa desenha são as medições acima.
- Contraprova: com o `Heatmap.jsx` do `main`, 4 dos 31 falham, pelo motivo esperado: o título `R$`
  na barra horizontal, onde deveria estar vazio (3 testes), e a anotação ausente (1). Os 27 que
  passam são comportamentos que não podem mudar, entre eles a barra vertical, as alturas e as
  margens.
- vitest: 1931 passando em 104 arquivos, com a meta de cobertura. pytest: 2603 passando (15
  pulados no Windows, que só rodam no Linux). eslint, `vite build`, ruff e `uv lock --check` sem
  erro.

### Notas
- **A hipótese da v1.108.1 não era a causa.** Ela atribuía o erro aos 40 px que sobram dos 156 px
  depois das margens (8 + 108). Com a correção, esses mesmos 40 px desenham: quem deixava a altura
  negativa era a margem reservada pelo título.
- **Achado no caminho, fora do escopo:** na barra vertical (mapa de calor com 6 linhas ou mais, e
  o de "Sazonalidade e tendências", que é sempre vertical), a caixa do título da unidade invade a do
  rótulo de cima em 2,1 px na vertical e, com unidades largas como "R$ mi" e "US$ mi", em 13 a 14
  px na horizontal. Na tela, a unidade fica colada sobre o rótulo de cima ("R$ mi" sobre "79 mi").
  É anterior a esta versão e igual no `main`.
- **O outro mapa de calor do painel foi conferido.** O de "Sazonalidade e tendências" (mês × ano,
  `MonthYearHeatmap`) não tem leiaute curto: altura fixa de 240 px e barra sempre vertical. Desenha
  com 1, 2, 5, 6 e 12 anos (gráfico de 180 px, barra de 142 px). `window.Heatmap` só é usado na
  Geografia.
- Medidas antes de `document.fonts.ready`, as caixas de texto do mesmo código variaram até 1,2 px
  entre duas leituras. As comparações entre o `main` e a correção acima esperam as fontes.

## [1.108.5] - 2026-11-23

**Sob um filtro de origem do IBGE PEVS, as contagens de produtos e de linhas passam a ser as da
metade escolhida.** Fecha a pendência das Notas da v1.108.4. Os números (valor, volume, massa,
HHI) já seguiam a origem desde a v1.108.4; as contagens não. Com "Extração vegetal (nativa)"
(`tb=289`), "Seleção ativa" dizia "PRODUTOS 10 / 10" e "LINHAS 1,4 mi de 1,4 mi", o resumo dos
filtros dizia "Todos (10)", a Visão geral "10 de 10 produtos", e o seletor de produtos listava os
10, inclusive os 3 da silvicultura. Com "Silvicultura (plantada)" (`tb=291`), tudo igual.

### Corrigido
- **Uma regra só decide quais produtos uma origem oferece:** `window.productsInOrigin`
  (`frontend/src/ui/productOrigin.js`, novo). A seleção (`applyFilters`), "Seleção ativa", o
  resumo dos filtros, a Visão geral e o seletor passam a usá-la. Medido numa prévia local contra a
  produção (só leitura), em 2026-11-23:

  | origem | Seleção ativa · produtos | Seleção ativa · linhas | resumo dos filtros | Visão geral |
  |---|---|---|---|---|
  | Extração vegetal (289) | 7 / 10 | 1,1 mi de 1,4 mi | Todos (7) | 7 de 10 produtos |
  | Silvicultura (291) | 3 / 10 | 285 mil de 1,4 mi | Todos (3) | 3 de 10 produtos |
  | Ambas | 10 / 10 | 1,4 mi de 1,4 mi | Todos (10) | 10 de 10 produtos |

  Antes da correção, as duas primeiras linhas da tabela eram iguais à terceira. O denominador de
  "Seleção ativa" e da Visão geral continua o do banco (10), porque essas telas descrevem o
  acervo; o resumo dos filtros conta sobre a origem, porque é o que ela oferece.
- **O seletor de produtos lista só os produtos da origem.** Sob a extração, "PRODUTOS · PEVS — 7
  de 7 selecionados" e, no topo do menu, "7 produtos (todos)". A escolha guarda, sem mostrar, o
  que tem da outra metade: trocar a origem dentro do menu, ou usar "Selecionar tudo", "Limpar" e
  "Inverter" (que agem sobre o que está listado), não perde nada. Ao aplicar, só a parte da origem
  é enviada, e todos os produtos dela valem "Todos", sem recorte.
- **"Linhas" passa a medir a seleção pelas linhas de cada produto, e não pela contagem de
  produtos.** O servidor passa a mandar as linhas de cada produto (`qualityByProduct[].rows`, a
  soma pela qual as frações da qualidade já dividiam), e o contador soma as dos produtos
  escolhidos. Antes, multiplicava o total pela fração de PRODUTOS escolhidos, e os produtos não
  têm o mesmo número de linhas (produção, 2026-11-23):
  - PEVS: cada produto da extração tem 156.934 linhas, e cada um da silvicultura, 94.891. Os 3 da
    silvicultura são 3 de 10 produtos, mas 20,6% das linhas (284.673 de 1.383.211). Pela
    contagem, a silvicultura leria 415 mil (+46%), e a extração 968 mil, no lugar de 1,1 mi.
  - PAM: o açaí começa em 2015 e tem 60.557 linhas, ao lado de 257.294 na maioria das lavouras.
    Uma cesta só de açaí lia "239 mil de 3,3 mi" e passa a ler "61 mil de 3,3 mi".
  - COMEX: um código NCM tem de 1 a 32.549 das 496.160 linhas que o painel lê.

  Nos cinco bancos, todo produto acha as suas linhas pela identidade (código e tabela), e a soma é
  igual ao total da qualidade: PEVS 1.383.211, PAM 3.349.171, PPM 3.615.864 (com as duas tabelas,
  3939 e 74), COMEX 496.160 e UN COMTRADE 2.550.537. Uma resposta sem o campo volta à fração por
  contagem, em vez de não mostrar nada.
- **Uma cesta igual à origem inteira deixa de pedir o cubo UF × ano.** Com `tb=289` e os 7
  produtos da extração na cesta (um link montado à mão, por exemplo), a cesta era tratada como um
  recorte de produtos, porque 7 é menos que 10, e pedia `/api/geo-yearly` para não estreitar
  nada. Agora ela é comparada com os produtos da origem.
- **Uma tabela que o banco não tem não estreita nada.** Um `tb=289` colado num link do COMEX, cujos
  leitores ignoram a tabela, continua mostrando "Todos (118)", "118 / 118" e "496 mil de 496 mil"
  (prévia). Esconder todos os produtos ao lado de números que são de todos seria pior que o
  defeito corrigido.

### Alterado
- `serializers._quality_by_product` passa a emitir `rows` em cada produto. As frações por marca
  de qualidade não mudam.
- O contrato está em `docs/frontend_data_contract.md`: §3.1 (as contagens sob uma origem e o
  `productUniverse`), §3.5 (`qualityByProduct`, que não estava documentado) e §3.6.

### Testes
- vitest, 28 testes novos:
  - `frontend/src/ui/productOrigin.test.js`, novo, com 14: a regra, e `applyFilters` com os 10
    produtos do PEVS e as linhas medidas na produção (cada metade, "Ambas", uma cesta que cruza as
    metades, uma resposta sem `rows`, uma tabela que o banco não tem, e quando o cubo da cesta é
    ou não pedido);
  - `frontend/src/data/chipCoverage.test.js`, 7: o total do resumo conta sobre a origem, e
    `resolveChipBasket`, a cesta que o resumo conta, saiu do `main.jsx` para poder ser testada;
  - `frontend/src/ui/FilterMenu.cov.test.jsx`, 4: o seletor sob cada origem, a troca de origem
    dentro do menu sem perder escolhas, e o caso sem origem;
  - `frontend/src/ui/MainScreen.cov.test.jsx`, 3: "PRODUTOS 7 / 10", "0 / 10" para uma cesta só
    da outra metade (o que a tela desenha), e a forma antiga do resultado de `applyFilters`.
- pytest: os dois testes de `_quality_by_product` conferem `rows`.
- Contraprova: com o código do `main` (mantida só a regra nova, para os testes poderem carregar),
  20 dos 28 testes novos falham, todos pelo motivo esperado: 10 onde deveria haver 7, 0,2 (a
  fração por contagem) onde deveria haver 0,182 (a fração por linhas), "2 / 10" onde a tela
  desenha 0. Os 8 que passam são os casos que não podem mudar: os 4 da própria regra, a tabela
  que o banco não tem, a regra antiga do cubo sem origem, "Seleção ativa" com a forma antiga do
  resultado e o seletor sem origem. Com o `serializers.py` do `main`, os dois testes de pytest
  falham (`KeyError: 'rows'`).
- pytest: 2603 passando (15 pulados no Windows, que só rodam no Linux). vitest: 1924 passando em
  104 arquivos.

### Notas
- **"Linhas" continua uma estimativa entre dimensões.** O contador multiplica a fração de linhas
  dos produtos escolhidos pelas frações de anos e de UFs do banco inteiro, como se todo produto
  tivesse linhas em todos os anos e UFs. Ao longo dos produtos, agora é exato. Entre dimensões,
  não: só o açaí do PAM com o período 1990–2000, por exemplo, ainda estima cerca de 13 mil linhas
  pela fórmula, e o açaí não tem nenhuma antes de 2015.

## [1.108.4] - 2026-11-19

**Sob um filtro de origem do IBGE PEVS, as séries por produto passam a ser as da metade
escolhida.** Fecha a pendência das Notas da v1.108.3. Com "Extração vegetal (nativa)" (`tb=289`),
o total de 2024 era R$ 5,87 bi. Já as séries por produto somavam R$ 43,00 bi, as duas metades da
pesquisa, com os 3 produtos da silvicultura empilhados sob o chip da extração. Com "Silvicultura
(plantada)" (`tb=291`), as séries eram as mesmas. O volume e a massa do total, somados a partir
dessas séries, também eram os da pesquisa inteira sob qualquer uma das metades.

### Corrigido
- **As duas leituras das séries por produto recebem a tabela do SIDRA.** A leitura nacional
  (`snapshot`) e a por UF (`/api/product-ts`, da v1.108.3) passam a filtrar pela tabela, como as
  outras leituras de produção do `snapshot` (o total, o mapa por UF e o cubo UF × ano) já faziam.
  A correção está num lugar só, `seam._product_ts_filter_kwargs`, que as duas leituras usam.
  Medido na produção em 2026-11-19, ano de 2024:

  | origem | total | séries por produto, antes | depois |
  |---|---|---|---|
  | Extração vegetal (289) | R$ 5,867 bi | R$ 43,004 bi · 10 produtos | R$ 5,867 bi · 7 produtos |
  | Silvicultura (291) | R$ 37,137 bi | R$ 43,004 bi · 10 produtos | R$ 37,137 bi · 3 produtos |
  | Extração vegetal · Pará | R$ 2.717,305 mi | R$ 3.283,898 mi | R$ 2.717,305 mi |
  | Silvicultura · Pará | R$ 566,593 mi | R$ 3.283,898 mi | R$ 566,593 mi |

- **Volume e massa do total.** Passam a seguir a tabela. Em 2024: 32,526 mi m³ e 787,054 mil t na
  extração; 241,319 mi m³ e 6.696,374 mil t na silvicultura. Antes eram 273,845 mi m³ e
  7.483,428 mil t sob qualquer uma das duas, a soma exata das metades.
- **Perspectivas que mudam**, sob um filtro de origem do PEVS:
  - **Visão geral:** a composição por produto, o volume e a massa. Na extração, em 2025:
    R$ 5.577.542.000, 760.832 t e 31.797.968 m³, com 7 produtos na composição.
  - **Valor e volume:** as duas composições históricas somam o mesmo que a série histórica acima
    delas. Na extração, em 2024: R$ 5.867.051.000, 787.054 t e 32.526.315 m³. Com o Pará:
    R$ 2.717.305.000, 311.738 t e 5.780.771 m³.
  - **Perfil do produto e Comparativo entre produtos:** um produto da outra metade não tem mais
    série. Com uma cesta só da outra metade (por exemplo, um link com `tb=289` e a madeira em
    tora da silvicultura), a perspectiva diz "Nenhum produto disponível na seleção atual". Antes,
    desenhava a série da silvicultura sob o chip da extração.
  - **Concentração e desigualdade:**
    - Extração, 2025: HHI por produto de 3.221, e os 3 maiores produtos somam 85,6% ("de 6
      produtos na cesta").
    - Antes, pela mesma regra da tela, calculada sobre as respostas medidas antes da correção:
      3.913 e 87,8%, sobre os 9 produtos das duas metades.
    - Silvicultura: 5.011 e 100,0% de 3 produtos.
- **Com "Ambas" (sem filtro de origem), nada muda.** A leitura não leva a chave `tabela`, e a
  consulta e a chave de cache são as de antes. As respostas do `snapshot` e de `/api/product-ts`
  do Pará saíram idênticas antes e depois da correção.

### Alterado
- `gateway.fetch_product_timeseries` já aceitava a tabela: as séries de quantidade do PEVS no
  Cruzamento entre fontes leem uma metade só. A documentação do parâmetro passa a dizer quem mais
  o usa. Ele já entra na chave do cache, então uma leitura com tabela nunca se confunde com uma
  sem.
- O contrato está em `docs/frontend_data_contract.md` §3.3 e §3.6.

### Testes
- `tests/test_series_por_produto_tabela.py`, novo, com 28 testes:
  - toda leitura que PODE filtrar por tabela (a assinatura tem `tabela`) recebe a da tela, em
    sete pontos de entrada do `seam`. A regra é lida das assinaturas do `gateway`, então um leitor
    novo entra na varredura sem editar o teste;
  - sem tabela, as séries por produto não levam a chave;
  - o volume e a massa do total seguem a tabela;
  - os bancos de comércio não têm esse eixo e mantêm os próprios filtros.
- O teste da v1.108.3 que compara as duas leituras argumento por argumento
  (`tests/test_product_ts_by_uf.py`) passava com o defeito, porque as duas omitiam a mesma
  tabela. Concordarem entre si não provava que estavam certas. Por isso o novo teste confere cada
  leitura contra a regra que o leitor do total sempre seguiu.
- Contraprova: com o `seam.py` do `main`, 8 dos 28 testes falham. Os 20 que passam são os casos
  sem tabela, os dos bancos de comércio e os dos cinco pontos de entrada que já passavam a tabela.
- pytest: 2603 passando (15 pulados no Windows, que só rodam no Linux). vitest: 1896 passando em
  103 arquivos, os mesmos do `main` (o frontend não muda).
- Verificado numa prévia local contra a produção (só leitura), nas perspectivas acima, com e sem
  o Pará.

### Notas
- **Pendência achada no caminho, fora do escopo desta versão:** as contagens de produtos e de
  linhas não seguem a tabela. Sob qualquer uma das metades, "Seleção ativa" diz "PRODUTOS 10 / 10"
  e "LINHAS 1,4 mi de 1,4 mi", o resumo dos filtros diz "Todos (10)", a Visão geral diz "10 de 10
  produtos" e o seletor de produtos lista os 10. Os números (valor, volume, massa, HHI) já são os
  da metade escolhida; só as contagens não são. A cobertura de UFs já segue a tabela: 26 / 27 na
  extração, 25 / 27 na silvicultura.
- O PPM também tem duas tabelas (3939 e 74), mas o painel não oferece esse filtro para ele. A
  regra corrigida vale para qualquer banco de produção que receba uma tabela, e o teste cobre o
  PPM.

## [1.108.3] - 2026-11-19

**Com um filtro de UF inteira, as séries por produto passam a ser as das UFs escolhidas, e não
mais as do Brasil.** Fecha a pendência das Notas da v1.108.2. O caso que a abriu: em Valor ×
Volume do IBGE PPM com o Pará, "Composição histórica · valor" empilhava o Leite de 2025 em
R$ 89,5 bi, o valor do Brasil, sob o chip "1 UF". O do Pará é R$ 1,17 bi; o PPM inteiro do Pará
soma R$ 1,61 bi, o número que a "Série histórica" logo acima já mostrava. O mesmo valia para a
composição da Visão geral, Perfil do produto, Comparativo entre produtos, a metade por produto da
Concentração e o Rebanho. Enquanto as séries das UFs carregam, ou se a leitura falha, essas telas
dizem isso em vez de mostrar os números do Brasil.

### Corrigido
- **Leitura nova, por UF.** `GET /api/product-ts` devolve as séries por produto somadas nas UFs
  escolhidas. É a mesma consulta da série nacional do `snapshot`, com `state_acronym IN
  UNNEST(@uf_codes)` e os mesmos filtros (o fluxo, no COMEX). Medido na produção em 2026-11-19:
  PEVS 0,49 MB, PAM 0,92 MB, PPM 1,05 MB e COMEX 6,78 MB (com SP) processados. Cada consulta é
  cobrada pelo mínimo de 10 MB, como a leitura nacional, muito abaixo do teto
  `maximum_bytes_billed` (100 GiB). O UN COMTRADE não tem UF e responde `available: false`.
- **Visão geral.** "Composição · Participação por produto" do Pará no PPM em 2025 mostra Leite 73%
  e Ovos de galinha 26%; antes mostrava as do Brasil, 70% e 28%. A caminho, o card diz
  "Carregando as séries por produto das UFs escolhidas…"; com falha, o aviso de falha, nunca
  "nenhum produto".
- **Valor × Volume.** As duas composições históricas usam as séries das UFs: o Leite do Pará em
  2025 sai com R$ 1,17 bi, o mesmo valor da "Série histórica" acima. A caminho ou com falha, as
  composições dão lugar ao aviso, e os totais, que já eram das UFs, ficam.
- **Perfil do produto e Comparativo entre produtos.** Sob um filtro de UF, as séries são as das
  UFs. Com o Amazonas e o Pará, pelo IPCA, a "Evolução relativa do valor" do Leite chega a 493 em
  2025 (1980 = 100); a do Brasil, que aparecia antes, é 281. A caminho ou com falha, a perspectiva
  mostra só o aviso, sem gráfico nem tabela.
- **Concentração.** A metade por produto (curva de Lorenz e HHI por produto) usa as séries das UFs:
  o HHI por produto do Pará em 2025 é 5.964 (o do Brasil, 5.699). A caminho, os indicadores ficam
  em "…" com o motivo; com falha, em "—".
- **Rebanho.** O efetivo é o das UFs, e o título diz de onde: "Rebanho · Pará · cabeças", com
  25,6 milhões de bovinos em 2025 (o Brasil tem 234,3 milhões), ou "Rebanho · 2 UFs · cabeças".
  Sem filtro de UF, segue "Rebanho brasileiro · cabeças".
- **Qualidade dos dados (Visão geral).** O card conta o acervo do banco inteiro sob qualquer
  filtro, e agora diz isso: "Qualidade dos dados · acervo do banco", "Cobertura geográfica da
  seleção: 1 / 27 UFs" e "6 de 14 marcas" (era "flags").
- **Exportar CSV (Perfil do produto e Comparativo entre produtos).**
  - Com um filtro de UF, o arquivo traz as séries das UFs e uma coluna nova,
    `abrangencia_geografica`: as UFs em ordem ("AM, PA"), ou "Brasil".
  - A caminho ou com falha, o arquivo é recusado com motivo próprio (`carregando-series-uf`,
    `falha-series-uf`), e o aviso diz se é para esperar ou recarregar.
  - A recusa sob recorte sub-UF (`recorte-nao-se-aplica`) deixa de dizer que as séries existem "só
    para o Brasil inteiro": elas existem por UF inteira, não por município.

### Alterado
- `window.productTSByUf(banco, summary)` (novo, `frontend/src/data/producers.js`) devolve
  `{ productTS, priceBase, loading, loadError, unavailable }`, nos estados das leituras por
  município da v1.108.1. A chave de cache é convenção, eixos e UFs; cesta e período são recortados
  no cliente, como no `snapshot`.
- `applyFilters`, sob um subconjunto de UFs: `productTS`, `allProductTS` e `topProducts` são os
  das UFs; a caminho ou com falha ficam vazios, nunca os nacionais. Campos novos:
  `productUfRequested`, `productUfLoading`, `productUfLoadError`, `productUfUnavailable` e
  `productPriceBase`.
- `window.seriesPorUf(...)` e `window.SeriesPorUfNote` (novos, em `RecorteNote.jsx`): o texto dos
  três estados, escrito num lugar só.
- O mês-base dessa leitura (`productPriceBase`) entra na checagem de dois meses
  (`PriceBaseSkewNote`) e na coluna `correcao_monetaria` do CSV.
- O contrato está em `docs/frontend_data_contract.md` §3.6.

### Testes
- vitest: 1896 passando em 103 arquivos (eram 1825 em 102). pytest: 2575 passando, 16 deles novos
  em `tests/test_product_ts_by_uf.py` (15 pulados no Windows, que só rodam no Linux).
- Contraprova: com as fontes desta versão trocadas pelas do `main`, 79 testes falham nos 14
  arquivos de teste mudados ou novos (passam 340). Os que continuam passando são as contraprovas
  deliberadas ("sem filtro de UF", "carregado, sem aviso").
- Verificado numa prévia local contra a produção (só leitura), com 503, atraso e a resposta
  `available: false` injetados em `/api/product-ts`:
  - as duas leituras independentes concordam: a soma por produto do Pará em 2025 é igual ao total
    da UF no cubo UF × ano (R$ 1.609,070 mi sem correção; R$ 1.698,497 mi pelo IPCA, a preços de
    outubro de 2026);
  - as seis perspectivas carregadas; Visão geral e Perfil do produto a caminho; Perfil do produto
    e Valor × Volume com falha; Visão geral com a resposta `available: false`;
  - o CSV recusado a caminho e com falha, e carregado com "PA" e com "AM, PA" na coluna nova;
  - a prévia achou um defeito de texto, corrigido antes da versão: o aviso das séries nacionais
    dizia "os números por produto abaixo", e a Visão geral o mostra embaixo do gráfico. Um teste
    agora impede que esses textos nomeiem uma posição.

### Notas
- **Pendência achada no caminho, fora do escopo desta versão:** as séries por produto também
  ignoram o filtro de tabela do IBGE PEVS (`tb`). Medido na produção em 2026-11-19: com "Extração
  vegetal" (`tb=289`), o total de 2024 é R$ 5,87 bi, mas as séries por produto somam R$ 43,0 bi,
  as duas metades, com os 3 produtos da silvicultura; com `tb=291`, o total é R$ 37,14 bi e as
  séries são as mesmas. A leitura por UF repete os filtros do `snapshot` de propósito (as duas não
  podem responder sobre conjuntos diferentes), então a correção vale para as duas juntas.
- A leitura por UF é disparada em qualquer perspectiva sob um subconjunto de UFs, como o cubo
  UF × ano: 10 MB cobrados por combinação de banco, convenção, eixos e UFs, com cache de 10 minutos
  no servidor.

## [1.108.2] - 2026-11-18

**Um recorte abaixo da UF deixa de exibir números do Brasil ou da UF inteira sob o seu chip, com
ele carregando, falhado ou carregado.** Fecha as pendências das Notas da v1.108.1. O caso que as
abriu: na Visão geral do IBGE PPM com Portel e Breves (PA), "Composição · Participação por produto"
mostrava a participação NACIONAL (Leite 70%, Ovos de galinha 28%) nos três estados do recorte, e
"Linhas" mostrava 134 mil, a fração do Pará inteiro, também nos três. Carregado, o recorte agora
mostra os dois municípios: Leite 99% e Ovos de galinha 1% em 2025, e 1 mil linhas. Uma tela cuja
série não existe abaixo da UF passa a dizê-lo, em vez de se calar.

### Corrigido
- **Visão geral sob recorte sub-UF.**
  - "Composição" lê o que os municípios do recorte produzem (`POST /api/products-by-municipio`,
    no último ano do período com registro no recorte) e diz isso no título: "Composição · 2025 ·
    municípios do recorte". A caminho: "Carregando a composição dos municípios do recorte…"; com
    falha, o aviso de falha.
  - "Linhas" (Seleção ativa) dimensiona o recorte pela fração dos municípios. Com o recorte a
    caminho, "…"; falhado, "—", com o título que "UFs cobertas" já usava.
  - O mosaico de UFs não fica com as peças vazias enquanto o recorte carrega ("Carregando o
    recorte territorial…"), nem com a legenda "R$ 0 – 0" depois de uma falha ("Não foi possível
    carregar o recorte territorial.").
- **Concentração sob recorte sub-UF.** A metade por produto (curva de Lorenz e "Concentração nos
  3 maiores produtos") lia a série nacional. Agora lê os produtos dos municípios do recorte (Portel
  e Breves: 100% em 2 produtos, Gini 0,49). A caminho ou falhado, os indicadores ficam em "…" ou
  "—" e os cards dizem o motivo.
- **Valor × Volume sob recorte sub-UF.** As composições históricas por produto são nacionais e
  deixam de aparecer sob o recorte, em qualquer estado dele, com um aviso que diz por quê. Os
  totais esperam os municípios: "Carregando o recorte territorial…".
- **Perfil do produto, Comparativo entre produtos, Rebanho e Produtividade.** As séries destas
  perspectivas existem só para o Brasil inteiro ou por UF inteira, e o recorte sub-UF não se aplica
  a elas. Agora dizem isso em qualquer estado do recorte: "O recorte territorial abaixo da UF não
  se aplica a esta perspectiva: … Os números abaixo não se limitam aos municípios escolhidos."
- **Cubo UF × ano da cesta (`geoYearly`) falhado.** Com uma cesta de produtos e um filtro de UF,
  Visão geral e Valor × Volume diziam "cruzando produto × UF…" para sempre. Agora os números ficam
  em "—" com "produto × UF não carregado" e o aviso de falha. O Comparativo entre territórios diz
  que os estados não carregaram, em vez de esperar.
- **Aviso do mapa sob uma cesta (Visão geral e Geografia).** Dizia que não havia grão produto × UF
  para recortar o mapa, o que era falso: o cruzamento existe e estava a caminho ou tinha falhado.
  Agora diz qual dos dois.
- **Exportar CSV.**
  - Perfil do produto e Comparativo entre produtos recusam o arquivo sob recorte sub-UF
    (`recorte-nao-se-aplica`). Ele trazia a série nacional em linhas rotuladas com o recorte, e
    esperar não adiantaria.
  - Visão geral e Valor × Volume ganham motivo próprio para o cruzamento cesta × UF a caminho ou
    falhado (`carregando-cesta-uf`, `falha-cesta-uf`).
- **Perfil do território.** "O que 2 municípios selecionados produzem" (era "produz").

### Alterado
- `window.geoYearly(...)` devolve `{ rows, priceBase, loading, loadError }`, como as leituras por
  município da v1.108.1; `window.geoYearlyPriceBase` saiu.
- `applyFilters` ganha `geoComboLoadError`, `basketGeoLoadError`, `subUfRequested` (um recorte
  sub-UF foi pedido, em qualquer estado) e `_shares.muniShare`.
- `window.recorteProducts(...)` (novo, `frontend/src/ui/recorteProducts.js`): o que os municípios
  do recorte produzem, nos mesmos três estados.
- `window.recorteNaoSeAplica(...)` e `window.cestaPorUfMotivo(...)` (novos, em `RecorteNote.jsx`):
  o texto dos avisos, escrito num lugar só.
- O contrato está em `docs/frontend_data_contract.md` §3.6.

### Testes
- vitest: 1825 passando em 102 arquivos (eram 1735 em 101), com cada estado de cada tela.
- Contraprova: com as fontes desta versão trocadas pelas do `main`, 81 testes falham em 19
  arquivos (passam 1734), e o arquivo de `recorteProducts` nem carrega. Os que continuam passando
  são as contraprovas deliberadas ("sem recorte", "um lugar só").
- Verificado numa prévia local contra a produção (só leitura), com 503 e atraso injetados em
  `/api/municipio-yearly`, `/api/products-by-municipio` e `/api/geo-yearly`:
  - Visão geral do IBGE PPM com Portel e Breves a caminho, falhada, carregada e com só a
    composição falhada;
  - Visão geral e Valor × Volume com uma cesta e um filtro de UF, o cruzamento falhado;
  - Concentração falhada e carregada; Valor × Volume falhado;
  - os avisos de Perfil do produto, Comparativo entre produtos, Rebanho e Produtividade (IBGE PAM);
  - a recusa do CSV e o plural do Perfil do território.

### Notas
- **Pendência achada no caminho, fora do escopo desta versão:** com um filtro de UF inteira, sem
  recorte sub-UF, as séries por produto continuam nacionais sob o chip da UF. Isso vale para a
  composição da Visão geral, as composições históricas de Valor × Volume (o Leite do Pará aparece
  com o valor do Brasil, até R$ 90 bi), Perfil do produto e Comparativo entre produtos. É a mesma
  regra com outro gatilho; nenhuma delas mudou nesta versão.
- O card "Qualidade dos dados · agregado" da Visão geral conta o acervo do banco inteiro sob
  qualquer filtro de geografia. O indicador ao lado diz "acervo do banco"; o card não diz.
- O mapa de calor da Geografia com 2 municípios em 40 anos segue sem desenhar (Notas da v1.108.1).

## [1.108.1] - 2026-11-18

**As leituras por município passam a responder "carregando", "falhou" ou "vazio", e nenhuma tela
afirma ausência sobre um pedido que não respondeu.** Era a pendência registrada nas Notas da
v1.107.0: `window.municipioYearly` e `window.geoMesh` devolviam `null` tanto com o pedido a caminho
quanto depois de uma falha. A trajetória e os indicadores do município diziam "Sem série" e "sem
dados" enquanto o cubo carregava (de 1 a 3 s a cada troca de município), e uma malha do IBGE que
falhasse deixava o seletor em "carregando municípios…" para sempre. O padrão é o da v1.107.0
(`productBreakdownOf`): a caminho, falhou e medido são estados distintos.

### Corrigido
- **Perfil do território, nível município.**
  - A caminho: "Carregando a série…" no gráfico e "…" nos indicadores.
  - Falhou: "—" com "não foi possível carregar a série", e o aviso de falha no lugar do gráfico.
  - Só um cubo que respondeu vazio diz "Sem série".
  - O seletor diz "carregando municípios…", "não foi possível carregar os municípios" ou "nenhum
    município na seleção".
  - Sem município resolvido, o lugar aparece como "—" (era "— ·").
- **Perfil do território, nível UF sob recorte sub-UF.** Com a malha falhada, a tela calculava sobre
  a UF inteira, sob o chip do recorte. Agora valor e pico dizem "não foi possível carregar a série";
  participação e posição, "indisponível: o recorte sub-UF não carregou".
- **Geografia.** O card de distribuição por município, o mapa de calor, "Soma por região" e
  "10 maiores" respondem nos três estados. Antes:
  - "Carregando municípios…" para sempre depois de uma falha;
  - "0 macrorregiões" sobre barras vazias, com o recorte a caminho ou falhado;
  - acima do nível município, "Sem histórico anual disponível" enquanto o recorte carregava.
- **Filtros.** As colunas sub-UF e o rodapé dizem "Malha do IBGE indisponível: falha ao carregar."
  em vez de "Carregando malha do IBGE…" para sempre. A linha da seção diz "carregando municípios…",
  "municípios indisponíveis" ou "nenhum município"; dizia "em breve" nos três casos.
- **Chip de geografia e citação ABNT.** Com a malha a caminho ou falhada, uma lista de municípios
  vinda da URL virava "1 nação · 1 UF": o recorte descrito como mais largo do que é, e a citação
  repete o chip. A malha só dimensiona o universo de municípios; a seleção viaja na URL, e uma lista
  explícita é recorte. Agora o chip diz "1 UF · 2 municípios", também depois de "Aplicar".
- **"UFs cobertas" (cabeçalho) e "Cobertura geográfica" (Visão geral).** "…" com o recorte a
  caminho e "—" com ele falhado, em vez do 0 da grade vazia.
- **Visão geral e Valor × Volume.** Com o recorte sub-UF falhado, os números ficam em "—" e dizem o
  motivo, em vez de "cruzando produto × UF…" para sempre.
- **Comparativo entre territórios.** A busca de municípios diz que a lista não carregou. Um município
  cuja série falhou sai do gráfico, com "não foi possível carregar" na legenda.
- **Exportar CSV.** Com o recorte sub-UF falhado ou ainda carregando, o arquivo é recusado com o
  motivo (`falha-recorte`, `carregando-recorte`), em vez de sair com a série nacional sob o rótulo
  do recorte. No Comparativo, uma falha em parte dos territórios recusa o arquivo
  (`falha-territorios`) em vez de exportá-lo incompleto.
- **`applyFilters` com a malha falhada.** Entregava a grade da UF inteira a todas as perspectivas:
  números do estado sob o chip do recorte, logo abaixo do aviso de que o recorte falhou. Agora um
  recorte que não pôde ser resolvido também é dono da grade (vazia), e as telas dizem que falhou.

### Alterado
- `window.geoMeshState()` (novo) devolve `{ municipios, loading, loadError }`; `window.geoMesh()`
  fica como consulta de nomes.
- `window.municipioYearly(...)` devolve `{ rows, priceBase, loading, loadError }`. `rows` nulo quer
  dizer desconhecido (a caminho ou falhou); `[]`, medido e vazio. Sem pergunta (banco sem município,
  nenhuma cidade no recorte), responde vazio.
- `window.municipioYearlyPriceBase` saiu: o mês-base vem na mesma resposta (`priceBase`).
- `applyFilters` ganha `subUfLoading`, `subUfLoadError` e `muniPriceBase`. `geoComboPending` só
  fica pendente enquanto há algo a caminho.
- O contrato está em `docs/frontend_data_contract.md`.

### Testes
- vitest: 1735 passando em 101 arquivos (eram 1658), com cada estado de cada consumidor.
- Contraprova: com as fontes desta versão trocadas pelas do `main`, 91 testes falham em
  15 arquivos (passam 1644).
- A varredura das chamadas de `geoChipText`/`geoHeaderText` passa a exigir `muniUniverseUnknown`,
  como já exigia `subUf`.
- Verificado numa prévia local contra a produção (só leitura), com `/api/geo-mesh` e
  `/api/municipio-yearly` respondendo 503: os dois juntos e só o cubo. Telas vistas: Perfil do
  território (UF e município), Geografia, Filtros (inclusive "Aplicar", que preserva a lista de
  municípios) e Comparativo. A mesma prévia sem falha mostra o caminho normal inalterado.
- Refeita sobre a v1.108.0 (contagens separadas): a Visão geral do IBGE PPM com 2 municípios do
  Pará a caminho, falhada e carregada, inclusive a quantidade de ovos; e a Geografia com as duas
  leituras falhando.

### Notas
- **Pendências achadas no caminho, fora do escopo desta versão:**
  - `geoYearly` (o cubo UF × ano da cesta de produtos) também não tem canal de erro: falhado, deixa
    `geoComboPending` pendente para sempre.
  - Fora de Visão geral, Valor × Volume, Geografia, Perfil do território e Comparativo, as
    perspectivas seguem lendo a série nacional enquanto um recorte sub-UF carrega ou depois que
    falhou.
  - O mosaico de UFs da Visão geral fica com as peças vazias enquanto o recorte carrega.
  - Visão geral com um recorte sub-UF: o card "Composição" mostra a participação nacional por
    produto, e "Linhas" (Seleção ativa) mostra o mesmo número com o recorte a caminho, falhado ou
    carregado. Nenhum dos dois mudou nesta versão.
  - Os CSVs montados sobre `productTS` levam o rótulo do recorte sobre números nacionais (anterior a
    esta versão).
  - Geografia, mapa de calor com 2 municípios em 40 anos: "Não foi possível renderizar este
    gráfico." O Plotly acusa erro de escala de eixo. No leiaute de gráfico curto (até 5 linhas),
    156 px de altura menos as margens (8 + 108) deixam 40 px para o gráfico; com 12 linhas, desenha.
    `charts/Heatmap.jsx` não mudou nesta versão.
  - Perfil do território: "O que 2 municípios selecionados produz" (o verbo não concorda com o
    plural).
  - `BrazilChoropleth.test.jsx` falhou uma vez sob carga numa rodada completa; passou isolado e nas
    rodadas seguintes.

---

## [1.108.0] - 2026-11-18

**Uma contagem só soma o que conta a mesma coisa: o rebanho e os ovos deixam de ser um número só, e
cada medida diz o que conta.** A métrica "Quantidade (cabeças)" do mapa da Geografia lia a família de
contagem inteira, que reduz cabeças, ovos e frutos à mesma unidade de base (`un`). Na PPM, somava o
efetivo dos rebanhos (um estoque: cabeças vivas no fim do ano) com a produção de ovos do ano (um
fluxo) e chamava a soma de cabeças. Mato Grosso, 2025, medido na produção em 18/11: 3,88 bi
"cabeças", das quais 80,4 mi eram cabeças de oito espécies e 3,80 bi eram ovos (98% da soma). No
abacaxi e no coco-da-baía do PAM, que o IBGE conta em frutos, o mapa também dizia "cabeças".

### Corrigido
- **Geografia: uma métrica por coisa contada.** No lugar de "Quantidade (cabeças)", o mapa oferece
  **Efetivo (cabeças)** para o rebanho e **Quantidade (ovos)** ou **Quantidade (frutos)** para a
  produção contada, cada uma com a própria unidade na legenda, no mapa de calor, na soma por região
  e no ranking.
  - Medido numa prévia local contra a produção (só leitura), PPM · Mato Grosso · 2025: a soma por
    região diz 80,4 mi cabeças numa métrica e 3,8 bi ovos na outra. O CSV dos 142 municípios soma
    80.445.350 cabeças e 3.803.208.000 ovos, em colunas separadas.
  - Quando o mapa soma vários produtos, ele diz quantos e por que isso pede cuidado (cabeças de 8
    espécies não se comparam entre si; ovos de galinha e de codorna não se equivalem). E nomeia as
    contagens da cesta que ficaram para outra métrica: "Fora desta leitura: Ovos de codorna, Ovos de
    galinha."
- **Card "Base de dados" da Geografia, com UF selecionada.** Na métrica do efetivo, ranqueia só as
  espécies, pelas cabeças de cada uma; antes os ovos entravam no ranking das espécies sob
  "cabeças". Na métrica de valor, o rebanho, que não tem valor monetário, deixa de sumir sem aviso: é
  nomeado em "Efetivo dos rebanhos", com o motivo e a métrica onde aparece. Um produto sem valor na
  convenção é nomeado em "Sem valor nesta convenção".
- **A legenda e o balão dos mapas da Geografia diziam "R$" em toda métrica.** Os mapas por UF e por
  município recebiam sempre a unidade da moeda, e um mapa de toneladas ou de cabeças saía com "R$".
  Agora recebem a da métrica ativa. Achado no caminho.
- **Os títulos dos cards não repetem a unidade.** Com a escala fixa, "Efetivo (cabeças) · cabeças"
  passa a "Efetivo (cabeças)". Com a escala automática a unidade fica, porque diz a ordem de grandeza
  ("mi cabeças").
- **Visão geral.** O indicador de quantidade contada lê só a produção contada (ovos, frutos), com a
  unidade nomeada. Antes somava a família inteira e, para não somar o rebanho, sumia sempre que a
  cesta tinha uma espécie. Agora aparece ao lado do rebanho, que segue sem indicador próprio (cabeças
  de espécies diferentes não se somam) e remete à perspectiva Rebanho. O mapa por UF de uma cesta sem
  valor desenha um grupo só (o efetivo; sem rebanho, a produção contada) e nomeia o outro.
- **Concentração e desigualdade.** Uma cesta sem valor na convenção calcula a concentração sobre um
  grupo de contagem só e diz qual ("sobre as cabeças", "sobre a quantidade, em ovos"), nomeando o que
  ficou de fora.
- **Comparativo entre territórios.** A métrica "Contagem" vira uma por grupo, com a unidade nomeada
  no eixo ("mi cabeças") e na tabela. Um link antigo com `tm=count` abre a métrica de contagem da
  cesta quando ela tem uma só; com duas, aquele número era a soma das duas, e o link abre em Valor.
- **"UFs cobertas"**, numa cesta sem valor, conta a UF que tem qualquer contagem, sem somar o rebanho
  aos ovos.
- **A faixa da família de unidades dizia que as contagens eram somáveis.** Para uma cesta só de
  contagens, ela afirmava "as quantidades são somáveis". Agora diz que, na contagem, só se somam
  produtos que contam a mesma coisa.
- **Um grupo cujos produtos contam coisas diferentes não é desenhado, e é nomeado.** O servidor separa
  estoque de fluxo, mas não distingue ovos de frutos: dois fluxos que contam coisas diferentes caem
  no mesmo total. Nenhuma tela oferece esse total; a tela diz quais produtos ele junta e o que cada
  um conta. Hoje nenhum banco tem ovos e frutos juntos; a regra existe para que um produto novo não
  reabra o defeito.

### Alterado
- **CSV: uma coluna por coisa contada.** Sai `qtd_contagem_un`, que carregava cabeças mais ovos.
  Entram `efetivo_cabecas` e `qtd_<coisa>` (`qtd_ovos`, `qtd_frutos`), só as que a cesta tem. Vale
  para os arquivos da Visão geral, da Geografia (UF, região e município), da Concentração e do
  Comparativo entre territórios. Um grupo recusado não tem coluna, como não tem mapa.
- **Contrato da API.** As leituras que somam através dos produtos (por UF, UF × ano e município ×
  ano) devolvem dois totais no lugar de `q_count`: `q_count_stock` (o efetivo; só a PPM tem estoque)
  e `q_count_flow` (a produção contada). `overviewTS` deixa de trazer contagem: as telas a montam de
  `productTS`, produto a produto.
  - Cada produto de `products` traz `unit_native`, a unidade como a fonte a publica ("Cabeças", "Mil
    dúzias", "Mil frutos"). É dela que o painel lê o que cada contagem conta.
  - As leituras por produto mantêm `q_count`: um produto tem uma unidade só.
  - Contrato em `docs/frontend_data_contract.md`.

### Testes
- vitest: `countUnits.test.js` lê os quatro arquivos de referência do dbt que tornam uma quantidade
  uma contagem (`unit_family_conversions`, `pam_count_unit_products`, `comex_unit`,
  `comtrade_unit`). Exige que toda unidade de contagem que eles produzem tenha nome, e que nenhum
  nome sobre. Contraprova: trocar `pares` por uma unidade inventada derruba os dois testes.
- vitest: as métricas do mapa (`geoDimensions.test.js`), as do Comparativo (link antigo e a série de
  cada total) e, na Geografia, as notas, o card "Base de dados" nos dois modos e o título que não
  repete "cabeças" (falha sem a correção). Também Visão geral, Concentração, os arquivos CSV e
  `applyFilters` (os dois totais na série nacional, no recorte por UF e no cubo de municípios).
- pytest: o SQL dos dois totais com e sem `measure_kind`, os leitores que pedem a separação e o
  serializador (`_count_totals`, `unit_native`, `overviewTS` sem contagem).

### Notas
- **Pendências achadas no caminho, fora do escopo desta versão:**
  - As perspectivas por produto (Perfil do produto, Rebanho) ainda escrevem a unidade de contagem da
    convenção (`un`, `cab`) no lugar do que o produto conta, e o CSV por produto diz `un` na coluna
    `unidade`. Um produto conta uma coisa só, então nenhum número soma coisas diferentes: falta só o
    nome.
  - COMTRADE: quatro códigos (080119, 080520, 440311, 440399) têm algumas linhas em "Número de
    itens" e as demais em outra unidade. A lista de produtos escolhe a família e a unidade de cada
    código com `any_value`, uma independente da outra. Se sair família de contagem com unidade que
    não é de contagem, a contagem é recusada como "unidade não identificada" (nunca rotulada
    errado), mas a escolha não é determinística.

---

## [1.107.3] - 2026-11-18

Documenta o que o #567 ensinou e como o #575 foi validado. Nada muda no painel, nos dados ou nas
imagens publicadas (sem tag, pela política de release).

### Alterado
- **`CLAUDE.md`, seção "Dependências"**: um PR de grupo do Dependabot pode **descer** pacotes sob
  um título de "Bump". O #567 rebaixava o `dbt-bigquery` 1.12.1 → 1.11.1 para encaixar o alvo
  `tenacity` 9.2.1. O texto registra o piso da v1.107.2, manda ler o diff do lock nos dois
  sentidos e diz como achar a causa de uma descida.
- **`docs/testing.md`**:
  - a receita de validação do adaptador cita o #575 com os custos medidos (build de dev de
    21,8 GiB; comparação de 41 tabelas, 27,1 GiB) e manda deixar de fora o
    `serving_quality_history`, que só acumula;
  - seção nova para ler o lock de um PR de grupo: o que desce, entra ou sai, e como reproduzir a
    causa com `uv lock` numa cópia descartável do projeto;
  - seção nova para validar bibliotecas de execução (`google-cloud-*`, `pandas`, `pyarrow`): a
    mesma sonda rodada nos dois locks, e o que ela não cobre (o envio ao GCS).

---

## [1.107.2] - 2026-11-18

Substitui o PR agrupado de Python do Dependabot (#567), que **rebaixava** o adaptador do BigQuery e
o cliente do Cloud Storage sob um título de atualização. Entram 16 dos 17 alvos dele, resolvidos pelo
`uv` a partir do `main`, e o lock só sobe: 21 pacotes, nenhum para baixo, nenhum entrando ou saindo.
Fica de fora o `tenacity` 9.2.1, o alvo que obrigava a descida.

### Por que não o #567
- O lock do #567 trocava `dbt-bigquery` 1.12.1 → **1.11.1** e `google-cloud-storage` 3.1.1 →
  **2.19.0** (uma versão principal abaixo), arrastando `google-cloud-aiplatform` 1.153 → 1.115,
  `google-genai` 2.3 → 1.20 e `websockets` 16 → 15; ainda acrescentava o `shapely` e tirava o
  `distro` e o `sniffio`. O título dizia "Bump"; a tabela do PR mostrava o adaptador descendo, mas
  anunciava o `google-cloud-storage` 3.17.1.
- **A causa é o alvo `tenacity` 9.2.1.** O `dbt-bigquery` 1.12 exige `google-cloud-aiplatform>=1.148`,
  que exige `google-genai>=1.66`, e o `google-genai` 2.3 limita `tenacity<9.2.0`. Para dar o 9.2.1, o
  resolvedor desceu o `google-genai` para 1.20 e o `google-cloud-aiplatform` para 1.115, e com eles o
  adaptador para 1.11.1, que limita o `google-cloud-storage` abaixo de 3.
- Medido: uma cópia do projeto que só acrescenta `tenacity>=9.2.1` reproduz o lock do #567 pacote a
  pacote; com o piso abaixo, a mesma exigência não tem solução, e o `uv` aponta essa cadeia. O
  `tenacity` fica no 9.1.4 até um `google-genai` estável aceitar o 9.2.

### Alterado
- dbt: `dbt-core` 1.12.5 → 1.12.7, `dbt-bigquery` 1.12.1 → 1.12.4, `dbt-adapters` 1.24.5 → 1.24.6.
- Google e dados: `google-cloud-bigquery` 3.45.2 → 3.47.0, `google-cloud-storage` 3.1.1 → 3.17.1,
  `google-auth` 2.58.0 → 2.62.2, `pandas` 3.0.6 → 3.1.1, `pydantic` 2.13.5 → 2.14.3,
  `pydantic-settings` 2.15.0 → 2.16.3, `certifi`, `typer` e `python-dotenv`.
- Ferramentas: `ruff` 0.16.8 → 0.17.5 (nenhum ajuste de código), `sqlfluff` e o templater do dbt
  4.3.0 → 4.5.0, `pytest` 9.1.1 → 9.2.0, `pre-commit` 4.6.2 → 4.7.0.
- **Piso `dbt-bigquery>=1.12`** no `pyproject.toml` (era `>=1.8`). O adaptador escreve o SQL de toda
  materialização, e nada impedia o resolvedor de descê-lo para encaixar outra atualização: com o piso,
  o próximo PR que pedir o `tenacity` 9.2 dá conflito visível em vez de trocar o adaptador calado.

### Validação (antes do merge)
- `ruff` 0.17.5 limpo, `uv lock --check` sem divergência e 2535 testes passando nos dois locks (o
  do `main` e o deste PR), com os mesmos 15 pulados.
- **O adaptador.** Build de dev completo com `dbt-core` 1.12.7 e `dbt-bigquery` 1.12.4, comparado
  com o build de produção que o #551 disparou (18/11, 13:15 UTC, ainda com `dbt-core` 1.12.5 e
  `dbt-bigquery` 1.12.1), sobre o mesmo Bronze, sem nenhuma ingestão entre os dois:
  - 440 nós, sem erro, com os mesmos 2 avisos da produção e as mesmas contagens
    (`assert_pam_area_planted_ge_harvested`, 2 linhas; `assert_unconvertible_quantities_for_curation`, 1);
  - 41 tabelas com as mesmas linhas e os mesmos bytes;
  - conteúdo idêntico em 29;
  - nas 12 restantes, diferença relativa máxima de 2,72 × 10⁻¹⁵, sem nenhuma linha sem par e sem
    nenhum nulo divergente;
  - fora da comparação: `serving_quality_history`, que só acumula e por isso nunca coincide, e duas
    tabelas de Silver que só existem em produção (`comtrade_market_nature` e `ibge_product_codes`,
    restos de seeds aposentados que nenhum build gera);
  - custo: 21,84 GiB no build e 27,08 GiB na comparação.
- **Sonda de execução nos dois locks** (`google-cloud-bigquery` 3.45 → 3.47, `google-cloud-storage`
  3.1 → 3.17, `pandas` 3.0.6 → 3.1.1), com saídas idênticas:
  - 35 respostas da API pelas rotas do próprio app, contra os dados de produção, todas com 200 e o
    mesmo corpo, inclusive o mês-base do valor corrigido (`priceBase`, em 19 delas);
  - a trilha do Bronze bruto do BCB no GCS (câmbio e inflação): lista, metadados, bytes e os tipos
    lidos pelo `pandas`;
  - o Parquet que o `land_raw` escreve, ida e volta (só muda a versão do `pandas` que o próprio
    arquivo registra);
  - a carga de um Bronze de teste pelo `load_dataframe` num dataset de dev (438 linhas, mesmo
    esquema e mesma partição), lida de volta pelo gateway.
- **Não coberto:** o envio de objetos ao GCS (`upload_from_file`, `upload_from_filename` e o
  `patch` dos metadados) só tem os testes com dublês, porque não há bucket fora da produção. O
  primeiro envio real será a próxima ingestão, a de câmbio, diária, às 08:00 UTC; se falhar, o
  `doctor` acusa.
- Avisos novos, nenhum é falha:
  - o pytest 9.2 renomeou `CallSpec2` para `CallSpec`, e o plugin do `anyio` ainda importa o nome
    antigo (190 avisos contra 189; o nome antigo só some no pytest 10);
  - o `google-auth` 2.62 adiou de outubro de 2026 para abril de 2027 a exigência de `grpcio` ≥ 1.83.
    O lock segue no 1.80, e, como registrado na v1.88.5, nada em produção usa gRPC.
- O build de produção não roda no merge: o gatilho de push olha `dbt/**`, o `config.py` e o próprio
  workflow, não o lock. O adaptador novo entra no próximo build de produção: o agendado de quinta,
  19/11, se nenhum merge em `dbt/**` vier antes. O painel e o Job de ingestão, ao contrário, são
  publicados no merge.

---

## [1.107.1] - 2026-11-18

**Um link cujo `?b=` não nomeia um banco do painel abre o banco padrão (IBGE PEVS), em vez de
quebrar a Visão geral.** `/?v=overview&b=comex` derrubava a perspectiva em "Erro ao renderizar a
perspectiva" (`Cannot read properties of undefined (reading 'totalRows')`). `comex` é o código do
MDIC COMEX no catálogo de produtos; o id do banco é `mdic_comex`. Achado de passagem, ao testar o
build do `main` contra a produção com o id digitado errado.

### Corrigido
- **A conferência do `?b=` existia e nunca disparava.** O decodificador do link perguntava
  `!bancoById(id)`, e `bancoById` não falha: para um id que não conhece, devolve o primeiro banco da
  lista. Assim `comex` passava, o painel pedia `/api/source-meta` e `/api/snapshot` do banco "comex"
  (as duas respondem 200, vazias) e a Visão geral quebrava ao procurar a proveniência pelo id. O
  `?v=` logo ao lado, escrito do mesmo jeito, sempre funcionou, porque `viewById` devolve `null` para
  o que não conhece.
  - Agora o `?b=` é conferido por **pertença** (`isSelectableBanco`, em `bancos.js`): passa só um
    banco que o seletor de bancos oferece, e qualquer outro valor abre o PEVS. `bancoById` continua
    devolvendo o primeiro banco, porque as telas dependem disso para desenhar um banco já escolhido
    dentro do painel.
  - Um banco escondido pelo eixo de visibilidade também não entra pelo link, como `bancos.js` já
    prometia.
  - **Conferido no painel com dados de produção** (servidor local, só leitura):
    - `/?v=overview&b=comex` abre a Visão geral do IBGE PEVS (1,4 mi de linhas, 10 produtos, 27 UFs,
      40 anos), e a barra de endereço passa a dizer `b=ibge_pevs`.
    - Nenhuma chamada a `banco=comex` sai do navegador, e o console não tem erro.
    - `b=comtrade` também abre o PEVS, e `b=mdic_comex` continua abrindo o MDIC COMEX.
- **Nenhuma tela gera esse link.** Todo `?b=` que o painel escreve (barra de endereço, Compartilhar,
  Citar painel) sai do estado, e o estado só recebe ids do seletor de bancos. Os códigos `pevs`,
  `pam`, `ppm`, `comex` e `comtrade` existem só no catálogo (Cadastro de produtos), que não monta
  link. O caminho até o defeito era um link escrito à mão.

### Alterado
- **O decodificador de link saiu do `main.jsx` e foi para o `urlState.js`** (`readStateFromURL`), ao
  lado do codificador (`buildUrlState`). O `main.jsx` monta o painel quando é importado, então nada
  nele podia ser testado: a função que transforma um link compartilhado em tela não tinha teste
  próprio. Muda só o lugar: as 117 linhas do corpo são idênticas às de antes.

### Testes
- `deepLinkBanco.test.jsx`, 12 testes, com o registro de bancos, o menu, o decodificador e o
  `MainScreen` reais:
  - os cinco códigos do catálogo, um erro de digitação e um id em maiúsculas abrem o PEVS;
  - os seis bancos do seletor passam como estão, e um `?b=` ausente ou vazio abre o PEVS;
  - um banco escondido não passa;
  - a Visão geral do PEVS é desenhada a partir de `/?v=overview&b=comex`.
  - **Contraprova:** com o decodificador antigo, 10 dos 12 falham, e o de desenho falha com o mesmo
    `TypeError` de produção, na mesma linha (`MainScreen.jsx:423`).

### Avaliado, sem mudança
- **`/api/snapshot` e `/api/source-meta` seguem respondendo 200 vazio a um banco desconhecido.** O
  `docs/frontend_data_contract.md` não trata desse caso, e a resposta atual é contrato testado
  (`test_source_meta_unknown_banco_returns_empty_object`). Passar a 400 mudaria a API sem ganho para
  o painel, que depois desta correção não pede mais banco inexistente.

### Notas
- **Mesmo tipo de falha, em outro parâmetro (não corrigido aqui):** as séries do `?xs=` (Cruzamento
  entre fontes) não são conferidas. `?v=cross_source&xs=comex:exp_value|ibge_pevs:prod_value` pede
  `/api/cross/series?banco=comex` (200, `null`) e desenha uma série sem nome atribuída ao IBGE PEVS.
  Ela não tem medida em ano nenhum, e por isso a base 100 da série verdadeira some ("Não há ano em
  que todas as séries tenham medida…").

---

## [1.107.0] - 2026-11-17

**"O que <lugar> produz", em Perfil do território, só diz "Sem produtos registrados" quando mediu,
e passa a responder para o PAM e a PPM por UF.** O card afirmava a ausência em três situações em que
nada tinha sido medido: com o pedido ainda a caminho (a cada troca de território), com o pedido
falhado e, no PAM e na PPM, para toda UF. O servidor não tinha leitor de produtos por UF para esses
dois bancos, enquanto o nível município, que lê a base analítica, os nomeava.

### Adicionado
- **Composição por UF no PAM e na PPM.** `seam.products_by_uf` passa a ler `serving_pam_annual` e
  `serving_ppm_annual` pela mesma chamada de `gateway.fetch_products_by_uf` que já servia o PEVS: as
  três tabelas pré-agregadas têm o mesmo grão (ano × UF × produto × tabela × família) e as mesmas
  colunas de valor.
  - Medido em 17/11, numa prévia local contra a produção (só leitura), soma de 1974 a 2025 em R$
    sem correção: Mato Grosso no PAM abre com Soja (em grão), R$ 778,8 bi, e Milho (em grão),
    R$ 266,4 bi; na PPM, com Leite e Ovos de galinha (R$ 15 bi e R$ 14 bi, arredondados).
  - O card "Base de dados" da Geografia lê o mesmo produtor e passa a aparecer também para PAM e
    PPM quando há UF selecionada.
- **O rebanho da PPM fica fora das barras, nomeado e com o motivo**: é estoque (nº de cabeças), não
  produção, e não tem valor monetário. Cada linha da resposta diz o que é (`measure_kind`), porque um
  rebanho e um fluxo que a convenção não alcança chegam os dois com valor nulo, e são ausências
  diferentes. A tela pergunta pelo sinalizador da linha, nunca pelo número da tabela.
- **Um produto sem valor na convenção em toda a janela é nomeado** em "Sem valor nesta convenção", em
  vez de virar uma barra vazia. Medido: Mato Grosso, PAM, IPCA, 1974–1979 — os 12 produtos, nenhum
  com valor; o card diz que não há o que desenhar e lista os 12.
- **Contrato da API.** `/api/products-by-uf` e `/api/products-by-municipio` devolvem `available` (se o
  banco tem leitor de produtos naquele grão) e, em cada produto, `measure_kind`. Uma lista vazia com
  `available: false` quer dizer "ninguém mediu"; com `available: true`, "medido, nada registrado". O
  COMTRADE, sem geografia nacional, responde `available: false`.

### Corrigido
- **"Sem produtos registrados" enquanto carregava.** `productsByUf` e `productsByMunicipio` devolviam
  `{ products: [] }` com o pedido a caminho, falhado ou sem leitor — o mesmo formato de "medi e não há
  nada". Agora devolvem estados distintos (`loading`, `loadError`, `unavailable` ou a lista medida),
  e o card diz "Carregando a composição…", mostra a falha dentro dele ou diz que a composição ainda
  não está disponível para aquele banco naquele nível.
  - Visto na prévia: ao trocar de UF, o card fica de 1 a 3 s em "Carregando a composição…", o
    intervalo em que antes afirmava a ausência.
  - No nível município, enquanto a malha do IBGE não chega, não há cidade a perguntar: o card também
    diz que está carregando (o seletor de município já dizia "carregando municípios…").
  - O aviso de falha saiu do topo da tela para dentro do card que ele explica.
- **O aviso "Este banco tem grão geográfico apenas por UF" nunca apareceu.** A tela passava o texto
  como filho de `NotApplicableNote`, que lê um objeto `note`: o componente não desenhava nada, e o
  COMEX não dizia por que não tem nível município. O teste não pegava porque dublava o componente com
  a assinatura errada; agora usa o real.

### Testes
- vitest: os estados dos produtores (inclusive as três tentativas antes do erro) e os do card;
  rebanho e produto sem valor nomeados, em ordem alfabética; o nível município com a malha a caminho.
  O teste da tela passa a usar `NotApplicableNote` e `CollapsingNameList` reais.
- pytest: o leitor por UF do PAM e da PPM nas próprias tabelas pré-agregadas; `measure_kind` pedido
  só onde a coluna existe; `available` por banco e por grão; e um teste que exige leitor de
  composição por UF para todo banco geográfico ativo.

### Notas
- **Pendências achadas no caminho, fora do escopo desta versão:**
  - No nível município, a trajetória e os indicadores dizem "Sem série"/"sem dados" enquanto o cubo
    carrega, e `municipioYearly` não tem canal de erro. `geoMesh` também não: uma malha que falhe
    deixa o seletor em "carregando municípios…" para sempre.
  - Na Geografia, a métrica "Quantidade (cabeças)" da PPM soma ovos (unidades) com rebanho
    (cabeças) no mapa. Em Mato Grosso, 2025: 3,74 bi de ovos de galinha contra 31,6 mi de bovinos. O
    card "Base de dados", que esta versão abre para a PPM, ranqueia ovos entre as espécies sob o
    mesmo rótulo.

---

## [1.106.0] - 2026-11-17

**No Cruzamento entre fontes, cada série da PEVS passa a mostrar só a metade da pesquisa que o
rótulo nomeia.** A série de valor que abre a perspectiva, ao lado do valor exportado do COMEX, se
explicava como "Valor real (IPCA) da extração vegetal", mas somava as duas metades da PEVS: a extração
de floresta nativa (SIDRA 289) e a silvicultura de floresta plantada (SIDRA 291). Em 2024 ela mostrava
R$ 47,67 bi, 7,3× os R$ 6,50 bi da extração. As séries de massa e de volume somavam as duas metades do
mesmo jeito. O defeito foi achado durante a v1.105.0 e ficou de fora dela de propósito.

Agora cada metade tem as suas séries, e a tabela SIDRA é fixada em toda leitura por trás delas. Uma
série da PEVS que não declare a tabela é recusada, nunca completada com um padrão.

### Corrigido
- **As três séries que já existiam (`prod_value`, `prod_mass`, `prod_volume`) leem só a extração
  vegetal (SIDRA 289).** `_pevs_cross_points` chamava os leitores sem tabela, e eles somavam as duas
  metades. Medido em produção em 17/11 (`serving_pevs_annual`, Brasil, 2024):

  | | Extração (289) | Silvicultura (291) | Servido até a v1.105.0 | Servido ÷ extração |
  |---|---|---|---|---|
  | Valor (R$ bi, IPCA) | 6,50 | 41,17 | 47,67 | 7,3× |
  | Massa (mil t) | 787,1 | 6.696,4 | 7.483,4 | 9,5× |
  | Volume (mi m³) | 32,5 | 241,3 | 273,8 | 8,4× |

  - **A soma escondia movimentos opostos.** De 1986 a 2024 o valor da extração caiu 80% (R$ 33,27 bi
    → 6,50 bi) e o da silvicultura cresceu 3,3× (R$ 12,45 bi → 41,17 bi). A soma parecia estável:
    R$ 45,72 bi → 47,67 bi, +4%.
  - **Por UF, a mistura vai de pouco a quase tudo.** Em 2024, no Pará o servido era 1,21× a extração;
    em Minas Gerais, 827× (R$ 9,39 bi contra R$ 11,3 milhões).
- **Os rótulos nomeiam a metade, e a explicação, a floresta e a tabela.** "Valor da produção" vira
  "Valor da extração vegetal"; "Quantidade produzida (massa)" e "(volume)" viram "Massa da extração
  vegetal" e "Volume da extração vegetal". A explicação diz, por exemplo, "Valor real (IPCA) da
  extração vegetal de floresta nativa (SIDRA 289)".
- **A cobertura vai até 2025.** As séries declaravam `years: [1986, 2024]` fixo, e as duas tabelas já
  têm 2025 na base analítica (medido em 17/11). Sozinha, a PEVS agora cobre 1986–2025.

### Adicionado
- **Três séries da silvicultura** (SIDRA 291): "Valor da silvicultura" (`silv_value`, R$ bi, IPCA,
  com o mês-base da v1.105.0), "Massa da silvicultura" (`silv_mass`, mil t) e "Volume da
  silvicultura" (`silv_volume`, mi m³).
- **`product_timeseries` / `fetch_product_timeseries` aceitam `tabela`**, como `production_overview`
  já aceitava. Sem ela, a consulta é idêntica byte a byte à anterior; com ela, a tabela entra na chave
  do cache.
- **Recusa explícita** (`seam_cross._pevs_tabela`): uma métrica da PEVS no cruzamento sem `tabela`
  levanta `ValueError` antes de qualquer leitura. Um padrão teria sido o próprio defeito.
- **`docs/frontend_data_contract.md` §5** passa a listar as seis séries da PEVS, com a regra.

### Testes
- **`tests/test_cross_pevs_tabela_guard.py` (novo, 14 casos).**
  - A varredura chama `cross_series` para cada série da PEVS, no Brasil e numa UF, registra toda
    leitura do gateway e reprova a que não fixa a tabela da métrica.
  - Guardas de instrumento: a varredura precisa enxergar as métricas, e reprova quando o pino é
    removido.
  - As seis métricas são iguais em `bancos.js` e `registries.py`; cada rótulo nomeia a sua metade e
    cada explicação, a sua tabela; toda família tem as duas metades; as tabelas são as da
    configuração.
  - Cada família lê o seu leitor, na sua unidade; uma métrica sem tabela é recusada sem leitura;
    `product_timeseries` só fixa a tabela quando pedida.
- **Contraprova.** Sobre o `main` da v1.105.0, 13 dos 14 casos reprovam. A varredura nomeia as seis
  leituras sem tabela (três séries, no Brasil e na UF), a primeira
  `prod_value → fetch_production_overview(tabela=None)`. O caso que passa é a guarda que confere que a
  varredura enxerga as métricas, e ela tem de passar dos dois lados.
- **`tests/test_webapi_seam.py`.** Os testes de `cross_series` da PEVS conferem a tabela 289, e um
  novo lê a metade plantada (`silv_value`, 291).

### Custo (BigQuery)
Medido em 17/11 por `--dry_run`, que não fatura nada, com o SQL que o gateway monta:
- Cada leitura de uma série da PEVS processa de 0,31 a 0,54 MB, abaixo do piso de 10 MB que o
  BigQuery fatura por consulta. A tabela fixada e o ano a mais (2025) acrescentam juntos ~0,06 MB
  processados por leitura, e nada faturado.
- Mostrar as duas metades custa uma leitura a mais, do mesmo tamanho.

### Prova (produção, 17/11, antes do merge)
- **O `cross_series` deste ramo contra as tabelas de produção** (só leitura, com
  `maximum_bytes_billed`): as seis séries, no Brasil, no Pará e em Minas Gerais, 40 anos cada
  (1986–2025), batem com a soma direta por tabela em `serving_pevs_annual`, com diferença máxima 0.
  As duas séries de valor trazem `priceBase` IPCA de outubro de 2026.
- **Prévia local** (o SPA construído e o servidor lendo produção):
  - os seis chips da PEVS com os rótulos novos, e a legenda "IBGE PEVS · R$ bi · a preços de outubro
    de 2026" nas duas séries de valor;
  - extração, silvicultura e exportação juntas, janela 1997–2024: extração R$ 8,28 bi → 6,50 bi
    (−21%), silvicultura R$ 8,01 bi → 41,2 bi (+414%), exportação US$ 7,49 bi → 67,5 bi;
  - só os dois volumes, janela 1986–2025: extração 173,1 → 31,8 mi m³ (−82%), silvicultura 86,2 →
    244,7 mi m³ (+184%).
- **Verdes:** 2.510 testes Python (cobertura de 99,32%; 100% das linhas novas), 1.578 do frontend,
  Ruff e ESLint.

### Notas
- **A abertura do Cruzamento entre fontes muda.** A seleção padrão segue "valor da PEVS × valor
  exportado do COMEX", mas o lado da PEVS agora é só a extração. Na janela comum, 1997–2024, a curva
  da PEVS quase triplicava (R$ 16,3 bi → 47,7 bi) e agora cai 21%. A silvicultura fica a um clique.
  Se a abertura deve mostrar as duas metades é decisão de produto, não tomada aqui.
- **Links já compartilhados** com `prod_value`, `prod_mass` ou `prod_volume` abrem a extração, com o
  rótulo que diz isso. Os ids ficaram porque os links os carregam e a seleção padrão usa `prod_value`;
  trocá-los quebraria esses links sem consertar número nenhum.
- **Por que duas séries, e não o total com outro rótulo.** O total responde mal a qualquer pergunta: é
  a soma de uma queda de 80% com um crescimento de 3,3× que parece estável, e em 2024 a metade
  plantada vale 6,3× a nativa. As outras perspectivas já tratam a tabela como eixo de primeira classe,
  porque um total que mistura as metades em silêncio é um número errado com rótulo certo. O
  Cruzamento entre fontes era a exceção.
- **Achados, não corrigidos aqui.**
  - As séries do COMEX no cruzamento declaram `years: [1997, 2024]`, e o COMEX tem 2025 completo na
    base analítica. Por isso a seleção padrão ainda termina em 2024.
  - As do COMTRADE divergem entre os dois registros: `registries.py` diz [1989, 2024] (`world_exp`,
    [2022, 2023]) e `bancos.js`, [2000, 2025].
  - O fim fixo da PEVS vai envelhecer de novo quando a PEVS 2026 entrar, por volta de outubro de 2027.
    Derivar o fim dos metadados da fonte, ou verificá-lo no `doctor`, evitaria o próximo corte.

---

## [1.105.0] - 2026-11-17

**O valor corrigido pela inflação passa a dizer a preços de QUE mês está.** Todo `val_real_*` está
a preços de um mês só, o mais recente do índice na última atualização da base analítica, e esse mês
anda a cada atualização que traz um mês novo do índice. A tela dizia "em reais de hoje", sem data: o
build de 17/11 levou a base do IPCA de setembro para outubro de 2026 e todo valor corrigido pelo IPCA
subiu 0,14%, sem que tela, citação ou CSV registrassem. Agora o mês viaja com o dado, do Gold à tela, e
aparece na frase da faixa de convenções, no rótulo do valor, na citação e no CSV: *"a preços de outubro
de 2026"*. **Nenhum número muda**: a aritmética da deflação é a mesma.

A origem foi uma pergunta do mantenedor (17/11): corrigir pela inflação basta para "trazer os valores
ao presente", ou faltaria uma taxa de rentabilidade que compensasse o custo de oportunidade? Para o que
o painel mede, não falta (medição em Notas). Deflacionar troca a unidade de medida, e somar juros
responderia a outra pergunta. O que faltava era dizer QUAL unidade.

### Adicionado
- **Sete colunas DATE com o mês-base em cada Gold.** As cinco tabelas
  (`gold_{pevs,pam,ppm}_production`, `gold_{comex,comtrade}_flows`) as carregam constantes em cada
  linha.
  - `{ipca,igpm,igpdi,cpi,hicp}_base_month`: o mês da leitura mais recente de cada índice.
  - `fx_{usd,eur}_base_date`: o dia de PTAX das colunas cruzadas (`val_real_ipca_usd` e afins).
  - Saem da MESMA linha de `inflation_latest` / `fx_latest` que faz a correção, nos novos macros
    `inflation_latest_cte()` e `fx_latest_cte()` (`macros/annual_deflation_ctes.sql`).
    O `gold_comex_flows` passa a chamá-los e apaga a cópia que mantinha.
  - As seis tabelas pré-agregadas carregam o `max()` de cada uma.
- **O servidor lê o mês no mesmo SELECT que soma o valor.**
  - Quem pede: os oito leitores agrupados (visão geral, cubo por município, produtos por UF e por
    município, sazonalidade, comércio por ano, por parceiro e por rota) e o cubo por UF da cesta
    (`geo-yearly`). Pedem `price_base_month` / `price_base_fx_date` junto da soma.
  - O que volta: `priceBase {column, month, fxDate}`. Dois meses diferentes, ou nenhum, viram
    `null`: o servidor nunca escolhe um.
  - Quando: só depois que a tabela tem as colunas. Quem responde é `fetch_table_columns`, que
    falha fechado.
- **A tela nomeia o mês**, nestes lugares:
  - a frase da faixa de convenções: "Corrigido pela inflação do Brasil (IPCA), a preços de outubro
    de 2026.";
  - o rótulo do valor que vem do servidor: "· a preços de outubro de 2026";
  - a citação detalhada: "BRL · IPCA (a preços de outubro de 2026) · t · m³";
  - a legenda e as dicas do Cruzamento de fontes.

  Nas colunas cruzadas aparece também o dia do câmbio ("ao câmbio de 14/11/2026"). Sem base
  conhecida, a tela diz "a preços do mês mais recente do índice" e nunca adivinha um mês.
- **CSV: coluna final `correcao_monetaria`** em toda exportação com valor. Exemplos: "IPCA · Brasil,
  a preços de outubro de 2026" e "Sem correção pela inflação (valores de cada ano)". O arquivo
  gravava `valor_BRL` igual para o valor nominal e para o corrigido, contra o próprio princípio de
  que o CSV se explica sozinho.
- **Somas de vários anos dizem quais anos somam**: os anos com valor na convenção, lidos das próprias
  linhas, e não a janela pedida.
  - Fluxos: "soma de 1997 a 2026 · 40 de N rotas no diagrama".
  - Parceiros: Capital e Preço médio.
  - Perfil do território: participação, posição e Composição.
- **Aviso de meses diferentes** (`PriceBaseSkewNote`). Cada leitura fica até 10 minutos no cache de
  uma instância, e duas leituras de uma mesma tela podem cair em lados opostos de uma atualização.
  - O aviso nomeia os meses em ordem de data e pede para recarregar a página.
  - Cobre a tela principal, Geografia, Perfil e Comparação de territórios.
  - Uma nota não repete o aviso que outra da mesma tela já dá.
- **Glossário.**
  - Verbete novo: *Mês-base*.
  - *Deflacionar* diz que a correção não é juros nem o valor presente das finanças. Indica também a
    comparação certa com uma aplicação: a taxa média de crescimento anual da série corrigida contra
    o juro real do período.
  - Sete verbetes trocam "de hoje" pelo mês.

### Corrigido
- **"Fluxo total" somava só as 40 rotas desenhadas** e as apresentava como o total. O servidor
  agora soma todas as rotas antes do corte do diagrama (`serialize_flow`: `total`, `routeCount`).
- **"Maior origem" e "Maior destino" tinham o mesmo defeito**, achado na prévia desta versão: cada
  cartão tomava o maior nó do diagrama, que soma só as rotas desenhadas.
  - Medido em 17/11 no COMEX (exportações, US$ · CPI): Mato Grosso aparecia com US$ 292,7 bi, contra
    US$ 373,9 bi somadas todas as 3.063 rotas (−21,7%). No padrão nominal o erro era −19,8%, e no
    COMTRADE (Brasil), −3,5%.
  - A China aparecia com US$ 529,9 bi em Fluxos e US$ 537,3 bi em Parceiros, que já somava tudo.
  - Com um filtro mais estreito, o corte podia coroar o lugar errado.
  - O servidor agora calcula os dois sobre todas as rotas (`topOrigin`, `topDest`). Um lugar sem
    rota com valor fica ausente, nunca um zero medido.
- **Em COMEX/COMTRADE com US$ · CPI, a frase dizia que houve câmbio, e não houve.** A faixa passava
  o objeto do banco e `canonCurrencyFor` esperava o id. `conventionExplain` agora aceita os dois.
- **Documentação desatualizada.** A nota do README dizia que a cadeia do IPCA dispensava a tabela de
  reformas monetárias. Não dispensa: quem converte as reformas, ANTES do índice, é o
  `historical_currency_factors`, e sem ele os valores anteriores a 1994 saem 10⁶–10⁹× grandes
  demais. Também corrigidos: ARCHITECTURE, `docs/gold_data_model.md`, CLAUDE.md, a skill
  `dbt-workflow`, `docs/frontend_data_contract.md` (§3.8 e §8) e `docs/adding_a_data_source.md`.

### Vocabulário editorial
- **Proibidos na tela**: *"valor presente"*; *"(reais|dólares|euros|preços|valores|dinheiro|moeda) de
  hoje"*; *"câmbio de hoje"*.
- **Contraprova.** Sobre o texto da v1.104.5, as três regras reprovam 13 trechos: 10 no glossário, 2
  na frase da faixa e 1 no rótulo do servidor. "Um de hoje", "os de hoje" e "ao presente" passam.
- **A única exceção** é a negativa do verbete *Deflacionar*.
- **O ponto cego.** As frases montadas com a moeda interpolada (`em ${moeda} de hoje`) escapam da
  varredura por construção. Elas ficam a cargo dos testes que varrem a saída real de
  `conventionExplain` e `effective_value_column`, em todo banco × convenção.

### Testes
- **`tests/test_price_base.py` (novo).** Cobre:
  - nenhum mês, dois meses ou datas ausentes não viram base;
  - cada construtor pede a base no SELECT que soma;
  - o gateway só pede depois que a tabela tem as colunas, e um erro ao ler o esquema não fica no
    cache;
  - a paridade dbt ↔ Python das sete colunas (SQL, `_gold.yml`, `_serving.yml`);
  - nenhuma descrição persistida nomeia um mês, porque isso mudaria a impressão digital do build a
    cada dado novo;
  - a lista de modelos, derivada do SQL: um Gold ou tabela pré-agregada nova que emita `val_real_*`
    reprova sem as sete colunas.
- **dbt.** `test_pevs_deflation_and_fx_arithmetic` foi estendido. Entram um teste unitário novo ("a
  base é o último mês de CADA série") e o singular `assert_price_base_single_valued`, que exige uma
  base por tabela pré-agregada e reprova valor corrigido sem base.
- **`tests/test_dbt_jinja_comment_strip.py` (novo).** Nenhuma linha de comentário `--` do projeto
  dbt pode ser seguida por um `{%-` ou `{{-`. É a guarda do defeito que só o build de dev viu (em
  Prova), com a contraprova sobre o texto que falhou.
- **Servidor de Fluxos e Parceiros.** Os cartões somam todas as rotas, não as desenhadas; a
  ausência fica ausente; o período da soma vem dos anos com valor (`test_webapi_serializers.py`).
- **Frontend.** `MonetaryNotes.priceBase.test.jsx` (novo), mais testes de Perfil e Comparação de
  territórios, Cruzamento de fontes, Fluxos, Parceiros, CSV, citação, glossário e produtores.

### Custo (BigQuery)
Medido em 17/11 por `--dry_run`, que não fatura nada, sobre as tabelas de dev construídas com os
dados de produção. O `--dry_run` não desconta o agrupamento físico das tabelas, então cada número
abaixo é um teto.
- **Build: +0,77 GiB por build completo.**
  - As seis tabelas pré-agregadas passam a ler as sete colunas do Gold: +666,7 MB (PEVS 77,5; PAM
    187,6; PPM 202,5; COMEX 28,2, lido duas vezes; COMTRADE 142,8).
  - O teste singular lê mais 160,3 MB.
  - Isso é 2,8% do build de 17/11 (27,38 GiB faturados) e 4,1% do de 19/10 (18,97 GiB), segundo o
    `INFORMATION_SCHEMA.JOBS`.
  - No Gold, zero: as datas já eram lidas pela janela que acha a leitura mais recente.
- **Leituras do painel.** Só pagam quando o valor pedido é corrigido; uma leitura em valor nominal
  não pede a base.
  - Tabela pré-agregada do COMTRADE: +20,4 MB por leitura de todos os anos. O plano previa zero
    para todas as tabelas pré-agregadas, e a medição desmentiu. Nos 30 dias até 17/11 o painel fez
    162 leituras dela, que somaram 10,21 GiB. Se todas tivessem pedido a base, o mês custaria mais
    3,1 GiB.
  - As outras cinco tabelas pré-agregadas: de +0,1 a +1,1 MB, quase sempre dentro do piso de 10 MB
    que o BigQuery fatura por consulta.
  - Cubo por município e produtos por município, que vão direto ao Gold, por leitura de todos os
    anos: PAM 146,6 → 173,4 MB (+18%), PPM 149,4 → 178,4 MB (+19%), PEVS 61,5 → 72,6 MB (+18%).
    Nos mesmos 30 dias o painel não fez nenhuma dessas leituras: a única consulta com `city_code`
    foi a da malha de municípios.
  - Uma coluna cruzada (`?cur=USD&corr=IPCA`, só por link) lê também o dia do câmbio e dobra o
    acréscimo.

### Prova (dev contra produção, 17/11, antes do merge)
- **Build de dev sobre o Silver de produção** (`--defer --favor-state`, com um único
  `--vars '{enable_curation: true, enable_foreign_inflation: true}'`): os cinco Gold, as seis
  tabelas pré-agregadas e os testes deles. Só saíram os dois avisos que a produção já dá
  (`assert_pam_area_planted_ge_harvested`, `assert_unconvertible_quantities_for_curation`).
- **Nenhum número mudou.** Nas 11 tabelas:
  - as colunas são as de produção mais exatamente as sete;
  - o número de linhas é o mesmo (`gold_pam_production` 3.349.171; `gold_comtrade_flows`
    2.550.537);
  - as colunas que não são de ponto flutuante são idênticas linha a linha;
  - as somas por ano das de ponto flutuante concordam até 1,3 × 10⁻¹³ relativo.
- **Na PAM, linha a linha nas 3.349.171 linhas:** `val_yearfx_brl` é idêntico bit a bit. As colunas
  corrigidas diferem no máximo 1,1 × 10⁻¹⁵ relativo, o último bit das médias paralelas do BigQuery,
  o mesmo ruído que a v1.88.4 mediu entre dois builds da mesma versão.
- **A base é uma só por tabela** e igual à leitura mais recente do Silver de produção: índices em
  2026-10-01 e PTAX em 2026-11-16. O teste singular passou contra as tabelas de dev.
- **O build de dev achou um defeito que nenhum teste local tinha visto.** O teste singular falhava
  com "WHERE not supported after FROM query". O `{%- set` logo depois de uma linha de comentário
  apagava a quebra de linha, e a cadeia de `-%}` grudava o `select` dentro do comentário, deixando
  uma consulta que começa no FROM. O `dbt build --empty` o tinha pulado, por uma falha anterior por
  construção, e o CI não roda testes singulares. O primeiro a falhar teria sido o build de produção.
  O mesmo padrão existia, inofensivo por enquanto, em `gold_comtrade_flows.sql`: sem o traço, o
  SQL compilado ganha uma linha em branco e mais nada.
- **Prévia local** (o SPA construído e o servidor lendo produção, com as 11 tabelas de dev no lugar
  das de produção):
  - PAM em R$ · IPCA: a frase da faixa e a dica do chip dizem "a preços de outubro de 2026". O
    rótulo do servidor e o `priceBase` (`2026-10`) também.
  - COMEX em US$ · CPI: "O valor já vem em US$ da fonte, então não passa por câmbio nenhum."
  - A coluna cruzada, pedida pela API: "ao câmbio de 16/11/2026".
  - Fluxos: "soma de 1997 a 2026 · 40 de 3063 rotas no diagrama", com os cartões corrigidos acima.
  - Parceiros e Perfil do território dizem o período da soma. No Perfil de São Paulo na PAM, que
    começa em 1974 mas só tem valor pelo IPCA a partir de 1980, é "soma de 1980 a 2025".
  - A citação detalhada traz "BRL · IPCA (a preços de outubro de 2026)". A última coluna do CSV é
    `correcao_monetaria`, e o ano de 1974 sai vazio no IPCA, não zero.
  - Com a PEVS lendo as tabelas de produção, que ainda não têm as colunas, a tela diz "a preços do
    mês mais recente do índice" e carrega sem erro.
- **Verdes:** 2.495 testes Python, 1.578 do frontend, Ruff, ESLint, `npm run build` e SQLFluff nos
  11 modelos alterados.

### Notas
- **Por que não juros.** Medido em 17/11 com o SGS 4390 (Selic) e 433 (IPCA) e com o
  `serving_pam_annual` de produção.
  - O juro real médio de 1995–2025 foi 7,93% a.a. O máximo foi 26,7% (1998); o mínimo, −5,1% (2021).
  - Capitalizar somaria a 1995 um fator de ×9,13 além do IPCA (×4,09 a 2000; ×1,59 a 2015).
  - Com isso, 1995 viraria o MAIOR ano da PAM (R$ 1,32 tri) e 2025 ficaria 36% abaixo, enquanto a
    soja cresceu ×6,44 em toneladas.
  - Isso responde "quanto o dinheiro de 1995 valeria se tivesse sido aplicado", e não "qual o
    tamanho da produção de 1995".
  - O VBP do MAPA também só deflaciona (pelo IGP-DI) e declara o mês-base.
- **Até o build de produção terminar, o texto é provisório.** Nesse intervalo, e por até 10 minutos
  depois (o cache do esquema), a tela diz "a preços do mês mais recente do índice". O app publicado no
  merge não pede colunas que as tabelas ainda não têm.
- **O que ainda pode discordar.** Dentro de UMA resposta, uma atualização no meio não é detectável,
  porque o snapshot junta várias leituras memorizadas. A diferença é a inflação de um mês. Está
  registrado em `docs/frontend_data_contract.md` §3.8.
- **Looker Studio** verá sete campos novos nas fontes ligadas ao Gold. Atualize os campos da fonte.
- **Achados, não corrigidos aqui.**
  - A série Multi-fonte "Valor real (IPCA) da extração vegetal" (`registries.py:159`,
    `bancos.js:137`) soma as duas metades da PEVS (extração t289 + silvicultura t291), porque
    `_pevs_cross_points` não filtra a tabela.
  - O cartão Composição do Perfil do território diz "Sem produtos registrados para este território"
    em dois casos que não são falta de produto. Um é enquanto a leitura carrega, o que leva alguns
    segundos. O outro é na PAM e na PPM, que não têm leitor por UF: `seam.products_by_uf` só cobre
    PEVS e COMEX, lacuna já declarada no código.

---

## [1.104.5] - 2026-11-17

**O build de produção volta a rodar: todo job de CI passa a usar a imagem fixa `ubuntu-24.04`.** O
GitHub trocou a imagem por trás de `ubuntu-latest`, e o Python 3.12.11 do projeto não existe na
nova. Mudam só workflows e um teste; nenhum número, tela ou imagem servida (sem tag, pela política
de release). O merge desta versão dispara sozinho o build de produção, porque `dbt-build-prod.yml`
está no próprio filtro de caminhos, e esse build leva ao Gold as quatro semanas de Bronze paradas.

### Corrigido
- **Sete builds agendados de produção seguidos falharam**: 26/10, 29/10, 02/11, 05/11, 09/11,
  12/11 e 16/11. Todos morreram cerca de 8 s depois de começar, no passo do Python:
  `The version '3.12.11' with architecture 'x64' was not found for Ubuntu 26.04`.
  - **A causa não está no repositório.** O GitHub moveu `ubuntu-latest` de 24.04 para 26.04 entre
    22/10 15:57 UTC (o último build bem-sucedido, ainda em `ubuntu-24.04`) e 23/10 15:36 UTC (a
    primeira execução em `ubuntu-26.04`), sem nenhum commit aqui.
  - **Por que isso derruba o Python.** O `actions/setup-python` publica o CPython compilado para
    cada versão do Ubuntu e não recompila versões antigas para uma nova. No manifesto dele, o
    3.12.11 existe só para 22.04 e 24.04; no 26.04 as versões começam no 3.12.13.
  - **A mesma causa** derrubou o `dbt source freshness` todos os dias desde 23/10 e os três jobs
    Python de todo PR aberto ou atualizado desde então. O job de frontend, só Node, passava.
  - **Efeito, medido em 17/11** (consultas só de leitura): Silver, Gold e as tabelas pré-agregadas
    pararam no build de 22/10 16:00 UTC. A inflação parou em 2026-09 nas cinco séries e o câmbio em
    21/10, enquanto a ingestão seguiu gravando no Bronze. Por quatro semanas, o painel mostrou os
    dados de 22/10.
- **A correção.** Os 13 jobs dos 9 workflows rodam em `ubuntu-24.04`, a imagem do último build
  bem-sucedido. Os 7 passos `setup-python` leem a versão de `.python-version` em vez de repetir
  `"3.12.11"`: é o mesmo arquivo que o pyenv e o uv já leem, como o `.nvmrc` para o Node.
  - **Fixar a imagem, e não trocar o Python:** a imagem era a única entrada do build de produção
    que mudava sem passar por um PR, e por isso nenhum CI de PR podia pegar a quebra. Fixada, uma
    imagem nova chega por PR, e o CI desse PR prova a troca.
  - **Os jobs sem Python também foram fixados.** Os deploys do webapi e do Job de ingestão rodam a
    cada bump de versão e nunca rodaram no 26.04; no 24.04 rodaram 8 vezes com sucesso em 22/10.
    E uma imagem só se migra de uma vez.
  - **Instalar o 3.12.11 pelo uv** também resolveria, mas trocaria a origem do interpretador
    justamente no build de produção, que o CI de PR não executa.

### Testes
- `tests/test_workflow_runner_pin.py` falha se um job usar uma imagem `*-latest`, se os jobs usarem
  imagens diferentes ou se um `setup-python` trouxer versão própria. Contraprova: sobre os workflows
  de antes desta versão, ele falha nomeando os 13 jobs e os 7 passos.

### Notas
- **Para sair do 24.04** (o GitHub um dia aposenta a imagem): mova todos os jobs juntos, de
  preferência com a troca de Python. O 26.04 tem `setup-python` a partir do 3.12.13 e do 3.13.13,
  e o Python 3.12 sai de suporte em 10/2028.
- **Nada avisou.** O único aviso de cada falha foi a notificação padrão do GitHub, que em três
  semanas não levou a nenhuma ação. Um alerta por e-mail, fora do GitHub, vem numa versão separada.

---

## [1.104.4] - 2026-10-22

**O aviso `quality-drift` do `doctor` de hoje, explicado build a build.** Só documentação; nenhum
número, tela ou comportamento muda (sem tag, pela política de release). O aviso lista 10 mudanças nas
marcas de qualidade em quatro builds de produção de 21 e 22/10 e pede que, se foram intencionais, o
CHANGELOG diga. Foram: todas vêm de três versões deste intervalo. Cada uma foi medida contra
`serving_quality_history` e o Gold de hoje, com consultas só de leitura (~320 MB no total).

### Registrado
- **21/10 00:51: banana convertida (v1.99.0, build disparado do ramo antes do merge).**
  - PAM `PROBLEMATIC_VALUE` 5 → 27, sem nenhuma linha nova.
  - A entrada 1.99.0 já previa isso, e as diferenças batem exatamente com as transições que ela
    listou: `PROBLEMATIC_VALUE` +22; `OUTLIER_QUANTITY` −455 (+139 − 594); `OK` +2.355
    (+8.094 − 6.333 + 594).
- **21/10 01:11: laranja, limão e tangerina entram na PAM (v1.99.0, mesmo ramo).**
  - +771.882 linhas (257.294 por produto), exatamente as dos três citros no Gold de hoje.
  - O detector compara cada linha com a mediana do **próprio** produto, então os que já estavam não
    são afetados; as diferenças por marca somam exatamente as linhas novas. Os avisos são de
    proporção.
  - `OK` 40,9% → 37,1% e `UNSCORED` 58,9% → 62,4% das linhas: 72,6% das linhas novas não têm base
    para avaliar, contra 58,0% no resto da PAM. Não é defeito.
  - `OUTLIER_QUANTITY` 1.103 → 5.283 e `OUTLIER_VALUE` 6,0% → 9,1% do valor. `OUTLIER_VALUE` é
    magnitude alta com preço coerente, e é onde está a maior parte do valor dos citros: laranja
    65,0%, limão 62,2%, tangerina 44,7%. É a concentração da produção: na laranja, 84,6% desse valor
    está em municípios de SP.
- **21/10 14:51: NCM de fruta e de suco de laranja no COMEX (v1.100.0, build disparado do ramo).**
  - +105.110 linhas, iguais marca por marca às dessas NCM no Gold de hoje.
  - `UNSCORED` 61,8% → 66,0% e `OK` 37,5% → 33,0%: 81,4% das linhas novas não são avaliadas, e
    85.505 das 85.506 estão abaixo de US$ 100 mil. São fluxos mensais pequenos, sob o piso de
    materialidade.
- **22/10 00:26: valor anual corrigido pela média dos índices (v1.103.0, merge em `main`).**
  - PAM `PROBLEMATIC_VALUE` 28 → 6: as 22 linhas que a entrada 1.103.0 previu.
  - PEVS `OUTLIER_VALUE` 21,3% → 26,3% e `OK` 77,7% → 72,7% **do valor**, com `OUTLIER_VALUE` indo
    de 1.383 para 1.379 linhas. Quase nada mudou de marca; o que mudou foi o **peso** das linhas.
  - A regra nova eleva os valores corrigidos até 1994 (IGP-DI, média ÷ dezembro: 0,29 em 1989, 0,31
    em 1993). 73% do valor `OUTLIER_VALUE` do PEVS está nesses anos, contra 23,5% do valor `OK`.
  - Contraprova: com as marcas de hoje e o peso da regra de dezembro, `OUTLIER_VALUE` volta a 19,9%.
    A mudança de peso responde por +6,4 p.p., e as linhas que trocaram de marca por −1,4 p.p. (a
    v1.103.0 já avisava que 1989 ganharia `OUTLIER_*`). A reconstrução é aproximada: uma marca com 87
    linhas nos dois builds sai 0,129%, contra os 0,133% registrados.

### Observado
- O `doctor` mostra 8 das 10 linhas e corta o resto em "+2 more". As duas cortadas são as do PEVS,
  a maior mudança em **valor**.
- O aviso sai da janela de 14 dias em **2026-11-05**, com a mudança de 22/10 00:26. Uma mudança nova
  antes disso aparece junto destas; as que esta entrada explica são as dez acima.

---

## [1.104.3] - 2026-10-22

**`embrapa ingest comtrade` passa a gravar o heartbeat de cada execução.** É o achado que a 1.104.2
registrou sem corrigir: o gatilho mensal rodou em 2026-10-15 de ponta a ponta (432 blocos, `exit(0)`)
e o doctor seguiu dizendo "nunca rodou: comtrade (55d observando)". Muda o Job de ingestão (com tag,
pela política de release); nenhum número, tela ou tabela do Gold muda.

### Corrigido
- **`ingest comtrade` passava só por `chunked_run`, que não grava heartbeat.** Toda outra ingestão
  agendada passa por `_tracked_run`. O gatilho mensal roda o comando sozinho, fora do `ingest all`, e
  por isso nada registrava que ele tinha rodado.
  - `_tracked_chunked_run` (`cli.py`) é o `chunked_run` mais uma linha na tabela. Um comando em
    blocos não levanta exceção quando um bloco falha: conta o resultado e escolhe o código de saída
    depois. Por isso "nada escapou" não basta: a execução é `ok` só quando nada escapou **e** nenhum
    bloco falhou.
  - Qualquer outro caso é `failed`, com a contagem de blocos no `detail` (`1/2 chunk(s) ok, 1
    failed (...); first: <bloco> — <erro>`). É o mesmo veredito do `_tracked_run` no `ingest all`.

### Decidido
- **Parada por cota é `failed`, não `ok` parcial.** A parada sai com 0, então o alerta do Cloud
  Monitoring não dispara, e o heartbeat é o único lugar onde ela aparece.
  - O doctor mede a janela do COMTRADE (31 + 3 = 34 dias) a partir do último `ok`. Com `ok` na parada
    por cota, uma execução que para antes do fim todo mês ficaria verde para sempre: é o caso que a
    docstring do check já descreve, de três camadas que delegam a pergunta uma para a outra.
  - Uma parada isolada aparece como "roda mas não conclui" quando o último `ok` sai da janela. Isso
    é verdade: os blocos não arquivados esperam a próxima execução.
  - O `detail` traz a mensagem da cota e quanto foi feito: `quota exhausted (...) — re-run to resume
    (1/2 chunk(s) ok)`.
- **A cadência mensal não alarma entre execuções.** O gatilho dispara no dia 15 (`0 4 15 * *`, BRT).
  O maior intervalo entre dois dias 15 é de 31 dias, e a execução dura no máximo o timeout da tarefa,
  6 h (`21600s` em `schedule_comtrade.sh`). Entre dois heartbeats `ok` passam, no máximo, ~31,25
  dias, contra os 34 da janela.

### Verificado, sem mudança
- **PAM, PPM e câmbio** (`ibge-pam`, `ibge-ppm`, `bcb-currency`, cada um com gatilho próprio) já
  passavam por `_tracked_run` com o nome certo.
- **`ibge-batch`** não tem gatilho, é ferramenta de carga histórica do operador.
- **`reconcile`**: a fase completa grava heartbeat por fonte. A fase do IBGE PEVS usa
  `_ibge_batch_ingest` e não grava a linha `ibge`, mas a rodada semanal grava, então o doctor não vê
  diferença. O gatilho do reconcile está pausado desde 2026-09-25.
- **`ingest comex`** sozinho também não grava heartbeat, mas nenhum gatilho o roda sozinho: o COMEX
  vem do `ingest all`, que grava. Ficou como está.

### Testes
- **Quatro testes novos em `tests/test_cli.py`**, que capturam a linha no cliente do BigQuery (o
  `ingestion_heartbeat.record` real roda): execução completa → `ok`; bloco com falha → `failed` e
  saída 1; parada por cota → `failed` e saída **0**; erro fora dos blocos → `failed` e a exceção
  propagada.
- **Um teste estrutural** em `tests/test_ingest_cadence_matches_schedulers.py`: todo comando que um
  gatilho roda sozinho grava o heartbeat **com o próprio nome**, porque o doctor busca a linha por
  `IngestSpec.name`. Os comandos são lidos dos `"args":["…"]` dos `schedule*.sh`, então um gatilho
  novo entra no teste no dia em que o script é escrito.
- **Contraprova:** com o `cli.py` da 1.104.2, os cinco falham. Com a mudança, passam.
- **Execução local a seco** (clientes falsos, nada sai da máquina), linha que o código grava:
  `{"source": "comtrade", "outcome": "ok", "duration_s": 0.03, "detail": null}`; na parada por cota,
  `{"source": "comtrade", "outcome": "failed", "detail": "quota exhausted (HTTP 403: Out of call
  volume quota) — re-run to resume (1/2 chunk(s) ok)"}`.

### O que esperar em produção
- O Job de ingestão é reimplantado sozinho no merge (`ingestion-job-deploy.yml`). Até a próxima
  execução, o doctor segue dizendo "nunca rodou: comtrade". A primeira linha chega com o gatilho de
  **2026-11-15**.
- Essa execução é a que refaz os anos fechados para os 11 códigos de fruta (escopo ampliado na
  v1.100.0, ver 1.104.2). Ela planeja 432 blocos. O backfill de 2026-08-18 recebeu 403 de cota depois
  de 508 blocos, então deve caber, mas isso não está garantido. Se a cota acabar antes, o heartbeat
  sai `failed` com "quota exhausted" e a contagem. Uma execução manual do Job com
  `--args=comtrade` no dia seguinte conclui o que faltou e grava o `ok`.

---

## [1.104.2] - 2026-10-22

**Revisão de tudo o que entrou de 1.99.0 a 1.104.1.** Lidos os 80 arquivos do intervalo, o painel
aberto com dados de produção e o `embrapa doctor` rodado. Um defeito de tela, dois textos
desatualizados e uma expectativa que eu tinha dado sem data.

### Corrigido
- **O aviso "valores corrigidos de anos até 1994 são indicativos" (v1.103.0) não aparecia na tela
  padrão.** A nota recebia `filters.startDate`, que fica vazio enquanto ninguém mexe no filtro de
  período, e tratava o vazio como "não se sabe". Mas vazio quer dizer "a cobertura inteira": é assim
  que o painel abre, e é assim que `windowValueGap` já o lia. Quem abria a PAM e escolhia IGP-DI via
  a série corrigida de 1974 a 2025 sem aviso nenhum, que é justamente o caso para o qual a nota
  existe. O aviso só aparecia depois de alguém mexer no filtro de período.
  - Agora o `MainScreen` passa o **primeiro ano da série filtrada**. Isso acerta também o caso
    oposto: um filtro que começa em 1974 sobre um produto com dado só de 2001 em diante não mostra
    ano nenhum até 1994, e o aviso não aparece.
  - Três testes novos. Contraprova: com a montagem antiga, os três falham.
  - **Conferido no painel com dados de produção** (servidor local, só leitura):
    - PAM, IGP-DI, sem `sd` na URL, série de 1974 a 2025: o aviso aparece.
    - PAM em Nominal: não aparece.
    - COMEX em IGP-DI, série de 1997 em diante: não aparece.
    - Nenhum erro no console.
- **`CLAUDE.md`, sobre ampliar o escopo do COMEX:** ainda dizia que o servidor do MDIC estava fora do
  ar e que dois códigos aposentados esperavam o "texto oficial pendente". Desde a v1.101.0 os
  arquivos estão em `balanca.mdic.gov.br`, os **quatro** códigos têm o texto oficial e
  `assert_trade_descriptions_are_official` não devolve nada. O runbook já estava certo.
- **"R$ · IPCA é a convenção com que o painel abre":** deixou de ser verdade na v1.88.0, quando o
  painel passou a abrir em Nominal, e eu repeti a frase nos textos que editei na v1.103.0.
  - Arquivos corrigidos: `serving/sql.py`, `webapi/seam.py`, `contracts.js`,
    `docs/frontend_data_contract.md`, e comentários do `MainScreen` e do `MonetaryNotes`.
  - Agora dizem que o IPCA é o primeiro índice oferecido para R$.
  - No mesmo `CLAUDE.md`, "os 13 frutos ainda não convertidos" passou a ser "fora do catálogo":
    desde a v1.102.0 os 17 estão na seed.

### Verificado na revisão, sem mudança de código
- **Correção pela inflação (v1.103.0):**
  - Nenhum resto da regra de dezembro (`year_end`) no projeto.
  - Os quatro modelos do Gold usam o macro único.
  - As colunas do Gold não mudaram de nome.
- **Conversão de unidades da PAM:**
  - A produtividade usa `qty_native`: toneladas para os frutos convertidos e mil frutos para os
    contados.
  - Por isso "frutos/ha" e "mil frutos" saem com a conta certa (mil frutos × 1000 ÷ ha).
- **COMEX:**
  - O certificado de `balanca.mdic.gov.br` verifica com o bundle do repositório.
  - O folha atual vence hoje às 19:17 UTC.
  - A conferência agendada roda às 20:00 UTC, depois do vencimento.
- **Frutas do COMTRADE: a data em que chegam ao painel.** Os 11 códigos de fruta do COMTRADE ainda
  não têm linha no Gold, e o doctor avisa ("Catalog → Gold arrival").
  - A última execução do gatilho mensal (2026-10-15) é anterior à v1.100.0, que ampliou o escopo.
  - O próximo gatilho é **2026-11-15**, seguido de um build.
  - Ele refaz os anos fechados só para os códigos novos (`_codes_added_since`), dentro da cota da
    API. Antes eu tinha dito que isso se resolvia sozinho, sem dar data.
- **Encontrado e anterior a esta sessão (não corrigido aqui):** `embrapa ingest comtrade` não grava
  heartbeat. Ele usa `chunked_run`, não `_tracked_run`. Por isso o doctor diz "comtrade nunca rodou
  (55d observando)", mas a execução de 2026-10-15 rodou de ponta a ponta (432 blocos, `exit(0)`).
- **Falhas externas no doctor de hoje:**
  - **IBGE `servicodados`:** tempo esgotado nas quatro sondas. A API `apisidra` respondeu no mesmo
    momento.
  - **BCB:** tempo esgotado na rodada semanal de 2026-10-19, por isso `bcb-inflation` não concluiu.
  - **COMEX:** a mesma rodada de 2026-10-19 falhou pelo certificado expirado do host antigo, que a
    v1.101.0 trocou dois dias depois.
  - A rodada de 2026-10-26 é a que confirma `bcb-inflation` e COMEX.

---

## [1.104.1] - 2026-10-22

**Correção de uma contagem na entrada 1.104.0 deste arquivo.** Só documentação; nenhum número, tela ou
comportamento muda (sem tag, pela política de release).

### Corrigido
- A entrada 1.104.0 dizia "**44 testes** (`tests/test_discover_series_check.py`)", atribuindo ao arquivo
  da ferramenta a soma de dois. Contados com `pytest`: **37** em `tests/test_discover_series_check.py` e
  **7** em `tests/test_sidra_unit_universe.py`, **44 no total** (o "44 testes novos" do corpo do PR #546
  estava certo; a atribuição no CHANGELOG, não). A linha da 1.104.0 foi corrigida no lugar, por ser
  uma contagem, e não uma decisão registrada.

---

## [1.104.0] - 2026-10-22

**Proteções contra o que o item D da auditoria `unidades_e_deflacao_audit_2026-10-21.md` achou.** O item
D descrevia, à mão e depois do fato, problemas que uma leitura curta da série nacional mostra antes de
cadastrar. Esta versão transforma essa leitura em ferramenta (antes de cadastrar), em teste de build
(depois de ingerir) e em medição do universo de unidades do SIDRA. **Nenhum número publicado muda**: a
seed ganha duas linhas que só valem para um produto que ainda não está no catálogo, e o teste novo é um
aviso (`warn`) que não derruba o build.

### Adicionado
- **`embrapa discover ibge-series-check`** (`--table-id`, `--codes`, `--all`; sai com 1 se algum produto
  tem achado). Lê no SIDRA a série **nacional** de quantidade dos candidatos, nas cinco tabelas do IBGE
  (5457, 289, 291, 74, 3939), e relata: **mudança de nível persistente** (a mediana dos 3 anos de um ano
  em diante a ≥ 3× ou ≤ 1/3 da dos 3 anteriores — uma troca de unidade ou de método deixa um nível novo
  que fica; uma oscilação de **um** ano nunca move a mediana de três), unidade sem linha em
  `unit_family_conversions`, `*` no nome fora de `pam_count_unit_products`, categoria de um ano só,
  buraco dentro da série, rótulo de unidade que muda. Um fruto já coberto por `pam_fruit_unit_eras` tem
  o degrau de 2001 relatado como *explicado*, não como achado. A unidade só é lida das células **com
  valor**: o SIDRA devolve `MN` preenchido em células `...` e vazio em outras, e nenhum dos dois diz
  nada sobre a unidade.
- **`assert_ibge_production_no_persistent_level_shift`** (`warn`): a mesma regra em SQL sobre
  `serving_{pam,pevs,ppm}_annual`, **depois** da conversão de unidade, para o que já foi ingerido. Uma
  linha por mudança (um degrau no ano Y marca as janelas de Y−1, Y e Y+1; elas são uma só).
- **`tests/test_sidra_unit_universe.py`** + **`mil árvores`** (e a grafia sem acento) em
  `unit_family_conversions`: a varredura do universo do SIDRA achou **uma** unidade de quantidade sem
  conversão, `Mil árvores` (PEVS `3449`, pinheiro-brasileiro abatido), que cairia em `desconhecida` com
  `qty_base` nulo, achado só **depois** de a quantidade entrar no Gold. Os 7 rótulos de unidade das 5
  tabelas ficam fixados.
- **37 testes** em `tests/test_discover_series_check.py` (a regra, cada achado, o pedido ao SIDRA, a
  paridade dos ids com `config.py` e a paridade dos números com o arquivo SQL) **e 7** em
  `tests/test_sidra_unit_universe.py`: 44 novos no total.

### Medido (2026-10-22), não suposto
- **Python e SQL dão o mesmo resultado**: 109 mudanças em cada, nas **193 séries nacionais reais**
  (6.457 pontos) das cinco tabelas, alimentando o SQL compilado com as séries brutas do SIDRA no lugar
  da CTE `annual`.
- **Contraprova sintética** (9 séries): degrau ×5 e queda ×0,25 saem no ano certo; uma oscilação de um
  ano, ruído de ±30%, um buraco no degrau e 2,9× **não** saem; 3,1× sai; dois degraus dão duas linhas.
- **Calibração**: nos 38 produtos que as tabelas pré-agregadas de produção têm (PAM 14, PEVS 10, PPM 14)
  o teste dá **0 linhas a 3×** e 13 a 2× (variações reais: castanha de caju, madeira nativa, rebanhos,
  leite, razões 2,0–2,6). 3× é o primeiro fator sem alarme falso no que está em produção.
- **O que continua sem pegar**, dito no teste e na auditoria: abacate (×0,45), manga (×0,36), melão
  (×1,5) e mamão (×0,88) ficam dentro da banda de 3×; a proteção deles continua sendo a **lista do
  IBGE** em `pam_fruit_unit_eras`. O marmelo (×0,25), que o teste de degrau de 4× deixa passar por
  3,97×, este pega. Um episódio de **dois** anos aparece como um par subida/descida.

### Documentação
- Runbook (§ Adding a PAM product), `CLAUDE.md`, `README.md`, skill `ingest-data` e `.env.example`
  passam a mandar rodar o comando **antes** de cadastrar. A auditoria ganha a seção "As proteções contra
  o que D achou", com a tabela do que cada camada mede e os limites.

---

## [1.103.2] - 2026-10-22

**Correção de duas afirmações do item D da auditoria `unidades_e_deflacao_audit_2026-10-21.md`**, achadas ao
reconferir cada candidato do PEVS no SIDRA. Só documentação; nenhum número, tela ou comportamento muda
(sem tag, pela política de release).

### Corrigido
- **"Séries sem rótulo de unidade" (`83410`–`83418`) não era um problema de unidade.** O rótulo vem vazio
  só nas células `...` (sem dado) de 2018 a 2024; em 2025, primeiro ano dessas nove categorias novas
  (baru, buriti, cajá, cupuaçu, juçara, macaúba, pupunha, tucumã, andiroba), a unidade é **toneladas**.
  O que vale saber antes de cadastrar é que a série tem **um ano**. O `Em aberto` do 1.101.0 repete a
  versão errada e fica como estava, por ser registro histórico.
- **O "nó de pinho" (`3448`) não é um degrau de ×3,5 em 1996:** é uma série errática (350 mil m³ em 1996,
  20 mil em 1997, 499 mil em 1999), o que não é troca de unidade.
- Detalhados também o `3449` (`Mil árvores`: a seed só tem `milheiro`; cairia em `desconhecida` com
  `qty_base` nulo, e o conserto é uma linha) e o `3462` (eucalipto folha, nível persistente em 1996).

---

## [1.103.1] - 2026-10-22

**Limpeza do que as v1.101–1.103 deixaram para trás.** Só documentação e um comentário de tipo; nenhum
número, tela ou comportamento muda (sem tag, pela política de release).

### Corrigido
- **`docs/adding_a_data_source.md` ensinava a copiar um CTE `inflation_year_end`** que não existe mais
  (desde a v1.103.0 a deflação anual é a macro `annual_deflation_ctes()`, com o índice **médio** do ano;
  o guia já estava defasado desde que a macro substituiu as cópias). O trecho agora mostra a macro e
  diz que a fonte mensal usa o índice do próprio mês.
- **`docs/frontend_data_contract.md`** ainda dizia "IGP-M to 1989" numa segunda passagem (a edição da
  v1.103.0 só trocou a da seção 3.7): agora 1990.
- **`docs/gold_data_model.md`** descrevia as colunas `val_real_*` sem dizer qual índice do ano usam.
- **`docs/looker_studio_setup.md` ganhou o aviso de que os `val_real_*` mudaram na v1.103.0**: um
  relatório do Looker Studio já existente passa a mostrar valores novos sem nenhuma mudança de esquema,
  e o Looker **não tem** o aviso de "anos até 1994 são indicativos" do painel, então o relatório precisa
  carregar o seu.
- **`frontend/src/ui/contracts.js`**: a frase "índice de fim de ano" do `valueGap` e o typedef de
  produtividade, que não citava `prodUnit` nem a unidade `frutos/ha` das culturas contadas (v1.100.0).
- O bloco de status da auditoria `unidades_e_deflacao_audit_2026-10-21.md` ainda dizia que o item C
  estava aberto e "vivo".

### Registrado, não corrigido
- **15 entradas ativas do catálogo estão sem nível de industrialização** (COMEX: bambu ×2, castanha-de-
  caju ×2, coco ×3; COMTRADE: bambu ×2; PAM: açaí, banana, café, castanha-de-caju, coco, soja). Nenhuma
  veio das v1.99–1.103; cinco estão em grupos de fruta que essas versões tocaram.

---

## [1.103.0] - 2026-10-21

**O valor anual passa a ser corrigido pela MÉDIA dos doze índices do ano, não pelo de dezembro, e o
painel avisa que o valor corrigido de anos até 1994 é indicativo.** Muda número publicado: todo
`val_real_*` de PAM, PEVS, PPM e COMTRADE. Medição completa em
`docs/audits/deflacao_indice_medio_2026-10-21.md`.

### Alterado (muda número publicado)
- **Regra única e fixa**, em um só lugar (`macros/annual_deflation_ctes.sql`, CTE `inflation_year_avg`,
  colunas `*_year_avg`; antes `*_year_end`): o deflator de um ano é a **média** dos seus índices
  mensais. Um valor anual é um fluxo acumulado ao longo do ano, e com volume real uniforme o valor
  real é `soma ÷ média do índice`. Vale para as **cinco** séries (IPCA, IGP-M, IGP-DI, CPI-U, HICP):
  uma frase só para enunciar e defender, e os estrangeiros mexem no máximo 3,2%. O COMEX é mensal e
  continua usando o índice do **próprio mês**.
- **Só deflaciona ano com os doze meses do índice**, exceto o último ano da série (aberto: média dos
  meses presentes). Por isso o **IGP-M passa a começar em 1990**: a série começa em 1989-06, e o
  primeiro ano, parcial, deixa de receber valor (**−351 linhas na PAM, −233 no PEVS, −162 no PPM**).
  A lacuna aparece na tela sozinha, porque o `valueGap` é medido nos dados.
- **Quanto muda**: o valor corrigido de IBGE antes de 1995 sobe ×1,15 a ×3,5 (dezembro ÷ média do
  IGP-DI: 3,21 em 1993, 3,49 em 1989); de 1995 em diante a mudança é, na maior parte dos anos, de
  −1% a +5%, com picos de **+17% (2002) e +13% (2020)**. Na COMTRADE (2000–2025): IGP-DI de −0,6% a
  +16,6%, IPCA +1,3% a +7,6%, CPI-U −2,4% a +2,9%, HICP 0,0% a +3,2%.
- **O que a mudança faz e não faz**, medido em dev contra a produção:
  - O degrau de 1993→1994 **cai**: mediana do salto do preço corrigido PAM ×3,77 → ×1,71, PEVS
    ×2,27 → ×1,03, PPM ×2,15 → ×0,97; nenhuma série passa de 3× (eram 11); a soja, ×4,14 → ×1,88.
  - **Não é uma cura.** Parte do movimento muda de ano (1994÷93 e 1995÷94: de ~0,9–1,0 para 0,65–0,72)
    e a aspereza de 1987–96 só cai 32% (PAM), 14% (PPM) e **3% (PEVS)**. A medição não separa preço
    real de artefato; por isso o aviso abaixo.
  - O detector de qualidade reclassifica **0,4–1,1%** das linhas (PAM 37.024, PEVS 13.394, PPM
    14.789), quase todas `UNSCORED → OK`: o piso de materialidade é em R$ reais, então mais linhas o
    alcançam. 1989 ganha `OUTLIER_*` (PEVS 1,5% → 3,3% das linhas pontuadas) e a PAM perde 22 linhas
    `PROBLEMATIC_VALUE`. O `quality-drift` do `doctor` **vai avisar** na primeira reconstrução de
    produção (3 etiquetas), como numa mudança deliberada de taxonomia (v1.17, v1.49, v1.73, v1.90).

### Adicionado
- **Aviso no painel** (`window.HighInflationNote`): *"Valores corrigidos de anos até 1994 são
  indicativos."* — a inflação era muito alta (de 1987 a 1994, mais de 10% ao mês em pelo menos seis
  meses de cada ano; de 1995 a 2026, nenhum mês passa de 10%), e o valor anual é corrigido pela média
  do índice do ano, sem saber como se distribuiu entre os meses. Só aparece em **R$ corrigido por
  índice brasileiro** e quando o período começa em 1994 ou antes; o COMEX e a COMTRADE nunca o veem.
  O glossário do painel ganhou a regra e o IGP-M em 1990.
- Testes: três unitários da regra no `gold_pevs_production` (média contra dezembro; ano parcial sem
  valor; último ano aberto), e os da função de exibição e da montagem do aviso.

### Corrigido
- Toda descrição que dizia "índice de dezembro" / "fim do ano" / "IGP-M desde 1989": descrições de
  coluna do Gold, `ARCHITECTURE.md`, `docs/frontend_data_contract.md`, `CLAUDE.md`, docstrings e
  testes de `serving/sql.py`, `webapi/seam.py`, `webapi/serializers.py` e do cliente de inflação.
  O comentário do `assert_foreign_inflation_no_month_gaps` agora explica que uma lacuna dentro de um
  ano passa a anular o ano, em vez de deslocar o mês de referência.

### Em produção, fora do repositório (2026-10-21, a pedido)
- As **26 classificações de industrialização** das frutas passaram à versão 2, **sem** o aviso
  *"Proposta inicial (Claude), a confirmar pelo pesquisador"*: mesmo nível, nota só com o critério. O
  log é append-only, então as 26 linhas antigas ficam no histórico e a view SCD2 mostra a nova como
  vigente (nenhum código com duas versões vigentes). O pesquisador pode mudar qualquer uma no editor.

### Operação (antes e depois do merge — nada disso foi executado)
1. `backup-gold` antes: é o caminho de volta.
2. **Sem `--full-refresh`**: o Gold é `table` e um build comum o reescreve; o Silver não muda.
3. Depois do build: `embrapa doctor` (o `quality-drift` avisa; esperado) e conferir no painel um
   produto antigo em R$ · IGP-DI (o aviso aparece) e em Nominal (não aparece).

---

## [1.102.0] - 2026-10-21

**A guarda das frutas contadas passa a ser a lista do IBGE, não um limiar.** Fecha o ponto em aberto
da auditoria do 1.101.0: o detector de saltos de 4× não via cinco das 17 frutas que o IBGE contou até
2000, e nenhuma fruta nova deveria depender de alguém lembrar disso.

### Adicionado
- **A seed `pam_fruit_unit_eras` agora tem as 17 frutas da nota do IBGE** (eram 4): abacate, caqui,
  figo, goiaba, maçã, mamão, manga, maracujá, marmelo, melancia, melão, pêra e pêssego entram ao
  lado de banana, laranja, limão e tangerina. Os códigos foram lidos da classificação 782 do SIDRA
  (não digitados), os pesos são os impressos na nota, `1974–2000`, `mil frutos` (`mil cachos` na
  banana). As quatro linhas de produção ficaram **byte a byte** como estavam (13 inserções, 0
  deleções).
  - **Inertes até o produto ser ingerido**: o Silver junta por produto × ano, e um código que não
    está no Bronze não casa com nada. Cadastrar uma delas deixa de exigir linha nova de seed — só o
    código — e a conversão vale no dia em que o dado chega, inclusive para as cinco que o detector
    não veria (abacate ×0,45, manga ×0,36, marmelo ×0,25, melão ×1,5, mamão ×0,88).
  - A razão 2001÷2000 medida para as 13 confere com o peso publicado (±20%), com uma exceção: o
    marmelo, +33%, numa série nacional de ~5 mil t.
- **`tests/test_pam_counted_fruits.py`** fixa a lista: a seed tem **exatamente** as 17 (um peso
  diferente, uma linha a menos ou uma fruta que o IBGE diz ser pesada — a uva — falham), o texto de
  cada linha cita o mesmo peso que a coluna multiplica, e as duas seeds (`pam_fruit_unit_eras` e
  `pam_count_unit_products`) continuam disjuntas. Contraprova: três adulterações da seed, cada uma
  derruba o teste certo.
- **`assert_pam_asterisked_products_are_counts`** (erro): o SIDRA marca com `*` no **nome** os dois
  produtos sempre contados, e só eles entre os 86 da t5457. Se um produto com asterisco for ingerido
  sem linha em `pam_count_unit_products`, o build para e diz qual. Lê só os quatro últimos anos do
  Silver (poda de partição). Contraprova em produção: com a seed real devolve zero linhas; sem o coco,
  devolve `40145`; sem nada, os dois.

### Alterado
- O teste que dizia "uma era sem produto configurado é dado morto" (`assert eras <= configured`)
  passou a admitir as frutas da lista do IBGE fora do conjunto padrão, sem perder o resto da checagem;
  e o que fixava os quatro pesos por igualdade exata agora os confere como subconjunto (a lista toda
  está no teste novo).
- A página *Referências* ("Frutas contadas até 2000") diz que são 17, quais estão no painel hoje e
  que as outras 13 já têm o peso aqui para quando forem cadastradas.
- Onde a recomendação era "varra um salto de 4×" (`.env.example`, runbook, `CLAUDE.md`, `config.py`,
  o cabeçalho do detector) agora está "a lista do IBGE é a guarda; o detector é a rede para o que
  **não** está na lista".

### Prova
- **Silver de dev, construído com a seed de 17 linhas, idêntico ao de produção**: 20.250.265 linhas,
  mesmo fingerprint, 1.201.770 linhas estimadas nos dois, 14 produtos — nenhum número de Gold muda.
- Dev: `PASS=26 WARN=0 ERROR=0` (a seed, `silver_ibge_pam`, os testes de guarda e os dois testes
  unitários); 2.371 testes Python, 1.496 do frontend, Ruff, ESLint, SQLFluff e `dbt parse` verdes.

---

## [1.101.0] - 2026-10-21

**O comércio exterior (COMEX) volta a ser alcançável: o MDIC mudou os arquivos de endereço, e a
verificação de TLS continua ligada.** Os quatro textos "oficial pendente" ganham o texto oficial, e
uma auditoria de unidades e de deflação registra o que a v1.99–1.100 ensinou sobre o resto do projeto.

### Corrigido
- **Host do COMEX.** O certificado de `balanca.economia.gov.br` venceu (o `doctor` marca
  ✗ *COMEX reachable* desde ~2026-09-28), e nenhum pacote de CAs verifica um certificado vencido. O
  MDIC publica os mesmos arquivos em **`balanca.mdic.gov.br`**, agora o padrão
  (`COMEX_CSV_BASE_URL`). Medido com o pacote do próprio repositório e a verificação **ligada**:
  `EXP_2025.csv` (113.715.007 bytes), `IMP_2025.csv` (175.549.886), `NCM.csv` e `NCM_SH.csv`
  respondem 200.
  - O servidor novo também entrega só a folha, sem a intermediária. A intermediária **SERPRO AR46**
    (emissora do certificado, sob a *GlobalSign Root R46*, que o certifi já traz) foi vendorizada em
    `comex/_ca.py` ao lado da Sectigo, e `_ca_bundle()` acrescenta as duas.
  - A intermediária vem do AIA do certificado, por http simples: a autenticidade **não** vem do
    transporte. Provada por duas verificações de assinatura (`openssl verify`: folha → intermediária →
    raiz do certifi) e fixada pelo SHA-256 em `test_vendored_intermediates_are_the_ones_proved`.
    Contraprova: o certifi puro **falha** no host novo com `SSLError`.
  - A folha `*.mdic.gov.br` medida vence em **2026-10-22**. Renovada pela mesma emissora, não exige
    mudança; outra emissora reproduz *unable to get local issuer certificate*, e o remédio é
    vendorizar a intermediária nova (`_ca.py` explica).
  - O Job de ingestão não define `COMEX_CSV_BASE_URL`, então segue o padrão da imagem: vale no
    próximo deploy da imagem, que este merge dispara.
- **Os quatro textos "oficial pendente" têm o texto oficial** (`08052000`, `08053000`, `080520`,
  `080530`). A conclusão da v1.100.0 estava errada em parte: a API do Siscomex só serve a tabela
  vigente, mas o `NCM.csv` / `NCM_SH.csv` do MDIC **guardam os códigos aposentados**. Os textos agora
  são os de `NO_NCM_POR` / `NO_SH6_POR`, sem a marca; `assert_trade_descriptions_are_official` devolve
  zero linhas. O registro `docs/nomenclatura_divergencias.md` foi regerado e agora cobre também os
  códigos de fruta e suco (que ele nunca pôde conferir).
- **`test_pam_abacaxi_is_configured_and_lands_in_mass` afirmava o contrário da verdade** (abacaxi em
  massa) a partir de uma checagem que comparava o rótulo da API com a API. Reescrito como
  `test_pam_counted_pair_is_a_count_not_a_weight`: os dois produtos asteriscados estão configurados,
  são **contagem** na seed e não têm também um peso por fruto. O comentário de `config.py` dizia
  "abacaxi/coco ainda NÃO verificados" depois de verificados na v1.100.0.
- **Comentários que chamavam o abacaxi de "só-PAM"** (ele tem NCM desde a v1.100.0): `producers.js`,
  `ViewsMultiSource.jsx`, `seam_cross.py` e os testes ao lado. Só texto; o comportamento já era
  dirigido pelos dados.

### Medido (auditoria `docs/audits/unidades_e_deflacao_audit_2026-10-21.md`)
Sem mudar nenhum número publicado. Varredura do **universo** do SIDRA (todo produto de PAM, PEVS e
PPM), dos rótulos de unidade de comércio e da deflação:
- **O mesmo defeito, em frutas fora do catálogo.** A nota do IBGE lista **17** frutas contadas até
  2000; a razão 2001÷2000 de cada uma confere com o peso por fruto que o IBGE publica. Treze não estão
  convertidas, nenhuma está no catálogo (**nada errado publicado hoje**), e `assert_pam_quantity_no_unit_cliff`
  (≥ 4×) é **cego para cinco delas**: abacate ×0,45, manga ×0,36, marmelo ×0,25, melão ×1,5, mamão
  ×0,88. A recomendação "varra um salto de 4×" estava errada onde aparecia (`.env.example`, runbook,
  `CLAUDE.md`, o cabeçalho do teste) e foi corrigida: a referência é a lista do IBGE. O SIDRA marca
  com `*` no **nome** exatamente os dois produtos sempre contados (Abacaxi*, Coco-da-baía*).
- **Um defeito análogo e vivo: a deflação por índice de dezembro.** O valor anual corrigido pela
  inflação usa o índice de **dezembro**, e o valor é um fluxo do ano. Na hiperinflação dezembro vale
  3,2× a média do ano (1993) e 3,5× (1989); de 1995 em diante, quase sempre de 0,99× a 1,05×, com
  picos de 1,17× (2002) e 1,13× (2020). Efeito: o preço
  corrigido de **todos** os produtos do IBGE salta entre 1993 e 1994 (mediana ×3,77 na PAM; ×2,27 no
  PEVS; ×2,14 no PPM; soja de R$ 420 para R$ 1.737 por tonelada). Com o índice médio do ano, o salto
  da soja cai de ×4,1 para ×1,9. **Não conserta nesta versão**: muda números publicados, e a escolha é
  do pesquisador (a auditoria traz as opções). O detector de qualidade **não** é afetado (parcela de
  `OUTLIER_*` plana de 1984 a 1999), nem o padrão da tela (Nominal).
- **Limpos**: PEVS, PPM, COMEX e COMTRADE nos bancos ingeridos (PPM: fatores corretos; COMEX:
  nenhuma NCM muda de unidade; COMTRADE: a unidade varia por país, por natureza, e as linhas sem
  unidade — 4,2% — caem no peso líquido).
- **A calibração de `AREA_FLOOR` foi remedida com as 14 lavouras** (eram 11): a maior UF excluída
  continua com 972 ha, nenhuma excluída chega a 1.000 ha, nenhum ranking fica vazio. A fronteira não
  se mexeu, e os comentários de `seriesUtils.js` registram a remedição.

### Em produção, fora do repositório (2026-10-21)
- **26 níveis de industrialização** gravados pelo mesmo escritor do editor
  (`record_code_industrialization`, autor `operator:industrializacao-frutas-2026-10`, uma versão
  vigente por código, nenhuma duplicata): fruta *in natura* como **commodity pura**, o critério da
  banana (COMEX 8, COMTRADE 8, PAM 4: laranja, limão, tangerina, abacaxi); suco de laranja a granel
  (`20091100`, `20091200`, `20091900`, `200911`, `200912`, `200919`) como **commodity consumível**. Cada linha
  carrega a nota *"Proposta inicial (Claude, 21/10/2026), a confirmar pelo pesquisador"*; o suco é o
  caso de fronteira (a alternativa é manufaturado industrial), e o editor sobrescreve qualquer linha.

### Em aberto
- Escolher o conserto da deflação (acima).
- Pré-carregar os pesos das 13 frutas restantes e fixar a lista do IBGE num teste.
- PEVS fora do catálogo, antes de cadastrar: séries sem rótulo de unidade, `Mil árvores` e a quebra
  simultânea de vários produtos extrativos menores em 1987–1990 (auditoria, item D).

---

## [1.100.0] - 2026-10-21

**Abacaxi e coco-da-baía passam a ser contagem (mil frutos), que é o que sempre foram, e o
comércio exterior de laranja, limão, tangerina, abacaxi e suco de laranja entra no escopo.** Fecha o
"em aberto" do 1.99.0.

### Corrigido
- **Abacaxi e coco-da-baía estão em mil frutos em todos os anos, rotulados "toneladas".** Verificado
  na fonte primária, não por inferência:
  - O *Anuário Estatístico do Brasil 2023*, do IBGE (tabelas 3.3.1.1 e 3.3.1.2, fonte SIDRA 1613 e
    1612), traz os dois com a nota *"Quantidade obtida em 1 000 frutos e rendimento médio em frutos
    por hectare"*.
  - O SIDRA 5457 entrega **os mesmos números**: em 2021, abacaxi 1.548.990 e coco 1.643.453, idênticos
    na quantidade e no rendimento (em 2022 a diferença é de até 0,8%, revisão posterior do IBGE).
  - Quantidade × 1000 ÷ área colhida reproduz exatamente o rendimento publicado (24.438 e 9.652): são
    **frutos por hectare**.
  - O rótulo da API **não é evidência**: o metadado declara "Toneladas" para a variável inteira, e as
    tabelas antigas (1612/1613) rotulam assim até a laranja de 1995, que é contagem.
  - Por que o 1.99.0 não viu: não há ruptura na série, porque a unidade é *constante*.
- **O que mudou, por seed `pam_count_unit_products`:** os dois passam a ser **contagem** (família
  `contagem`, unidade `Mil frutos`, `qty_base` = mil frutos × 1000). **Não** são convertidos em peso:
  o IBGE não publica peso por fruto para eles, e a Embrapa registra que não há consenso para o
  abacaxi. Medido em dev contra o Gold de produção, nas **514.588** linhas dos dois: quantidade,
  valor, área e `data_quality_flag` **idênticos linha a linha**; os outros 2.834.583 registros do
  PAM, idênticos.
  - Saem dos totais em **toneladas**. A Visão geral do PAM passa a mostrar *Massa* (1.137.563.661 t
    em 2025, sem eles) e *Contagem* (3.615.001.000 un = 1,597 bi de abacaxi + 2,018 bi de coco) em
    cartões separados, sob o aviso de cesta mista.
  - **O rendimento** deles fica ausente no Gold (`yield_kg_ha` nulo): frutos/ha não é kg/ha. A
    perspectiva *Produtividade* o calcula de quantidade ÷ área e o diz em **frutos/ha** (abacaxi 2025:
    26.250 frutos/ha; coco: 10.796); a soja segue em kg/ha. O *Perfil do produto* do abacaxi mostra o
    preço implícito em **R$ 3,07 por unidade**.
  - **O coco sai das razões que dividem peso de comércio por produção** (coeficiente de exportação,
    preço de porteira): o portão de família do cruzamento só aceita produção em massa. Antes ele
    dividia 876 t exportadas por 1,93 milhão de "t" que eram mil frutos; o erro de magnitude era
    pequeno (1 mil cocos pesa cerca de 1 t), por isso ficou invisível, mas a unidade estava errada.
  - `pam_count_unit_products` e `pam_fruit_unit_eras` não podem listar o mesmo produto
    (`assert_pam_unit_seeds_disjoint`).

### Adicionado
- **Escopo de comércio exterior das frutas.** COMEX (11 NCM) e COMTRADE (11 SH6), sempre **folhas
  explícitas**, nunca os capítulos `0804`/`0805`/`2009` (que trariam toranja, outros citros e todos
  os sucos):
  - laranja `08051000` + suco `20091100`, `20091200`, `20091900`;
  - tangerina `08052000` (até 2016) → **desdobrada em 2017** em `08052100`, `08052200`, `08052900`.
    Um desdobramento não tem sucessor único, então não há linha em `comex_ncm_succession`: os quatro
    são membros do mesmo agrupamento e a série é contínua por ele;
  - limão `08053000` (1997–2008) e `08055000` (2002 em diante) **coexistem** seis anos: dois códigos em
    uso, não uma renumeração;
  - abacaxi `08043000`.
  Os códigos foram lidos do **arquivo bruto sem filtro** (todas as NCM, 1997–2026), não da tabela
  vigente, e os SH6 foram confirmados na referência da ONU com a própria função do pipeline.
- **O COMEX não precisa esperar o MDIC.** A Fase 1 guarda no bucket todas as NCM de cada ano; a
  Fase 2 só filtra. Um código novo recupera o histórico inteiro a partir do nosso bruto
  (`ingest comex --from-raw`). Em dev, as 11 NCM carregadas do bruto (127.402 linhas) passam por
  Silver, Gold e Serving (PASS=62, 0 erros) e o Gold **conserva o bruto exatamente** em peso e valor:
  0,00% de diferença nas 22 combinações código × fluxo.
- **O COMTRADE detecta o escopo ampliado sozinho** (`cmd_scope` no bruto → `_codes_added_since`) e
  completa o histórico nos próximos ciclos, respeitando a cota da API.
- **Descrições oficiais.** Os 9 códigos vigentes vêm da tabela oficial do Siscomex (Resolução Gecex
  nº 926/2026), compostos com o título-pai onde a folha é fragmento ("Outros", "Congelado").
- Perspectiva *Produtividade*: unidade dinâmica (`yieldUnit`, `prodUnit`); glossário e *Referências*
  explicam abacaxi e coco; `.env.example` sincronizado com os escopos de comércio (já estava
  defasado, sem coco nem caju) e teste de paridade.

### Em aberto
- **4 descrições provisórias** (as de `08052000` e `08053000`, no COMEX, e de `080520` e `080530`, no
  COMTRADE), todos códigos **aposentados** pelas revisões da NCM/SH. Seu texto oficial é o da tabela
  histórica do MDIC, e o servidor do MDIC está com o certificado TLS expirado; a API do Siscomex só
  serve a tabela vigente (ignora parâmetro de data). Levam o texto oficial do título-pai e a marca
  *"texto oficial pendente"*, e `assert_trade_descriptions_are_official` (aviso) é a lista de
  pendências até o MDIC voltar.
- **O suco de laranja entra no agrupamento da laranja**, mas o nível de industrialização dos 4 códigos
  de suco (e dos demais códigos novos) está **por classificar** na Curadoria: é o que separa suco de
  fruta nas análises de valor agregado.
- O histórico do COMTRADE para os 11 SH6 chega nos próximos ciclos do Job, não de uma vez.

### Conferência em produção (2026-10-21, antes do merge)
Feita nesta ordem, com cada passo verificado antes do seguinte:
1. **Backup de retorno:** `run=20261021T142049Z` (`"dataset": "gold"`, 6 tabelas + 12 de curadoria + o
   histórico de qualidade).
2. **Build de produção com `full_refresh=true`**, da própria branch: PASS=431, ERROR=0, 3 avisos (os 2
   de sempre e a lista das 4 descrições provisórias). Abacaxi e coco em produção: `contagem` /
   `Mil frutos` / `un`, 257.294 linhas cada, rendimento retido, 2023 = **1.587.545.000** e
   **1.932.582.000** frutos; a Serving carrega a família; os outros **2.834.583** registros do PAM com
   o mesmo fingerprint medido em dev.
3. **Catálogo:** 22 entradas (11 `comex` + 11 `comtrade`) nos agrupamentos `laranja`, `limao`,
   `tangerina` e `abacaxi`, que já existiam; autor `operator:frutas-comercio-2026-10`.
4. **COMEX a partir do nosso bruto**, localmente, com o escopo completo: 60 arquivos, Bronze
   3.648.752 → 4.250.168 linhas (+601.416 = 474.014 do escopo anterior + **127.402 das frutas**, o
   mesmo número carregado em dev). Uma passada completa do escopo são só ~600 mil linhas; os 3,65 mi
   anteriores eram o acúmulo de várias passadas ao longo do tempo.
   - ⚠ **O `ingest --from-raw` terminou com exit 1** (`403 PATCH` nos 60 arquivos): a credencial local
     não pode **carimbar** o metadado dos arquivos brutos no GCS. A carga no BigQuery, que vem antes,
     funcionou. Consequência: os brutos não levam a impressão do escopo novo, e o próximo ciclo normal do
     COMEX refaz a Fase 2 **uma vez** (~600 mil linhas, o Silver deduplica). Inofensivo; o Job
     (`sa-data-pipeline-prod`) tem a permissão.
5. **Build de produção seguinte:** PASS=431, ERROR=0, 3 avisos.
6. **COMEX em produção:**
   - O Gold **conserva o bruto** em peso e valor nas 11 NCM × 2 fluxos (22 combinações, **0
     divergências**).
   - As NCM do escopo anterior ficaram **idênticas ao backup** anterior à mudança (391.914 linhas, mesmo
     peso).
   - As 11 NCM estão ligadas aos agrupamentos (agora PAM + COMEX) e a Serving carrega os quatro, de 1997
     a 2026.
7. **No painel**, servido localmente contra os dados de produção:
   - Coeficiente de exportação de **laranja, limão e tangerina**: 29 pontos (1997–2025). O da
     **tangerina atravessa o desdobramento da NCM de 2017** sem quebra, e o primeiro ponto vem do código
     aposentado.
   - **Abacaxi e coco são recusados** (`incompatibleReason: familia`): são contagem. A soja segue igual.
   - ⚠ **A laranja agora soma fruta fresca e suco** no numerador (peso de comércio) sobre a produção da
     fruta: é o que o nível de industrialização separa, e ele está por classificar (ver *Em aberto*).

**`doctor`:** todos os checks ✓, exceto o `COMEX reachable` (certificado expirado do MDIC, alheio a esta
mudança). *Catalog → Gold arrival* avisa que os 11 códigos do COMTRADE ainda não têm dado, como esperado
logo após o registro. **Gasto do BigQuery:** 1,03 TiB em 30 dias, 0,03 TiB acima da cota gratuita
(≈ US$ 0,17 a preço de lista).

---

## [1.99.0] - 2026-10-20

**Laranja, limão e tangerina entram no IBGE PAM — e a quantidade de quatro frutas deixa de
misturar contagem com peso.** Ao adicionar os três cítricos apareceu um defeito que já estava
no ar na banana.

### Adicionado
- **Laranja (SIDRA 40151), Limão (40152) e Tangerina (40271)** no conjunto PAM
  (`config.py`, `.env.example`). Códigos conferidos na própria fonte com
  `discover ibge-products --table-id 5457`, não de memória.
  - ⚠ **Em produção o `config.py` não decide o que entra.** O Job de ingestão roda com
    `CATALOG_AUTHORITATIVE_INGESTION=true` e sem nenhuma variável `PAM_*` (lido de
    `gcloud run jobs describe`, 2026-10-20): o que é ingerido é o que o catálogo da Curadoria
    lista. **Este lançamento não coloca os produtos no ar sozinho** — falta registrá-los no
    "Cadastro de produtos" e rodar a ingestão (passos em
    `docs/operations_runbook.md` § *Adding a PAM product in prod*).
- **Seed `pam_fruit_unit_eras`** — a conversão de contagem para peso, com o texto que o
  pesquisador cita (`reason`) e a fonte. Listado em **Referências**, que é onde a estimativa se
  divulga.
- **`qty_is_estimated`** no `gold_pam_production`: `TRUE` na quantidade que foi convertida.
- **Dois testes do dbt:** `assert_pam_unit_eras_no_overlap` (uma faixa sobreposta duplicaria as
  linhas do Silver) e `assert_pam_quantity_no_unit_cliff` (aviso; ver abaixo).
- Laranja, limão e tangerina no glossário, e a nota de estimativa na banana.
- **Um seed novo não pode ser mockado por linhas num teste unitário.** O gate do CI roda
  `dbt test --select test_type:unit --target prod` *antes* do merge, e uma fixture em linhas faz o
  dbt ler as colunas da relação real — que, para um seed novo, só existe depois do primeiro build
  de produção ("Not able to get columns … because the relation doesn't exist"; foi o que
  reprovou este PR). A fixture de `pam_fruit_unit_eras` é `format: sql`, que traz o próprio
  esquema. Reproduzido localmente com a tabela ausente, antes e depois. Declarar `data_type`
  nas colunas do seed **não** resolve.

### Corrigido
- **A quantidade de banana, laranja, limão e tangerina até 2000 estava em outra unidade.** A
  tabela 5457 rotula **todos** os anos como "Toneladas", mas até 2000 o IBGE **contava** as
  frutas (mil frutos; mil cachos na banana) e só a partir de 2001 passou a pesar
  ([nota do IBGE](https://sidra.ibge.gov.br/content/documentos/pam/AlteracoesUnidadesMedidaFrutas.pdf)).
  A tabela nunca foi reconvertida. Medido na API, Brasil, 2000 → 2001:

  | Produto | Quantidade | Rendimento (kg/ha) |
  |---|---|---|
  | Laranja | ×0,16 | 124.531 → 20.593 |
  | Limão | ×0,12 | 163.964 → 19.541 |
  | Tangerina | ×0,19 | 97.823 → 17.762 |
  | **Banana (já no ar)** | **×10,9** | 1.079 → 12.104 |

  Dos 14 produtos PAM varridos (1974–2024), só esses quatro têm a ruptura; o maior salto
  *real* foi o do café em 1975 (×0,30, a geada). Nada no pipeline a via: o rótulo concordava, e
  o detector de preço tolera 100×. **A banana ficou assim em produção até agora.**
- **Como:** o `silver_ibge_pam` multiplica a quantidade (mil frutos → t) e o rendimento
  (frutos/ha → kg/ha) pelo **peso mediano por fruto que o próprio IBGE estimou** ao mudar a
  unidade: laranja 0,16 · limão 0,10 · tangerina 0,15 · banana 10,20 kg. Só o produto e os anos
  declarados no seed; área e valor não são tocados.

### Impacto analítico
- ⚠ **É uma estimativa, não uma medição.** O próprio IBGE chama esses pesos de "dados
  preliminares, uso interno" e diz que "não deverão ser utilizados como referência final". O
  método supõe que o rendimento de 2001 igualou o de 2000. A incerteza é da ordem de 10–20%:
  a razão nacional dos rendimentos dá 0,165 · 0,119 · 0,182 · 11,2 contra os 0,16 · 0,10 ·
  0,15 · 10,20 publicados. Foi a opção escolhida (2026-10-20) em vez de ocultar o período; ocultar
  perde 27 anos de quantidade, e editar o seed desfaz a conversão.
- **A banana de 1974–2000 muda ×10,2 em quantidade.** Medido em dev contra o Gold de produção:
  razão exata de 10,200 em todos os anos até 2000 e 1,000 de 2001 em diante; o degrau
  (5,78 mi t em 2000 → 6,18 mi t em 2001) vira continuidade. Quem citou a banana antes e quem
  cita agora citaram séries diferentes.
- **Os outros 2.319.995 registros do PAM não mudam**: mesmo fingerprint em prod e dev,
  medidas e `data_quality_flag`.
- **O detector de qualidade se recalibra na banana.** A mediana de preço do produto estava
  contaminada pela unidade errada (R$ 12.534/t até 2000 contra R$ 1.735/t depois, um degrau de
  7,2×; agora R$ 1.230 contra R$ 1.735). Efeito nas linhas de **2001 em diante**, cujas medidas
  não mudaram: 6.333 passam de `OK` a `UNSCORED` e 594 de `OUTLIER_QUANTITY` a `OK`. Nas de
  1974–2000: `OK` 62.003 → 70.097, `OUTLIER_QUANTITY` 0 → 139, `PROBLEMATIC_VALUE` 1 → 23.
  Pode acender `quality-drift` no `doctor`; é esperado.
- **`assert_pam_quantity_no_unit_cliff`** (aviso, salto nacional ≥ 4× entre anos consecutivos)
  roda sobre o Gold já convertido. Contra o Gold de produção atual acusa a banana (×10,907);
  contra o de dev, nada. Calibrado nos 14 produtos: o maior salto real é 3,3×.

### Em aberto (não verificado)
- **Abacaxi e coco-da-baía podem estar rotulados "toneladas" quando são mil frutos o tempo
  todo.** Não têm ruptura porque a unidade é *constante*, o que não prova que seja peso: a nota do
  IBGE diz que os dois "continuam a ser pesquisados por unidade (mil frutos)", e um texto da
  Embrapa situa a produção brasileira de abacaxi em ~2,4 mi t (FAO), contra os 1,59 mi "t" que a
  tabela traz. A verificação do v1.33.0 comparou o *rótulo* com a API, que diz "Toneladas" em
  todos os anos até onde a unidade é comprovadamente outra. Não foi alterado nada nesses dois.

### Operação
- O seed muda valores já publicados e o Silver é incremental: é preciso um build de produção
  com **`full_refresh=true`** (precedido de `backup-gold`). Até lá, as partições não relidas
  ficam sem conversão (`qty_is_estimated` = `FALSE`) e o novo aviso acusa a banana.
- O Gold ganhou uma coluna; os marts da Serving não a leem.

### Conferência em produção (2026-10-20, antes do merge)
Feita nesta ordem, com cada passo verificado antes do seguinte:
1. **Backup de retorno:** `run=20261021T003133Z` (`"dataset": "gold"`, 6 tabelas + 12 de
   curadoria + o histórico de qualidade).
2. **Build de produção com `full_refresh=true`**, disparado da própria branch: PASS=419, ERROR=0,
   os mesmos 2 avisos de sempre (`assert_pam_area_planted_ge_harvested`,
   `assert_unconvertible_quantities_for_curation`). Banana contínua (razão 2001/2000 = 1,069, era
   10,9) e os outros 2.319.995 registros do PAM com fingerprint idêntico ao de antes.
3. **Catálogo:** 3 agrupamentos (`laranja`, `limao`, `tangerina`) e 3 entradas `pam` (`ativa` /
   `visivel`), autor `operator:citros-2026-10`. Nenhum cítrico existia em nenhum banco.
4. **Ingestão só dos 3 códigos** (`CATALOG_AUTHORITATIVE_INGESTION=false` e `PAM_PRODUCT_CODES`
   limitado a eles, localmente), em vez de rodar o Job: o Job reanexaria a janela completa dos 11
   produtos já presentes (~16,8 mi de linhas) para buscar três. **4.339.920 linhas** no Bronze
   (5 variáveis × 52 anos × 5.564 municípios × 3 produtos); a soma dos municípios bate **exatamente**
   com o valor nacional do SIDRA nos 18 pontos conferidos (1974, 1990, 2000, 2001, 2010, 2023).
5. **Build de produção seguinte:** PASS=419, ERROR=0, os mesmos 2 avisos. Gold de 2,6 para
   **3,3 mi de linhas**; `assert_pam_quantity_no_unit_cliff` passou com os cítricos dentro.
6. **Gold contra o esperado:** os 21 pontos (3 produtos × 7 anos) batem com *SIDRA × fator* até
   2000 e com o valor cru de 2001 em diante; `qty_is_estimated` certo em cada ano. Continuidade
   2001/2000: laranja ×0,995, limão ×1,17, tangerina ×1,25 (eram ×0,16 / ×0,12 / ×0,19) — os dois
   últimos refletem a incerteza dos fatores declarada acima. 52 anos × 5.564 municípios por produto;
   27 UFs na Serving.
7. **No painel** (servido localmente contra os dados de produção): o catálogo lista os três
   agrupamentos, a perspectiva *Comparativo entre produtos* os abre, e *Referências* mostra
   `pam_fruit_unit_eras` com o texto em português.

**`doctor`:** todos os checks do projeto ✓, inclusive *Catalog → Gold arrival* (todo produto do
catálogo tem dado no Gold) e *Catalog↔env product codes* (`pam OK(14)`). Dois avisos esperados e um
✗ alheio:
- **`quality-drift` aceso, esperado:** `ibge_pam` `OK` 40,9% → 37,1% das linhas, `UNSCORED`
  58,9% → 62,4%, `OUTLIER_QUANTITY` 1.103 → 5.283 linhas (×5), `PROBLEMATIC_VALUE` 5 → 27 (×5). É o
  efeito de acrescentar três produtos (771.882 linhas, a maioria sem base para avaliar) mais o
  recalibração da banana descrita acima — não uma regressão do detector.
- **✗ `COMEX reachable`, sem relação com esta mudança:** o certificado TLS de
  `balanca.economia.gov.br` (MDIC) está **expirado** (`SEC_E_CERT_EXPIRED`, reproduzido com
  `curl`). É o que explica o aviso do heartbeat de que o COMEX roda e não conclui há 23 dias.
  Decisão do MDIC, não do repositório; o COMEX segue com os dados de 2026-08.

---

## [1.98.0] - 2026-09-26

### Adicionado
- **`embrapa doctor` mede o gasto do BigQuery** (`bq-spend`).
  - Soma os bytes cobrados pelas consultas do projeto nos últimos 30 dias e nomeia os três
    maiores consumidores.
  - Avisa ao chegar a 80% da cota gratuita de 1 TiB/mês e diz quanto passou dela, com o
    valor aproximado a preço de lista (US$ 6,25/TiB).
  - Nunca falha: gasto é questão de orçamento, não defeito.
  - **Por quê:** um comentário de código dizia que o projeto usava ~15% da cota (medido em
    28/08). Um mês depois ele estava em 2,63 TiB, 2,6 vezes a cota, e isso só apareceu por
    acaso. É o mesmo padrão do reconcile que falhava e da deriva de qualidade: um número que
    ninguém mede deixa de ser verdade em silêncio.
  - **Primeira medição (26/09):** 2,63 TiB. O build de produção responde por 63%, o
    desenvolvimento local por 26% e o painel por 4%.

### Corrigido (medição)
- **As somas de gasto contavam duas vezes os scripts do BigQuery.** Os modelos incrementais
  do dbt rodam como script, e o job pai de um script cobra a soma dos jobs filhos, que também
  aparecem na lista. Somar todas as linhas contava esses bytes duas vezes. Nos 425 scripts
  do período, o pai bateu com os filhos até o byte; o excesso era de 3% do total.
- A checagem soma só os jobs de nível superior, e o runbook ensina a mesma consulta, que
  também dá o detalhe por modelo do dbt.
- Os totais citados na v1.96.2 e no runbook (2,63 e 1,72 TiB, medidos de manhã) ficaram
  ~3% altos, e o runbook agora diz isso. As medidas por modelo e as reduções
  antes/depois continuam certas, porque os dois lados foram medidos do mesmo jeito.

### Documentação
- `docs/operations_runbook.md` § *BigQuery spend* ganhou:
  - o que a checagem mede e o que ela não vê (a cota é por conta de faturamento; a view é
    regional; a permissão exigida);
  - a consulta por modelo e a linha de base;
  - o resultado das duas medidas do dia: o build caiu de ~28 para 17,46 GiB;
  - para onde vai o build agora, com as alavancas que faltam em ordem.

Muda o `doctor`, que fica em `src/embrapa_dashboard/`, então **leva tag**.

---

## [1.97.0] - 2026-09-26

### Adicionado (CI: o build de produção deixa de reconstruir o que não mudou)
- **Um push que não muda nada do que o build produz não reconstrói mais a produção.**
  - Antes, todo merge que tocava `dbt/**`, `config.py` ou o workflow disparava um
    `dbt build` completo (~18 GiB): 46 dos 63 builds dos 30 dias até 26/09.
  - Agora, cada execução compila o projeto com os mesmos argumentos do build (compilar só
    lê metadados de tabela, sem bytes cobrados) e o reduz a uma impressão digital
    (`scripts/dbt_build_fingerprint.py`).
  - Um push cuja impressão é igual à do último build bem-sucedido pula o build e diz isso
    no resumo da execução.
- **O que conta como mudança:**
  - o SQL compilado, com os comentários removidos por um lexer de SQL de verdade (nunca
    dentro de uma string), e o `invocation_id` que o `serving_quality_history` grava no
    SQL neutralizado;
  - a configuração de cada nó e as descrições que o `persist_docs` grava no BigQuery;
  - os dados das seeds, as macros do projeto e os testes unitários;
  - `dbt_project.yml` e os arquivos de pacote (lidos como YAML, então comentário não
    conta), as versões do dbt e o próprio workflow.
- **Toda dúvida constrói:**
  - o build anterior falhou ou foi cancelado (a produção pode ter ficado pela metade);
  - não há artefato para comparar, ou o arquivo não pôde ser lido;
  - existe qualquer diferença.
- **Só o push pode pular.** O build agendado (seg/qui) e o manual sempre rodam, porque
  são eles que levam dado novo do Bronze ao Gold.

### Verificação
- **Backtest nos 63 builds reais dos 30 dias até 26/09**, com os 56 commits compilados:
  12 dos 46 builds de push teriam sido pulados (26%), cerca de 216 GiB por mês no
  tamanho atual do build. Li à mão o diff dos 12 e nenhum mudava o que o build produz:
  - três só mudaram o `config.py`, que o dbt não lê no CI;
  - seis só mudaram comentários de SQL, YAML ou Jinja;
  - um mudou os limites de frescor das fontes, que só o `dbt source freshness` lê;
  - um passou a ligar uma fonte a um var que já está ligado em produção;
  - um mudou uma linha dentro de um comentário Jinja de macro.
- **Determinismo:** o mesmo commit compilado duas vezes, com `invocation_id` diferente,
  dá a mesma impressão.
- **O backtest achou um defeito antes do CI:** a chave `on:` do workflow vira o booleano
  `True` no YAML 1.1 e quebrava o hash ordenado. Agora há um teste sobre os arquivos
  reais do repositório.
- **Testes:**
  - `tests/test_dbt_build_fingerprint.py` (30): o que não pode forçar build e o que tem
    que forçar;
  - `tests/test_dbt_build_skip_workflow.py`: ordem e condição dos passos, os mesmos
    argumentos no compile e no build, o mesmo artefato no envio e no download, e o passo
    de decisão executado em bash com `gh` e `uv` falsos nos sete cenários, dos quais só
    um pula;
  - os testes em bash, que no Windows ficam pulados, rodaram aqui pelo Git Bash: 13/13;
  - contraprova com quatro defeitos introduzidos (pular com build anterior falho, build
    ignorando a decisão, decisão no agendado, `invocation_id` sem neutralizar): os quatro
    pegos.
- `tests/test_dbt_prod_vars.py` agora testa o passo que monta os argumentos, lidos pelo
  compile e pelo build.

Muda só CI, scripts e documentação, então **sem tag**. O primeiro push depois do merge
constrói, porque o workflow mudou e ainda não há impressão anterior para comparar, e deixa
a primeira impressão para o push seguinte.

---

## [1.96.2] - 2026-09-26

Registro de uma operação em produção: a **poda das linhas superadas do Bronze** do
PEVS-extração e da PAM. Neste PR só mudam documentação e comentários, então **sem tag**.

### Operação (feita em 26/09, com autorização explícita)
- **Por quê:**
  - o projeto foi cobrado por **2,63 TiB de consultas em 30 dias**, acima da cota gratuita
    de 1 TiB. A premissa dos comentários do Silver, de ~15% da cota, era de agosto;
  - `silver_ibge_pam` e `silver_ibge_pevs` releem o Bronze inteiro a cada build e fizeram
    45% da leitura do build de produção;
  - no Bronze, as linhas superadas eram **88,4%** do PEVS-extração (24,1 milhões delas das
    duas execuções do reconcile que falharam) e **70,2%** da PAM. São linhas que já têm uma
    coleta mais nova da mesma chave.
- **O que ficou:**
  - a linha mais recente de cada chave;
  - nas **89 chaves** que o IBGE revisou entre coletas, a primeira ocorrência de cada valor.

  O histórico de revisões precisa ficar no Bronze. A zona bruta do GCS não o guarda: os
  arquivos são sobrescritos e as versões antigas somem em 30 dias.
- **Antes de apagar:**
  - uma prova só de leitura mostrou que o Silver e o `reconcile-check` escolhem exatamente
    as mesmas linhas com e sem as cópias;
  - as duas tabelas foram exportadas inteiras para
    `backups/bronze-pre-poda-20260926T031526Z/` e lidas de volta: contagem e impressão
    digital idênticas.
- **Resultado:**
  - saíram 34.423.951 linhas do PEVS e 39.747.635 da PAM, exatamente o que a prova previa;
  - ficaram 4.504.169 e 16.855.890, com chaves e pares (chave, valor) intactos.

### Documentação
- `docs/operations_runbook.md` ganhou a seção *Pruning superseded Bronze rows*: a regra, a
  prova, o SQL, o backup, como repetir e como restaurar. A viagem no tempo destes datasets
  é de **48 h**, não de 7 dias.
- Os comentários de `silver_ibge_pevs.sql` e `silver_ibge_pam.sql` deixam de dizer que a
  releitura "não custa nada" e registram a poda. O SQL compilado não muda, porque são
  comentários Jinja.
- CLAUDE.md: a passagem sobre as cópias do reconcile registra a poda.

O merge dispara um build de produção (o PR mexe em `dbt/**`). É nele que se mede quanto
os dois modelos Silver passam a ler.

---

## [1.96.1] - 2026-09-25

### Corrigido (texto de tela)
- **"Recorte" voltou a ter um sentido só.** No painel, recorte é a seleção do pesquisador: o
  componente de nota de recorte, o "recorte geográfico" e o "recorte exato consultado" da
  citação, perto de 100 usos. Três textos também chamavam de recorte as tabelas
  pré-agregadas da camada *Serving*: dois na "Estrutura de dados" e um no "Sobre o painel".
  Agora eles dizem **"tabelas pré-agregadas"**, o nome que os rótulos do explorador e a dica de
  proveniência já usavam desde a v1.96.0.
- O vocabulário editorial ganhou a regra. Ela é estreita de propósito: reprova as frases que
  queriam dizer a tabela ("recortes pré-agregados", "recortes prontos para o painel",
  "recorte que o painel consome"), não a palavra. Contraprova: sobre a v1.96.0, reprova os três
  trechos e nenhum dos outros usos.

Muda texto de tela, então **leva tag**.

---

## [1.96.0] - 2026-09-25

Controle editorial do texto de tela: um termo por conceito, sem jargão que tenha equivalente
em português, e itálico no conceito estrangeiro mantido. As regras e as decisões estão no
CLAUDE.md (Code Style → Language, "Editorial control"). Muda o que o pesquisador lê, então
**leva tag**.

### Alterado (texto de tela)
- **"Painel", nunca "dashboard"**, inclusive no título da citação ABNT, que passa a ser
  "Painel de análise histórica de produtos agropecuários e florestais". As telas já usavam
  "painel" 48 vezes contra 18 de "dashboard".
- **A camada Gold, no texto do dia a dia, é "a base analítica".** Antes, o mesmo conceito
  aparecia como "Gold", "a Gold", "o Gold" e, no glossário, "Base final" (tabelas) ao lado
  de `gold` (colunas). Os nomes Bronze/Silver/Gold/Serving ficam só nas explicações de
  arquitetura, sempre com a tradução ao lado.
- **Trocas pontuais:**
  - URL → link ("Link copiado");
  - view → perspectiva;
  - pipeline → processamento ("Processamento pronto");
  - seed → tabela de referência;
  - layout → leiaute;
  - cache → "dados já carregados";
  - endpoint → "rota da API";
  - Cloud Run *stateless* → "servidor sem estado".
- **"Top" e as decisões de termo:**
  - "Top 10", "top-3" e similares viram "10 maiores", "nos 3 maiores";
  - Markup → **multiplicador de preço**;
  - Spread → **diferença de preço**;
  - Mart → **tabela pré-agregada**, nos rótulos do explorador "Estrutura de dados".
- **Backend:**
  - o aviso de descontinuação do Cadastro e o motivo da remoção dizem "base analítica";
  - as descrições do catálogo de Referências dizem "processamento";
  - o rótulo de moeda de reserva virou "(moeda indisponível nos dados → R$)";
  - a dica do filtro de produtos do PEVS, que dizia "Commodities", volta a espelhar a do SPA ("Produtos").

### Adicionado
- **Itálico para conceito estrangeiro em texto longo** (*drawback*, *commodity*, *Silver*,
  *Gold*, *Serving*), nunca em rótulo.
  - No JSX, `<em>` direto. Nos registros (glossário, descrições de perspectiva e de
    camada), a marca `*termo*` é renderizada por `window.comItalico` (`ui/italico.jsx`).
  - As saídas de texto puro (dica nativa do navegador, busca do glossário) passam por
    `window.textoSimples`. O asterisco de `val_real_*` não é lido como marca.
- **Duas varreduras com o mesmo vocabulário** (`ui/editorialVocabulary.json`):
  - `editorialGuard.test.js` extrai pela árvore sintática todo texto que o SPA exibe e
    reprova termo proibido, verbo inventado, gíria, nome de camada fora de lugar, itálico
    faltando e marca `*termo*` num campo que não a renderiza;
  - `tests/test_editorial_guard.py` faz o mesmo nas strings em português de `webapi/` e `serving/`.
  - Exceção vai em `PERMITIDOS`, com razão, e entrada obsoleta reprova.
  - **Contraprova:** sobre o texto da v1.95.4, a varredura do SPA reprova 104 trechos em
    20 arquivos.
  - A do backend achou o que a auditoria manual não tinha visto: `serving/` estava fora dela.
- `@babel/parser` virou dependência de desenvolvimento explícita (antes só chegava por tabela).

---

## [1.95.4] - 2026-09-25

### Corrigido (documentação do Gold no dbt, que o BigQuery e o Looker Studio exibem)
- **A coluna `tabela` não tinha descrição em nenhuma das cinco tabelas do Gold**, embora faça
  parte da identidade do produto (banco, tabela, código) e da chave de todas: os testes de
  unicidade do dbt a exigem. Como o projeto usa `persist_docs`, o BigQuery mostrava a coluna
  vazia, sem descrição, ao lado de `city_code` e `family`, que têm. Agora cada tabela diz
  quais valores ela assume, medidos no Gold: `289`/`291` no PEVS, `5457` na PAM, `3939`/`74`
  no PPM, `ncm` no COMEX e `hs` no COMTRADE.
- **O grão escrito nas descrições das tabelas omitia `tabela`** nas cinco. O texto dava uma
  chave e o teste logo abaixo exigia outra.
- **O escopo do comércio estava parado no começo do projeto.** `ncm_code` dizia "castanha 0801
  ou capítulo 44" e `cmd_code` "0801 ou 44". Medido em 25/09: são 110 códigos NCM e 89 SH6,
  nos capítulos 07, 08, 10, 11, 12, 14, 15, 19, 20, 23 e 44. O texto agora diz que o escopo
  segue o catálogo de curadoria, e não uma lista fixa.
- O resumo das colunas de valor do PEVS ganhou `val_real_cpi_usd` e `val_real_hicp_eur`.

Só descrições: nenhum teste foi criado nem alterado, e nenhum número muda. Mas elas chegam ao
usuário (o `persist_docs` grava no BigQuery, e o Looker Studio exibe), então **leva tag**. O
merge dispara um build de produção pelo gatilho de push em `dbt/**`, e é ele que grava as
descrições.

---

## [1.95.3] - 2026-09-25

Auditoria do CLAUDE.md contra o repositório e a produção. Só documentação e comentários,
então **sem tag** (CONTRIBUTING, Release Policy).

### Corrigido (documentação)
- **O `reconcile` automático que ninguém sabia que rodava.** A documentação diz desde 17/06
  (#130) que o `reconcile` é disparado pelo operador. Mas o gatilho mensal criado em 11/06
  (`embrapa-ingest-all-reconcile-monthly`) nunca foi desligado. Ele funcionou uma vez
  (01/07, 39 min) e **falhou em 01/08 e 01/09**, depois de 2 h 10 min e 2 h 50 min: o bloco
  1998–2000 do IBGE estourou o limite de 600 s, e o PAM, o PPM, a silvicultura, o BCB e o
  COMEX nunca foram alcançados. As falhas, cada uma com uma nova tentativa, gravaram de novo o
  histórico do PEVS: cerca de 24,1 milhões de linhas repetidas em
  `bronze_ibge.sidra_t289_raw`, 62% da tabela. Os números não mudam, porque o Silver fica
  com a ingestão mais recente, mas as cópias pesam na leitura. Nenhum alerta pegou isso.
  **O gatilho foi PAUSADO em 25/09**, com a aprovação do mantenedor, no mesmo dia em que o
  `reconcile-check` conferiu 19.658 pontos e não achou nenhuma revisão. O CLAUDE.md registra o
  caso e avisa que um `reconcile` automático precisaria antes de uma fase IBGE resiliente.
- **O build de produção não roda só duas vezes por semana.** Ele também dispara a cada push
  na `main` que mexa em `dbt/**`, no `config.py` ou no próprio workflow. Nos 30 dias até 25/09
  foram 44 builds por push, 11 agendados e 6 manuais, então o custo acompanha o ritmo dos
  merges de dbt, mais que o agendamento. O ARCHITECTURE.md já dizia isso; o CLAUDE.md não.
- **`make dbt-build-prod` não faz `--full-refresh`.** O CLAUDE.md e a skill `dbt-workflow`
  diziam que sim; a receita é um build simples.
- **O parâmetro antigo `or=` não é mais lido.** A v1.47.0 removeu a tradução de propósito, mas
  o CLAUDE.md, o `PLANS/silvicultura_source.md` e dois comentários no código (um deles com a
  frase cortada no `main.jsx`) diziam que ele continuava sendo decodificado.
- **Lista de fontes e de comandos.** A seção *Architecture* citava só "IBGE PEVS + BCB SGS";
  hoje são também PAM, PPM, COMEX, COMTRADE e os deflatores do BLS e do BCE. A lista de
  comandos de ingestão ganhou o `foreign-inflation`.

### Corrigido (demais documentos vivos, revisados antes do merge)
- **README.md:**
  - A abertura descrevia o projeto como "produção extrativa vegetal (IBGE PEVS)", de antes da
    renomeação da v1.50.0, e sem os deflatores estrangeiros; o diagrama de fontes não tinha o
    BLS nem o BCE.
  - O grão do Gold PEVS dizia `city_name` e não tinha `tabela`; o teste de unicidade do dbt é
    `(reference_year, state_acronym, city_code, product_code, tabela)`.
  - "US$/€ **zerados** antes de 1994" estava errado. Medido no Gold: são **nulos**, o dólar
    antes de 1994 (102.636 linhas) e o euro antes de 1999 (mais 65.365), com 0 linhas zeradas.
  - Entraram as colunas `val_real_cpi_usd` e `val_real_hicp_eur`, e o comando
    `ibge-silvicultura` na lista.
- **docs/gold_data_model.md**, que se apresenta como o modelo autoritativo do Gold:
  - As listas de `data_quality_flag` do PEVS e do PAM traziam `MISSING_WEIGHT`, que só o
    comércio emite, e a do PAM omitia `AREA_INCONSISTENT`, a marca exclusiva dela.
  - O diagrama **não tinha o `gold_ppm_production`**, e agora tem (com `measure_kind`).
  - A coluna `tabela`, que faz parte da chave nas cinco tabelas, não aparecia em nenhuma
    entidade; o grão do COMTRADE também omitia `customs_code`.
  - O cubo municipal passou a ligar aos três bancos do IBGE, e não só ao PEVS.
- **docs/operations_runbook.md:** o build de produção também roda por push.
- **docs/frontend_data_contract.md:** `../data.js` apontava para um caminho inexistente; o
  arquivo é `frontend/src/ui/data.js`.

Fora deste PR, de propósito: o `dbt/models/gold/_gold.yml` também não documenta a coluna
`tabela` no PEVS, no PAM e no PPM (ela existe no SQL e no BigQuery, e está no teste de
unicidade). Mexer em `dbt/` dispara um build de produção no merge e pede tag, então isso fica
para um PR próprio.

### Conferido
Os 79 caminhos e 151 identificadores de código citados no CLAUDE.md existem, e as afirmações
de comportamento conferem: alvos do Makefile e da CLI, as 6 fontes do `all` e suas cadências,
variáveis do dbt, padrões do `config.py`, ruff, empacotamento, deploy, taxonomia de qualidade
(14 valores, IGP-DI, precedência), pisos de materialidade, contas de CI e Dependabot.

---

## [1.95.2] - 2026-09-25

### Corrigido
- **`embrapa doctor` reprovava por um segundo ruim da fonte.** Cada teste de alcance fazia
  uma chamada só, com 10 s de limite. Medido em 25/09: o do Banco Central estourou o tempo
  em 2 de 4 rodadas locais, enquanto a ingestão (que tenta de novo por até 120 s por série)
  nunca falhou por isso. Um `doctor` que diz "1 check(s) failed" sem problema real ensina a
  ignorar o aviso, e aí o problema real também é ignorado. Agora todos os testes de alcance
  (SIDRA ×4, BCB, BLS, BCE, COMEX e COMTRADE) passam por uma função só, `_probe`, que tenta
  de novo **uma** vez após 2 s em timeout, conexão caída, 429 ou 5xx. Um 403 ou 404 não é
  repetido, porque responderia igual. Quando precisa da nova tentativa, o check passa e diz
  isso no detalhe ("answered on retry; first attempt: timeout"), porque uma fonte lenta é
  informação. Nas rodadas de verificação, contra as fontes reais, foi o **IBGE SIDRA t289**
  que precisou dela, não o BCB: a instabilidade não é de uma fonte só. A nota diz apenas o
  tipo da falha, nunca a URL, que no BLS leva a chave da API. Custo honesto, atualizado no
  cabeçalho do módulo: uma rede que estoura o tempo em tudo passa a custar cerca de 200 s
  (eram ~100 s).

### Documentação
- **`docs/iam_setup.md`: quantas leituras de secrets esperar, e como conferir.** Cada
  deploy do Job lê cada chave 1 vez (o `gcloud run jobs update --image` do workflow faz o
  Cloud Run resolver os secrets, sem executar nada) e cada execução lê 2 vezes. Medido em
  25/09: 28 leituras de cada chave = 24 deploys × 1 + 2 execuções × 2, exato. O texto dizia
  "a cada execução", o que explicava só uma parte do volume. A seção traz a fórmula, os
  comandos e o que investigar quando a conta não fecha.

### Testes
- 11 novos (nova tentativa em timeout, 429 e 5xx; nenhuma em 403/404; desistência depois de
  uma; a nota sem a URL; nenhum teste de alcance chamando `requests` direto). Com a nova
  tentativa removida, 8 deles falham. Uma fixture zera a pausa nos testes, e a suíte do
  `doctor` caiu de 17 s para 2,6 s.

---

## [1.95.1] - 2026-09-25

A varredura que protege a regra "ausência não é zero" ganhou as duas formas que escaparam
na v1.94.1. Ao ser ligada, ela encontrou mais defeitos da mesma família em outras quatro telas.

### Corrigido
- **Valor × Volume: barras de variação anual inventadas.** O gráfico dava **0%** ("não
  variou") quando faltava o ano anterior e **−100%** quando faltava o ano atual. Em valores
  nominais, desenhava a troca de moeda como crescimento. Medido no PEVS sem correção, com
  dados de produção: barras de **+3.630% (1989), +971% (1990), +3.338% (1993) e +2.530%
  (1994)**. Agora o gráfico usa a mesma regra do resto do painel (`deltaPctIn`): ausência,
  base não positiva, anos não consecutivos e par que cruza uma reforma ficam sem barra. O
  card diz quais anos ficaram sem barra por causa da moeda ("Sem barra em 1989, 1990, 1993 e
  1994…"). Três testes antigos fixavam o 0% como contrato e foram reescritos.
- **Perfil do território: a trajetória descia a zero** nos anos que a correção não alcança.
  Na PAM em IPCA, 1974 a 1979 agora são lacuna. A variação do último ano dava −100% quando
  ele faltava e não recusava a troca de moeda; agora recusa e diz o motivo, como o Perfil do
  produto. O pico ignora os anos ausentes.
- **Comparativo entre produtos: ano parcial.** No COMEX, 2026 cobre 8 meses e a tabela o
  tratava como um ano cheio. Agora ela marca "Magnitude (2026, parcial)" e explica, com a
  regra do Visão geral, que passou a morar numa primitiva só (`anoParcial`). O Comparativo
  entre territórios usa a mesma primitiva.
- **Fluxos e Multi-fontes mostravam zero no lugar de "sem dado":** "US$ 0" como valor da
  maior origem e do maior destino, e "0% exportado" na UF mais interna. O `|| 0` na chamada
  desfazia o "—" que os formatadores já davam.

### Testes
- **Duas famílias novas na varredura** (`absenceGuard.test.js`): campo anulável zerado por
  `|| 0` fora de `Number(…)`, e cor decidida pelo sinal fora do `deltaColor`. Cada uma tem
  regex com casos de prova e uma lista de permissões com razão obrigatória, que reprova quando
  fica obsoleta. Linhas de ordenação ficam isentas por construção. Contraprova: rodando contra
  as versões anteriores dos arquivos, as duas pegam **as 8 linhas dos defeitos**, inclusive as
  três do Cruzamento de fontes corrigidas na v1.94.1. Os 11 testes de comportamento novos
  falham na v1.95.0.

### Documentação
- **CLAUDE.md:** a quinta regra de leitura (moeda e ano parcial), com o caso medido em
  produção, e as duas formas novas na regra da ausência.

---

## [1.95.0] - 2026-09-25

### Adicionado
- **"Comparar com outros" na Geografia**, ao lado do "Ver raio-x". O botão leva o que está
  selecionado no mapa para o Comparativo entre territórios, onde o pesquisador acrescenta os
  outros lugares. Antes, a comparação só se descobria pelo menu. O que o botão entrega:
  - município selecionado → o município; estado → o estado; região → **a região**, e não os
    7 ou 9 estados que entrar nela grava no filtro;
  - vários estados ou municípios marcados no filtro → todos eles ("Comparar os 2 estados");
  - no Brasil, sem nada selecionado → as 5 regiões que o mapa mostra ("Comparar as 5
    regiões");
  - uma lista acima do limite de 8 não é cortada (isso descartaria lugares calado): o botão
    entrega o nível acima.

  Diferente do raio-x, os filtros de produto ficam, porque o ponto é comparar lugares com a
  mesma cesta do mapa. A métrica e a escala escolhidas antes no comparativo também ficam; só
  os lugares são trocados. A regra está em `territoryCompare.fromMapFocus`, testada à parte.
  Verificado com dados de produção no servidor local, nos quatro níveis (Brasil, Norte, Pará,
  Portel), e em 375 px, onde os dois botões quebram em duas linhas sem estourar o card.

---

## [1.94.1] - 2026-09-25

### Corrigido
- **O Comparativo entre produtos publicava crescimentos de trilhões por cento.** Aberto no
  padrão (sem correção pela inflação), o PEVS mostrava "Madeira em tora +1.114.347.836.054%
  desde 1986, CAGR +83,8% a.a.", uma razão entre cruzados e reais. Encontrado ao verificar a
  v1.94.0, que tinha o mesmo defeito antes de chegar à tela. A tela agora segue a mesma regra
  do Comparativo entre territórios: índice, variação acumulada, CAGR e correlação do valor
  partem do primeiro ano da moeda atual, com o aviso de por quê. Medido no servidor local com
  dados de produção: madeira em tora +3.279% desde 1994, CAGR +12,5%. Rebanhos são medidos em
  cabeças, não têm moeda e não são recortados. Com uma correção pela inflação não há corte.
- **Perfil do produto:** a variação anual do valor recusava a ausência, mas não a troca de
  moeda. Com a janela terminando no ano de uma reforma, o último par comparava duas moedas.
  Agora recusa como o Visão geral e diz o motivo no subtítulo ("moeda mudou em 1994 — valores
  nominais não são comparáveis").
- **Cruzamento de fontes:** um extremo ausente virava 0 (`|| 0`), e a tabela publicava "−100%"
  de variação e de CAGR, uma queda que ninguém mediu. As duas células também coloriam com
  `x >= 0`, e como `null >= 0` é verdadeiro em JS, o "—" sairia verde. Agora a ausência chega
  à tela como "—" em cinza (`deltaColor`).

Varredura: das telas que calculam a partir de um ano-base, Produtividade e Rebanho medem
quantidade e são imunes. O cruzamento de fontes lê o PEVS já deflacionado e o comércio em
dólar, então a regra da moeda não se aplica lá. Contraprova: os 3 testes dos defeitos falham
na v1.94.0.

---

## [1.94.0] - 2026-09-25

Nova perspectiva: **Comparativo entre territórios**. Até aqui o painel respondia "o que este
lugar tem" (o raio-x) e "como estes produtos se comparam" (o comparativo de produtos), mas não
"como estes lugares se comparam".

### Adicionado
- **Comparativo entre territórios.** Coloca lado a lado até 8 territórios de qualquer nível, na
  mesma tela: regiões, estados e municípios misturados (Norte ao lado de Pará e de Portel, por
  exemplo). Os lugares são escolhidos na própria tela, com seletores próprios (chips de região,
  lista de estados e busca de município que ignora acentos), e não no filtro de geografia. O
  filtro diz sobre o que é o painel, e aqui é preciso poder pôr um município de outro estado na
  comparação sem estreitar o resto. Os filtros de produto, período, tabela SIDRA e nível de
  industrialização, a moeda e a correção valem normalmente. A tela mostra:
  - a evolução em valores ou em índice (base 100 num ano comum), em valor ou em quantidade, e só
    nas famílias que a cesta tem (toneladas e m³ nunca se somam);
  - uma tabela com o último ano, a variação acumulada, o crescimento médio ao ano e a
    participação no Brasil;
  - a correlação entre as variações anuais.

  Misturar níveis é permitido, e a tela avisa o que isso implica: a diferença de escala (com a
  sugestão do índice) e cada caso em que uma linha contém outra ("Pará está dentro de Norte: a
  linha de Norte já inclui a de Pará"). O município só é oferecido nos bancos que têm esse grão
  (as três pesquisas do IBGE). No COMEX a tela diz "Este banco não tem dados por município." Sem
  escolha, ela abre com os três maiores estados do banco (PEVS: Minas Gerais, Paraná e São
  Paulo; COMEX: Mato Grosso, Paraná e Goiás).
- **A seleção viaja no link** (`tc`, `tm`, `tx`), então recarregar ou compartilhar reabre a mesma
  comparação. "Nenhum ainda" e "esvaziei de propósito" são estados diferentes: o segundo grava
  `tc=-` e recarrega vazio, em vez de trazer os três estados padrão de volta.
- **CSV do comparativo:** uma linha por ano e território, com todas as métricas na unidade base
  (valor, t, m³, un), para o arquivo não depender de qual botão estava ligado. A lacuna do
  deflator sai como célula vazia, nunca como 0.

### Corrigido antes de chegar à tela (medido no servidor local, com dados de produção)
- **Valores nominais atravessando reformas monetárias.** A primeira versão publicava
  "+3.265.734.304.470% desde 1986" no PEVS sem correção, uma razão entre cruzados e reais.
  Agora o índice, a variação acumulada, o crescimento médio e a correlação partem do primeiro
  ano da moeda atual (1994), e a tela diz por quê: Minas Gerais passa a +2.452% desde 1994.
  As quantidades não têm moeda e ficam de fora da regra, e numa correção pela inflação não há
  corte (IGP-DI: base 1986, Norte −71%). A regra está em `currentEraStart`, ao lado do
  `spanComparable`, que já recusava a mesma razão nas outras telas.
- **Ano parcial.** No COMEX, 2026 cobre 8 meses. Segue a regra do Visão geral: a tabela usa a
  janela escolhida, marca "Em 2026 (parcial)" e explica que a comparação com anos completos não
  é direta. A participação no Brasil não é afetada, porque todos os territórios cobrem os mesmos
  meses.
- **A faixa "Filtros ativos", a confirmação do CSV e a citação ABNT diziam "Geografia: Brasil"**
  numa tela em que o filtro de geografia não vale. As três agora nomeiam os territórios
  comparados ("Territórios: Mato Grosso, Paraná, Goiás"), lidos de uma função só
  (`selectionLabels`).
- **A confirmação do CSV ganhou dois motivos de recusa:** nenhum território escolhido (o
  genérico mandaria "ampliar a geografia", o que aqui não faz nada) e território ainda
  carregando (o arquivo sairia sem ele, calado).

Contraprova: cinco regras quebradas de propósito (contenção, ausência somada como zero,
participação sobre o ano errado, seleção esvaziada perdida no link, CSV com lugar carregando),
e cada uma derruba ao menos um teste.

---

## [1.93.8] - 2026-09-25

### Corrigido
- **No Brasil, "Editar filtros → Aplicar" sem mudar nada trocava o mapa de regiões pelo de
  estados.** Relatado passo a passo e reproduzido na mesma sequência (abrir o painel, escolher
  o IBGE PEVS, a Geografia, "Editar filtros", "Aplicar"): o mapa passava de "Distribuição por
  região" para "Distribuição por UF", com a trilha ainda em "Brasil". O menu devolvia as cinco
  regiões como uma lista, e a Geografia decide o nível do mapa com a regra "há região no
  filtro, então mostre os estados". Cinco regiões são o Brasil inteiro. Duas correções:
  - o menu devolve "sem recorte de região" quando todas estão marcadas, como já fazia com os
    estados e os produtos (a fonte do defeito);
  - o nível do mapa trata as cinco regiões como Brasil, uma defesa para qualquer outro caminho
    que produza a mesma lista.

  Recortes de verdade não mudam: uma ou quatro regiões continuam levando ao mapa de estados.
  A v1.93.7 corrigiu o mesmo "Aplicar" dentro de uma região e de um estado, mas não tinha sido
  testada a partir do Brasil, e era dali que o relato partia. Contraprova: os 2 testes do
  defeito falham no código anterior.

---

## [1.93.7] - 2026-09-25

A trilha "Brasil › região › estado" da Geografia deixa de mudar sozinha, e o "Ver raio-x"
passa a mostrar tudo o que o lugar tem.

### Corrigido
- **"Editar filtros → Aplicar", sem mudar nada, alterava a geografia.** O menu decidia se uma
  subdivisão (mesorregião, microrregião, região intermediária, imediata, município) era um
  recorte comparando a seleção com o Brasil inteiro. Todas as 6 mesorregiões do Pará são
  menos que as 137 do país, então viravam recorte. Reproduzido com cliques, no servidor de
  desenvolvimento e no build de produção: "Brasil › Norte › Pará" virava "Brasil › Norte › Pará
  › 56 recortes › 144 municípios", e "Brasil › Norte" virava "… › 168 recortes › 450
  municípios", com todas as listas gravadas na URL. Agora um recorte só existe quando deixa de
  fora algo que os estados escolhidos poderiam mostrar. A mesma regra vale para o selo "recorte
  ativo", para o cabeçalho do menu e para o que ele devolve.
- **Recarregar a página ou abrir um link perdia a região.** A URL guardava o estado (`st=PA`),
  mas não a região, e "Brasil › Norte › Pará" voltava como "Brasil › Pará", exatamente a tela
  relatada. A região agora viaja na URL (`rg`), e todas as regiões juntas continuam sem
  aparecer (não são recorte). Verificado no navegador: recarregada, a trilha continua "Brasil ›
  Norte › Pará", e aplicar sem mudanças também a mantém.
- **Um "Aplicar" num banco do IBGE gravava `rp=ALL` (país reporter = mundo) na URL.** O filtro de
  país só existe no COMTRADE. Nos outros bancos, o universo de países fica vazio, e o "Brasil"
  padrão do rascunho virava "mundo". Hoje era inofensivo (trocar de banco zera o filtro), mas é
  o mesmo defeito: aplicar sem mudar não pode alterar nada. O menu agora devolve o valor que
  recebeu.

### Alterado
- **"Ver raio-x" abre o Perfil do território com todos os produtos.** O raio-x responde "o que
  este lugar tem", e herdava a cesta da Geografia: com um produto filtrado, dizia que o Pará
  produz um produto. O botão agora limpa os três filtros que restringem produtos (cesta, tabela
  SIDRA e nível de industrialização) e mantém a geografia. Abrir o Perfil do território pelo
  menu lateral continua respeitando o filtro escolhido, porque ali o filtro é o universo da
  análise.

### Testes
- Aplicar sem mudanças em "Brasil › Norte › Pará" devolve a mesma região e o mesmo estado, sem
  subdivisões nem municípios. Um recorte de verdade continua sendo gravado. Nenhum `rp` aparece
  num banco sem esse eixo. A região vai e volta pela URL, e o raio-x limpa os produtos e mantém
  o lugar. Contraprova: 6 dos 7 testes novos falham no código anterior (o sétimo protege o que
  não podia mudar).

---

## [1.93.6] - 2026-09-25

### Alterado
- **A exportação CSV da tela de Qualidade traz a coluna `marca`, e não mais `flag`.** É o nome
  que a tela usa desde a v1.93.0. O conteúdo não muda: a coluna traz o código técnico da marca
  (`OK`, `UNSCORED`…), e `descricao` traz o rótulo em português. Quem tiver planilha ou script
  que leia a coluna pelo nome `flag` precisa trocar para `marca`.

---

## [1.93.5] - 2026-09-25

Correção de uma afirmação da v1.93.1, encontrada no teste visual dos mapas.

### Corrigido
- **O observador de tamanho que a v1.93.1 acrescentou aos mapas era redundante, e a razão dada
  para ele estava errada.** A v1.93.1 afirmou que o maplibre só acompanhava a janela, e que
  abrir o painel de filtros deixava o canvas no tamanho antigo. O maplibre 6.10 (a versão
  instalada) já observa o próprio contêiner (`trackResize`, ligado por padrão). O defeito
  nunca existiu, e não tinha sido reproduzido antes da "correção". Na prática, cada mudança de
  largura do cartão redimensionava o mapa duas vezes.
  - O `trackContainerSize` saiu de `maplibreLoader.js` e dos dois mapas.
  - Verificado no navegador, com o código já sem o observador próprio: estreitando o cartão
    de 1.167 para 642 px, sem mudar a janela, o canvas foi junto (642 px, 963 px internos com
    densidade 1,5), e voltou a 1.167 px quando a largura foi restaurada.
  - Os testes dos dois mapas agora exigem que o mapa não seja criado com
    `trackResize: false`, porque é desse padrão que o comportamento depende.
  - A entrada da v1.93.1 ganhou uma nota apontando para esta correção.

---

## [1.93.4] - 2026-09-25

Textos do Cadastro de produtos, do menu de filtros e da tela de Qualidade: três afirmações
erradas corrigidas, e o jargão e o inglês que ainda sobravam trocados por linguagem simples.

### Corrigido
- **O Cadastro prometia que uma edição valia "na próxima reconstrução diária dos dados (por
  volta das 08:30)".** O build de produção deixou de ser diário em 2026-08-26 e roda às segundas
  e quintas (`cron: '30 11 * * 1,4'`), e o GitHub o inicia de 3h35 a 9h58 depois do disparo. A
  frase ficou errada por um mês, em quatro cópias (duas confirmações, o rodapé da ajuda e o aviso
  depois de salvar), e um teste fixava a palavra "diária". Agora uma constante só diz "no
  próximo processamento dos dados, que roda às segundas e quintas-feiras e costuma terminar à
  tarde", e `tests/test_cadastro_latency_matches_cron.py` lê o cron do workflow e falha se a
  frase citar outros dias. Contraprova: no código anterior os dois testes falham.
- **O rodapé do menu de filtros dizia "Atualização diária às 06h00 BRT"** quando a API não
  trazia a data da última atualização. Isso não vale para nenhum banco (a busca é semanal e o
  processamento, duas vezes por semana). Sem a data, o rodapé agora não afirma nada. Com ela,
  diz "Dados atualizados em …", no lugar do inglês "Refresh".
- **A nota do rebanho na tela de Qualidade dizia que a marca era "OK vs quantidade ausente".**
  Desde a v1.73.0 o rebanho fica como Sem base para avaliar (ou Sem quantidade, quando falta a
  contagem). A nota agora diz isso.

### Alterado
- **Cadastro de produtos em linguagem simples.** Saíram "camada Gold", "pipeline", "órfãos no
  Gold" e "somente-adição", e os travessões. No lugar entram "base do painel", "o sistema", "os
  dados continuam guardados" e "Nada aqui apaga dados". Isso vale para a introdução, a ajuda
  "Como ler esta tabela", as confirmações, os títulos de status e os avisos.
- **"Flag" virou "marca" em todo texto visível**, como já são chamados os rótulos desde a
  v1.93.0: "O que significa cada marca?", "Distribuição das marcas", "Participação de cada
  marca" (era "Share por flag"), o menu de filtros, o Panorama, a tela de Saúde e a descrição da
  perspectiva. O nome técnico da coluna, `data_quality_flag`, continua onde é citado como coluna.
- O gráfico de evolução mostra "% sem ressalva" em vez de "% OK".

---

## [1.93.3] - 2026-09-25

A regra "ausência não é zero" ganha, no frontend, a forma que a varredura JS não enxergava:
a mesma que a v1.92.3 fechou no Python.

### Corrigido
- **Seis pontos mostravam "0" onde falta valor**, pela forma `Number(x) || 0` ou
  `Number(x || 0)`, que converte a ausência em medida antes de qualquer conta:
  - **Parceiros, ranking de Volume:** um parceiro que declara valor e não declara peso líquido
    (o COMTRADE tem 79 mil linhas assim) aparecia com "0 t", como se não tivesse embarcado
    nada. Agora aparece "—". O formatador `_nf` também devolve "—" para valor ausente.
  - **Fluxos:** uma rota sem valor aparecia como "US$ 0". Agora "—".
  - **Sazonalidade:** o valor não numérico de uma célula virava zero (a célula nula já era
    tratada, o resto não). Agora vira lacuna e "sem valor nesta convenção".
  - **Tooltips padrão do mapa de calor mês × ano e do Sankey:** "0 US$" para uma célula ou
    um nó sem valor. Agora "sem dado". Um zero medido continua zero.

### Adicionado
- **Quarta família na varredura `absenceGuard.test.js`:** `Number(x) || 0` e `Number(x || 0)`.
  As três famílias anteriores olhavam divisão, aritmética sobre campo anulável e `.toFixed`, e
  esta forma não é nenhuma delas. Contraprova: rodada contra o código anterior, a varredura
  acusa exatamente as seis linhas corrigidas. Quatro pontos ficam registrados com o motivo,
  porque não mentem: o ângulo das fatias do `Donut`, a escala do eixo e o zero medido do
  `StackedBars`, e o total do `fmtUsdShort`. Um autoteste prova que a regex pega as formas
  conhecidas e ignora um piso não zero (`|| 0.5`).
- Testes de comportamento: o parceiro sem peso mostra "—", e o Sankey diz "sem dado" para o nó
  sem valor e "0 US$" para o zero medido.

---

## [1.93.2] - 2026-09-25

O backup passa a cobrir a única tabela do pipeline que nenhum build consegue recriar.

### Corrigido
- **`serving_quality_history` ficava fora de todo backup.** A tabela (v1.91.0) acumula o donut
  de qualidade de cada build (`full_refresh=false`), e é contra ela que o alarme
  `quality-drift` do `doctor` compara os builds. O Gold se reconstrói com um `dbt build`, a
  curadoria já estava coberta, mas uma linha perdida desta tabela é um build perdido. O
  snapshot de 2026-09-25 02:30 UTC tinha o Gold e as 12 tabelas da curadoria, e não ela.
  Agora o `backup-gold` copia as tabelas de `backup.HISTORY_TABLES` para `_history/`, e o
  manifesto registra `history_table_count`.

### Adicionado
- **Checagem `history-backup` no `doctor`**, com o mesmo contrato da `curation-backup`: falha
  quando o snapshot mais recente é anterior à cobertura (chave ausente), e aceita 0 como
  "coberto, vazio". As duas passam a ler o manifesto pela mesma função.
- **Teste estrutural**: todo modelo dbt com `full_refresh=false` tem de estar em
  `HISTORY_TABLES`. Foi a falta dessa regra que deixou a tabela um dia sem proteção.

---

## [1.93.1] - 2026-09-24

Os mapas (UF e município) ficaram mais robustos e mais leves, e os testes deles deixaram de
falhar de vez em quando.

### Corrigido
- **O mapa de municípios ficava em branco num navegador sem WebGL.** Os dois `catch` que
  deveriam mostrar "Mapa indisponível neste navegador." chamavam `setFailed`, uma função que
  esse componente nunca declarou. O `ReferenceError` escapava como promessa rejeitada e a
  área do mapa ficava vazia, sem aviso, justamente no caso para o qual o aviso existe.
- **A legenda mostrava faixas que nenhum polígono usava.** Ela distribuía os valores pela
  posição no array ordenado, enquanto a cor vinha de `indexOf`, que dá a todos os valores
  empatados a faixa do primeiro. Com empates, comuns entre municípios pequenos (muitos
  registram R$ 1 mil ou R$ 2 mil), a legenda listava faixas vazias e punha valores numa
  faixa cuja cor eles não tinham. Agora a legenda usa a mesma função que pinta.
- **Os popups mostravam "0" para um valor ausente.** `Number(v) || 0` transformava a ausência
  em zero, a regra "ausência não é zero" de novo. Agora uma UF ou um município com registro e
  sem valor diz "sem dado". Um zero medido continua zero.
- **Os testes dos mapas falhavam de vez em quando na suíte completa.** Cada teste reimportava
  o CSS do maplibre, que o Vite transformava de novo, dentro de uma espera de 1 s. Com a
  máquina carregada, a espera estourava. O CSS agora é simulado nos testes, e as esperas por
  carregamento de módulo têm folga de 5 s. Três rodadas completas seguidas passaram (1.339
  testes cada).

### Alterado
- **Os mapas não repintam mais quando nada mudou.** A tela de Geografia reconstrói os dados
  num array novo a cada render, e os mapas recalculavam as faixas e reenviavam ao maplibre
  uma expressão de cor com uma entrada por município (853 em MG), redesenhando a camada
  inteira. A escala agora depende do conteúdo (código e valor de cada linha), não da
  identidade do array. Pelo mesmo motivo, a lista de UFs em foco deixou de reiniciar a
  animação de enquadramento a cada render.
- **O maplibre é carregado uma vez por sessão** (`charts/maplibreLoader.js`), e não a cada
  mapa montado. As notas sobre por que `.default` e `?url` quebram a produção foram junto.
- **O mapa acompanha o tamanho do contêiner**, e não só o da janela. Abrir o painel de
  filtros ou refluir o card deixava o canvas no tamanho antigo, esticado ou cortado, com o
  clique caindo no polígono errado. **(Errado, ver v1.93.5:** o maplibre 6 já acompanhava o
  contêiner, o defeito não existia e este observador só duplicava o trabalho.)
- **Uma só espera pelo `idle` do mapa**, que pinta os dados mais recentes. Antes, cada render
  antes do mapa assentar enfileirava a própria pintura, e todas rodavam em ordem.
- Os nomes nos popups são escapados antes de ir para o HTML.

---

## [1.93.0] - 2026-09-24

As marcas de qualidade ganham nomes que dizem o que a linha é, sem precisar de tradução.

### Alterado
- **Os 14 rótulos foram renomeados.** Vinham da planilha Contrato de Dados e precisavam ser
  decifrados: "Normais" não dizia que a linha tinha sido conferida, e "(válido)" soava como
  uma garantia que o detector não dá.

  | marca | antes | agora |
  |---|---|---|
  | `OK` | Normais | Sem ressalva |
  | `UNSCORED` | Não avaliada | Sem base para avaliar |
  | `OUTLIER_VALUE` / `_QUANTITY` | Valor atípico (válido) / Quantidade atípica (válida) | Valor muito alto / Quantidade muito alta |
  | `PROBLEMATIC_VALUE` / `_QUANTITY` | Valor / Quantidade problemática (provável erro) | Valor provavelmente errado / Quantidade provavelmente errada |
  | `ISOLATED_SPIKE` | Pico isolado no tempo | Pico num único ano |
  | `MISSING_VALUE` / `_QUANTITY` / `_WEIGHT` | Valor financeiro ausente / Quantidade ausente / Peso ausente | Sem valor / Sem quantidade / Sem peso |
  | `INCOMPLETE` | Incompleto | Sem valor nem quantidade |
  | `AREA_INCONSISTENT` | Área inconsistente (plantada < colhida) | Área plantada menor que a colhida |
  | `INFERRED_QUANTITY` / `_VALUE` | Quantidade inferida / Valor financeiro inferido | Quantidade estimada / Valor estimado |

  "Sem ressalva" e "Sem base para avaliar" repetem as palavras do indicador da tela de
  Qualidade ("Linhas examinadas sem ressalva", "X% sem base para avaliar"). Os ids no Gold não
  mudam, então filtros do Looker e links antigos continuam valendo.
- O glossário, o perfil de produto e o README usam os nomes novos.

### Adicionado
- **Teste de paridade dos rótulos** (`tests/test_flag_label_parity.py`). Os rótulos vivem em
  duas cópias, `data.js` no frontend e `serializers._FLAG_LABEL_PT` na API, e nada as
  comparava. Uma marca renomeada só num lado apareceria com dois nomes na mesma tela. O teste
  também recusa "válid" e "normal" num rótulo.

---

## [1.92.3] - 2026-09-24

A regra "ausência não é zero" ganha, no lado Python, a forma que a varredura não enxergava.

### Corrigido
- **`float(x or 0)` não converte mais um valor ausente em zero antes de uma divisão.** A
  varredura `tests/test_absence_guard.py` procurava `x if den else 0` e `or 1` no
  denominador, e deixava passar a mesma ausência escrita no NUMERADOR. Estava em
  `seam_base._xyear`, que alimenta a fatia de mercado, o coeficiente de exportação, o espelho
  comercial, o preço FOB e o valor agregado. Um ano sem valor virava 0 e sairia como "0% do
  mercado" ou "US$ 0/kg". Agora o ano sem valor fica fora do mapa e vira lacuna, porque todo
  consumidor já cruza os anos ou lê com `.get`. O mesmo vale para os pontos das séries do
  cruzamento de fontes (`_cross_points`) e para o preço de exportação, que agora sai `None`
  quando falta o valor, e não só quando falta o peso.
- **Nenhum número muda hoje.** As somas anuais de valor e peso do COMEX e do COMTRADE nunca
  vêm NULL, então o defeito estava imune pelo DADO. A mudança o torna impossível pela
  construção, que é a lição que o projeto já tinha registrado para o COMEX sem peso.

### Adicionado
- `measures.present` e `measures.scale_present`, as contrapartes Python de ler uma medida e de
  trocar de escala preservando a ausência (a segunda espelha `scalePresent` do
  `seriesUtils.js`).
- A varredura recusa `float(x or 0)`, e um teste prova que a regex pega as formas conhecidas.
  Ela achou mais um caso ao ser ligada, `doctor._check_quality_drift`, que ficou registrado
  com o motivo: o `share` ali é razão de contagens de uma linha que só existe com contagem ≥ 1,
  e nunca vem NULL. Os outros três registrados são TOTAIS (produção e exportação por UF, soma
  do valor por par regime × fluxo), onde somar os presentes é a leitura certa.

---

## [1.92.2] - 2026-09-24

Uma ressalva que a v1.92.1 tinha cortado volta às legendas, e o glossário ganha o mesmo
tratamento de linguagem simples, com um erro de sentido corrigido no caminho.

### Corrigido
- **A legenda de "Valor atípico" e "Quantidade atípica" voltou a dizer que a margem é larga.**
  Ao simplificar o texto, a v1.92.1 trocou "dentro de 100× da mediana, faixa larga" por "o
  preço por unidade continua dentro do esperado", que promete mais do que o detector faz. O
  detector só pede que o preço fique a menos de 100 vezes do típico. Remedido em produção,
  com o detector atual, os atípicos cujo preço está 10 vezes ou mais longe do típico são
  COMTRADE 460 de 4.671 (9,8%), COMEX 152 de 3.030 (5,0%), PEVS 30 de 1.531 (2,0%), PAM 52 de
  4.994 (1,0%) e PPM 11 de 11.773 (0,1%). O texto diz isso de novo, e um teste exige a
  ressalva. Os rótulos "(válida)" e "Normais" ficam, porque são o vocabulário da planilha
  Contrato de Dados. "(válida)" ali é o nome da categoria "tratada como número real", não uma
  garantia.
- **O verbete "Deflacionar" dizia o contrário do que acontece.** Afirmava que, sem correção,
  um valor de 1990 "parece muito maior" que o de hoje. É o inverso: os preços subiram, então o
  valor antigo na moeda da época parece muito menor do que era. Um teste trava o sentido.

### Alterado
- **O verbete `data_quality_flag` do glossário deixou de copiar a legenda.** Cada um dos cinco
  bancos tinha uma cópia de 183 a 235 palavras, e a cópia ficou para trás quando a legenda foi
  corrigida (ainda chamava o atípico de "em geral um gigante de verdade"). Agora cada verbete
  diz o que a coluna é, o que é próprio daquele banco e remete à perspectiva Qualidade dos
  dados, com 78 a 104 palavras. Um teste limita o tamanho e exige a remissão.
- **Os textos de correção pela inflação foram reescritos em linguagem simples**, no glossário
  (colunas `val_*`, "Valor nominal × valor real", "Corrigir em qual economia?", os índices e
  "Moeda") e na frase que a faixa de convenções mostra sob o valor. Sai "deflacionado", sai o
  travessão. Os verbetes de comércio exterior passam a dizer que o índice oferecido em dólares
  é o CPI, que o painel usa desde a v1.88.0. O de "IPCA · IGP-M · IGP-DI" passa a dar o ano em
  que cada índice começa. No total, o glossário caiu de 4.343 para 3.832 palavras e de 96 para
  46 travessões.

### Documentação
- `README.md`: a taxonomia tem 14 valores, 12 emitíveis (dizia 13 e 11 desde a v1.92.0).
- `docs/looker_studio_setup.md`: o filtro padrão mantém `ISOLATED_SPIKE` e explica por quê.
- `PLANS/quality_outliers_and_visibility_gate.md`: nota com o que mudou depois do desenho
  (IGP-DI, piso, `MISSING_WEIGHT` no COMTRADE, `ISOLATED_SPIKE`).

---

## [1.92.1] - 2026-09-24

O bloco "O que significa cada flag?" da tela de Qualidade ficou mais fácil de ler e deixou de
desperdiçar espaço.

### Alterado
- **Os textos das 14 marcas foram reescritos em linguagem simples**, como parágrafo corrido,
  sem travessões e sem listas com dois-pontos. Saíram termos como "preço implícito",
  "mediana" e "piso de materialidade"; no lugar entram "preço por unidade", "preço típico do
  produto" e "registro pequeno demais". O conjunto encolheu de 1.067 para 684 palavras, e a
  explicação mais longa ("Não avaliada") caiu de 180 para 90, o que deixa os tamanhos mais
  parecidos. Um teste impede que um travessão ou dois-pontos volte a uma legenda.
- **As marcas foram organizadas em quatro grupos**, cada um com um título: "Conferidas pelo
  sistema", "Sem como conferir", "Dados que faltam ou não batem na fonte" e "Reservadas para
  o futuro". Uma frase de introdução explica o que as marcas dizem.
  - Os grupos vêm de `window.QUALITY_FLAG_GROUPS` (`data.js`), e um teste exige que cada marca
    esteja em exatamente um grupo.
  - Uma marca que nenhum grupo liste aparece em "Outras marcas", em vez de sumir da legenda.
- **Colunas de fluxo contínuo no lugar da grade de duas colunas.** Na grade, os dois itens de
  uma mesma linha dividiam a altura, e um parágrafo curto ao lado de um longo deixava um vão
  embaixo. Agora cada item encaixa logo abaixo do anterior. Medido no navegador: 12 px entre
  itens, 24 px entre grupos e nenhum vão no meio. No celular, fica uma coluna só.

---

## [1.92.0] - 2026-09-24

Um segundo detector de qualidade, que olha a **série no tempo** em vez do preço. O caso que o
motivou está em `docs/divergencias_de_conteudo.md`: Ortigueira e Telêmaco Borba (PR) registram
madeira em tora nativa só em 2011, a exatamente R$ 100/m³. As duas linhas eram `OK`, porque o
preço é plausível, e juntas fazem 46,8% da madeira nativa do Paraná naquele ano.

### Adicionado
- **Tag `ISOLATED_SPIKE`, "Pico isolado no tempo"** (IBGE: PAM, PEVS, PPM;
  `macros/isolated_spike.sql`). Marca a linha que cumpre as quatro condições:
  - tem valor num ano só, sem produção no ano anterior nem no seguinte, no mesmo município e
    produto;
  - vale ≥ R$ 100 mil;
  - o total do seu estado naquele ano é ≥ 1,5× a média dos dois anos vizinhos, e ambos têm
    produção;
  - os registros isolados daquele estado e ano, **somados**, explicam ≥ metade do excesso.

  A soma é o que pega municípios vizinhos errando juntos: sozinho, Ortigueira explica 56% do
  salto do Paraná e Telêmaco Borba 34%. A "série estabelecida" deixa de fora a soja plantada
  num ano só no Ceará, onde dominar o estado não significa nada.
- **Posição na cascata:** depois de `PROBLEMATIC_*` e antes de `OUTLIER_*`. Um preço 100×
  fora é evidência mais forte e mantém o nome.
- **Regra medida antes de escrita:** 138 linhas em 60 saltos estaduais (PEVS 81, PAM 52,
  PPM 5). Entre elas, 5 municípios de Pernambuco com exatamente 1.500 de abacaxi em 2010, e
  1.000.000 m³ de lenha em Paragominas em 2002.
- **Variáveis:** `quality_isolated_spike` (liga/desliga só esta tag), `quality_spike_jump`
  (1,5) e `quality_spike_explained` (0,5). A tag fica sob o mesmo gate da Q1, então o modo
  legado não muda.
- **A taxonomia passa de 13 para 14 tags:** rótulo pt-BR, legenda, cor e série temporal na
  tela de Qualidade, glossário, `accepted_values`, README, contrato de dados e CLAUDE.md.

### Verificação
- Antes do código, a regra foi rodada sobre o Gold de prod e deu o gabarito: 137 linhas
  mudariam de tag (PAM 51 `OK`, PEVS 79 `OK` + 2 `OUTLIER_VALUE`, PPM 5 `OK`). A 138ª, a
  banana de Tacima (1995), já é `PROBLEMATIC_VALUE` e mantém a tag.
- O build de dev (`--defer` sobre o Silver de prod) mudou **exatamente essas 137 linhas**,
  sem nenhuma outra mudança e sem linha criada ou perdida.
- Os 2 testes unitários do PEVS, que executam o SQL novo, passam.
- Depois do merge, o alarme `quality-drift` vai registrar a tag nova aparecendo. É a mudança
  deliberada desta versão.

---

## [1.91.1] - 2026-09-24

Documentação da investigação dos municípios sem extração no PEVS, e o segundo caso do
registro de divergências de conteúdo. Nenhum número muda. A legenda de `MISSING_VALUE` fica em
`frontend/src/`, então esta versão leva Release pela política do `CONTRIBUTING.md`.

### Documentação
- **O `...` de um município inteiro no PEVS quer dizer "nenhuma extração vegetal registrada no
  ano".** Não é produção escondida nem falha de coleta:
  - No total da tabela 289 do SIDRA, o IBGE publicou `-` (zero) para 2 municípios em 2000, 6
    em 2010 e nenhum em 2020. Quem não extraiu nada aparece como `...`.
  - Em 2020, são 1.948 municípios assim no nosso Silver e 1.948 no total do SIDRA.
  - O crescimento de ~1.200 para ~1.960 por ano é real: a extração, sobretudo de lenha, saiu
    de 77% dos municípios do Sudeste (427 → 1.178 entre 1997 e 2024) e de parte do Sul.
  - Os totais do painel não têm viés, porque `...` e zero somam o mesmo.

  Registrado no § A9 do relatório da auditoria, com a consulta. A legenda de `MISSING_VALUE` e
  o README passam a dizer isso.
- **`docs/divergencias_de_conteudo.md`: segundo caso.** Ortigueira e Telêmaco Borba (PR)
  lançam madeira em tora na tabela da extração **nativa** só em 2011: 200.000 e 123.500 m³,
  ambos a exatamente R$ 100/m³, com `...` antes e depois, enquanto a silvicultura dos dois soma
  centenas de milhões todo ano.
  - É provavelmente madeira plantada lançada na tabela errada, e está assim no próprio SIDRA.
  - São **46,8% da madeira nativa do Paraná em 2011**: a série estadual salta de 351 mil m³
    para 691 mil e volta a 313 mil.
  - O detector de preço não marca, porque R$ 100/m³ é plausível. É o primeiro caso achado pela
    série no tempo, e não pelo preço; a introdução do registro passa a descrever os dois
    caminhos.

---

## [1.91.0] - 2026-09-24

O donut de qualidade passa a ser vigiado ao longo do tempo. A auditoria de hoje (§ A6) mostrou
que a correção de 1985 levou os PROBLEMÁTICOS da PAM de 223 para 4 em 27/06 sem que nada
notasse, porque o donut é reconstruído a cada build e nenhum lugar guardava o que ele dizia
antes. Por três meses, a documentação carregou os números antigos.

### Adicionado
- **`serving_quality_history`**: a cada build, uma cópia de `serving_quality_by_source`,
  carimbada com `built_at` e o `invocation_id` do dbt (~31 linhas por build).
  - É só de acréscimo: incremental sem `unique_key`, e com `full_refresh=false` para que o
    `--full-refresh` do workflow de prod nunca o apague. É a única tabela do projeto que não se
    recomputa a partir das fontes.
  - Verificado em dev: três builds seguidos, o último com `--full-refresh`, deram três cópias.
- **Check `quality-drift` no `embrapa doctor`.** Avisa (⚠, nunca falha) quando uma tag de um
  banco, entre dois builds:
  - muda a fração de linhas ou de valor em ≥ 2 p.p.;
  - muda a contagem em ≥ 3×, com ≥ 20 linhas de diferença (o critério que pega as tags raras:
    223 → 4 moveu a fração em só 0,02 p.p.);
  - ou aparece/some com ≥ 20 linhas.

  Compara **todos os pares de builds dos últimos 14 dias**, e não só o último: o `doctor` roda
  sob demanda, e um aviso que só olhasse o último par sumiria no build seguinte.
- **Backtest nos 32 backups do Gold** (05/07 a 24/09, contagem de linhas): o alarme teria
  tocado exatamente nas 4 releases que mudaram a taxonomia (v1.17.0, v1.49.0, v1.73.0 e
  v1.90.0) e em nenhum dos 27 intervalos de só ingestão.

### Documentação
- CLAUDE.md, ARCHITECTURE.md, `docs/gold_data_model.md`, `docs/testing.md` e a seção A6 do
  relatório da auditoria.

### Testes
- 14 testes do check, com as mudanças medidas como casos: a queda de 1985, a v1.89.0 só no
  valor, a v1.90.0 nas frações, e tags que aparecem e somem. Mais a invariante de que o
  histórico é só de acréscimo e sobrevive a `--full-refresh`.

---

## [1.90.2] - 2026-09-24

Só comentários e documentação. Nenhum número muda: os arquivos de `dbt/` tocados são
comentários, por isso esta versão não leva Release.

### Documentação
- **Explicada a "queda" das taxas de PROBLEMÁTICO** que a auditoria (A6) tinha deixado como
  "causa não investigada". Reconstrução feita a partir dos backups do Gold, consultados direto
  no GCS. **Não houve regressão no detector:** a macro ficou idêntica de 27/06 a 24/09.
  - **COMEX, PEVS e COMTRADE:** o comentário do `dbt_project.yml` guardava as taxas medidas
    **sem** o piso de materialidade (COMEX 0,193% e PEVS 0,003% se reproduzem exatamente no
    backup de 05/07). Com o piso, que é como o Gold sempre rodou, os três são estáveis desde
    julho.
  - **PAM e PPM: a queda foi real, e foi o detector funcionando.** A validação de 26/06 rodou
    antes da correção de 1985 (`80464a3`, no mesmo dia). O IBGE rotula o valor de 1985 como
    "Mil Cruzeiros", mas em magnitude de Cruzados, e o ano inteiro ficava 1.000× pequeno.
    Das 223 linhas que o detector marcou na PAM, 219 eram soja de 1985, com valor exatamente
    1.000× menor que depois da correção. Corrigido, a PAM caiu para 4 linhas e a PPM de 8
    para 1.
- `docs/audits/qualidade_dados_audit_2026-09-24.md` § A6 traz a explicação e a consulta que a
  prova. O `dbt_project.yml` e o cabeçalho de `quality_outlier_ctes.sql` deixam de dizer
  "causa não investigada".
- `PLANS/quality_outliers_and_visibility_gate.md`: nota de correção na tabela de validação.
  Ela chamava de "*genuine typos*" as 223 linhas da PAM, que eram um erro de pipeline — o
  primeiro que o detector encontrou.

---

## [1.90.1] - 2026-09-24

Só documentação, sem Release (política em `CONTRIBUTING.md`). Corrige um efeito colateral
da v1.90.0 num texto que ela não tocou.

### Documentação
- **O filtro padrão recomendado para o Looker Studio passou a descartar valor legítimo.**
  `docs/looker_studio_setup.md` mandava excluir `MISSING_WEIGHT` (e as demais tags de
  ausência). Até a v1.89.0 isso não tirava nada, porque só o COMEX usava a tag e tinha 0
  linhas. Desde a v1.90.0 ele tira as 79.536 linhas do COMTRADE com valor e sem peso, que são
  **3,83% do valor** do banco: o valor está certo, só não dá para calcular o preço por quilo.
  - A recomendação passa a ser a do README: excluir só `PROBLEMATIC_VALUE` e
    `PROBLEMATIC_QUANTITY`. Os dois documentos se contradiziam desde a v1.72.0.
  - A mesma seção deixa de dizer que filtrar `= OK` corta os anos antes de 1980 (o detector
    os examina desde a v1.90.0) e troca o 66,3% da PAM pelo 58,9% atual.
  - Quem tem um relatório montado com o filtro antigo deve revisá-lo.
- Skill `dbt-workflow`: a macro `data_quality_flag` estava descrita com a taxonomia de 4
  valores anterior à Q1; ganhou a descrição atual e uma linha para `quality_outlier_ctes`.

### Operação
- Snapshot do Gold e do `research_inputs` depois da v1.90.0, como o CLAUDE.md pede a cada
  release que muda o Gold: `gs://embrapa-dashboard-commodities-datalake/backups/run=20260924T181218Z/`.
  São 6 tabelas do Gold e 12 de curadoria (~534 MB), mesma estrutura do anterior. O snapshot
  de 2026-09-23 18:00 UTC continua disponível como ponto de retorno para antes das v1.89.0 e
  v1.90.0.

---

## [1.90.0] - 2026-09-24

As três mudanças do detector de qualidade que a auditoria de hoje propôs e o mantenedor
aprovou (`docs/audits/qualidade_dados_audit_2026-09-24.md`, § A2, A4 e A5). Diferente da
v1.89.0, esta **muda tags de propósito**. A prova é que o diff bateu com uma previsão feita
antes do código: a reconstrução do detector com as três mudanças sobre o Gold de prod deu uma
matriz "tag antiga → tag nova"; o build de dev, comparado com o prod linha a linha, reproduziu
as 37 transições uma a uma, sem nenhuma linha criada ou perdida.

### Alterado
- **O detector do IBGE escora pelo IGP-DI, não mais pelo IPCA** (A5). O IPCA começa em 1980, e
  as 355.644 linhas de 1974–1979 da PAM e da PPM ficavam `UNSCORED` por construção. Agora
  158.610 delas são examinadas. Um índice só para toda a janela: misturar dois índices
  entortaria a mesma mediana contra a qual o preço é julgado.
- **O piso de materialidade olha as duas medidas** (A2): testa
  `greatest(valor, quantidade × preço mediano)`. Testar só o valor escondia todo erro que
  ENCOLHE o valor, porque a linha caía abaixo do piso e nunca era examinada.
  - Novos `PROBLEMATIC`: COMTRADE 1.030, PEVS 11, COMEX 5, PAM 2.
  - Efeito colateral, maior e esperado: linhas de valor pequeno e quantidade material, antes
    `UNSCORED`, passam a ser examinadas e quase todas saem `OK` (COMTRADE 77.053, PAM 37.636,
    PEVS 25.179, PPM 17.997, COMEX 13.349). O ruído de arredondamento que o piso barra não
    volta: arredondar um valor pequeno não produz os 100× que PROBLEMÁTICO exige.
- **O COMTRADE marca `MISSING_WEIGHT`** (A4). As 79.536 linhas com valor e sem peso (91,8% do
  capítulo 44, madeira) caíam em `MISSING_QUANTITY` ou `UNSCORED` conforme um detalhe
  irrelevante; agora ganham a tag que o COMEX já usava. `MISSING_QUANTITY` deixa de ocorrer
  no COMTRADE. Sob o mesmo gate da taxonomia Q1.

### O donut depois desta versão (medido 2026-09-24)
| banco | `UNSCORED` linhas / valor (antes → agora) | valor examinado |
|---|---|---|
| PAM | 66,3% / 8,98% → **58,9% / 0,06%** | 91,0% → **99,9%** |
| PPM | 87,2% / 10,38% → **84,7% / 0,16%** | 89,6% → **99,8%** |
| PEVS | 81,7% / 0,74% → **78,4% / 0,43%** | 99,3% → **99,6%** |
| COMEX | 65,2% / 0,48% → **61,8% / 0,39%** | 99,5% → **99,6%** |
| COMTRADE | 64,6% / 3,17% → **58,3% / 0,19%** (+ `MISSING_WEIGHT` 3,83%) | 95,9% → **96,0%** |

### Documentação e legendas
- Legendas (`data.js`, `glossary.js`): `UNSCORED` perde o motivo "ano sem deflator" e o do
  comércio sem peso (que agora é `MISSING_WEIGHT`); `PROBLEMATIC_QUANTITY` diz "pouco mais da
  metade abaixo" (57%, antes 83%: os novos casos são pesos com dígitos a mais);
  `MISSING_QUANTITY` e `MISSING_WEIGHT` dizem onde aparecem.
- Relatório da auditoria marcado como histórico, com a verificação desta versão; README,
  CLAUDE.md, contrato de dados do frontend, `dbt_project.yml` e os comentários dos modelos
  com os números novos.

### Testes
- `test_ibge_q1_scores_on_deflated_value_not_nominal` exige IGP-DI nas quatro chamadas do
  detector; novos `test_magnitude_floor_is_material_by_either_measure` e
  `test_comtrade_names_a_missing_weight`.

---

## [1.89.0] - 2026-09-24

Auditoria da lógica de qualidade dos dados (`data_quality_flag`): como o detector decide cada
tag, quais tags existem e quem as emite, e dez achados, todos medidos em produção. Relatório
com as consultas: `docs/audits/qualidade_dados_audit_2026-09-24.md`. Esta versão corrige o
que **não muda nenhuma tag no Gold**, e isso foi provado: build de dev dos seis modelos
tocados, lendo o mesmo Silver do prod, com impressão digital de `(chave, flag)` idêntica nos
cinco Gold. Três mudanças que alteram tags foram aprovadas e vão num PR seguinte (abaixo).

### Corrigido
- **O donut de qualidade escondia o valor não examinado da PAM e da PPM.** O
  `serving_quality_by_source` pesava o IBGE por `coalesce(val_real_ipca_brl, 0)`. O IPCA
  começa em 1980, e as linhas de 1974–1979 entravam com R$ 0 — exatamente as que o detector
  não consegue examinar, porque ele também escora pelo IPCA.
  - A tela dizia que 0,10% do valor da PAM ficou sem exame; são **8,98%**. Na PPM, 0,28% →
    **10,38%**. O PEVS quase não muda (0,70% → 0,74%, só o peso relativo dos anos).
  - O peso passa a ser `val_real_igpdi_brl`, que cobre todas as linhas com valor nos três
    bancos (0 lacunas, contra 355.644 do IPCA). O `coalesce` agora só zera o rebanho.
  - Caíram as frases "mais de 99% do dinheiro em todo banco" (mart, `sql.py`) e "over 96%"
    (README).
- **Legendas das tags que descreviam o que o detector não faz** (`data.js`, `glossary.js`):
  - `PROBLEMATIC_QUANTITY` dizia "bem acima do esperado"; 83% dessas linhas têm quantidade
    **abaixo** da mediana (o peso = 1). Agora: "mais de 100× acima ou abaixo".
  - `OUTLIER_*` dizia "preço coerente, válido"; coerente é "dentro de 100×", e 460 atípicos do
    COMTRADE estão 10× ou mais fora. Agora a legenda diz isso, e que "atípico" é relativo à
    história inteira do produto (na PAM, 2,5× mais atípicos depois de 2010).
  - `UNSCORED` ganhou o 5º motivo (comércio sem peso líquido) e a fração de valor da PAM/PPM.
  - `MISSING_VALUE` e `MISSING_WEIGHT` dizem onde essas situações aparecem de fato.
  - O glossário dizia que o IGP-DI começa em 1980; neste acervo ele alcança 1974.

### Alterado (sem mudar nenhuma tag — verificado)
- **Atribuição do PROBLEMÁTICO à prova de NULL.** Se o p75 de uma medida fosse igual à
  mediana, a comparação virava NULL e uma linha com preço 1.000× fora caía em `OK`. As duas
  condições agora leem o mesmo predicado com `coalesce` (`_q_blame_value`), uma direta e outra
  negada. 0 linhas afetadas hoje.
- **A amostra mínima conta a mesma população da mediana** (`count(safe.ln(…))`, não
  `count(safe_divide(…))`, que incluía valor zero). 0 linhas afetadas hoje.
- **`gold_ppm_production` agrupa por `tabela`** em vez de levantá-la com `any_value()`, e a
  janela do detector na PAM ganhou `tabela`. As três janelas do IBGE agora têm a mesma forma.

### Documentação
- `docs/audits/qualidade_dados_audit_2026-09-24.md` (novo).
- As taxas de calibração no `dbt_project.yml` e na macro (PAM 0,03%, COMEX 0,19%…) não se
  reproduziam, com diferença de 1 a 2 ordens de grandeza. Foram trocadas pelas medidas hoje,
  com a data.
- A macro documenta o lado cego do piso de materialidade: um valor que perdeu dígitos cai
  abaixo do piso e nunca é examinado (COMTRADE 1.030 linhas, PEVS 24).
- README e CLAUDE.md: as frações por valor corrigidas, e o fato de que as tags de ausência
  nunca aparecem no IBGE (o `...` do SIDRA apaga a célula inteira, e o Gold a descarta).

### Testes
- Cinco invariantes novas em `tests/test_quality_macros_invariants.py`. Rodadas contra o
  `dbt/` da v1.88.8, **falham lá**.

### Aprovado para o PR seguinte (muda tags)
- O detector do IBGE escora pelo IGP-DI: ~158 mil linhas de 1974–1979 passam a ser examinadas.
- O piso de materialidade testa `greatest(valor, quantidade × preço mediano)`.
- O COMTRADE emite `MISSING_WEIGHT` para as 79.536 linhas com valor e sem peso.

---

## [1.88.8] - 2026-09-24

Registra o endurecimento de IAM feito hoje pelo mantenedor, com a evidência que o
sustentou. Nenhuma mudança de código.

### Segurança (aplicado pelo mantenedor, verificado em seguida)
- **Nenhuma conta lê o Secret Manager no nível do projeto.** Saiu o
  `roles/secretmanager.secretAccessor` da `sa-secret-reader-prod` (ver [1.88.7]). Verificado:
  - `testIamPermissions`, chamado como a própria conta, não devolve nenhuma permissão nos
    três segredos;
  - o dbt local, que usa a conta, continua funcionando;
  - cada segredo manteve o seu consumidor real.
- **Conta padrão do Compute Engine: de `roles/editor` para `roles/run.builder`.** Ela só é
  usada como conta padrão do Cloud Build, nos deploys manuais do operador. Nenhum serviço,
  Job, gatilho ou VM roda com ela, e o CI não a usa.
  - O recomendador de IAM mediu 4 permissões usadas em 90 dias, todas no `run.builder`
    (6 permissões, contra cerca de 12 mil do `editor`).
  - Build de teste real depois da troca: `SUCCESS`, imagem enviada ao Artifact Registry e
    31 linhas de log no Cloud Logging. A imagem descartável foi apagada.
- **Log de acesso a dados do Secret Manager ligado** (ADMIN_READ, DATA_READ, DATA_WRITE).
  Antes, nenhuma leitura de segredo ficava registrada, de ninguém.
  - Custo zero: o projeto ingere 1,8 GiB de log por mês, contra a franquia gratuita de
    50 GiB, e o volume novo fica abaixo de 1 MB/mês.
  - Verificado com uma leitura de metadados (`GetSecret`), que apareceu no log. A primeira
    tentativa, feita segundos depois de salvar, ainda não foi registrada: a configuração
    leva alguns minutos para propagar.

### Documentação
- `docs/iam_setup.md`:
  - §2.1 registra a remoção e traz a consulta "quem leu qual segredo";
  - **§2.6 nova**, sobre a conta padrão do Compute: o que ela faz, por que o `run.builder`
    basta e o que fazer se um `cloudbuild.yaml` futuro precisar de mais. A seção
    "Verify" passa a ser a §2.7.
- `docs/auth_architecture.md` dizia que "toda operação" era registrada, "inclusive leitura
  de dados". Agora diz o que de fato é registrado: log de atividade administrativa sempre;
  acesso a dados só no BigQuery e no Secret Manager; o GCS não.
- `SECURITY.md`: as duas práticas novas.

---

## [1.88.7] - 2026-09-24

O build de dev local volta a terminar com o código certo, sem dar permissão nova a ninguém,
e a revisão de acesso da conta de desenvolvimento fica registrada.

### Corrigido
- **`apply_dev_ttl` passa a ser idempotente.** O hook `on-run-end` rodava
  `ALTER SCHEMA dbt_dev_* SET OPTIONS (default_table_expiration_days = 7)` em todo build de
  dev. Isso exige `bigquery.datasets.update`, que nenhuma das duas identidades de dev tem nos
  `dbt_dev_*`: os datasets foram criados por uma pessoa, e nem o `dataEditor` nem o `WRITER`
  incluem essa permissão. Então todo build local terminava com **código 2 DEPOIS de
  `Done. PASS=… ERROR=0`**, com a expiração já aplicada.
  - Agora a macro lê a expiração atual (`INFORMATION_SCHEMA.SCHEMATA_OPTIONS`, que só pede
    `datasets.get`) e só altera o dataset em que ela falta ou é diferente.
  - A alternativa era dar à conta a posse dos datasets de dev, um `GRANT`. Foi descartada
    porque ampliaria permissão para refazer algo já feito, e só resolveria para uma das duas
    contas.
  - Medido nos quatro cenários: a macro sozinha termina com código 0 e "already 7 days"; um
    build de dev real termina com `PASS=2 ERROR=0` e código 0; o `dbt parse` não registra
    mais nada; e com uma expiração diferente (8 dias) ela continua tentando o `ALTER`, como
    deve.
  - O `dbt parse` também deixa de imprimir "→ 7 days" sem ter executado nada: a macro agora
    só age com `execute` ligado.

### Segurança (revisão, sem mudança aplicada)
- **`sa-secret-reader-prod` não precisa de `roles/secretmanager.secretAccessor`, e hoje o
  tem no projeto inteiro.** Ela é a ÚNICA conta com leitura de TODOS os segredos
  (`bls-api-key`, `comtrade-un-key` e `feedback-github-token`). Duas pessoas podem se passar
  por ela, e cada uma consegue ler os três. Nada depende disso:
  - nenhum código em `src/` chama a API do Secret Manager;
  - nenhum serviço, Job ou gatilho roda como ela;
  - cada segredo já dá acesso ao seu consumidor real no próprio segredo: o Job para as
    chaves de API e o painel para o token do GitHub;
  - o conjunto de permissões documentado para a conta nunca incluiu esse papel.

  O uso passado não pode ser descartado, porque o log de acesso a dados do Secret Manager
  está desligado. A remoção é mudança de IAM e fica com o mantenedor. O comando está em
  `docs/iam_setup.md` §2.1, e `docs/auth_architecture.md` agora diz explicitamente que o
  papel não pertence à conta.

---

## [1.88.6] - 2026-09-24

Documentação alinhada ao que as versões 1.88.1 a 1.88.5 mudaram. Um trecho dela mandava
fazer um build de produção que esvaziaria os deflatores estrangeiros.

### Corrigido (documentação)
- **`docs/operations_runbook.md`, seção da curadoria, reescrita.** Ela dizia que a curadoria
  estava congelada e "não deve ser ativada", e mandava rodar
  `dbt build --target prod --vars 'enable_curation: true'`. Os dois estavam errados:
  - o *Nível de industrialização* está no ar desde 2026-07-05 (#218), com
    `enable_curation: true` no `dbt_project.yml`;
  - aquele comando, sem o gate `enable_foreign_inflation`, reconstruiria o Gold com todo
    `val_real_{cpi,hicp}_*` NULL, sem erro nenhum.

  Agora a seção registra o estado real, que desligar a variável de repositório NÃO desliga a
  curadoria, e a regra do `--vars` único, com o comando certo para um build direto.
- **`ARCHITECTURE.md`**: o build de prod também dispara por mudança no próprio workflow (foi
  assim que o #461 e o #480 o rodaram), e as duas variáveis de repositório vão num mapa só.
- **`docs/gold_data_model.md`** e **`PLANS/comtrade_flows_regimes_market.md`**: o mesmo
  comando perigoso, trocado por um build de prod normal.
- **`CLAUDE.md`**: a regra do `--vars` único, ao lado do aviso do gate, e um item novo
  sobre dependências:
  - alertas ligados;
  - o updater `uv`;
  - o grupo `vitest`;
  - os comandos de auditoria;
  - "um PR de segurança pode subir o DONO da restrição sem dizer no título";
  - validar atualização de dbt por comparação com a produção.
- **`docs/iam_setup.md` §2.1**: com as permissões documentadas, todo build de dev local
  termina com código 2 DEPOIS de `Done. PASS=… ERROR=0`. O hook `apply_dev_ttl` precisa de
  `bigquery.datasets.update`, e o `dataEditor` não tem. O item registra o sintoma e o
  `GRANT … ON SCHEMA` restrito aos três datasets de dev.
- **`docs/testing.md`**, três trechos novos:
  - o que não é simulado de propósito (o IAP real);
  - os testes que só rodam em bash e aparecem pulados no Windows;
  - a receita para validar uma atualização do dbt ou do adaptador (metadados →
    impressão digital → diferença relativa linha a linha), a mesma usada no #476 e no #481.
- **`SECURITY.md`**: as práticas de dependências incluem os alertas e as atualizações de
  segurança do Dependabot, e os quatro ecossistemas cobertos.

---

## [1.88.5] - 2026-09-24

Prepara o terreno para o primeiro PR agrupado de Python do Dependabot `uv` (#481, 18
atualizações), que reprovou no lint antes de os testes rodarem.

### Corrigido
- **Compatível com o ruff 0.16** (o #481 sobe de 0.15.13 para 0.16.8), e continua passando no
  0.15:
  - a regra RUF036 exige `None` no fim de uma união de tipos:
    `serializers._APP_RELEASE_LABEL` passa a `str | object | None`;
  - o 0.16 passou a formatar blocos de código Python dentro de Markdown: o exemplo do
    `.claude/skills/lint-and-test/SKILL.md` ganha a linha em branco antes do decorador.
- `tests/test_iap_real_signature.py` fecha o socket do servidor de chaves
  (`server_close()`): o `shutdown()` só para o laço, e o `ResourceWarning` aparecia com
  `-W default`.

### Validação do #481 (antes do merge)
- Com a correção acima, no ambiente do #481: `ruff` 0.16.8 limpo, 2214 testes passando e
  `uv lock --check` sem divergência.
- **`dbt-bigquery` 1.11.1 → 1.12.1.** O adaptador gera o SQL de todas as materializações,
  então repeti o build de dev completo e a comparação com a produção (dbt-core 1.12.5 com o
  adaptador 1.11.1, mesmo Bronze):
  - 400 nós, sem erro;
  - 39 tabelas com as mesmas linhas e os mesmos bytes;
  - conteúdo idêntico em 27;
  - nas 12 restantes, diferença relativa máxima de 9,16 × 10⁻¹⁵, sem nenhuma linha sem par
    e sem nenhum nulo divergente.
- **`google-cloud-bigquery` 3.45, `pandas` 3.0.6 e pyarrow 25:** a sonda de escrita do
  Parquet do Bronze e de leitura do serving (tipos, valores e checksum) saiu idêntica à de
  referência.
- Avisos novos, nenhum é falha:
  - **`google-auth` 2.58** avisa que o `grpcio` abaixo de 1.83 não tem criptografia
    pós-quântica e que o mínimo sobe em outubro de 2026. O lock está no grpcio 1.80, e a
    1.84 resolve sem conflito. Não foi antecipado porque nada em produção usa gRPC: as
    consultas e cargas vão pela API REST, e o painel usa `create_bqstorage_client=False`.
    O PR do Dependabot que trouxer o novo mínimo sobe o grpcio junto.
  - **`flask-caching` 2.5** avisa quando se usa o `NullCache`, que é o fallback proposital
    exercitado por 4 testes.

---

## [1.88.4] - 2026-09-24

Fecha a higiene de dependências da v1.88.2: o dbt 1.12 foi validado contra a produção e
entrou (#476), e a validação expôs um defeito no build de produção, que só funcionava por
coincidência.

### Corrigido
- **`dbt-build-prod.yml` passa ao dbt UM mapa `--vars`.** O dbt guarda só o ÚLTIMO
  `--vars`, sem juntar. Medido no dbt 1.11.10 e no 1.12.5, com
  `--vars 'enable_curation: false' --vars 'enable_foreign_inflation: true'`: o
  `var('enable_curation')` compilado sai `True` (o padrão do projeto), não `false`. Com um
  mapa, `{enable_curation: false, enable_foreign_inflation: true}`, sai `False`. O
  workflow acrescentava um `--vars` por variável de repositório, então, com as duas
  ligadas (produção desde 2026-09-23), o `enable_curation` nunca chegou ao dbt. **Nada
  quebrou só porque o `dbt_project.yml` também diz `enable_curation: true`**: a variável
  de repositório era um interruptor ligado a nada, e desligá-la não mudaria nada. Agora
  as duas chegam, e o comentário do workflow deixa de dizer que desligar a variável
  desliga a curadoria. Quem manda nisso é o padrão do projeto.
  `tests/test_dbt_prod_vars.py` roda o próprio script do passo no bash, com o `dbt` trocado
  por um `printf`, e confere o comando que o workflow monta de fato.

### Testes
- **`tests/test_iap_real_signature.py`: a verificação do IAP roda de verdade.** Todos os
  outros testes de IAP simulam `verify_token`, então a assinatura que identifica o autor
  de cada edição de curadoria nunca passava pela pilha de criptografia de que depende
  (`google-auth` → `google.auth.crypt.es256` → `cryptography`). Justo a pilha que a
  v1.88.2 atualizou. O teste serve uma chave ES256 no formato do IAP (`{kid: PEM}`) a
  partir de um servidor local e passa tokens pela função real: aceita o legítimo e
  recusa assinatura adulterada, outra chave com o mesmo `kid`, token expirado, audiência
  errada e emissor errado. Não depende de rede.

### Validação do dbt 1.12 (#476, entrou sem versão própria)
- O PR de segurança do Dependabot para o `sqlparse` 0.6.0 subiu, para chegar lá, o
  **dbt-core 1.11.10 → 1.12.5** (dbt-adapters 1.24.5, mais `metricflow`, `sqlglot` e o
  parser experimental), mantendo o dbt-bigquery 1.11.1, que declara `dbt-core>=1.11.6,<2.0`.
- **Build de dev completo com o 1.12, comparado com a produção feita pelo 1.11 a partir do
  mesmo Bronze:**
  - os 400 nós passaram (398 PASS e 2 WARN já conhecidos: as 2 linhas `AREA_INCONSISTENT`
    da PAM e 1 caso de curadoria);
  - 39 tabelas com o mesmo número de linhas e os mesmos bytes;
  - impressão digital do conteúdo (`BIT_XOR(FARM_FINGERPRINT(TO_JSON_STRING(linha)))`,
    sem `last_refresh`) idêntica em 27, incluindo todo o Silver;
  - nas 12 restantes (fatos do Gold e marts), cruzadas linha a linha por todas as colunas
    que não são FLOAT64: nenhuma linha sobrando ou faltando, nenhum nulo divergente,
    **diferença relativa máxima de 9,16 × 10⁻¹⁵** e nenhuma linha acima de 10⁻⁹. É o
    último bit das médias e somas paralelas do BigQuery (câmbio anual médio), o mesmo
    ruído entre dois builds quaisquer da mesma versão. Nenhum `data_quality_flag` mudou.
- As *behavior flags* que o 1.12 liga por padrão não afetam o projeto: não há
  `on-run-start`, o hook `apply_dev_ttl` não faz nada fora de dev (e a checagem de
  freshness roda em prod), e nenhum workflow usa `--warn-error` ou `--state`.
- **Fecha o risco aceito da v1.88.2:** `sqlparse` 0.6.0; `pip-audit` e os alertas do
  Dependabot zerados.

---

## [1.88.3] - 2026-09-23

Higiene de dependências, parte 3: o Dependabot **nunca atualizou uma dependência Python**.

### Corrigido
- **`.github/dependabot.yml`: o updater Python passa de `pip` para `uv`.** O ecossistema
  `pip` não lê o `uv.lock`. Ele só olha as faixas do `pyproject.toml` (`dbt-core>=1.8`,
  `google-auth…`), abertas para cima, que nunca ficam para trás. Por isso rodava toda
  semana, terminava em "success" e **não abriu um único PR de Python na vida**: medido em
  2026-09-23, os dois únicos PRs com "python" no histórico (#159, #160) eram da imagem
  Docker. Só um humano movia o lock, e foi assim que os cinco pacotes indiretos
  vulneráveis da v1.88.2 se acumularam sem aviso. As atualizações de segurança do GitHub,
  ligadas no mesmo dia, já usam o ecossistema `uv`: a primeira (#476) chegou em minutos.
  O grupo `python` (minor/patch) e o prefixo `build` não mudam.
- **Efeito esperado no primeiro ciclo:** um PR agrupado grande, porque é a primeira vez
  que as dependências Python são atualizadas automaticamente. Ele deve ser revisado como
  qualquer PR do grupo: CI verde, e atenção redobrada a `google-*`, `dbt-*` e `pandas*`,
  que tocam o build de produção e a autenticação.

---

## [1.88.2] - 2026-09-23

Higiene de dependências, parte 2: auditoria das duas árvores com as versões TRAVADAS
(`npm audit`, `pip-audit` sobre o `uv.lock` com todos os extras e grupos), porque o
repositório está com os alertas e as atualizações de segurança do Dependabot desligados. O
grupo semanal do Dependabot só sobe o que está DECLARADO; uma dependência indireta
vulnerável não entra em PR nenhum. Foi assim que a falha crítica do maplibre aninhado no
plotly passou despercebida, corrigida só por coincidência no #467.

### Segurança
- **Frontend: `npm audit` zerado** (6 falhas altas → 0). `brace-expansion` 1.1.15 → 1.1.21
  (3 DoS: GHSA-3jxr-9vmj-r5cp, GHSA-mh99-v99m-4gvg, GHSA-rgw5-rvv9-x895) e `js-yaml`
  4.2.0 → 4.3.2 (3 DoS de CPU quadrática: GHSA-52cp-r559-cp3m, GHSA-5p4m-2wfm-xmqj,
  GHSA-2883-xcg3-v3hh), as duas só na cadeia do eslint (`minimatch`, `@eslint/eslintrc`).
  A árvore de PRODUÇÃO (`npm ls --omit=dev`, 381 entradas) saiu idêntica: o bundle não muda.
- **Python: 4 dos 5 pacotes vulneráveis atualizados**, só eles (`uv lock --upgrade-package`):
  `cryptography` 49.0.0 → 50.0.1 e `pyasn1` 0.6.3 → 0.6.4 (o caminho da autenticação Google,
  via `google-auth`, usado pelo painel e pelo Job), `anyio` 4.13.0 → 4.14.2 e `setuptools`
  82.0.1 → 84.0.0 (os majors 83/84 só removem partes de compilação de extensões C do
  distutils, que o projeto não usa). Medido: 2208 testes, `ruff` limpo, e o `pip-audit`
  refeito sobre o lock novo aponta só o `sqlparse`.

### Risco aceito, com condição de saída
- **`sqlparse` 0.5.5 fica** (5 avisos: PYSEC-2026-3696/3697/3698/3699/3923). O `dbt-core`
  1.11 só aceita a série 0.5; a 0.6.0 chega com o **dbt-core 1.12**, cuja resolução traz
  `metricflow`, `sqlglot`, um parser experimental e troca o `dbt-semantic-interfaces`, uma
  migração do build de produção que merece PR próprio e não carona num de segurança. A
  exposição é nula na prática: 4 dos avisos são DoS que exigem SQL controlado por um
  atacante, e o quinto é o gerador de trechos Python/PHP (`format(output_format=…)`), que o
  dbt não usa. Aqui o `sqlparse` só lê o SQL do próprio repositório, e o código do projeto
  nem o importa. **Sai quando o dbt-core subir para 1.12.**

---

## [1.88.1] - 2026-09-23

Higiene de dependências: o Vitest 5 chegou em **dois PRs que não podiam entrar em ordem
nenhuma**, e agora entra junto. Sem Release: só muda dependência de desenvolvimento, e a
imagem servida é a mesma.

### Alterado
- **`vitest` e `@vitest/coverage-v8` 4.1.11 → 5.0.1, juntos.** O `@vitest/coverage-v8`
  exige como peer o `vitest` na MESMA versão exata, então o Dependabot, abrindo um PR por
  pacote (#463, #464), produziu duas combinações impossíveis: cada uma morria no `npm ci`
  com `ERESOLVE` antes de rodar um único teste, e mergear uma primeira deixaria a `main`
  sem instalar. Medido com os dois juntos: **1318/1318** testes, e cobertura igual à do
  Vitest 4 na `main` até a segunda casa (statements 84,35 → 84,37%, branches 71,34 →
  71,29%, functions 82,53 → 82,57%, lines 87,45 → 87,46%), longe dos limites (81/67/79/84).
  - A tabela de cobertura **encolhe de 102 para 91 linhas** e isso não é perda de medição:
    o Vitest 5 oculta os arquivos com 100%. O resumo JSON confirma os mesmos 6025/7141
    statements, com os 11 arquivos ocultos medidos. Um deles, `brazilUfGeo.js` (só dados,
    0 statements), aparecia como "0%" e agora conta como "100%", a leitura certa para
    "nada a cobrir".
  - Das mudanças incompatíveis da v5, as que tocam esta suíte são as que a deixam mais
    rigorosa (mocks zerados antes de cada teste, asserção assíncrona sem `await` passa a
    falhar, `toHaveTextContent` estrito); se algum teste dependesse do comportamento
    antigo, ele quebraria em vez de passar. Os relatórios em `.vitest/` não afetam o
    projeto: o CI só lê o código de saída do `npm test`.
- **`.github/dependabot.yml`**: grupo **`vitest`** (`vitest` + `@vitest/*`), sem
  restrição de tipo e **acima** do grupo `npm`, porque o Dependabot põe cada dependência no
  PRIMEIRO grupo que casa. É a única exceção à regra "major chega sozinho": o grupo não
  contém mais nada, então um major continua revisável isoladamente, só que agora instalável.

---

## [1.88.0] - 2026-09-23

### Alterado

- **O painel de convenções métricas foi reorganizado, e o índice agora acompanha a moeda.**
  Pedido do mantenedor ao ver o painel depois das mudanças da v1.82: espaço vazio demais e
  combinações que não faziam sentido para quem as escolhia.
  - **O índice acompanha a moeda.** Cada moeda oferece só "sem correção" e os índices da
    PRÓPRIA economia: R$ → IPCA · IGP-M · IGP-DI; US$ → CPI; € → HICP. As outras opções não
    aparecem — em vez de aparecerem desabilitadas — e o rótulo diz de onde é a inflação
    ("Correção monetária · inflação dos EUA"). Sai do painel a leitura "US$ · IPCA" (poder de
    compra brasileiro impresso em dólares): legítima, mas quem pede dólares corrigidos pela
    inflação espera a inflação do dólar. As colunas cruzadas continuam no Gold e o BFF ainda
    as serve a quem pedir por URL; nenhuma tela as oferece nem as sugere mais — as sugestões
    da nota de lacuna (`valueGap.coveredBy`) passaram a respeitar a mesma regra
    (`fmt.correction_offered`, com teste de paridade contra os mapas do JS).
  - **Trocar a moeda preserva a intenção.** Com uma correção ligada, ela continua ligada pelo
    índice da nova moeda (R$·IGP-M → US$·CPI → €·HICP → R$·IPCA); o Nominal continua Nominal.
    Um link antigo com combinação cruzada (`?cur=USD&corr=IPCA`) abre em US$·CPI; um valor
    irreconhecível, ou nenhum, abre em Nominal.
  - **O painel abre sem correção (Nominal).** Era IPCA. A correção é uma escolha metodológica
    do pesquisador, e a frase sob a faixa diz, desde o primeiro carregamento, para que o
    nominal serve e para que não serve. O padrão mudou nos dois lados: `window.DEFAULT_CONVENTIONS`
    e os fallbacks do frontend (`dataStore`, `producers`, `AppShell`) e, no BFF, a rota, o rótulo
    e `effective_value_column` quando a requisição não nomeia correção (`fmt.DEFAULT_CORRECTION`).
    O `dataStore` começar no mesmo padrão da tela também evita uma consulta desperdiçada no
    primeiro carregamento (buscava R$·IPCA e logo em seguida R$·Nominal).
  - **Layout em duas áreas.** VALOR MONETÁRIO (moeda + correção numa linha só + a frase do que o
    número é) e UNIDADES (as famílias físicas), cada uma com a altura do próprio conteúdo. A grade
    de quatro colunas de antes deixava a correção — três faixas empilhadas — alta numa coluna e
    empurrava Volume para uma segunda linha vazia. Medido a 1600 px: **297 → 168 px** de altura.
    O empilhamento segue a largura do PAINEL (container query `mc`), não a da janela: com a barra
    lateral aberta, o mesmo 1400 px deixa o painel com ~1060 px, e uma regra por viewport partia o
    Volume em 2+1 (L · hL numa linha, m³ sozinho na outra). Lado a lado a 1920/1600/1400 (168–174
    px); empilhado a 1366, 1280, 1100, 768 e 375 — sem grupo partido nem texto de botão cortado em
    nenhuma. O grupo da correção tem largura fixa: com 4 opções ou 2, trocar a moeda não move nada.
  - Glossário ("Corrigir em qual economia?", "IPCA · IGP-M · IGP-DI", "Moeda", `val_real_ipca_*`)
    e "Sobre" (valor nominal × real) reescritos para a regra nova; o PLANS registra a decisão.

## [1.87.1] - 2026-09-23

### Corrigido

- **A tabela de deflatores não abria em "Referências" nem em "Estrutura de dados".**
  `silver_inflation` — a união dos deflatores (BR + estrangeiros), consultável em "Referências"
  ("Deflatores, todos") e no Silver de cada um dos cinco bancos em "Estrutura de dados" — é uma
  VIEW, e a navegação padrão (sem ordenação nem filtro) usava o `tabledata.list` gratuito do
  BigQuery, que lê o armazenamento de uma TABELA: numa view ele responde 400 ("Cannot list a
  table of type VIEW"), e o `num_rows` de uma view é 0. Resultado desde a v1.82.0, que pôs a view
  nas duas telas: erro na abertura e "0 linhas" no contador; só uma navegação ORDENADA (que vai
  pelo caminho de consulta) funcionava. Achado ao conferir que a coluna `is_interpolated` da
  v1.87.0 chegava à tela — o endpoint respondia HTTP 500.
  - Os quatro leitores (`fetch_{table,seed}_{rows,count}`) só usam os atalhos gratuitos quando o
    objeto é uma TABELA; uma view vai pela consulta com teto de bytes e, para a contagem, por um
    `COUNT(*)`. O censo das 54 entradas das duas listas permitidas mostrou que `silver_inflation`
    é a única view hoje (6 entradas); as outras 48 seguem no caminho gratuito, inalteradas.
  - A navegação de uma view pagina um job por página, e o BigQuery não garante ordem sem
    `ORDER BY`: `raw_table_rows(stable_order=True)` aplica o mesmo desempate por todas as colunas
    que o caminho filtrado já usava, senão a página 2 poderia repetir linhas da página 1.
  - Verificado contra produção: navegação padrão OK (11 colunas, `is_interpolated` inclusive),
    total de 2.639 linhas (1.639 BR + 632 CPI + 368 HICP), páginas 1 e 2 disjuntas, e
    `/api/seed?id=silver_inflation` respondendo 200.

## [1.87.0] - 2026-09-23

### Adicionado

- **"Referências" passa a mostrar qual leitura de deflator é estimada.** A tabela que o
  pesquisador consulta ("Deflatores, todos") é a view `silver_inflation`, e a marcação
  `is_interpolated` da v1.86.0 parava um nível abaixo, em `silver_foreign_inflation` — a
  estimativa ficava declarada só num seed que ninguém teria motivo para abrir. A view carrega
  a coluna (`false` literal na metade do BCB, que só tem leituras publicadas), com um teste de
  que nenhuma série brasileira aparece marcada. Medido no dev com o gate ligado: exatamente
  UMA linha marcada em toda a view — CPI-U 2025-10.

### Corrigido

- **Um build LOCAL de prod esvaziaria os deflatores estrangeiros em silêncio.** Produção roda
  com o gate ligado desde 2026-09-23, pela variável de repositório que só o
  `dbt-build-prod.yml` lê. Os alvos `make dbt-build-prod`, `dbt-build-prod-with-backup` (o
  caminho que o CLAUDE.md recomenda) e `reconcile` rodavam o build de prod SEM a variável —
  gate desligado, `silver_inflation` sem a metade estrangeira, e todo `val_real_{cpi,hicp}_*`
  do Gold NULL, sem nenhuma falha. É o mesmo formato de defeito dos anos fixos da v1.86.1: o
  CI certo, o caminho local errado. As receitas passam `$(PROD_VARS)`
  (`ENABLE_FOREIGN_INFLATION`, padrão `true`; `=false` para um build deliberado sem os
  deflatores), e um teste varre TODA receita de build de prod do Makefile — uma receita nova
  não entra sem o gate. No CI, um segundo teste roda `make -n` e confere a expansão real.

### Documentação

- `PLANS/correcao_inflacionaria_multimoeda.md`: o status diz que os deflatores estão no ar
  desde 2026-09-23, com a cobertura medida na virada e como desligar.
- `CLAUDE.md`: o bullet do gate diz o que PRODUÇÃO roda (ligado, pela variável de
  repositório), não só o padrão do código — uma sessão futura concluiria errado a partir de
  "começa desligado".
- `docs/operations_runbook.md`: seção nova sobre a chave do BLS — onde mora, quem lê, como
  trocar sem expor o valor (com a trava de formato), como verificar só por metadados, o
  procedimento de limpeza quando um valor errado é gravado, e as armadilhas do PowerShell
  com o `gcloud` e o `bq`.

## [1.86.1] - 2026-09-23

### Corrigido

- **A extração da PEVS parou de absorver revisões, e nada avisou.** O Job de ingestão
  carregava `IBGE_END_YEAR=2024` fixo. Com o Bronze já em 2024, a delta da t289 caía no
  ramo "Bronze already at year 2024 (>= IBGE_END_YEAR 2024) — skipping" e virava um no-op
  TODA semana — sem rebaixar os anos recentes, que é justamente como a delta absorve as
  revisões do IBGE. Na mesma execução (2026-09-21), a silvicultura (t291), cujo ano final
  flutua, rebaixou 2023–2026 (44.604 linhas) sem problema, o que mostra que a janela pode
  passar do último ano publicado. E quando a PEVS 2025 sair, as duas metades do mesmo
  levantamento ficariam em anos diferentes. O Job também tinha `BCB_END_YEAR=2026`, que em
  janeiro de 2027 pararia câmbio, inflação e os deflatores estrangeiros com o heartbeat
  verde (a execução "dá certo", só não traz nada novo).
  - **A origem era o próprio repositório.** O `.env.example` trazia `IBGE_END_YEAR=2024`
    ATIVO — único banco assim; todos os outros deixam o ano final comentado —, o
    `scripts/setup_dev_env.py` escrevia `IBGE_END_YEAR=2024` e `BCB_END_YEAR=2026` no `.env`
    que gera (e ainda `BCB_START_YEAR=1980`, a armadilha que corta PAM/PPM 1974–1979 de
    todo deflator), o `embrapa discover ibge-periods` SUGERIA escrever o ano fixo, e a CLI
    recomendava "abaixar IBGE_END_YEAR para o último ano publicado" — enquanto o pipeline,
    a poucas linhas dali, avisava para NÃO fazer isso.
  - **`deploy.sh` não repassa mais nenhum `*_END_YEAR`** do `.env` para o Job, nos dois
    caminhos (o allowlist principal e o bloco do Comtrade), e diz quais descartou. Um teste
    executa o próprio trecho do script sob `set -euo pipefail`.
  - **`embrapa doctor` ganha a linha "Pinned END_YEAR"**: aviso quando um ano final está
    fixo abaixo do ano corrente. Aviso, não falha — um pin local pode ser deliberado; é o
    pin que ninguém lembra de ter posto que a linha existe para achar.
  - O ramo de "skip" da delta da PEVS passa de INFO a WARNING e diz o que ele custa; as
    mensagens de CLI, cliente e monitor deixam de recomendar o pin.
  - O runbook generaliza o aviso do PowerShell: qualquer lista com vírgula passada sem
    aspas ao `gcloud` vira UM token. `--remove-env-vars IBGE_END_YEAR,BCB_END_YEAR` respondeu
    "successfully updated" sem remover nada — só o diff do Job antes/depois mostrou.

## [1.86.0] - 2026-09-23

### Adicionado

- **Outubro de 2025 do CPI-U é interpolado, e a linha diz que é.** O BLS nunca publicou o
  índice desse mês: não houve coleta de preços durante a paralisação do governo americano
  (outubro–novembro de 2025), e a série traz `-` no lugar do valor. Achado ao medir a
  cobertura do primeiro backfill com chave (2026-09-23): 632 meses de 1974-01 a 2026-08,
  um deles sem valor. Sem tratamento, ligar o gate quebraria duas coisas:
  - `assert_foreign_inflation_no_month_gaps` reprova o salto 2025-09 → 2025-11, e num
    `dbt build` um teste reprovado PULA todo modelo a jusante — o Gold inteiro;
  - a deflação mensal do COMEX deixaria out/2025 sem valor em US$·CPI, e a
    `serving_comex_annual` somaria 11 meses de 2025 como se fossem o ano (~8% a menos, sem
    nada na tela dizendo isso).

  `silver_foreign_inflation` preenche o mês com a média GEOMÉTRICA dos dois vizinhos
  publicados (o ponto médio do caminho log-linear: a inflação do bimestre dividida por
  igual entre os dois meses) e marca a linha com a coluna nova **`is_interpolated`**.
  Três regras mantêm isso uma estimativa de um ponto, e não licença para tapar buracos:
  - só meses DECLARADOS no seed novo **`foreign_inflation_publisher_gaps`**, cada um com o
    motivo citável — um buraco não declarado (uma ingestão que perdeu um mês) continua
    reprovando o teste de lacunas, que existe exatamente para isso;
  - só UM mês faltando entre dois publicados — emendar uma sequência já seria estimar uma
    tendência, e exige uma decisão nova;
  - valor publicado sempre vence: se o BLS um dia publicar o mês, a observação substitui a
    estimativa no build seguinte.

  Um teste unitário de dbt fixa os três casos, com valores escolhidos para a média
  geométrica ser EXATA em ponto flutuante (√(100 × 121) = 110). Os bancos anuais (PEVS, PAM,
  PPM, COMTRADE) não eram afetados: deflacionam pelo índice de dezembro.

## [1.85.0] - 2026-09-23

### Corrigido

- **Os dois deflatores estrangeiros estavam incompletos, e nenhuma trava percebeu.** A
  primeira ingestão (14/09) terminou com sucesso, o `doctor` ficou todo verde, e o Bronze
  tinha 3 dos 53 anos do CPI e um HICP parado em dezembro de 2025. Nos dois casos o
  publicador respondeu 200 com dados plausíveis — e toda trava do projeto procurava
  "vazio" ou "erro", nunca "dado que não é o que foi pedido". Medido em 2026-09-23:
  - **O v1 sem chave do BLS ignora `startyear/endyear`** e responde sempre os três anos
    mais recentes: um pedido de 1990–1995 devolveu 2024–2026. O backfill gravou o mesmo
    bloco de 32 meses seis vezes, uma por janela de 10 anos (192 linhas), e se declarou
    completo. A causa não era a cota, como se supunha. `_bls_window` agora recusa a janela
    cuja resposta cai inteira fora dela, nomeando a causa e o remédio (`BLS_KEY_SECRET`),
    e descarta os anos vizinhos quando a janela se sobrepõe aos recentes — então a delta
    sem chave continua funcionando e só o backfill sem chave falha, em vez de truncar.
  - **O BCE congelou o fluxo `ICP` em 2025-12.** As 458 séries da zona do euro nele param
    ali; o índice continua no fluxo `HICP`, rebaseado 2025=100. A razão entre as duas é
    constante (1,2873 de 2024-12 a 2025-12): o mesmo índice, reescalado. A chave padrão
    passa a `HICP.M.U2.N.000000.4D0.INX` em `config.py`, `dbt_project.yml`,
    `silver_foreign_inflation`, `dbt-build-prod.yml` e `.env.example`. O Bronze antigo
    pode ficar onde está: o Silver lê só a chave configurada, então as duas bases nunca
    entram na mesma razão (misturá-las leria uma deflação de 22% num único mês).
  - O fluxo novo lista 1990–1995 com `OBS_VALUE` **vazio**, que o `astype(str)` gravaria
    como a string `"nan"`. O cliente do BCE descarta o período sem valor na fronteira.
- **A chave do BLS não sai mais do processo.** Ela viaja na query string, e três caminhos a
  levavam para fora: o próprio BLS a REPETE na recusa (*"The key:… provided by the User is
  invalid"*), o `requests` põe a URL inteira nos erros de conexão e de timeout, e o hook de
  retry registra esses erros. A mensagem vira exceção, a exceção vira o stderr do Job e a
  coluna `ingestion_heartbeat.detail` — foi assim que um valor colado por engano chegou aos
  dois em 2026-09-23. `_scrub` remove a chave pelo valor exato e pelo FORMATO
  (`registrationkey=…`, o eco do BLS), antes de truncar; a janela relança o erro já limpo
  com a transitoriedade preservada e `from None`, porque o original encadeado imprimiria a
  URL crua no traceback logo abaixo da mensagem limpa. O `doctor` já fazia isso na sonda
  (`_redact`); o cliente de ingestão, não.
- **A sonda `foreign-inflation` do `doctor` confere a resposta contra o pedido e contra o
  calendário.** Pedia um ano fixo no passado (`bcb_end_year - 1`) e aceitava qualquer 200
  com dado — por isso não via nem a janela ignorada nem a série parada. Agora:
  - o BCE é consultado por `lastNObservations=1` e a observação mais nova precisa estar a
    no máximo `FOREIGN_INDEX_MAX_LAG_MONTHS` (3) meses de hoje — o `ICP` estava a 8;
  - no BLS, a mesma checagem de defasagem, e resposta fora da janela é **falha** com chave
    (é o defeito, no caminho do qual a ingestão depende) e **aviso** sem chave (é o limite
    conhecido do v1, inofensivo para a delta);
  - a linha verde passa a dizer o mês mais recente que viu (`latest 2026-08`), então o
    verde carrega a própria evidência;
  - `foreign-inflation-codes` recusa uma chave ainda no fluxo `ICP`, que é o caso que
    nenhuma outra checagem pega: um `.env` copiado antes da mudança ingeriria sem erro para
    sempre, com o deflator do euro parado.
- **O runbook de ligar mandava rodar `embrapa ingest ingest …`.** O ENTRYPOINT da imagem
  do Job já é `embrapa ingest`, então os args começam no subcomando
  (`--args=foreign-inflation,--full`). O teste de vocabulário do runbook travava a grafia
  errada como correta — conferia que o NOME existia, nunca o que o Job faria com ele. Um
  teste novo lê o ENTRYPOINT do `Dockerfile` e varre todo arquivo que ensina a rodar o Job.

### Documentação

- `PLANS/correcao_inflacionaria_multimoeda.md` § Turning it on: a chave montada no Job pelo
  caminho cirúrgico (`gcloud run jobs update --update-secrets`), que não reconstrói o env a
  partir do `.env` nem substitui a montagem do Comtrade; `--region` nos comandos; e o passo
  4 verificado por COBERTURA (meses distintos por série, com `SAFE.PARSE_DATE`), não pelo
  código de saída nem por contagem de linhas num Bronze append-only. E, no PowerShell, o
  valor de `--args` entre aspas: sem elas a vírgula é o operador de array, e o Job recebe
  UM argumento `foreign-inflation --full` (medido: saída 2, três vezes com os retries).
- O comentário do gate em `dbt_project.yml` descrevia uma sequência de quatro passos sem a
  chave e com um `--full-refresh` desnecessário (Gold e marts são tabelas). Aponta agora
  para o runbook.

## [1.84.0] - 2026-09-17

### Corrigido

- **Os oito achados da auditoria do monitoramento de saúde.** Todos da mesma classe —
  pontos onde o instrumento afirmava mais do que tinha medido. Num monitor, um vermelho
  falso irrita; um verde falso desliga a vigilância.
  - **`embrapa doctor` deixa de morrer inteiro por causa de um `.env` malformado** — que é
    exatamente o caso que ele existe para diagnosticar. `_check_comex` lia
    `comex_flows_list` antes do próprio `try` e `_check_bcb` capturava só `StopIteration`,
    então o `ValueError` subia pela list-comprehension do `run_all` e o operador recebia um
    traceback e **nenhuma** das 29 linhas — inclusive o `.env parsed ✗` que já tinha
    nomeado o problema. As duas sondas passaram o corpo para dentro do `try` e o `run_all`
    agora guarda cada uma: quem explode custa a PRÓPRIA linha, identificada pela chave de
    registro (o nome de exibição mora dentro da sonda, que é justamente quem não consegue
    fornecê-lo). O invariante já estava REDIGIDO em `tests/test_doctor.py` e verificado
    para UMA sonda; virou varredura sobre todas × 7 formas de `.env` quebrado.
  - **O check "Ingest heartbeat" passou a ler a coluna `outcome`.** Media `max(run_ts)` e
    descartava o terceiro estado que a própria tabela registra. Importava porque o controle
    compensatório está desarmado de propósito: `ingest all` sai 0 quando toda falha é
    `SourceTransientError`, então nenhuma execução do Cloud Run é marcada como falha e o
    alerta não dispara. Uma fonte falhando transiente toda semana lia verde aqui, muda lá,
    e — nas fontes warn-only (PAM/PPM/COMTRADE, 60 d sem `error_after`) — verde também no
    `dbt source freshness`. Três camadas concordando que estava tudo bem porque cada uma
    tinha delegado a pergunta à outra. A janela agora mede o último SUCESSO, e entrou um
    terceiro diagnóstico — *"roda mas não conclui"* — separado de *"parou de rodar"*,
    porque o conserto é outro: os logs da execução, não o Cloud Scheduler.
  - **"Source data freshness" não diz mais "every source current" sobre o subconjunto que
    apareceu.** Cada ramo de `gold_source_metadata` termina em `having count(*) > 0`, então
    uma fonte com Gold VAZIO não emite linha e simplesmente some do relatório — um
    `gold_pevs_production` zerado leria como "tudo em dia". O conjunto esperado virou
    declaração (`_EXPECTED_METADATA_SOURCES`), a fonte ausente LIDERA a linha em vez de
    cair em ordem alfabética no meio, e um teste lê o modelo dbt e falha se as duas listas
    divergirem. É a lição que o check vizinho já tinha aprendido 110 linhas abaixo.
  - **A janela das fontes mensais passou a ser medida em MESES.** Comparava ANOS, e
    `year_end` não consegue expressar o caso: um COMEX que parasse de publicar em março
    continuaria reportando o ano corrente e só tropeçaria em janeiro do ano seguinte ao
    seguinte — 13 a 24 meses de atraso, onde o comentário prometia cerca de um. O teste que
    parecia fixar isso usava `year - 2`, então o caso real nunca fora coberto.
- `embrapa doctor` numa instalação fria deixa de sair 1: os dois checks que leem tabelas
  criadas preguiçosamente (`gold_source_metadata` no primeiro `dbt build`,
  `ingestion_heartbeat` na primeira ingestão) passaram a usar o `_skip_ou_quebra`, que
  existe exatamente para separar "sem dado para julgar" de "check quebrado".
- Nenhuma leitura BigQuery do `doctor` era limitada. `maximum_bytes_billed` agora vale para
  as sete, travado por um teste estático que percorre o `ast` atrás de um `.query()` sem
  `job_config`. O teto já era passado no `gateway` e no `catalog_resolver`; só aqui não era
  — num comando que o operador roda repetidamente enquanto depura, e cujo custo cresce com o
  acervo (≈ 362 MB por execução, medidos por `dryRun` em prod).

### Adicionado

- **`gold_source_metadata.period_end`** (DATE) — o fim do período de referência mais novo:
  31/12 do `year_end` nas fontes anuais, `last_day(max(reference_date))` no COMEX. Distinto
  de `last_refresh`, que diz quando o PIPELINE escreveu, não quão novo é o DADO. Medido em
  prod: `2026-08-31` para o COMEX, zero linhas sem `reference_date`.
- `SOURCE_FRESHNESS_MONTHLY_SLACK_MONTHS` (default 3) — a tolerância das fontes mensais,
  em meses. Setting próprio porque a anual não serve: medida em anos, ela não enxerga uma
  fonte mensal que travou no meio do ano.
- Teste de paridade entre `dbt/models/serving/*.sql` e `doctor.SERVING_TARGETS` — era o
  único registro sem guarda de deriva (`SOURCE_CHECKS` e `BRONZE_TARGETS` já tinham), então
  uma 8ª mart nasceria fora do gate de prontidão de deploy em silêncio. Estava correto;
  nada o mantinha assim.

### Documentação

- As três afirmações de "~10 segundos" saíram do `doctor.py` e do help do CLI. O caso ruim
  são 10–11 requisições sequenciais a `PROBE_TIMEOUT_S` cada — cerca de 100 s — que é o
  único caso em que alguém cronometra. O módulo agora declara o custo real, e um teste
  impede o retorno da promessa.
- `docs/audits/monitoramento_saude_audit_2026-09-17.md` passou a `HISTORICAL`, nomeando
  esta versão e os guardas novos, conforme a convenção que o próprio relatório registrou.

## [1.83.4] - 2026-09-17

### Documentação

- **Auditoria do monitoramento de saúde** — `docs/audits/monitoramento_saude_audit_2026-09-17.md`.
  Cobre as cinco superfícies que juntas respondem "o pipeline está vivo e o dado está
  chegando?": `embrapa doctor` (29 checks), o ingest heartbeat, o `dbt source freshness`
  agendado, o alerta Cloud Monitoring sobre o Job e o `embrapa monitor`. A tela *Saúde* do
  dashboard fica fora: é saúde do DADO para o pesquisador, não do sistema.
  - **Veredito: a arquitetura está certa.** As três perguntas ortogonais — gatilho · dado ·
    crash — têm cada uma o seu instrumento, e o limite de cada um está escrito ao lado dele.
    Os oito achados são de uma classe só: **pontos onde o instrumento afirma mais do que
    mediu**. Num monitor, um vermelho falso irrita e um verde falso desliga a vigilância.
  - Dois 🔴: (1) `run_all` não tem guarda e duas sondas executam fora do próprio `try`, então
    um `.env` malformado — o caso que o `doctor` existe para diagnosticar — mata o relatório
    inteiro antes de imprimir a linha que já o tinha diagnosticado; o invariante está escrito
    em `tests/test_doctor.py:1181` e é verificado para UMA sonda. (2) o check *Ingest
    heartbeat* lê `max(run_ts)` e descarta a coluna `outcome`, enquanto `ingest all` sai 0 de
    propósito em falha transiente — uma fonte que falha toda semana lê verde nas três
    camadas ao mesmo tempo.
  - Quatro 🟡: *Source data freshness* diz "every source current" sobre o subconjunto que
    apareceu (o `having count(*) > 0` do `gold_source_metadata` faz uma fonte vazia sumir do
    relatório); a janela `monthly` compara ANOS e detecta entre 13 e 24 meses depois, não no
    ~1 mês que o comentário promete; instalação fria pinta de vermelho os dois checks que
    leem tabelas criadas preguiçosamente, em vez de usar o `_skip_ou_quebra` que existe
    exatamente para isso; e nenhuma consulta do `doctor` passa `maximum_bytes_billed` —
    ≈ 362 MB varridos por execução, medidos por `dryRun` em prod.
  - Estado de prod medido junto: 8 fontes no heartbeat com **zero** `failed`, todas dentro da
    janela; `comtrade` corretamente em `pending` (tabela com 20 dias, janela de 34); as 5
    fontes presentes no `gold_source_metadata`. **Todo achado é latente** — são sobre o que o
    monitor deixaria de ver, não sobre algo que está passando agora.

## [1.83.3] - 2026-09-13

### Corrigido

- **Os documentos que ENUMERAM a matriz de valores ganharam as colunas que a v1.82.0 criou.**
  Aquela versão adicionou `val_real_cpi_usd` / `val_real_hicp_eur` às 5 tabelas Gold e aos 6
  marts — e atualizou todo lugar que DESCREVE a funcionalidade, passando batido por todo
  lugar que a enumera, que é justamente onde se procura "quais colunas existem". Três
  versões depois, `ARCHITECTURE.md`, `docs/gold_data_model.md`,
  `docs/frontend_data_contract.md` e a skill `dbt-workflow` ainda ensinavam uma matriz sem
  um quarto dela.
  - **O erro não era só de contagem, era de FORMA.** Esses docs apresentavam a matriz como
    *"as 4 convenções monetárias (× 3 moedas)"*. Essa multiplicação codifica exatamente a
    premissa que a v1.82.0 derrubou: um índice mede os preços de UMA economia, então CPI só
    emparelha com US$ e HICP só com €. `val_real_cpi_brl` não existe e é recusado pelo
    `serving.sql.ALLOWED_VALUE_COLUMNS`. Apresentar a família como produto cartesiano
    convida o leitor a construir a combinação que o pipeline se recusa a servir.
  - A seção § Value columns do `gold_data_model.md` era o caso mais grave: ensinava **uma
    só** das duas lógicas de correção — "deflated to today via the respective BCB chain
    index, optionally converted to a foreign currency at today's FX" — que é precisamente a
    leitura que a v1.82.0 existiu para desfazer. A outra lógica não aparecia.
  - Dois achados independentes no mesmo caminho: `gold_data_model.md` dizia
    *"all four Gold facts"* para o `serving_quality_by_source` (são **cinco** desde o PPM;
    prod devolve 31 linhas em 5 fontes), e a skill `dbt-workflow` afirmava *"28 columns"* no
    `gold_pevs_production` (prod tem **31**, e já divergia antes da v1.82.0). A contagem fixa
    deu lugar a um ponteiro para o `_gold.yml`, que é autoritativo: número cravado que
    ninguém atualiza é pior que número nenhum.
  - Os specs históricos sob `PLANS/` ficaram **intocados** de propósito: um spec é o registro
    do que se construiu à época, e editá-lo para mencionar uma feature posterior falsifica o
    registro em vez de corrigir um documento.
- `tests/test_docs_value_matrix.py` fixa as duas coisas — que um doc vivo que soletra
  `val_real_{ipca,igpm,igpdi}` nomeie também o par estrangeiro, e que nenhum deles volte a
  cravar uma contagem de convenções. Verificado que 6 dos 10 reprovam contra os docs
  anteriores.

### Adicionado

- **`PLANS/correcao_inflacionaria_multimoeda.md` § Pre-flight**: o encanamento entre as duas
  APIs e as colunas Gold não pode ser exercitado antes da virada, mas cada elo dele pode ser
  conferido — e foi, contra **produção**, em 2026-09-13: nomes de coluna do Bronze (os 7 que
  a ingestão grava = os 7 que o modelo lê), formato de data (`dd/mm/yyyy` dos dois clientes =
  o `'%d/%m/%Y'` do modelo), a UNION do `silver_inflation` (10 colunas, posição e tipo,
  contra a perna do BCB viva), a presença das colunas nas 5 Gold e nos 6 marts, e o
  comportamento com o gate desligado (0 não-nulos, IPCA populado). O elo do formato de data
  era o que valia conferir em vez de supor: divergir ali faz o `safe.parse_date` devolver
  NULL, o `where … is not null` descartar **todas** as linhas, e o deflator sair vazio sem
  erro nenhum. Consequência prática: se o passo 4 falhar, a causa está acima deste repo —
  cota, série aposentada, credencial — e não na forma do pipeline.

---

## [1.83.2] - 2026-09-13

### Corrigido

- **A sequência de ligar os deflatores estrangeiros voltou a descrever a sequência real.**
  O `PLANS/correcao_inflacionaria_multimoeda.md` § *Turning it on* é a página que o operador
  abre com o ambiente na frente, e ela ficou em quatro passos enquanto a v1.83.0 tornava a
  chave do BLS um pré-requisito de fato — documentado no `deploy.sh` e no `.env.example`,
  em todo lugar menos onde se lê na hora de executar. Três correções:
  - **A chave virou o passo 1**, e por um motivo mecânico e não estilístico: o `deploy.sh` lê
    `BLS_KEY_SECRET` enquanto constrói o Job, então registrar a chave depois significa fazer
    deploy duas vezes.
  - **A linha de risco da cota estava desmentida pela medição.** Ela dizia que 6 janelas
    contra um teto de 25/dia bastavam e que uma recusa seria "retentada" — mas o teto keyless
    é contado **por IP de saída** e compartilhado, então aritmética de janelas não o limita, e
    retentar não ajuda contra uma cota que já chegou gasta (medido em 2026-09-13). A mitigação
    verdadeira é a chave: v2, janelas de 20 anos, 500/dia que são **da chave**.
  - **O passo da ingestão passou a ser o do Cloud Run Job**, não o `uv run` local, e o `doctor`
    ganhou lugar explícito antes dele — com a observação que justifica esse lugar: sondando da
    máquina do operador, que tem outro IP de saída, uma passagem local não prova nada sobre o
    que o Job vai encontrar *enquanto a cota for por IP*. Com a chave, os dois disputam o mesmo
    teto e a sonda passa a ser preditiva.
  - Ficou dito onde o passo está o que antes se esperava que o leitor deduzisse da existência
    do gate: ligar `DBT_ENABLE_FOREIGN_INFLATION` antes de o Bronze ter linhas aponta o
    `silver_foreign_inflation` para um dataset que responde 404, e isso cascateia por
    `silver_inflation` até todo o Gold.
- `tests/test_turn_on_runbook.py` fixa o vocabulário do runbook contra renomeação silenciosa:
  que ele começa pela chave, que cada identificador que ele cita (`BLS_KEY_SECRET`,
  `make ingest-job-deploy`, `embrapa-ingest-all`, `DBT_ENABLE_FOREIGN_INFLATION`, o comando da
  CLI, o check do `doctor`) ainda existe onde ele diz, e que o aviso da ordem perigosa
  continua lá. A ORDEM em si não dá para testar — mora na prosa; o que se testa é o
  vocabulário de que a prosa é feita. Verificado que os três reprovam contra o runbook antigo.

---

## [1.83.1] - 2026-09-13

### Corrigido

- **O monitor de obsolescência do Bronze voltou a poder passar.** A v1.82.0 declarou a
  fonte `bronze_foreign` com bloco de `freshness`, mas o dataset só existe depois da
  primeira ingestão dos deflatores estrangeiros — então o `dbt source freshness` diário
  passou a reprovar com `Dataset bronze_foreign was not found`, todo dia, desde o merge
  daquela versão (runs 91–93 verdes em `e2c2c5a`; run 94, o primeiro em `320e2dce`,
  vermelho).
  - A causa é um gate que cobriu metade do problema. O `enable_foreign_inflation` foi
    pensado como gate de ORDEM DE BUILD e aplicado ao MODELO (`silver_foreign_inflation`),
    onde de fato evitava a cascata até o Gold. Mas `dbt source freshness` é outro comando,
    em outro workflow, e lê a declaração da FONTE — que ficou sem gate.
  - O custo não é um quadrado vermelho. Esse workflow é o monitor de obsolescência de TODO
    o Bronze e o cabeçalho dele diz que uma violação de nível error avisa o operador por
    e-mail; um run que sempre falha enterra o sinal que ele existe para carregar. Monitor
    que não consegue passar é monitor desligado — a mesma forma do defeito da sonda que
    não conseguia reprovar, corrigido na v1.82.1.
  - A fonte passa a andar no MESMO gate do modelo, via `config: enabled:` da própria fonte
    (o `{% if %}` estruturado não serve: o dbt parseia o schema YAML ANTES de renderizar o
    Jinja, que só roda dentro de valores string). Com o gate desligado o dbt simplesmente
    não tem freshness para essa fonte e a pula; as outras nove seguem medidas. Ligado, ela
    volta com `loaded_at_field` e a mesma janela 10d/17d das séries do BCB com que divide
    o lote semanal. Os dois estados verificados com `dbt parse`.
  - `tests/test_foreign_inflation_gate.py` fixa o invariante que faltava: fonte e modelo
    andam no mesmo gate, porque as duas direções quebram — fonte ligada sem modelo derruba
    o monitor, modelo ligado sem fonte derruba o `dbt build` com "source is disabled".

## [1.83.0] - 2026-09-13

### Adicionado

- **A chave do BLS passa a chegar ao Job de ingestão.** O campo `bls_api_key` já existia no
  `config.py` e o pipeline já o usava, mas o `deploy.sh` **não encaminhava a chave** ao Cloud
  Run Job, e o comentário no script justificava isso: *"o endpoint v1 sem chave cobre a carga
  deste Job (6 requisições para um backfill completo, 1 por run delta, contra um teto de
  25/dia)"*. A aritmética estava certa e a premissa não: **a cota keyless é contada por IP de
  saída**, não por projeto nem por chave. O Job a divide com tudo o mais que sai do mesmo
  endereço e pode encontrá-la já esgotada sem ter feito uma única requisição — foi o que se
  mediu em 2026-09-13, quando o BLS respondeu `REQUEST_NOT_PROCESSED` a uma primeira chamada.
  - Nova variável de deploy `BLS_KEY_SECRET`, espelhando `COMTRADE_KEY_SECRET`: ela nomeia um
    segredo do Secret Manager, e o `deploy.sh` o monta com `--set-secrets`. A chave nunca
    passa pelo `.env` do Job nem pelo script. Com ela a chamada vira v2 — janelas de 20 anos
    e cota de 500/dia que é **da chave**.
  - Os dois segredos (COMTRADE e BLS) agora viajam numa **única** flag `--set-secrets`: o
    `gcloud` trata a flag repetida como SUBSTITUIÇÃO, não adição, então duas flags deixariam
    a primeira chave silenciosamente desmontada em tempo de execução.

### Corrigido

- **A sonda do `doctor` ignorava a chave e sondava sempre o v1.** As duas versões do BLS
  puxam de cotas DIFERENTES, então sondar o v1 num pipeline com chave gasta uma cota que a
  execução real não toca e pode reportar uma recusa que ela nunca encontra — a imagem
  espelhada do falso verde corrigido na v1.82.1. A sonda passa a usar o mesmo endpoint que a
  ingestão usará.
- **A chave não vaza mais para o terminal do operador.** Ela viaja na *query string*, e o
  `requests` põe a URL inteira no texto das suas exceções — ou seja, justamente o caminho que
  reporta falha era o que imprimiria o segredo. A redação acontece ANTES do truncamento:
  cortar uma string meio-substituída deixaria um prefixo utilizável.

---

## [1.82.1] - 2026-09-13

### Corrigido

- **`embrapa doctor` dizia "Foreign inflation reachable: 200 OK" para uma recusa do BLS.**
  O check nasceu junto com os deflatores estrangeiros da v1.82.0 e é exatamente o passo que
  se pede para confirmar que as duas APIs respondem antes de ligar o
  `enable_foreign_inflation` — mas ele só chamava `raise_for_status()`, e o BLS responde a
  recusa por quota com **HTTP 200** e a má notícia no CORPO
  (`status: REQUEST_NOT_PROCESSED`). A cota da v1 sem chave é de 25 requisições/dia **por IP
  de saída**, então um endereço compartilhado a esgota sem que este projeto faça uma única
  chamada. O resultado era a pior forma de falha possível para um health check: uma linha
  verde atestando um deflator que não veio. O cliente de ingestão já sabia disso desde a
  v1.82.0 — `_bls_window` comenta que "o BLS reporta a recusa com 200 e uma string de
  status, então a checagem não pode viver no `_get`" —, mas a sonda do doctor nunca recebeu a
  lição. Agora ela lê o `status` do corpo e leva o motivo junto do veredito, porque "quota
  estourada" e "BLS fora do ar" pedem respostas diferentes do operador.
- **A contraparte no lado do BCE.** Um id de série inválido já vinha como 404 limpo (e o
  `raise_for_status()` pegava), mas uma janela que a série não cobre volta **200 com corpo
  vazio** — host alcançável, nenhuma observação. A sonda passa a exigir uma linha de dado,
  não só o cabeçalho.

---

## [1.82.0] - 2026-09-13

### Adicionado

- **Dólares e euros passam a ter inflação própria.** Até aqui os únicos deflatores do
  projeto eram brasileiros, e a faixa de convenções oferecia moeda e correção como dois
  eixos independentes — então "US$ · IPCA" era uma escolha possível e se lia como dólares
  corrigidos pela inflação brasileira, que não é uma operação que exista. O número por trás
  do rótulo estava certo (`val_real_ipca_usd` = real deflacionado pelo IPCA e convertido ao
  câmbio de HOJE, ou seja, poder de compra brasileiro apresentado em dólares); o que faltava
  era a outra leitura, e faltava dizer qual das duas estava na tela.
  - Nova fonte de referência `foreign-inflation`: **CPI-U** (`CUUR0000SA0`, BLS — todos os
    itens, média das cidades dos EUA, sem ajuste sazonal) e **HICP** da zona do euro
    (`ICP.M.U2.N.000000.4.INX`, portal de dados do BCE). Ambas são NÍVEIS de índice, não a
    variação mensal das séries do SGS, então o Silver as usa direto em vez de encadeá-las.
  - Novas colunas `val_real_cpi_usd` e `val_real_hicp_eur` nos cinco Gold e nos seis marts.
    Elas convertem pelo câmbio do ANO DE REGISTRO e só então deflacionam — ordem inversa à
    das colunas em índice brasileiro, que deflacionam em reais e convertem pelo câmbio de
    hoje. As duas divergem tanto quanto o câmbio real variou no período. Nos bancos de
    aduana, cujo valor de origem já É US$, a correção pelo CPI não passa por câmbio nenhum,
    e por isso é a única coluna real em dólar sem a lacuna pré-1994.
  - Um índice só corrige a moeda da economia que ele mede: `val_real_cpi_brl` e afins não
    existem, e é a allowlist do serving que torna a combinação inconstruível.

### Alterado

- **A faixa de convenções passa a separar as correções por ECONOMIA.** Em vez de uma lista
  única de índices, três bandas — *Sem correção* · *Inflação do Brasil · câmbio de hoje* ·
  *Inflação da própria moeda · câmbio do ano* — e, abaixo delas, uma frase dizendo o que o
  número é, com a negativa explícita quando cabe ("mede poder de compra brasileiro,
  apresentado em dólares: não é a inflação dos EUA"). O sufixo `· câmbio de hoje` some sob
  R$, onde conversão nenhuma acontece. O chip recolhido carrega a economia junto do índice
  (`IPCA · Brasil`), então a distinção sobrevive à faixa fechada.
- Os rótulos de valor do servidor passam a nomear a economia quando o símbolo não basta:
  `Valor real (IPCA · inflação do Brasil, ao câmbio de hoje) — US$` contra
  `Valor real (CPI · inflação dos EUA) — US$`.
- `clampConvention` substitui pela INTENÇÃO: quem estava em US$ · CPI e troca para o euro
  vai para o HICP, não para o IPCA — pedir "a inflação da própria moeda" e receber a
  brasileira devolveria justamente a leitura que a pessoa escolheu não usar. Um índice
  brasileiro sem coluna na moeda pedida (US$ × IGP-M) continua caindo no IPCA, porque ali a
  medição sobrevive à troca.
- O aviso de lacuna ganha o caso em que NENHUM ano tem valor: "a série do CPI ainda não
  entrou na base" — o único motivo acionável, e o que o aviso calava.

### Operação

- O gate `enable_foreign_inflation` começa **desligado**, e é um gate de ORDEM DE BUILD, não
  um interruptor de funcionalidade: `silver_foreign_inflation` lê uma tabela de Bronze que
  responde 404 antes da primeira ingestão, e essa falha cascatearia por `silver_inflation`
  até todo o Gold. Desligado, nada quebra e nada mente — as colunas continuam existindo
  (o pivô não acha linhas e devolve NULL) e as telas relatam a ausência pela mesma nota que
  já trata o IGP-M antes de 1989. Para ligar, nesta ordem: `make ingest-job-deploy` →
  `embrapa ingest foreign-inflation --full` → `DBT_ENABLE_FOREIGN_INFLATION=true` →
  `dbt build --full-refresh`.
- As duas APIs foram implementadas a partir dos contratos publicados, mas **não puderam ser
  exercitadas** no ambiente de build (saída HTTPS para `api.bls.gov` e
  `data-api.ecb.europa.eu` bloqueada). Um id de série errado falha ALTO por desenho — o
  `extract` levanta nomeando a série vazia em vez de reportar sucesso com o deflator vazio —
  então a primeira execução do passo 2 é a verificação.

## [1.81.1] - 2026-09-13

### Documentação

- **O build de produção do dbt não é diário.** CLAUDE.md, ARCHITECTURE.md, o runbook de
  operações e as notas de custo do backfill do COMTRADE diziam "diário"; o
  `dbt-build-prod.yml` roda às segundas e quintas (gatilho 11:30 UTC, que o GitHub dispara
  horas depois) desde 2026-08-26, quando o build respondia por 98,9% do BigQuery faturado.
  A diferença importa: um dado ingerido no domingo esperava até segunda, não até o dia
  seguinte. Documentado o disparo manual (`gh workflow run dbt-build-prod.yml --ref main`),
  que basta sem `--full-refresh` porque todo modelo de Silver/Gold é `table` exceto o
  incremental por ano de ingestão `silver_ibge_pevs`.
- **O IGP-DI desde 1974, registrado.** O CLAUDE.md passa a dizer até onde cada deflator
  alcança, que a inflação é ingerida desde `BCB_START_YEAR=1974`, e que o ano inicial vive
  em DOIS lugares — o padrão do config e o ambiente do Cloud Run Job de ingestão, que o
  `deploy.sh` reconstrói a partir do `.env` de quem faz o deploy. O backfill rodou em
  produção em 2026-09-13 (execução `embrapa-ingest-all-lqmxq`) e o build manual levou ao
  Gold: PAM 1974–1979 em R$ · IGP-DI entre R$ 194,8 e 253,8 bi, contínuo com os R$ 202,1 bi
  de 1980 (previsto antes do merge: 196,3–253,7). O Job passou a ter `BCB_START_YEAR=1974`.
  De quebra, a mesma ingestão trouxe o IPCA e o IGP-DI de agosto de 2026, e o COMEX deixou
  de ter o mês sem correção que a nota da v1.79.0 anunciava.

## [1.81.0] - 2026-09-13

### Corrigido

- **O IGP-DI passa a corrigir 1974–1979 do PAM e do PPM.** Esses anos não tinham valor
  corrigido em índice nenhum, mas o motivo era do pipeline, não da fonte: a inflação era
  ingerida a partir de `BCB_START_YEAR=1980`, o mesmo ano em que o IPCA começa, e isso
  cortava o IGP-DI (SGS 190), que tem série mensal desde 1944. O padrão passa a ser **1974**,
  o primeiro ano do PAM/PPM. As séries que começam depois respondem 404 antes de existir, e
  o cliente pula essas janelas — conferido contra o BCB: de 1974, o IGP-DI traz 312 meses
  até 1999, o IPCA começa em 1980, o IGP-M em 1989, o dólar em 1984, o euro em 1999.

  Previsto antes do merge, com os dados de produção e a variação mensal do BCB: o PAM
  inteiro em R$ · IGP-DI fica entre R$ 195 e 254 bi em 1974–1979, contínuo com os R$ 202 bi
  de 1980 — sem salto de escala, o que confirma a conversão das moedas antigas nesses anos.

  **Exige um passo de operação**: a ingestão semanal é incremental e nunca volta a 1974.
  Depois do merge, rodar uma vez `BCB_START_YEAR=1974 uv run embrapa ingest bcb-inflation
  --full` (o prefixo vence um `.env` antigo com 1980); o build diário do dbt leva ao Gold.
  Até lá, o `reconcile-check` acusa os meses de 1974–1979 que a fonte tem e o Bronze não.

- **A nota de lacuna diz qual correção alcança os anos.** Com o IGP-DI desde 1974, PAM e
  PPM em R$ · IPCA mostram: "A série do IPCA não alcança esses anos. Esses anos ficam fora
  das somas. IGP-DI alcança esses anos." — e a variação acumulada, "(o IGP-DI alcança)". O
  snapshot PERGUNTA aos dados (`valueGap.coveredBy`): antes do backfill a nota não oferece
  nada, porque o IGP-DI ainda tem o mesmo buraco. Um caso já aparece sem backfill nenhum,
  verificado no preview contra produção: o PEVS em R$ · IGP-M não tem 1986–1988 (o IGP-M
  começa em 1989), e a nota diz "IPCA e IGP-DI alcançam esses anos."

- A descrição do IGP-DI no `_gold.yml` dizia "publicado desde 1980"; é desde 1944.

## [1.80.0] - 2026-09-13

### Corrigido

- **Os bancos do IBGE também somavam em silêncio os anos que a convenção não alcança — e
  na convenção padrão.** O Gold do IBGE corrige pelo índice de dezembro de cada ano; onde a
  série do índice não chega, o ano inteiro fica sem valor corrigido. Medido nos marts de
  serving em 2026-09-13: **PAM e PPM não têm valor em R$ · IPCA** — a convenção com que o
  painel abre — **em 1974–1979**, nem em IGP-M em 1974–1988; o PEVS não tem IGP-M em
  1986–1988; e os três não têm € sem correção antes de 1999. As telas abrem com a história
  inteira, então a Visão geral do PAM abria somando 1980–2024 sob o período 1974–2024.

  Os gráficos já desenhavam esses anos como vazios, e a variação acumulada já se recusava
  dizendo o motivo ("sem valor em 1974 nesta convenção"). O que faltava era a nota: nos
  rankings que o servidor soma no período (os produtos de um estado, as UFs de um produto)
  a soma seguia calada. Agora o snapshot de todo banco traz `valueGap`, e a nota da v1.79.0
  aparece abaixo das convenções com o motivo: "Sem valor nesta convenção em 1974–1979. A
  série do IPCA não alcança esses anos. Esses anos ficam fora das somas."

  O COMEX continua lendo o mart mensal; os demais leem o anual (`annual_value_gap`). Uma
  linha só conta como lacuna se tiver valor na moeda do próprio banco — o rebanho do PPM,
  sem preço em convenção nenhuma, não é lacuna desta.

- **A nota passa a dizer POR QUÊ, quando sabe**: o euro antes de 1999; uma série de índice
  que começa depois do começo da história (lacuna no INÍCIO); um índice que ainda não entrou
  na base (lacuna no FIM — o mês mais recente do COMEX, e o ano incompleto do COMTRADE quando
  ele chegar: o COMTRADE também corrige pelo índice de dezembro, e hoje, com dados até 2025,
  não tem lacuna nenhuma).

## [1.79.0] - 2026-09-13

### Corrigido

- **As outras telas do COMEX somavam em silêncio o mês que a correção não alcança.** Visão
  geral, Valor × Volume, Geografia, Perfil e Comparação de produtos, Perfil do território e
  Concentração leem os marts anuais, cuja construção soma os meses — e a soma engole o mês
  mais recente, que fica sem valor corrigido até o índice daquele mês entrar. Em 2026-09-13,
  as 2.275 linhas de agosto de 2026 estavam sem IPCA e sem IGP-DI (o IGP-M já tinha entrado):
  o total corrigido de 2026 cobria janeiro–julho sob o rótulo "2026", enquanto o nominal ia
  até agosto. A v1.78.0 fez as três telas de comércio dizerem isso; agora todas as do COMEX
  dizem, numa nota logo abaixo das convenções: "Parte do comércio de 2026 (agosto) não tem
  valor nesta convenção". O mesmo vale para € sem correção antes de 1999.

  A lista vem do mart mensal, por mês e sem filtro: o Gold junta deflator e câmbio por ano +
  mês, então um índice que falta anula TODAS as linhas daquele mês, qualquer que seja o
  produto, a UF ou o fluxo. Ela vale para qualquer recorte que as telas façam no navegador, e
  uma consulta por convenção serve todas as telas (`valueGap` no snapshot). Sem fração do
  recorte, porque ela depende da seleção; o mês nomeado basta para o leitor saber o que ficou
  de fora. A nota é cortada ao período da tela: quem olha 2010–2025 não vê aviso de 2026.

- Conferido em produção que o problema é só do COMEX: COMTRADE, PEVS e PAM não têm valor
  corrigido faltando desde 1999, e os ~44 mil registros anuais sem valor do PPM são o rebanho
  (estoque), que não tem preço em convenção nenhuma, por construção.

## [1.78.0] - 2026-09-13

### Corrigido

- **Euro sem correção antes de 1999 virava zero — ou sumia da soma em silêncio.** O euro só
  existe desde 1999 e o COMEX começa em 1997: na coluna `val_yearfx_eur` as 1.665 linhas de
  1997 e as 1.758 de 1998 são NULL (medido em produção). Enquanto Parceiros, Sankey e
  Sazonalidade somavam só dólar isso não aparecia; a v1.77.0 os ligou à faixa de convenções
  e deixou a lacuna alcançável.
  - **Sazonalidade** desenhava os 12 meses de 1998 como 0,0 — em dólar, janeiro de 1998 teve
    US$ 0,05 mi — e esses zeros puxavam as médias mensais para baixo. Agora o mês sem valor
    fica vazio no mapa de calor e fora das médias; o mês sem linha continua 0, porque no
    COMEX isso é comércio nenhum registrado.
  - **Parceiros e Sankey** somavam 1999–2026 sob um período que dizia 1997–2026. Os leitores
    passam a devolver onde a coluna falta (`years_without_value`) e quanto comércio fica de
    fora, medido no US$ declarado, que nunca falta (`unvalued_usd` / `total_usd`); as três
    telas o dizem (`valueGap` → `ValueGapNote`). Um parceiro que só comerciou nesses anos
    sai com valor `null` ("—"), não "0,00 mi"; um vínculo do Sankey sem valor não é
    desenhado — está inteiro dentro da lacuna que a nota nomeia.
  - **O preço médio por parceiro** dividiria o valor de 1999 em diante pelo peso desde 1997
    — a quarta regra, as duas metades de uma razão cobrem as mesmas linhas. Agora cada metade
    condiciona-se à presença da outra.

  A lacuna do euro é de anos inteiros. A verificação em produção achou uma segunda, de
  meses: toda correção (IPCA, IGP-M, IGP-DI) falta no mês mais recente do COMEX até o índice
  daquele mês entrar — em 2026-09-13, as 2.275 linhas de agosto de 2026 estavam sem valor
  corrigido, porque o Gold deflaciona mês a mês. As três telas dizem agora "parte do
  comércio de 2026 não tem valor nesta convenção" (2,1% do recorte Acre × castanha em
  US$ · IPCA), sem chamar um mês de ano (`valueGap.partial`). O mart anual escondia essa
  lacuna: a soma dos meses engole o agosto sem deflator dentro de um total de 2026 não nulo,
  e medida no grão anual ela era 0,2% — por isso Parceiros e Sankey tiram o total do mart
  anual e a cobertura do COMEX do mensal (`comex_value_gap`, com os mesmos filtros). As
  outras telas do COMEX que leem valor corrigido ainda somam esse ano parcial em silêncio —
  fica para uma versão própria.

### Adicionado

- **`tests/test_monetary_conventions_guard.py`** — a varredura que teria pegado a v1.77.0
  antes da planilha. Deriva do código as três ligações e reprova a que faltar: (1) nenhuma
  soma monetária com a coluna escrita no SQL — o par de cobertura é reconhecido pelo alias,
  e os dois leitores nominais por desenho têm o motivo escrito ao lado; (2) toda chamada do
  seam a um leitor que aceita `value_column` o passa explícito, porque o padrão do leitor é
  o US$ nominal silencioso; (3) toda rota que chama um seam que resolve a convenção lê e
  repassa `currency`/`correction`. Cada regra tem a guarda do instrumento: reprova a forma
  de antes da v1.77.0 e acha o que existe hoje.

- **"nominais" nas séries em dólar do Multi-fonte e da análise curada.** Espelho comercial
  (US$ bi), porteira × porto (US$/kg) e valor agregado (US$ bi, US$/kg) atravessam décadas
  em dólar de cada ano. Essas telas não têm faixa de convenções — comparam fontes, não
  moedas —, então nada afirmava uma correção; mas "US$" sozinho convida a ler um dólar de
  1997 como um de hoje. O rótulo passa a dizer "nominais", e uma nota diz para que a série
  serve: comparar as fontes no mesmo ano.

## [1.77.0] - 2026-09-12

### Corrigido

- **"Parceiros comerciais" ignorava a moeda e a correção escolhidas.** A faixa de
  convenções dizia "Correção IPCA" e o ranking somava **US$ nominal** para qualquer
  escolha: `val_yearfx_usd` estava escrito no SQL de `trade_by_partner`, e nem a rota nem o
  produtor liam `currency`/`correction`. Achado conferindo a planilha de uma pesquisadora
  contra o painel — Acre × castanha-do-pará, 1997–2026: o painel mostrava Peru US$ 78 mi e
  Bolívia US$ 48 mi sob "IPCA", e isso é, ao dólar, a soma **nominal** de exportação +
  importação (77,65 + 0,56 e 47,12 + 0,69, medido em `serving_comex_annual`). Corrigida
  pelo método do Gold (US$ → R$ no câmbio do ano → IPCA → US$ no câmbio atual), a
  exportação fica Peru **84,84 mi** e Bolívia **51,77 mi**. Aqui a ordem não mudou; num
  ranking histórico ela pode mudar, porque a correção pesa mais nos fluxos antigos.

  `/api/partners` agora recebe `currency` + `correction` como o `/snapshot` e resolve a
  coluna por `seam.effective_value_column`. Exportação, importação, total, a parte com
  peso e o numerador do preço leem a **mesma** coluna — um total deflacionado ao lado de um
  preço nominal seria o mesmo defeito em outra linha. O `unit` do payload vem da coluna
  **realmente somada**, não do pedido (US$ × IGP-M cai para R$, e a unidade acompanha), e o
  novo `valueLabel` põe a convenção na tela, logo acima do ranking. O preço médio e a
  faixa de preço tinham "US$" escrito à mão e passaram a usar a unidade do servidor.

- **"Fluxos territoriais" (Sankey) tinha o mesmo defeito, e recebeu a mesma correção.**
  `trade_flows` somava `val_yearfx_usd` fixo e `/api/flow` não lia a convenção. Agora segue
  a faixa como o ranking, com `unit` e `valueLabel` pelo mesmo critério — o `valueLabel`
  aparece no canto do diagrama, onde antes estava só "US$". Medido em produção, Acre →
  Peru: US$ 77,65 mi nominal, US$ 84,84 mi em US$·IPCA, R$ 432,51 mi em R$·IPCA — os mesmos
  números do ranking, como tem de ser.

- **O Sankey rotulava milhões como unidades.** O servidor manda os valores já em milhões
  (`serialize_flow` divide por 1e6 — Acre → Peru chega como `77,65`), e a tela passava esse
  número ao `autoScaleNum` como se fosse dólar cru: saía "US$ 77,6" para US$ 77,6 milhões, e
  um total de 50 mil milhões virava "US$ 50 mil". O comentário da tela registrava a
  intenção ao contrário — dizia ter trocado uma heurística que "assumia que o valor já
  vinha em milhões", e ele vinha —, e o teste passava porque alimentava dólar cru. A tela
  agora converte de volta antes de escalar, e o teste usa a unidade do contrato, com
  Acre → Peru medido em produção como âncora.

- **"Sazonalidade" também ignorava a convenção — e também rotulava milhões como
  unidades.** Mesma correção das outras duas, com uma diferença: a mart mensal
  (`serving_comex_seasonality`) guardava só `val_yearfx_usd`, então passou a carregar a
  mesma matriz de moedas da anual. Conferido em produção antes do build: para Acre ×
  castanha, a base do Gold dá 147,26 mi US$ nominal, 162,53 mi US$·IPCA e 828,55 mi
  R$·IPCA, idênticos à `serving_comex_annual`.

  Um merge publica a aplicação e reconstrói as marts **em paralelo** — em 2026-09-09 a
  aplicação ficou no ar 3m32s antes da mart. Por isso o seam consulta o esquema da mart
  (metadado da tabela, grátis, em cache pelo TTL das marts) antes de pedir a coluna:
  enquanto ela não existe, serve o US$ nominal de sempre e o rótulo diz "a série mensal
  ainda não tem a correção escolhida", em vez de a consulta falhar para todo mundo no
  padrão R$·IPCA. A tela convertia milhões como se fossem unidades em três lugares —
  cartões, mapa de calor e eixo de Capital — e agora converte uma vez, na entrada.

- Os aliases do SQL de parceiros, do Sankey e da Sazonalidade deixaram de afirmar a moeda:
  `value_usd`/`total_value_usd` → `total_value`, `price_usd_per_kg` → `price_per_kg`, e
  `exp_value`/`imp_value`/`priced_value`. A coluna não é mais sempre dólar.

### Observado, fora deste escopo

- A planilha que motivou a conferência corrige US$ multiplicando direto pela razão do
  IPCA — a inflação do **real** aplicada ao **dólar**, sem a variação cambial. Um dólar de
  2005 sai 3,07× o de hoje (1,56× pelo método do Gold); como as vendas do Acre à Bolívia se
  concentram em 2004–2015 e as ao Peru a partir de 2016, a planilha inverte o ranking
  (Bolívia 106,8 mi × Peru 93,9 mi). Os dados das duas são idênticos, ano a ano, ao dólar.
## [1.76.2] - 2026-09-09

### Adicionado

- **`docs/divergencias_de_conteudo.md`** — o registro do código cujo **conteúdo** a fonte
  classificou errado. É a contraparte declarada do `nomenclatura_divergencias.md`, e a
  diferença decide onde uma coisa entra: aquele é de **nome** e gerado por script; este é de
  **conteúdo**, achado empírico, mantido à mão. Uma divergência de conteúdo **não tem
  conserto no pipeline** — valor e quantidade estão certos, o código sob o qual a fonte os
  declarou é que não está.

  Primeiro caso registrado, medido em produção: **`1005 10` (milho para semeadura)**. No
  COMTRADE, **75% do peso** declarado como semente está a preço de commodity — 88,88 mi t
  contra 29,71 mi t. Quem calcular o preço implícito do código no mundo obtém US$ 1,01/kg
  quando a semente é **3,27**. No COMEX a contaminação é de **10,8% do peso e 1,5% do
  valor**: o MDIC classifica bem, o agregado de ~200 reportantes não — e essa assimetria é
  o achado mais útil, porque diz de qual lado o dado serve.

  **A curadoria separou os agrupamentos** (fora do repo, no `research_inputs`): `milho`
  ficou com os códigos de grão e foi **renomeado para "Milho em grão"** — ele perde ~530
  mil t (COMEX) e 29,7 mi t (COMTRADE) de volume, e uma série que muda de conteúdo sem
  mudar de nome é o defeito que este projeto persegue em toda parte. Os códigos de
  semeadura foram para o novo `semente_de_milho`.

  O doc também diz o que a separação **não** conserta: "Semente de milho" continua com 75%
  de milho comum do lado COMTRADE. Arrumou-se o agrupamento, não o dado do reportante.

  Vale registrar como isso apareceu: **ninguém procurava.** O detector de preço implícito
  marcou 2.989 linhas do COMTRADE em `PROBLEMATIC` e elas estavam lá havia versões — o
  sistema funcionava, faltava ler a saída. A assinatura que distingue este caso de um erro
  de digitação é ser **sistemático**, não esparso.

---

## [1.76.1] - 2026-09-09

### Adicionado

- **`accepted_values` na flag do `serving_quality_by_source`.** As cinco tabelas Gold já
  tinham a guarda; o mart — que é o que a TELA lê — só tinha `not_null`. Uma flag nova ou
  com typo chegaria ao donut sem rótulo pt-BR: o `_FLAG_LABEL_PT` do serializer não a
  conheceria e o `decorate` cairia no id em inglês, violando a regra de idioma justamente
  na tela do pesquisador. Falhar o build custa menos que descobrir isso em produção.

### Alterado

- **A janela do detector de outliers passa a incluir a `tabela`** nos dois bancos
  multi-tabela (`partition by product_code, tabela, family`). A identidade de um produto é
  `(banco, tabela, código)`: sem a tabela, dois produtos de metades diferentes que
  dividissem um código compartilhariam a mediana de preço, e o detector escoraria um
  contra a distribuição do outro.

  **Não muda um número sequer, e isso foi medido, não suposto:** rodei o modelo compilado
  contra produção sem escrever e comparei linha a linha com a tabela viva — **0
  divergências em 1.351.477 linhas do PEVS**. Os conjuntos de códigos das duas metades são
  disjuntos hoje. A mudança é de correto-por-acidente para correto-por-construção, que é a
  mesma lição da v1.46.5 — lá o gate de visibilidade casava só `(source, code)` e as duas
  metades sumiam juntas, invisível pelo mesmo motivo até deixar de ser.

### Corrigido

- **Dois comentários no `MainScreen` diziam "~95 mil linhas" para o PEVS.** São
  **1.351.477** — 14× fora. Comentário não quebra teste e não aparece na tela; só engana
  quem for calibrar alguma coisa por ordem de grandeza.

---

## [1.76.0] - 2026-09-09

### Corrigido

- **A perspectiva Qualidade mostrava dois denominadores ao mesmo tempo.** Os cartões de
  flag renormalizavam pelas flags marcadas; a linha temporal e a área empilhada leem
  `qualityTs` cru, do acervo. Com um subconjunto marcado, os cartões somavam 100% e o
  gráfico logo abaixo somava 34% — na mesma tela, sobre os mesmos dados.

  Fazer os dois baterem tinha duas soluções opostas, e a tela já dizia qual: a legenda do
  strip promete *"Distribuição no **acervo completo** do banco"* e o subtítulo do card do
  Panorama promete *"acervo do banco"*. Quem contradizia era a renormalização. Ela sai.

  O segundo defeito que ela causava é o pior: **uma fração renormalizada muda quando o
  leitor clica, sem o dado mudar.** Marcar só "Valor problemático" — 14 linhas no PEVS —
  fazia o cartão ler **"100%"**. Agora lê **"0,0% · 14 linhas"**, que é a verdade. As chips
  de flag escolhem *o que olhar*; não redefinem a população.

  No Panorama o mesmo card lia **"100%"** sob o subtítulo *"acervo do banco"* quando só o
  OK estava marcado, e o *"% do valor examinado"* caía para o `valueShare` do OK sozinho
  (79% em vez de 99,3%), porque as demais flags examinadas tinham sido filtradas fora. Os
  três números passam a ler `qualityFlagsFull` — a lista sem o recorte, irmã do
  `ufDataFull` que já existia pelo mesmo motivo. Medido em produção: PEVS com só o OK
  marcado lê **18,2% · acervo do banco · 99,3% do valor examinado**.

  Também corrige o total do "X de Y linhas" na Qualidade, que somava só as flags marcadas
  — com o OK sozinho, o denominador virava o próprio numerador e a linha lia "X de X".

  Segue renormalizando **uma** coisa, e deliberadamente: a composição por produto
  (`FlagBars`), onde a barra empilhada precisa fechar em 100% para ser legível. Ali a
  fração é uma afirmação sobre o produto, não sobre o acervo.

---

## [1.75.0] - 2026-09-09

### Alterado

- **plotly.js 3.7.0 → 4.0.0.** Substitui o #408 do dependabot, que estava com o CI
  vermelho: a v4 quebra um teste, e o bump sozinho não bastava.

  **A quebra, e por que ela não é do dashboard.** Os `plotly.js/lib/*` são fachadas —
  `lib/core.js` é literalmente `require('../src/core')` — e na v4 esse fonte está migrando
  para TypeScript: `src/lib/index.js` faz `require('./mod')` onde só existe `mod.ts` (19
  arquivos `.ts` no `src/`, nenhum no `lib/`). O Vite/Rolldown resolve a extensão, então o
  **build de produção passa**; o Vitest carrega em CommonJS e morre com
  `Cannot find module './mod'`. Não é o `server.deps.inline` que resolve — o `require`
  acontece fora do resolvedor do Vite.

  A correção é uma linha e é o padrão da casa: `_base.colorbar.test.js` era o **único**
  teste de gráfico que não mockava o `plotlyBundle`, e ele nem quer o Plotly — testa
  `colorbarAnchors`, função pura, e só o alcançava de carona pelo import de `_base.jsx`.
  Todos os outros (BarChart, Heatmap, StackedArea, FlagBars, …) já mockavam.

  **Verificado no navegador contra o BigQuery de produção**, porque a v4 troca o parser de
  cores (TinyColor → culori, que *rejeita* cores não-CSS-válidas) e nenhum teste pega isso.
  Os quatro traços do bundle parcial renderizam: `scatter` (2 linhas, eixo com os sufixos
  pt-BR "20 bi"/"40 bi" — o `ptBrMagnitude` sobreviveu), `bar` (60 barras), `heatmap`
  (com colorbar) e `sankey` (31 nós, 40 links). A paleta resolve certo: `--viz-1` `#1D4D7E`
  chega como `rgb(29, 77, 126)`.

  O risco do culori é baixo aqui **por construção, não por sorte**: `resolveColor` já
  converte `var(--x)` para o valor concreto antes do Plotly, e toda a paleta é hex puro —
  nenhum `oklch`/`lab`/`color-mix` em variável que alimente gráfico.

  Sem impacto das demais quebras da v4: os traços `*mapbox` removidos não eram usados (o
  mapa é `heatmap` em grade + MapLibre à parte), não há MathJax, e o Node mínimo 22 está
  coberto — `engines: ^24`, `node:24-slim` no Dockerfile, `.nvmrc` no CI.

---

## [1.74.2] - 2026-09-09

### Alterado

- **A `sa-claude-code-web-dev` perdeu escrita em produção.** Ela detinha
  `roles/bigquery.dataEditor` no projeto inteiro — escrita e exclusão em `gold`, `silver` e
  no log append-only de `research_inputs`, cujo `edited_by` é a trilha de auditoria da
  curadoria. O script que cria a conta já argumentava contra isso nos próprios comentários
  (*"a leaked key = full prod-data write"*) e concede `dataViewer`; as permissões vivas é que
  tinham divergido, para mais privilégio.

  | | antes | depois |
  |---|---|---|
  | dados | `bigquery.dataEditor` (escrita em tudo) | `bigquery.dataViewer` (leitura) |
  | jobs | `bigquery.jobUser` | `bigquery.user` (subsume o jobUser) |
  | caminho dev | implícito, via `dataEditor` | `WRITER` explícito nos três `dbt_dev_*` |

  **A entrada de WRITER não é redundante, e essa é a parte não óbvia.** O script pressupõe
  que a SA *"becomes OWNER of the `dbt_dev_*` datasets it creates"* — verdade só para os que
  ela mesma cria. Os que existem foram criados por um operador humano, então ela não é dona
  de nenhum, e `bigquery.user` não alcança dataset alheio. Sem o ACL explícito, tirar o
  `dataEditor` levaria junto a escrita do sandbox. Ficou invisível enquanto o `dataEditor`
  mascarava.

  Aplicado conceder → provar → revogar. Provado DEPOIS das revogações via
  `testIamPermissions` impersonando a SA — método que prova a ausência de escrita **sem
  escrever nada**: ela tem `tables.getData`, `jobs.create` e `datasets.create`; e não tem
  `tables.create`, `tables.updateData`, `tables.delete` nem `datasets.update`.

- **`scripts/setup-claude-code-web-sa.sh` reproduzia um estado quebrado.** Concedia
  `storage.objectViewer` — leitura — no bucket onde a SA precisa **escrever** (`backup-gold`
  e o arquivo raw da ingestão), e não criava o papel custom que o `ensure_bucket()` exige.
  Um projeto novo nasceria sem caminho de escrita. Agora concede `objectUser` + o papel
  `bucketConfigReaderWriter`, e adiciona o WRITER nos `dbt_dev_*` pré-existentes.

### Corrigido

- **`docs/iam_setup.md` §2.5** deixou de descrever a divergência como item em aberto — ela
  foi reconciliada. Registra o estado final, o método de prova (e por que
  `testIamPermissions` é preferível a ler a política: a política diz o que foi concedido, o
  teste diz o que é efetivo) e a razão pela qual o papel custom e as entradas de WRITER não
  podem ser removidos como redundantes.

### Notas

- **Segue em aberto, e é agora a exposição principal: a chave JSON.** O passo 5 do script
  emite uma chave `USER_MANAGED` baixável — medida em 2026-09-09, `490bfb9a…`, criada em
  2026-05-21, `validBeforeTime` **9999-12-31**: nunca expira. Nunca foi commitada
  (`git log --all` não acha o caminho) e o `.gitignore` cobre `**/sa-*.json`. O
  estreitamento acima reduziu o que um vazamento dela alcançaria, mas não mexeu na chave.
  Rotacionar **quebra o sandbox até alguém colar a substituta**, então é ação de operador,
  como apagar uma service account. A saída durável é ficar sem chave: as quatro identidades
  de CI deste repo já autenticam via WIF.

---

## [1.74.1] - 2026-09-09

### Corrigido

- **`docs/iam_setup.md` não conhecia a `sa-claude-code-web-dev`.** O arquivo se apresenta
  como o inventário de identidades do projeto — é ele que a nota do `sa-dashboard-smoke-ci`
  manda consultar antes de migrar qualquer identidade — e essa SA não estava lá, embora
  tenha permissões reais no BigQuery e no bucket de produção que guarda os backups. Nova
  **§2.5** com o que ela detém, quem a cria (`scripts/setup-claude-code-web-sa.sh`) e o
  registro da restrição feita hoje.

  Junto, duas coisas que o arquivo afirmava e não se sustentam:

  - O comando de verificação (§2.6) filtra por `displayName:*Prod`, que **não lista** essa
    SA ("Claude Code Web Development"). Enumerar por ali e tratar como inventário completo é
    exatamente a armadilha que carregou o `sa-dashboard-smoke-ci` através do rename da
    v1.52.0, três semanas depois de ele ter sido declarado aposentado. A nota agora diz que
    o inventário é o arquivo, e o comando é só uma amostragem.
  - O Overview dizia "quatro service accounts". São cinco; a quinta só não é criada por
    este guia.

### Alterado

- **`sa-claude-code-web-dev` perdeu `roles/storage.admin` no bucket do datalake**
  (`gs://…-datalake`, onde vivem os snapshots de Gold e de `research_inputs`). O binding era
  de bucket, não de projeto, mas permitia a essa identidade de DESENVOLVIMENTO apagar o
  bucket, seus objetos, e reescrever IAM e retenção dele.

  Trocado por `roles/storage.objectUser` + um papel custom novo,
  `bucketConfigReaderWriter` (`storage.buckets.get` + `update`). O papel custom é
  necessário: `objectUser` **não concede permissão de bucket alguma**, e `ensure_bucket()`
  chama `bucket.exists()`/`reload()` em todo `backup-gold` e em toda ingestão — só
  `objectUser` quebraria os dois na primeira linha.

  Aplicado na ordem conceder → provar → revogar, e provado DEPOIS da revogação,
  impersonando a SA: `exists()` ok, `reload()` ok (versioning + 7 regras de lifecycle),
  objeto create/get/delete ok, `getIamPolicy` negado.

### Notas

- **Fica registrado em aberto**, na §2.5: as permissões vivas dessa SA divergiram do script
  que a cria, para MAIS privilégio. O script concede `bigquery.dataViewer` e comenta, com
  todas as letras, por que não usa `dataEditor` ("a leaked key = full prod-data write") — e
  é `dataEditor` project-wide que a conta detém hoje, com uma chave JSON emitida. Não
  alterado aqui: decidir qual é a intenção é decisão de dono, não faxina.

---

## [1.74.0] - 2026-09-08

### Corrigido

- **O filtro "Qualidade dos dados" não recorta dado nenhum — e a tela dizia o
  contrário em dois lugares.** Nenhum mart de serving carrega `data_quality_flag`
  (só `serving_quality_by_source`, que é a própria contagem de flags), então não
  existe caminho para recortar as séries por bandeira: a seleção alcança os painéis
  de qualidade e nada mais. Mas ela aparecia como uma seção numerada do menu, ao lado
  de produto e geografia, e o rodapé afirmava *"os filtros serão aplicados sobre
  gold_…"* — para ela, falso.

  Pior, o contador **"Seleção ativa · Linhas"** multiplicava a estimativa pelo
  `flagShare`: marcar só *"Valor problemático"* fazia o cabeçalho ler **"20 de 1,4 mi
  linhas"** enquanto todos os gráficos seguiam desenhando 1,4 mi. O contador descreve
  o que está na tela, então `flagShare` sai do produto — o mesmo motivo pelo qual
  `valueShareForRange` saiu dali na v1.45.0. Ele continua exposto em `_shares`: como
  NÚMERO é honesto ("esta fração das linhas do Gold carrega as flags marcadas"), só
  não é um recorte da tela.

  A seção ganha uma nota de escopo dizendo o que a seleção alcança, o rodapé passa a
  nomear os filtros que realmente se aplicam à tabela, e os `hint` do
  `filtersSchema` dizem o mesmo — a resposta fica onde a pergunta nasce.

- **`share` e `valueShare` cobriam populações diferentes.** Ao recortar por flags,
  `dataFilters` renormalizava só a fração de LINHAS; a de VALOR atravessava intacta,
  com o número do acervo inteiro. O card do Panorama lia então a fração de linhas do
  mundo das flags marcadas e, na linha de baixo, a fração de valor do mundo inteiro —
  dois números certos sozinhos e incoerentes juntos. É a quarta regra do projeto ("as
  duas metades de uma razão cobrem as mesmas linhas") na sua forma mais discreta: aqui
  não é uma razão, são dois totais lado a lado, e o defeito é o mesmo. As duas passam
  a renormalizar juntas, por `sumPresent`/`ratioPresent` — um banco sem valor algum
  mantém a fração NULA em vez de virar "0% do valor".

- **"X% do valor examinado" era o complemento do não avaliado.** `1 − UNSCORED`
  parece a mesma conta e não é: incompleto, valor/quantidade/peso ausente e área
  inconsistente também nunca passaram pelo detector, e o complemento os contava como
  examinados. Medido em produção 2026-09-08, o COMTRADE publica **25.630** linhas com
  valor e sem quantidade (`MISSING_QUANTITY`), **0,893% do valor**: o card lia
  **96,8%** sob um rótulo que promete **95,9%**. Passa a somar as flags EXAMINADAS
  (`window.EXAMINED_FLAGS` — OK + atípicas + problemáticas), que é o que o rótulo diz.

- **O corte de 20 produtos era aplicado ANTES do recorte do pesquisador.** O
  serializer devolvia o top-20 por volume de linhas, e só então o cliente filtrava
  pelos produtos selecionados — de modo que escolher o 50º maior código do COMEX (que
  tem **110**) abria um painel **vazio**, sem dizer por quê, e a legenda "N de 20
  produtos" apresentava 20 como o universo do banco. O corte é de LEGIBILIDADE, então
  passa a cair no cliente, **depois** da seleção; o servidor devolve o banco inteiro
  (com um teto de payload de 500, mantida a ordenação). Medido: COMEX passa de 20 para
  **107** produtos no payload (110 menos os 3 escondidos pelo gate de visibilidade), o
  denominador da legenda vira o universo real, e quando o corte age ele é NOMEADO —
  *"20 de 107 produtos · os 20 com mais linhas (87 não exibidos)"*.

### Adicionado

- **`dataFilters.cov.test.js`** — as duas frações renormalizam juntas; um banco sem
  valor mantém `valueShare` nulo.
- **`ViewOverview.test.jsx`** — um recorte com `MISSING_QUANTITY` separa a soma das
  examinadas do complemento do não avaliado (95% e não 97%).
- **`ViewQuality.test.jsx`** — um produto fora dos 20 maiores aparece quando é o
  selecionado; o corte age em 20 e diz quantos ficaram de fora.
- **`MainScreen.cov.test.jsx`** — o contador de linhas ignora `flagShare` e continua
  honrando as demais dimensões.

---

## [1.73.0] - 2026-09-08

### Corrigido

- **2.022.856 linhas de rebanho eram `OK` sem nunca terem passado pelo detector.**
  Desde a v1.49.0 `OK` significa **examinada pelo detector de preço implícito e
  aprovada** — e a PPM foi o único banco onde essa distinção não chegou. As linhas de
  **estoque** (`measure_kind = 'stock'`, o efetivo dos rebanhos) são uma contagem de
  cabeças: não têm valor por construção, logo não têm preço implícito, logo não há o que
  examinar nelas. É o caso de manual do "sem base para avaliar" — exatamente o que
  `UNSCORED` nomeia. Mas elas recebiam `OK`, afirmando um exame que nunca aconteceu, em
  **57% do banco inteiro**.

  Era isso que fazia a PPM parecer o banco mais saudável do acervo (69,7% `OK`, contra
  18,2% do PEVS). Não era saúde: era a marca não aplicada. Medido contra o BigQuery de
  produção em 2026-09-08, com o modelo compilado e rodado sem escrever:

  | | antes | depois |
  |---|---|---|
  | `OK` (linhas) | 69,70% | **12,53%** |
  | `UNSCORED` (linhas) | 29,98% | **87,15%** |
  | `OK` (valor) | 76,755% | **76,755%** |
  | `OUTLIER_VALUE` (valor) | 21,975% | **21,975%** |

  **As frações por VALOR não se movem um dígito**, e é isso que mantém a leitura honesta
  em vez de alarmante: um rebanho vale R$ 0 aqui por construção, então o card do Panorama
  continua lendo "99,7% do valor examinado" ao lado da fração de linhas. A completude
  continua tendo precedência — um efetivo sem contagem segue `MISSING_QUANTITY` — e o
  ramo é gatilhado pelas mesmas vars da flag, então uma build com o recurso desligado
  compila para o par `OK`/`MISSING_QUANTITY` anterior.

  ⚠️ **Exige rebuild do Gold** (`gold_ppm_production` é `materialized='table'`): a flag
  é materializada. O `dbt build` diário propaga; para uma preservação de fronteira use
  `make dbt-build-prod-with-backup`.

- **A legenda "o que significa cada flag" explicava a minoria dos casos de "Não
  avaliada".** O texto citava só a lacuna do deflator — **12,8%** das linhas `UNSCORED`
  da PAM. O motivo dominante, **69,8%**, é o **zero medido** (o `-` do SIDRA: o município
  produziu zero, e sem quantidade não há preço a conferir), e outros **17,4%** são o piso
  de materialidade. No COMEX o piso sozinho responde por **98,2%**. A descrição passa a
  enumerar as quatro situações + o caso estrutural do rebanho, e diz a proporção que
  importa: costuma ser a marca da maioria das linhas e de quase nada do valor.

  A descrição de `OK` também ficou explícita sobre ser uma afirmação **estreita** —
  "examinada e aprovada", não "íntegra".

- **As cinco entradas de `data_quality_flag` no glossário descreviam a taxonomia anterior
  à v1.49.0.** Nenhuma delas mencionava `UNSCORED` — a flag majoritária em quatro dos
  cinco bancos — nem `AREA_INCONSISTENT`. O glossário é a referência que o pesquisador
  abre dentro do produto; ele descrevia um sistema que não existe mais. As cinco passam a
  explicar as duas perguntas que a flag responde (completude e plausibilidade) e a listar
  as marcas reais de cada banco.

- **Comentários e contratos que afirmavam o estado anterior.** `gold_comtrade_flows.sql`
  dizia que as ~56,5 mil linhas sem peso "ficam OK": desde o escopo `all` elas são
  `UNSCORED` — **53.898**, medido. `contracts.js` e `docs/frontend_data_contract.md`
  listavam parte dos motivos. `CLAUDE.md` chamava a taxonomia de "12 valores / 10
  emitidos" quando são **13 / 11 emissíveis** — nunca mencionou `AREA_INCONSISTENT`.

### Adicionado

- **`tests/test_quality_macros_invariants.py`** — o ramo de estoque da PPM chega a
  `UNSCORED`, `MISSING_QUANTITY` continua tendo precedência, e o ramo segue gatilhado
  pelas vars (build com o recurso desligado volta ao par anterior).

---

## [1.72.0] - 2026-09-08

### Corrigido

- **Três telas liam a taxonomia de qualidade com a definição anterior à v1.49.0.**
  Desde aquela versão `OK` significa **examinada pelo detector de preço implícito e
  aprovada** — as linhas que ele não pôde escorar saíram para `UNSCORED`. A mudança
  chegou ao modelo e ao card do Panorama, mas três leitores ficaram para trás, cada um
  afirmando algo que os dados não sustentam.

  - **A ficha técnica do Perfil do produto ainda chamava essa fatia de "Linhas
    íntegras"** — o rótulo que o resto do produto aposentou justamente por ler como
    laudo de integridade. Num produto do PEVS a linha marcava *"Linhas íntegras:
    20,5%"* e **não dizia nada sobre os outros 79%**, que não são defeito: são
    município que mediu produção zero, remessa abaixo do piso de materialidade e o
    vão do deflator pré-1980. O card passa a se chamar **"Linhas examinadas sem
    ressalva"** e ganha ao lado **"Sem base para avaliar"**, o mesmo par que o
    Panorama já usava. Medido em produção com o servidor local contra o BigQuery:
    madeira em tora (extração) lê 20,5% / 79,0%.

  - **O `README` recomendava `data_quality_flag = 'OK'` como filtro padrão no Looker
    Studio.** Era correto quando foi escrito e virou conselho danoso: medido em
    2026-09-08, esse filtro descarta **66% a 82% das linhas** de cada banco e — muito
    pior — **8% a 23% do valor**, porque joga fora todos os `OUTLIER_*`, que são os
    grandes produtores legítimos (20,2% do valor no PEVS, 23,0% no PPM). A recomendação
    passa a ser excluir só os `PROBLEMATIC_*`, com o aviso do porquê.

  - **A tabela de flags do `README` descrevia 11 valores.** São **13** (11 emissíveis +
    2 reservadas): faltavam `UNSCORED` — a flag MAJORITÁRIA em quatro dos cinco bancos —
    e `AREA_INCONSISTENT`. Ambas entram, junto da leitura pesada por valor, que é a que
    impede o número de linhas de soar como alarme.

- **A qualidade por produto casava e rotulava pelo NOME do produto, não pelo código.**
  Três produtos do PEVS carregam a MESMA `product_description` nas duas metades —
  madeira em tora (3435/3457), lenha (3434/3456) e carvão vegetal (3433/3455). Selecionar
  a metade de extração arrastava junto a de silvicultura, e as duas apareciam como duas
  barras sob um rótulo **idêntico** — com perfis bem diferentes (madeira: 20,5% contra
  48,6% de linhas examinadas sem ressalva). É o mesmo defeito que o Donut do Panorama já
  tinha corrigido; o helper `labelProductRows` existe desde então e a perspectiva
  Qualidade não o usava. Agora o recorte é por **código** e o rótulo passa pelo helper,
  que sufixa "· extração" / "· silvicultura" **apenas quando os dois estão na tela** —
  uma metade sozinha não tem o que desambiguar.

  Para isso `qualityByProduct` passou a carregar a `tabela`: a identidade de um produto é
  `(banco, tabela, código)`, então o grão do agregado — no SQL e no serializer — é o trio,
  não o código sozinho. Hoje os conjuntos de códigos das duas tabelas são disjuntos e o
  agrupamento antigo era exato; o que faltava não era a soma, era o leitor conseguir
  distinguir duas barras homônimas.

- **`QTS_KEY` (ViewQuality) não tinha `UNSCORED`.** Resolvia pelo fallback
  `f.id.toLowerCase()`, que por acaso acerta todas as chaves — e com isso anulava
  silenciosamente a garantia que o próprio mapa existe para dar ("uma flag nova tem de ser
  adicionada deliberadamente, em vez de renderizar zero"). A entrada que faltava era a da
  flag majoritária.

### Adicionado

- **`ViewQuality.test.jsx`** — dois testes sobre os homônimos do PEVS, com o
  `labelProductRows` REAL (não um stub): uma metade selecionada produz **uma** barra;
  as duas produzem **duas barras com rótulos distintos**.
- **`tests/test_webapi_serializers.py`** — `_quality_by_product` mantém dois produtos
  homônimos como duas linhas, cada uma com a sua `tabela`.
- **`tests/test_serving.py`** — o `group by` do agregado inclui a tabela.

---

## [1.71.2] - 2026-09-08

### Corrigido

- **A documentação do contrato de parceiros estava defasada — e não desde ontem.**
  `docs/frontend_data_contract.md` §4.2 descrevia `{ name, exp, imp, value }` enquanto o
  serializer já emitia `weight`, `price` e `belowFloor` havia várias versões. O
  `pricedShare` da v1.70.0 apenas alargou a distância. Uma documentação defasada não
  quebra teste, não aparece na tela e não tem sintoma: só o integrador que confia nela
  descobre, e tarde.

  A §4.2 passa a descrever o payload inteiro, incluindo POR QUE o ranking é ordenado no
  servidor (a ordem das linhas **é** o corte top-N: o SQL não tem `LIMIT`), o que
  `pricedShare` significa, e a exclusão do autocomércio. A linha `/partners` do
  `PLANS/react_migration_contract_map.md` ganhou os parâmetros que faltavam
  (`metric`, `reporters`, `partners`).

### Adicionado

- **`tests/test_partner_contract_doc.py`** — deriva do serializer as chaves que
  `/api/partners` realmente devolve e exige que a §4.2 mencione cada uma. Não confere a
  prosa (nenhum teste pode), mas impede que um campo novo entre no contrato sem aparecer
  no documento. Provado por injeção: reprova o texto exato que estava no repositório.

### Verificado na tela

- **`price_spread` ("Preço: porteira vs. FOB")**, que a v1.71.0 alterou e eu só havia
  testado em unidade. Castanha-de-caju: FOB US$ 5,81/kg, porteira US$ 0,80/kg, markup
  ×7,2 em 2024; série 1997–2024 com **zero** `gate` nulo e **zero** fabricado —
  confirmando que o vão do USD nominal do IBGE (até 1993) fica fora da interseção com o
  COMEX, como a análise previa.

---

## [1.71.1] - 2026-09-08

### Corrigido

- **A nota de cobertura virava paredão.** A nota que a v1.70.0 acrescentou ao ranking de
  *Preço médio* enumerava todos os parceiros inline. Medido em produção: no agrupamento
  **madeira** ela alcança **19 dos 30 parceiros exibidos** — cinco linhas de nomes que
  enterram a própria conclusão.

  O irritante é que o projeto já tinha resolvido isto. O `MaterialityFloorNote`, que fica
  **logo abaixo na mesma tela**, recolhe em `<details>` acima de 10 itens, e o comentário
  dele diz por quê. Escrevi uma nota irmã e não propaguei a regra — o padrão de defeito
  mais frequente desta base, desta vez de autoria própria.

  A correção não é copiar o limiar: o recolhimento saiu para
  `frontend/src/ui/CollapsingNameList.jsx`, e as duas notas passam a usá-lo. A terceira
  nota que alguém escrever herda o comportamento em vez de o reinventar.

- **O teste que faltava, não o que passava.** Os 1209 testes de frontend estavam verdes e
  não podiam pegar isto: a fixture tinha **um** parceiro abaixo do limiar, e um nome
  inline está certo. Nenhuma suíte é capaz de julgar proporção sem um caso do tamanho
  real. `ViewPartners.cov.test.jsx` ganhou o caso de 19.

### Verificado na tela

A checagem que faltou nas duas versões anteriores, e que achou duas coisas que nenhum
teste acharia:

- **`pricedShare` não chegava à resposta da API** — não por defeito, mas porque o servidor
  local reaproveitado rodava código anterior às mudanças, sem auto-reload. Sem olhar o
  payload, a ausência da nota na tela se leria como "nenhum parceiro abaixo de 90%".
  Ausência só é prova quando a presença apareceria.
- **A ausência da nota no recorte padrão está CERTA**: com reporter = Brasil todo parceiro
  tem 100% de cobertura — o Brasil reporta peso em tudo que declara. Os parceiros
  incompletos são de outros declarantes, e aparecem com o mundo inteiro como reporter.

Confirmado com o mundo como declarante: 6 nomes inline (abaixo do limiar) no acervo
inteiro, e em madeira o recolhimento em "19 parceiros" com a regra à vista e os 19 nomes
atrás de *Ver quais* — nenhum truncado.

---

## [1.71.0] - 2026-09-08

### Adicionado

- **A quarta regra, escrita.** O `CLAUDE.md` registrava **três** formas de um número
  aritmeticamente certo responder à pergunta errada — ausência, materialidade, lista de
  códigos vazia. Cada uma nasceu de um defeito que chegou à produção. Faltava a que a
  v1.70.0 acabou de custar:

  > **As duas metades de uma razão têm de cobrir as mesmas linhas.**

  Ela é distinta das outras três, e é por isso que passa por revisão sem tropeço: as duas
  metades estão individualmente corretas. O defeito exige **dois agregados** — uma divisão
  por linha se recusa sozinha, porque o NULL propaga; `sum(a) / sum(b)` não, porque cada
  soma pula os próprios nulos em silêncio.

  Já tinha cobrado três vezes antes de ser nomeada: o `export_coefficient` lia só a PEVS
  no denominador enquanto o numerador cobria as duas origens (736,2% de coeficiente para
  castanha-de-caju), o `price_spread` tinha a mesma forma, e o preço por parceiro a levou
  à produção. Foram tratadas como instâncias da regra dos códigos vazios; a raiz é esta.

- **`tests/test_ratio_same_rows_guard.py` — a varredura da classe.** Percorre todo
  `safe_divide(agregado, agregado)` do `serving/sql.py` e dos modelos e macros dbt. Duas
  formas são coerentes **por construção** e a varredura as reconhece estruturalmente em
  vez de as listar como exceção — uma lista de permissões guarda o que alguém lembrou de
  justificar, uma regra estrutural guarda o que ainda não foi escrito:

  - **fração de participação**: o denominador soma o próprio numerador sobre uma partição;
  - **numerador condicionado**: `sum(if(<den> is null, null, <num>)) / sum(<den>)`.

  A divisão **por linha** fica deliberadamente fora do escopo: incluí-la encheria a
  varredura com as dezenas de `safe_divide(valor, índice)` da deflação, e ruído é como uma
  varredura deixa de ser levada a sério. Provada por injeção nos dois sentidos — reprova o
  texto exato que vigorou até a v1.70.0, e reprova uma razão nova e defeituosa plantada num
  modelo dbt que ela nunca viu.

### Corrigido

- **O preço de porteira somava as metades independentemente.** `_gate_price_by_year` soma
  as duas pesquisas do IBGE (PEVS extração + PAM lavoura) porque o outro lado da comparação
  é o preço FOB da alfândega, que não distingue origem produtiva. A soma estava certa; o
  **pareamento** não: `(ve or 0) + (vc or 0)` sobre `(qe or 0) + (qc or 0)` deixava uma
  pesquisa com quantidade e sem valor entrar com `0` no numerador e com a quantidade
  inteira no denominador. O que sai daí não é um preço — é um preço diluído pela produção
  que ninguém precificou. Agora cada pesquisa entra com as **duas** metades ou com nenhuma.

  **Latente, não visível**: o IBGE não tem `val_yearfx_usd` antes de 1994 (PEVS 1986–1993,
  PAM 1974–1993) e a quantidade existe em todos esses anos, sempre tudo-ou-nada dentro do
  ano — 1993 tem 232 de 232 linhas na PEVS e 260 de 260 na PAM. Esses anos não chegam à
  tela apenas porque a série se cruza com o COMEX, que começa em 1997. É **imunidade por
  dado, não por construção** — exatamente a forma que deixou o defeito irmão viver na
  produção até a v1.70.0.

- **A ausência morria um passo antes, no pandas.** `sum()` devolve `0.0` para um grupo
  inteiramente NaN, e um `0.0` é indistinguível de um zero medido: nenhuma guarda a
  jusante consegue ver o que já chegou como número. Corrigido com `min_count=1`.

---

## [1.70.0] - 2026-09-08

### Corrigido

- **As duas metades de uma razão têm de cobrir as mesmas linhas.** O *Preço médio* por
  parceiro dividia **todo** o valor comerciado pelo peso de **parte** das linhas. O UN
  Comtrade publica transações com valor e **sem peso líquido** — o declarante registrou
  a operação sem quantidade —, e o que sai daí não é um preço: é o preço inflado pela
  fração que nunca entrou no denominador.

  Medido em produção (2026-09-07): **79.528 linhas, 3,87%** do mart, carregando **3,83%**
  do valor. No agregado a distorção é de **+3,98%** — parece pouco, e o efeito não era um
  erro de arredondamento e sim uma **resposta trocada**. No agrupamento *madeira*,
  **cinco dos dez primeiros** do ranking eram artefato da própria lacuna que mediam:

  | parceiro | exibido | correto | distorção | do valor sem peso |
  |---|---|---|---|---|
  | Guam | 6º · US$ 1,251/kg | 41º · US$ 0,567/kg | +121% | 54,7% |
  | Oceania, nep | 2º · US$ 1,567/kg | 13º · US$ 0,715/kg | +119% | 54,4% |
  | São Tomé e Príncipe | 3º · US$ 1,461/kg | 14º · US$ 0,682/kg | +114% | 53,3% |

  O ranking existe para responder *"quem paga mais por quilo"* e respondia *"quem reporta
  peso para a menor fatia do que comercia"*. O COMEX é imune **por dado, não por
  construção** — zero linhas sem peso —, e é por isso que a guarda é sobre o SQL: no dia
  em que o MDIC publicar uma linha assim, a fórmula errada volta a mentir sozinha.

### Adicionado

- **A cobertura do preço, na tela.** Corrigido o cálculo, o número fica certo e **mudo**:
  o preço da Suíça descreve 99,8% do que ela comercia e o do Japão, 54,7% — e os dois
  apareciam iguais. `pricedShare` viaja no contrato e a view nomeia quem fica abaixo de
  **90%** de cobertura (o limiar não é redondo por acaso: dos 247 parceiros com peso
  material, 75,3% ficam acima de 95% e a cauda desce até 56%). Exibir um valor calculado
  sobre um recorte sem dizer qual é a filtragem invisível que o projeto proíbe.

  Cobertura **ausente** não vira cobertura baixa: `c < 0,9` sozinho aceita `null` (em JS
  `null < 0.9` é `true`) e passaria a afirmar "cobre pouco" sobre quem não sabemos nada.

### Varredura da camada dbt (sem defeito encontrado)

Aplicadas as quatro lentes — ausência, materialidade, escopo, identidade — aos modelos
Silver/Gold/serving e às macros. O achado acima veio dela, mas nasceu no `serving/sql.py`;
o dbt em si passou limpo, e o que foi **verificado contra produção**, não presumido:

- **A mediana do detector de outliers é comparável.** `qty_native` com partição
  `(product_code, family)` só é seguro se a partição for homogênea em unidade — e é:
  **zero** partições com unidade ou tabela mista nos três bancos IBGE.
- **`sum()` sobre grupo parcialmente coberto** devolveria a soma da parte com cara de
  total. **Zero** grupos mistos: a ausência é uniforme por ano (a lacuna do deflator),
  então `sum()` devolve NULL e a recusa se propaga até a tela.
- **`nullif(qty, 0)` no COMTRADE** supõe que 0 é sentinela de "quantidade não coletada".
  Confirmado sobre 21.110.724 linhas do Bronze: das 411.121 com `qty = 0`, **411.101
  (99,995%)** têm `primaryValue` positivo — não se comercia valor positivo com quantidade
  zero.
- **Nenhum `1 − OK`** em lugar algum, que varreria `UNSCORED` para dentro do dano.
- **`coalesce(x, 0)`** em `serving_quality_by_source` é benigno: numa fração de somas
  equivale a excluir a linha, no numerador **e** no denominador.
- **O EUR deflacionado cobrir 45 dos 51 anos da PAM não é fabricação** — ele converte na
  taxa do ano de referência; o EUR **nominal** cobre 26, a partir de 1999, quando o euro
  passou a existir.

---

## [1.69.0] - 2026-09-08

### Corrigido

- **Um país não é parceiro comercial de si mesmo.** Nos **dois** bancos de comércio, o
  "Brasil" ocupava a **posição 2** do ranking de *Preço médio* — logo abaixo do
  Cazaquistão, deslocando um mercado real.

  Não é materialidade: com **1.755 t** no COMEX ele passa folgado no piso da v1.59.0, e o
  piso julgou certo — há tonelagem para haver preço. É **identidade**: a pergunta do
  ranking é *"quais mercados pagam mais por quilo"*, e o próprio país não é um deles.

  O que essas linhas registram é **mercadoria nacional retornada**, e a fonte não erra —
  o MDIC tem código de país próprio para isso (**105, ISO BRA**), com US$ 6,14 mi desde
  1998, majoritariamente na importação (reimportação). O COMTRADE traz simplesmente
  `reporter = partner`: **4.135 linhas, US$ 1,83 bi, 0,20%** do mart.

  Os dois bancos declaram diferente e o predicado acompanha: no COMEX o declarante é
  **sempre** o Brasil (ISO fixo, por parâmetro); no COMTRADE ele **varia por linha** (o
  backfill cobre todos os reporters), e a comparação é entre colunas. Usa
  `is distinct from`, não `!=`: sem os dois ISOs não dá para **afirmar** que é
  autocomércio, e descartar a linha seria inventar a afirmação.

  O ranking por **valor não muda** (China, Países Baixos, Espanha) — o corte atinge só
  onde o Brasil aparecia. O topo do preço passa a ser Cazaquistão · Estônia · Belarus.

  **Nada some em silêncio**: o card traz a frase explicando o que saiu e por quê. A
  exclusão é determinística — é sempre o próprio declarante —, então uma frase fixa é
  exata e não precisa de dado no contrato.

- `country_iso_a3` entra na allowlist de colunas de `sql.py`. A allowlist barrou a
  primeira tentativa, que é exatamente a função dela: identificadores interpolados passam
  por allowlist, não por escape.

---

## [1.68.0] - 2026-09-08

### Adicionado

- **As duas guardas que a varredura das 22 perspectivas provou faltarem.** Quinze
  defeitos apareceram naquela varredura, e duas famílias passaram por **todas** as
  guardas existentes — não por descuido, mas porque as regex procuravam RAZÕES
  (`x ? a/x : 0`, `|| 1`) e nenhuma das duas é uma razão.

  **1. Aritmética crua sobre uma medida que pode faltar.** `null * fator`,
  `Math.round(null)` e `null / fator` são todos `0` em JavaScript — o zero que o
  serializer acabou de recusar volta na tela. Três instâncias, em três versões
  diferentes: multiplicar e arredondar não são dividir.

  **2. `.toFixed()` sobre um valor anulável.** `null.toFixed` **levanta**, e derrubou a
  perspectiva inteira no error boundary — duas vezes. A regra sinaliza um identificador
  ou índice nu; uma expressão entre parênteses (`(a / b).toFixed(1)`) sempre produz
  número e não é tocada.

  As duas famílias têm a mesma origem: **um contrato virou anulável e os consumidores
  dele não foram varridos** — o passo que faltou nas três vezes em que esta sessão
  introduziu um defeito ao corrigir outro.

- **A lista de campos anuláveis é DERIVADA, não escrita.** `test_absence_contract_fields.py`
  extrai do Python toda chave de contrato atribuída por uma função que devolve `None`
  (`_measure`, `_measure_scaled`, `_yield`, `ratio_present`, `pct_present`,
  `mean_present`) e exige que o JS declare exatamente as mesmas — nas **duas** direções.
  Faltar um campo cega a varredura; sobrar um faz ela sinalizar aritmética legítima, a
  lista de permissões cresce para calar ruído, e é assim que uma varredura deixa de ser
  levada a sério.

### Corrigido

- **O CSV exportava "0,00%" para uma participação ausente** — encontrado pela guarda
  nova, na primeira vez que ela rodou. `q.share` é anulável desde a v1.61.0 (acontece
  quando o filtro seleciona só flags sem linha no recorte) e a linha fazia
  `(q.share * 100).toFixed(2)`. O helper `celulaValor`, oito linhas acima no mesmo
  arquivo, já devolvia célula vazia para ausência. **Quarta instância** do mesmo padrão
  meu — e a única que sai do dashboard: um "0,00%" ali vira número na planilha de alguém.

### Verificação

Os **cinco** defeitos reais desta sessão foram reintroduzidos um a um; as guardas pegaram
todos:

| defeito | versão | pego por |
|---|---|---|
| `last.q * qtyMul` | v1.60.2 | aritmética crua |
| `Math.round(u.yieldKgHa)` | v1.60.2 | aritmética crua |
| `d[key] / factor` | v1.65.0 | aritmética crua |
| `corr[0][1].toFixed(2)` | v1.66.1 | `.toFixed` nu |
| `(q.share * 100).toFixed(2)` | esta | ambas |

E a paridade da lista foi injetada nos três sentidos: campo faltando, campo inventado, e
um serializer novo emitindo um campo anulável que o JS não conhece.

---

## [1.67.0] - 2026-09-08

### Corrigido

- **As duas perspectivas sem fonte afirmavam zeros.** `chainBalance` e
  `harvestShipmentLag` são shells honestos — não existe fonte para eles (SEFAZ inter-UF;
  PEVS mensal, que o IBGE não publica) e a tela carrega banner dizendo que é demonstração.
  Mas os produtores devolviam **0** em toda medida, e a tela lia:

  > *"Produção = **0 mil t**"* · *"Exportado = **0,0%**"* · *"Defasagem = **+0 meses**"*
  > *"Correlação no lag = **0,00**"*

  Um zero é uma afirmação, e aqui não há nem fonte para afirmar. As medidas passam a sair
  `null` — `numBR`/`pctBR` já rendem `'—'` — e as **listas seguem vazias**, porque uma
  série inexistente é uma série vazia, não uma série de nulos. O banner continua
  explicando o porquê.

- **Um crash latente, removido antes de virar crash.** `data.corrAtLag.toFixed(2)`
  esperava só o dia em que o produtor devolvesse `null` — o mesmo formato que derrubou a
  *Comparação entre fontes* na v1.66.1. Desta vez a ordem foi a certa: os consumidores
  foram varridos **antes** de tornar o contrato anulável.

---

### A varredura das 22 perspectivas está FECHADA

Iniciada na v1.61.0, ela examinou cada perspectiva contra dados de produção e verificou o
resultado na tela. **22 examinadas · defeito em 15.** As sete limpas: Geografia,
Sazonalidade, Fluxos territoriais, Base de dados, Valor agregado, e as duas de curadoria.

O achado transversal: **três formas de aritmética crua** sobre medidas que podem faltar
escaparam de todas as varreduras — `null * fator`, `Math.round(null)` e `null / fator` —
porque as regex procuram razões (`x ? a/x : 0`, `|| 1`), não operações diretas. E **duas
formas de `.toFixed`/`.toLocaleString`** sobre valores anuláveis derrubaram perspectivas
inteiras. Nenhuma das duas famílias tem guarda hoje.

---

## [1.66.1] - 2026-09-08

### Corrigido

- **Um CRASH que eu introduzi na v1.62.0.** Aquela versão tornou `window.pearson`
  anulável — certo, porque sem dois pares comparáveis não há correlação — e corrigiu a
  célula da **matriz** em `ViewCrossSource.jsx`. Deixou, **no mesmo arquivo**, o card do
  topo fazendo `corr[0][1].toFixed(2)`.

  Reproduzido na tela: *"**ERRO AO RENDERIZAR A PERSPECTIVA** — Cannot read properties of
  null (reading 'toFixed')"*. A perspectiva inteira caía no error boundary.

  O defeito não foi o `null` — foi **corrigir um consumidor sem varrer o arquivo atrás
  dos outros**. É a segunda vez em duas versões (a outra, na v1.66.0, foi a mesma coisa
  em `ViewCuratedAnalyses`, felizmente numa view congelada).

- **`ratioMean.toFixed(1)` no painel de razão**, pré-existente: `meanPresent` devolve
  `null` quando nenhum ponto da razão existe, e o mesmo crash acontecia ali. Ambos passam
  agora por `pctBR`/`numBR`, que já renderizam `'—'`.

- **E o stub que deixou isso passar**: `ViewCrossSource.cov.test.jsx` definia
  `pearsonByYear` devolvendo **sempre um número**, então nenhum teste podia exercitar o
  caminho da ausência que a v1.62.0 criou. Terceiro stub divergente do original nesta
  sessão.

---

## [1.66.0] - 2026-09-08

### Corrigido

- **O gêmeo Python do `|| 1`, na forma que a varredura não via.**
  `_value_added_predominant` fazia `total = point["totalV"] or 1` numa linha e a divisão
  na seguinte — e com o `or 1` a fração vira uma **multiplicação por 100**. Um ano com
  níveis presentes e valor todo zerado saía como *"Nível predominante: X · **0,0% do
  valor**"*, declarando um vencedor sobre nada. A varredura Python tinha exatamente a
  mesma cegueira que a do frontend tinha antes da v1.61.0: a regex exigia o `or 1`
  **dentro** da própria divisão.

  Estendida, ela achou 4 ocorrências. **Três são legítimas** e ficam registradas com
  razão: uma barra de progresso da CLI e duas guardas mortas (dividem contagens por um
  total que, por construção, nunca chega a zero — o slot só existe porque teve linhas).

- **Uma regressão que EU introduzi na v1.61.0.** Ao tornar `total` anulável em
  `ViewMarketNature`, deixei passar um bloco vinte linhas abaixo que ainda dividia por
  ele: `L[m.id] / null` dá **`Infinity`**, pior que o `0,0%` que o `|| 1` produzia antes.
  A view está **congelada** (entrada comentada na barra lateral, 0 valores distintos no
  dado), então nunca chegou à tela — mas era sujeira minha e sai agora.

### Verificado sem achado

- **Base de dados** — e é o oposto do que a sessão vem encontrando: o CSV devolve
  **célula vazia** para nulo e a grade mostra um glifo **`∅`** explícito. A perspectiva
  que exporta dado para fora do dashboard é a que trata a ausência melhor.
- **Valor agregado** — a view lê tudo do backend com guarda, e o backend já recusava o
  prêmio de processamento com `None` quando há menos de dois níveis precificados.

---

## [1.65.0] - 2026-09-08

### Corrigido

- **Uma recusa com a CAUSA fabricada — pior que um número fabricado, porque
  desencaminha.** Em *Valor × volume*, `hasValue = valueMax > 0` é falso em dois casos
  que nada têm a ver: um rebanho (estoque, sem valor monetário por natureza) e uma janela
  que a moeda ou o deflator não alcançam. A view atribuía os dois ao primeiro.

  Medido na tela em 2026-09-08 — PEVS (madeira, carvão, lenha) em euro pré-1999:

  > *"Esta cesta é um **estoque sem valor monetário (efetivo dos rebanhos)** — não há
  > série de valor. Veja a quantidade em **cabeças** abaixo, ou a perspectiva
  > **Rebanho** para a composição por espécie."*

  Para produtos florestais. Toda cláusula é falsa, e a nota manda o pesquisador para
  uma perspectiva onde ele não vai achar nada. `measure_kind` (via `hasStock`) é o sinal
  de verdade, e agora decide qual das duas notas aparece. A nova diz o motivo real e
  acrescenta o que importa: **"não é produção zero — as quantidades abaixo seguem
  completas"**.

- **A área empilhada recriava o zero ao reescalar.** `d[key] / factor` — e `null / factor`
  é `0` em JS —, desfazendo o `scalePresent` de vinte linhas acima. O ano que a convenção
  não alcança voltava como uma faixa colada no zero, dentro da pilha. Terceira forma da
  mesma armadilha, depois de `null * fator` e `Math.round(null)`: **dividir também é
  aritmética**, e a varredura de razões não cobre nenhuma delas.

- **O Rebanho afirmava efetivo zero num período que a pesquisa não cobre.** Medido com a
  janela em 1950–1960 (a PPM começa em 1974): *"Efetivo = **0 un**"*, *"Pico histórico =
  **0 un** em 1960"* e *"Espécies no efetivo = **8**"* — três afirmações sobre um período
  sem dado, com a procedência dizendo **"0 / 51 anos cobertos"** ao lado.

  O fallback de janela vazia passa a ser `q: null` (`formatCountQty` já devolve "—"), e
  a contagem de espécies passa a exigir **ponto na janela** — o card traz o período no
  subtítulo, então contar espécies sem dado nele nomeia uma coisa e conta outra. A view
  cai no estado vazio honesto que já existia.

---

## [1.64.0] - 2026-09-08

### Corrigido

- **A linha "Reportado pelos parceiros" desenhava reporte incompleto como colapso.**
  Os parceiros atrasam 1–2 anos: medido em produção 2026-09-08, **2025 trazia US$ 21,3 bi
  contra US$ 63,2 bi do MDIC** — um terço, num gráfico onde as outras duas linhas estavam
  completas. Não é queda de comércio, é declaração que ainda não chegou.

  O teto de cobertura consolidada (`_world_latest_complete_year`, hoje **2023**) já
  existia e era aplicado na perspectiva ao lado, para o denominador da fatia mundial. A
  linha dos parceiros passa a respeitá-lo e fica **ausente** além dele — lacuna no
  gráfico, não zero. **Custo assumido**: 2024 também sai, e o valor dele (63,7 contra
  64,0 do MDIC) parecia completo — mas "parecia" não é a medida, e o teto é o único sinal
  de cobertura que existe. As linhas MDIC e Comtrade seguem intactas no mesmo ano.

- **"Maior reporte: Parceiros" era uma string LITERAL**, com o subtítulo *"tendem a
  registrar mais que a origem"* — afirmado como se medido na seleção ativa. A tendência é
  real (parceiros reportam mais em **18 de 24** anos comparáveis), mas os anos logo ao
  lado do card a contradiziam: em 2022, 2023 e 2024 reportaram **menos**. O card passa a
  contar os anos do recorte e a dizer o placar — e a nomear o **MDIC** quando é ele que
  reporta mais.

- **A fatia mundial dividia TODO o COMEX por TODO o COMTRADE.** Sem filtro, os dois lados
  iam com tupla vazia (= "sem filtro"), enquanto o laço `by_product` logo abaixo já
  exigia que o agrupamento tivesse **os dois lados**. Açaí e cupuaçu têm NCM sem
  correspondência HS: as exportações deles entravam no numerador sem nada no denominador.

  Medido: **0,0015% do numerador em 2021** e menos depois — **imaterial hoje**, e o
  número na tela mal se move (17,5050% contra 17,5062%). A regra vale porque um
  agrupamento futuro com lado COMEX grande e sem HS inflaria a fatia de verdade — e
  porque a mesma view já a aplicava seis linhas abaixo.

### Corrigido (no teste)

- **Dois testes pré-existentes do espelho passavam na máquina do dev e reprovavam no CI.**
  A correção acima fez `trade_mirror` chamar `_world_latest_complete_year()`, que lê
  `get_settings()` — suprido pelo `.env` local e ausente no CI. É a mesma armadilha da
  v1.56.0 desta mesma sessão, e desta vez a verificação foi feita do jeito certo:
  rodando a suíte com o `.env` movido para fora, que é o único ambiente que prova algo.

---

## [1.63.0] - 2026-09-08

### Corrigido

- **Dois serializers zeravam o valor DEFLACIONADO — o defeito que abriu esta sessão,
  em lugares que a limpeza da v1.49.0 não alcançou.** `serialize_product_uf` e
  `serialize_products_by_uf` usavam `_num` (que mapeia NULL → 0,0, correto para uma
  CONTAGEM) na coluna que as convenções de moeda/correção resolvem.

  Medido em produção 2026-09-08, PEVS com **euro** na janela **1986–1998** — antes de o
  euro existir:

  | endpoint | antes | depois |
  |---|---|---|
  | `/product-uf` (açaí) | **26 UFs com `value: 0`** | 26 com `value: null` |
  | `/products-by-uf` (Pará) | **10 produtos com `value: 0,0`** | 10 com `value: null` |

  E as quantidades ao lado estavam intactas o tempo todo (0,874 mil t de açaí no
  Amazonas; 1.398,8 mil t no Pará) — ou seja, a barra *"Onde X é produzido"* afirmava
  produção de valor zero para toda UF enquanto a massa dizia o contrário. As três outras
  ocorrências de `_num` sobre valor no arquivo são USD **nominal** do comércio, sem
  lacuna de índice, e ficam como estão.

- **`rows.sort(key=lambda d: d["value"])` derrubava a rota com HTTP 500.** Consequência
  direta da correção acima: `sorted` compara `None` com `None` e levanta `TypeError`.
  Presentes primeiro em ordem decrescente, ausentes no fim — sem inventar um lugar para
  eles na escala.

  **Meu teste não pegou isso**: ele tinha UMA linha, e com uma linha o `sort` nunca
  compara. Quem pegou foi a chamada à API real. O teste agora usa quatro linhas, duas
  delas ausentes.

- `ViewTerritoryProfile` multiplicava `(p.value || 0) * 1e6 * cvf`: o `|| 0` refazia na
  tela o zero que o serializer passou a recusar.

### Verificado sem achado

- **Fluxos territoriais**: limpa desta família. Somas de nós são aditivas, larguras de
  barra são geometria, e o `max` das rotas vem de uma lista não vazia.

### Encontrado e NÃO corrigido

- Com uma janela que a moeda não alcança, `ViewProductProfile` rotula *madeira em tora*
  como **"Efetivo"** com unidade "un", porque `isStock` infere "é estoque" de *"nenhum
  valor positivo na janela"* — e uma lacuna de moeda produz exatamente isso. É
  **pré-existente** e esta versão não o altera (`null > 0` e `0 > 0` são ambos falsos).
  Corrigir significa decidir se `measure_kind` sozinho basta, o que é outra discussão.

---

## [1.62.0] - 2026-09-08

### Corrigido

- **A matriz de correlação afirmava "0,00" quando não havia base para correlacionar.**
  `window.pearson` devolvia `0` com menos de dois pares comparáveis, e `0` não é uma
  recusa — é a afirmação forte de que duas séries **não têm relação alguma**.

  Medido na tela: com a janela em **2023–2024** há UM par de crescimento, e a matriz
  inteira do PEVS mostrava `0,00` entre madeira em tora, carvão vegetal e lenha —
  descorrelação perfeita, declarada com duas casas decimais, sobre um único ponto. Com a
  janela completa as mesmas três dão 0,63 · 0,58 · 0,74, que é o esperado de produtos que
  saem da mesma extração florestal.

  Atinge as **duas** matrizes do app (*Comparação de produtos* e *Análise cruzada*), e a
  célula era pintada de **verde**: `null >= 0` é `true` em JS, então `corrColor` lia a
  ausência como correlação positiva fraca — o mesmo defeito que `deltaUp` corrigiu nos
  KPIs, uma camada acima.

  **A variância zero segue devolvendo `0`, e isso é deliberado.** A permissão que a cobre
  em `absenceGuard.test.js` argumenta que uma série plana é propriedade **medida**, não
  dado faltante, e que "correlação 0 = sem relação linear" é a leitura convencional ali.
  O defeito medido não depende dessa escolha, e sobrescrever uma decisão registrada de
  passagem seria pior que o defeito.

### Corrigido (latente, não vivo)

- **`(last.q * qtyMul)` no KPI de quantidade do perfil do produto.** `_product_ts` no
  serializer devolve `q: None` para as famílias `energia`/`area`/`desconhecida` (*"no
  display scale"*), e o ramo de fluxo só exige valor positivo — um produto assim chegaria
  ao card com valor e sem quantidade, e `null * fator === 0` afirmaria "0". É o defeito da
  v1.49.0 numa forma que a varredura não cobre: **multiplicação não é divisão**.

  Medido em produção 2026-09-08: os **142 produtos** dos quatro bancos são todos
  massa/volume/contagem, e nenhum cai nessas famílias — então **não há defeito na tela
  hoje**. O serializer as antecipa explicitamente, a guarda vale, e o teste é o que impede
  que passe a haver.

### Documentação

- Comentário obsoleto em `seriesUtils.js` (*"Returns 0 when undefined"*) alinhado ao
  contrato novo.

---

## [1.61.0] - 2026-09-08

### Corrigido

- **O denominador mascarado que a varredura não via.** `const total = … || 1;` e a divisão
  na linha seguinte: a regex existente exigia o `|| 1` **dentro** da própria divisão, e
  essa forma escapava. Foi por aí que *Concentração top-5 UFs* devolvia **"0%"** para um
  conjunto vazio — no mesmo arquivo em que o HHI já recusava com `null` 20 linhas acima,
  com um comentário explicando exatamente o raciocínio (*"um sinal de tudo-certo sobre
  nada"*). "0% concentrado" se lê como **perfeitamente disperso**, a afirmação oposta de
  "não há o que concentrar".

  A varredura estendida achou **11 instâncias**. Cinco são legítimas e foram registradas
  com razão: o total mascarado é aceitável quando o resultado vira **geometria** — largura
  de barra, ângulo de fatia, escala de sparkline, eixo da curva de Lorenz —, porque ali um
  total zero desenha nada, e nada é o certo. Mais uma cuja divisão vive dentro de um `.map`
  sobre lista filtrada a `value > 0`, onde a guarda é código morto.

  As outras **seis viravam número na tela** e foram corrigidas:

  | onde | o que dizia com o conjunto vazio |
  |---|---|
  | `ViewConcentration` top-N | "0%" de concentração |
  | `ViewPartners` top-3 | "0%" de concentração |
  | `ViewQuality` | "— de **1** linhas examinadas" — um denominador inventado |
  | `ViewRebanho` composição | "0%" em cada espécie |
  | `ViewCuratedAnalyses` composição | "0%" em cada mercado |
  | `dataFilters` composição + flags | idem, na camada de dados |

  As quatro de composição alimentam o `Donut`, que **desenha o rótulo percentual** em cada
  fatia — então um anel de zeros não é geometria inofensiva, é uma afirmação repetida. Elas
  passam a devolver **lista vazia** quando não há total: sem base não há composição.

### Adicionado

- O padrão `TOTAL_MASCARADO` em `absenceGuard.test.js`, com a distinção que a lista de
  permissões passa a exigir por escrito: **geometria pode, número na tela não**.

### Corrigido (no teste)

- **Mais um stub que escondia a própria recusa que o teste existe para pegar** — o segundo
  em duas versões. `ViewConcentration.test.jsx` definia `fmtPct` como
  `Math.round((x || 0) * 100)`, que imprime `"0%"` para `null`, enquanto o `fmtPct` real
  devolve `'—'`. Com esse stub, a correção era invisível ao teste.

---

## [1.60.3] - 2026-09-08

### Documentação

- **As regras que esta sessão estabeleceu passam a existir no `CLAUDE.md`.** Nenhuma
  estava lá: `materialityFloor`, `roundPresent`, `deltaUp`, nem a armadilha do "lista
  vazia = sem filtro". O arquivo documentava o `quality_value_floor` do dbt mas não o
  piso equivalente da camada de leitura — e ele é justamente o que se lê **antes** de
  escrever a próxima linha, enquanto os testes só pegam **depois**. Sem isso, a próxima
  sessão reescreve `Math.round` num lugar novo e refaz o caminho inteiro.

  Três regras, cada uma com o defeito real que a originou:

  - **Ausência não é zero, e o arredondamento a recria.** As armadilhas em uma linha:
    `null * fator === 0`, `x ? a/x : 0`, `null >= 0 === true` (um `—` pintado de verde
    com seta para cima) e `Math.round(null) === 0` — esta última não coberta pela
    varredura de razões, porque arredondar não é dividir. E uma recusa precisa de
    **motivo**: "sem dado" e "moedas diferentes" são respostas diferentes.
  - **Razão sobre base minúscula não é medida.** Duas provas, passar em uma basta,
    porque há duas razões distintas para pertencer a um ranking nacional. Um piso com
    uma prova só tem de tratar a outra como **inexistente**, nunca como trivialmente
    satisfeita. As calibrações são **medidas** e moram ao lado da regra. E nada some em
    silêncio: o piso devolve `(kept, dropped)` e quem chama é **obrigado** a nomear.
  - **Lista de códigos vazia significa "sem filtro".** O caso perigoso é
    **assimétrico** — tem código numa fonte e não tem em outra —, então uma sonda sem
    código em fonte alguma não prova nada: toda view é barrada pela primeira guarda.

- **Por que as views cruzadas somam as DUAS pesquisas do IBGE.** Um fato semântico que
  um "simplificador" futuro poderia desfazer, e que só um teste pegaria depois do
  estrago: a alfândega não distingue origem produtiva (o NCM do caju separa "com casca"
  de "sem casca" — beneficiamento, não origem), e as duas pesquisas são disjuntas por
  construção, então somam sem duplicar.

---

## [1.60.2] - 2026-09-08

### Corrigido

- **Sem área colhida, o rendimento saía como `0`.** `_yield` devolvia `0.0` quando a área
  era zero, e isso é uma **afirmação**: *"este estado colhe zero quilos por hectare"*.
  Sem área não há rendimento — a razão é indefinida, não nula.

  Medido em produção: **1.946 das 13.652** linhas (lavoura × ano × UF) não têm área, e
  **nenhuma** delas tem produção — são estados que simplesmente não plantam aquela
  lavoura. Na castanha de caju, que é do Nordeste, são **16 das 27 UFs**. O grão
  **nacional nunca cai aqui** (0 de 506 linhas), então o defeito vivia só no lado por UF.

  A tela já não mostrava esses zeros — o piso de materialidade da v1.57.0 os tira do
  ranking e pinta o mapa de neutro —, mas o **contrato** os afirmava, e quem lê a API
  direto recebia o zero. Verificado depois: nenhuma UF sai mais com rendimento zero
  afirmado, e as 51 linhas da série nacional seguem todas presentes.

### Adicionado

- **`window.roundPresent`** — arredonda preservando a ausência, porque
  `Math.round(null) === 0`. É a mesma armadilha de `null * fator === 0`, numa forma que
  a varredura de razões não cobre: arredondamento não é divisão. Sem ele, o rendimento
  ausente reaparecia como *"0 kg/ha"* no KPI e como um ponto colado no eixo do gráfico,
  desfazendo na tela o que o serializer tinha acabado de corrigir.
- A guarda do CAGR passou a aceitar extremos ausentes (`None > 0` estoura em Python).

### Corrigido (no teste)

- **Um stub que escondia o próprio defeito que o teste existe para pegar.**
  `ViewProductivity.cov.test.jsx` definia `numBR` como `Number(v).toFixed(...)`, que
  imprime `"0"` para `null` — enquanto o `numBR` real devolve `'—'`. Com esse stub, o
  KPI aparecia como *"0 kg/ha"* mesmo com o código correto. Um stub que diverge do
  original não testa o original.

---

## [1.60.1] - 2026-09-07

### Adicionado

- **A varredura que impede a quarta instância de "lista vazia = sem filtro".**
  `_codes(agrupamento_id, source)` devolve `()` quando o agrupamento não tem lado naquela
  fonte, e `()` significa **"sem filtro"** para os leitores. As duas leituras são
  individualmente razoáveis e a composição é uma armadilha: quem não guarda o resultado
  publica o **banco inteiro** como se fosse o produto escolhido. Três instâncias num dia
  — `export_coefficient`, `price_spread` (esta chegou à produção) e o cuidado que
  `trade_mirror`/`market_nature` já tinham e serviu de contraste.

  Nenhuma varredura textual pega isto: o defeito é a **ausência** de um `if`, e um leitor
  chamado com códigos vazios é idêntico, no código, a um chamado sem escopo — que é
  legítimo, é a cesta completa. Então a varredura é **comportamental**: uma barreira faz
  todo leitor do gateway estourar se receber lista vazia, e cada entrada pública é
  chamada com um agrupamento de sonda.

  **A sonda certa é ASSIMÉTRICA**, e descobri isso errando primeiro. Uma sonda "sem
  código em fonte alguma" é barrada pela primeira guarda de qualquer view, então passava
  mesmo com o defeito injetado — e um teste que passa com o alvo morto não verifica nada.
  Os três defeitos reais eram assimétricos: o agrupamento **tem** código numa fonte e não
  tem em outra, a view guarda a que tem e lê a que não tem. Soja é o caso vivo — NCM sim,
  PAM sim, PEVS não.

  Duas camadas, porque a barreira rasa não alcança tudo: as **entradas públicas** (com
  uma lista que falha quando alguém acrescenta uma nova sem guarda) e os **leitores
  internos**, cobertos diretamente — encher a barreira com um DataFrame que satisfizesse
  todos os leitores criaria um esquema-sombra que apodrece em silêncio.

---

## [1.60.0] - 2026-09-07

### Corrigido

- **Soja e milho exibiam o MESMO "preço de porteira", que não era de nenhum dos dois.**
  Em *Spread de preço*, o lado FOB era guardado contra "lista de códigos vazia = sem
  filtro"; o lado da porteira **não era**. Um agrupamento sem códigos de produção lia o
  **banco inteiro** e publicava o preço implícito de toda a PEVS como se fosse o daquele
  produto — dois produtos diferentes com o mesmo número é a assinatura da leitura sem
  filtro.

  | | porteira 2020 | porteira 2021 | porteira 2022 | markup 2022 |
  |---|---|---|---|---|
  | soja (antes) | US$ 0,019 | US$ 0,021 | US$ 0,024 | **25,24×** |
  | milho (antes) | US$ 0,019 | US$ 0,021 | US$ 0,024 | 11,90× |
  | soja (depois) | — | — | **US$ 0,554** | **1,08×** |
  | milho (depois) | — | — | **US$ 0,243** | 1,16× |

  Os números agora fecham com a economia: grão a granel sai quase cru, então o FOB fica
  logo acima da porteira (soja 1,08×, milho 1,16×, arroz 1,36×), enquanto o que é
  beneficiado antes de exportar carrega margem de verdade (castanha-de-caju 8,13×, açaí
  5,67×, carvão vegetal 4,57×). O markup de 25× da soja era inteiramente fabricado.

  **O defeito é anterior, mas foi a v1.58.0 que o tornou alcançável**: enquanto o gate de
  família lia só a PEVS, um agrupamento sem lado PEVS não tinha família e sumia do
  seletor. Ao passar a ler as duas pesquisas de produção — o que destravou nove
  agrupamentos —, soja, milho e arroz chegaram a esta view e caíram no buraco.

  A correção tem duas metades: o lado da porteira **recusa** quando não há códigos de
  produção (a mesma guarda que o lado FOB já tinha), e passa a **somar as duas pesquisas**
  (PEVS extração + PAM lavoura), pelo mesmo motivo do coeficiente de exportação — o preço
  FOB da alfândega não distingue origem produtiva. O que se soma são **valor e
  quantidade**, com a divisão depois: somar os dois preços responderia outra pergunta.

---

## [1.59.0] - 2026-09-07

### Corrigido

- **O topo de "Preço médio" era o Lesoto, com 1 kg.** No ranking de parceiros, a métrica
  *Preço médio* (US$/kg = valor ÷ peso) ordenava sem piso algum, e o pódio inteiro era
  ruído: **Lesoto (1 kg, US$ 11,00 de comércio em toda a série)**, Mônaco (1.522 kg),
  Nauru (600 kg). Um quilo não é um preço.

  O comentário no topo de `ViewPartners.jsx` **já descrevia o fenômeno** — *"a niche
  high-unit-price buyer tops the price ranking but has a small total value"* — e tirava a
  conclusão oposta: garantiu que a ordenação fosse ao servidor **para que o comprador de
  nicho subisse**. Ele subiu.

  Agora o serializer aplica um piso de materialidade **antes** do corte top-N — e a ordem
  importa, porque o SQL de `trade_by_partner` não tem `LIMIT` e o `head(max_rows)` **é** o
  corte: um piso a jusante receberia uma página já feita só de artefatos. Vale **só para o
  ranking de preço**; valor e volume são aditivos e um parceiro minúsculo afunda sozinho.

  Calibração medida em `serving_comex_annual` (2026-09-07): **100 t** (`min_abs`) mais
  0,001% do peso do recorte (`min_share`, para o recorte estreito onde 100 t pode ser o
  comércio inteiro). Abaixo disso, os 38 parceiros excluídos somam de **US$ 11** a US$ 68
  mil de comércio acumulado; logo acima está a **Estônia, 3.604 t a US$ 2,20/kg** — um
  mercado pequeno de alto valor, que é exatamente a resposta que este ranking existe para
  achar. Um piso relativo mais apertado a cortaria junto, jogando fora o achado com o
  artefato. O topo passa a ser o **Cazaquistão, 173 t a US$ 4,82/kg**.

  `belowFloor` viaja no contrato para a tela nomear quem saiu, e o teste de paridade
  `test_partner_price_floor_parity.py` prende a calibração dos dois lados — ela vive em kg
  no Python (que **aplica**) e em mil t no JS (que **anuncia**), e trocar um sem o outro
  deixaria a tela declarando um limiar que ninguém usou.

### Adicionado

- **`measures.materiality_floor`** — a metade Python de `materialityFloor`, com a mesma
  forma: duas provas, passar em uma basta, e devolver `(kept, dropped)` porque quem chama
  é obrigado a receber os descartados.
- **A nota longa recolhe em `<details>`.** A regra "enumere todas" foi escrita para listas
  de 5 ou 6 nomes; aqui o piso tira **38 países**, e o parágrafo virava um paredão que
  enterrava a própria conclusão. Recolher não é omitir: a contagem e a regra ficam à
  vista, a lista inteira está a um clique, e truncar em *"e mais 30"* é que quebraria a
  busca por um nome específico — que é a razão de a nota existir.

### Corrigido (na nota compartilhada)

- **Dois defeitos que a suíte não pegou e a tela pegou**, na v1.58.0: a nota saía dizendo
  *"abaixo de 0,0% da produção do recorte e de — mil t no total"*. O limiar de 0,01%
  arredondado a uma casa vira zero — uma regra que não excluiria ninguém, ao lado de uma
  lista de excluídos — e a segunda cláusula anunciava um piso absoluto que aquele piso não
  aplica. Agora as casas decimais acompanham a ordem de grandeza e a frase enuncia **só**
  as provas configuradas. `MaterialityFloorNote.test.jsx` existe por causa disso.
- **Concordância e unidade**: *"Cada uma"* servido a `parceiros` (masculino), e 1.522 kg
  renderizados como *"2 t"* — um arredondamento que apagava justamente a informação pela
  qual Mônaco saiu do ranking.

---

## [1.58.0] - 2026-09-07

### Corrigido

- **O coeficiente de exportação dividia TODAS as exportações por uma FRAÇÃO da produção.**
  O denominador lia só a **PEVS** (extração de mata nativa) enquanto o numerador — o peso
  que saiu pela alfândega — não distingue origem produtiva: os NCMs da castanha de caju
  são `08013100` *"com casca"* e `08013200` *"sem casca"*, uma distinção de
  **beneficiamento**, e `serving_comex_annual` não tem nenhuma coluna de origem.

  | agrupamento | PEVS (extração) | PAM (lavoura) | o denominador ignorava |
  |---|---|---|---|
  | carvão vegetal | 214,2 mi t | — | nada |
  | castanha-do-pará | 1,28 mi t | — | nada |
  | açaí | 6,0 mi t | 14,2 mi t | **70%** |
  | castanha-de-caju | 0,20 mi t | 5,29 mi t | **96%** |

  Na tela: *"Coeficiente nacional: **736,2%** do produzido vai p/ exportação"* para a
  castanha-de-caju, e *"UF mais exportadora: CE — **1.408.727,8%**"*, porque o Ceará
  planta 409 mil t e extrai ~0. Agora o denominador soma as duas pesquisas — disjuntas
  por construção, coleta nativa × lavoura plantada, então somam sem duplicar — e o caju
  fica em **18,3%** nacionais e **29,3%** no Ceará.

  O aviso do card tornava o defeito pior: ele explica que passar de 100% é legítimo
  (formas processadas, reexportação, estoque), então o pesquisador arquivava os 736% como
  fenômeno conhecido. Os três motivos são reais e nenhum era a causa.

- **"UF mais exportadora" era a UF que quase não produz.** Depois de corrigir o
  denominador, o topo virou **MG com 5 t** de castanha-do-pará (786,0%) e **RJ com 8 t**
  de açaí (135,5%) — à frente do Pará com 208 mil t e 52,0%. O piso de materialidade da
  v1.57.0 (`window.materialityFloor`) passa a valer aqui, com **só a prova relativa**:
  a pergunta "é produtor de verdade desta lavoura" é inerentemente relativa, e nenhum
  piso absoluto serviria a agrupamentos que vão de 910 mil t a 2,17 bi de mil t.
  Calibrado em **0,01%** por medição: coeficientes acima de 100% se concentram abaixo de
  0,001% de participação (7 de 11 linhas, mediana 747%) e somem a partir de 0,01% —
  zero em 63 linhas entre 0,01% e 0,5%. A única exceção acima do piso é **São Paulo na
  soja, 127,9% com 2,9% da produção**: o porto de Santos reexportando, exatamente o caso
  legítimo que o aviso descreve. O piso separa o artefato do fenômeno.

### Adicionado

- **A composição da produção, que é o que dá para separar.** A razão não: dividir todas
  as exportações por só uma das metades daria "coeficiente da extração" e "coeficiente da
  lavoura", os dois sendo o próprio defeito com outro rótulo. Então o KPI *Produção
  considerada* mostra **`extração 1.625,4 · lavoura 10.800,5 mil t`**, um card novo
  desenha a composição empilhada por UF, e o coeficiente continua **um só**, sobre a soma.
  Leitura nova que a tela não tinha: o açaí do Pará hoje é 10.113 mil t de lavoura contra
  1.105 de extração.
- **`window.StackedBars`** — barras horizontais empilhadas em valor ABSOLUTO. Irmã de
  `FlagBars`, que empilha a 100%: lá a pergunta é só a composição, aqui a magnitude é
  metade da resposta e normalizar igualaria o Pará (11.218 mil t) ao Rio (8 t).
- **`window.MaterialityFloorNote`** — a nota "nada some em silêncio" extraída para um
  átomo, agora usada pela Produtividade e pelo Coeficiente. A ESTRUTURA é o que precisa
  ser comum: enumerar todas as linhas, mostrar a grandeza de cada uma e enunciar a regra.
  Ela anuncia só as provas que o piso realmente aplica — sem isso saía *"abaixo de 0,0%
  da produção e de — mil t no total"*, um limiar arredondado até virar zero ao lado de
  outro que ninguém aplicou. **Os dois defeitos passaram na suíte e só a tela pegou**;
  o teste que faltava agora existe.
- **Nove agrupamentos a mais no coeficiente.** O gate de família lia só a PEVS, então
  produtos que existem apenas na PAM nunca chegavam a esta perspectiva. Com as duas
  pesquisas, o indicador passa a cobrir as grandes lavouras exportadoras — **soja 75,7%**,
  **milho 25,6%**, arroz 5,7%, mandioca 0,1% — que antes eram incalculáveis.
- **Recusa com MOTIVO** (`incompatibleReason`). Três dos novos (abacaxi, café,
  cana-de-açúcar) não têm NCM no cruzamento: sem numerador não há coeficiente. Eles
  **continuam na lista** — esconder seria filtragem invisível, e quem procura café tem de
  achá-lo — mas a tela diz que falta a correspondência aduaneira, em vez de repetir a nota
  de família (que afirmaria que a razão é dimensionalmente impossível, o que é falso), e
  o padrão da perspectiva passa a ser o primeiro agrupamento **calculável**.

---

## [1.57.0] - 2026-09-07

### Corrigido

- **A UF com MENOS lavoura liderava o ranking de produtividade.** Em *Produtividade → UFs
  mais produtivas*, o Distrito Federal aparecia no topo da cana-de-açúcar com **205 ha** —
  0,002% da área nacional — e "85.000 kg/ha" redondo; e no topo do abacaxi com **6 ha**.
  A aritmética estava certa e a resposta, errada: um rendimento é uma razão, e uma razão
  medida sobre uma base minúscula não é uma medida, é o arredondamento da fonte. Medido nas
  11 lavouras da PAM 2024, três tinham um "líder de produtividade" de área desprezível.

  O corte agora exige **duas provas, e passar em uma basta** — porque há duas razões
  diferentes para uma UF merecer entrar num ranking nacional:

  | prova | o que ela responde | calibração |
  |---|---|---|
  | relativa | a UF **pesa** na lavoura? | ≥ 0,5% da área do recorte |
  | absoluta | a base se sustenta **sozinha**? | ≥ 1.000 ha |

  A calibração da prova absoluta foi medida, não escolhida: varrendo as 11 lavouras, um
  rendimento múltiplo **exato** de 1.000 kg/ha — assinatura do arredondamento — aparece em
  20% das UFs abaixo de 100 ha, 6,7% entre 100 e 300 ha e em **zero** acima de 300 ha.

  Um piso só relativo foi construído primeiro e **reprovado na verificação contra a tela**:
  em uma lavoura de 10,1 mi ha ele apagava Sergipe (50 mil ha), Maranhão (46 mil) e
  Tocantins (36 mil), rendimentos perfeitamente medidos — e o Tocantins é o **líder real**
  da cana. Pior, a nota que os excluía afirmava "arredondamento da fonte", verdade para 205
  ha e mentira para 50 mil. Com as duas provas, nenhuma UF excluída chega a 1.000 ha (a
  maior tem 972) e o topo muda em 3 das 11 lavouras, sempre tirando de lá área desprezível.

  Efeito nos líderes (PAM 2024): cana **DF → TO**, abacaxi **DF → PB**, açaí **CE → AP**.

- **Nada some em silêncio** (regra do projeto: filtragem invisível é proibida). As UFs de
  fora **continuam no mapa**, em cinza e sem cor de intensidade — `null`, não `0`, para não
  afirmar rendimento zero — e uma nota sob o mapa **e** sob o ranking nomeia cada uma com
  sua área e enuncia a regra que ela reprovou, em vez de uma causa que valeria só para
  parte da lista.

- **A variação AUSENTE aparecia com seta verde para cima.** `fmtSigned(null)` devolve
  `'—'` — uma **string**, não `null` — então o bloco da variação renderizava; e `null >= 0`
  é `true` em JavaScript. O resultado era uma seta verde de crescimento ao lado do próprio
  travessão que declara a ausência. Havia três respostas espalhadas por **12 call sites em
  6 perspectivas**, e as três erravam:

  | forma | o que fazia com a ausência |
  |---|---|
  | `d >= 0` | virava **verde ↑** |
  | `d != null && d >= 0` | virava `false`, que o átomo pinta de **vermelho ↓** |
  | `last.q >= prev.q` | colore a seta a partir de **outra grandeza** que o número mostrado |

  A terceira é a mais traiçoeira: o número do card sai de uma conta e a seta de outra, e as
  duas só divergem exatamente na ausência (`null >= null` é `true`). Agora há um único
  `window.deltaUp(d)` — `true`/`false`/`null` — e o `KpiCardSpark` ganhou um **terceiro
  estado**: `null` é neutro e **sem seta**, porque a seta é uma afirmação de direção e não
  se afirma direção sobre o que não foi medido. Varredura em `absenceGuard.test.js` prende
  os 12 call sites.

- **O card "Produção" descrevia uma conta que não faz.** O sub-rótulo dizia *"rendimento ×
  área"*, mas o valor é a produção somada da fonte — e é dela que o rendimento é **derivado**
  (rendimento = produção ÷ área). O rótulo enunciava a relação ao contrário; agora lê
  *"safra 2024"*, espelhando o card de área colhida.

### Adicionado

- `window.deltaUp(d)` e o estado `.kpi-delta.none` (neutro, sem seta) — a direção de uma
  variação passa a ter três respostas possíveis, e a terceira é "não há o que apontar".
- `window.materialityFloor(rows, key, { minShare, minAbs })` em `seriesUtils.js`, ao lado
  das demais primitivas de medida, com a calibração `window.AREA_FLOOR`. Devolve
  `{ kept, dropped, total, shareOf }`: o chamador é **obrigado** a receber os descartados,
  para poder nomeá-los. Um piso não configurado é uma prova **inexistente**, não uma que
  todo mundo passa (`minAbs = 0` faria `área ≥ 0` valer sempre e mataria a prova relativa
  em silêncio); um piso que derrubaria todo mundo não derruba ninguém.
- `BarChart` aceita `hoverKey`/`hoverLabel` para levar ao hover a **base** por trás da razão
  que a barra desenha — aqui, a área colhida sob o rendimento, para o leitor julgar sozinho
  em vez de confiar no piso no escuro. Sem a prop, o template é o de antes, byte a byte.

---

## [1.56.0] - 2026-09-07

### Adicionado

- **O card de qualidade passa a mostrar a cobertura em VALOR ao lado da de linhas.** Ele
  dizia *"Linhas examinadas sem ressalva · 18,2%"* no PEVS, e o número, sozinho, sugere que
  quatro quintos do acervo não foram olhados. Medido:

  | banco | % das **linhas** não avaliadas | % do **valor** não avaliado |
  |---|---|---|
  | PEVS | 81,6% | **0,7%** |
  | PAM | 66,3% | **0,1%** |
  | COMEX | 65,2% | **0,48%** |
  | COMTRADE | 64,6% | **3,17%** |
  | PPM | 30,0% | **0,28%** |

  O detector examina **97% a 99,9% do dinheiro** em todos os cinco bancos. O que ele pula é
  numeroso e economicamente irrelevante, por duas razões distintas:

  - **Nos bancos do IBGE, é a forma do cubo.** A PAM tem 2,52 mi de linhas contra um cubo
    completo de 3,12 mi (5.563 municípios × 11 produtos × 51 anos), e só metade tem
    produção. O SIDRA publica uma linha por combinação, com `-` quando não houve produção —
    **20,4 milhões** delas só na PAM. Um município que não planta abacaxi tem uma linha
    dizendo "zero abacaxi", e não há preço implícito (valor ÷ quantidade) a examinar.
    Responde por 65–75% dos não avaliados.
  - **No comércio, é o piso de materialidade.** 98,8% (COMEX) e 95,9% (COMTRADE) dos não
    avaliados são remessas abaixo de US$ 100 mil. As linhas são por (ano × NCM × UF × fluxo
    × país), então a maioria é pequena. O piso é decisão documentada: sem ele o
    arredondamento gerava ~2% de falsos "problemáticos" na PAM, contra 0,03% com ele.

  O card agora lê: *"18,2% · 0,2 mi linhas · acervo do banco · **99,3% do valor examinado**
  · 81,6% das linhas sem base para avaliar"*.

- `serving_quality_by_source.value_share` — a mesma repartição pesada por dinheiro. A
  coluna de valor difere por banco (BRL no IBGE, USD no comércio) e isso não é problema:
  é uma razão DENTRO de uma fonte, nunca comparada entre elas.

### Corrigido

- **O primeiro rótulo que escrevi estava sobre o número errado.** Usei o `valueShare` do
  `OK`, que no PEVS dá **79,1%**, sob o texto "do valor examinado". Mas "examinado" inclui
  o que o detector olhou **e marcou** (outlier, problemático) — essas linhas passaram pelo
  exame. O número certo é o **complemento** do não avaliado: 99,3%. Pego ao conferir a
  mart reconstruída contra o rótulo, antes de fechar; o teste do card agora prende os dois
  valores e afirma explicitamente que 79% **não** aparece.

---

## [1.55.1] - 2026-09-07

### Adicionado

- **A política de release, escrita.** Toda mescla sobe a versão em `pyproject.toml` e no
  `CHANGELOG.md`; só algumas viram tag + GitHub Release. A regra:

  > Uma versão vira Release **apenas quando muda algo que o usuário do produto implantado
  > percebe**. O resto entra em silêncio.

  Na prática: `frontend/`, `src/embrapa_dashboard/`, `dbt/` e `deploy/` viram Release;
  testes, docs e comentários não.

  Está registrada em três lugares que quem for cortar uma tag realmente lê:
  `CONTRIBUTING.md` (§ Release Policy, com a tabela e o comando), o cabeçalho do
  `release.yml` e a linha do CHANGELOG no `CLAUDE.md`.

  **Por que escrever isso importou:** a prática parou depois da `v1.24.30` (2026-08-20) e
  ninguém percebeu por **118 versões** — o código chegou à `v1.53.1` sem uma tag atrás. Não
  porque alguém decidiu parar, mas porque a convenção só existia na cabeça das pessoas. A
  lacuna é história e não foi retro-marcada; a regra vale daqui em diante. E uma versão sem
  Release deixa de ser sinal de esquecimento: a `v1.55.0` (um teste de paridade e um
  comentário corrigido) está deliberadamente sem tag, e isso é a regra funcionando.

- **O `release.yml` passa a exigir que a tag SEJA a versão do código.** Sem isso dava para
  marcar `v1.60.0` sobre um commit cujo `pyproject.toml` diz `1.55.0`: a imagem sairia
  rotulada com uma versão inexistente no repositório e o corpo da Release cairia no
  fallback (lista de PRs), porque o CHANGELOG não teria a seção — falhando de um jeito que
  parece cosmético. A build ad-hoc (`workflow_dispatch`) segue isenta de propósito: ali o
  rótulo é livre e não cria Release nem move `:latest`.

---

## [1.55.0] - 2026-09-07

### Corrigido

- **O registro de perspectivas do backend tinha apodrecido — e ninguém podia notar.** A
  lista existe em dois lugares: `frontend/src/ui/views.js` (o que está no ar) e
  `webapi/registries.py` (que **nenhuma rota serve e nenhum código de produção lê**). Uma
  cópia sem leitor não quebra nada ao divergir; ela mente em silêncio para a próxima
  pessoa que a ler. E já mentia em dois pontos:

  | divergência | Python dizia | SPA (quem vale) |
  |---|---|---|
  | `territory_profile` | **não existia** | perspectiva `live` |
  | `productivity` | `exportable=True` | `exportable: false` |

  Ou seja, o backend omitia uma perspectiva inteira e anunciava um botão de exportar que o
  produto não oferece.

- **O comentário do cron afirmava um horário que não acontece.** Dizia *"11:30 UTC = 08:30
  BRT"*, mas o cron do GitHub é *best-effort* e o atraso medido neste repositório cresceu de
  ~20 min (enquanto era diário, até 2026-08-26) para **3h35–9h58** depois da mudança para
  2×/semana — 2026-09-03 disparou 15:05 UTC, 2026-09-07 às 16:35. O raciocínio original
  continua válido (o build precisa rodar *depois* da ingestão, e mais tarde ainda é depois),
  então nada a jusante quebra; o que estava errado era prometer uma hora de término.
  Reescrito para dizer o que o cron garante — a **ordem**, não o relógio — e para avisar que
  ninguém deve agendar nada contra "o Gold fica pronto às 09:00 BRT". Também corrigido o
  *"Daily prod build"*, que contradizia a própria linha oito abaixo desde agosto.

### Adicionado

- **`tests/test_view_registry_parity.py` — o registro Python deixa de ser peso morto.** Em
  vez de apagar as ~200 linhas sem chamador, demos a elas o emprego que `BANCOS` e
  `FILTER_SCHEMAS` já têm: ser a **segunda testemunha**. O teste exige que as duas listas
  concordem sobre quais perspectivas existem, em que grupo, se são `live`, o que exigem do
  banco e se exportam.

  **Não** pina a prosa (`desc`) nem os campos exclusivos de cada lado (`planned` no JS,
  `sources`/`align` no Python): obrigar duas prosas idênticas transformaria o teste num
  empecilho, e um teste que atrapalha é um teste que alguém desliga.

  Verificado por injeção nos dois sentidos — removendo uma view do Python e alterando um
  campo no JS. E o extrator conta CHAVES em vez de usar regex frouxa: a primeira versão
  acusou **10 falsos positivos** porque um `.{0,N}?` parava cedo numa view com `planned:`
  multilinha. O teste tem guarda do próprio extrator, para um parser quebrado não passar
  vazio.

---

## [1.54.0] - 2026-09-07

### Corrigido

- **A regra da v1.49.0 nunca tinha chegado ao backend.** A guarda criada na v1.51.0 varria
  só JavaScript, e a mesma forma — *responder ZERO a uma pergunta INDEFINIDA* — vivia em
  Python como `x if den else 0`, alimentando **oito** métricas que o pesquisador lê:

  | métrica | o que afirmava |
  |---|---|
  | **coeficiente de exportação** (por UF, nacional e a SÉRIE do gráfico) | `0%` para uma UF/ano sem produção |
  | **participação no mercado mundial** (série e último ano) | `0%` num ano sem exportação mundial — "o Brasil não tem mercado" |
  | **divergência entre fontes** | `0%` num ano em que NENHUMA das duas tem dado — "as fontes concordam perfeitamente" |
  | **preço na porteira**, **preço por nível**, **markup** | `0` em vez de "sem preço" |
  | **prêmio de processamento** | `0` quando há menos de dois níveis com preço — "processar não agrega nada" |

  O do coeficiente era **semanticamente invertido**: quem cai no caso é justamente quem
  exporta *sem* produzir, e saía com o mesmo `0%` de quem não exporta nada. Medido em
  produção: `ND` (origem não declarada) exportou US$ 116,5 mi com produção zero.

  Primitivas novas em `webapi/measures.py` (`ratio_present`, `pct_present`,
  `mean_present`) — a metade Python de `seriesUtils.js`. O frontend já sabia lidar: os
  formatadores `numBR`/`pctBR` renderizam null como '—' e os gráficos desenham lacuna; o
  KPI nacional do coeficiente **já testava `== null`**, sinal de que o contrato sempre
  previu isso e só o backend não cumpria.

- **`(a || 0) - (b || 0)` na "Variação na janela"** da participação mundial fabricava a
  diferença contra um zero inventado. É o mesmo defeito numa forma que a varredura **não**
  cobre — subtração, não razão. Novo `window.diffPresent`, para grandezas já percentuais
  onde a variação se declara em pontos percentuais.

- **Preço/markup ausentes saíam como `"US$ —/kg"` e `"×—"`**: prefixo e sufixo afirmando
  uma unidade sobre um valor que não existe. Novo helper local `msUnit`, que devolve o
  travessão puro.

### Adicionado

- **`tests/test_absence_guard.py`** — a metade Python da varredura. Falha quando um call
  site novo responde zero a uma razão indefinida, exige razão escrita por exceção, rejeita
  razões vazias e permissões obsoletas, e tem guarda do próprio varredor. Verificada por
  injeção.

  **Ela pegou três sítios que minha varredura manual não viu** (a série do coeficiente, a
  participação mundial e o preço por nível de industrialização) — as formas com subscrito
  não casavam com o grep que usei para investigar. É exatamente o motivo de existir.

  E pegou uma regressão minha na hora: ao trocar a média da divergência por `meanPresent`,
  uma permissão da guarda de JS ficou órfã, e o teste anti-apodrecimento acusou.

---

## [1.53.1] - 2026-09-07

### Removido

- **`sa-dashboard-smoke-ci` apagada — a metade GCP de uma aposentadoria aberta desde
  2026-08-20.** A conta sobrou do smoke test removido junto com a UI Dash e nenhum workflow
  a referenciava. Não era inofensiva: carregava **`bigquery.dataViewer` + `jobUser` +
  `readSessionUser` no projeto inteiro**, assumível por qualquer workflow do repositório —
  leitura permanente de todo dataset, à toa.

  Ordem seguida: remover o binding `workloadIdentityUser` (fecha o acesso primeiro) → tirar
  os três papéis do projeto → apagar a conta. Inverter isso deixaria lápides
  `deleted:serviceAccount:` na política. Verificado depois: conta ausente da listagem,
  **zero** lápides, as quatro SAs de CI restantes com exatamente um membro
  `attribute.repository` cada, e um `dbt build prod` autenticando e fechando
  `PASS=372 ERROR=0 SKIP=0`.

### Corrigido

- **A armadilha que essa remoção expôs, documentada onde o próximo renome vai olhar.** O
  renome do repositório (v1.52.0) enumerou os bindings VIVOS e recriou fielmente todos os
  cinco sob o nome novo — inclusive o desta conta, três semanas depois de o
  `docs/iam_setup.md` a declarar aposentada. Enumerar o estado vivo responde *"o que
  existe"*, nunca *"o que deveria existir"*, e aquele arquivo era o único lugar que sabia.

  Por três horas a identidade teve o caminho de acesso renovado em vez de encerrado. O
  aviso ficou nos dois lugares que um renome futuro consulta (`CLAUDE.md` e
  `docs/iam_setup.md`): **conferir cada identidade contra a tabela antes de migrar** — uma
  marcada para aposentadoria sai da migração, não atravessa junto.

---

## [1.53.0] - 2026-09-07

### Corrigido

- **O workflow de release falhava em toda build ad-hoc — e falhava DEPOIS de publicar a
  imagem.** O passo "Job summary" terminava com

  ```bash
  [ "${is_tag}" = "true" ] && echo "- Also tagged: ..."
  ```

  Sob `bash -e` (o shell padrão de um `run:`), um teste FALSO devolve 1, o `&&`
  curto-circuita e a **última linha do bloco** sai com 1 — derrubando o passo inteiro. Numa
  tag real `is_tag` é verdadeiro, o `echo` roda e o bloco sai 0; por isso o defeito nunca
  apareceu em release nenhuma e esperou pela primeira build por `workflow_dispatch`.

  O pior não é falhar: é **falhar no lugar errado**. Auth, docker login, build e push já
  tinham dado certo, a imagem estava publicada no Artifact Registry — e o workflow reportava
  vermelho sobre um trabalho concluído. Quem visse o vermelho concluiria que a release não
  saiu.

  Trocado por um `if … fi`. Encontrado ao disparar uma build de teste para exercitar a
  service account `sa-release-ci` depois do renome do repositório (v1.52.0) — o defeito
  estava no caminho que ninguém usava.

  Varri os demais `[ … ] && …` do repo: os `deploy/ingestion/schedule_*.sh` usam
  `$( [ … ] && printf || printf )`, que sempre sai 0, e o
  `deploy/iam/grant_least_privilege.sh` tem `exit 0` explícito na linha seguinte e não usa
  `set -e`. Nenhum outro em risco.

### Notas de infraestrutura

- **`sa-release-ci` provada com o nome novo do repositório**: a build de teste autenticou por
  WIF, fez login no Artifact Registry e publicou
  `…/embrapa-dashboard:wif-check-20260907`. O `:latest` **não** foi movido e **nenhuma**
  Release nem tag do GitHub foi criada — o caminho `workflow_dispatch` se comportou como
  documentado.
- **`sa-dashboard-smoke-ci` é um binding órfão**: nenhum workflow a usa (aparece só num
  comentário que lista as SAs do pool). Esperar que ela seja exercitada para estreitar a
  condição do WIF seria esperar para sempre.

---

## [1.52.0] - 2026-09-07

### Modificado

- **O repositório passou a se chamar `embrapa-dashboard-agronegocio`** (era
  `embrapa-dashboard-produtos-agricolas`). Badges, links de issue/segurança, o link
  "Código-fonte no GitHub" no rodapé do dashboard, o `.env.example` e os comentários de
  bootstrap dos três workflows de deploy foram atualizados. O **project id do GCP segue
  congelado** — ele não acompanha renome nenhum.

- **O inventário real do renome eram SEIS pontos no GCP, não os três que os comentários dos
  workflows listavam.** Descoberto enumerando, não lendo a documentação:

  | ponto | efeito se esquecido |
  |---|---|
  | `attribute.repository` em **5** service accounts de CI | o job autentica e falha ao assumir a SA |
  | **`attributeCondition` do provider WIF** (`github-provider`) | **todo** job que autentica no GCP falha |

  A condição do provider fixa o repositório pelo nome e é avaliada **antes** de qualquer
  binding — esquecê-la quebra tudo, e os bindings novos não ajudam em nada. As docs
  mencionavam só os bindings, e só de três SAs.

  Ordem segura, seguida aqui: alargar a condição para aceitar os DOIS nomes → adicionar os
  cinco bindings novos → renomear → provar que um job de CI autentica → só então estreitar
  a condição e remover os bindings antigos. Sem o primeiro passo há uma janela em que todo
  CI quebra, e o build agendado (que hoje dispara com 3 a 10 h de atraso) cairia nela.

  O procedimento completo está em `CLAUDE.md`, junto da nota do project id congelado.

---

## [1.51.0] - 2026-09-07

### Adicionado

- **Uma varredura que impede a instância nº 16** (`frontend/src/ui/absenceGuard.test.js`).
  A v1.49.0 achou o mesmo defeito — `x ? a/x : 0`, responder ZERO a uma pergunta
  INDEFINIDA — em 15 pontos. Corrigi os 15 e centralizei as primitivas, mas **nada impedia
  o 16º**, e o padrão desta base é exatamente esse: em todos os casos a regra certa já
  existia em algum lugar e não tinha se propagado. Agora um call site novo com essa forma
  quebra o build, nomeando arquivo e linha.

  A lista de exceções (`PERMITIDOS`) exige uma **razão escrita** por entrada, e o próprio
  teste rejeita razões vazias ("não deu problema até agora") e permissões obsoletas que já
  não correspondem a código. Há também uma guarda do varredor: se o glob quebrar, ele falha
  em vez de passar vazio. Verificado por injeção — reintroduzi o defeito no `ViewSeasonality`
  e a varredura o apontou.

  As 6 exceções atuais são zeros MEDIDOS (contagem de produtos, tamanho de array, variância
  zero de uma série plana) ou não envolvem divisão por medida ausente.

### Removido

Código morto encontrado por varredura de globais sem leitor em produção (214 definidos,
15 candidatos, 13 falsos positivos — as views são resolvidas por nome em `window[name]`):

- `window.convertUnit`, `window.fmtBRL`, `window.fmtNum` (`data.js`), `window.vizColor` e
  `window.seriesGrowth` (`seriesUtils.js`) — os cinco **declaravam no próprio comentário**
  que só eram lidos por teste. `seriesGrowth` ainda carregava o defeito antigo (`: 0`).
- `window.fmtCompactValue` (`chipFmt.js`) e o import que só ele usava; o export global
  `window._csvTamanho` (a função segue viva em uso local).
- **O mapa "% por UF" da perspectiva Qualidade** e todo o encanamento de `qualityByUf`:
  sem produtor, sem endpoint, atrás de um `.length > 0` que era sempre falso. Era uma
  armadilha ativa — seu `not_ok` é "tudo que não é OK" e desde a v1.49.0 varreria as
  linhas **não avaliadas** para dentro, pintando de vermelho a esparsidade do cubo.
  Melhor remover que deixar comentado para quem ligasse o endpoint.

Os testes dos helpers removidos saíram junto. Em dois casos o `seriesGrowth` servia de
**implementação de referência** para contrastar com `pearsonByYear` — esse contraste é o
ponto daqueles testes, então a fórmula legada virou andaime local no arquivo de teste, que
é onde ela pertencia.

---

## [1.50.0] - 2026-09-07

### Modificado

- **O dashboard deixou de se chamar "produtos agrícolas".** O nome descrevia menos de um
  terço do acervo: das 35 entradas das bases de produção, só **11 são lavouras**. As outras
  24 são pecuária e produtos de origem animal (bovino, suíno, leite, ovos, mel, **lã**,
  **casulos do bicho-da-seda**), extração vegetal de floresta nativa (castanha-do-pará,
  açaí, madeira em tora, lenha, **carvão vegetal**) e silvicultura de floresta plantada.
  Sericicultura e carvoaria não são agricultura por nenhuma leitura.

  Duas contradições internas confirmavam isso antes de qualquer argumento externo: a
  **citação ABNT** trazia `EMPRESA BRASILEIRA DE PESQUISA AGROPECUÁRIA` na autoria sobre um
  título que dizia "agrícolas"; e o banco **PEVS** — cujo nome oficial é *Extração Vegetal e
  Silvicultura* — era descrito como "produção e exploração de produtos agrícolas".

  Novo nome: **"Análise histórica de produtos agropecuários e florestais"**. Um só, em todas
  as superfícies — cabeçalho, título da aba, página Sobre e citação.

- **O nome agora tem UMA fonte: `frontend/src/ui/produto.js` (`window.PRODUTO`).** Renomear
  é mudar `ESCOPO` (e `ESCOPO_TITULO`, a variante capitalizada da aba); o nome do produto, o
  título da citação e a prosa da página Sobre derivam dele. Antes o texto era literal em
  cinco lugares — e eles **já haviam divergido**: o cabeçalho dizia "de produtos agrícolas",
  a página Sobre "dos produtos agrícolas brasileiros" e a citação uma terceira forma.

  `produto.test.js` tranca isso com âncora externa (lê os arquivos do disco, não importa o
  módulo): nenhuma tela pode repetir o nome literalmente, e o `<title>` estático do
  `index.html` — a única duplicação inevitável, porque o HTML é servido antes do JS — tem de
  concordar com a constante. Os cinco testes da citação que fixavam o título antigo passaram
  a derivá-lo de `window.PRODUTO`, senão o próximo renome os quebraria de novo.

### Corrigido

- **O `sub` do banco PEVS chamava produção florestal de agrícola**, nas duas cópias do
  registro (`bancos.js` e `registries.py`). Agora: *"Extração vegetal de floresta nativa e
  silvicultura de floresta plantada"*.
- **A barra superior transbordava, e o nome novo piorou.** Medido: com o nome ANTIGO a barra
  já estourava abaixo de ~1200px (1206px de conteúdo em 1009px de espaço, a 1024px de
  viewport) — o defeito é anterior. O breakpoint de 980px em `dashboard.css` foi escrito
  para *"clear the natural width with margin"*, e essa margem dependia do comprimento do
  nome; o nome novo (+103px) a consumiu. Em vez de empurrar o número mágico, `.product-name`
  passou a **encolher** (`flex-shrink: 1`, `min-width: 0`) e a truncar com reticências, com o
  nome inteiro no `title`. Nenhum nome futuro pode reabrir essa janela.
- Docs que ainda chamavam a view de curadoria de *"Cadastro de produtos agrícolas"* — a tela
  se chama **"Cadastro de produtos"** desde antes desta versão; as docs é que estavam
  desatualizadas.
- `?v=` das três folhas de estilo, que o `index.html` pede para manter em sincronia com a
  versão do app e estava em 1.13.7 contra um app 1.49.0.

### Não alterado (de propósito)

- **O project id do GCP** (`embrapa-dashboard-commodities`) segue congelado — um find/replace
  já o corrompeu uma vez (v1.10.8) e quebrou todo comando IAM.
- **O repositório no GitHub** (`embrapa-dashboard-produtos-agricolas`): renomeá-lo quebraria
  as ligações `principalSet://` de Workload Identity nos três workflows de deploy. É uma
  operação de infra com janela própria, não um efeito colateral de renomear o produto.
- `docs/migration_history.md` e o comentário do incidente em `ci.yml` — registro histórico,
  mantido verbatim.

---

## [1.49.0] - 2026-09-07

### Corrigido

- **"Variação acumulada: +0%" para uma série que cresceu 896%.** Na PAM com IPCA, a base da
  conta era 1974 — e o valor deflacionado **não existe** antes de 1980, porque as séries de
  inflação do BCB começam depois da PAM. O serializer mapeava esse `NULL` para `0.0`, o
  gráfico desenhava seis anos de reta no zero, e a conta dividia por esse zero e caía numa
  guarda `: 0` que imprimia **"+0%"** — que se lê como "não variou". O número honesto,
  1980→2024, é **+896%**.

  A lacuna não era só do IPCA. Medida nas marts de produção (2026-09-06), a janela do
  **banco** nunca foi a janela da **medida**:

  | banco | banco diz | BRL nom | USD | EUR | IPCA | IGP-M | IGP-DI |
  |---|---|---|---|---|---|---|---|
  | PAM/PPM | 1974 | 1974 | 1994 | **1999** | 1980 | 1989 | 1980 |
  | PEVS | 1986 | 1986 | 1994 | **1999** | 1986 | 1989 | 1986 |
  | COMEX | 1997 | 1997 | 1997 | 1999 | 1997 | 1997 | 1997 |

  Em EUR, **25 dos 51 anos** da PAM eram zeros fabricados — metade da série. O
  `gold_source_metadata.year_start`, que alimenta o cabeçalho "1974–2024", é a cobertura do
  banco, não a da coluna escolhida.

- **"Variação acumulada: +5237412820780295%" nos valores nominais.** Aqui os dois extremos
  existem: 1974 vale R$ 0,00008363 e 2024 vale R$ 4.380.115.000. A razão está exata e a
  leitura é lixo — ela mede seis reformas monetárias, não produção de abacaxi. O seam agora
  emite `valueEraBreaks` a partir do seed `historical_currency_factors` (nunca de um 1994
  chumbado), **vazio em toda convenção que não seja R$ nominal**, e a tela recusa com o
  motivo: *"moeda mudou 5× (1986–1994) — valores nominais não são comparáveis"*. Dentro da
  mesma era o nominal responde normalmente (1995→2024 = +1061%).

- **A mesma falha em mais 14 pontos, varridos de uma vez.** Todos compartilhavam a forma
  `x ? a/x : 0` — responder "zero" a uma pergunta indefinida:
  - **Base 100** (`ViewProductCompare`, `ViewCrossSource`) era o pior: sem base, a série
    **inteira** virava uma reta no zero, sem número suspeito na tela. O ano-base agora é o
    primeiro ano em que **todas** as séries têm medida (`commonBaseYear`), e o gráfico diz
    qual é.
  - **Painel de razão** (`ViewCrossSource`) dividia por `(d.v || 1)`: denominador ausente
    não achatava, **fabricava um pico** do tamanho do numerador ×100.
  - **Correlação** injetava crescimento 0% nos anos sem base, diluindo o coeficiente com
    pares que ninguém mediu.
  - **Linha de tendência** incluía os anos ausentes como zero: `Number(null)` é `0` e
    `Number.isFinite(0)` é `true`, então a peneira do `linearFit` os deixava passar.
  - **Amplitude sazonal** dividia por `(vale || 1)` — com vale zero, um múltiplo inventado.
  - **HHI** devolvia `0` para conjunto vazio, que a faixa lia como **"baixa concentração"**,
    em verde. O Gini ao lado já recusava com "n/d", e o comentário dele explica por quê: a
    regra certa estava escrita no mesmo arquivo, 27 linhas antes.
  - **CSV** exportava `0` no ano descoberto — pior que na tela, porque é citável. Agora sai
    célula vazia.

- **`data_quality_flag = 'OK'` incluía linhas que o detector nunca examinou.** `_q_guard`
  devolve `null` tanto para a linha limpa quanto para a que não pôde ser escorada, e o
  `ELSE 'OK'` juntava as duas. Na PAM, das 2.511.800 linhas "OK", só **844.250 (33,6%)**
  tinham passado pelo detector. Nova marca **`UNSCORED`** ("Não avaliada"), com escopo em
  `quality_unscored_scope`, fixado em **`'all'`** (produção reconstruída em 2026-09-07):
  toda linha bloqueada pela guarda — valor ausente, valor/quantidade não-positivos (as
  células vazias do cubo) e o piso de materialidade.

  | banco | examinadas e sem ressalva | não avaliadas |
  |---|---|---|
  | PEVS | 18,2% | 81,6% |
  | PAM | 33,5% | 66,3% |
  | COMTRADE | 33,7% | 64,6% |
  | COMEX | 33,8% | 65,6% |
  | PPM | 69,7% | 30,0% |

  A PPM é mais alta porque suas ~2,02 mi de linhas de rebanho são **estoque**:
  `measure_kind = 'stock'` pula o detector de propósito, já que uma contagem de cabeças
  não tem preço a escorar.

- **O rótulo do KPI teria mentido na direção oposta.** Com `OK` passando a significar
  "examinada e aprovada", "Linhas íntegras (Normais) · 33,5%" se leria como dois terços do
  acervo quebrados — e não estão: a maior parte é célula vazia do cubo e valor abaixo do
  piso. O card virou **"Linhas examinadas sem ressalva"**, com **"66,3% sem base para
  avaliar"** ao lado; os títulos equivalentes na perspectiva Qualidade acompanham. (O mapa
  "% por UF" continua desligado — `qualityByUf` não tem endpoint —, mas ficou com aviso: seu
  `not_ok` é "tudo que não é OK" e hoje varreria as `UNSCORED` para dentro, pintando de
  vermelho a esparsidade do cubo em vez da qualidade.)

### Modificado

- `serializers._measure` / `_measure_scaled` passam a preservar a ausência (`None` → JSON
  `null`) nas colunas de VALOR — série, mart por UF e cubo municipal. As **quantidades**
  continuam em `_num` (zero de verdade): medido em produção, `qty_base` é `NULL` em 0 de
  42.529 linhas das marts, contra 13.430 em `val_real_ipca_brl`.
- `seriesUtils` ganha os primitivos onde essa distinção mora — `addPresent`, `sumPresent`,
  `scalePresent`, `ratioPresent`, `meanPresent`, `deltaPct`, `deltaPctIn`, `spanComparable`,
  `deltaWhyNot`, `deltaTitle`, `commonBaseYear`, `indexTo100`, `deltaColor`. Nenhum call
  site reimplementa a guarda.
- `convertSeries` / `scaleSeries` (`MetricConventions.jsx`) usam `scalePresent`: em JS
  `null * fator === 0`, e essas duas são o último ponto por onde toda série de valor passa
  antes do Plotly — multiplicar direto ali re-fabricava, no caminho para o gráfico, o zero
  que o serializer tinha acabado de eliminar.
- `dataFilters.js` importa `seriesUtils.js` explicitamente: a ordem em `main.jsx` já
  garantia isso em produção, mas os testes importam o módulo sozinho.
- `vitest.setup.js` carrega os módulos REAIS `data.js` + `seriesUtils.js`. A distinção entre
  ausência e zero é o que estes testes existem para pegar; um stub devolvendo 0 a esconderia.

### Documentação

- **`docs/looker_studio_setup.md` recomendava o filtro que agora joga fora o dado.** O guia
  mandava filtrar `data_quality_flag = OK` "para excluir linhas sem valor monetário". Com
  `OK` passando a significar *examinada e aprovada*, esse filtro descarta **66,3% da PAM** —
  todo ano anterior a 1980, toda célula vazia do cubo, tudo abaixo do piso. O Looker é o
  **segundo caminho de consumo** e lê o Gold direto, então um relatório existente montado
  sobre essa recomendação **mudou de número no instante do rebuild, sem o relatório mudar**.
  Trocado por uma exclusão das flags de defeito, com aviso em destaque.
- `PLANS/quality_outliers_and_visibility_gate.md` — seção nova sobre `UNSCORED`: o predicado
  `quality_scored`, a tabela de escopos, os percentuais medidos por banco e a obrigação de
  rótulo (uma linha não avaliada não é defeito).
- `docs/gold_data_model.md` (as duas listas do enum), `docs/frontend_data_contract.md`
  (linha da flag + aviso de que um campo de VALOR pode ser `null`, com a regra de nunca
  fazer aritmética direta sobre ele) e o typedef `BancoSnapshot` em `contracts.js`
  (`valueEraBreaks`, e o aviso no `qualityByUf` de que `not_ok` hoje varreria as `UNSCORED`).

### Testes

- **`make test` tinha deixado de ser "credential-free" sem ninguém notar.** `value_era_breaks`
  é chamado por todo `seam.snapshot()`, e os testes do seam mockam os leitores que
  **conhecem** — um leitor novo cai direto numa consulta real assim que o desenvolvedor tem
  ADC. O sintoma foi o CI e a máquina local darem veredictos **opostos sobre o mesmo
  código**: local 100% de cobertura de patch, CI 85%, porque lá sem credencial a chamada
  falhava e o `except` de `value_era_breaks` a engolia por desenho. Guarda autouse em
  `tests/conftest.py` (gêmea do `_no_real_heartbeat_writes`, que nasceu do mesmo jeito),
  servindo o **seed real** `dbt/seeds/historical_currency_factors.csv` — o mesmo arquivo que
  o dbt carrega, então o stub não pode divergir do que o Silver divide. Marcador
  `real_currency_eras` abre exceção para o teste que exercita o leitor de verdade.

### Corrigido (testes que fixavam o defeito)

- `seriesUtils.cov.test.js` afirmava `accumPct(0, 150) === 0` e `seriesUtils.test.js`
  afirmava `cagrPct(0, 200, 10) === 0`. Eram o comportamento errado escrito como contrato.
  Agora afirmam `null`. `test_geo_subregions.py` afirmava `value == 0.0` para o rebanho sem
  valor monetário — o caso em que `null` é mais correto que zero.

---

## [1.48.0] - 2026-08-31

### Corrigido

- **A coluna Tabela do Cadastro apagava um valor que recebia.** Ela decidia
  `_CC_TABELAS[banco] ? valor : '—'` — desenhava travessão **sem olhar o dado** — porque
  comex/comtrade/pam não tinham tabela. Desde a v1.47.0 têm, e medi
  `/api/catalog/entries`: **as 234 entradas** chegam com a coluna preenchida. Era o mesmo
  ramo *"este banco tem tabela?"* que a v1.47.x removeu em todo o resto, deixado para trás
  por mim neste ponto de renderização.

  Agora mostra o valor em todos os bancos. O travessão fica só para ausência real.

- **A legenda da coluna afirmava duas coisas falsas**: que o id é "da tabela SIDRA" (COMEX e
  COMTRADE não vêm do SIDRA) e que "nos demais aparece um travessão". Reescrita, com a
  distinção que o leitor precisa: PEVS/PPM/PAM usam o código SIDRA de verdade; COMEX e
  COMTRADE usam uma convenção deste projeto. O `title` de cada célula diz o mesmo, para
  ninguém sair procurando o id no site do IBGE.

### Modificado

- **Os ids inventados encurtaram: `comex_ncm` → `ncm`, `comtrade_hs` → `hs`.** Mostrar os
  valores longos quebrava a coluna, dimensionada para um id como `3939`: medi **199 das 234
  linhas transbordando**, com a altura saltando de 56 para 76px. As duas saídas eram alargar
  a coluna (roubando 4,23% de "Descrição (fonte)", a única coluna de prosa aberta, que já
  quebra linha nas descrições longas — teria piorado justamente essas) ou encurtar o id.

  Encurtar é também melhor projeto: a coluna Banco já diz "MDIC COMEX", então `comex_` só
  repetia o vizinho. Em `(comex, ncm, 20079921)` o termo do meio não é redundante. Medido:
  `ncm` (31px) e `hs` (17px) cabem nos 62px como `3939` (34px).

  Resultado, verificado no navegador com as 234 linhas de prod: **zero** transbordamentos,
  **zero** travessões. As linhas que continuam altas são a coluna de prosa quebrando texto
  longo — comportamento pretendido dela, e confirmado célula a célula.

### Notas

- **Não houve migração de dado, ao contrário do que eu supus.** Os logs em `research_inputs`
  guardam **NULL** para os bancos de tabela única — o id vinha do `tabela_com_padrao` em
  tempo de leitura, não do log. Bastou o default novo. Medi antes e depois: o `UPDATE` que
  eu tinha preparado não casou nenhuma linha.
- ⚠ `comex_ncm` e `comtrade_hs` são **também os nomes de dois seeds** (as tabelas de
  descrição de código). Um find/replace cego teria corrompido `ref('comex_ncm')` e a
  sucessão de códigos — o mesmo tipo de incidente que o `CLAUDE.md` registra. A troca foi
  cirúrgica, e os seeds seguem intactos.
- Prod reconstruído: `PASS=372 WARN=2 ERROR=0`, com o join do agrupamento casando as 234
  entradas do catálogo (nenhuma perdida).

---

## [1.47.6] - 2026-08-31

### Corrigido

- **13 botões de AÇÃO renderizavam como texto solto.** `className="seg-opt"` nu, fora de
  qualquer `.seg` — e essa classe é `border: none; background: transparent` porque a caixa
  vem do contêiner. Medido em "Estrutura de dados": os quatro (*Exportar CSV*, *Filtrar*,
  *‹ Anterior*, *Próxima ›*) tinham **14px** de altura, sem borda nem fundo. São comandos,
  não legendas.

  Passam a `.btn-secondary` — o conserto **já estabelecido e documentado** no projeto:
  `ViewGeography.jsx:670` narra este exato diagnóstico desde antes. Consertaram **uma**
  ocorrência, escreveram o porquê, e não varreram; este é o terceiro nível da mesma
  história (v1.47.4 a tela, v1.47.5 o átomo, agora a classe inteira).

  Distribuição: `ViewDados` 4 · `ViewReferencias` 4 · `ViewCadastroProdutos` 5.

- **`.btn-secondary` ganhou estado desabilitado.** Todos os 13 têm condição `disabled` (sem
  colunas para exportar, sem filtro montado, primeira/última página, agrupamento com
  membros, modo somente-leitura). A classe não tinha `:disabled`, então a migração sozinha
  teria trocado um defeito de afordância por outro — 13 botões inertes com cara de
  clicáveis. Mesmo par (`opacity` + `not-allowed`) já usado nos chips.

  Verificado no navegador nas três telas: **34px** em todos (eram 14), borda sólida,
  desabilitados em `opacity 0.45`, e zero `.seg-opt` solto. O Cadastro rende 65 desses
  botões (31 agrupamentos × ✎/🗑 mais os 3 do topo) sem quebrar o alinhamento do cabeçalho.

### Modificado

- `scopeSelect.test.js` cobre agora as duas formas: nenhum `<select>` e nenhum **botão**
  usam `.seg-opt` solto. O critério que separa uso legítimo de defeito está no teste: dentro
  de um `.seg` a classe SEMPRE alterna `on` (é o estado do segmentado), então
  `className="seg-opt"` literal, sem concatenação, é botão solto.

---

## [1.47.5] - 2026-08-31

### Corrigido

- **O mesmo defeito da v1.47.4 estava no átomo compartilhado.** `UfScopePicker`
  (`Atoms.jsx`) trazia o código idêntico ao que a v1.47.4 corrigiu: `.seg-opt` num
  `<select>` solto e `style={{ marginRight: 6 }}` inline. Medido na tela, em "Valor
  agregado": `border: none 0px`, fundo transparente, **24px** de altura — contra os 34px
  de um controle. Lia como legenda.

  O átomo é renderizado em **cinco** pontos (`ViewCrossSource`, `ViewsMultiSource` ×3,
  `ViewCuratedAnalyses`), então o conserto de uma linha arruma os cinco. Agora
  `solid 1px` / branco / 34px, verificado no navegador.

  A v1.47.4 tratou a tela **apontada** e não varreu — o padrão que este repositório repete,
  desta vez cometido por mim na versão anterior.

### Modificado

- `scopeSelect.test.js` deixa de olhar uma view e passa a **varrer o domínio**: percorre
  todo `src/ui/*.jsx` e reprova qualquer `<select>` com `.seg-opt`, com o irmão que guarda
  o varredor (um regex quebrado veria zero selects e passaria para sempre). O teste é sobre
  a classe, não sobre um arquivo.

### Notas

- **Achado maior, deixado fora de escopo de propósito.** A mesma classe está em **13
  botões** com `className="seg-opt"` nu, fora de qualquer `.seg`. Medido em "Estrutura de
  dados": **4 de 4** — *Exportar CSV*, *Filtrar*, *‹ Anterior*, *Próxima ›* — sem borda,
  sem fundo, com **14px** de altura. São ações renderizadas como texto solto.

  O conserto já está estabelecido e documentado no projeto: `ViewGeography.jsx:670` narra
  exatamente este diagnóstico e usa `btn-secondary`. Consertaram uma ocorrência e não
  varreram. Fica registrado para decisão, porque toca 4 telas e é escopo próprio.

---

## [1.47.4] - 2026-08-31

### Corrigido

- **Os selects de "Território em análise" não pareciam controles** (Perfil do território).
  O `<select>` de UF usava `.seg-opt` — uma classe que é `border: none; background:
  transparent` porque foi feita para viver **dentro** da caixa do `.seg`, que é quem
  fornece a borda. Solto ao lado dela, o controle virava texto com uma setinha: não parecia
  clicável e não se distinguia do rótulo à esquerda. E `.uf-scope`, a classe que envolve
  rótulo+campo, **não tinha regra nenhuma** no CSS — a margem vinha de um `style` inline.

  Novo `.scope-select`, com as métricas do `.seg` (34px, mesmo raio e borda) para os dois
  controles ficarem na **mesma base** — é isso que faz a linha ler como uma barra em vez de
  texto com uma caixinha no meio. Fonte do corpo, não a mono do `.xs-select`: aquela existe
  para anos, e "MG · Minas Gerais" não é número.

  Ganha também a afordância que não existia: **hover**, **foco visível** (contorno verde
  Embrapa, medido com Tab real — `:focus-visible` não dispara por `.focus()` de script) e
  **desabilitado** (o select de município nasce em "carregando municípios…", e sem estado
  próprio convidava um clique que não faz nada).

  Medido no navegador: `.seg` e `.scope-select` ambos com 34px e topo idêntico, nos dois
  níveis (UF e Município).

### Adicionado

- `frontend/src/ui/scopeSelect.test.js` — prende a delimitação (borda e fundo próprios, e
  **não** `transparent`), a afordância nos três estados, a ausência de `.seg-opt` nos
  selects da view, e a igualdade de altura contra o `.seg` — âncora externa, mantida para o
  segmentado: mudar a altura de um sem o outro desalinha a linha e o teste acusa. Validado
  por três injeções.

---

## [1.47.3] - 2026-08-31

### Corrigido (documentação atrás do modelo de dados)

Varredura pós-v1.47: os três documentos que descrevem exatamente o que mudou tinham **zero**
menções à tabela.

- **`docs/adding_a_data_source.md`** — o mais consequente, porque tem alvo datado: é o guia
  que alguém vai seguir para acrescentar o **SEFAZ NFe**, hoje `Planejado`. Ganha uma seção
  §4 dedicada ao id de tabela, ANTES de qualquer coisa que toque código de produto, com a
  lista completa dos pontos (config + var dbt, carimbo no Silver, travessia pelo Gold e
  pelas marts, `BANCO_TO_SOURCE`, `tabela_com_padrao` se for banco de uma tabela, e as
  listas do teste do trio). Registra também o que medi: **todos são guardados por teste**,
  então um esquecimento falha alto — mas a mensagem aponta para o teste, não para a lista.
- **`docs/gold_data_model.md`** — se apresenta como *"ER diagram & join guide"* e ensinava a
  juntar por `(source, code)`. O diagrama e o *cheat-sheet* passam ao **trio**, com o aviso
  explícito de que juntar pelo par pode casar DUAS linhas e **dobrar** as somas — o
  invariante que o cabeçalho de `gold_produto_agrupamento` afirmava errado até a v1.47.0.
- **`docs/frontend_data_contract.md`** — promete o contrato *"field by field"*. A §3.1
  passa a declarar `tabela` na forma de `products` e a registrar que ela viaja para os
  **cinco** bancos desde a v1.47.2, com o motivo (os três nomes repetidos entre as metades
  do PEVS) e o limite (a UI não mostra o eixo em banco de uma tabela — seria ruído).
- `CLAUDE.md` aponta para a seção nova do guia.

### Notas

- Os datasets `dbt_dev_*` foram reconstruídos: o `dbt build --empty` que usei para validar
  schema sem custo de leitura os deixou com 21 tabelas vazias, e um dev nesse estado veria
  **dado vazio em silêncio**. Agora zero vazias, batendo com prod.
- Verificações que vieram limpas e **não** viraram ação: nenhum código morto pela
  refatoração (os 8 símbolos candidatos seguem em uso; um detector genérico deu 106 falsos
  positivos, todos comandos de CLI registrados por decorator); e os 26 snapshots de backup
  (10,2 GiB) já são cobertos por política de ciclo de vida do bucket — NEARLINE aos 30d,
  COLDLINE aos 90d, apagados aos 365d.

---

## [1.47.2] - 2026-08-30

### Modificado

- **A API entrega a tabela nos CINCO bancos.** `_TABELA_SOURCES = {"ibge_pevs", "ibge_ppm"}`
  era o último ramo *"este banco tem tabela / aquele não"* no caminho de leitura: o
  serializer só emitia a coluna para os multi-tabela, e um consumidor tinha de saber o banco
  antes de saber se podia ler a identidade. O conjunto existia porque comex/comtrade/pam não
  tinham a coluna — desde a v1.47.0 têm.

  Verificado contra prod, com as contagens de produtos intactas:
  `pevs ['289','291'] · ppm ['3939','74'] · pam ['5457'] · comex ['comex_ncm'] ·
  comtrade ['comtrade_hs']`. Nos bancos de uma tabela o valor é constante, o que não é
  problema: **constante é mais simples que ausente.**

  A UI não muda: o eixo de filtro segue oculto nos bancos de uma tabela, porque um segmento
  de opção única seria ruído. A simetria é do dado e do código, não da tela.

- Terceiro log migrado: **`catalog_lifecycle_log`** também tinha a coluna antiga. Meu
  levantamento inicial conferiu dois nomes e não varreu o dataset — o `doctor` acusou, com
  `CHECK QUEBRADO`, o que sem a v1.46.4 teria sido um ✓ verde silencioso.

### Adicionado

- `test_fetch_products_requests_the_table_for_every_banco` — os cinco bancos
  parametrizados, todos exigindo a tabela. Substitui a versão que trazia `False` para
  pam/comex.

---

## [1.47.1] - 2026-08-30

### Corrigido

- **A tabela chegava NULA ao editor do Cadastro nos bancos de uma tabela só.** A v1.47.0
  pôs o padrão por banco na macro `tabela_com_padrao`, usada pelas dims — mas
  `gateway.fetch_produto_catalog` **reimplementa o latest-wins em SQL** sobre o log cru em
  vez de ler `dim_produto_catalog`, e não aplicava o mesmo tratamento. A chave do estado
  saía `comtrade:nan:440724`.

  Achado na verificação pós-deploy da própria v1.47.0, contra prod. É o padrão recorrente
  deste projeto na sua forma mais literal: a regra existia num lugar e não no outro.

  O espelho `serving/sql.tabela_com_padrao` deriva o mapa das **Settings** — as mesmas
  fontes que alimentam as vars do dbt —, não uma quarta cópia escrita à mão. Verificado
  contra prod: 234 entradas, **zero** com tabela nula, nos cinco bancos.

### Adicionado

- `test_o_padrao_por_banco_concorda_entre_dbt_e_python` — compara o CONJUNTO DE BANCOS que
  recebe padrão de cada lado (a paridade var↔config já é do `doctor`; o que este teste
  protege é o que aquele não vê: um banco ganhar padrão só de um lado). Confere também que
  nenhum banco multi-tabela tem padrão — adivinhar a metade seria inventar dado. Validado
  por injeção.

---

## [1.47.0] - 2026-08-30

Auditoria completa da identidade do produto (`docs/audits/chave_produto_audit_2026-08-30.md`,
agora HISTORICAL): sete achados, todos corrigidos aqui, mais a decisão de estender o trio
aos cinco bancos.

### Modificado

- **O trio `(banco, tabela, código)` vale agora em TODOS os bancos, inclusive nos de uma
  tabela só.** PAM passa a carregar o seu id SIDRA real (5457); COMEX e COMTRADE, que não
  vêm do SIDRA, carregam um nome escolhido pelo projeto (`comex_ncm` / `comtrade_hs`, em
  `config.py` com paridade nas vars do dbt).

  O objetivo é **simetria**: com o trio valendo nos cinco, cada função de identidade tem UMA
  forma, sem o ramo *"este banco tem tabela / aquele não"*. Esse ramo era a causa recorrente
  — foi ele que deixou a regra sem propagar na v1.46.1 (gráficos), na v1.46.5 (gate de
  visibilidade) e nos sete achados desta auditoria.

- **A coluna passa a se chamar `tabela`, não `sidra_tabela`** (704 ocorrências em 75
  arquivos). O nome antigo seria falso em dois dos cinco bancos, justamente contra a
  simetria que motiva a mudança. Os registros históricos (CHANGELOG, `docs/audits/`,
  `docs/migration_history.md`) preservam o nome antigo de propósito: descrevem o que era
  verdade então.

- **A coluna é carimbada no SILVER**, onde cada modelo sabe de qual tabela lê, e carregada
  daí em diante. As uniões do Gold viraram `select *` puro.

### Corrigido

1. **`serving_ppm_annual` colapsava as duas metades do PPM.** Agrupava sem a tabela e a
   levantava com `any_value` — a assinatura de um colapso deliberado. Um código nas duas
   tabelas teria as linhas **somadas** e a metade exibida seria arbitrária. O irmão
   `serving_pevs_annual` já agrupava certo.
2. **`gold_produto_agrupamento` declarava um invariante que o catálogo não garante.** O
   cabeçalho afirmava, como *load-bearing*, que `(codigo_produto, source)` era único no
   catálogo — o catálogo sempre foi único no TRIO. O join agora casa o trio inteiro; antes,
   um código nas duas tabelas com agrupamentos diferentes **dobraria as somas monetárias**.
3. **Chaves de unicidade que subdeclaravam o grão** (16 delas) passam a incluir a tabela.
   Isso remove deliberadamente o *tripwire* que a chave estreita representava: ele fazia
   sentido enquanto não havia outro alarme, e deixou de fazer na v1.46.4, quando o check
   `Shared code across SIDRA tables` do `doctor` voltou a funcionar e passou a vigiar a
   mesma condição **explicando-a**, em vez de produzir uma falha de unicidade obscura.
4. **O estado Gold de um produto era indexado sem a tabela, em três camadas** — `group by
   code` no gateway (que SOMAVA as duas metades), a chave `banco:código` no seam, e a
   leitura no frontend. As três passam ao trio. O mesmo arquivo do frontend já usava o trio
   como chave de renderização dez linhas antes.
5. **`gateway.fetch_source_codes`** agrupava por código com `any_value(name)` — as três
   descrições que se repetem entre as metades do PEVS (Carvão vegetal, Lenha, Madeira em
   tora) são exatamente esse caso.

### Adicionado

- `tests/test_trio_identidade_produto.py` — varre os 5 Golds e as 6 marts exigindo a
  PROJEÇÃO da coluna (não a menção: a primeira versão aceitava a palavra e uma injeção que
  apagou a projeção passou verde, porque ela sobrevivia no `group by`), confere que toda
  chave de unicidade com código inclui a tabela, e que o join do agrupamento e os dois lados
  do gate casam o trio. Com o irmão que guarda o varredor.
- `assert_ppm_measure_kind_matches_tabela` — `measure_kind` foi **mantido** (decisão da
  auditoria: `origem` era só outro nome para a tabela, enquanto stock/flow é uma regra de
  agregação — um estoque não se soma ao longo de anos). O que o torna seguro é ser derivado
  e não autônomo; este teste é o que impede que volte a ser autônomo.
- Macro `tabela_com_padrao` — os logs append-only guardam linhas escritas antes de a coluna
  existir (comex 303, comtrade 519, pam 29, TODAS nulas). A macro completa o padrão do banco
  no ÚNICO ponto onde o log cru vira dim, **sem reescrever o log de auditoria**. Bancos
  multi-tabela não têm padrão — adivinhar a metade seria inventar dado —, e o `not_null`
  sobre `tabela` nas dims transforma um nulo vivo em erro de build. Medido: nenhum existe
  (as duas únicas linhas PEVS sem tabela são do código de teste 9999999, e a vigente é um
  tombstone).

### Removido

- `_tabelaDoParamAntigo` e a decodificação do parâmetro de URL `or=extrativa|silvicultura`.
  Era compat de código puro. **Não** foram removidos a macro `catalog_visibilidade` nem os
  seeds de sucessão de códigos NCM/HS: o primeiro lê linhas que existem fisicamente num log
  append-only (removê-lo quebraria a leitura de dado real, não limparia código), e os
  segundos tratam de códigos que a FONTE EXTERNA aposentou — assunto diferente da nossa
  chave.

---

## [1.46.9] - 2026-08-30

### Modificado

- **A tabela do Cadastro rola na horizontal quando falta largura, em vez de apertar as
  colunas.** Até aqui ela comprimia proporcionalmente abaixo de ~1089px de largura de
  tabela — o comportamento era deliberado, com um receio declarado no CSS: *"uma barra
  horizontal POR cartão de agrupamento quebraria a grade de colunas compartilhada que
  estas larguras existem para criar"*.

  O receio é legítimo, e a correção honra os dois lados. A tabela ganha
  `min-width: 1024px` — **a soma medida das necessidades das 11 colunas**, o mesmo número
  que o comentário do bloco de larguras já registrava contra os 1089px disponíveis a
  1440px, não um valor redondo — e o cartão ganha `overflow-x: auto`. Acima do piso não há
  transbordo, logo não há barra e o layout é exatamente o de antes.

  A grade sobrevive à rolagem porque **os cartões rolam juntos**: `useSyncedTableScroll`
  propaga o `scrollLeft` para todos os outros. Medido em navegador real a 1280px: rolar um
  cartão levou os **31** para `scrollLeft: 95` — um único valor distinto.

  Verificado em três larguras: a **1600px** os 31 cartões medem 1249px, nenhum rola, e as
  larguras são idênticas (`[1249]`, um valor só); a **1280px** a tabela para em 1024px em
  vez de comprimir para 929, todos rolam, larguras idênticas e **zero barras verticais**
  (a barra vertical de 15px roubando largura só dos cartões grandes foi um defeito real
  desta tela); a **375px** nada muda — `table-layout: auto`, `min-width: 0`, sem transbordo
  lateral na página, porque o bloco é escopado a `min-width: 769px`.

- **O aviso do mesh municipal pergunta o que importa: o município é filtrável?** Os
  `not_null` (warn) em `meso_code` / `micro_code` saíram do seed, substituídos pelo teste
  singular `assert_municipio_filterable_at_some_sub_uf_level`.

  Motivo (v1.46.7 documentou, esta versão aplica): meso/micro são a divisão **congelada de
  1990**, que o IBGE substituiu em 2017 pelas regiões intermediária/imediata — e as duas
  **não se aninham**, como a descrição do próprio seed registra. Um município criado depois
  nunca recebe a clássica, então os avisos disparavam para sempre sobre `5101837 · Boa
  Esperança do Norte (MT)`, que tem a divisão moderna completa e é plenamente filtrável.
  Ruído permanente tratado como pendência treina a ignorar avisos — o defeito que a
  v1.46.4 corrigiu no `doctor`.

  A pergunta certa não é "tem meso?" e sim "dá para filtrar este município?". Um município
  que perdesse **as duas** divisões sumiria da cascata sub-UF sem nada quebrar, e nenhum
  `not_null` por coluna alcançava esse caso: cada um olhava a sua coluna, e a condição é
  sobre a combinação. `intermediaria_code` / `imediata_code` seguem com `not_null` (warn) —
  a divisão viva deve cobrir todo município, e um nulo lá é acionável de verdade.

  A build do mesh passa de `WARN=2` para `WARN=0`. Injeção: tirando também a divisão
  moderna de 5101837, o teste novo acusa `WARN 1`.

### Notas

- A ref do handler chama-se `sincronizandoRef` porque a regra `react-hooks/immutability`
  do ESLint só reconhece uma ref por esse sufixo — sem ele, escrever em `.current` é lido
  como mutação de valor devolvido por hook. O CI acusou; o `eslint` local também acusaria,
  e eu tinha lido o rodapé da saída (só ruído do npm) em vez do resultado.
- Um dos testes novos da sincronização **não prende o que o nome dele prometia**, e isso
  está escrito no próprio teste: o guarda anti-laço do handler só é exercitável num
  navegador de verdade (o jsdom não emite `scroll` em atribuição programática de
  `scrollLeft`). Removi o guarda numa injeção e a suíte ficou verde. O teste foi renomeado
  para o que ele de fato prende — a origem não é reescrita — e a lacuna ficou registrada em
  vez de mascarada por um nome otimista.

---

## [1.46.8] - 2026-08-30

### Corrigido

- **`CLAUDE.md` e `ARCHITECTURE.md` descreviam o gate de visibilidade pela chave antiga.**
  A v1.46.5 acrescentou `sidra_tabela` à `dim_produto_visibility` e ao predicado que a
  consome, e atualizou o spec em `PLANS/` no mesmo PR — mas os dois arquivos que **semeiam
  o contexto de toda sessão futura** ficaram dizendo `(source, code)` por duas versões.
  Uma linha errada no `CLAUDE.md` não fica parada: ela se propaga para decisões.

  Duas afirmações, ambas falsas desde a v1.46.5:

  - a chave da view (`(source, code)` → `(source, code, sidra_tabela)`, nos dois arquivos);
  - **"NO-OP until something is hidden"** — o gate filtra 3 códigos comex, 6.688 linhas de
    Gold (medido 2026-08-30). Era no-op nas primeiras releases, e a documentação continuou
    dizendo isso muito depois de deixar de ser verdade.

  O verbete do `CLAUDE.md` passa a registrar também o que a v1.46.5 decidiu e não estava
  em lugar nenhum de topo: o casamento da tabela nos bancos multi-tabela, o **coringa** de
  uma linha sem tabela, e por que os dois lados renomeiam a coluna do gate para
  `_vis_sidra_tabela` (sem isso, um `sidra_tabela` sem qualificação resolve para o escopo
  interno do `NOT EXISTS` e a comparação vira tautologia).

### Adicionado

- `tests/test_docs_visibility_gate_key.py` — a chave que a documentação descreve tem de
  bater com a que o dbt impõe. A âncora é o `unique_combination_of_columns` do próprio
  modelo em `_core.yml`, mantido para impor o grão da view e não para este teste. Segue o
  padrão de `test_claude_md_ingest_batch.py`, que guarda outra afirmação do `CLAUDE.md`
  contra o registro que a decide.

  Vem com o irmão que guarda o varredor (`test_o_extrator_enxerga_a_chave`): um extrator
  que devolvesse lista vazia faria a asserção de substring passar para sempre — o modo de
  falha que este repositório já viu cinco vezes em varreduras minhas. Validado por três
  injeções: a doc voltar à chave antiga, o dbt mudar a chave sem a doc acompanhar, e o
  extrator ficar cego; cada uma reprova o teste certo.

---

## [1.46.7] - 2026-08-30

### Corrigido (documentação que mandava o operador atrás de ação impossível)

Contexto: a build completa de prod fecha em `PASS=369 WARN=4 ERROR=0` — e os relatórios
desta série vinham citando só `ERROR=0`. Os quatro avisos foram investigados contra prod.
Nenhum indica defeito, e as duas linhas do PAM (área plantada < colhida) conferem por
IDENTIDADE com as duas documentadas: 1990 Manaus/Mandioca e 1993 Goiás/Cana — a contagem
bater com 2 seria compatível com uma ter sumido e outra nova ter aparecido. Os outros dois
tinham texto errado:

- **`meso_code` / `micro_code` do mesh municipal** (`seeds/_seeds.yml`). O comentário dizia
  que o aviso existia "for a seed refresh". Nenhum refresh resolve: meso/micro são a
  divisão **congelada de 1990**, que o IBGE substituiu em 2017 pelas regiões
  intermediária/imediata, e um município criado depois disso nunca as recebe. Vale para
  exatamente UM município (medido 2026-08-30): `5101837 · Boa Esperança do Norte (MT)` —
  que tem `intermediaria_code=5103` e `imediata_code=510008`, ou seja, **é** plenamente
  filtrável nos níveis modernos. O comentário passa a separar os dois pares: meso/micro é
  permanente por natureza, intermediária/imediata é a divisão viva e um nulo lá seria
  acionável de verdade. Registra também a forma estrita (avisar sobre meso/micro só quando
  intermediária/imediata também forem nulas), NÃO aplicada — mudaria o comportamento do
  teste, não só o texto.

- **`assert_unconvertible_quantities_for_curation`**. O comentário listava duas causas,
  "ambas precisando de ação humana", e encaminhava o operador a `unit_family_conversions`.
  A causa que realmente dispara é uma **terceira**: `unit_native` **nula** — a fonte
  informou um número de quantidade e nenhuma unidade. Não é unidade não mapeada, é unidade
  ausente; nenhuma tabela de conversão resolve, e inventar uma seria inventar o dado. São
  871 linhas de `gold_comtrade_flows` (0,04% do banco), e o tratamento atual já é o certo
  (`qty_base` nulo, então nunca entram num agregado). O comentário agora traz as três
  causas e diz como separá-las na leitura do resultado.

Só comentários — nenhum teste, modelo ou seed muda de comportamento.

### Notas

- Uma varredura anterior desta sessão relatou "2 testes `severity: warn`, nenhum
  disparando". Ela olhou apenas `dbt/models` e passou ao largo de `dbt/seeds/` e do
  `{{ config(severity=\'warn\') }}` embutido nos `.sql` de `dbt/tests/`. **São 12
  configurados, 4 disparando.**
- Verificações que vieram limpas na mesma passagem: o Cloud Run serve a imagem `653a7e4`,
  idêntica ao HEAD de `main` (revisão criada 80 s após o merge), e `embrapa
  reconcile-check` conferiu **19.658 pontos com zero divergências** — nenhuma revisão a
  montante escapou da janela delta.

---

## [1.46.6] - 2026-08-30

### Modificado

- **O mapeamento banco↔fonte estava escrito à mão quatro vezes; agora é uma só, e as outras
  derivam.** Os 5 pares (`pevs`↔`ibge_pevs`, …) viviam em `curation._BANCO_TO_SOURCE`,
  `curation._SOURCE_PARA_BANCO`, `gateway._SHORT_SOURCE` e
  `seam_curation._BANCO_TO_SOURCE` — três módulos, as duas direções, e **duas delas com o
  mesmo nome em módulos diferentes**, o que faz de um import errado um valor plausível em
  vez de um `ImportError`. Nenhum teste guardava uma contra a outra; o que segurava a
  consistência era um comentário pedindo que se lembrasse das outras.

  Concordavam (medido em 2026-08-30), então era **latente, não vivo** — a mesma forma do
  achado da v1.46.5. O gatilho, porém, é datado: **SEFAZ NFe está `Planejado`**, e um sexto
  banco significa acertar quatro lugares. Errar um falha em silêncio, num caminho diferente
  daquele que a pessoa está testando.

  `serving/sql.BANCO_TO_SOURCE` passa a ser a fonte única, com `SOURCE_TO_BANCO` derivada
  por inversão — uma bijeção escrita duas vezes à mão é duas vezes a chance de errar, e o
  erro só apareceria no sentido que ninguém testa. As quatro referências antigas viraram
  aliases: são **o mesmo objeto**, então divergir deixou de ser possível em vez de apenas
  testado. Ambas são `MappingProxyType`, porque um dict compartilhado por três módulos que
  alguém mute num deles muda em todos.

  `sql.py` já hospedava esse tipo de vocabulário (`SEM_TABELA`, `CHAVE_*`) pela razão
  idêntica registrada no comentário de lá: *"eram 16 `partition by` espalhados por 5
  módulos, e uma chave que muda em 15 lugares e fica no 16º é a forma exata do defeito que
  este projeto já teve três vezes"*.

  Sem mudança de comportamento, medido: os quatro leitores diretos de Gold devolvem
  exatamente os mesmos números de antes (pevs 76/10/114/31 · ppm 89/14/142/27), e o
  predicado de visibilidade compõe igual.

### Adicionado

- `test_the_banco_vocabulary_is_written_by_hand_exactly_once` — varredura por AST de `src/`
  inteiro, afirmando **exatamente uma** cópia à mão. O número exato, e não um teto, é
  deliberado: um extrator quebrado que devolvesse zero faria uma asserção de teto passar
  para sempre. Ele cobrou isso duas vezes durante a própria escrita — o extrator não
  reconhecia o wrapper `MappingProxyType`, e depois não reconhecia a anotação de tipo
  (`AnnAssign`). A mensagem de falha distingue as duas causas possíveis de "zero cópias",
  que pedem correções opostas.
- `test_the_banco_vocabulary_is_a_bijection_and_covers_every_known_banco` — id longo
  repetido (o erro clássico de copiar-e-colar ao acrescentar o sexto banco) e cobertura
  contra âncoras mantidas por outros motivos: `_BANCOS_MULTI_TABELA`,
  `_tabelas_validas_por_banco` e as chaves de `gateway._GOLD_TABLE` (toda fonte roteável
  precisa de token curto, senão o gate levanta `KeyError` no meio de uma leitura de Gold).

  Validados por injeção: restaurar a cópia do gateway, duplicar um id longo e remover um
  banco reprovam os testes certos.

---

## [1.46.5] - 2026-08-30

### Corrigido

- **O gate de visibilidade escondia as DUAS metades de um produto multi-tabela.** A view
  `dim_produto_visibility` é única em `(source, code, sidra_tabela)`, mas o predicado que a
  consome casava só `source` e `code` — nos dois lados que precisam concordar, a macro
  `hidden_code_predicate` e o espelho `serving/sql.visibility_clause`. A identidade de um
  produto é `(banco, tabela, código)`: marcar a metade extração (289) como indisponível
  tinha de deixar a metade silvicultura (291) visível, e escondia as duas. Era **latente** —
  os códigos das duas tabelas são disjuntos hoje, então o caso nunca chegou a ocorrer — e
  foi registrado como achado na v1.46.4, com o check `Shared code across SIDRA tables`
  avisando no instante em que deixasse de ser.

  Uma linha do gate **sem tabela é coringa** (esconde as duas metades): `sidra_tabela` é
  opcional numa entrada de PEVS, e uma tag ausente tem de continuar escondendo tudo. Sem
  essa regra a correção seria *fail-open* — um produto escondido reapareceria.

  **A armadilha que quase entrou junto.** Dentro do `NOT EXISTS`, um `sidra_tabela` sem
  qualificação resolve para o escopo **interno**: `v.sidra_tabela = sidra_tabela` vira
  tautologia e volta a esconder as duas metades, com aparência de correto. Medido contra o
  BigQuery antes de escrever a correção — a forma ingênua fez a metade 291 desaparecer
  junto. Os dois lados expõem a coluna do gate como `_vis_sidra_tabela`, e o nome
  `sidra_tabela` deixa de existir no escopo interno.

  **Comportamento de hoje inalterado, medido linha a linha** nos cinco bancos contra o Gold
  de prod: pevs 1.351.477 · ppm 3.538.360 · pam 2.516.602 · comex 382.959 de 389.647 ·
  comtrade 2.053.708 — idêntico ao predicado anterior. O comex não é vácuo: os 3 códigos
  escondidos filtram 6.688 linhas, e o novo predicado filtra exatamente as mesmas.

### Adicionado

- **Dois testes unitários dbt** (`_gold.yml`, sobre `gold_source_metadata`) que executam o
  SQL de verdade no BigQuery — é lá que a armadilha tinha de ser guardada, porque quem
  decide a resolução de nome é o BigQuery, não a leitura que eu faço dela. Um prova que
  esconder a metade 289 deixa a 291 visível; o outro, que uma linha sem tabela esconde as
  duas. Validados por injeção: remover o rename reprova o primeiro, remover o coringa
  reprova o segundo.
- Macro `bancos_multi_tabela()` — a lista de bancos com duas tabelas SIDRA, do lado dbt,
  com `test_the_multi_table_banco_list_agrees_between_dbt_and_python` guardando a sincronia
  com `serving.curation._BANCOS_MULTI_TABELA`.
- `test_visibility_clause_renames_the_gate_column_to_avoid_the_shadowing_tautology` — a
  condição estrutural no espelho Python, que nenhum teste dbt alcança.

### Corrigido (documentação atrasada em relação aos dados)

- `dim_produto_visibility` **não declarava a coluna `sidra_tabela`** no `_core.yml`, embora
  a view a selecione e o teste de unicidade a referencie — o que bloqueava qualquer fixture
  de teste unitário sobre ela.
- Três afirmações de que o gate está vazio / é um "no-op steady state" (`_core.yml`, o
  cabeçalho da view, e `PLANS/quality_outliers_and_visibility_gate.md` em dois pontos).
  Prod tem 3 códigos comex escondidos, filtrando 6.688 linhas de Gold.

---

## [1.46.4] - 2026-08-30

### Corrigido

- **O guarda do invariante desta migração estava morto, e reportava verde.** O check
  `Shared code across SIDRA tables` do `embrapa doctor` — que pergunta se um código existe
  nas DUAS tabelas SIDRA de um banco — consultava a coluna `origem`, removida do Gold na
  v1.46.1. O BigQuery devolvia `400 Unrecognized name`, o `except Exception` engolia, e o
  doctor imprimia `✓ Shared code across SIDRA tables │ skipped: 400 Unrecognized name`.
  Ficou assim por três versões: o guarda do invariante da própria migração, cegado por ela.
  Num relatório de 27 ✓, um `skipped:` não se lê.

  Três defeitos empilhados, todos corrigidos:

  - **A consulta.** O discriminador deixou de ser um campo por banco (`origem` para o PEVS,
    `measure_kind` para o PPM — prosa nos dois casos) e passou a ser a constante
    `_COLUNA_DISCRIMINADORA = "sidra_tabela"`. A identidade de um produto é
    `(banco, tabela, código)`; um campo por banco tornava representável exatamente o erro
    que a v1.46.x foi corrigir. Como o `try` envolvia o laço inteiro e o PEVS vinha
    primeiro, **as duas metades do check estavam mortas**, não só a dele.
  - **A política de degradação, nos SEIS checks que a usavam.** `_skip_ou_quebra` separa o
    que o `except Exception` confundia: ausência de dado (`NotFound`, `Forbidden`, sem ADC,
    credencial expirada) continua verde com `skipped:`; qualquer outra exceção — consulta
    que não compila, `TypeError`, `KeyError` — vira **vermelho** com `CHECK QUEBRADO` e o
    nome do tipo. Vale também para os checks *advisory*: "advisory" governa o que o check
    faz quando *consegue* julgar.
  - **O teste que devia ter pego.** `test_shared_code_query_groups_by_the_discriminator`
    percorria `_BANCOS_MULTI_TABELA` e afirmava que o SQL continha o discriminador tirado
    *dessa mesma constante* — uma tautologia que passava verde com qualquer nome, inclusive
    um inexistente. A âncora agora é externa ao doctor: o próprio `.sql` do modelo Gold,
    mantido pelo pipeline e não pelo teste, com os comentários removidos antes da busca
    (a palavra `origem` sobrevive na prosa de vários modelos e um grep cru passaria).

- **`IBGE silvicultura variable codes`** nomeava `origem='silvicultura'` na mensagem de
  falha — texto que um operador lê justamente no momento de confusão. Agora diz
  `sidra_tabela='291' (silvicultura)`.

### Adicionado

- **Varredura por AST contra o atalho voltar.** `test_no_check_returns_a_literal_green_from_a_broad_except`
  percorre o módulo inteiro e reprova qualquer `CheckResult(..., True, ...)` devolvido de
  dentro de um `except Exception`. Um check NOVO com o mesmo atalho falha no CI em vez de
  morrer em silêncio. Verde vindo de um `except` **estreito** continua permitido — o check
  `GCS bucket` responde `except NotFound` com um veredito real ("será criado na primeira
  ingestão"), que é julgar, não engolir.
- Seção **"Um ✓ verde do `doctor` que diz `skipped:`"** no runbook de operações,
  explicando as duas cores e por que a distinção existe.

### Notas

- **Achado latente, não corrigido aqui** (registrado na docstring do check e apontado pela
  sua mensagem de falha): a view `dim_produto_visibility` é única em
  `(source, code, sidra_tabela)`, mas o predicado que a consome casa só `source` e `code` —
  nos dois lados, a macro `hidden_code_predicate` e o espelho Python
  `serving/sql.visibility_clause`. Se um dia um código existir nas duas tabelas de um banco,
  esconder uma metade esconderá as duas, sem aviso. Hoje é inofensivo (os códigos são
  disjuntos, medido em 2026-08-30) e o check agora avisa no instante em que deixar de ser.
  Fechar isso exige tratamento por banco — `comex`/`comtrade`/`pam` não têm `sidra_tabela` —
  e é decisão de escopo próprio.

---

## [1.46.3] - 2026-08-30

### Corrigido

- **Os dois últimos gráficos que confundiam as duas metades do PEVS.** A varredura que
  encontrou o defeito nos rankings por UF e por município (v1.46.1) apontou mais dois
  pontos, que ficaram abertos:

  - **Donut "Participação por produto"** (Visão geral, a tela mais visitada) — a legenda
    mostrava `Madeira em tora 57%` e `Madeira em tora 7%`, `Lenha 11%` e `Lenha 2%`. O
    Donut usa índice como chave, então não *fundia* as fatias como o gráfico de barras —
    mas o leitor não tinha como saber qual metade era qual, e "Carvão vegetal" aparecia
    uma vez só porque sua segunda metade caía em "Outros".
  - **Comparativo entre produtos** — a legenda, a tabela de métricas e o nome das séries.
    Alcançável sempre que se escolhem as duas metades do mesmo produto, o que o seletor de
    cesta permite. (A matriz de correlação da mesma tela já mostrava o **código** e por
    isso nunca teve o problema.)

  Faltava a `sidra_tabela` na lista de produtos do *snapshot*. Ela passa a viajar por lá
  seguindo o precedente que já existia no mesmo arquivo — `measure_kind` é selecionada só
  para o PPM —, e as duas telas usam o `labelProductRows` que já existia. O rótulo só
  ganha o sufixo quando o nome se repete no conjunto exibido.

---

## [1.46.2] - 2026-08-30

### Documentação

- **`CLAUDE.md` e `PLANS/silvicultura_source.md` descreviam a `origem` como o eixo que
  separa as duas metades do PEVS** — aposentada em v1.46.1. O CLAUDE.md passa a descrever
  `sidra_tabela` e a regra que a sustenta: a identidade de um produto é
  `(banco, tabela, código)`, então a tabela é uma COLUNA e todo nome humano de uma metade
  é DERIVADO dela, nunca guardado ao lado. O plano da silvicultura ganhou uma nota de
  superação no topo, mantendo o registro histórico intacto — o escopo da ingestão, o modelo
  de linhas e os critérios de aceite continuam valendo.

---

## [1.46.1] - 2026-08-30

Passo 2 de 2. Os consumidores passam a ler a **tabela SIDRA**, e a `origem` sai da Gold.
O passo anterior (v1.46.0) já pôs a coluna no dado, então este deploy não tem janela de
quebra: o que o código novo precisa já está em produção.

### Corrigido

- **Rótulos sobrepostos no gráfico "O que ‹lugar› produz"** (*Perfil do território*, e o
  mesmo gráfico em *Geografia*). Madeira em tora, lenha e carvão vegetal existem nas duas
  tabelas do PEVS com o **mesmo nome** e códigos diferentes (3457/3435, 3456/3434,
  3455/3433). O gráfico usa o nome como categoria do eixo e o Plotly funde categorias
  homônimas numa posição só: aparecia **uma** barra (a maior) com os **dois** rótulos
  impressos por cima um do outro. Em Minas Gerais, "Carvão vegetal" desenhava 115 bi e
  imprimia junto "14 bi" — daí o eixo ir a 121 bi com o rótulo dizendo 14.

  A desambiguação usa a **tabela**, que é o terceiro componente da identidade do produto,
  e só entra quando o nome se repete no conjunto exibido:

  | filtro | rótulos |
  |---|---|
  | Ambas | `Carvão vegetal · silvicultura`, `Carvão vegetal · extração`, `Açaí (fruto)` |
  | Silvicultura | `Carvão vegetal`, `Madeira em tora`, `Lenha` |

  O nome humano de cada tabela vem de **um registro só** (`SIDRA_TABELA_OPTIONS`), para
  não nascer um segundo vocabulário em outro arquivo.

### Alterado

- **`origem` foi aposentada.** O eixo agora é a tabela de ponta a ponta: coluna
  `sidra_tabela` na Gold, predicado `sidra_tabela = @sidra_tabela` no SQL, parâmetro de API
  `sidraTabela` (com allowlist **derivada** do `config.py`, não uma lista fixa), parâmetro
  de URL `tb`, e coluna `tabela_sidra` no CSV. O nome humano ("Extração vegetal (nativa)",
  "Silvicultura (plantada)") continua idêntico na tela — ele passou a ser derivado do id
  em vez de guardado ao lado dele.

- **Links antigos continuam funcionando.** O decodificador aceita o `or=extrativa|silvicultura`
  dos permalinks já compartilhados e o traduz para a tabela, lendo o mesmo registro que
  desenha o filtro — então renomear uma metade lá continua valendo aqui.

---

## [1.46.0] - 2026-08-30

Primeiro de dois passos: a **tabela SIDRA passa a viajar no dado**. Este PR só mexe em
dbt e não muda nenhum consumidor — a `origem` continua existindo e sendo lida como sempre.
A migração dos consumidores vem no passo seguinte.

### Adicionado

- **`sidra_tabela` na Gold e nas marts do PEVS e do PPM.** A identidade de um produto é
  `(banco, tabela, código)` — a mesma chave que o catálogo da curadoria usa desde v1.39.0
  —, mas o id da tabela nunca foi uma coluna: existia como **nome de tabela no Bronze**
  (`sidra_t289_raw`) e, na Gold, virava prosa carimbada na união
  (`select 'extrativa' as origem, …`). Quem exibia não alcançava a identidade.

  O carimbo agora é o **id**, lido das vars do dbt em paridade com o `config.py` (o mesmo
  padrão dos códigos de variável, que o `doctor` valida). No PPM ele entra no Silver, de
  onde `measure_kind` passa a ser **derivada** — ela continua existindo porque responde
  "esta linha tem preço?", que é o que cinco telas perguntam, e não "de onde veio".

### Alterado

- **`origem` virou coluna DERIVADA da tabela**, em vez de um segundo fato guardado ao
  lado. Nada muda para quem a lê: o filtro, o chip, a citação ABNT e o CSV seguem
  idênticos. Ela sai no PR seguinte, junto com a migração dos consumidores.

- **O join do catálogo em `serving_ppm_annual` passou a usar a chave inteira**
  `(source, código, tabela)`. Ele omitia a tabela e o próprio modelo documentava isso com
  um ⚠ como uma **suposição**, presa por `assert_catalog_join_cannot_fan_out.sql` — porque
  o Gold carregava um discriminador semântico e não o id. O teste dizia: *"se ele acender,
  o conserto é dar ao join a tabela"*. Foi o que se fez. No `serving_pam_annual` o
  comentário foi corrigido: ali nunca foi suposição — o PAM é banco de tabela única.

### Notas de operação

⚠ **Este build exige `--full-refresh`.** `silver_ibge_ppm` é incremental com
`on_schema_change='append_new_columns'`: um build normal acrescentaria a coluna mas só
preencheria as linhas NOVAS, deixando o histórico com NULL — e o join novo as descartaria
em silêncio.

---

## [1.45.0] - 2026-08-30

Auditoria completa do projeto (`docs/audits/full_audit_2026-08-30.md`) e a correção dos
quatro achados que ela levantou. Nenhum era **crítico** — os 64 módulos Python são grau A
de manutenibilidade e não há importação circular —, mas os dois primeiros ficam no caminho
de escrita do catálogo, onde uma regra duplicada já se escondeu uma vez.

### Alterado

- **`record_produto_catalog` saiu de complexidade E(38) para C(18).** Era a pior função do
  projeto, e o número não era acadêmico: ela guardava uma cópia literal da regra do
  `sidra_tabela`, e generalizar o validador compartilhado deixou toda escrita PEVS recusada
  com mensagem velha. Foram extraídos `_validate_agrupamento`,
  `_validate_group_registered` e `_preserve_omitted_fields` — este último nomeia a política
  de "preservar o que foi omitido" que a docstring já descrevia como uma regra só. O portão
  que **recusa** ficou de propósito no fluxo principal: uma recusa tem de ser legível onde
  a escrita acontece.

- **`record_group` saiu de D(24) para C(15)**, com `_validate_group_name` e
  `_validate_group_uniqueness`. O plano falava em reusar os predicados do item anterior; na
  inspeção isso estaria errado — um guarda os campos de uma **entrada** do catálogo, o
  outro a identidade do **registro** de grupos. Compartilham só o teto de caracteres, que
  já era a mesma constante.

### Adicionado

- **`tests/test_change_id_readback.py`** — 12 testes sobre as quatro funções que releem uma
  linha pelo `change_id`. São elas que fazem uma escrita repetida **ecoar** em vez de
  duplicar, e a auditoria mostrou que executavam em **zero** testes: todo teste que as
  alcança as substitui por um stub. Um nome de coluna errado no `SELECT` passaria a suíte
  inteira e falharia em produção, no caminho de retry, onde ninguém está olhando.
  `serving/attribute_engineering` foi de **86,93% para 96,08%**; o total do repositório, de
  99,06% para **99,31%**.

### Removido

- **A dimensão "Faixa de valor", de ponta a ponta.** `valueMin`/`valueMax` nunca eram
  escritos — nenhum controle de UI, nenhum deep link —, `VALUE_PRESETS` alimentava só
  `valueShareForRange`, que alimentava só um contador que sempre lia 1,00 dela, e
  `chipFmt.valueRange` formatava um campo que ninguém preenchia. Um laço fechado de código
  morto, do qual só a citação ABNT ainda declararia algo. Saíram junto quatro testes que
  afirmavam que uma constante valia 1,00 — guardavam código morto, não comportamento.

  A dimensão continua **documentada** em `filtersSchema` com `backed: false`, que é onde
  dizer "a fonte tem a coluna, o dashboard não filtra por ela" é honesto em vez de enganoso.

### Corrigido

- **Dois testes que guardavam o layout do arquivo, não a regra.** `test_chave_produto.py`
  procurava trechos do fonte **dentro de `record_produto_catalog`**; a extração acima moveu
  a lógica de casa e eles reprovaram com o comportamento intacto. Passaram a verificar
  comportamento (`_preserve_omitted_fields` devolvendo a tag guardada) e a varrer o módulo
  inteiro em vez de uma função. A varredura de texto também ganhou um instrumento melhor:
  filtrava só linhas iniciadas por `#` e deixava passar um literal dentro de um docstring —
  agora usa `tokenize`, que separa código de prosa de verdade.

---

## [1.44.1] - 2026-08-30

### Corrigido

- **O nome do arquivo CSV passa a trazer o período dos dados.** Saía
  `..._completo.csv` sempre que ninguém tinha mexido no filtro de período, ao lado de um
  chip dizendo "1986–2024". Era coerente ("completo" = sem recorte), mas a janela de
  confirmação passou a mostrar as duas coisas juntas, e juntas elas leem como contradição.
  Agora sai `ibge_pevs_serie_agregada_1986-2024.csv`.

  A fonte do período é a **coluna `ano` do próprio arquivo**, não o filtro: é a única que
  não pode discordar do conteúdo. A diferença aparece quando as duas divergem — filtro
  2005–2021 sobre dados que só cobrem 2020–2021 nomeia o arquivo `2020-2021`, porque
  nomeá-lo `2005-2021` prometeria uma cobertura que o arquivo não entrega. O filtro
  descreve a intenção; o arquivo é o que o pesquisador vai abrir seis meses depois.

  Um ano só não vira `2024-2024`. Um assunto sem coluna `ano` (qualidade) cai no período
  do filtro e, na falta dele, no chip da tela — com o travessão normalizado, que não é
  caractere para nome de arquivo. `completo` fica só para quando não existe fonte nenhuma.

- Removida a classe `util-action-export`, aplicada ao botão e sem regra de CSS
  correspondente — achada na varredura final de classes declaradas × usadas.

---

## [1.44.0] - 2026-08-30

### Adicionado

- **Confirmação antes de baixar o CSV.** O clique em "Exportar CSV" passa a abrir uma
  janela que mostra **o que vai ser baixado** antes de o navegador perguntar onde salvar:
  quantas linhas, quantas colunas e o tamanho do arquivo; o conteúdo em uma frase
  ("Série anual agregada", "Distribuição por município", …); o nome do arquivo; a lista
  exata das colunas — é ela que responde se vem `valor_BRL` ou `valor_USD` —; e o recorte
  e as convenções aplicados.

  A garantia que faz isso valer alguma coisa é estrutural: a janela é montada a partir do
  **mesmo objeto** que o "Baixar" grava. O exportador foi partido em `prepareTableCSV`
  (monta e devolve um descritor, com um `baixar()` que escreve a string **já pronta**) e
  `exportActiveTableCSV` (o caminho direto, sem confirmação, mantido). Se o download
  remontasse o arquivo, a tela poderia descrever uma coisa e gravar outra — exatamente o
  que a confirmação existe para impedir.

  Como efeito colateral, **"não há o que baixar" virou uma resposta em tela**. Antes um
  banco não liberado ou um recorte sem linhas produzia um `console.warn` e um botão que
  não fazia nada — invisível para quem usa. Agora a janela diz o motivo e o que fazer.

### Alterado

- **"Exportar CSV" saiu do meio do trio fixo e foi para o lado dele**, separado por um
  risquinho. O botão é condicional — some nas páginas de informação e nas views sem tabela
  —, então no meio do grupo ele empurrava "Enviar feedback" de lugar a cada troca de tela.
  Como `.util` é alinhado à direita, um item no **início** cresce para a esquerda: medido
  no navegador, "Citar painel", "Compartilhar" e "Enviar feedback" ficam em 1003, 1127 e
  1261 com ou sem o export — **zero deslocamento**. Mesma ordem no menu "⋯" do celular.

- **A lista de chips do recorte mudou-se para `scopeChips.js`** (`activeFilterChips`).
  Ela morava dentro do `FilterTriggerBar`, o que fazia da faixa o único lugar capaz de
  dizer qual é o recorte; a janela do CSV precisa dizer a mesma coisa, e duas cópias da
  regra é como duas superfícies passam a descrever uma seleção só de dois jeitos — a mesma
  razão pela qual `axisScopeChips` já vivia ali.

---

## [1.43.1] - 2026-08-30

### Corrigido

- **"Editar filtros" e "Editar métricas" passam a ter as mesmas dimensões.** A altura já
  era igual — a classe é compartilhada —, mas a largura vinha do texto: 122px contra 138px,
  medidos no navegador. Como os dois ficam no mesmo canto de dois blocos empilhados,
  larguras diferentes os faziam ler como dois controles distintos, quando são o mesmo
  controle de dois blocos. Um `min-width` na classe compartilhada iguala pelo maior, e
  agora eles alinham nos **dois** lados, formando uma coluna. "Recolher" (o mesmo botão no
  estado expandido das convenções) entra junto de propósito: sem isso o botão encolheria ao
  abrir o bloco. "Ver dimensões previstas" é naturalmente maior e não é afetado — vive
  sozinho na barra de preview, nunca lado a lado com os outros.

  O guarda possível em teste não é a medida (o jsdom não aplica CSS), e sim as duas coisas
  de que ela depende: que a regra seja **uma só** — se cada botão ganhar a sua, elas
  divergem em silêncio — e que o **conjunto de rótulos** seja o que foi medido, já que um
  valor em px não sabe o que o texto mede e um rótulo mais longo estouraria o `min-width`
  sem erro nenhum.

---

## [1.43.0] - 2026-08-30

### Alterado

- **As ações de "Filtros ativos" e "Convenções métricas" ficam fixas no canto superior
  direito do bloco.** Antes os chips e o botão eram irmãos numa mesma linha que quebrava,
  então o "Editar filtros" descia junto com o último chip: a posição dele dependia de
  **quantos chips o banco expõe** — dez no IBGE PEVS, quatro no UN COMTRADE — e mudava de
  perspectiva para perspectiva. Agora cada bloco tem duas áreas: informação à esquerda,
  que quebra, e ação à direita, que não. Medido no navegador: com 2, 3 e 6 linhas de
  chips e a faixa indo de 98px a 266px de altura, o botão fica a **17px da borda direita
  e 12px do topo** nos dois blocos. O "Recolher" do estado expandido das convenções ocupa
  o lugar exato do "Editar métricas", então abrir e fechar não move o botão.

- **"Exportar CSV" foi para o topbar, ao lado de "Compartilhar".** Ele era o único botão
  sólido de uma faixa cujo trabalho é *descrever* estado, não agir; e o escopo não batia —
  "Editar filtros" edita o bloco onde vive, enquanto o export é montado de
  `{view, banco, filtros, convenções}`, das quais o recorte é só uma parte. No topbar ele
  fica com "Citar painel" e "Compartilhar", que são a mesma família: os três levam o mesmo
  estado embora — como citação, como link e como arquivo —, e o "Compartilhar" codifica na
  URL exatamente as mesmas quatro entradas. Ganha posição fixa em todo o dashboard e entra
  no menu "⋮" do celular. O texto do "Sobre o dashboard" foi atualizado para dizer onde
  ele está.

### Corrigido

- **O "Exportar CSV" não aparece mais em páginas de informação.** Regressão introduzida
  ao movê-lo: a faixa de filtros só existia em views de dados, o que escondia o botão em
  "Sobre o dashboard", "Glossário" ou "Cadastro de produtos" sem ninguém precisar pensar
  nisso. No topbar, que é sempre visível, o gate passou a ser explícito — e **derivado**
  do `isDataView` já calculado uma vez em `main.jsx`, em vez de uma segunda cópia da regra
  que sairia de sincronia na primeira vez que a primeira mudasse.

---

## [1.42.0] - 2026-08-30

### Adicionado

- **Cada agrupamento agora abre e fecha.** A tela mostrava as 31 tabelas de uma vez —
  234 linhas, 702 `<select>` e 8.190 `<option>` montados no carregamento — quando quem
  chega aqui quer **um** produto. Os cartões nascem recolhidos: o cartão fechado não
  renderiza a tabela, então o custo some junto com a poluição visual, em vez de ficar
  apenas escondido por CSS. Um botão **Expandir/Recolher todos** cobre o caso de quem
  quer a lista inteira. O nome do agrupamento inteiro é o alvo de clique (não só a
  setinha); Renomear e Excluir ficam fora dele, senão recolheriam o cartão junto — é
  por isso que não é um `<details>/<summary>`.

- **Busca por código ou descrição**, no topo da lista. Responde a pergunta "esse produto
  já está cadastrado?" sem obrigar a percorrer 31 agrupamentos. Procura no código, nas
  duas descrições (a da fonte e a anotação do pesquisador), no banco e no agrupamento;
  todos os termos precisam bater, então `arroz 1006` funciona. Dobra acento, caixa e
  pontuação — `castanha do para` acha *Castanha do Pará*, e `castanha-do-pará` também.
  Durante a busca os resultados ficam sempre visíveis (um acerto escondido atrás de um
  toggle é o mesmo que nenhum acerto), e o cabeçalho diz quantos bateram de quantos há
  (`Arroz (5 de 15)`). Uma busca sem resultado **diz** que não achou: "0 produtos"
  responde "não está cadastrado", coisa que uma área em branco não responde.

### Alterado

- **A coluna `Tabela` mostra o código da tabela SIDRA (`289`, `291`, `3939`, `74`), não
  o nome por extenso.** É o identificador que a fonte usa e que aparece na URL do SIDRA,
  e lido junto com a coluna vizinha forma a chave do produto. Passa a usar a mesma fonte,
  cor e tamanho do resto da tabela em vez de um selo colorido: o selo dizia "isto é outra
  coisa", quando é apenas mais um pedaço da identidade. O nome por extenso vira `title`,
  e o seletor do formulário passa a mostrar `289 — Extração vegetal`, para ninguém
  precisar decorar a correspondência.

- **Larguras das colunas refeitas** sobre a medição nova. `Tabela` caiu de 105px para
  62px ao trocar o nome pelo código, e essa folga foi para *Descrição (fonte)*, que subiu
  de 160px para 201px — a única coluna de prosa. As necessidades somam 1024px contra
  1089px disponíveis.

---

## [1.41.1] - 2026-08-30

### Corrigido

- **As 11 colunas do Cadastro cabem, e todos os cartões usam a mesma grade.** Com a
  coluna `Tabela` a mais, faltava largura: o cabeçalho quebrava no meio das palavras
  (`Ingestã/o`), o pill de status virava `OCULT/O` e números partiam em `251.7/77`.
  Cada largura agora é uma necessidade **medida** — a maior string que a coluna precisa
  renderizar numa linha, mais o padding — e não um palpite. O conteúdo real pede 884px;
  o resto era padding, então 20px por coluna viraram 16px (devolve 44px) e a tela do
  Cadastro recupera 40px de recuo lateral do `.content` e do `.card`. Sobra vai toda
  para *Descrição (fonte)*, a única coluna de prosa.

- **A barra de rolagem vertical desalinhava os cartões maiores.** O `max-height: 640px`
  do `.dt-wrap` só disparava nos grupos com muitas linhas, e a barra roubava 15px **deles**:
  7 dos 31 cartões mediam 1074px contra 1089px dos outros. Isso anulava justamente o que o
  `table-layout: fixed` existe para garantir — a mesma grade em todos os cartões — e era a
  razão de `Ingestã/o` e `OCULT/O` quebrarem só ali. Sem o scroll interno, os 31 cartões
  medem 1089px. A página inteira já rolava.

- **Quebra no meio da palavra onde não havia palavra longa.** `overflow-wrap: anywhere`
  estava em todas as células, para a Descrição poder quebrar; era ele que partia número,
  sigla e rótulo. Agora vale só na coluna de prosa. Em 1280px — onde a tabela ainda
  comprime, comportamento que já existia — a quebra no meio da palavra passou de dezenas
  de células a **zero**: o que não tem espaço nem hífen vaza alguns pixels em vez de virar
  duas sílabas.

### Notas de medição

Três instrumentos deram resultado errado antes do repositório estar errado, e a correção
de cada um mudou a conta: `measureText` do canvas **ignora `letter-spacing`** (subestimava
todo piso); um `<select>` foi medido pela opção mais longa do **menu**, que abre em popup
com largura própria, quando só o valor **selecionado** precisa caber; e `scrollWidth` não
enxerga déficit **já absorvido por uma quebra** — devolvia exatamente a largura alocada,
isto é, lia de volta a própria conta. A medição que vale usa uma cópia da tabela sem
larguras impostas. `ccTableWidths.test.js` ganhou a âncora que faltava: uma largura por
`<th>` do cabeçalho, contado no **JSX** — o arquivo que muda quando alguém acrescenta uma
coluna e esquece o CSS.

---

## [1.41.0] - 2026-08-30

### Adicionado

- **Coluna `Tabela` no Cadastro de produtos.** A identidade de um produto é
  `banco + tabela + código`, e um terço dela estava escondido dentro de outro terço — um
  selo dentro da célula do banco. Agora o trio lê da esquerda para a direita em colunas
  próprias. Bancos de uma tabela só mostram travessão: a coluna não some, senão o leitor
  não sabe se aquele banco não tem tabela ou se a tela deixou de mostrar.

  Verificado no navegador: os quatro rótulos renderizam (*Extração vegetal*, *Silvicultura*,
  *Rebanho (efetivo)*, *Produção animal*), **24 linhas com selo e 210 com travessão** —
  soma 234, que é o total do catálogo. No empilhado do celular a coluna vira linha rotulada
  entre o banco e o código.

### Corrigido

- **A coluna nova desalinhou todas as larguras.** Elas são posicionais (`nth-child`), então
  inserir uma desloca as seguintes: "Código" herdou os 16% de "Descrição" e "Exibição" caiu
  para **42px**, com o cabeçalho quebrando em "Ex/ib/iç/ão" e a tabela transbordando 35px
  dentro de um wrapper que **corta** em vez de rolar. Redistribuídas para onze colunas;
  transbordo agora é 4px de arredondamento.
- **A `key` do React era `banco + código`** — sem a tabela, duas metades de um código
  compartilhado colidiriam e o React reusaria a linha errada.
- Duas frases que descreviam a chave com dois campos: a introdução da tela e o verbete
  "Banco" da legenda.

### Verificação

`frontend/src/ui/ccTableWidths.test.js`: os índices `nth-child` têm de ser contíguos de 1 a
N, sem repetir nem furo, e as larguras têm de somar 100%. O jsdom não aplica CSS, então o
que quebrou de fato — o deslocamento — só era visível a olho; o arquivo, porém, é texto, e
as três propriedades pegam qualquer inserção mal feita.

---

## [1.40.2] - 2026-08-30

### Corrigido

- **O `uv.lock` estava em 1.40.0 no `main` com o `pyproject.toml` em 1.40.1.** Os três
  arquivos que já tinham teste de sincronia (`pyproject`, `package.json`,
  `package-lock.json`) foram bumpados; o lock não. Não é cosmético: o lock é o que uma
  instalação reproduzível lê para saber que versão está construindo.

### Adicionado

- **`uv lock --check` como PRIMEIRA linha do `make lint`.** A posição é a regra, não um
  detalhe: qualquer `uv run` abaixo **re-sincroniza** o lock, e aí a divergência some antes
  de ser vista. Foi assim que ela chegou ao `main` sem o CI notar.

  Um teste em pytest **não serve** de guarda aqui, e eu escrevi um antes de descobrir isso:
  o `uv run pytest` cura o arquivo antes de o teste lê-lo, então a asserção nunca falha.
  Foi removido — um teste que não pode falhar é pior que teste nenhum, porque parece
  cobertura.

---

## [1.40.1] - 2026-08-30

### Corrigido

- **A regra da tag SIDRA estava fechada em `if banco == "ppm":`** — as duas metades dela, e
  o `pevs` escapava das duas:
  - **entrada nova sem tag era ACEITA**, caindo na sentinela. Uma sonda HTTP registrou o
    produto `9999999` em produção para provar (removido em seguida);
  - **um update parcial DERRUBAVA a tag.** Este é o pior: os edits inline de agrupamento e
    ciclo na tabela do admin não reenviam a tag, então salvar um deles moveria o produto
    para a sentinela — sumindo das duas metades, sem erro.

  É o padrão *"condicional que nomeia UM banco"*: ela codifica um censo do mundo, e o mundo
  cresceu quando a silvicultura entrou. Passou a derivar de `_BANCOS_MULTI_TABELA`, com o
  vocabulário de tabelas numa função própria (`_tabelas_validas_por_banco`).

### Verificação

Encontrado ao rodar o caminho de ESCRITA do catálogo por **HTTP real** — a camada que eu
mais mexi e menos tinha verificado nesse nível. Depois do conserto:

| sonda | antes | agora |
|---|---|---|
| entrada nova em `pevs` sem tag | **200** (criava na sentinela) | **400** |
| update parcial sem reenviar a tag | derrubaria | **preservada** (`291`) |
| tag de outro banco (`3939` no `pevs`) | 400 | 400 |

O teste do `doctor` que ancora o registro multi-tabela **acusou a mudança de lugar** do
vocabulário — comportamento correto: a âncora foi reapontada para a função nova, que é
âncora melhor por ser dedicada.

---

## [1.40.0] - 2026-08-30

Varredura dos **consumidores** da chave — as camadas que leem as dims e as que apagam dado.

### Adicionado

- **`assert_catalog_join_cannot_fan_out`** (teste dbt). `serving_pam_annual` e
  `serving_ppm_annual` juntam `dim_produto_catalog` por `(source, código)`, **sem a
  tabela** — e desde v1.39.0 a dim pode devolver DUAS linhas para um código presente nas
  duas metades de um banco multi-tabela. O join faria **fan-out e duplicaria os valores do
  fato**, em silêncio.

  O conserto "óbvio" seria escrever o mapeamento `stock↔3939 / flow↔74` no join — uma
  **quarta cópia** de uma decisão que já vive no `.env`, no validador da curadoria e no
  registro do `doctor`. Em vez disso, a suposição que os marts fazem ficou **presa onde é
  usada**: o teste falha alto no dia em que ela deixar de valer, e o comentário no join diz
  o que fazer então.

### Corrigido

- **O plano de purga afirmava "never over-purging" e isso virou condicionalmente falso.**
  O `DELETE` casa por CÓDIGO, não pela chave inteira: um código nas duas metades seria
  purgado por inteiro, levando a metade que NÃO foi marcada como órfã. Não há caso hoje e o
  plano é impresso para revisão humana — então o aviso passou a sair **no próprio plano**,
  onde quem executa lê, e não só no docstring.

### Verificado sem achado

`serving.sql.visibility_clause` e o macro `hidden_code_predicate` casam por `(source,
code)` — consistentes entre si e corretos hoje, já que cada código vive numa metade só. A
imprecisão só apareceria no cenário compartilhado, que `embrapa doctor` → `shared-code`
vigia. `gold_produto_agrupamento` LÊ a dim sem juntar fato, então duas linhas ali seriam o
comportamento correto sob o modelo novo.

---

## [1.39.3] - 2026-08-30

Varredura das camadas restantes da troca de chave — **6 sítios em 3 camadas**, todos
latentes (não há código compartilhado hoje) e todos da mesma forma: identificar um produto
sem a tabela.

### Corrigido

- **Três guardas de idempotência comparavam a chave pela metade** (`(codigo_produto,
  banco, active)` ×2 e `(source, code)`). Um `change_id` reusado entre as DUAS metades de
  um código compartilhado passaria por **replay**, e a segunda edição sumiria — sem erro,
  sem log. Passaram a comparar a chave inteira. No escritor de nível, a resolução da tabela
  subiu para **antes** do guarda, já que ela faz parte do que decide se é replay.
- **As duas chaves de idempotência do frontend** (`_saveKey` e `rm:`) não incluíam a
  tabela: editar as duas metades com os mesmos atributos geraria o **mesmo** change_id.
- **O delete não enviava a tabela.** O backend a resolve quando omitida, mas resolver é
  escolher a última escrita — ambíguo com duas metades. A linha da tela já a tem (é dela
  que sai o selo azul).
- **A mensagem de erro das rotas** ainda chamava `(codigo_produto, banco)` de "a chave do
  catálogo".

### Adicionado

- Guardas em `tests/test_chave_produto.py` para a camada de idempotência, com escopo por
  **conteúdo da tupla** e não por arquivo — o guarda do eixo (aduana × fluxo) fica de fora
  sozinho, porque não fala de produto, e um guarda novo entra na varredura sem ninguém
  lembrar.

---

## [1.39.2] - 2026-08-30

### Corrigido

- **A troca de chave estava incompleta num ponto que a anulava**: os testes de unicidade
  das três dims continuavam em `(codigo_produto, source)` / `(source, code)`, **sem a
  tabela**. Se um código aparecesse nas duas metades de um banco multi-tabela, a curadoria
  agora conseguiria representá-lo — e o build quebraria assim mesmo, que era exatamente a
  situação que a mudança existia para resolver. As três dims passaram a **expor**
  `sidra_tabela` e os três testes a incluí-la.
- **A prosa ficou para trás do modelo** em 4 arquivos: as três dims e a spec
  `PLANS/curadoria_catalogo.md` seguiam declarando o grão antigo horas depois da mudança.

### Verificação

Ao expor a coluna eu **quebrei um alias** e quase publiquei: `codigo_produto as code` virou
`sidra_tabela as code` no `dim_produto_visibility`, o que faria a coluna `code` conter id de
tabela e o gate de visibilidade parar de ocultar. O `dbt build` pegou, e a inspeção depois
confirmou os 3 produtos ocultos com NCM de 8 dígitos em `code`.

### Adicionado

- Guarda de prosa em `tests/test_chave_produto.py`: nenhum doc de grão pode descrever a
  chave sem a tabela. A primeira versão do regex **não pegava a injeção** — o lookahead
  estava depois do parêntese; sem ele o padrão já basta, porque a forma correta tem
  `, sidra_tabela` antes de fechar.

---

## [1.39.1] - 2026-08-29

### Corrigido

- **A troca de chave da v1.39.0 varreu as LEITURAS e deixou CINCO caminhos de escrita para
  trás.** Todos gravavam sem a tabela, então cairiam na sentinela — uma identidade à parte
  que não corresponde a dado nenhum, e nenhum deles daria erro:
  - `remove_produto_catalog` — o tombstone marcaria a sentinela e **a entrada real seguiria
    ativa**, com o delete reportando sucesso;
  - `record_code_industrialization` — a classificação abriria uma **linhagem SCD2 paralela**,
    órfã das versões anteriores do mesmo produto;
  - os três escritores de ciclo de vida (via o funil `_insert_lifecycle_event`) — o evento
    marcaria outro produto.

  Nada corrompeu: as leituras estavam certas e a falha só apareceria na próxima edição de
  curadoria. Os três agora resolvem a tabela pelo catálogo, que é a fonte de verdade da
  identidade (`curation.tabela_do_produto`, aceitando token de banco ou de fonte).

### Adicionado

- **Varredura do lado da ESCRITA** em `tests/test_chave_produto.py`: todo `insert` num log
  de produto tem de nomear `sidra_tabela`, o tombstone tem de preservar a tag guardada, e o
  evento de ciclo de vida tem de levar a tabela que o catálogo resolveu. Ficam de fora, por
  critério de coluna e não de arquivo: a allowlist de editores, o log de agrupamentos (um
  grupo não é produto) e o de aduana × fluxo.

### Verificação

Prova de ponta a ponta em produção: regravar a classificação do `3457` com o **mesmo** nível
(latest-wins, nenhuma decisão muda) gravou `sidra_tabela='291'` — antes teria ido para a
sentinela.

Uma injeção passou verde e o defeito era o teste — **quinta vez no mesmo dia**: ele
procurava o nome `tabela_do_produto` no TEXTO do módulo, e a linha de `import` sobrevivia a
trocar a chamada por `None`. Virou teste de comportamento, sobre o parâmetro que chega ao
BigQuery.

---

## [1.39.0] - 2026-08-29

### Alterado

- **A identidade de um produto na curadoria passou a ser `(banco, tabela, código)`**, nos
  três registros que a assumiam: catálogo, gate de visibilidade e nível de
  industrialização. PEVS e PPM unem duas tabelas SIDRA sob um token de banco só, e com a
  chave antiga um código presente nas duas metades seria um produto só — um agrupamento,
  uma visibilidade e um nível cobrindo ambas, a tag da tela mostrando uma delas
  arbitrariamente, e a ingestão dirigida pelo catálogo perdendo a metade não marcada em
  silêncio.
- **A chave vive em UM lugar por linguagem**: `serving.sql.CHAVE_{CATALOGO,CLASSIFICACAO,
  CICLO_DE_VIDA}` no Python e o macro `chave_produto` no dbt. Eram **16** `partition by`
  redigitados em 5 módulos mais 3 modelos — e uma chave que muda em 15 lugares e fica no
  16º é a forma exata do defeito que este projeto teve três vezes em um único dia.
- **A tag da tabela virou obrigatória** em entrada nova nos dois bancos multi-tabela. Sem
  ela a entrada não cai em nenhuma das metades: cai na sentinela, uma terceira identidade
  que não corresponde a dado nenhum. Bancos de uma tabela (comex, comtrade, pam) não foram
  tocados — para eles a coluna não carrega informação e o `ifnull` a colapsa.

### Migração

`scripts/migrate_catalog_key_add_table.py` (ensaio por padrão). A armadilha, medida antes:
o log é append-only e as linhas anteriores à coluna a têm NULL, então promover a coluna
para dentro da chave transformaria **supersessão em coexistência** — **258** entradas ativas
onde havia **234**, 24 fantasmas.

1. `UPDATE` em **51** linhas históricas, preenchendo com o valor que a própria entrada já
   carrega — completa uma coluna que era NULL *porque não existia quando a linha foi
   escrita*; nenhuma decisão de pesquisador mudou.
2. Coluna adicionada aos logs de nível e ciclo de vida **e às constantes de esquema** —
   senão uma instalação nova criaria a tabela sem ela. Furo que um teste existente pegou.
3. Depois: **234 com qualquer das duas chaves**. Verificado em produção após o build:
   catálogo 234 · `dim_produto_catalog` 234 · `gold_produto_agrupamento` 234 ·
   classificações 308 · `embrapa doctor` verde.

Registrado em `docs/migration_history.md`.

### Adicionado

- `tests/test_chave_produto.py`: varre os **call sites** — nenhum pode redigitar a chave
  antiga, todo `partition by` de log de produto deriva da constante (Python) ou do macro
  (dbt), e os dois lados usam a **mesma** sentinela. Divergir criaria dois produtos onde há
  um, e nada mais no sistema notaria. O log de agrupamentos é excluído por nome: um grupo
  não é um produto e não tem tabela SIDRA.

---

## [1.38.0] - 2026-08-29

### Adicionado

- **`embrapa doctor` → `shared-code`**: avisa se um código passar a existir nas **duas**
  tabelas SIDRA de um banco multi-tabela (PEVS: extração t289 × silvicultura t291; PPM:
  rebanho 3939 × produção animal 74). Hoje não há nenhum — 7 contra 3 no PEVS, 8 contra 6
  no PPM, sem interseção.

  Se aparecer, três coisas acontecem e **só a primeira faz barulho**:

  1. O teste de unicidade do Gold (chave sem o discriminador, severidade `error`) falha, e
     como o prod roda `dbt build` os modelos downstream são pulados — o número errado não
     chega ao dashboard.
  2. A curadoria **não consegue representar** o caso: catálogo, gate de visibilidade e nível
     de industrialização identificam um produto por `(banco, código)` e nenhum dos três
     conhece a tabela. Seriam um agrupamento, uma visibilidade e um nível cobrindo as duas
     metades, e a tag da tela mostraria uma delas, arbitrária.
  3. Com `catalog_authoritative_ingestion` ligado, o resolver filtra por `sidra_tabela` e a
     metade não marcada deixaria de ser buscada **em silêncio**.

  **Por que só o check, e não a correção definitiva.** Corrigir (2) de verdade exige trocar
  a identidade do produto em ~25 pontos de código, 3 dims e 3 logs — sobre o único dado do
  projeto que não se recalcula — para fechar um buraco hoje **inalcançável**, já que (1)
  barra o dado e (3) depende de uma flag desligada. O check transforma "inalcançável" em
  "detectado", com tempo para decidir diante de um caso concreto. Gatilho para reabrir: o
  IBGE publicar um código compartilhado, ou a decisão de ligar a ingestão dirigida.

### Verificação

Quatro injeções. A segunda passou verde e **o defeito era o teste**: ele contava
`len(_BANCOS_MULTI_TABELA)`, derivado da própria constante, então remover um banco mudava
os dois lados da asserção. A âncora passou a ser independente —
`curation._validate_sidra_tabela` mantém a mesma lista por outro motivo, e as duas
divergirem é sempre defeito. Agora acusa nas duas direções.

---

## [1.37.2] - 2026-08-29

### Corrigido

- **A documentação ficou para trás do trabalho de hoje**, em três pontos:
  - `ARCHITECTURE.md` listava **três** modelos Silver do IBGE onde havia quatro — o
    `silver_ibge_silvicultura.sql` entrou hoje e a árvore de pastas não o registrou. Um
    leitor concluiria que o PEVS tem uma metade só. A descrição do
    `gold_pevs_production` passou a dizer que ele é fonte **multi-tabela** (t289 + t291,
    discriminadas por `origem`) e a explicar por que o teste de unicidade **não** inclui
    `origem`: os códigos das duas metades são disjuntos hoje, e se o IBGE reusar um o
    teste falha alto no build seguinte — que é exatamente o sinal desejado.
  - `CLAUDE.md` e `README.md` descreviam o backup como sendo **só do Gold**, desatualizado
    desde v1.36.0.
  - `ARCHITECTURE.md` também não citava `dim_produto_visibility` nem
    `dim_flow_market_scd2`, ambos anteriores a hoje.

### Adicionado

- **`tests/test_architecture_model_coverage.py`**: todo modelo dbt precisa aparecer no
  `ARCHITECTURE.md`. O teste existente (`test_doc_file_references`) prende a direção **para
  frente** — caminho citado tem de existir. O inverso é que escapava: renomear ou remover
  um teste falha alto porque o import quebra, mas **acrescentar** um modelo não falha em
  lugar nenhum; o doc só fica incompleto, em silêncio. As quatro camadas
  (silver/gold/serving/core) estão agora em 100%.

---

## [1.37.1] - 2026-08-29

### Alterado

- **O registro de divergências passou a explicar a classe `ausente no MDIC`.** Ela parece
  lacuna a preencher e não é: a tabela do MDIC cobre o SH da nomenclatura **brasileira**, e
  o COMTRADE é comércio **mundial** numa janela de 25 anos. Medido, os 14 casos se dividem
  em três situações sem conserto do lado do MDIC:

  1. **Aposentado** numa revisão do SH — `440331`/`440335` (madeiras tropicais) só aparecem
     no Gold em **2000–2005**.
  2. **Vigente que o Brasil não usa** — `440714` (Hem-fir, conífera norte-americana) tem
     **703 linhas em 2022–2025** e nenhuma entrada no MDIC.
  3. **Linha de seed sem dado**, que custa uma linha de CSV.

  Sem essa nota, um mantenedor futuro caçaria entradas que não existem. O seed pode ser
  mais largo que os dados; o contrário é que quebra, e disso cuida
  `assert_trade_codes_have_a_description`.

---

## [1.37.0] - 2026-08-29

Auditoria da captura da descrição da fonte, com duas decisões do pesquisador.

### Corrigido

- **A remoção do ordinal da SIDRA podia comer texto informativo.** O padrão era
  `^([^-]+)\\s-\\s` — remove QUALQUER prefixo sem hífen, então um produto chamado
  `"Açaí - fruto"` teria perdido o "Açaí" e aparecido como `"fruto"`. Nenhum valor da SIDRA
  jamais acionou isso (10 distintos, todos ordinais), mas *"ainda não aconteceu"* não é
  garantia. O padrão passou a exigir **dígitos e pontos** (`^[0-9]+(?:\\.[0-9]+)*\\s-\\s`),
  o que torna a perda **impossível por construção**: texto informativo não casa com
  `[0-9.]+`. Demonstrado lado a lado no BigQuery — o padrão antigo transformava
  `"Açaí - fruto"` em `"fruto"`; o novo preserva, e nos ordinais reais os dois coincidem.

  A remoção em si foi **mantida** por decisão do pesquisador: o ordinal é posição no menu
  da SIDRA, não atributo do produto — carvão vegetal é `7.1` na t289 e `1.1` na t291.

### Adicionado

- **Registro de divergências de nomenclatura** (`docs/nomenclatura_divergencias.md`,
  gerado por `make nomenclature-audit`). COMEX e COMTRADE **não trazem descrição nos
  dados**: o arquivo do MDIC tem `CO_NCM` e números, o Bronze do COMTRADE idem. O nome que
  o pesquisador lê é artefato editorial deste repositório. Política decidida: **usar o
  texto pleno da nomenclatura e registrar a divergência**. São **218** divergências
  classificadas em quatro classes — `oficial abreviado` (11), `nosso mais pleno` (140),
  `procedência distinta` (53), `ausente no MDIC` (14).

  Por que não copiar o oficial: `NO_NCM_POR` é campo de **exibição** com limite de
  tamanho, que produz `Outs.painéis` e `n/trab.mecan.d>0.8g/cm3` — e às vezes está
  **factualmente errado**: em `15079019` (o código "outros", acima de 5 litros) a tabela dá
  a descrição do irmão, "menor que 5 litros".
- **Três guardas**: `assert_sidra_prefix_strip_is_lossless` (dbt, prende a propriedade nos
  DADOS — acusa a SIDRA mudar de forma) e dois testes de código que prendem o **padrão** e
  proíbem uma segunda remoção na coluna. A separação veio de uma injeção: o teste dbt
  sozinho passava com o padrão permissivo, porque os 10 valores reais são todos ordinais.

### Auditoria — o que se confirmou intacto

`SIDRA → Bronze` verbatim · `Silver → Gold` sem transformação · `Gold → API` sem
transformação · `API → tela` sem truncamento (todo `.slice` no frontend é de array) ·
exportação CSV verbatim (só escape RFC-4180). Riscos estruturais sem caso hoje:
`any_value(name)` escolheria arbitrariamente se um código tivesse dois nomes (0 em 234).

---

## [1.36.2] - 2026-08-29

### Corrigido

- **36 descrições do COMTRADE liam como fragmento** (`"- Outras, de coníferas"`,
  `"-- De faia (Fagus spp.)"`). Não estavam truncadas: o texto estava íntegro, mas veio da
  nomenclatura **hierárquica** da NCM/SH, onde a linha herda o sentido do título-pai — e os
  `-` / `--` são o marcador de nível, não parte do nome. Todas as 36 eram do **capítulo 44**
  (madeira), o mais recente a entrar no seed; as outras 199 vieram de fonte autocontida, e o
  seed do COMEX nunca teve o problema (0 de 263).

  Substituídas pelo nome oficial autocontido do MDIC (`NCM_SH.csv`, `NO_SH6_POR`), no grão
  exato que o COMTRADE usa. Ex.: `440320` passou de `"- Outras, de coníferas"` para
  **"Madeira de coníferas, em bruto"**.

### Alterado

- **9 das 36 foram COMPOSTAS em vez de substituídas.** A tabela do MDIC abrevia algumas
  linhas para caber no campo (`Outs.painéis`, `n/trab.mecan.d>0.8g/cm3`,
  `recob.placas plástico`), e copiá-las teria **degradado** o rótulo em vez de melhorá-lo.
  Nesses casos o texto foi composto com o título-pai limpo (`SH4 — fragmento`), ficando
  completo sem herdar a abreviação. Os 36 substitutos são todos distintos entre si, e a
  distinção que o fragmento carregava se preserva — `440610` "não impregnados" contra
  `440690` "impregnados", que o seed antes chamava só de `"- Outros"`.
- Nenhum rótulo novo estourou a norma do arquivo: o comprimento máximo segue **366**
  caracteres, o mesmo de antes (mediana 104, p90 206).
- As outras 199 linhas foram deixadas em paz de propósito: 214 diferem do texto oficial,
  mas quase todas por variação cosmética, e reescrevê-las trocaria rótulos que já estão bons.

### Adicionado

- `tests/test_seed_descriptions.py`: **nenhuma** descrição de seed pode começar com `-`
  (fragmento hierárquico) nem conter a marca de abreviação do MDIC (ponto colado em letra
  minúscula). Vale para os dois seeds, com um terceiro teste que guarda o próprio varredor.

---

## [1.36.1] - 2026-08-29

### Corrigido

- **Cinco produtos apareciam sem descrição da fonte ("—") mesmo tendo dados.** O nome vem
  de um seed curado à mão (`comex_ncm` / `comtrade_hs`) por `left join`; os códigos
  `14011000`, `15079010`, `20059100` (NCM-8) e `140110`, `200591` (HS-6) **não estavam
  lá**, então o join devolvia NULL. Dois deles são do capítulo **14** (bambu), que o filtro
  documentado do seed nunca listou — o produto foi ingerido e cadastrado, e a lacuna só
  aparecia para quem lesse a tela de cadastro.

  As descrições novas vieram da **tabela oficial do MDIC** (`NCM.csv`, coluna
  `NO_NCM_POR`), nunca escritas de memória. A fonte foi validada por controle: o código
  `44011000`, já presente no seed, devolve exatamente o texto que lá estava. Para os dois
  HS-6, cada um tem **um único** filho NCM, então o texto oficial do NCM é o do SH6; a
  unidade `kg` vem de `CO_UNID=10` = QUILOGRAMA LÍQUIDO (`NCM_UNIDADE.csv`).
- **Removidas as 4 entradas HS-4 (`4401`/`4402`) do catálogo de COMEX e COMTRADE.** Foram
  criadas em v1.35.x pela reorganização dos agrupamentos de madeira, que adicionou o
  cabeçalho de 4 dígitos sem verificar que os 29 códigos específicos já estavam
  cadastrados **e nos mesmos agrupamentos**. O COMEX indexa por NCM-8 e o COMTRADE por
  HS-6, e o catálogo casa pelo código exato — um código de 4 dígitos nunca encontra dado.
  O check `Catalog → Gold arrival` do `doctor` passou de 4 pendências para zero.

### Adicionado

- **`assert_trade_codes_have_a_description`** (teste dbt): falha quando um código chega ao
  Gold que o seed não sabe nomear. Compara o seed com os **dados**, não com a nomenclatura
  inteira — o seed não precisa cobrir todo o universo NCM/HS, só o que a ingestão de fato
  trouxe. Validado contra produção: acusa exatamente os 5 códigos acima.

**Nota operacional:** o efeito na tela depende de um `dbt build` de produção, que recarrega
os seeds. O build agendado (seg/qui) aplica sem custo extra.

---

## [1.36.0] - 2026-08-29

### Adicionado

- **O backup passou a cobrir `research_inputs` — a única coisa insubstituível do projeto.**
  O Gold é **derivável**: perdê-lo custa um `dbt build`, porque cada linha remonta ao
  Bronze. O `research_inputs` é **autoral** — catálogo de produtos, registro de
  agrupamentos, classificações de industrialização, log de ciclo de vida e as allowlists
  de quem pode editar. Nada disso se recalcula de fonte nenhuma, e era **o único dataset
  sem backup**, enquanto a metade reproduzível tinha um quase diário. São 12 tabelas,
  1310 linhas, ~220 KiB: o custo de cobrir arredonda para zero.
- **`embrapa doctor` → `curation-backup`**, que lê o manifesto do snapshot mais recente e
  **falha** se ele for anterior à cobertura. A chave `curation_table_count` **ausente**
  significa "snapshot anterior à cobertura"; **`0`** significa "coberto, dataset vazio" —
  estados diferentes, e confundi-los é o que chamaria de protegido um snapshot que não
  protege nada.

### Alterado

- O layout do Gold no snapshot segue **byte a byte** o de antes (`run=<id>/<tabela>/`); a
  curadoria entra sob `run=<id>/_curation/`, então qualquer ferramenta de restauração
  escrita contra o formato antigo continua valendo.
- A introspecção da curadoria **não filtra por prefixo** (o Gold filtra): toda tabela desse
  dataset é autoral, e um filtro seria mais uma coisa a manter em sincronia — a lista fixa
  de tabelas Gold, que já escondeu um bug real quando 3 dos 4 modelos sumiram, é o
  precedente.

**Verificado em produção:** snapshot `20260829T182244Z` gravado com 6 tabelas Gold + 12 de
curadoria; o check saiu de FALHA para `12 curation table(s)`.

---

## [1.35.7] - 2026-08-29

### Corrigido

- **As três rotas de comércio (`/flow`, `/partners`, `/monthly`) não parseavam eixo
  nenhum.** Em v1.35.6 os leitores ganharam o recorte por nível e as rotas continuaram
  chamando `_filter_summary()` cru — o seam pronto e nada o alimentando. O sinal foi um
  nível **inválido respondendo 200** em vez de 400: uma rota que não valida é uma rota que
  não parseia. Também não chegavam `flow`, `customs` nem `market`, apesar de o comentário
  no `flow_data` dizer explicitamente que eles *"must narrow the Sankey too"*.
- **`flow` agora recorta o Sankey do COMTRADE** (`export` e `import` devolvem respostas
  distintas) e um valor inválido devolve 400. No COMEX o Sankey **continua fixo em export**
  — isso é por desenho no seam, não um eixo perdido.

### Alterado

- **Os cinco eixos de valor passaram a ser dobrados num lugar só.** A rota `/snapshot` os
  dobrava inline, e *só* ela — que é exatamente como as outras oito ficaram sem. Agora ela
  também deriva de `_with_filter_axes`. No frontend, `activeAxisParams` passou a devolver
  os cinco, `axisKey` **deriva** o fragmento das chaves do próprio objeto (nunca uma lista
  escrita à mão), e o `geoYearly` deixou de tratar `flow` por conta própria.

### Varredura completa dos sete eixos

| eixo | estado |
|---|---|
| `flow` | chega e valida · COMEX fixa `export` por desenho |
| `customs` | chega · a base só tem `C00` (2.053.708 linhas), então não há o que recortar |
| `market` | chega · coluna 100% NULL — o eixo congelado, documentado |
| `reporters` | já chegava · 3 estados (ausente = Brasil, `__all__`, lista) |
| `partners` | já chegava |
| `origem` | corrigido em v1.35.5 |
| `niveis` | v1.35.6 + estas três rotas |

**Duas injeções reprovaram testes MEUS**, não código: nada assertava o *conteúdo* do helper
de rotas (remover `customs` deixava tudo verde), e a varredura do frontend olhava o sítio de
chamada `axisKey(ax)` em vez do que `axisKey` faz (trocar o corpo por `return ax.origem`
passava). Ambos fechados, e a injeção repetida agora acusa.

---

## [1.35.6] - 2026-08-29

### Corrigido

- **O filtro de nível de industrialização tinha o mesmo defeito do `origem`, um eixo ao
  lado.** Também nasceu passado só pelo caminho do snapshot, então o mapa, o cubo
  municipal, os dois rankings de produto e os três leitores de comércio o **ignoravam por
  completo**: o snapshot mostrava 1,3 bi para `commodity_pura` ao lado de um mapa que
  mostrava os 1.063,5 bi inteiros.

  O eixo alcança os leitores por um mecanismo **diferente** do `origem` — o nível mora numa
  dim SCD2 própria e nenhum fato o carrega, então ele se resolve para uma lista de códigos
  em vez de virar predicado SQL. O bloco que fazia isso vivia inline no `snapshot`; virou
  `_apply_levels`, chamado pelos **oito** leitores que honram cesta.

### Alterado

- **Um helper por eixo virou um helper para todos.** `_with_origem` (v1.35.5) virou
  `_with_filter_axes`, que dobra `origem` **e** `niveis` na summary de toda rota; no
  frontend, `activeOrigemParam` virou `activeAxisParams` + `axisKey`, espalhados com
  `...ax`. O próximo eixo entra em **um** lugar em vez de precisar ser lembrado em oito
  sítios de chamada — que é exatamente como estes dois falharam, com um dia de intervalo.

### Verificação

Os dois eixos **compõem** (um recorta coluna, o outro recorta a lista de códigos):

| recorte | valor |
|---|---|
| `origem=silvicultura` | 690.562 |
| `+ niveis=commodity_acondicionada` | 548.906 |
| `+ niveis=manufaturado_industrial` | 141.655 |

548.906 + 141.655 = 690.561 — os dois níveis particionam a metade exatamente. Um nível
inválido devolve **400**. E `origem=silvicultura&niveis=commodity_pura` devolve **zero**,
que é a resposta certa: nenhum dos três produtos de silvicultura é `commodity_pura`
(carvão é `manufaturado_industrial`; lenha e tora são `commodity_acondicionada`).

As duas varreduras de fio passaram a cobrir os dois eixos, cada uma com a asserção que cabe
ao mecanismo do eixo. Uma injeção reprovou um **teste meu** que era fraco demais (checava o
nome do eixo no corpo do helper, não no que ele devolve) — corrigido.

---

## [1.35.5] - 2026-08-29

### Corrigido

- **O filtro `origem` não chegava ao mapa, ao cubo municipal nem aos dois rankings de
  produto.** O eixo nasceu em v1.34.0 e foi passado só pelo caminho do snapshot. Medido
  sobre 2020–2023 antes da correção — totais **idênticos** para `extrativa`, `silvicultura`
  e sem filtro nenhum, onde a separação correta é **372,9 bi × 690,6 bi**. As duas metades
  diferem ~6× em valor, então não era imprecisão: era **um recorte diferente do que o
  usuário pediu, sob o rótulo dele** — o que a regra dura do projeto proíbe.

  Corrigido no fio inteiro: dois builders SQL (`products_by_uf`, `products_by_municipio`)
  e dois leitores do gateway passaram a aceitar `origem`; cinco sítios do seam passaram a
  passá-la; cinco rotas passaram a lê-la por um helper único (`_with_origem`); e os quatro
  produtores do frontend passaram a **enviá-la e a chavear o cache por ela** — enviar sem
  chavear serve a resposta da metade anterior a partir da memória, o que parece idêntico a
  não enviar.

  Verificado pelo HTTP real: `/api/geo-yearly` devolve 1051 linhas sem filtro, 1017 em
  extrativa, 836 em silvicultura, e `origem=plantada` → **400**.

### Adicionado

- **Testes de FIO para o eixo** (`tests/test_origem_wiring.py`,
  `frontend/src/data/producers.origem.wiring.test.js`). Cada leitor já tinha teste do seu
  parâmetro `origem`; ninguém verificava se as **chamadas** o passavam. A varredura lê o
  AST do seam e exige `origem` em toda chamada a leitor PEVS — distinguindo PEVS de COMEX
  pelo `table_key`, porque `fetch_products_by_uf` serve os dois e `serving_comex_annual`
  não tem essa coluna (há teste para o converso também). No frontend, um teste por modo de
  falha: não enviar, e enviar sem chavear.

**Fora de escopo, medido:** o cruzamento entre fontes também não recebe o eixo, mas suas
views declaram `requires: []` — não anunciam filtro nenhum (nem a cesta de produtos), então
ali não há promessa quebrada.

---

## [1.35.4] - 2026-08-29

### Corrigido

- **O PEVS virou um banco de duas tabelas SIDRA e a curadoria continuava assumindo que só o
  PPM era.** Quando a silvicultura (t291) entrou hoje, toda a pilha de catálogo seguiu
  tratando `sidra_tabela` como campo exclusivo do PPM — a validação recusava carimbar uma
  entrada PEVS, o resolver não sabia separar as metades, o `doctor` acusava DRIFT
  permanente e a tela não mostrava nem oferecia a marca.
- **A regra estava escrita duas vezes.** `record_produto_catalog` tinha uma cópia literal
  inline (como otimização "rejeitar cedo, sem BQ") além do validador dedicado. Ao
  generalizar só o validador, **toda escrita PEVS continuou sendo recusada** com a mensagem
  antiga. Agora o portão delega ao mesmo validador em vez de repetir a regra.
- **O `doctor` acusava DRIFT permanente e correto-por-desenho.** Comparava o token `pevs`
  inteiro contra `IBGE_PRODUCT_CODES` (só t289), então os três códigos de silvicultura
  apareciam como divergência para sempre. Agora compara **por tabela**, como o PPM sempre
  fez: `pevs:289 OK(7) · pevs:291 OK(3)`. Um operador que aprende a ignorar o doctor é o
  custo real de um alarme falso fixo.

### Alterado

- **As 10 entradas PEVS do catálogo foram carimbadas** (`scripts/stamp_pevs_sidra_tabela.py`,
  idempotente, ensaio por padrão): t289 nos 7 códigos de extração, t291 nos 3 de
  silvicultura. A tabela de cada código é derivada de `SILVICULTURA_PRODUCT_CODES`, nunca
  redigitada.
- **A silvicultura passou a resolver pelo catálogo**, com escopo `sidra_tabela=291` — o que
  o docstring do pipeline já previa ("até o catálogo aprender a marcar a tabela SIDRA de um
  código"). Um produto que o pesquisador adicionar à metade plantada passa a ser ingerido
  sem edição de `.env`.
- **Uma entrada PEVS sem marca resolve como extração**, em vez de deixar de ser ingerida:
  toda entrada é anterior à coluna, extração é o que "um produto PEVS" significou por toda
  a história e é ~4× a outra metade. O PPM mantém o `=` estrito — lá as duas tabelas não
  compartilham código e adivinhar buscaria a tabela errada.
- **A tela de cadastro** oferece "Metade do PEVS" (Extração vegetal / Silvicultura) e mostra
  o selo na listagem. A marca é **opcional** no PEVS e obrigatória no PPM, derivado de um
  registro por banco em vez de `banco === 'ppm'` espalhado por quatro lugares.

**Por que isso importa.** Com `catalog_authoritative_ingestion` ligado, o pipeline de
**extração** — a metade maior — pediria à t289 os três códigos de silvicultura. A SIDRA
responde com fatia vazia e o pipeline reporta um no-op limpo: a ingestão pararia e nada
diria. O risco estava latente só porque a flag está `off`.

---

## [1.35.3] - 2026-08-29

### Adicionado

- **`embrapa doctor` agora verifica a integridade referencial da curadoria.** As duas
  escritas que um pesquisador faz todo dia apontam para um vocabulário definido em outro
  lugar, e nenhuma das duas conferia o alvo: uma entrada de catálogo nomeia um
  `agrupamento_id`, e uma classificação nomeia um nível de industrialização. O check
  `curation-integrity` cruza cada uma com o seu registro e **falha** (não é advisory:
  nenhuma das duas condições é legítima). Lê só os dois logs pequenos — sem varredura de
  Gold, custo zero. Instalação fria degrada para `skipped`.
- **Paridade da escala de industrialização entre frontend e backend**
  (`tests/test_enrichment_scale_parity.py`). `CUR_LEVELS` e `window.ENRICH_LEVELS` são um
  vocabulário escrito em dois arquivos; nada ligava os dois. Compara **ordem**, não só
  composição — a posição é o ordinal que desenha o gradiente do valor agregado, então uma
  lista reordenada mantém todos os ids e ainda redesenha a análise errada.

### Corrigido

- **A escala de níveis estava declarada três vezes.** `routes._ALLOWED_NIVEIS` era cópia
  literal de `seam_attribute_engineering.CUR_LEVELS`, criada junto com o filtro de nível
  em v1.35.1. Agora é **derivada** (`(*CUR_LEVELS, UNCLASSIFIED_NIVEL)`) — a divergência
  deixa de ser possível em vez de ser vigiada. Sem mudança de comportamento: os mesmos 9
  valores, a sentinela ao fim.

**Por que isso importa.** O defeito de 2026-08-29 — 37 produtos apontando para
agrupamentos que nunca foram criados — não falhou em lugar nenhum: a escrita deu certo, o
log ficou consistente consigo mesmo, e os produtos apenas sumiram de toda visão agrupada,
aparecendo só no título "Sem agrupamento registrado (38)" que um humano leu por acaso. O
escritor passou a recusar isso em v1.35.2; este check fecha o caminho de quem **não passa
pelo escritor** (insert direto, backup restaurado, grupo removido depois). O nível de
industrialização tinha o mesmo buraco uma dimensão ao lado: vocabulário aberto na escrita,
então um nível com typo fica invisível a todo filtro **e** ausente de "sem classificação".
Medido hoje: 308 classificações em 5 níveis, todas válidas — o invariante valia e nada o
sustentava.

---

## [1.35.2] - 2026-08-29

### Corrigido

- **37 produtos apareciam em "Sem agrupamento registrado", e a culpa era da v1.34.4.** Um
  agrupamento é **duas** coisas: uma linha no registro de grupos, e o `agrupamento_id` que
  as entradas do catálogo carregam. A reorganização da madeira escreveu a segunda **sem a
  primeira**, então 37 produtos passaram a apontar para `lenha` e `carvao_vegetal` —
  grupos que nenhuma linha respaldava. Mais um caso pré-existente (`abacaxi`) fecha os 38
  que a tela mostrava.

  A tela estava certa o tempo todo: a palavra **"registrado"** era a distinção inteira, e
  eu a li como sinônimo de "sem agrupamento". Procurei o número em quatro consultas
  diferentes antes de olhar o que ela de fato dizia.

  Os três grupos foram registrados (`scripts/register_missing_agrupamentos.py`). O nome
  importa e não é cosmético: o id é o **slug do nome**, e "Lenha e resíduos lenhosos"
  geraria `lenha_e_residuos_lenhosos`, que não casaria com o id que as entradas já
  carregavam. Os grupos ficaram "Lenha" e "Carvão vegetal", e as 26 entradas foram
  regravadas para o nome bater com o registro.

- **O escritor do catálogo passa a recusar um agrupamento inexistente.** Era o buraco que
  permitiu tudo isso: `record_produto_catalog` validava o código e o ciclo de vida, e
  nada sobre o grupo existir. Uma escrita apontando para o vazio era aceita, a Gold
  materializava o id, e o produto caía fora de toda análise cruzada **sem erro nenhum** —
  visível só para quem estivesse olhando aquela seção da tela.

  Um registro **ausente** continua não bloqueando nada: numa instalação fria não há contra
  o que validar, e recusar tudo impediria cadastrar o primeiro produto. Vazio significa
  "nada a checar", não "tudo inválido".

### Testes

3 casos novos, validados por injeção: remover a guarda derruba um; fazer o registro vazio
recusar tudo derruba nove — o que mostra quanta coisa depende de a instalação fria
continuar funcionando.

---

## [1.35.1] - 2026-08-29

### Corrigido

- **O IBGE PAM ficou sem o filtro de nível de industrialização.** A v1.35.0 gateava o
  filtro por uma **lista de bancos escrita à mão**, e a PAM não estava nela. Não era
  decisão: eu montei a lista a partir de uma consulta cujo resultado **truncei com `tail`**
  — e `ibge_pam` ordena logo antes de `ibge_pevs`, então a linha que o incluiria foi
  exatamente a cortada. A PAM tem 4 dos seus 11 códigos classificados.

  O portão passa a derivar da **capacidade** do banco (`provides` inclui `product`), que
  não tem como ficar desatualizada. Todos os cinco bancos com produtos oferecem o filtro.

- **A busca do banco era indireta e podia responder sobre outro.** `bancoById` cai no
  primeiro banco quando o id é desconhecido — conveniente em quase todo lugar, errado num
  portão, que passaria a responder "sim, tem o filtro" sobre um banco diferente do
  perguntado. Trocada por busca direta no registro.

### Testes

3 casos novos, validados por injeção: voltar à lista fixa sem a PAM, copiar a escala em
vez de lê-la do registro do editor, e remover a opção "sem classificação" — cada um
derruba o seu.

O segundo importa por um motivo próprio: a escala vem de `ENRICH_LEVELS`, que é o
registro **do editor**. Uma cópia aqui poderia divergir do que o editor grava, e o filtro
ofereceria níveis que ninguém consegue atribuir — ou omitiria os que existem.

---

## [1.35.0] - 2026-08-29

O menu de filtros ganhou **Nível de industrialização** — o eixo existia no editor, na
dimensão SCD2 e na view "Valor agregado", mas em lugar nenhum onde se pudesse recortar
um painel por ele.

Isso importava mais do que parecia: foi o argumento que sustentou juntar madeira bruta e
serrada num agrupamento só (v1.34.3). Sem o filtro, a separação que eu prometi não
existia.

### Adicionado

- **Filtro por nível de industrialização** — multi-seleção sobre a escala curada de 8
  níveis, disponível nos quatro bancos que têm códigos classificados. Resolvido no
  servidor: o nível mora numa dimensão própria e não no fato, então o seam traduz níveis →
  códigos e **intersecta com a cesta** — as duas restrições se compõem em vez de uma
  sobrescrever a outra.

  O eixo viaja: chip, referência ABNT (só quando reduz o escopo), coluna no CSV e
  parâmetro `ni` no permalink.

- **"Sem classificação" é opção explícita.** O eixo é curado à mão e por construção nunca
  está completo, então o que ainda não tem nível precisa poder ser **visto**, não sumir de
  todo recorte. Ele não é lido da dimensão — é definido por **ausência** dela, e é por
  isso que o resolvedor recebe o universo de códigos do banco.

  E há uma guarda para o caso de todos os níveis escolhidos não resolverem código nenhum:
  uma cesta vazia seria lida adiante como "sem filtro de produto" e serviria o banco
  inteiro — o oposto do que foi pedido. Um sentinela que não casa com nada mantém a
  resposta honesta.

- **A PEVS foi a 100% de cobertura** (`scripts/classify_pevs_industrialization.py`). Ela
  estava em 50%, e três das cinco lacunas foram criadas pela v1.34.0, que cadastrou os
  produtos da silvicultura sem classificá-los. Cada nível foi herdado de um análogo
  **dentro da PEVS**, não do comércio: o NCM de açaí classificado é purê (SH 2007) e os de
  castanha são descascadas — ambos a jusante do que a PEVS mede.

### Verificação

Contra a Gold de produção, os níveis **particionam** o dado sem vazamento:
`commodity_acondicionada` R$ 30,81 bi + `manufaturado_industrial` R$ 8,93 bi +
`commodity_pura` R$ 1,17 bi = **R$ 40,91 bi**, exatamente o total sem filtro. E
`sem_classificacao` dá zero, como tem de dar agora que a PEVS está inteira.

9 testes novos, validados por injeção — quebrar o sentinela de "sem classificação",
aceitar um nível inválido na rota, tirar o parâmetro da requisição, e ignorar a fonte ao
resolver os códigos, cada um derruba o seu.

Dois deles cobrem o **fio**, não o resolvedor: que um nível escolhido chega aos leitores
como códigos, e que ele **compõe** com a cesta em vez de sobrescrevê-la. Era a lacuna que
o portão de cobertura acusou — o resolvedor estava testado isolado e a integração não,
exatamente o padrão que deixou o eixo `origem` subir quebrado.

**Um dos testes não guardava o que dizia guardar.** Ele afirmava impedir que um código de
outra fonte com os mesmos dígitos vazasse para o resultado — e a injeção que remove a
separação por banco passou. O caso pedia um nível que a outra fonte não tinha, então a
contaminação não tinha como aparecer. Reescrito para pedir exatamente o nível que só
existe na outra fonte: agora a injeção derruba.

---

## [1.34.4] - 2026-08-29

Reorganização dos agrupamentos de madeira **aplicada em produção**, com duas correções
que a própria execução revelou.

### Resultado

| agrupamento | códigos | fontes |
|---|---|---|
| `madeira` | 108 (era 136) | comex · comtrade · pevs |
| `lenha` | 24 | comex · comtrade · pevs |
| `carvao_vegetal` | 9 | comex · comtrade · pevs |

Os agrupamentos degenerados `3433` e `3434` — um membro só, id igual ao código — deixaram
de existir, e os três códigos da silvicultura entraram nos seus grupos. Cada agrupamento
reúne agora extração e plantio das três fontes, e a comparação que nada disso permitia
antes fica disponível:

| | extrativa 2023 | silvicultura 2023 |
|---|---|---|
| madeira | R$ 2,88 bi | R$ 19,4 bi |
| carvão vegetal | R$ 0,41 bi | R$ 7,49 bi |
| lenha | R$ 0,71 bi | R$ 4,26 bi |

### Corrigido no script, durante a execução

- **A fonte da verdade era a Gold, e devia ser o catálogo.** `gold_produto_agrupamento`
  só expõe códigos que **têm dado**, então um produto registrado mas ainda não ingerido é
  invisível ali — e são justamente esses que uma reorganização não pode pular, porque
  nada mais volta a visitá-los. A primeira passada deixou **4 códigos para trás** (dois de
  4401 e dois de 4402, presentes no catálogo e ausentes da Gold). O script passa a ler o
  log de curadoria.

- **As escritas precisam do contexto Flask.** Registrar uma entrada **nova** alcança o
  flask-caching, que é ligado ao app; sem o contexto a escrita morre com
  `'Cache' object has no attribute 'app'`. E o modo de falha é traiçoeiro: só o caminho de
  entrada nova quebra, então uma execução que apenas **atualiza** linhas existentes parece
  ter dado certo enquanto todo produto genuinamente novo falha em silêncio. Foi exatamente
  o que aconteceu na primeira passada — 31 atualizações gravadas, 3 registros perdidos.

---

## [1.34.3] - 2026-08-29

### Corrigido

- **A reorganização da v1.34.2 separava madeira bruta de serrada, e não devia.** Elas são
  o mesmo produto em dois estágios de processamento, e o dashboard **já tem um eixo para
  isso**: Engenharia de Atributos → Nível de industrialização, onde o pesquisador
  classifica cada código e depois filtra. Criar `madeira_em_tora` e `madeira_serrada`
  duplicaria no catálogo um eixo vivo — exatamente o motivo pelo qual extração e
  silvicultura compartilham agrupamento (lá é o eixo `origem` que separa).

  O script passa a produzir **três** agrupamentos, não quatro: `madeira` (bruta + serrada),
  `lenha` e `carvao_vegetal`. E fica muito mais cirúrgico — **34 ações em vez de 141**,
  porque os 105 códigos que já estavam em `madeira` simplesmente ficam onde estão.

  Lenha e carvão continuam separados, e por um motivo diferente: não são estágios de
  processamento da madeira, são produtos distintos que o IBGE conta em separado e que a
  nomenclatura mantém em posições próprias. Carvão nem sequer é medido na mesma unidade
  (toneladas contra m³) — o que torna somá-lo com madeira em tora sem sentido, e não
  apenas grosseiro.

### Uma medição minha estava errada

Ao avaliar se o eixo de industrialização daria conta da separação, respondi que **nenhum**
dos 136 códigos estava classificado. Estava errado: **todos os 136 estão**. A consulta
juntava as duas tabelas por `source`, sem eu notar que elas usam convenções diferentes
(`comex` contra `mdic_comex`) — o join não casava nada e eu li o vazio como ausência de
dado.

Refeita, ela mostra que a classificação já faz precisamente a separação que eu ia
duplicar: 4403 (madeira em bruto) inteiramente como `commodity_acondicionada`, 4407
(serrada) como `commodity_consumivel`/`commodity_pura`.

Nada foi escrito em produção sob o desenho errado — a aplicação do script depende de um
humano, e isso é o que deu tempo de corrigir antes.

---

## [1.34.2] - 2026-08-29

### Adicionado

- **`scripts/reorganize_madeira_agrupamento.py`** — o agrupamento `madeira` acumulava
  **136 códigos** de três bancos, e produtos descorrelacionados dentro dele. Medido, eles
  caem em quatro posições SH4 que a própria nomenclatura aduaneira mantém separadas
  (conferido contra as descrições em `gold_comex_flows`, não de memória):

  | destino | membros | o que é |
  |---|---|---|
  | `madeira_serrada` | 60 | madeira processada (SH 4407) |
  | `madeira_em_tora` | 48 | madeira em bruto (4403) + PEVS tora e pinheiro |
  | `lenha` | 24 | lenha, estilhas, partículas, resíduos (4401) + PEVS lenha |
  | `carvao_vegetal` | 9 | carvão vegetal (4402) + PEVS carvão |

  A reorganização também resolve duas coisas de uma vez: dissolve os agrupamentos
  **degenerados** `3433` e `3434` (um membro só, id igual ao código — carvão e lenha nunca
  tiveram grupo de verdade, nem na extração) e **registra os três códigos da silvicultura**
  (3455/3456/3457), que subiram na v1.34.0 sem agrupamento nenhum e por isso ficavam
  invisíveis às perspectivas multi-fonte.

  Extração e plantio compartilham cada agrupamento por decisão do projeto: o eixo `origem`
  já os separa no menu de filtros, então o catálogo não precisa duplicá-los.

  O script roda em **ensaio por padrão** e escreve no log append-only da Curadoria, onde
  cada edição é uma linha nova com latest-wins — auditável e reversível, nada é apagado.

### Testes

- **Os quatro eixos server-side sem teste de fio ganharam um.** `flow` e `origem` tinham;
  `customs`, `market`, `reporters` e `partners` não. **Não presumi que funcionavam** —
  dirigi a API de produção e os quatro estavam corretos (flow: 5.319 + 139 = 5.458 exato;
  reporters sem parâmetro = `BRA` explícito = 4.982, `__all__` = 56.440). Então isto não
  conserta bug: fecha o buraco que deixou o `origem` subir quebrado com 1031 testes verdes.

  Cada caso prende as duas metades do contrato que nenhuma tela revela — o parâmetro tem
  de ir na **requisição** e entrar na **chave de cache** —, e há um caso extra para o
  sentinela `__all__` do reporter, que é tri-estado: tratá-lo como "sem filtro" devolveria
  o Brasil sob o rótulo "Mundo".

  Escritos como tabela, para o próximo eixo custar uma linha e não uma cópia. Validados por
  injeção nos quatro.

---

## [1.34.1] - 2026-08-29

O eixo `origem` chegava ao rótulo e não ao dado.

### Corrigido

- **Escolher uma metade da PEVS reetiquetava o painel sem mudar um número.** O chip dizia
  "Extração vegetal (nativa)", a citação ABNT declarava a metade, o CSV trazia a coluna —
  e a requisição do snapshot **nunca carregava o parâmetro**. São Paulo continuava com os
  mesmos R$ 5,79 bi sob os três rótulos, quando em extração ele é **R$ 0**.

  É o defeito de sujeito-errado que o eixo existe para impedir, produzido pelo próprio
  eixo. Faltavam três elos: o `dataStore` não tinha `activeOrigem` (nem na **chave de
  cache** — sem isso a store serviria as linhas da metade anterior sob o rótulo novo — nem
  no query string), não havia ponte `setOrigem` vinda do `summary`, e a rota
  `/api/snapshot` não lia o parâmetro. O backend abaixo dela já estava correto: consultado
  direto, `origem=extrativa` sempre devolveu SP = 0.

- A rota ganhou `_origem_or_400`: uma metade inválida agora dá 400 em vez de casar zero
  linhas e desenhar um dashboard vazio que parece "sem dados para esta seleção".

### O que isso ensina

**Os 1031 testes de frontend passavam com a feature quebrada de ponta a ponta.** Cada
unidade estava certa — o resolvedor do chip, o fragmento da citação, a coluna do CSV, o
seam, o SQL — e o fio entre elas não existia. É a mesma lição da v1.33.28, quando apagar a
ligação no `main.jsx` deixou 1012 testes verdes: **testar a unidade não testa o fio.**

O novo caso em `dataStore.test.js` fecha exatamente isso, e prende as duas metades do
contrato que nenhuma tela revela: o parâmetro tem de ir na requisição **e** entrar na chave
de cache. Validado por injeção nas duas. Do lado do servidor, dois casos em
`test_webapi_routes.py` prendem o elo que faltava — o eixo chega ao seam, e `all` fica de
fora do summary para que uma requisição sem recorte siga byte-idêntica à de antes.

Encontrado dirigindo a interface real contra a Gold de produção — não por leitura.

---

## [1.34.0] - 2026-08-29

A PEVS passa a ter as **duas metades**. A pesquisa do IBGE se chama "Produção da Extração
Vegetal **e da** Silvicultura" e o projeto ingeria uma: a extração de floresta nativa
(SIDRA t289). A silvicultura — floresta plantada, t291 — chegou.

Isso começou com um pesquisador perguntando por que São Paulo e Rio de Janeiro não têm
dados. Não tinham porque quase não há extrativismo lá: a produção florestal desses
estados é plantada. A v1.33.32 corrigiu a **descrição** encolhendo a promessa; esta
versão a cumpre.

### Adicionado

- **Ingestão da SIDRA t291** (`embrapa ingest ibge-silvicultura`) — pipeline irmão do da
  PAM, mesmo cliente SIDRA, delta por padrão, raw zone própria (`raw/ibge/silvicultura/`),
  Bronze própria (`sidra_t291_raw`). Entra no lote semanal junto com a extração, porque as
  duas metades são publicadas juntas: uma atrasada em relação à outra deixaria o eixo
  `origem` fora de passo consigo mesmo.

- **A coluna `origem`** em `gold_pevs_production` — `extrativa` | `silvicultura`, nunca
  nula. Dois modelos Silver convergindo numa Gold; sem filtro, os números somam as duas,
  que é o total da própria pesquisa.

- **`origem` como eixo de filtro de primeira classe** — seletor no menu, chip na barra,
  fragmento na referência ABNT, coluna no CSV e parâmetro `or` no permalink. Essa parte
  não é ornamento: a metade plantada vale ~5× a nativa, então um total que as mistura
  **sem dizer** seria o defeito das v1.33.25–32 construído de propósito.

### O que NÃO mudou

Filtrar `origem = extrativa` reproduz a Gold anterior **linha por linha** — 1.075.438
linhas, o mesmo número de antes. O teste de conservação Silver→Gold passou a rodar por
metade, o que o torna duas verificações independentes em vez de uma, e é ele que prende
essa promessa.

### Números

Medidos, não estimados. O modelo do plano previa ≈ 870.000 linhas e a carga trouxe
**869.778**. Gold vai de 1,08 M para 1,35 M linhas.

| | Brasil 2023 | São Paulo 2023 |
|---|---|---|
| extrativa | R$ 5,03 bi | **R$ 0** |
| silvicultura | R$ 31,16 bi | **R$ 4,15 bi** |

São Paulo era o caso que motivou a pergunta e é o que a prova: zero na extração,
R$ 4,15 bi na silvicultura. Conferido contra o SIDRA célula a célula (madeira em tora
R$ 3.651,5 mi · lenha R$ 369,1 mi · carvão R$ 127,9 mi).

Custo: ~R$ 0,20/mês — armazenamento ~R$ 0,11, Cloud Run ~R$ 0,07, e consulta R$ 0 porque
os +10 GB/mês cabem na franquia de 1 TiB.

### Corrigido no caminho

- **Dois critérios de aceite do plano estavam errados** e foram corrigidos com o medido:
  SP 2023 é R$ 4,15 bi (não 4,45) e Brasil R$ 31,16 bi (não 31,7). Ambos os originais
  eram os totais da tabela inteira, incluindo os "outros produtos" (acácia-negra, resina)
  que o escopo exclui. Foi a ingestão que revelou — o critério funcionou justamente por
  apontar para a fonte, e não para a nossa própria saída.

- **O teste da v1.33.32 foi invertido, não remendado.** Ele exigia que a descrição
  dissesse que a silvicultura estava fora; agora exige que ela nomeie as duas metades e o
  eixo. Ele falhou no momento exato em que devia falhar.

- **`assert_pevs_conserved_silver_to_gold`** passou a reconciliar por `origem`;
  **`_check_bronze_tables`** deixou de contar alvos na mão e passou a derivá-los do
  registro; e o doctor ganhou dois probes novos (alcance da t291 e paridade das vars
  142/143 entre `config.py` e `dbt_project.yml`).

### Testes

- **`assert_pevs_silvers_column_identical`** — a união na Gold é **posicional**
  (`select 'x' as origem, * from …` duas vezes). É a forma certa aqui, já que um modelo é
  espelho literal do outro, mas ela falha do pior jeito possível se os dois divergirem:
  uma coluna a mais em um deles desloca todos os campos seguintes, os valores caem na
  coluna errada, **o build continua verde** e os números ficam errados dali em diante.
  O teste compara nome, posição e tipo — os três, porque qualquer um deles basta para
  desalinhar.

1607 Python + 1031 frontend, cobertura do patch 97%. Validados por injeção: trocar os rótulos de `origem` na
união da Gold; retirar o eixo da citação, do CSV e do schema de filtros; deixar a coluna
do CSV vazia; acrescentar uma coluna a uma das Silvers. Um teste novo prende o eixo em **todos** os leitores de produção — um
recorte que chega ao KPI e não ao mapa faria as duas metades da tela discordarem sobre o
que descrevem.

---

## [1.33.32] - 2026-08-28

Um pesquisador reparou que São Paulo e Rio de Janeiro não têm dados no IBGE PEVS e
perguntou se estava certo. **O dado está certo; a descrição do banco é que estava
errada** — e era ela que fazia o vazio parecer defeito.

### O que foi medido

- SP e RJ **têm** linhas na Gold (SP: 39.634, R$ 132,1 mi; RJ: 4.011, R$ 10,5 mi), com os
  7 produtos e 1986–2024. O que zerou foi o **valor recente**: SP tinha 119 municípios
  com produção em 2007 e nenhum desde 2015.
- Confrontado com a fonte: o **próprio SIDRA t289 devolve `-`** para SP em carvão
  vegetal, lenha, madeira em tora e pinheiro brasileiro em 2023. Nosso zero é fiel.
- SP não está ausente da PEVS: tem R$ 5,85 mi em 2023, todos em **palmito e pinhão** —
  produtos fora do recorte de 9 commodities deste projeto.

### Corrigido

- **A descrição do banco prometia a metade que não ingerimos.** A PEVS do IBGE tem duas
  metades: extração vegetal (floresta nativa, tabela SIDRA **289**) e silvicultura
  (floresta plantada, tabela 291). Ingerimos só a primeira. As duas cópias do registro —
  SPA e backend — diziam *"do extrativismo vegetal **e da silvicultura**"* e
  *"recursos florestais, **nativos e plantados**"*, e o hint do filtro de produtos
  repetia. Nada disso é verdade sobre o que o banco contém.

  A diferença não é marginal. Em 2023, no Brasil: a metade que temos vale **R$ 6,2 bi**;
  a que não temos, **R$ 31,7 bi**. Só São Paulo produz **R$ 4,45 bi/ano** de madeira em
  tora, lenha e carvão — exatamente os produtos que rastreamos — mas de floresta
  plantada. O Gold inteiro de SP, 39 anos, é R$ 132 mi.

  O **nome** da pesquisa continua como é ("Produção da Extração Vegetal e da
  Silvicultura" é nome próprio, e a citação ABNT precisa dele). O que mudou foi a
  descrição de cobertura, que agora diz qual metade está aqui, qual ficou de fora, e
  usa São Paulo como o exemplo que explica o vazio — porque é exatamente onde o leitor
  tropeça.

### Testes

Um arquivo novo prende a afirmação ao mecanismo que a decide, `IBGE_TABLE_ID`: enquanto
ele for 289, nenhuma das duas cópias pode descrever a silvicultura como incluída — e
ambas **precisam** dizer que ela está fora, para que uma reescrita futura que largue a
ressalva falhe aqui em vez de falhar num pesquisador. O bare "silvicultura" não é
proibido: ele está no nome da pesquisa, que fica.

4 casos, validados por injeção — reintroduzir a promessa em cada cópia derruba a sua;
apagar a ressalva derruba outra; devolver o hint antigo derruba a quarta.

---

## [1.33.31] - 2026-08-28

O check de heartbeat — construído na v1.31.0 para responder *"o gatilho disparou?"* —
tinha o mesmo defeito que passei a semana varrendo, e não podia ver o caso mais provável
hoje.

### Corrigido

- **`Ingest heartbeat` dizia `every scheduled ingest ran` listando UMA fonte.** A linha
  nomeava o todo sobre o subconjunto que reportou: sete fontes têm gatilho, uma tinha
  registro, e as outras seis eram silenciosamente descartadas do cálculo *e* da frase.
  É exatamente o padrão das v1.33.25/27/28 — um rótulo que nomeia mais do que o número
  mede — desta vez no código que existe para detectar silêncio.

- **A isenção de "nunca reportou" nunca expirava.** O docstring dizia, de propósito, que
  uma fonte ausente da tabela não é acusada, "porque a tabela só começa a encher depois
  que isto entrar no ar". Razoável no dia 1 — mas sem prazo, o que ela cria é um ponto
  cego permanente: **"o gatilho nasceu quebrado e jamais disparou uma vez" ficou
  indistinguível de "ainda não chegou a hora", para sempre.**

  E esse é precisamente o estado de hoje: `embrapa-ingest-all-weekly`, que substituiu o
  disparo noturno em 2026-08-28, tem `LAST_ATTEMPT` **vazio** — nunca executou, e só
  dispara às segundas. Se tiver nascido malconfigurado, a ingestão para em silêncio e o
  guarda-chuva que escrevi para exatamente isso responderia "todas rodaram".

  A isenção passa a valer só enquanto significa alguma coisa: até a **própria tabela de
  heartbeat** ter existido mais tempo que a janela daquela fonte. Antes disso, silêncio
  não diz nada (a tabela nasce vazia, e gritar no dia 1 é como um check vira ignorado);
  depois, silêncio é o sinal mais alto que existe. A referência é a data de criação da
  tabela — o mecanismo, não um palpite.

- **"Parou de rodar" e "nunca rodou" deixam de virar uma palavra só.** São diagnósticos
  diferentes e consertos diferentes: um manda olhar as execuções do Job, o outro manda
  olhar como o scheduler foi criado.

A frase de sucesso passa a prestar contas de todas as fontes — as que rodaram, com a
idade, e as que ainda não têm primeiro registro mas seguem dentro da janela.

### Testes

Três casos novos (1578 no total), validados por injeção: voltar a isentar quem nunca
reportou derruba os dois casos novos; voltar a dizer "every" sobre o subconjunto, 1;
fundir "parou" e "nunca" numa palavra só, 1.

Um teste existente mudou de premissa e foi reescrito em vez de remendado: ele afirmava
que uma fonte nunca observada é **ignorada**. Ela não é mais — é nomeada. Ignorá-la era
metade do defeito.

---

## [1.33.30] - 2026-08-28

### Testes

- **O flake do `ViewCadastroProdutos` passa a dizer o que viu.** O teste
  "shows the existing manual descrição pre-filled…" falhou duas vezes — no CI, num PR
  só de documentação, e uma vez na suíte completa local — e passa em todo o resto.

  **Não foi possível reproduzi-lo.** Cada hipótese foi descartada por medição, não por
  opinião: estouro de prazo do `waitFor` (todas as esperas do arquivo passam com
  `timeout: 1` — nada ali precisa de relógio, então o modo de falha não é "tarde");
  chamadas de `fetch` atravessando a fronteira entre testes (instrumentado no
  `afterEach`: nenhuma); dependência de ordem (`--sequence.shuffle`, 3×); o modo
  `--coverage` que o CI usa e que eu não estava usando (3×); CPU saturada com 24
  processos de carga, com o arquivo sozinho e com a suíte inteira; e uma closure
  obsoleta no `onBlur` — construída de propósito, disparando `change` e `blur` dentro
  do mesmo `act` sem re-render entre eles, e o POST sai correto assim mesmo.

  Sem mecanismo identificado, inventar um conserto seria fingir diagnóstico. O que
  sobra com valor real é a próxima falha não custar outra hora: `Timed out in waitFor`
  não distingue "a linha não chegou" de "o campo veio vazio" de "o POST saiu para a
  URL errada", e essa distinção **é** o diagnóstico. As duas esperas do campo passam a
  reportar, no erro, o estado da tela: quantas linhas a tabela tinha, se o campo
  existia, seu valor, se estava desabilitado, e a lista de chamadas de API feitas até
  ali.

  Validado por injeção — remover a nota salva do fixture acusa
  `"O campo … nunca chegou com a nota salva" · campoValor: ""`; fazer o blur não salvar
  acusa `"O blur não disparou o salvamento" · campoValor: "Nota atualizada"`, que já
  separa "a digitação falhou" de "o salvamento falhou". Uma terceira injeção (campo
  desabilitado) **não** derrubou o teste — o `fireEvent.change` do jsdom ignora o
  `disabled` —, então a asserção que eu havia escrito para guardá-la foi removida em vez
  de ficar no arquivo sem provar nada.

---

## [1.33.29] - 2026-08-28

Dois fechamentos da varredura da v1.33.28 — a mesma classe no **eixo comércio**, e a
parte que ficou faltando pela régua que eu mesmo escrevi.

### Corrigido

- **A citação ABNT ignorava o eixo comércio.** A lista de escopo da referência tinha
  quatro itens: produtos, território, qualidade, faixa de valor. Para um banco de
  comércio o recorte é definido por **fluxo, regime, mercado, reporter e parceiro**, e
  nenhum dos cinco entrava. Um painel COMTRADE **Brasil → China** saía citado como
  `Produtos: Todos (89). Território: Não se aplica.` — ao lado de um permalink com
  `rp=BRA&pt=CHN`. A prosa contradizia o próprio link, agora por omissão.

  Agora sai `Reporter: Brasil. Parceiro: China.` Segue a regra que a lista já aplicava
  a qualidade e faixa de valor: declara o que **define ou restringe**, cala sobre o que
  está em "todos".

  Os cinco resolvedores viviam inline no `FilterTriggerBar`, então só o chip conseguia
  nomeá-los. Foram extraídos para `scopeChips.js` — o chip e a citação leem o **mesmo**
  resolvedor, pelo mesmo motivo que o `filterSummary.js` existe.

- **"Território: Não se aplica" era uma afirmação, e ela errava nos dois sentidos.**
  Num banco sem geografia virava ruído ao lado de um par de países; num banco ainda
  carregando transformava um estado transitório em fato sobre o banco (o COMEX, que
  tem geografia, era citado assim durante o carregamento). O chip passa a publicar a
  própria bandeira de aplicabilidade junto com o texto, e a referência cala quando a
  dimensão não se aplica — ou ainda não se sabe.

- **O recorte sub-UF agora aparece onde o número está.** A v1.33.28 o levou ao chip, à
  citação e ao CSV — todos fora do corpo da página. Pela régua registrada ali, isso não
  bastava: um leitor olhando o mapa lê o mapa. O seam passa a expor o recorte nomeado, e
  ele aparece em duas superfícies novas — uma nota acima dos cartões territoriais
  (Visão geral, Geografia, Concentração, num único componente para as três não
  divergirem) e uma terceira linha no popup do mapa de UF, que é onde o número de **um**
  estado é lido sozinho.

### Testes

12 casos novos (1025 no total). Validados por injeção: citação voltar a ignorar o
comércio derruba 3; declarar também o que não restringe, 2; voltar a afirmar território
sempre, 1; parceiro completo contando como recorte, 1; seam parar de expor o recorte, 1;
popup parar de exibi-lo, 1.

Três harnesses passaram a importar o módulo real em vez de stub — o resolvedor de
comércio, o `chipFmt` e o `RecorteNote` —, porque um stub ali deixaria o teste e o
produto concordando por acidente.

Conferido no navegador contra o BigQuery de produção: COMTRADE Brasil→China cita
`Reporter: Brasil. Parceiro: China.` sem território fantasma; COMEX com fluxo restrito
cita `Fluxo: Exportação. Território: Brasil · 27 UFs.`; PEVS com o Marajó ativo mostra a
nota nas três views e nenhuma sem recorte.

---

## [1.33.28] - 2026-08-28

Varredura atrás da classe de defeito da v1.33.27 — **um agregado que leva o nome do
todo mas é calculado sobre um subconjunto filtrado**. Encontrado um caso, mais grave
que o original porque sai do produto.

### Corrigido

- **Um recorte sub-UF ficava invisível fora da Geografia.** As quatro facetas agregadas
  (mesorregião, microrregião, região intermediária, região imediata) estreitam os dados
  **sem tirar nenhuma UF da seleção** — então toda contagem que os resumos de filtro
  recebem continua no total, e eles respondiam com o país inteiro. Filtrando a
  mesorregião do **Marajó** (16 municípios do Pará), o chip do cabeçalho anunciava
  `Brasil · 27 UFs` enquanto o mapa pintava `PA = 655 mi` — sendo que o Pará inteiro
  naquele ano é R$ 2,91 bi. A palavra "Marajó" não aparecia em lugar nenhum da tela.

- **A citação ABNT repetia isso.** A referência de "consulta detalhada" — a que se
  propõe a descrever o recorte exato, e cujo comentário no código diz explicitamente que
  ela deve *"never over-claim a filtered panel as if it were the full dataset"* — saía
  como `UFs: Brasil · 27 UFs`, **ao lado de um permalink que carregava `me=1502`**. A
  referência contradizia o próprio link. Um pesquisador publicaria um método falso.

  Agora sai `Território: Marajó (PA)`. O prefixo mudou de "UFs" para "Território"
  porque uma mesorregião não é uma UF — consertar o valor e deixar o rótulo errado
  seria só mudar o defeito de lugar.

- **O CSV não levava o recorte.** Um arquivo baixado sai do produto para sempre: não
  tem chip, nem permalink, nem trilha ao lado. A tabela de distribuição geográfica
  trazia `PA` com o valor do Marajó e nada mais. Passa a carregar a coluna
  `recorte_geografico`, irmã da `escopo_produto` que já viajava junto — e ela diz
  `sem recorte sub-UF` por extenso quando não há, porque célula vazia é ambígua.

### Sobre a causa

A regra já existia e estava certa: `geoDrill.subUfLabel` (v1.33.1) descreve o recorte
*"never wider than it is"*, e o FilterMenu já tinha um `subUfNarrowing` alimentando um
selo "recorte ativo" para que recolher o painel *"never hides an active narrowing
silently"*. A regra foi aplicada à trilha territorial e ao selo, e **nunca propagada às
duas superfícies que saem da tela** — o chip e a citação. As três chamadas de
`geoChipText`/`geoHeaderText` simplesmente nunca mencionavam as facetas.

### Testes

15 casos novos. Validados por injeção: tirar a guarda do chip derruba 2; a da linha do
menu, 2; omitir a UF no recorte, 2; inventar uma UF para código órfão, 1; tirar a coluna
do CSV, 7; deixá-la vazia, 3.

Um deles precisou de instrumento novo. Apagar a ligação no `main.jsx` — exatamente onde
o defeito morava — deixava **os 1012 testes verdes**: as funções puras estavam travadas,
o fio que as alimenta não. `filterSummary.wiring.test.js` varre o código e exige que
toda chamada passe o recorte; ele pega tanto a remoção no `main.jsx` quanto em uma das
duas do FilterMenu.

Conferido no navegador contra o BigQuery de produção: sem filtro → `Brasil · 27 UFs`;
duas UFs → `1 nação · 2 UFs`; mesorregião → `Marajó (PA)`, com a citação concordando
com o próprio permalink.

---

## [1.33.27] - 2026-08-28

O cartão "Soma por região" nomeava uma região inteira sobre um número que era de um
estado só — e entregava esse número como uma barra sozinha, que não informa nada.

### Corrigido

- **"Norte" sobre o valor do Pará.** `regionData` soma o `ufData` **já filtrado** mas
  mantinha o rótulo da região inteira. Filtrando um estado, o cartão escrevia "Norte"
  sobre um número que era do Pará — enquanto "Maiores estados produtores", **na mesma
  tela**, chamava aquele mesmo número de "Pará". Dois nomes, um número, e nada dizendo
  ao pesquisador qual era o sujeito. É o defeito da v1.33.25 (nome de UF sobre valor de
  região) um grão acima.

  Somar só o que está filtrado continua certo — é a regra de nunca exibir dado fora do
  filtro. O que faltava era **declarar a parcialidade**: cada linha de região passa a
  carregar quantas UFs somou, quantas somaria sem o filtro de estado, e quais são. O
  denominador sai do **mesmo caminho de dados** (mesmo ano, mesma cesta, mesmo recorte
  sub-UF) com só o filtro de UF suspenso, então "1 de 7" significa exatamente "o que
  apareceria se você limpasse o filtro" — nunca uma constante geográfica, que marcaria
  como parcial uma região cujas UFs faltantes simplesmente não existem no banco.

- **Uma barra sozinha não é um gráfico.** Comprimento de barra só significa algo contra
  outras barras; com uma só ela preenche a área por definição e o único dado real fica
  no eixo. Com uma região o cartão passa a mostrar o valor por extenso
  (`R$ 2,91 bi`, moeda como prefixo; `30 mil t`, unidade física como sufixo) com a
  composição embaixo. Com duas ou mais, as barras voltam — aí elas comparam de verdade —
  e cada região parcial leva a marca no próprio rótulo.

### Testes

10 casos novos, todos validados por injeção: desenhar a barra sozinha de novo derruba 4;
nunca marcar parcialidade, 1; tirar a marca das barras, 2; trocar o denominador do banco
por uma constante geográfica, 3; embaralhar a ordem das UFs (que faria a lista truncada
mentir), 1. O stub de `RegionBars` descartava as props — a mesma cegueira dos popups de
ontem — e agora as captura.

Conferido no navegador contra o BigQuery de produção: um estado → `R$ 2,91 bi` ·
`parcial · 1 de 7 UFs com dados em 2024 · Pará`; três estados em duas regiões → barras
com "Norte (parcial)" e "Sudeste (parcial)"; sem filtro → nada marcado.

---

## [1.33.26] - 2026-08-28

Varredura atrás de defeitos equivalentes ao da v1.33.25 — rótulo nomeando um sujeito
diferente do que o número mede. **Nenhum outro encontrado**; a mesma cegueira de teste que
o permitiu, sim.

### Verificado, sem achados

- **`regionUfRows` tem um único consumidor**, o mapa já corrigido. Os demais
  `{ ...x, [valueKey]: ... }` do projeto são escala de unidade — mesmo sujeito, não
  mistura de grão.
- **Mapa de calor**: o ramo de região agrega UFs *em* regiões e rotula pela região; o ramo
  de UF usa a série da própria UF. O comentário do ramo municipal já nomeava este perigo
  ("never the plain UF grid — the exact 'same vector at the wrong grain' problem").
- **Exportação CSV**: no modo região troca a **fonte** (`regionData`), não só o rótulo —
  exatamente o que o mapa deveria ter feito.
- **Mapa municipal** e **BrazilTileMap**: identidade e valor do mesmo sujeito.

### Testes

- **O popup do mapa municipal não tinha nenhuma asserção sobre o que escreve** — o stub
  descartava o HTML, igual ao do mapa do Brasil antes da v1.33.25. Era a mesma ausência que
  deixou o outro defeito viver semanas. O fixture passa a capturar o texto, e três casos o
  prendem: o popup nomeia o município do próprio polígono e mostra o valor **dele**; a
  invariante varrida garante que nenhum município exibe o nome de outro; e um município sem
  linha diz "sem produção registrada" em vez de um traço mudo com número atribuído.

  Validados por injeção: fazer o popup ler a linha errada acusa
  `Abel Figueiredo: mostra Abaetetuba`; trocar a mensagem por "—" derruba o terceiro.

---

## [1.33.25] - 2026-08-28

### Corrigido

- **No mapa em território Brasil, o hover nomeava o ESTADO ao lado do valor da REGIÃO.**
  Reportado com captura: sobre o Amazonas lia-se `AM · Amazonas · 3,8 bi R$`, quando
  3,8 bi é o Norte inteiro. O Amazonas sozinho são **354 mi** — o rótulo atribuía ao
  estado **10×** o que ele produz.

  A causa está no desenho, e ele é deliberado: macrorregião não tem geometria vendorizada,
  então cada UF é pintada com o total da **sua região** e os cinco blocos aparecem sobre a
  malha que já existe. Só que a linha continuava carregando a identidade da **UF** —
  `{ ...u, [valueKey]: reg[valueKey] }` — e o popup lia `name` da UF com `value` da região.

  Agora quem monta a linha declara **o que ela representa** (`displayCode`/`displayName`),
  e o popup obedece; sem essa declaração o polígono é o próprio sujeito e a identidade da
  UF continua correta. Verificado no navegador nos dois modos: Brasil mostra
  `N · Norte · 3,8 bi`, e dentro do Norte mostra `AM · Amazonas · 354 mi`.

### Testes

- **O popup não era testável**: o `FakeMap` do teste descartava os handlers de camada, então
  nada guardava o texto do hover — que é justamente onde a identidade aparece. O fixture
  passa a registrar handlers por `evento:camada` e a capturar o HTML do popup.
- Invariante: **nenhuma linha com identidade declarada pode exibir o nome do polígono**,
  varrida sobre as cinco regiões com uma UF de cada. Mais os dois casos diretos (região
  nomeia a região; UF sem declaração nomeia a UF). Validada por injeção — repor a leitura
  antiga faz a varredura acusar `AM · Amazonas`.

---

## [1.33.24] - 2026-08-28

### Documentação

Varredura dos arquivos que descreviam a infraestrutura mudada hoje. **Nove arquivos** ainda
diziam "nightly" ou citavam configurações que deixaram de existir.

- **`.env.example` não tinha três configurações novas** — `BQ_HEARTBEAT_TABLE`,
  `HEARTBEAT_SLACK_DAYS` e `SOURCE_FRESHNESS_ANNUAL_SLACK_YEARS`. Quem copiasse o exemplo
  para montar um `.env` não saberia que existem. Acrescentadas com o porquê de cada padrão.
- **`docs/adding_a_data_source.md`** mostrava o molde do `IngestSpec` **sem** `cadence_days`.
  Uma fonte nova herdaria 7 em silêncio e o check de batimento usaria a janela errada. O
  molde agora inclui o campo, com a nota de que ele e o cron do script de agendamento são
  presos por teste — então se alteram juntos.
- **`deploy/ingestion/README.md`** chamava o gatilho de nightly em quatro pontos, não listava
  o `schedule_currency.sh` e descrevia o `schedule_pam.sh` como "manual scheduler" (é
  mensal). Ganhou também o parágrafo que faltava: o alerta vê rodada que **falha**, e quem
  cobre a rodada verde-sem-dado são os dois checks do `doctor`.
- **`ARCHITECTURE.md`**, **`CLAUDE.md`**, **`README.md`**, **`docs/comtrade_world_backfill.md`**
  e a **skill `ingest-data`** descreviam o lote como noturno. Corrigidos — a menção que
  sobrou no `ARCHITECTURE.md` é histórica e explícita ("nightly until 2026-08-28").
### Corrigido

- **Teste instável no `ViewCadastroProdutos`.** Dois casos esperavam a **tabela** aparecer
  (`.dt-table`) e em seguida liam o `value` de um **input** — que é populado um tick depois.
  Passa sempre localmente e falhou sob carga no CI. As esperas passam a ser gatilhadas no
  próprio campo que o teste afirma, que é estritamente mais preciso do que esperar o
  contêiner. **Não provado por injeção**: a corrida não reproduz fora da carga do CI, então
  a correção vem do mecanismo, não de uma falha reproduzida.

### Documentação (continuação)

- **`docs/operations_runbook.md` descrevia duas configurações que eu mesmo removi**
  (`HEARTBEAT_DAILY_SLACK_DAYS` / `HEARTBEAT_MONTHLY_SLACK_DAYS`), substituídas na v1.33.20
  por `cadence_days` + `HEARTBEAT_SLACK_DAYS`. Eu escrevi aquele trecho na v1.33.19 e o
  deixei vencer quatro PRs depois, no mesmo dia — exatamente o modo de falha que passei o
  dia documentando.

---

## [1.33.23] - 2026-08-28

### Documentação

- **Medido: 70–83% do Bronze é peso morto**, e é isso que os modelos incrementais varrem.
  Com a chave natural de cada modelo: `bronze_ibge.sidra_t289_raw` tem **82,8%** de linhas
  superadas (21,1M contra 4,4M vivas) e `bronze_pam.sidra_t5457_raw`, **69,9%** (39,1M
  contra 16,9M). O Bronze é append-only por desenho e o `reconcile` mensal re-ingere a
  história inteira, então as cópias se acumulam — e o `qualify` do Silver descarta ~5 de
  cada 6 linhas que leu.

  Podar as superadas cortaria a varredura desses modelos ~5× **sem tocar no contrato do
  `>=`** documentado na v1.33.22 — alavanca maior e mais segura que apertar o limite.
  Registrado, não feito: é operação com backup antes e aval humano (o Bronze é o pouso
  consultável; a raw zone no GCS guarda a cópia de proveniência), e rende ~US$ 0,16/mês.

### Levantamento de custos — nada a fazer

Medido hoje, o projeto inteiro custa da ordem de **US$ 1/mês**:

| item | medido | custo/mês |
|---|---|---|
| BigQuery consulta | ~157 GB | **zero** — 15% da cota grátis de 1 TiB |
| BigQuery armazenamento | 22,45 GB | ~US$ 0,25 (10 GB grátis) |
| GCS | 7 GB, ciclo de vida completo até Delete em 365d | centavos |
| Artifact Registry | 40 MB, 8 versões — não acumula | ~zero |
| Cloud Run Service | `min-instances=0`, escala a zero | por uso |
| Cloud Run Job | execuções curtas (câmbio: 10,6s) | por uso |
| Cloud Scheduler | 7 gatilhos (3 grátis) | ~US$ 0,40 |

A maior linha identificável é o **Cloud Scheduler**, com US$ 0,40. A regra de
escala-a-zero do projeto já tinha feito o trabalho: não há infraestrutura de custo fixo, e
o resto é proporcional ao uso e minúsculo.

---

## [1.33.22] - 2026-08-28

### Documentação

- **Os dois modelos incrementais mais caros não são incrementais na prática — e o
  comentário deles afirmava o contrário.** `silver_ibge_pevs` dizia que o re-scan do limite
  é *"bounded: only the year(s) tied at the max timestamp re-run, **not the full
  history**"*. Medido em 2026-08-28: `affected_years` devolve **os 39 anos (1986–2024) em
  todo build**, e os bytes faturados são **planos** — 3,22 GB/build por 13 dias seguidos,
  depois 3,88 GB/build por mais 9. Isso é a assinatura de reconstrução completa, não de
  build incremental. `silver_ibge_pam` tem o mesmo padrão (~3,1 GB/build).

  A causa: o limite é `ingestion_timestamp >= max(Silver)`, e o lote que está **em cima**
  do limite continua qualificando até chegar algo mais novo. Duas coisas tornam esse lote
  grande e duradouro aqui — o `reconcile` mensal re-ingere a história inteira por desenho,
  e o próprio PEVS só escreve em Bronze ~2 dias por mês. Um lote de história inteira fica
  semanas no limite, e todo build no intervalo o refaz.

  **Não corrigido, de propósito.** O `>=` é o que impede um append de mesmo segundo de ser
  pulado para sempre; apertá-lo exige um argumento de corretude diferente, não um operador
  diferente — uma comparação por ano entre Bronze e Silver (máximo de `ingestion_timestamp`
  **e** contagem de linhas, para o caso de mesmo segundo seguir coberto) resolveria. Não
  vale o risco hoje: o projeto está em ~15% da cota grátis de 1 TiB/mês do BigQuery, então
  isso custa **zero**. Os dois modelos são ~36% dos bytes do build e cairiam para perto de
  nada — é o primeiro alvo se a conta um dia sair do gratuito.

  Nenhuma linha de SQL executável mudou: só os cabeçalhos, agora com a medição.

### Nota sobre a análise que gerou isto

A pergunta era "e se o build for a cada 15 dias?". A resposta medida foi **não**: os três
cenários (diário 52%, 2×/semana 15%, quinzenal 4%) cabem na cota grátis, então a economia é
**zero em dinheiro** — e o custo seria real, porque PAM e PPM pousam nos dias 2 e 3 e
esperariam 14 e 13 dias para aparecer, justamente as fontes que carregam a publicação anual
do IBGE.

Ao investigar a alternativa, minha primeira hipótese (falta de poda de partição na consulta
de descoberta) estava **errada**: medida, ela custa 380 MB e cairia para 61 MB — ~2% do
build, não 36%. O tamanho do prêmio que eu estimara estava certo; o mecanismo, não.

---

## [1.33.21] - 2026-08-28

### Corrigido

- **A mudança de cadência da v1.33.20 teria feito o `dbt source freshness` avisar todo
  dia.** `bronze_ibge.sidra_raw` (PEVS) e `bronze_bcb.inflation_raw` carregavam
  `warn_after: 2d / error_after: 7d` com o comentário "Nightly delta ingest" — correto até
  o lote virar semanal. A partir daí 2 dias tripariam em quase todo dia saudável, e 7 dias
  errariam pouco antes de cada rodada normal. Passam a **10d / 17d** (uma rodada perdida
  avisa, duas erram).

  `bronze_bcb.currency_raw` **fica em 2d/7d**: é a única fonte que segue diária, e 2 dias
  cobrem um fim de semana. `bronze_comex` já estava em 30/60 por desenho próprio (o ETag
  faz o `ingestion_timestamp` rastrear **dado**, não pipeline) e não foi tocado.

  Pego antes de disparar: o workflow roda às 08:00 BRT e a mudança foi à noite.

- **Comentários diziam que PAM, PPM e COMTRADE são atualizados "MANUALMENTE".** Não são —
  têm gatilho mensal próprio, ativo e disparando (verificado hoje). Os comentários
  precederam esses gatilhos. Corrigidos, e agora apontam que **saúde de gatilho é o check
  de batimento do `doctor`**, não a janela de frescor — que por isso pode seguir warn-only.

### Testes

- **`tests/test_source_freshness_matches_cadence.py`**: a janela de frescor de cada fonte
  tem de caber na cadência com que o agendador realmente dispara — `warn_after` maior que a
  cadência, e `error_after`, **quando existe**, maior que um ciclo inteiro perdido.

  O `error_after` é opcional **de propósito**, e minha primeira versão do teste exigia-o,
  reprovando PAM/PPM/COMTRADE. Fui ler: o warn-only ali é decisão registrada. Ajustei a
  regra ao desenho, não o desenho à regra. COMEX e COMTRADE ficam isentos da comparação com
  cadência, com o motivo escrito. Validado por injeção (repor 2d/7d no PEVS acusa).

---

## [1.33.20] - 2026-08-28

Reorganização das cadências, guiada por medição — e não pela intuição de que "diário é
caro". A intuição estava certa no diagnóstico e errada no alvo.

### Alterado

- **O build do dbt passa de diário para 2×/semana (seg e qui).** É aqui que está o
  dinheiro: medido em 7 dias parados, `sa-dbt-build-ci` faturou **121,3 GB** contra
  **1,3 GB** de toda a ingestão — **98,9% do custo**. E a maior parte disso reconstruía
  entradas idênticas, porque as fontes não-câmbio avançam mensal ou anualmente e o câmbio
  entra no Gold como **média anual** (`val_yearfx_* = val_raw / brl_per_usd_avg`), de modo
  que um dia a mais de PTAX mal move o número exibido. Duas vezes por semana e não uma
  porque os gatilhos mensais caem em **dias fixos do mês** (PAM 2, PPM 3, COMTRADE 15),
  que caem em qualquer dia da semana: com seg+qui, dado fora do ciclo espera no máximo
  3–4 dias; com segunda apenas, esperaria 6.
- **O lote de ingestão passa de diário para semanal** (`embrapa-ingest-all-weekly`,
  segunda 05:00 BRT), e **o câmbio ganha gatilho diário próprio**
  (`embrapa-ingest-all-currency-daily`, `make ingest-job-currency-schedule`). Medido em 30
  dias de sondagem diária, o avanço real da referência: câmbio **22×** (dias úteis),
  inflação **2×**, COMEX escreveu em 3 dias, PEVS em 2. Ou seja: três das quatro fontes do
  lote eram sondadas ~15× mais do que publicam.

  A economia dessa parte é ~1% — ingestão nunca foi o custo. O motivo é parar de pedir a
  quatro APIs dado que três delas só publicam mensal ou anualmente.

  O agendador `-nightly` foi **pausado**, não removido: apagar agendador é bloqueado para
  o agente por hook do projeto. Removê-lo de vez é um passo humano.

- **`IngestSpec` ganha `cadence_days`.** A janela do check de batimento era derivada de
  `in_all` — "no lote ⇒ diário" — o que deixou de ser verdade no instante em que o lote
  virou semanal, e teria feito o check acusar PEVS, inflação e COMEX toda semana. Agora
  cada fonte declara a sua cadência (câmbio 1, lote 7, mensais 31) e o `doctor` soma
  `HEARTBEAT_SLACK_DAYS` (padrão 3), substituindo as duas folgas anteriores por uma.

### Testes

- **`tests/test_ingest_cadence_matches_schedulers.py`**: a `cadence_days` declarada tem de
  bater com o cron do script que cria o gatilho — parseando `deploy/ingestion/schedule*.sh`.
  Uma fonte pode ter **mais de um** gatilho (o câmbio tem o próprio diário **e** anda no
  lote semanal), então o esperado é o **menor** intervalo: tomar o do lote deixaria o
  câmbio ficar 7 dias no escuro antes de alguém reclamar. Validado por injeção. Mais uma
  invariante de que toda fonte é coberta por algum agendador.

### Verificado em produção

O gatilho novo de câmbio foi disparado e conferido: **330 linhas** em `bcb_cambio` e
**zero** em inflação e COMEX — escopo correto. E ele produziu o **primeiro batimento real**
(`bcb-currency · ok · 10,6s`), provando a feature da v1.33.19 ponta a ponta em prod.

---

## [1.33.19] - 2026-08-28

### Adicionado

- **Batimento de ingestão — o ponto cego fecha.** Toda rodada de ingestão passa a gravar
  uma linha em `research_inputs.ingestion_heartbeat` (fonte, timestamp, desfecho, duração)
  **tenha ou não tido o que ingerir**. Com isso os três estados finalmente se separam:

  | o que se vê | o que significa |
  |---|---|
  | nenhuma linha na janela da fonte | o **gatilho** não disparou |
  | linha `ok`, dado inalterado | rodou e a fonte não tinha nada — o silêncio saudável |
  | linha `failed` | rodou e quebrou (o alerta também dispara) |

  Nem o alerta nem o Bronze respondiam isso: o alerta vê execução que **falha**, e o delta
  **não escreve nada** quando não há dado novo — então "sem linhas novas" é tão comum no
  caso saudável quanto no quebrado.

  O check **Ingest heartbeat** do `embrapa doctor` lê essa trilha, com janela vinda de
  `cli.INGESTS`: fonte do lote noturno tem `HEARTBEAT_DAILY_SLACK_DAYS` (padrão 2), as
  mensais têm `HEARTBEAT_MONTHLY_SLACK_DAYS` (padrão 35). Fonte que **nunca** reportou não
  é acusada — a tabela só enche daqui para frente.

  A gravação **nunca** pode derrotar uma ingestão: `record()` engole todo erro com aviso.
  Um monitor capaz de derrubar o que monitora é pior que monitor nenhum — e há teste
  fixando exatamente isso.

### Corrigido

- **A suíte de testes escrevia batimentos em PRODUÇÃO.** `test_cli.py` exercita os comandos
  de ingestão, que agora passam pelo envelope novo e chegavam a `record()` — que, com a
  credencial de quem desenvolve presente, inseria de verdade em `research_inputs`. Uma
  rodada completa deixou **121 linhas** lá, e o `doctor` passou a reportar "every scheduled
  ingest ran" com base na própria suíte.

  Fechado com uma fixture `autouse` no `conftest.py` que neutraliza o cliente BigQuery do
  módulo. Ela troca `_bq_client`, **não** `record` — assim a lógica de `record` continua
  rodando e testável (os testes dele injetam o próprio cliente). Verificado: 121 linhas
  antes, 121 depois de uma suíte completa. A suíte também caiu de **163s para 27s**, o que
  confirma que o custo eram idas reais ao BigQuery.

  As 121 linhas de artefato precisam ser removidas por um humano — `DELETE` em BigQuery é
  deliberadamente bloqueado para o agente (ver `docs/operations_runbook.md`).

### Documentação

- O runbook § "Is a source still arriving?" ganha a tabela dos três estados, as janelas, a
  garantia de não-derrubar-a-ingestão e a consulta para ver a trilha crua.

---

## [1.33.18] - 2026-08-28

### Adicionado

- **`embrapa doctor` passa a checar o frescor de cada fonte.** O alerta de ingestão dispara
  em execução **falha**; uma rodada mensal que roda verde e não ingere nada é
  indistinguível de "a fonte ainda não publicou" — e para as fontes anuais esse estado
  quieto é normal ~11 meses por ano, então um travamento real podia ficar sem ser notado.

  O check lê `gold_source_metadata` (uma consulta pequena, e estende sozinho quando uma
  fonte é acrescentada lá) e compara `year_end` com o que a `cadence` daquela linha implica:
  `annual` precisa de ≥ `ano_atual − SOURCE_FRESHNESS_ANNUAL_SLACK_YEARS` (padrão **2** — um
  ano inteiro de folga além da defasagem de ~1 ano que essas fontes já têm, de modo a só
  acusar depois que uma janela de publicação passou **sem** o ano novo chegar); `monthly`
  precisa de ≥ `ano_atual − 1` (janeiro ainda carrega dezembro). **Avisa, nunca falha.**

  **O que ele deliberadamente NÃO faz**, registrado no código e no runbook: distinguir fonte
  quieta saudável de fonte travada **entre** janelas de publicação — o dado é idêntico nos
  dois casos. Ele pega o travamento na janela, não antes. Para saber se o gatilho disparou,
  o sinal é a execução do Job, não o BigQuery.

  Contra prod hoje: `ibge_pam=2024 · ibge_pevs=2024 · ibge_ppm=2024 · mdic_comex=2026 ·
  un_comtrade=2025`, todas correntes.

### Testes

- 6 casos cobrindo o piso dependente de cadência (uma anual atrasada acusa e a saudável ao
  lado não é nomeada; uma mensal um ano atrás acusa onde a anual passa), `year_end` nulo,
  tabela vazia e falha de consulta. Validados por injeção: remover a dependência de cadência
  quebra 1 teste; suprimir o aviso quebra 2. `test_run_all_executes_every_probe` — que fixa
  a lista ordenada de checks — foi atualizado em vez de afrouxado.

---

## [1.33.17] - 2026-08-28

### Corrigido

- **Comentário em `cli.py` dizia que o PAM deveria ganhar cadência mensal "later … once
  validated". Ele já tem, há meses.** `embrapa-ingest-all-pam-monthly` (cron `0 4 2 * *`) e
  `embrapa-ingest-all-ppm-monthly` (`0 4 3 * *`) estão **ENABLED** no Cloud Scheduler e
  disparam — verificado em 2026-08-28 pelas execuções extras do Job nos dias 2 e 3 de
  agosto às 07:06 e 07:04 UTC, além da diária das 08:0x, e pela ingestão de PPM em Bronze
  datada de 2026-08-03.

  O comentário, somado à nota de exclusão do lote noturno (corrigida na v1.33.16), fazia
  parecer que estar fora do `ingest all` era estar **sem** cadência — duas coisas
  diferentes. Reescrito com o nome do agendamento, o cron e o alvo de `make` que o cria.

### Verificado, sem achados

A cadência mensal é funcional, não só agendada: `pam_delta_overlap_years` /
`ppm_delta_overlap_years` são 1 (cada rodada refaz de `último_ano_bronze − 1`, absorvendo
revisões) e `pam_end_year` / `ppm_end_year` usam `default_factory=_current_year` — flutuam
à frente do último ano publicado e não estão pinados no `.env`. Logo, quando o IBGE
publicar 2025, a próxima rodada mensal o captura. O `pam_pipeline` inclusive documenta o
caso confusível (SIDRA vazio ⇒ pular, não acumular vazios).

---

## [1.33.16] - 2026-08-28

Auditoria do `CLAUDE.md` — a doc carregada em toda sessão, e a que acabou de se provar
errada em três pontos numa frase (v1.33.15). Um achado novo.

### Corrigido

- **`make ingest-all` não atualiza PAM nem PPM, e o `CLAUDE.md` nomeava só o COMTRADE como
  exclusão.** O lote roda **quatro** fontes (IBGE PEVS + BCB inflação + BCB câmbio + COMEX)
  e exclui **três**: `cli.INGESTS` marca `in_all=False` para `ibge-pam` e `ibge-ppm`
  (anuais, ~1 ano de defasagem de publicação, cadência mensal própria) além do `comtrade`
  (key-gated + quota-gated). Quem rodasse o alvo para "atualizar tudo" deixaria **dois dos
  seis bancos** parados sem perceber. A enumeração `ingest {ibge|bcb-*|all}` também
  omitia metade dos comandos; agora lista todos.

### Testes

- **`tests/test_claude_md_ingest_batch.py`**: toda fonte com `in_all=False` em
  `cli.INGESTS` tem de estar nomeada na nota de exclusão do `CLAUDE.md`.

  A primeira versão do teste **passou com o defeito reintroduzido** — o regex pegava um
  bloco largo, e a linha logo abaixo enumera todos os nomes de ingest, satisfazendo a
  checagem mesmo sem a nota. Estreitado para ler apenas as linhas de comentário que seguem
  `make ingest-all`, e revalidado: agora acusa `['comtrade', 'ibge-pam', 'ibge-ppm']`.

### Verificado, sem achados

Tudo o mais do `CLAUDE.md` que é checável confere: os 4 vars de qualidade
(`quality_price_k`=100, `quality_outlier_k`=4.0, `quality_min_obs`=100,
`quality_value_floor`=100000) e `enable_quality_outliers: true`; a taxonomia de flags (os
2 níveis reservados `INFERRED_*` de fato com zero linhas em prod); `silver_ibge_pevs`
incremental `insert_overwrite` por `reference_year` e `silver_bcb_*` como `table`; os três
registries (`cli.INGESTS`, `doctor.SOURCE_CHECKS`, `doctor.BRONZE_TARGETS`); o entrypoint
gunicorn e o extra `webapi` sem dash/plotly; e todos os caminhos citados.

---

## [1.33.15] - 2026-08-28

### Corrigido

- **`CLAUDE.md` e `ARCHITECTURE.md` diziam que a Engenharia de Atributos inteira está
  congelada e escondida da UI. Só um dos seus dois eixos está.** Correção apontada pelo
  usuário e confirmada no código e em prod:

  | eixo | estado real |
  |---|---|
  | **Nível de industrialização** (por código) | **NO AR** — editor na barra lateral, view *Valor agregado* `status: 'live'`, `serving.dim_code_industrialization_scd2` com **303 classificações em 5 níveis** em prod |
  | **Tipo de mercado** (regime × fluxo) | **CONGELADO** — entrada de UI comentada, `curated_market_nature` deliberadamente não mapeada, `serving_comtrade_annual.market_nature` com **0 valores distintos** |

  Três afirmações erradas na mesma frase: o escopo ("hidden from the UI" — o editor de
  industrialização está visível), o gate (`enable_curation` "default false" — é **`true`**
  em `dbt_project.yml:122`) e a receita de revival (`--vars 'enable_curation: true'` — já
  ligado; o que falta para o tipo de mercado é **dado**, não configuração: a base
  totals-only `customsCode=C00` não traz o detalhe de procedimento aduaneiro).

  O comentário do `AppShell.jsx` sempre escopou certo ("the **'Tipo de Mercado'** matrix is
  hidden"), e a memória do projeto também. Quem generalizava era a documentação de topo —
  e na v1.33.13 **eu propaguei essa generalização** para o banner que acrescentei em
  `PLANS/comtrade_flows_regimes_market.md`, citando o `CLAUDE.md` como autoridade. Banner
  reescrito junto.

---

## [1.33.14] - 2026-08-28

### Corrigido

- **A "Exportação mundial" declarava dois anos de cobertura; tem vinte e seis — e isso
  encolhia a janela do compositor de cruzamento.** `world_exp` estava fixada em
  `years: [2022, 2023]`, um literal do tempo em que o backfill all-reporters estava
  adiado. Ele foi concluído, e o literal sobreviveu.

  Não era só rótulo: `crossCommonWindow` (producers.js) calcula a janela comparável como a
  **interseção** dos `years` das métricas selecionadas — `Math.max` dos inícios,
  `Math.min` dos fins. Escolher "Exportação mundial" no compositor colapsava a comparação
  para **2022–2023**, com qualquer outra série, sobre 26 anos de dado real.

  Medido no mart que a métrica lê (`serving_comtrade_annual`, `flow='export'`): total
  mundial presente em **todos os 26 anos**, de US$ 71,7 bi (2000) a US$ 339,3 bi (2022),
  sobre 89–166 reporters por ano. Passa a `[2000, 2025]`, alinhada às métricas irmãs.

  A invariante de v1.33.9 **não pegaria isto**: ela proíbe métrica reivindicando dado mais
  ANTIGO que a cobertura do banco. Aqui o erro foi reivindicar **menos** — e para "menos"
  não existe piso configurado contra o qual comparar, porque uma métrica pode
  legitimamente cobrir só parte do período do banco. Fica registrado como limite conhecido
  em vez de virar uma regra frágil.

  Encontrado ao conferir uma anotação interna minha que dizia "world_exp só 2022–2023, NÃO
  alargue até o backfill all-reporters" — a mesma afirmação vencida que estava no
  `CLAUDE.md`, no runbook e no `bancos.js`, corrigida nas v1.33.7 / v1.33.11 e agora aqui.

---

## [1.33.13] - 2026-08-28

Auditoria de conteúdo dos 42 arquivos de documentação (a varredura anterior, v1.33.12,
foi de *referências*; esta é do que os textos **afirmam**). Cinco achados.

### Corrigido

- **`frontend/src/ui/README.md` dizia que o diretório está "intentionally out of ESLint
  scope" — e mandava conferir no `eslint.config.js`, que diz o contrário.** O config lista
  `src/ui/**/*.{js,jsx}` explicitamente, `npm run lint` é
  `eslint src/data src/charts src/ui`, e o ESLint analisa **106 arquivos** ali. O próprio
  config registra que a isenção "lapsed once it became maintained prod code, and the gap
  was hiding real dead-code + hook-deps findings" — o README preservou justamente o
  racional que caducou, junto com o "avoid restyling it" que vinha colado nele.
- **`PLANS/comtrade_flows_regimes_market.md` não declarava estado.** Abre com "**Objetivo.**
  Habilitar…" e nada indica que a feature está **congelada** — o `CLAUDE.md` é explícito
  ("do NOT treat it as activatable") e dois dos três objetivos estão bloqueados por dado
  (o detalhe de procedimento aduaneiro não existe na base desde o redesenho totals-only).
  Ganhou banner de estado com o motivo.
- **6 das 8 auditorias em `docs/audits/` não tinham marcador de histórico.** São relatórios
  datados sobre versões muito anteriores (v1.5.2, v1.6.0, PRs específicos); sem marcador,
  os achados listados leem como pendências abertas. Foi o risco que corri ao começar esta
  auditoria. Padronizadas com o banner que uma delas já usava.
- **`PLANS/geo_subregions.md`, marcado DONE, ainda dizia que o município está "currently
  gated (`topMunis` [])".** Ele é populado a partir do cubo, ranqueado e nomeado pela malha
  (teste `GEO-1`); o `[]` que sobrou no código é o fallback de snapshot vazio.
- **`scripts/README.md` se declara "the index" e não listava `refresh_ibge_municipio_geojson.py`**
  — o script que vendoriza as malhas municipais sem as quais o mapa não desce abaixo da UF.
  Indexado. Na mesma passada: a célula "quando usar" do `test_setup.py` mandava rodar o
  setup "via `setup.sh`/`setup.ps1`", scripts que a coluna ao lado, na mesma linha, lista
  como **substituídos** e que não existem.

### Testes

- **`tests/test_doc_status_markers.py`**: toda auditoria em `docs/audits/` e todo plano em
  `PLANS/` têm de declarar seu estado nas 10 primeiras linhas. A regra aceita o vocabulário
  que o repositório já usa (HISTÓRICO · SUPERSEDED · STATUS · CONGELADO · DONE · COMPLETE ·
  IMPLEMENTED) em vez de exigir uma palavra: dois planos lideram com um banner SUPERSEDED e
  põem o Status logo abaixo, o que lê **melhor**, não pior. Validado por injeção nos dois
  casos.

### Verificado, sem achados

- **Piso de cobertura**: `CONTRIBUTING.md` (98%) bate com o `Makefile` (`--cov-fail-under=98`);
  o "99%" citado em `docs/testing.md` é a explicação de por que **não** é 99. Real hoje:
  99,10% sobre 6.877 statements — o "~6.8k" da doc confere.
- **`docs/frontend_data_contract.md` §3.6** cobre os três endpoints sub-UF, incluindo o
  `products-by-municipio` de v1.29.0.
- **`scripts/README.md`** agora fecha nos dois sentidos: nenhum script sem entrada, nenhuma
  entrada sem arquivo.

---

## [1.33.12] - 2026-08-28

Varredura mecânica das docs: todo caminho de arquivo, alvo de `make` e comando da CLI
citado em `*.md`, `docs/`, `PLANS/` e `.claude/skills/` conferido contra o que existe.

### Corrigido

- **A skill `lint-and-test` mandava rodar cinco testes que não existem.** Os arquivos
  ganharam o prefixo `test_webapi_` em algum momento e a lista ficou para trás:
  `test_seam.py`, `test_serializers.py`, `test_format.py`, `test_registries.py` e
  `test_cache_resilience.py`. Quem seguisse a skill — pessoa ou agente — recebia
  "file not found" cinco vezes. Corrigidos para os nomes reais, mais os dois
  `test_cov_*` que não constavam.
- **A mesma skill afirmava "the suite has ~31 files"; são 63.** Trocado por `make test` e
  `ls tests/test_*.py`, que é a única contagem que não apodrece.

### Testes

- **`tests/test_doc_file_references.py`**: todo caminho `tests/test_*.py` citado numa doc
  ou skill tem de existir, e todo glob citado (`tests/test_comex_*.py`) tem de casar com
  algo. Validado por injeção nos dois casos. `CHANGELOG.md` fica de fora de propósito:
  ele registra o que era verdade em cada versão, então um caminho depois renomeado está
  **correto** ali.

  Caminhos de teste são o subconjunto que vale prender automaticamente — são inequívocos,
  ao contrário de um termo de glossário ou do `column:` de um filtro, onde tentar adivinhar
  pelo formato da string gera falso-positivo (foi o que quase me fez "corrigir"
  `valor_producao` na v1.33.9).

### Verificado, sem achados

- **312 caminhos de arquivo** citados nas docs: os demais sem correspondência são
  referências históricas ou exemplos deliberados — o `ARCHITECTURE.md` cita `docs/auth.md`
  e `scripts/check_dashboard_size.py` numa lista do que foi **deletado**, o `PLANS/README.md`
  dá exemplos de nomenclatura, o `README.md` diz que o Roadmap no Drive **substitui**
  `ROADMAP.md`/`TODO.md`, e `profiles.yml` é criado pelo usuário em `~/.dbt/`.
- **Todo `embrapa <comando>`** citado em qualquer doc resolve num comando real (13 comandos).
- **Todo `make <alvo>`** citado em bloco de código resolve num alvo real (40 alvos).

---

## [1.33.11] - 2026-08-28

### Documentação

- **O backfill mundial do COMTRADE está concluído, mas a documentação ainda o descrevia
  como a lacuna pendente do projeto.** Medido no Gold: os **26 anos** (2000–2025) estão em
  todos os reporters, entre **90 e 174 por ano**; **nenhum** ano é só-Brasil. A seção
  "Current state" do runbook, medida em 2026-06-17, listava `1989–2021, 2024–2025` como
  só-Brasil e dizia que faltavam "35 missing years"; o `CLAUDE.md` chamava o arquivo de
  "the last gap to max granularity".

  O custo de acreditar nisso era concreto: seguir o runbook gastaria dias da cota da API
  da ONU — que o próprio documento chama de "the only real constraint" — rebaixando dado
  que já está lá.

  Corrigidos: o subtítulo e a seção de estado (agora com a medição e a distribuição por
  ano), a linha do `CLAUDE.md`, a verificação #1 (era `1989–2025` e a faixa de linhas
  pré-redesenho `337–1.628`; hoje `2000–2025` e **641–1.956**, verificada), a linha de
  risco que ainda falava em "current gap", e a verificação #6 — que mandava editar a
  maturidade em `bancos.js`, quando a fonte única é `research_inputs.banco_metadata` desde
  que o override entrou.

  Acrescentado o que o backfill **de fato** custou, contra a previsão que o documento
  trazia: Bronze **21.110.724** linhas (previsão ~29,7M), Silver **2.053.708** (~4,25M),
  26 anos em vez de 35. O cabeçalho já avisava que a previsão era "a safe upper bound";
  agora há o número real ao lado.

  Nota: **eu editei este mesmo arquivo mais cedo hoje** (v1.33.7, corrigindo a instrução
  `COMTRADE_START_YEAR=1989`) sem notar que a premissa dele estava vencida — corrigi a
  receita e deixei o motivo errado. O documento registra por que a seção sobreviveu:
  nada recalcula um estado escrito à mão.

### Pendência deixada para o operador (não feita aqui)

- A verificação #6 do runbook condiciona promover o `un_comtrade` de `beta` a `estavel` às
  verificações (1) e (2) — **ambas satisfeitas** na medição de hoje. Se isso basta para
  chamá-lo estável é julgamento de quem responde pelo dado: é uma afirmação ao pesquisador
  sobre quanto os números ainda podem mudar. Deliberadamente não alterado.

---

## [1.33.10] - 2026-08-28

### Corrigido

- **O CI ficava vermelho no main a cada merge que tocasse `dbt/**`.** O job "dbt unit
  tests" rodava também no push, e o `dbt-build-prod` dispara no mesmo push — os dois
  executam **os mesmos** unit tests, materializando cada modelo testado na **mesma**
  tabela temporária (`<nome_do_teste>__dbt_tmp`) do **mesmo** dataset `gold`. O build
  derrubava a temporária debaixo do teste em execução, que falhava com "Destination
  deleted/expired during operation".

  Medido: o build inicia `test_dim_produto_catalog_latest_wins_active` às 17:52:03, o CI
  falha nesse mesmo teste às 17:52:13, e um re-run idêntico passou depois que o build
  terminou (runs 33196613456 / 33196613442). Não era instabilidade: era determinístico
  para todo merge que mexesse em dbt — justamente as mudanças que mais precisam da
  verificação.

  O job passa a rodar **só em pull request**, que é seu propósito declarado (pegar antes
  do merge). No main ele era redundante: `dbt build` roda unit tests desde o dbt 1.8, então
  o `dbt-build-prod` já executa todos — sobre o DAG inteiro (nós 20, 21, 128, 129 e 190 de
  357), não só os 6 selecionados no CI. Um push direto no main sem PR continua coberto,
  pelo próprio build.

  A primeira hipótese — apontar o job para um dataset sandbox — **foi testada e não
  funciona**, e o motivo corrige uma afirmação que estava no próprio comentário do CI
  ("read NO real tables and write nothing"): unit tests não leem LINHAS reais, mas o dbt
  os materializa e resolve os tipos de coluna de cada relação referenciada contra o
  warehouse vivo. Em `dbt_dev_silver` a seed `historical_currency_factors` não existe e a
  compilação falha. O comentário agora registra as duas coisas.

  O job `sqlfluff` ficou como estava: só compila os modelos, não materializa nada, e
  portanto não colide.

---

## [1.33.9] - 2026-08-28

A recomendação da v1.33.8: completar a documentação de colunas do Gold, que além de valer
por si destrava a classe de guarda que faltava — "todo nome afirmado na UI existe no schema".

### Documentação

- **`dbt/models/gold/_gold.yml` passa a documentar TODAS as colunas do Gold.** Eram 87 sem
  descrição em 5 modelos (a família `val_yearfx_*`/`val_real_*` inteira, mais unidades,
  pesos e colunas específicas de comércio). Agora os 7 modelos batem exatamente com o
  schema real: **181 colunas**, nenhuma faltando, nenhuma documentada-porém-inexistente,
  nenhuma duplicada.

  Duas semânticas que só existiam no SQL e agora estão escritas onde se procura por elas:
  `qty_native`/`qty_base` em COMEX e COMTRADE somam **apenas** as linhas da unidade
  dominante do grupo (somar unidades mistas juntaria números incomparáveis), e
  `source_rows` conta quantas linhas da fonte foram colapsadas em cada linha do Gold.

### Corrigido

- **O glossário marcava `gold_nfe_flows` com o mesmo tag "Base final" das cinco tabelas
  que existem.** O texto dizia "planejada … será", mas o tag é o chip que se lê num
  relance, e ele afirmava uma tabela que o SEFAZ NFe ainda não tem. Passa a "Planejada".

### Testes

- **`tests/test_glossary_schema_claims.py`**: todo termo do glossário com `tag: 'gold'`
  tem de resolver numa coluna do Gold (exata ou família com `*`); toda tabela com
  `tag: 'Base final'` tem de existir; toda tabela "Planejada" **não** pode já existir; e
  nenhuma coluna pode aparecer duas vezes no YAML. Validado por injeção nos três casos.

  O teste NÃO adivinha o que é identificador físico pelo formato da string — foi
  justamente esse palpite que quase me fez "corrigir" `valor_producao`, que é vocabulário
  da fonte, como `ncm` e `codigo_pevs` em outros bancos. O `tag` da própria entrada é o
  sinal explícito.

- `pyyaml` passa a ser dependência declarada do grupo `dev`. Já chegava transitivamente
  pelo dbt-core; declarada para o teste não depender do grafo de dependências de terceiro.

---

## [1.33.8] - 2026-08-28

### Alterado

- **Removidos os overrides de cobertura que apenas duplicavam o registry.** `ibge_pam`
  (`cobertura_years`) e `ibge_ppm` (`cobertura_years`, `cobertura_atualizacao`,
  `cobertura_granularidade`) carregavam em `research_inputs.banco_metadata` valores
  **byte-idênticos** aos de `registries.py` e `bancos.js` — conferido campo a campo antes
  de apagar. Não era defeito hoje; era a condição que produziu o defeito do COMTRADE na
  v1.33.7, onde as duas cópias diziam "1989" e portanto nada parecia inconsistente até
  que ambas ficassem erradas.

  Limpeza de **coluna, não de linha**: `maturity` não tem fallback no registry, então uma
  linha apagada deixaria o banco exibindo a etiqueta neutra "…" para sempre. As seis
  linhas seguem com sua `maturity`, e só o `sefaz_nf` mantém `maturity_note` — a única
  ressalva legítima da tabela. Nenhum override de cobertura resta: o registry é a cópia
  única.

  Verificado depois: os cinco bancos com dados devolvem exatamente os mesmos três campos
  de cobertura de antes da limpeza. No-op para quem lê, por construção.

### Documentação

- **O runbook mandava dobrar a mudança de volta no registry "para que o default e o
  override concordem" — e parava aí.** Esse é o passo que faltava: uma vez dobrada, o
  override vira cópia redundante, e cópia que concorda hoje é a que envelhece amanhã.
  `docs/operations_runbook.md` agora manda **apagar o override** depois de dobrar,
  cita o caso do COMTRADE como o que acontece quando não se apaga, e avisa para nunca
  anular `maturity` (sem fallback ⇒ banco preso em "…").

---

## [1.33.7] - 2026-08-28

Varredura atrás de erros da mesma família do PPM — dado estático afirmando o que os dados
não sustentam. Dois achados, ambos no UN COMTRADE.

### Corrigido

- **O painel anunciava cobertura do COMTRADE desde 1989; não existe nada antes de 2000.**
  O redesenho *totals-only* da v1.13.0 moveu a ingestão para `COMTRADE_START_YEAR=2000` e
  `silver_comtrade_flows` passou a pisar `reference_year` em `var('comtrade_min_year', 2000)`.
  Medido nas três camadas: Bronze 2000–2025 (21.110.724 linhas), Silver 2000–2025, Gold
  2000–2025 (26 anos, 2.053.708 linhas). **Nenhuma linha antes de 2000, em lugar nenhum.**
  O rótulo ficou para trás em quatro cópias — `bancos.js` (cobertura + os anos das métricas
  `exp_value`/`imp_value`, que também terminavam em 2024 com Gold em 2025), `registries.py`,
  e a linha de override em `research_inputs.banco_metadata`. O override não estava sequer
  sobrepondo: duplicava o mesmo valor errado do registry, o que é a condição exata que faz
  uma cópia envelhecer sem ninguém notar. Limpo (o registry volta a ser a fonte única, como
  o runbook pede). Conferido nos cinco bancos com dados: todos declaram agora um início
  igual ao do Gold.
- **O runbook do backfill mandava rodar com `COMTRADE_START_YEAR=1989`** em dois pontos
  executáveis, contradizendo o próprio cabeçalho ("from **2000** … now the default ingest
  scope"), o default da config e o piso do Silver. Seguir a instrução gastaria a cota diária
  da API da ONU — que o documento chama de "the only real constraint" — buscando anos que o
  build descarta em seguida.

### Testes

- **`tests/test_banco_coverage_claims.py`**: o início declarado na cobertura tem de ser igual
  ao piso de ingestão configurado, nos dois registries (PAM, PPM, COMEX, COMTRADE — PEVS
  descobre o seu e SEFAZ NFe não tem pipeline, então ficam fora de propósito); os dois
  registries têm de declarar a mesma cobertura; e nenhuma métrica pode reivindicar dado mais
  antigo que a cobertura do seu banco. Validado por injeção nos três pontos (2, 2 e 1 falha).

  A invariante existe porque nem o rótulo se recalcula, nem a concordância entre os dois
  registries provava algo — **os dois estavam errados juntos**. O que decide o início de
  verdade é o piso configurado, e é a ele que o rótulo passa a responder.

---

## [1.33.6] - 2026-08-28

### Corrigido

- **O aviso de beta do IBGE PPM não era o dos outros bancos.** Em vez de "Beta. Disponível
  para testes e validações, resultados podem mudar." o PPM exibia "Beta. Pecuária
  municipal — rebanho + produção de origem animal".

  A causa é **dado**, não código: a linha do PPM em `research_inputs.banco_metadata` tinha
  `maturity_note` preenchido com uma descrição de escopo, escrita em 2026-06-20 por
  `updated_by='ppm-activation'`. E `maturity_note` **substitui** o texto padrão do estágio
  (`MaturityBanner`: `banco.maturityNote || m.desc`), então a descrição tomou o lugar da
  ressalva. Corrigido em produção com um `UPDATE` de um campo — os outros cinco bancos já
  tinham `NULL`, exceto `sefaz_nf`, cuja note é uma ressalva legítima e ficou intacta.
  Conferido nos cinco bancos com dados: todos exibem agora a mesma mensagem.

  O texto removido não tinha lugar nessa tabela — o schema só tem maturidade e cobertura —
  e já vivia em `bancos.js` como `sub`, `about` e `domain`.

### Documentação

- **O lado da ESCRITA não dizia que `maturity_note` substitui a mensagem padrão** — o
  runbook a chamava apenas de "the caveat note", e foi essa a lacuna que permitiu o erro.
  `docs/operations_runbook.md` § "Changing a banco's maturity / note / coverage" e a
  docstring de `ensure_banco_metadata_table` agora dizem que a note **substitui** (não
  acrescenta), que ela serve só para uma ressalva verdadeira daquele banco (como a do
  `sefaz_nf`), que descrição de escopo pertence a `bancos.js`, e como limpar uma.

---

## [1.33.5] - 2026-08-28

### Alterado

- **"Convenções métricas" passa a ser simétrica a "Filtros ativos".** As duas tiras ficam
  uma sobre a outra e têm o mesmo peso — uma diz quais linhas entram, a outra como os
  números daquelas linhas são exibidos — mas destoavam em quatro pontos, e a diferença
  lia como hierarquia onde não há: padding `14px 18px 16px` contra `12px 16px`, gap 14
  contra 12, rótulo em azul peso 600 contra cinza `--fg-3` peso 500, e um filete azul de
  3px à esquerda que a tira de filtros não tem. Tudo alinhado pelo desenho de "Filtros
  ativos".

  O filete saiu por não codificar nada: neste código uma `border-left: 3px` marca
  **categoria** (níveis de maturidade, live/soon, painel de leitura vs. de escrita), e uma
  cor fixa única na única tira do seu tipo não distinguia coisa alguma. As duas regras
  ficam com um comentário pedindo que andem juntas.

  Medido no app: padding, borda, raio, fundo, largura e **altura** idênticos, e o rótulo
  resolvendo para o mesmo `rgb(102, 102, 102)` / peso 500 / `letter-spacing` 1,2px nas
  duas tiras. Estado expandido conferido junto.

---

## [1.33.4] - 2026-08-28

Duas varreduras nas transições do mapa e na referência ABNT — quatro defeitos, todos
do tipo que não gera erro nenhum, só uma tela ou um texto que afirma o que não é.

### Corrigido

- **Clicar fora do mapa, logo depois de entrar numa região, não fazia nada visível.**
  `enterRegion` grava `regions` **e** `states` (a região só alcança os dados através das
  UFs), e `stepOut` lia essas UFs como um degrau próprio: o primeiro clique limpava
  `states` sem mudar o nível nem a trilha, e só o segundo voltava ao Brasil. Era o
  caminho mais comum de todos. Agora a expansão da própria região é reconhecida como
  não-degrau e o gesto sai dela de uma vez.
- **A trilha nomeava a região inteira enquanto o mapa plotava parte dela.** Com uma
  região selecionada, um estreitamento de várias UFs dentro dela era suprimido:
  "Norte com apenas PA e AM" renderizava idêntico às sete UFs do Norte. É a
  sub-notificação da v1.33.2 um degrau acima, e o recorte é alcançável pelo uso normal
  do menu (o seletor de UF exige uma região antes). O estreitamento passa a ter crumb
  próprio; a expansão da região continua suprimida, por ser ruído e não informação.
  A regra mora numa única função (`isRegionExpansion`) porque trilha e `stepOut`
  precisam responder a mesma pergunta — derivações separadas foi como as duas
  discordaram da primeira vez.
- **`undefined` vazava para dentro da referência ABNT.** O rótulo de convenções
  guardava contra `conventions` ausente mas confiava na FORMA do objeto: um
  `conventions` sem `units` publicava "Convenções métricas: BRL · IPCA · undefined ·
  undefined" num texto que o pesquisador cola no trabalho. Passa a ter default por
  campo.
- **A referência anunciava um cruzamento e não nomeava nada.** Sem séries escolhidas no
  compositor, o nível detalhado saía "— Cruzamento entre fontes — . Recorte: ...".
  O segmento agora só aparece quando há séries.

### Testes

- **Invariantes das transições do drill** (`geoDrill.test.js`), varridas sobre todo estado
  alcançável por sequências de até três gestos: nenhum `stepOut` é silencioso (muda
  nível ou trilha), `stepOut` sempre termina em Brasil sem ciclo, a trilha nunca nomeia
  um recorte maior que o filtrado, e um banco sem grão municipal nunca oferece o degrau
  de município. Validadas por injeção: restaurar o primeiro defeito acusa 146 estados,
  o segundo acusa 24 + 36.
- **A referência contra a norma** (`AppShell.cov.test.jsx`), varrida sobre 9 estados do
  app × 3 níveis de detalhe: nenhum valor ausente vaza, pontuação bem formada, entrada
  sempre em caixa alta (6023:2025), negrito cobrindo exatamente o título e o mesmo
  título nos três níveis, fecho com data de acesso, e a citação no texto com inicial
  maiúscula (10520:2023) — a norma que já foi "unificada" para caixa alta uma vez e
  revertida.

---

## [1.33.3] - 2026-08-28

Três rótulos idênticos na barra de cores afirmavam que a escala era plana quando não era.

### Corrigido

- **Barra de cores dos mapas de calor: faixa estreita colapsava as três âncoras no mesmo
  rótulo.** As âncoras (mínimo / centro / máximo) existem para o leitor situar qualquer cor
  na escala; formatadas todas pela escada `bi/mi/mil` com no máximo uma casa decimal, uma
  faixa curta as reduzia a três números iguais — Centro-Oeste 2018–2019 no PEVS exibia
  `1 mil | 1 mil | 1 mil` sobre um gradiente que variava de fato. Medido sobre o acervo
  real (`/api/geo-yearly`, ibge_pevs): **45 combinações de (região × janela de anos)**
  colapsavam, todas em seleções corriqueiras. `colorbarAnchors` agora escalona a precisão
  até os rótulos se separarem e, se nem 3 casas bastarem, devolve o eixo ao Plotly em vez
  de imprimir um rótulo preciso porém ilegível. O caminho de faixa larga é byte-idêntico
  ao anterior, e `ptBrMagnitude` sem o novo argumento opcional não mudou para nenhum outro
  consumidor. Afeta o mapa de calor Ano × Região e o de sazonalidade Mês × Ano.

### Testes

- Varredura de invariante sobre 10 magnitudes × 9 larguras relativas × sinal (`_base.colorbar.test.js`):
  o resultado é `null` **ou** três rótulos distintos — nunca um repetido. Validada por
  injeção de regressão (restaurar a formatação antiga faz a varredura acusar 97 casos), com
  dois casos reais do PEVS ancorados explicitamente.

---

## [1.33.2] - 2026-08-28

A correção da v1.33.1 tinha a **mesma lacuna que corrigia**, um nível abaixo — e agora
há uma invariante no lugar de mais um caso.

### Fixed
- **A trilha nomeava só a primeira faceta sub-UF.** As duas divisões do IBGE são
  **paralelas e não se aninham** (clássica meso→micro, 2017 intermediária→imediata), e um
  município precisa passar por **todas** as facetas ativas — o recorte efetivo é a
  **interseção**. Com mesorregião *Nordeste Paraense* **e** intermediária *Belém* ativas,
  a trilha dizia apenas `Brasil › Nordeste Paraense`.

  Quem lesse aquilo concluiria que o recorte era a mesorregião inteira, quando era um
  conjunto estritamente menor. Mesma falha de honestidade da v1.33.1 — o dispositivo de
  orientação descrevendo mais território do que os dados —, agora no rótulo em vez do
  nível.

  A regra passa a nunca sub-reportar: uma narrowing é nomeada, duas são nomeadas juntas
  (`Nordeste Paraense · Belém`), e além disso entra a contagem. Uma contagem é mais vaga
  que um nome, mas não pode afirmar que o recorte é mais largo do que é.

### Added
- **Invariante varrida sobre as 16 combinações das quatro facetas:** nenhum rótulo pode
  nomear um único lugar enquanto duas ou mais narrowings estão ativas, e nenhuma
  combinação ativa pode produzir rótulo vazio.

  Existe porque "adicionar mais um caso" foi o que produziu dois bugs seguidos. A trilha
  deixou de ser decoração quando o seletor de granularidade saiu (v1.32.0): virou o
  **único** lugar onde o pesquisador lê onde está, então a correção dela é carga
  estrutural. Validada por injeção de regressão — reintroduzido o "nomeia só a primeira",
  a varredura acusa `3/n=2: UNDER-REPORTS`.

- `subUfLabel` e `subUfCount` mudaram da view para o `geoDrill`, junto de
  `drillLevel`/`drillTrail`, para que a regra viva onde é varrida.

---

## [1.33.1] - 2026-08-28

Achado de auditoria da própria sessão: o drill-down (v1.32.0) **ignorava as facetas
sub-UF**, e o mapa passou a afirmar o oposto dos dados.

### Fixed
- **Um recorte por mesorregião produzia um mapa dizendo "Brasil".** Com a mesorregião
  *Nordeste Paraense* aplicada e nenhuma UF selecionada:

      trilha:  "Brasil"                     <- o dado era uma meso do Pará
      título:  "Distribuição por região"
      heatmap: "ano × região (1 região)"

  `drillLevel` inspecionava apenas `munis`, `states` e `regions`. As quatro facetas entre
  a UF e o município — mesorregião, microrregião, intermediária, imediata — não entravam
  na conta, então um recorte **abaixo** da UF caía no nível mais **grosso** que existe.
  Regressão do propósito declarado do `PLANS/geo_subregions.md`: *"a sub-UF selection
  must finally reach the MAP"*.

  Pior que o rótulo errado: `scope` também dirige o **grão da exportação CSV**
  (`window.geoExportScope`), então o download saía por região — casando com a legenda,
  não com as linhas.

  `drillLevel` passa a receber `subUfActive` de quem sabe: um facet key pode estar
  presente cobrindo o **universo inteiro**, o que não estreita nada, e só o `dataFilters`
  conhece o universo. Verificado no navegador: a mesma seleção agora dá
  `Brasil › Nordeste Paraense`, "Distribuição por município" e "ano × município".

- **A trilha ganhou a migalha do recorte**, nomeada pela malha, no degrau entre a UF e o
  município — sem ela a trilha parava em "Brasil", com o dispositivo de orientação
  afirmando o contrário do que estava embaixo.

- **`stepOut` ganhou o mesmo degrau:** clicar fora com uma meso ativa pulava direto para
  limpar a UF, descartando um estreitamento que o pesquisador não pediu para deixar.

### Nota de auditoria
- O "Perfil do território" foi conferido no mesmo passo e **não** tem o defeito — lê
  `scopedCityCodes` e `subUfActive` diretamente.
- **Método de bump corrigido:** eu vinha reescrevendo `"version"` no `package-lock.json`
  por substituição de texto. Nesta versão havia **14** ocorrências de `"version":
  "1.33.0"` — 2 do projeto e 12 de dependências que por acaso estão nessa versão. A
  asserção de contagem barrou a torto e a direito antes que 12 pinos fossem reescritos.
  Passa a usar `npm version`, que altera só as duas entradas do projeto. Auditados os 25
  commits anteriores: nenhum bump meu tocou em dependência (os dois que alteram muitas
  versões são PRs do dependabot, que é o trabalho deles).

---

## [1.33.0] - 2026-08-28

**Abacaxi disponível no dashboard** (IBGE PAM, SIDRA 40092) — e o registro dessa
entrega, que saiu na v1.32.3 sem versão nem changelog.

### Added
- **Abacaxi no IBGE PAM.** É lavoura, então o banco é o PAM (produção agrícola), não o
  PEVS (extração vegetal). Ingerido 1974–2024: **251.777 linhas** no Gold, 5.563
  municípios, **1.376** no mart de consumo.

  **Conferência de valor ponta a ponta:** 2023 fecha em **1.587.545 t** no Gold —
  idêntico ao que a API do SIDRA devolve na fonte, sondada *antes* de ingerir.

  Registrado na Curadoria como agrupamento `abacaxi` / **Abacaxi**, `ativa/visivel`.
  Snapshot do Gold para rollback: `run=20260828T042743Z`.

- **A unidade, que era a armadilha.** O SIDRA rotula o produto **"Abacaxi\*"**, e a
  unidade clássica do PAM para abacaxi é **mil frutos** — que o seed
  `unit_family_conversions` NÃO cobre (tem `un`, `dúzia`, `milheiro`, `cabeça`; nenhuma
  linha para frutos). Se chegasse assim, a quantidade cairia em `desconhecida` e
  sumiria em silêncio.

  A tabela 5457 harmoniza em toneladas — verificado em dois caminhos independentes: no
  dado já em produção (Coco-da-baía\*, igualmente asteriscado, gravado como
  `Toneladas`/`massa`) e na própria API. O asterisco é nota de rodapé, não aviso de
  unidade. Fixado em teste **com o raciocínio junto**, porque a leitura errada é a
  plausível: alguém poderia "corrigir" adicionando uma linha `contagem` e dividir a
  série por um fator de mil frutos que não se aplica.

### Impacto analítico
- **A cesta "Todos" do IBGE PAM foi de 10 para 11 produtos**, então qualquer agregado
  de todos-os-produtos daquele banco mudou de valor. Num painel com citação ABNT que
  carrega data de acesso e estado dos filtros, quem citou antes e quem cita agora
  citaram universos diferentes — e este registro é o único lugar onde isso consta.

### Fixed
- **`.env.example` estava defasado**: listava 8 códigos PAM enquanto o default do
  `config.py` listava 10, então quem partisse do exemplo ingeria um conjunto menor que o
  do job publicado. Teste novo compara os dois.

### Documentation
- **`docs/frontend_data_contract.md` §3.6** dizia "via **two** dedicated endpoints"; são
  três desde a v1.29.0, com a adição do `POST /api/products-by-municipio`.
- **`CLAUDE.md`** descrevia a cascata sub-UF lendo o Gold direto apenas via
  `municipio-yearly`. São dois leitores Gold-direto, ambos exigindo `cityCodes`
  não-vazio — a escopagem por cidade É o controle de custo. Importa por ser o arquivo de
  contexto: sem isso, uma sessão futura não saberia que o segundo existe.

---

## [1.32.3] - 2026-08-27

### Fixed
- **Uma seleção municipal sobrevivia à troca de banco e levava um banco só-UF para um
  grão que ele não tem.** O filtro geográfico é compartilhado: entrar num município no
  IBGE PEVS e mudar para o MDIC COMEX (só origem-UF) deixava o COMEX no nível de
  município.

  O controle segmentado tinha um efeito explícito para isso; derivar o nível (v1.32.0)
  o descartou, e o ramo de `munis` do `drillLevel` era onde ele deveria estar. Agora
  degrada para UF, como o ramo de `states` sempre fez.

- **A trilha não acompanhava a degradação.** Com o nível já corrigido para UF, a migalha
  de município continuava lá — exibindo o **código cru de 7 dígitos** como nível atual e
  oferecendo um caminho de volta a um lugar onde o mapa nunca esteve. `drillTrail` passa
  a receber a capacidade do banco e a parar onde ele para.

  Fixado como invariante: **a trilha nunca corre mais fundo que o nível**, varrido sobre
  as formas de filtro nos dois tipos de banco. Uma migalha além do nível atual é uma
  promessa que o mapa não pode cumprir.

### Nota
Encontrado ao andar um **percurso** que eu não tinha andado — trocar de banco estando
fundo no drill —, e não um destino. Os dois bugs da v1.32.2 tinham a mesma natureza:
dependem de estado acumulado pela navegação, que testes que montam cada nível
diretamente nunca produzem.

---

## [1.32.2] - 2026-08-27

Dois defeitos do drill-down da v1.32.0, ambos reportados por uso.

### Fixed
- **A migalha da região não levava a lugar nenhum.** De `Brasil › Norte › Pará`, clicar
  em "Norte" não mudava nada.

  `ufsOfRegion` resolvia a composição da região contra as UFs **já filtradas**. Dentro
  do Pará, o Norte "continha" exatamente um estado, então reentrar na região aplicava
  `states: ['PA']` — que continua sendo nível de município. A trilha não se movia e o
  clique lia como morto. A composição passa a vir do **universo** de UFs
  (`ufDataFull`), não da seleção corrente: agora volta com as sete.

- **Clicar num município carregava em silêncio.** O aviso "Carregando…" era guardado por
  `wantMuniFallback`, que exige `!subUfActive` — e clicar num município **ativa** a
  faceta sub-UF. Ou seja, o aviso existia para todos os caminhos menos o que o
  drill-down tornou mais comum.

  Passa a cobrir os dois caminhos municipais (o fallback local da view e o cubo
  compartilhado do `dataFilters`), e a **nomear o lugar certo**: o município quando há
  um, senão a UF — anunciar o estado enquanto o pesquisador acabou de clicar numa
  cidade reportaria a espera errada.

### Verificação
No navegador: de `Brasil › Norte › Pará`, a migalha "Norte" volta para `Brasil › Norte`
com `st=AC,AM,AP,PA,RO,RR,TO` (a região inteira); e clicar num município exibe
"Carregando municípios de Acará…" enquanto o histórico chega.

---

## [1.32.1] - 2026-08-27

### Changed
- **Entrar num território agora ESCONDE o resto do mapa, não o deixa cinza.** Faltava
  fechar o ciclo do drill-down da v1.32.0: entrar numa UF já enquadrava o estado, mas
  entrar numa **região** deixava o país inteiro desenhado, e focar um **município**
  deixava os outros do estado à volta.

  Em cada nível o mapa responde "o que há aqui dentro". Deixar os vizinhos desenhados
  convida a lê-los como parte da resposta — e no nível de região eles carregam a cor de
  **outra** região, então um vizinho acinzentado seria ativamente enganoso.

  Novas props `focusUfs` (BrazilChoropleth) e `focusCity` (MunicipioChoropleth):
  filtram **preenchimento e contorno** — filtrar só o preenchimento deixaria as bordas
  dos vizinhos flutuando sobre um mapa vazio — e enquadram a seleção. Para uma região, o
  enquadramento é a **união** das caixas das UFs dela; para um município, a geometria
  dele.

### Fixed
- **A contagem em cinza calava-se sobre um mapa que deixou de existir.** Com um
  município focado, os demais ficam ocultos e não cinzentos, mas a legenda seguia
  dizendo *"143 municípios fora do recorte — em cinza"*. A contagem é uma afirmação
  contábil sobre o que está na tela, então ela se cala no nível de foco — onde,
  aliás, não há o que explicar: exatamente um lugar está desenhado, de propósito.

  Encontrado na verificação em navegador da própria mudança acima; a supressão é
  guardada pelo **foco**, não por silêncio geral, e há teste dos dois lados.

---

## [1.32.0] - 2026-08-27

O mapa da Geografia vira **uma superfície só, navegável por zoom**, no lugar de três
modos escolhidos num seletor.

### Changed
- **A granularidade deixou de ser um controle: ela é onde você está.**

      Brasil              → as cinco macrorregiões
      dentro de uma região → as UFs dela
      dentro de uma UF     → os municípios dela
      dentro de um município → aquele município

  Clicar entra; clicar no espaço vazio sai um nível. Os botões `+`/`-` seguem sendo
  ampliação pura — movem a câmera, nunca o grão.

  **Isso elimina o beco sem saída por construção.** Escolher "Município" com nada
  selecionado abria um card explicando que era preciso ir configurar um filtro antes: o
  mapa sabia para onde você queria ir e pedia que você dissesse de novo em outro lugar.
  Com o nível derivado da seleção, "município sem UF" deixa de ser um estado alcançável
  — só se entra em município **entrando numa UF** —, então não há o que explicar.

- **Drill É filtro, de propósito.** O clique no mapa já estreitava o dashboard inteiro
  (v1.27.0) e todos os outros cards seguem o filtro geográfico. Manter uma segunda noção
  paralela de "onde estou" deixaria o mapa e os cards ao lado discordando sobre o que
  está sendo olhado.

### Added
- **Trilha de navegação** (`Brasil › Norte › Pará › Abaetetuba`) no lugar do seletor.
  "Clique fora para voltar" é invisível até ser descoberto, e um mapa sem noção visível
  de profundidade deixa o pesquisador sem saber se olha um país ou um estado. Cada
  migalha também é o caminho de volta àquele nível — um único patch, então o dashboard
  relê uma vez em vez de N.

- **`geoDrill.js`** — a derivação do nível e a escada de saída, puras e testadas à
  parte: um banco só-UF (COMEX) para na UF; várias UFs selecionadas ficam no nível de
  UF (a malha municipal é por UF, e escolher uma delas em silêncio seria mentir sobre a
  seleção); sair sempre termina em Brasil em passos finitos.

- **`onBackground`** nos dois choropleths: um handler ligado ao mapa inteiro que
  pergunta se o ponto acertou o preenchimento — a única forma, no maplibre, de
  distinguir "cliquei em nada" de "cliquei em algo".

### Verificação
Escada completa medida no navegador, nos dois sentidos: `Brasil` → `Brasil › Norte`
(Distribuição por UF) → `Brasil › Norte › Pará` (**Distribuição por município**, direto,
sem passar por filtro) → `Brasil › Norte › Pará › Abaetetuba`; e o clique fora
devolvendo `{munis: null}` de volta para `Brasil › Norte › Pará`.

---

## [1.31.6] - 2026-08-27

### Added
- **Invariantes de contagem do mapa municipal, varridos sobre o espaço malha × dados.**
  Mesmo tratamento dado ao mapa de calor na v1.31.5, agora no `MunicipioChoropleth`.

  A contagem em cinza é uma afirmação **contábil** feita ao pesquisador — "N municípios
  sem produção registrada" — calculada subtraindo o que os dados cobrem do que a malha
  desenha. Os dois conjuntos nem sempre coincidem: o IBGE lista ao menos um município
  (Boa Esperança do Norte/MT, criado em 2023) cuja geometria a API de malhas não
  publica, então um município pode ter dado e não ter polígono. Subtrair comprimentos
  cegamente o dobrava no cinza, superestimando "sem produção" e, com vários, indo a
  negativo.

  As propriedades varridas:

  - o cinza nunca excede o número de polígonos da malha, nem fica negativo;
  - **cinza + desenhados-com-dado = malha**, sempre (a identidade contábil por trás da
    frase; se falhar, o número na tela descreve um conjunto que não existe);
  - município com dado e **sem** polígono é reportado à parte, nunca dobrado no cinza;
  - valor zero conta como cinza, não como dado;
  - `narrowed` muda a **redação** e nunca o número — "fora do recorte" e "sem produção"
    são afirmações diferentes sobre os mesmos municípios;
  - concordância de número (1 município / N municípios);
  - nada é dito quando todo município desenhado tem dado (um "0 municípios sem produção"
    seria ruído vestido de achado).

  Validados por injeção de regressão, não presumidos: a subtração cega de comprimentos
  (o bug original), aceitar zero como dado, e inverter a lógica de `narrowed` — as três
  fazem a varredura falhar.

### Nota
- A varredura precisou de **uma UF distinta por caso**: `MESH_CACHE` é de nível de
  módulo e chaveado por UF, então iterar com a mesma UF serve a primeira malha a todas
  as iterações seguintes — o laço passaria a afirmar contra dados que não está
  renderizando, e **passaria por acidente**. Encontrado ao escrever o teste; registrado
  no próprio arquivo para não se repetir.

---

## [1.31.5] - 2026-08-27

### Added
- **Invariantes geométricos do mapa de calor, varridos sobre 1..15 linhas.** A barra de
  cor recebeu **cinco correções num único dia** (v1.29.3, v1.29.5, v1.30.0, v1.30.1,
  v1.31.3). Todas corretas, todas incompletas — cada uma verificada contra as duas ou
  três contagens de linhas que por acaso estavam na tela. Pior: os testes escritos ao
  lado delas fixavam o comportamento **suposto**, e um deles ("não remonta numa mudança
  de linhas do mesmo lado do limiar") afirmava exatamente a regra que produziu o bug da
  v1.31.3.

  Estes não são mais casos: são as propriedades que precisam valer para **toda**
  contagem de linhas, verificadas varrendo o espaço em vez de amostrá-lo.

  - orientação segue o limiar, sem exceções;
  - o mesmo conjunto de chaves da barra é declarado em qualquer contagem (uma chave
    presente num ramo e ausente no outro sobrevive à virada, porque `Plotly.react` deixa
    atributo aninhado omitido no valor anterior);
  - âncoras sempre em exatamente `zmin`, ponto médio e `zmax`;
  - `len: 1` sempre;
  - **toda** mudança na contagem de linhas chega a um elemento novo — o invariante que
    a v1.31.3 violava;
  - mudança apenas de dados **nunca** remonta, em nenhuma contagem;
  - uma altura explícita mantém a barra vertical.

  Validados por injeção de regressão: reintroduzir a chave só-de-orientação faz a
  varredura falhar apontando a transição exata (`1->2: REUSED`), e trocar o limiar de 5
  para 3 falha em `4:v` esperando `4:h`. Um teste que não falha com o código quebrado
  não vale nada, então isso foi verificado e não presumido.

### Fixed
- `uv.lock` ficou em 1.31.3 enquanto o `pyproject.toml` foi para 1.31.4 (o merge do
  #313 não regenerou o lockfile). Realinhado.

---

## [1.31.4] - 2026-08-27

### Fixed
- **Um resize recusado pelo Plotly escapava como rejeição não tratada.** O
  `ResizeObserver` de `_base.jsx` chamava `Plotly.Plots.resize(el)` dentro de um
  `try/catch` — **síncrono**, e portanto incapaz de ver o que a função devolve.
  Confirmado lendo `plotly.js/src/plots/plots.js`:

  ```js
  plots.resize = function(gd) {
      var p = new Promise(function(resolve, reject) {
          if(!gd || Lib.isHidden(gd)) {
              reject(new Error('Resize must be passed a displayed plot div element.'));
  ```

  Um `ResizeObserver` dispara exatamente quando o elemento colapsa, então o caminho de
  rejeição é alcançável e sobe ao console como `Uncaught (in promise)`.

  Duas guardas: a chamada é pulada quando o elemento está desconectado ou oculto
  (espelhando o próprio `Lib.isHidden`, que é `getComputedStyle(gd).display` vazio ou
  `'none'`), e um `.catch` fecha a corrida em que o elemento é escondido **entre** essa
  checagem e a do Plotly.

### Nota de método
- **A premissa que motivou esta correção não se confirmou.** Ela dizia que "toda view
  com gráfico registra erros no console ao carregar" — texto escrito a partir de uma
  sessão de horas com HMR e trocas de branch acumulados. Num servidor limpo o erro não
  reproduz: nem em carga inicial, nem em trocas de perspectiva, nem sob HMR, nem com a
  aba em segundo plano, nem sob redimensionamento do viewport.

  A correção fica porque o defeito é verificável **lendo o fonte da biblioteca** — um
  `try/catch` síncrono não captura uma promessa rejeitada. Mas não deve ser creditada
  por consertar um sintoma reproduzível: o gatilho exato permanece desconhecido, e
  provavelmente não afeta produção.

---

## [1.31.3] - 2026-08-27

### Fixed
- **O mapa de calor mantinha a geometria antiga ao reduzir o número de linhas.**
  Selecionar uma única região na Geografia deixava o gráfico com o layout de cinco:
  faixa de **105px para uma linha** dentro de um gráfico de 132px, e a barra de cor
  **encalhada em y=-76**, acima do card e fora de vista — só o rótulo "R$" aparecia,
  solto sobre a faixa.

  `Plotly.react` **não refaz o layout quando a altura do contêiner muda**. A `key` de
  remontagem introduzida na v1.29.5 cobria apenas a virada de orientação, e 5 regiões →
  1 região permanece horizontal (o limiar é ≤ 5): a orientação não mudava, então não
  havia remontagem, e o gráfico ficava com a geometria de cinco linhas.

  A `key` passou a incluir a **altura resolvida**. Qualquer mudança na contagem de
  linhas move a altura, então cobre o caso que a chave de orientação não enxerga. Os
  dois gatilhos continuam sendo mudanças deliberadas de seleção, nunca um laço de
  render — a garantia está fixada em teste: mesma geometria, mesmo elemento.

  Verificado nas duas direções: 5 → 1 região (faixa 105px → 16px, barra y=-76 → y=92
  com largura total) e 1 → 5 → 12 UFs, terminando na barra vertical à direita.

### Nota
- **O teste que deveria ter pego isso afirmava o contrário.** Ele dizia "não remonta
  numa mudança de linhas do mesmo lado do limiar" — exatamente o comportamento que
  produziu o bug. Foi reescrito para afirmar o oposto, com o motivo registrado, e a
  garantia de "não remontar à toa" migrou para o caso que de fato importa: geometria
  inalterada.

---

## [1.31.2] - 2026-08-27

### Fixed
- **"Por banco de dados" nomeava as MÉTRICAS no seletor de séries cruzadas.** Na
  perspectiva "Cruzamento entre fontes" o nível do meio saía como
  `…produtos agrícolas: Valor da produção (IBGE PEVS) × Valor exportado (FOB) (MDIC
  COMEX)` — indicadores sob um rótulo que promete bancos, e um detalhe que já pertence
  ao nível "Consulta detalhada".

  Essa perspectiva não tem `sources` fixas (o pesquisador monta as séries), então o
  fallback lia o rótulo das séries. Agora os bancos são derivados das séries escolhidas
  e **deduplicados** — duas métricas do mesmo banco não o listam duas vezes. Resultado:
  `: IBGE PEVS · MDIC COMEX.`, igual às perspectivas cruzadas de fontes fixas.

  Encontrado abrindo o modo Multi-fonte, o único caminho da citação que fora projetado
  sem especificação e nunca visto na tela.

---

## [1.31.1] - 2026-08-27

### Changed
- **O título da obra vai em negrito na referência**, conforme a ABNT NBR 6023:2025 — e
  **o subtítulo não**. Na opção "Por banco de dados" isso significa que
  `Dashboard de análise histórica de produtos agrícolas` fica em negrito e
  `: IBGE PEVS` não: é justamente a distinção entre título e subtítulo que a norma faz.

  Cada nível passou a ser montado em **três partes** (`head` / `title` / `rest`) em vez
  de uma string única. Uma string só poderia ser re-dividida por adivinhação sobre onde
  o título termina; com a fronteira explícita, o negrito cai sempre no lugar certo.

- **"Copiar referência" leva o negrito junto.** `writeText` entrega texto puro, e o
  destino real deste botão é um editor de texto — onde o título destacado é exatamente o
  que a norma exige. Sem isso o pesquisador reaplicaria o negrito à mão toda vez.

  Agora escreve `text/html` **e** `text/plain` via `ClipboardItem`: o Word/Docs pega o
  trecho formatado, e um destino de texto puro (um `.bib`, um terminal) recebe os mesmos
  caracteres. Onde `ClipboardItem` não existe, cai no `writeText` de antes — uma
  referência sem negrito é melhor que nenhuma.

  Os `&` do permalink são escapados no HTML: sem isso o destino da colagem os interpreta
  como entidades e corrompe em silêncio o link que o leitor deveria seguir.

---

## [1.31.0] - 2026-08-27

O modal "Citar painel" passa a oferecer **três níveis de detalhe** para a referência.

### Added
- **Seletor de nível de detalhe** (radiogroup) acima do bloco da referência ABNT NBR
  6023:2025, com o texto atualizando reativamente:

  - **Ferramenta geral** *(padrão)* — cita o dashboard como ferramenta, sem banco e sem
    filtros. É o caso comum numa seção de métodos, e o único que o leitor consegue usar
    sem ter um permalink filtrado à frente.
  - **Por banco de dados** — acrescenta a fonte consultada após dois-pontos
    (`…produtos agrícolas: IBGE PEVS.`).
  - **Consulta detalhada** — banco, perspectiva, recorte, produtos, UFs, qualidade,
    faixa de valor e convenções métricas.

  A referência era uma string única que concatenava o banco **e** todos os filtros
  ativos. Essa é a citação certa para "analisei exatamente este recorte" e a errada para
  "usei esta ferramenta" — uma seção de métodos não deveria mandar o leitor percorrer
  uma lista de UFs.

  Os três compartilham autoria, título e rodapé de publicação, de modo que só possam
  diferir onde devem: em quanto do painel descrevem.

- Numa perspectiva **cruzada** não há banco único, então o nível "Por banco de dados"
  nomeia as fontes que ela cruza. Omiti-las tornaria o nível do meio idêntico ao geral.

### Changed
- **Título único, em caixa de sentença, nos três níveis.** A consulta detalhada trazia
  uma variante em caixa de título (`Dashboard de Análise Histórica…`), então as
  referências discordavam sobre o nome da obra que citam. Caixa de sentença é também a
  forma da NBR 6023:2025. Autoria e título passaram a sair de constantes únicas, e não
  de literais repetidos em três ramos.
- **O botão "Copiar referência" copia o nível selecionado**, não mais a versão detalhada.
- **A abertura do modal descreve a escolha**, em vez de prometer "o painel exatamente
  como exibido" — o que passou a valer apenas para um dos três níveis.

### Unchanged
- **A citação no texto continua `(Embrapa, [ANO])`.** A NBR 10520:2023 grafa o autor na
  chamada com inicial maiúscula, enquanto a NBR 6023:2025 mantém a entidade em caixa alta
  no corpo da referência — as duas normas são complementares, e a diferença de caixa
  **não** é inconsistência. Registrado no código e em teste porque parece um erro à
  primeira vista: foi "unificado" para caixa alta durante o desenvolvimento desta versão
  e revertido em seguida.
- **O `Disponível em:` segue sendo o permalink completo** nos três níveis.

---

## [1.30.1] - 2026-08-27

### Fixed
- **O limiar que decide a orientação da barra de cor era baixo demais.** Estava em 3
  linhas, um número que eu havia estimado, não medido. Com **4 linhas** a barra vertical
  saía com **44px de altura** para três rótulos de ~12px cada — legível, mas encostando
  um no outro.

  Medido e ajustado para **5**: aos 6 o gradiente tem ~92px, onde os rótulos respiram.
  Abaixo disso a barra vai para a horizontal, onde um mapa de calor de poucas linhas tem
  largura de sobra. Verificadas as duas fronteiras: 5 linhas → horizontal com gradiente
  de 781px e nenhuma colisão; 6 linhas → vertical com 92px.

  Encontrado ao fechar a mesma lacuna que deixou o bug da v1.29.5 passar: eu havia
  verificado os estados extremos (1 linha e 12), nunca a vizinhança do limiar.

---

## [1.30.0] - 2026-08-27

A barra de cor dos mapas de calor reconstruída como **legenda**, não como eixo.

### Changed
- **Âncoras fixas em vez de números redondos soltos.** Os ticks vinham do gerador de
  eixo (`ptBrValueTicks`), que escolhe passos redondos e deixa o eixo passar do dado —
  correto para um eixo, errado para uma legenda. Sobre uma escala terminando em ~134 mi
  ele emitia `0 / 50 mi / 100 mi`, que caíam em 0%, 37% e 75% da barra, **sem nada
  marcando o topo**. A primeira pergunta de quem olha um degradê é "o que significa a
  cor mais escura?", e era exatamente o valor que a legenda nunca mostrava.

  Novo helper `colorbarAnchors(min, max)` em `_base.jsx`: sempre três âncoras — limite
  inferior, centro e limite superior — em 0%, 50% e 100%. Os rótulos continuam passando
  por `ptBrMagnitude`, então leem "134 mi" na mesma escada de todo o resto.

- **A barra ocupa a extensão inteira na direção que tem espaço** (`len: 1`): a altura do
  gráfico quando vertical, a **largura** quando horizontal. Uma barra atarracada boiando
  num card largo lê como sobra, não como chave das cores.

- **A unidade sai do meio do gradiente.** Ao lado de uma barra vertical o Plotly rotaciona
  o título 90°, e "R$" ficava deitado entre dois ticks, parecendo mais um deles. Agora
  vai acima na vertical e, na horizontal, logo acima da barra.

- **A barra horizontal é ancorada ao CONTÊINER**, não à área de plotagem. Num mapa de
  calor de uma linha essa área tem ~16px de altura, então um deslocamento relativo a ela
  movia a barra 7px — direto para cima dos rótulos de ano, com a unidade caindo sobre
  "2005". Medido: título em `t:72-85`, barra em `t:92-104`, rótulos de ano em `t:33-46`,
  sem colisão.

- **`zmin`/`zmax` fixados explicitamente** na trace. Deixados para o Plotly inferir, as
  pontas da barra e os rótulos que as descrevem eram derivados por caminhos diferentes;
  agora são provadamente os mesmos números.

- **`MonthYearHeatmap` (Sazonalidade) recebeu o mesmo tratamento** — tinha os dois
  defeitos reportados para o outro: unidade rotacionada no meio do gradiente e nenhuma
  âncora, então as pontas da escala nunca eram rotuladas e os ticks caíam nas letras SI
  inglesas do Plotly ("14B" ao lado do "14 bi" do próprio app).

---

## [1.29.5] - 2026-08-27

### Fixed
- **A barra de cor do mapa de calor ficava atravessada no meio do gráfico ao voltar da
  visão de uma UF para a nacional.** Regressão introduzida na v1.29.3, junto com a
  própria barra adaptativa.

  `Plotly.react` **reaproveita o grupo SVG `.colorbar`** quando a orientação muda.
  Tanto `gd.data` quanto `gd._fullData` terminavam corretos (`orientation: 'v'`,
  `x: 1.02`, `len: 1`) — medido — enquanto o grupo **desenhado** mantinha a geometria
  horizontal: `x=309 w=297` dentro de um gráfico de 937px, ou seja, uma barra encalhada
  no meio do mapa de calor. Selecionar uma UF e depois desmarcá-la caía exatamente
  nisso.

  A hipótese óbvia — de que o `react` não reseta atributos aninhados omitidos — estava
  **errada**, e a medição foi o que mostrou: o estado resolvido estava certo o tempo
  todo; quem não se redesenhava era o SVG. A correção é uma `key` de React no `<Plot>`,
  de modo que cruzar o limiar entrega ao Plotly um elemento limpo. A remontagem só
  acontece na virada de orientação, não em qualquer mudança de dado — um re-plot por
  seleção deliberada, não por render.

  Verificado ao vivo em três ciclos UF↔nacional: barra vertical em `x=869 w=60` (borda
  direita) e horizontal em `x=120 w=442` (abaixo), estável em todas as idas e voltas.

---

## [1.29.4] - 2026-08-27

### Changed
- **O mapa de região não desenha mais as divisas estaduais dentro de cada bloco.**
  A unidade de análise ali é a macrorregião; mostrar os estados que a compõem
  contradiz isso e faz o mapa parecer um mapa de UF mal pintado.

  Nova prop `seamless` do `BrazilChoropleth`: o contorno passa a ser pintado com a
  **cor de preenchimento de cada estado** em vez de branco. A divisa entre dois
  estados da mesma região fica da mesma cor dos dois lados — some — enquanto o degrau
  entre regiões continua exatamente onde as cores já mudam.

  **Não é um dissolve de verdade**, e é de propósito: unir os polígonos exigiria uma
  operação de topologia em tempo de execução e não compraria nada aqui. Também não se
  desenha nada falso — nenhuma fronteira é inventada, apenas se esconde uma onde os
  dois lados já têm a mesma cor. O grão de UF segue com a divisa branca, que ali é a
  informação.

---

## [1.29.3] - 2026-08-27

Três ajustes de interface na Geografia, todos reportados por uso real.

### Fixed
- **O "Ver raio-x" não parecia clicável.** Foi entregue com a classe `seg-opt`, que só
  tem aparência dentro de um grupo segmentado — solto num cabeçalho de card, era texto
  sem chrome nenhum. Agora é `btn-secondary` (borda, superfície, hover, `cursor:
  pointer`) com um ícone, que diz "isto abre uma leitura detalhada" onde o rótulo
  sozinho não dizia.

- **A barra de cor do mapa de calor colapsava com poucas linhas.** Ela ocupa a altura do
  *gráfico*, e com uma única UF selecionada o gráfico tem ~68 px: o título da unidade e
  os ticks se sobrepunham num borrão ilegível — justamente no recorte mais comum que
  existe. Com até 3 linhas a barra vira **horizontal, abaixo do gráfico**, onde largura
  é o que um mapa de calor de uma linha tem de sobra. Acima disso segue vertical. A
  escada de ticks pt-BR é a mesma nas duas orientações, e uma altura passada
  explicitamente pelo chamador continua sendo respeitada.

### Added
- **Mapa para a granularidade "Região"** — era a única das três sem mapa, ou seja, o
  grão mais grosso era o único que não dava para ver. Não há geometria de macrorregião
  para vendorizar e não é preciso: uma macrorregião é exatamente uma união de UFs, então
  o mapa pinta **cada UF com o total da SUA região**, desenhando os cinco blocos sobre a
  malha que já existe. Os valores vêm do mesmo `regScaled` das barras, então mapa e
  barras compartilham base e escala.

  Vem com o mesmo alternador **Mapa | Barras** que a UF tem — cinco blocos leem um
  ranking pior do que cinco barras, então nenhuma das duas visões é a resposta sozinha.

  Clicar numa região estreita para **as UFs dela**: `regions` sozinho é pai de cascata
  (dirige as opções do menu de filtro), enquanto `states` é o que chega ao dado — os
  dois são definidos, senão o chip se moveria e mais nada.

---

## [1.29.2] - 2026-08-27

Varredura em busca de outros casos do bug "4361,4%" — testes cujo *stub* diverge da
implementação real e por isso abençoam o bug. **Não havia outros.** Mas a causa raiz
apareceu, e é a API, não os stubs.

### Resultado da varredura
- **Todos os call sites estão corretos.** Auditados um a um os 15 usos de `fmtPct`, os
  9 de `pctBR`/aliases e os 20 de `fmtSigned` em `src/`: cada um passa o tipo certo de
  número. O `fmtPct` da v1.29.0 era o único errado e já estava corrigido.
- **Comparação estática de stubs é ruidosa demais** para essa classe (falsos positivos
  em `crossViewApplies`, `viewAppliesTo`). O método que funcionou foi executar a suíte
  **com os formatadores reais no lugar dos stubs**: as 15 falhas resultantes eram todas
  cosméticas (`60,0%` vs `60.0%`, `'2 mil'` vs `'1500'`) ou artefato do próprio
  experimento — nenhuma divergência de escala.

### Added
- **`formatterContracts.test.js`** — o único lugar que declara, de forma executável, o
  que cada formatador numérico espera receber. Existe porque o projeto tem **três**
  formatadores de porcentagem com **duas convenções opostas** e nomes que não dizem
  qual é qual:

      fmtPct(0.6)   → '60,0%'   recebe FRAÇÃO      (multiplica por 100)
      pctBR(60)     → '60,0%'   recebe PERCENTUAL  (só concatena '%')
      fmtSigned(60) → '+60,0%'  recebe PERCENTUAL

  Um stub pode sempre divergir da função real; o que não pode divergir em silêncio é o
  **contrato**. Inclui o caso errado (`fmtPct(43.614) === '4361,4%'`) fixado de
  propósito, para que o sintoma seja reconhecível na próxima vez.

### Fixed
- **`pctBR(null)` renderizava `"—%"`** — traço com unidade colada, que se lê como valor
  em vez de ausência. O irmão `fmtSigned(null)` já devolvia `'—'`, e o teste existente
  afirmava as duas coisas a três linhas de distância sem notar a inconsistência: era um
  teste de caracterização que travou a verruga em vez de questioná-la.

### Documented
- **Nota de convenção em `data.js`**, onde o autor de um call site realmente lê. Os
  nomes dos campos do payload são a proteção que já existia (`*Frac` é fração,
  `*Share`/`*Pct` é percentual) e agora está escrita.
- **`fmtPct` e `pctBR` arredondam diferente** para a mesma quantidade — `toFixed`
  (binário: `3.55` é `3.5499…` → baixo) contra `toLocaleString` (→ cima). O mesmo número
  pode sair `3,5%` numa tela e `3,6%` noutra. Inofensivo em si, mas parece discrepância
  de dado para quem compara duas views, então está fixado em teste.

---

## [1.29.1] - 2026-08-27

O seletor de território do "Perfil do território" **ignorava o filtro geográfico**.
Uma sessão filtrada em AM+SP exibia alegremente o Pará — um valor calculado sobre um
conjunto que o pesquisador havia excluído explicitamente.

### Fixed
- **O filtro define o universo; o seletor escolhe o foco dentro dele.** Os dois não
  eram redundantes, eram **conflitantes**: o seletor listava as 27 UFs
  independentemente do filtro. Agora oferece apenas territórios que o filtro admite —
  a mesma regra que o "Perfil do produto" já seguia ao limitar seus chips à cesta.
  Vale para o filtro de UF **e** para as facetas sub-UF (meso/micro/intermediária/
  imediata/município), que resolvem para um conjunto de municípios; `applyFilters`
  passou a exportar esse conjunto como `scopedCityCodes`.

- **A participação deixa de ser inventada sob recorte sub-UF.** Nesse caso a série por
  UF é um *rollup só das cidades selecionadas*, então somá-la dá o total da própria
  seleção — dividir por ele imprimiria ~100% e chamaria isso de "participação no
  país". Não há denominador nacional honesto nessa base (a grade não estreitada é
  all-products, o que misturaria bases), então o KPI diz que não dá para calcular.

- **A posição passa a ser no país, não dentro do subconjunto filtrado.** "1º de 1 UF
  na seleção" é honesto e inútil. O ranking nacional continua computável sob filtro de
  UF, porque a série por UF só é estreitada por facetas **sub**-UF.

### Added
- **Combinar territórios agora é uma pergunta que a perspectiva responde.** Quando o
  filtro nomeia mais de um lugar, o seletor oferece **"Seleção atual (N somadas)"** e
  passa a ser o padrão — o pesquisador pediu aquele conjunto, então o conjunto é a
  primeira resposta honesta; entrar num membro é um clique. A trajetória é a soma
  (legítima: mesma unidade, mesma base de deflação) e a composição é **uma** consulta
  sobre o conjunto, porque os dois leitores já aceitam listas.

  **Só quando o filtro estreita.** Sem filtro, "Seleção atual" seria o Brasil inteiro
  — que é o trabalho da Visão geral; um perfil territorial do país não perfila nada.
  Uma soma de territórios não tem posição em ranking, e o KPI diz isso.

- **Atalho "Ver raio-x" no card do mapa da Geografia**, nomeando o território que
  abriria ("Ver raio-x de PA"). As duas perspectivas são metades de uma pergunta:
  Geografia mostra como a atividade se distribui **entre** lugares, o Perfil mostra o
  que acontece **dentro** de um. O atalho não carrega lugar próprio — o perfil lê o
  mesmo filtro que a Geografia escreve. Nova ponte `window.goToView`, registrada junto
  de `patchFilter`/`openFilterMenu` e pelo mesmo motivo. **O clique no mapa segue
  intocado**: filtro barato e reversível.

---

## [1.29.0] - 2026-08-27

Nova perspectiva **"Perfil do território"**: o raio-x de um lugar. Até agora o
dashboard sabia responder "onde este produto é produzido"; passa a responder também
"o que este lugar produz".

### Added
- **Perspectiva "Perfil do território"** (`territory_profile`, em *Análise de
  distribuição*, exigindo a capacidade `geo`). É a **transposta** do "Perfil do
  produto": aquele fixa um produto e olha através dos lugares; este fixa um **lugar**
  e olha através dos produtos.

  Deliberadamente **não** foi embutida na Geografia. Geografia responde "como a
  atividade se distribui **entre** territórios" — a unidade de análise é a
  distribuição. Esta responde "o que acontece **neste** território" — a unidade é o
  lugar. Uma só perspectiva servindo as duas passaria a significar duas coisas.

  Traz, para uma UF ou um município: a trajetória histórica do lugar, sua composição
  por produto, o peso e a posição dele no país, e o pico histórico.

- **`POST /api/products-by-municipio`** — o que os cubos existentes não conseguiam
  dizer. Tanto `production_by_municipio_yearly` quanto o cubo por UF **agrupam pelo
  lugar e somam os produtos**, então desenham a trajetória de um território mas nunca
  nomeiam o que está por trás dela. Novo builder `sql.products_by_municipio` +
  `gateway.fetch_products_by_municipio` + `seam.products_by_municipio`.

  Lê o Gold direto e herda **exatamente** o contrato de custo do cubo: `cityCodes`
  não-vazio obrigatório, mesmo teto, mesmos 400s — a validação virou o helper
  compartilhado `_city_codes_or_400`, para que as duas rotas não possam divergir.
  Aplica o mesmo gate F7 de visibilidade: um produto marcado indisponível não
  reaparece só porque a pergunta mudou de "quanto aqui" para "o que aqui".

### Changed
- **A entrada é explícita, não o clique.** O clique no mapa continua sendo o que já
  era em toda parte — um filtro barato e reversível, com toggle. Navegar até um
  raio-x não é nenhuma das duas coisas, e empilhar o segundo significado no mesmo
  gesto quebraria o toggle no controle mais usado da interface. A perspectiva tem
  seus próprios seletores e **se posiciona** a partir do filtro global quando ele já
  nomeia um único lugar — então clicar numa UF e trocar de perspectiva cai no lugar
  certo.

### Honestidade
- **Participação e posição são calculadas sobre a janela selecionada**, não sobre o
  último ano. O gráfico ao lado cobre a janela inteira; duas perguntas diferentes sob
  um mesmo rótulo seria o bug.
- **O denominador nacional ignora o filtro de UF de propósito** — caso contrário a
  participação de uma sessão filtrada num único estado seria sempre 100%. O KPI diz
  qual é o denominador e qual é a janela.
- **Um município nunca toma emprestado o número da UF em silêncio:** participação e
  posição só existem por UF, e a página afirma isso quando o nível é municipal.
- **Um banco só com grão de UF declara isso** (`NotApplicableNote`) em vez de oferecer
  um nível municipal que voltaria vazio — o que se leria como "este estado não tem
  municípios produzindo", uma afirmação diferente e falsa.

---

## [1.28.3] - 2026-08-27

Os 36 testes que falhavam localmente e passavam no CI não eram flaky nem culpa do
código — era o Node 26 quebrando o `localStorage` do ambiente de teste. Agora o
ambiente se conserta sozinho.

### Fixed
- **`localStorage` volta a funcionar sob Node ≥26.** O Node 26 passou a expor um
  `localStorage` próprio, atrás de `--localstorage-file`. Sem a flag o global
  continua **definido** — como um getter que devolve `undefined` — e, como o
  ambiente jsdom do Vitest funde `window` em `globalThis`, esse getter **sobrepõe**
  o Storage que o jsdom tinha instalado. Toda chamada virava
  `Cannot read properties of undefined`, o que aparecia como **36 falhas em
  `AppShell.cov.test.jsx`** com cara de bug nosso.

  O CI roda o major do `/.nvmrc` (24), onde nada disso existe — então o sintoma só
  atingia máquina local, e custava uma hora até alguém pensar em conferir `node -v`.
  O descriptor é `configurable: true`, então o `vitest.setup.js` simplesmente
  recoloca um Storage funcional. **Escopo deliberado:** só age quando o
  `localStorage` está ausente ou inutilizável; no Node 24 a implementação do jsdom
  fica intocada.

  Medido: suíte completa no Node 26.7.0 sem nenhuma flag — **832/832**, contra 36
  falhas antes.

### Added
- `frontend/src/ui/localStorageEnv.test.js` — 4 testes fixando o invariante "todo
  teste recebe um `localStorage` funcional, em qualquer major do Node", inclusive
  que uma chave ausente devolve `null` e não `undefined` (a UI ramifica em
  `=== null`).
- Campo `engines` (`node: ^24`) em `frontend/package.json`, alinhado ao `/.nvmrc` e
  ao estágio de build do Dockerfile, com nota explicando por que os três andam
  juntos.

---

## [1.28.2] - 2026-08-27

O `geo mesh check` nunca tinha rodado. Disparei manualmente pela primeira vez e ele
falhou — expondo três defeitos que só apareceriam em outubro, e o pior deles em
silêncio.

### Fixed
- **Falha de rede não é mais lida como "a malha divergiu".** O `--check` saía `1`
  em qualquer erro e o workflow fazia `stale=$([ $code -ne 0 ])`, então um timeout
  do IBGE abriria uma issue anunciando que o IBGE mudou o conjunto de municípios.
  Isso contradiz o desenho declarado no cabeçalho do próprio workflow ("MEDE, e só
  abre issue quando algo divergiu de fato") e um alarme falso trimestral é a forma
  mais rápida de ensinar todo mundo a ignorar o alerta que importa.

  Agora há três desfechos distintos: `0` em dia, `1` divergiu, `2` **não deu para
  medir**. O passo que abre issue roda só no `1`; o `2` falha com `::warning` e diz
  explicitamente que não afirma nada sobre a malha.

- **A API de localidades do IBGE dá timeout a partir dos runners do GitHub** (a
  primeira execução morreu com `ConnectTimeout` após 120 s; da estação de trabalho
  responde normalmente). `_fetch_roster` agora tenta 4 vezes com backoff
  exponencial e timeout de 30 s por tentativa, e devolve `None` em vez de levantar
  — para que o chamador consiga separar "não medi" de "divergiu".

- **O passo que abre a issue estava quebrado.** `--repo "\$REPO"`, `--assignee
  "\$OWNER"` e `--body-file "\$body_file"` escapavam o `$`, então o bash passava
  as strings literais `$REPO`/`$OWNER`/`$body_file`. Confirmado na execução real:
  `open $body_file: no such file or directory`. O `--title` logo acima usava
  `$(date ...)` sem escape e expandia certo — a inconsistência denunciava o
  acidente. Esse caminho só roda no momento exato em que a malha diverge, ou seja,
  falharia justamente quando fosse necessário.

### Added
- Seis testes em `tests/test_refresh_municipio_geojson.py` fixando a separação
  entre `EXIT_UNREACHABLE` e `EXIT_DRIFTED`, o retry com backoff, e o fato de que
  o caminho "não deu para medir" **não** manda ninguém rodar `make refresh-geo`.

---

## [1.28.1] - 2026-08-27

Higiene de dependências: o PR semanal do eslint 10 **não era instável, era impossível**.
Ele reabria toda semana e queimava a matriz de CI inteira para morrer no `npm ci`.

### Changed
- **`.github/dependabot.yml`** passa a ignorar majors do **`eslint`** no updater do
  frontend. O motivo não é risco de migração, é impossibilidade: o peer range do
  `eslint-plugin-react` termina em `^9.7` e a **7.37.5 ainda é a última release**
  publicada, então o `npm ci` aborta com `ERESOLVE` antes de rodar um único teste —
  e nenhuma mudança de código ou config **deste** repositório levanta um limite de
  peer dependency de terceiro. O agrupamento minor/patch (v1.24.x) já tinha tirado o
  eslint 10 do PR agrupado, mas majors excluídos continuam chegando como PR
  individual **por desenho**, então o #291 renascia sozinho: três execuções falhas
  só em 2026-08-27.

  O bloco de `ignore` segue o padrão que o arquivo já usa para `python`/`node`:
  registra o **porquê** e a **condição de saída**. Quando o `eslint-plugin-react`
  publicar uma release que aceite eslint 10, remover o bloco e subir os dois juntos
  — o `eslint-plugin-react-hooks@7.1.1` já aceita `^10.0.0`. Bumps minor/patch do
  eslint 9.x continuam fluindo normalmente.

---

## [1.28.0] - 2026-08-27

Os três leitores que **ignoravam o filtro de UF** passam a honrá-lo. Ficou registrado
como achado na v1.27.0: `/api/product-uf`, `/api/productivity` e
`/api/cross/export-coef` não aceitavam recorte por estado, então seus mapas mostravam
as 27 UFs enquanto o resto da sessão estava filtrado.

### Fixed
- **`/api/product-uf`** (Perfil do produto · "Onde X é produzido", e o mapa por UF do
  Rebanho) e **`/api/productivity`** (Produtividade) passam a aceitar `states`;
  `production_by_uf`, `comex_by_uf` e `productivity` ganharam `uf_codes`.

  O recorte é aplicado **antes** do pin de ano mais recente, de propósito: com filtro
  de UF ativo o ano de referência deve ser o último que **aqueles** estados têm, não o
  do país. Um estado cuja série termina antes fixaria num ano sem linhas e leria como
  tendo parado de produzir.

- **`/api/cross/export-coef`** narra **os dois lados da razão** — produção (PEVS) e
  exportação (COMEX) — mais o agregado. Estreitar só a produção dividiria a saída do
  estado pela exportação do país inteiro e desinflaria o coeficiente em silêncio: um
  número errado, não um número menor. Verificado: Castanha-do-pará dá **35,5%**
  nacional e **52,0%** recortado no PA — exatamente o que o quadrinho do PA já
  mostrava no mapa nacional.

- **Efeitos de busca que não refariam a consulta.** Os dois consumidores de
  `/api/product-uf` montam o fetch num `useEffect` cujo array de dependências não
  tinha o recorte de UF — a requisição sairia com o filtro novo só por acidente de
  re-render. Passam a depender de uma chave primitiva derivada (`ufScopeKey`), que
  preserva a distinção entre "sem filtro" (`null`) e "nenhum selecionado" (`''`);
  depender do array cru refaria a busca a cada render.

### Changed — rótulos que precisavam acompanhar
Encanamento sozinho teria criado uma desonestidade **nova**, pior que a de antes:
rendimento e coeficiente são **razões**, então recortar não devolve "menos" do mesmo
número — devolve **outro** número.

- **Produtividade**: "Rendimento nacional" vira "Rendimento no PA" quando há recorte.
  Medido: arroz dá **6.728 kg/ha** nacional e **3.276 kg/ha** no PA — menos da metade.
  Sem o rótulo, a tela mostraria 3.276 kg/ha sob a palavra "nacional".
- **Coeficiente de exportação**: "Coeficiente nacional" vira "Coeficiente · PA".
- `ui/geoSelect.js` ganhou `geoScopeLabel(states)`, a fonte única dessa palavra.

### Changed — de onde vem o recorte no cruzamento
O **Coeficiente de exportação** ganhou seletor **próprio** de UF (`UfScopePicker`),
não o filtro global — igual à view irmã Preço porteira×FOB, que já fazia assim.

As perspectivas cruzadas **escondem a barra de filtros** de propósito (`isDataView`
as exclui: "no single-banco filter surface"). Fazê-la honrar silenciosamente um
filtro que o pesquisador não vê nem controla naquela tela estreitaria o mapa por um
motivo invisível na página — o oposto do que esta série de versões vem corrigindo. O
recorte server-side é o mesmo; só a origem do valor muda.

---

## [1.27.0] - 2026-08-27

Leva à **app inteira** o que a v1.25.0 tinha entregue só à Geografia, e fecha a
inconsistência que aquela versão criou: o coroplético passou a classificar por
quantil e a grade de blocos ficou na escala linear — **os dois lados de um mesmo
toggle Mapa/Blocos, sobre os mesmos números, com classificações diferentes**.

### Fixed
- **A escala linear seguia viva em 6 das 7 renderizações de mapa.** `BrazilTileMap`
  é usado por Geografia, **Visão geral, Rebanho, Produtividade, Qualidade e as
  análises cruzadas** — todas continuavam com o `(v-min)/(max-min)` que colapsa em
  série concentrada. Medido no valor real por UF do PEVS 2024: **21 das 25 UFs com
  produção caíam na faixa mais clara** e 4 das 7 faixas nunca eram usadas. Agora usa
  o mesmo quantil dos dois mapas maplibre, e a legenda mostra a faixa que cada cor
  cobre (faixa sem ninguém fica esmaecida em vez de ganhar um intervalo inventado).
- **A tarja cinza do mapa municipal podia contar errado.** Contava por diferença de
  tamanhos (`malha.length - dados.length`), o que soma indevidamente um município
  que tenha dado mas nenhum polígono — e, com alguns deles, chegaria a número
  negativo. Passa a comparar os códigos de fato.

### Added
- **Clique-para-filtrar na Visão geral e na Qualidade.** Clicar numa UF filtra o
  painel inteiro; clicar de novo limpa — o mesmo gesto da Geografia. A regra saiu de
  dentro da view para `ui/geoSelect.js`, compartilhada pelas três, incluindo a parte
  fácil de errar: selecionar uma UF **zera** os recortes sub-UF/região/nação, para
  que um recorte antigo (ou de um link compartilhado) não se cruze silenciosamente
  com o clique e mostre menos do que o estado pedido.

  **Deliberadamente NÃO ligado** em Rebanho, Produtividade e Coeficiente de
  exportação: os leitores dessas três (`/api/product-uf`, `/api/productivity`,
  `/api/cross/export-coef`) **não aceitam filtro de UF**, então o clique mudaria o
  filtro global e o mapa não reagiria — o controle-que-parece-agir-e-não-age que
  esta mesma auditoria condenou. Fica registrado como achado: os mapas dessas três
  views ignoram o filtro de UF ativo.

- **`make refresh-geo`** — re-busca os DOIS artefatos territoriais versionados de
  uma vez (o seed código→ancestralidade e as 27 malhas municipais). Nenhum dos dois
  scripts tinha alvo no Makefile.

- **Verificação automática de malha vencida** (`geo-mesh-check.yml`, trimestral).
  A malha é versionada, então envelhece em silêncio: o IBGE cria municípios a cada
  ciclo e nada no app notaria — o município novo simplesmente nunca seria desenhado
  nem apareceria no filtro, enquanto a produção dele seguiria contando nos totais.
  Diferente do lembrete de `reconcile` ao lado, este **não cutuca: mede**, e só abre
  issue quando algo divergiu de fato. `refresh_ibge_municipio_geojson.py --check` é
  uma requisição pequena ao roster do Localidades, não os 27 downloads pesados.

### Notes — o que a verificação encontrou
- **As duas APIs do IBGE discordam entre si.** O roster (Localidades) lista **5571**
  municípios; a API de malhas desenha **5570**. O ausente é **Boa Esperança do
  Norte/MT (5101837)**, criado em 2023 — o mesmo município que o script irmão já
  registrava como tendo só o ramo sub-UF de 2017. Não é defasagem nossa e re-baixar
  a malha não o traz, então ele está em `ROSTER_ONLY`, documentado, e o `--check`
  passa verde (um check permanentemente vermelho é um check que se aprende a ignorar).

  Consequência no produto: ele é **selecionável no filtro** (a cascata vem do roster)
  e **não pode ser desenhado**. O `MunicipioChoropleth` agora avisa explicitamente
  quando um município com dado não tem malha, em vez de somá-lo ao cinza. Hoje a nota
  não aparece porque ele ainda não tem nenhuma linha no Gold.

- **O mapa municipal já valia para PAM e PPM** — nenhuma linha de código foi
  necessária. `ViewGeography` é o mesmo componente para todo banco, os três IBGE já
  declaram `geoLevel: 'municipio'` e já estavam em `_MUNICIPIO_SOURCES`. Verificado:
  PAM desenha os 399 municípios do PR, PPM os 141 de MT.

- `ufColorScale` (a versão linear) foi **removida** — ninguém mais a importava.

---

## [1.26.0] - 2026-08-27

Fecha o passo 7 do `PLANS/geo_subregions.md`, aberto desde 2026-06: **o recorte sub-UF
finalmente aparece no mapa**. Os cinco níveis de filtro abaixo da UF narravam os DADOS
corretamente desde a v1.5.2, mas o coroplético continuava pintando o estado inteiro —
o filtro mais fino do produto não tinha efeito visível nenhum.

### Added
- **Mapa municipal com polígonos reais.** Ao escolher a granularidade *Município* com a
  seleção resolvida a uma única UF, o mapa passa a desenhar os municípios daquele estado,
  coloridos pela métrica ativa. É a leitura que o grão UF escondia: a produção é
  concentradíssima — medido em 2024, **os 100 maiores municípios de 5.570 respondem por
  71% do valor nacional**, e o mapa por UF pintava o Pará inteiro de escuro por causa de
  Portel e Prainha.

  - Geometria vendorizada por `scripts/refresh_ibge_municipio_geojson.py`, a partir da API
    de malhas v3 do IBGE (`intrarregiao=municipio&qualidade=minima`), em
    `frontend/public/geo/municipios/<UF>.json` — 27 arquivos, ~2,9 MB, de 7 a 69 KB
    gzipados por UF. O Vite copia `public/**` para `dist` e o Flask serve como estático,
    então não há rota nova.
  - **A chave de junção já existia dos dois lados**: o `codarea` do IBGE É o `city_code` de
    7 dígitos que o projeto usa em `dim_geo_municipio`, no `/api/geo-mesh` e no cubo
    `/api/municipio-yearly`. Nenhuma tabela de-para foi necessária.
  - **Uma malha por UF, não uma do Brasil** — e isso é um limite deliberado, não um
    primeiro incremento: a malha municipal do país inteiro tem ~836 KB gzipados (mais
    pesada que o próprio maplibre) e 5.570 polígonos no zoom nacional são manchas de 2-3
    px. Quando a seleção abrange mais de um estado, o ranking continua — ele é correto em
    qualquer amplitude.
  - Clicar num município filtra por ele; clicar de novo limpa. Alternador **Mapa/Ranking**
    na granularidade Município.
  - Vendorizada em vez de buscada do IBGE em runtime: o mapa é deliberadamente sem
    basemap para funcionar offline, e depender de um host externo em tempo de leitura
    abriria mão disso (mais uma entrada de CSP e um risco de disponibilidade) por um dado
    que muda duas vezes por década.

- **Recorte de ano no cubo municipal.** `/api/municipio-yearly` passa a aceitar `y0`/`y1`.
  O `sqlbuild` sempre aceitou os limites — só a rota e o seam nunca os repassavam, então
  toda requisição trazia os ~39 anos. Medido sobre os 5.570 municípios: **153.634 linhas /
  16,9 MB / 28 s** sem limite. A view agora pede apenas a janela do filtro do pesquisador.

### Fixed
- **`fillColorExpression` fixava a propriedade `uf`.** O mapa municipal compilava uma
  expressão `match` perfeitamente válida que **não casava com nada** — todo município caía
  no fallback e o estado inteiro pintava cinza de "sem dado", sem erro nenhum para
  explicar. A propriedade agora é parâmetro (`codarea` no caso municipal); o padrão segue
  `uf`, então o mapa por UF não muda.
- **A escala por quantil degenerava com poucas unidades.** Com uma única UF selecionada
  (o caso que o próprio clique-no-mapa da v1.25.0 cria), `rank/n` colocava o único valor
  na posição 0 — a faixa **mais clara** — para um número que é simultaneamente o menor e o
  maior. Abaixo do número de faixas, os valores passam a ocupar as faixas mais **escuras**.
- **O corte de top-100 dos municípios era um limite de exibição vivendo no motor de
  dados.** Assim que o mapa passou a desenhar a partir dessas linhas, virou erro de dado:
  todo município da posição 101 em diante não tinha linha para casar, então o mapa o
  pintava como "sem produção registrada" e o contava na tarja cinza — no Pará, um falso
  "44 municípios sem produção" para uma UF de 144. O `dataFilters` devolve o conjunto
  completo; quem corta é a view, e só o ranking.
- **A tarja cinza afirmava o que o dado não dizia.** Com um recorte sub-UF ativo, os
  municípios sem cor estão **fora do recorte**, não sem produção. As duas situações agora
  têm textos distintos.
- **Rótulos por código em vez de nome.** A malha do IBGE (`/api/geo-mesh`) só era buscada
  no caminho de fallback de UF única, então o caminho do recorte sub-UF ficava sem nomes —
  o popup do mapa e as linhas do mapa de calor mostravam `1503606 · PA` em vez de
  `Itaituba · PA`.

### Notes
- `MunicipioChoropleth` compartilha `choroplethScale.js` com o mapa por UF, então as duas
  leituras usam a mesma classificação e a mesma legenda.
- O bundle principal cresceu **7 KB** (523 → 530 KB) — a geometria não entra nele.

---

## [1.25.0] - 2026-08-26

Auditoria completa da perspectiva **Geografia** (23 achados verificados no build de
produção contra o BigQuery real) e correção de todos eles. O denominador comum era o
mesmo: **a perspectiva mostrava mais do que declarava** — um ano em três cartões e trinta
e nove em um quarto, a cesta em três e todos os produtos no mapa de calor, cinco níveis de
recorte no filtro e um só desenhado no mapa.

### Fixed — confiabilidade do número

- **O mapa de calor ano × UF ignorava a cesta de produtos.** O mapa, o Top 10 e as barras
  por região passam a ler o cubo cesta×UF assim que ele carrega; `heatRows` nunca trocava
  de fonte — lia `dataStore.get(banco).ufYearly`, que é **sempre todos os produtos**. Pior:
  a nota honesta `notFilteredByBasket` era acionada por `basketActive && !useCube`, ou
  seja, aparecia *antes* do cubo chegar e sumia exatamente quando mapa e heatmap passavam a
  discordar. Medido com a cesta = Açaí (fruto), PA 2024: mapa **R$ 865 mi** (correto)
  contra célula do heatmap **R$ 2.908 mi** (os 7 produtos) — razão de 3,4×, sem aviso
  nenhum na tela. `applyFilters` já calculava a grade correta (`geoSource`) mas não a
  devolvia; agora exporta `ufYearlySeries`/`muniYearlySeries` e o heatmap lê a MESMA fonte
  que o mapa. Passa a existir uma só grade (UF × ano) nesta perspectiva.

- **"Produtos do estado" somava 39 anos numa página onde todo o resto mostrava um ano.**
  O cartão consome `/api/products-by-uf`, que faz `sum(value)` sobre a janela inteira, e
  não carregava rótulo de período — enquanto os outros três cartões carregavam
  `mapYearTag`. Na mesma tela: "Maiores estados produtores · **2024**" → PA R$ 2,9 bi, e
  "Produtos do estado (PA)" → Madeira em tora **R$ 136 bi**. Agora o cartão pede o mesmo
  `mapYear` do resto da perspectiva e o declara no overline.

- **Pseudo-origens entravam nos cartões por UF e ficavam de fora do cartão por região.**
  `ViewOverview` e `ViewConcentration` filtram por `isRealUf`; a Geografia não. A linha
  `ND` (não declarado) do COMEX entrava em `top10ufs`, no `sharedMax` e no heatmap, e sumia
  do `regionData` (não tem região) e do coroplético (não casa com polígono). Medido sem
  filtro: soma das UFs **237.622** contra soma por região **234.888** — diferença de
  **2.734**, exatamente a linha ND, sem nota nenhuma. Aplicado o mesmo guarda-corpo das
  perspectivas irmãs.

- **"Exportar CSV" exportava sempre a tabela por UF**, mesmo com a lista de municípios na
  tela: `csvExport` decidia pelo id da perspectiva (`'geo'`), nunca pelo `scope`. Quem
  recortava 14 municípios e clicava em exportar recebia a linha única do PA. Agora ramifica
  por escopo (região / UF / município), mantendo as colunas `ano` e `escopo_produto` que já
  carregavam os avisos da tela.

### Fixed — motor da cascata geográfica

- **Impureza de updater no `useGeoCascade`.** `reconcile` escrevia
  `prevEligible.current[level] = ok` **dentro da função passada ao `setState`**. Updaters
  precisam ser puros: o StrictMode do React os invoca duas vezes, e a segunda invocação
  lia o ref já sobrescrito pela primeira, concluía que o nível "não estava seguindo" os
  pais e desfazia o refill. Percurso "Estados → Limpar → marcar Pará": build de dev deixava
  Mesorregiões **0/6** e Municípios **0/0**; o de produção acertava (**6/6**, **144/144**).
  Não afetava o usuário final, mas quebrava a cascata para quem desenvolve e é exatamente
  o tipo de coisa que reaparece sob renderização concorrente.

- **Limpar uma coluna zerava as colunas abaixo dela — discordando do motor de dados.**
  Um clique em "Limpar" nas Mesorregiões levava Microrregiões e Municípios a
  `0/0 · Nenhum resultado`, porque `passes()` lia "0 selecionados" como "nada passa".
  Mas o `dataFilters.js` **já** trata um facet vazio como "sem restrição" — a cascata e o
  motor que aplica o filtro discordavam sobre a mesma seleção. Alinhados. (A assimetria
  de *código em branco* entre os dois segue deliberada e documentada — é outro eixo.)

### Fixed — leitura do mapa

- **Rolar a página sobre o mapa dava zoom no mapa.** `scrollZoom` do maplibre ficava
  ligado e não havia como voltar ao enquadramento: três rolagens reduziam o Brasil a um
  terço do quadro e a página não se movia. Desligado (o zoom segue nos botões +/− e no
  pinch), e adicionado um controle de **reenquadrar**.

- **A escala do coroplético colapsava.** Linear sobre o máximo: com a distribuição real do
  PEVS 2024, **23 das 25 UFs com produção caíam no nível mais claro** e 3 dos 6 níveis da
  rampa nunca eram usados — Maranhão (386) e Sergipe (1) recebiam exatamente a mesma cor.
  Trocada por classificação **por quantil** (`ufColorScaleQuantile`), que usa os 6 níveis.

- **A visualização padrão não tinha legenda; a alternativa tinha.** "Blocos" trazia rampa
  e faixa mín–máx, "Mapa" (o padrão) não trazia nada. Legenda adicionada ao coroplético,
  reusando o mesmo markup, com os cortes de cada faixa no `title`.

- **A barra de cor do mapa de calor falava inglês** (`14B · 12B · 8B`) enquanto o eixo do
  gráfico ao lado lia `3 bi · 2 bi · 1 bi`. O projeto já tinha a função para isso
  (`ptBrValueTicks`, escrita justamente para matar o "15G vs 15 bi") — ela só nunca havia
  chegado a este colorbar.

- **A lista de municípios usava um formato numérico que não existe em nenhum outro lugar
  do painel**: `113.008.308,7 R$` (símbolo depois do número, uma casa decimal irrelevante
  na casa dos milhões, sem magnitude compacta) enquanto as barras do mesmo cartão mostravam
  "2,9 bi". Passa a usar o mesmo `autoScaleNum`.

- **Cada linha de município reservava uma coluna que nunca tem conteúdo.** O cubo é
  agregado por cesta, então `dataFilters` preenche `product: ''` — e o CSS mantinha a faixa
  de `1.6fr` reservada, a segunda mais larga da linha. Era por isso que as barras começavam
  tão à direita. Faixa removida, espaço devolvido à barra.

- **Rótulos que não acompanhavam o escopo.** "Mapa de calor" encimava um gráfico de barras
  em *Região* e uma lista em *Município*; "Top 10 · Maiores estados produtores" aparecia
  sobre **uma** barra; "(1 maiores)" e "1 macrorregiões" quebravam a concordância. Todos
  derivados do escopo/cardinalidade ativos agora.

### Added — Geografia

- **Clique no mapa filtra por UF.** Clicar num estado (no coroplético ou nos blocos) aplica
  o filtro àquele estado e reenquadra o mapa nele; clicar de novo limpa. Elimina a ida ao
  modal para o recorte mais comum de todos. `BrazilTileMap` já aceitava `onSelect` e
  ninguém ligava essa entrada. A UF ativa ganha contorno destacado nas duas visualizações.

- **"Granularidade" passa a reger a página inteira.** Antes trocava só o primeiro cartão —
  o mapa de calor continuava em UF, o Top 10 continuava em UF. Agora o mapa de calor agrupa
  por região/UF/município conforme a escolha, e os cartões redundantes com o grão ativo
  somem (em *Região*, "Distribuição por região" e "Soma por região" eram o **mesmo gráfico,
  os mesmos dados, duas vezes na mesma tela**).

- **Município fica útil com uma UF selecionada.** Antes, a lista por município exigia
  primeiro entrar numa mesorregião pelo filtro; com uma única UF selecionada, agora lista
  direto os municípios daquele estado. Implementado **local à view** — uma primeira versão
  estendeu a cascata compartilhada em `dataFilters.js` e isso colocou *todas* as outras
  perspectivas em estado de carregamento sempre que uma UF única estivesse selecionada e a
  malha do IBGE ainda não tivesse aquecido (regressão pega por `dataFilters.cov.test.js`).

- **Estado vazio com ação.** "A lista por município aparece ao recortar a geografia…" era
  um parágrafo instrucional sem nada para clicar; ganhou o botão **"Abrir filtro de
  geografia"**, via o mesmo bridge (`window.patchFilter` / `window.openFilterMenu`) que o
  clique no mapa usa — em vez de uma prop nova no contrato que ~20 outras views compartilham.

### Changed — painel de filtros

- **Os quatro níveis sub-UF + Município recolhidos atrás de "Refinar dentro da UF".** Eram
  8 colunas paralelas sempre abertas (duas fileiras no desktop, oito roladores empilhados
  no celular) mesmo antes de escolher qualquer UF. A seção abre em três colunas
  (Nações · Regiões · Estados); o disclosure **expande sozinho** quando o filtro aplicado
  já recorta um dos níveis, e mostra o selo "recorte ativo" quando colapsado — colapsar
  nunca esconde um recorte vivo.

- **As duas divisões do IBGE agora são apresentadas como divisões.** Agrupadas e rotuladas
  ("Divisão clássica (1990)" / "Divisão atual (2017)") com uma frase explicando que
  recortam o mesmo estado de formas **independentes** — antes toda essa semântica estava
  codificada nos separadores da dica (`estado ▸ meso/microrregião · inter/imediata ▸
  município`), e o resultado prático era "Municípios 14/14" convivendo com
  "Reg. imediatas 21/21", que lido literalmente é impossível.

- **O cabeçalho do modal contradizia o resumo da própria seção**: "1 nação(ões), **0 UF**,
  **todos os municípios**" contra "… 0 UFs · **0 municípios**" logo abaixo — ambos saindo
  de `filterSummary.js`, arquivo criado justamente para impedir que as duas versões
  divergissem. Unificado o ramo de zero e reusada a pluralização correta que `geoChipText`
  já tinha dez linhas abaixo.

### Accessibility
- Os três controles segmentados da Geografia (Métrica, Granularidade, Mapa/Blocos) ganharam
  `role="group"` + `aria-pressed`, que o `FilterMenu` já usava em outro ponto.

### Nota — deliberadamente NÃO feito
- **Não dividir a Geografia em várias perspectivas.** O painel já tem **oito superfícies**
  com mapa do Brasil ou ranking de UF (Visão geral, Geografia, Concentração, Perfil do
  produto, Produtividade, Rebanho, Coeficiente de exportação, Fluxos/Parceiros). Mais
  entradas de menu multiplicariam a navegação sem responder nada novo; o que a perspectiva
  pedia era separação **interna** por pergunta, feita acima.
- **Não fabricar o grão produto × UF × ano** para "consertar" o heatmap — é exatamente a
  fabricação que a F1.5 removeu deste código. Ler o cubo quando existir e rotular
  honestamente quando não existir.
- **Não embutir a malha municipal completa no bundle** nem adicionar provedor de tiles
  (custo fixo recorrente, contra a regra de scale-to-zero do projeto).
- **Mapa municipal com polígonos reais** segue como a única lacuna de *capacidade* da
  perspectiva (o recorte sub-UF ainda não estreita o mapa, que pinta a UF inteira —
  ver `PLANS/geo_subregions.md`, passo 7). Exige uma fonte de geometria que o repositório
  não tem; fica para avaliação própria.

---

## [1.24.30] - 2026-08-20

### Removed
- **Identidade órfã de CI aposentada.** `sa-dashboard-smoke-ci` sobrou do smoke test
  removido junto com a UI Dash e **nenhum workflow a referenciava** — confirmado por grep
  em todos os `.github/workflows/*.yml`: só aparecia em comentário, citada como exemplo da
  convenção de nomes.

  Não era inofensiva: carregava **`bigquery.dataViewer` + `jobUser` + `readSessionUser` no
  projeto inteiro**, assumível por qualquer workflow deste repo via seu binding
  `workloadIdentityUser`. Leitura permanente de todos os datasets, para nada.

  A variável de repo `GCP_SMOKE_SERVICE_ACCOUNT` foi **removida**. A exclusão da service
  account em si **fica para o operador** — os hooks de segurança do projeto bloqueiam
  remoção de SA por automação, de propósito. Passos e valor de restauro em
  `docs/iam_setup.md`.

- **1,1 GB de worktrees abandonados** em `.claude/worktrees/` (dois diretórios de 15/jun,
  ~550 MB cada). Não eram worktrees registrados — `git worktree list` não os conhecia e o
  link `.git` deles estava quebrado. Antes de apagar, verifiquei que **todo arquivo único
  ali é recuperável do histórico**: eram da era pré-rename (pacote `embrapa_commodities`,
  `frontend/src/proto/`, `TODO.md`/`ROADMAP.md` aposentados) mais artefatos `dbt/target/`.
  Eram locais e fora do versionamento, então o repositório não muda.

### Nota — o que a varredura confirmou que NÃO está morto
Vale registrar o que foi investigado e **descartado**, para ninguém refazer o trabalho:

- **Frontend: zero órfãos.** Montei o grafo real de imports a partir do entry point (não
  um grep de nome de arquivo, que dá falso positivo em comentário): **86 módulos, 86
  alcançáveis**.
- **Python: zero código morto** a 80% de confiança (`vulture`). A 60% só aparecem os
  comandos Typer, registrados por decorator — falso positivo conhecido.
- **`python-dotenv`** parecia sem uso porque nada o importa direto: é exigência do
  `pydantic-settings`, que o usa para o `env_file=".env"` do `config.py`. Fica.
- **`radon`** parecia sem uso porque meu grep não varria `.claude/skills/`: a skill
  `code-audit` o invoca. Fica.
- **Nenhuma dependência npm sem import**, nenhum branch remoto além do `main`, nenhum
  resto de diretório da era Dash.

### Nota — encontrado, deliberadamente NÃO removido
A service account padrão do Compute Engine (`1085662235842-compute`) tem **`roles/editor`
no projeto** e nenhuma referência no repositório. É identidade gerenciada pelo GCP e usada
implicitamente por alguns serviços; removê-la sem mapear quem depende dela é o tipo de
limpeza que derruba produção. Fica registrada aqui como dívida de privilégio, não como
lixo.

---

## [1.24.29] - 2026-08-20

### Fixed
- **Varredura de documentação, fechando o que a sessão de hoje deixou desatualizado.** Seis
  versões (v1.24.23→28) mudaram deploy, CI e a CLI; a documentação não acompanhou.

  - **`CONTRIBUTING.md` — o checklist de PR não citava `make coverage-diff`.** Era a lacuna
    mais cara: quem seguisse o checklist à risca abriria PR e seria reprovado por um check
    que o checklist nunca mencionou. E "todos os **três** status checks" virou **cinco**
    (faltavam `dbt unit tests` e `gitleaks`).
  - **A história do deploy estava obsoleta em 5 lugares** (`CLAUDE.md`, `README.md`,
    `ARCHITECTURE.md` ×3): todos apresentavam `make webapi-deploy` como o caminho, sem dizer
    que mudança de **código** agora sobe sozinha no merge. Perigoso e não só desatualizado —
    a partir de uma máquina sem `.env.prod`, rodar `deploy.sh` para publicar código
    **derruba o `IAP_AUDIENCE`** e desarma a verificação de IAP no app. Agora está explícito
    que `deploy.sh` é o caminho de **mudança de env**, e só.
  - **`docs/operations_runbook.md`** ganhou a mesma distinção, para que a seção de
    `IAP_AUDIENCE` não seja lida como "todo deploy precisa de `.env.prod`".
  - **`ARCHITECTURE.md`** — a árvore de módulos não listava `reconcile_check.py` nem
    `release.py`, ambos criados nesta sessão.

### Added
- **`docs/iam_setup.md` ganhou a seção das service accounts de CI.** As cinco identidades
  keyless (WIF) existiam **apenas** nos cabeçalhos dos workflows — uma lacuna pré-existente
  que hoje ficou maior, quando adicionei a quinta. A tabela é índice; o cabeçalho do
  workflow segue sendo a fonte de verdade dos comandos, de propósito, para que concessão e
  uso não se separem.

### Nota — uma service account órfã, encontrada na varredura
`sa-dashboard-smoke-ci` **existe**, tem a variável `GCP_SMOKE_SERVICE_ACCOUNT` configurada
e binding WIF ativo — mas **nenhum workflow a referencia** (verificado 2026-08-20). É
remanescente do smoke test removido junto com a UI Dash. Acesso keyless permanente que nada
usa é acesso que vale remover. **Não removi** — apagar identidade em produção é decisão do
operador; está registrado no `docs/iam_setup.md` com o aviso.

---

## [1.24.28] - 2026-08-20

### Changed
- **Duas camadas de cobertura, em vez de um número só.** O portão rearmado em v1.24.27
  ficou a 99% com **7 linhas de folga** — apertado a ponto de um único `except` defensivo
  bloquear merge. E um portão que atrapalha toda hora acaba baixado às pressas, que foi
  exatamente como ele virou decorativo antes.

  **Camada 1 — piso absoluto, 99% → 98%** (`make test`). A função dele é impedir
  **decaimento silencioso**, não policiar PR individual. O piso é **proporcional ao tamanho
  do repo**: com ~6,8k statements, 98% ainda pega uma feature sem teste (~77 statements) e
  deixa de tropeçar em ruído de uma linha. `precision = 2` continua sendo o que faz 98
  significar 98.

  **Camada 2 — cobertura do diff** (`make coverage-diff`, via `diff-cover`): **≥90% das
  linhas que o branch mudou**. Esta é a que de fato exige *"escreveu código, escreveu
  teste"*.

  O piso pergunta "o repositório inteiro segue bem coberto?" — pergunta que **enfraquece
  conforme o repo cresce**, já que a mesma feature sem teste mexe menos no total a cada mês.
  A cobertura do diff pergunta "você testou o que acabou de escrever?", que não decai, e
  **nunca cobra do PR um buraco que ele não criou** — como as ~20 linhas descobertas da
  `serving/attribute_engineering.py`, que está **congelada**.

  A lacuna entre as duas foi demonstrada, não suposta: **6 linhas novas sem teste levam o
  total de 99,12% para 99,04% — o piso PASSA, e a cobertura do diff REPROVA com 16%.**

  No CI a camada 2 roda **só em pull request** (num push para `main` o diff é o que acabou
  de ser mergeado e já foi checado no PR). O checkout ganhou `fetch-depth: 0`, sem o qual
  não há base para comparar. Sem Codecov, sem conta, sem token — `diff-cover` é dependência
  de dev e roda dentro do próprio job.

---

## [1.24.27] - 2026-08-20

### Fixed
- **O portão de cobertura não gateava — agora gateia.** `--cov-fail-under=99` comparava a
  cobertura **arredondada**:

  ```python
  round(total, precision) < fail_under     # precision default = 0
  round(98.79, 0) == 99  →  99 < 99  →  False  →  passa
  ```

  Na prática o portão de "99%" exigia **≥98,5%**, e a linha
  `FAIL Required test coverage of 99% not reached` que aparecia no log do CI era
  **cosmética** — o job seguia verde. Comprovado pelo extremo: **0,38% de cobertura ainda
  saía com exit 0**. Sem ninguém perceber, a cobertura total já tinha escorregado para
  **98,79%**.

  Correção: `precision = 2` em `[tool.coverage.report]`, com a explicação ao lado. Agora
  99 quer dizer 99. Verificado nos dois sentidos: 0,38% → exit **1**; 99,12% → exit **0**;
  limiar inatingível de 99,5 → exit **1**.

### Added
- **17 testes cobrindo guardas que nunca tinham sido exercitadas**, subindo a cobertura de
  98,79% para **99,12%** (60 linhas descobertas, margem de 7 até o teto). Escolhidos por
  serem **rejeições e caminhos fail-closed** — onde um defeito silencioso é mais caro —
  e não por serem fáceis de cobrir:

  - **`webapi/routes.py`** — o 503 quando a allowlist de editores não pôde ser confirmada
    (allowlist vazia significa "aberto a qualquer chamador IAP" **por design**, então uma
    leitura vazia que na verdade é "indisponível" jamais pode ser confundida com ela);
    `can_edit` virando `false` quando a consulta falha; e as três rotas de agrupamento
    exigindo editor.
  - **`serving/curation.py`** — a rejeição de eixo com erro de digitação (a docstring cita
    `'ocluto'` pelo nome: armazenado em silêncio, deixaria em exibição um produto que o
    pesquisador quis ocultar); banco desconhecido, que é a **única** camada que valida isso;
    e as quedas `NotFound`/`BadRequest` que significam "nada armazenado ainda" — deliberadamente
    estreitas, para que uma falha transitória do BigQuery nunca apague a anotação de um
    pesquisador.
  - **`doctor.py`** — as saídas consultivas: uma sonda que não consegue responder degrada
    para uma linha informativa, nunca derruba o relatório inteiro nem reporta verde falso.

  **Não** cobri `serving/attribute_engineering.py` (20 linhas, a maior fatia restante):
  é a Engenharia de Atributos, congelada e oculta da UI. Testar código congelado só para
  subir número é enchimento.

---

## [1.24.26] - 2026-08-20

### Added
- **`embrapa reconcile-check`** — responde com medição a pergunta que o lembrete mensal
  fazia por palpite: *"algum ano antigo mudou na fonte?"*.

  A ingestão de IBGE/BCB é **delta**: o nightly só re-consulta uma janela recente, então
  uma correção publicada num ano **antigo** nunca é vista. O `reconcile` existe para isso,
  mas é caro, e até agora a decisão de rodá-lo era um chute mensal.

  O comando é **somente leitura** — não ingere, não corrige, não escreve. Compara o que as
  fontes servem HOJE contra o que está no Bronze, restrito a dado velho o bastante para a
  janela delta nunca tocar. Sai com **1** se algo divergiu (dá para um workflow gatilhar
  em cima), **0** se não, e informa quantos pontos conferiu.

  **IBGE PEVS: célula a célula, no grão que armazenamos** (município × produto × variável,
  nível `n6`). Deliberadamente **não** compara totais nacionais: o IBGE suprime células
  municipais pequenas por confidencialidade, e um agregado divergiria por motivo que não é
  revisão. **BCB: exaustivo** — uma requisição ao SGS devolve a série inteira, então todo
  ponto anterior à janela de rewind é conferido, não amostrado.

  **COMEX fica fora de propósito:** o check de ETag por arquivo já re-detecta revisão de
  qualquer ano toda noite, então `reconcile` não acrescenta nada para ele.

  Primeira execução real: **19.658 pontos conferidos, zero divergências**.

### Changed
- **O lembrete mensal (`reconcile-reminder.yml`) agora lidera com o check.** Em vez de
  descrever quando um `reconcile` *seria* justificado e pedir que o operador julgue, a
  issue manda rodar `embrapa reconcile-check` e colar os números. A premissa original —
  registrada no workflow e no `CLAUDE.md` — era que nenhum pré-check barato seria viável
  para IBGE/BCB. Isso vale para o histórico **inteiro**, mas não para uma amostra bem
  escolhida (~20k pontos em ~2 min), e para o BCB não vale de forma alguma. Texto corrigido
  nos dois lugares.

---

## [1.24.25] - 2026-08-20

### Changed
- **`eslint-plugin-react-hooks` 5 → 7 e `globals` 15 → 17** (PRs #261 e #266 do Dependabot,
  incorporados aqui porque o bump do plugin **não passa sozinho**: as regras novas reprovam
  código existente, e mergear o bump sem as correções deixaria o CI vermelho).

  O react-hooks 7 traz o conjunto de regras da era React Compiler e apontou **9 erros reais**
  em 4 regras. Nenhum foi silenciado por conveniência — cada um foi julgado individualmente.

### Fixed
- **`react-hooks/static-components` — componentes criados durante o render (2 casos reais).**
  `Group` (em `MetricConventions.jsx`) e `Legend` (em `ViewCuratedAnalyses.jsx`) eram definidos
  dentro do corpo do componente pai. Como o tipo do componente é **novo a cada render**, o React
  não atualizava: descartava e remontava a subárvore inteira toda vez. Os dois não capturam nada
  do escopo pai (recebem tudo por props), então foram içados para o escopo de módulo — correção
  real, comportamento preservado.
- **`react-hooks/immutability` — `Donut.jsx`.** A geometria das fatias usava um acumulador
  mutável (`acc += …`) dentro do render. Extraída para `donutSlices()`, função pura de escopo de
  módulo — some a mutação em render e a geometria fica testável isoladamente. No caminho, uma
  regressão que eu mesmo introduzi e que o **lint não pegou**: a legenda usava `val(d)`, que
  passou a existir só dentro do helper (`no-undef` está desligado no projeto por causa dos
  globais `window.*`). Virou `sliceValue(d, valueKey)`, compartilhado pelos dois — sem isso a
  legenda mostraria `NaN%`.
- **`react-hooks/refs` — `_base.jsx`.** `onClickRef.current = onClick` era escrito **durante o
  render**. Movido para um efeito sem array de dependências (roda depois de todo render). Nada
  se perde: o ref só é lido a partir de um clique do usuário, que nunca acontece antes do React
  ter aplicado o efeito. Coberto pelo teste de regressão que já existia em `_base.test.jsx`.

### Nota — 3 dos 9 NÃO eram defeitos, e foram anotados em vez de "corrigidos"
- **`static-components` × 2 em `MainScreen.jsx`:** `Comp` e `ViewComponent` são **buscados no
  registry de visões** (`window.viewComponent(id)`), não criados no render — a regra não
  distingue as duas coisas. A identidade só muda quando o pesquisador troca de visão, e remontar
  nessa troca é o comportamento pretendido: cada visão tem seus próprios fetches e estado local,
  e não deve herdar os da anterior.
- **`set-state-in-effect` × 1 em `_base.jsx`:** o `if (failed) setFailed(false)` é guardado, então
  dispara no máximo uma vez por recuperação e o passe seguinte já não faz nada — não é a cascata
  que a regra combate. Também não é estado derivado: registra o resultado de uma chamada
  imperativa a um sistema externo (Plotly), que é exatamente o papel de um efeito.

  Os três levaram `eslint-disable-next-line` **com a justificativa escrita ao lado**. Reescrever
  o código para agradar a regra deixaria os dois piores.

### Verificação
Lint 0 erros com o plugin novo, 792/792, build limpo — e conferido **no build servido**, porque
esta versão mexe em ciclo de vida do Plotly e em dois componentes de UI: strip de convenções com
os 4 grupos e 14 botões, troca de moeda propagando até os gráficos (`US$ 1.210.169.184`), e o
donut com 8 formas e legenda `54% / 18% / 15% / 10% / 3% / 0%` — sem `NaN`.

`ViewCuratedAnalyses.jsx` não tem teste dedicado (é a Engenharia de Atributos, congelada e
oculta da UI); ali o hoist é mecânico e a verificação é lint + build.

---

## [1.24.24] - 2026-08-20

### Changed
- **maplibre-gl 4.7.1 → 6.4.1** — o bump reprovado em v1.24.22 agora entra, com a causa raiz
  entendida. Eram **duas** falhas independentes, e a nota do v1.24.22 acertou o sintoma e
  **errou o diagnóstico** (ver a correção abaixo).

  **(1) O `TypeError`.** O maplibre 5+ é ESM puro com ~85 exports **nomeados** e **sem
  `default`**. O componente fazia `(await import('maplibre-gl')).default` → `undefined` →
  `undefined.Map`, exatamente o `Cannot read properties of undefined (reading 'Map')`
  observado. E como a única coisa referenciada era um export inexistente, o Rollup removia a
  biblioteca inteira por tree-shaking — daí o chunk cair de 786 kB para 514 bytes. Corrigido
  usando o **namespace** do módulo.

  **(2) O worker, que só apareceu depois.** Resolvido o import, o mapa **continuava cinza**:
  `isStyleLoaded()` e `loaded()` ficavam `false` para sempre e **nenhum evento `idle`**
  chegava. O maplibre 5+ roda o geojson-vt num **module worker** publicado como arquivo
  separado, e resolve a URL dele em runtime como irmão do próprio `import.meta.url` — uma URL
  que o bundler não enxerga, então o Vite nunca emitia o arquivo. A requisição caía no
  fallback de SPA (index.html), morria no MIME check, e o worker nunca subia. Corrigido com
  `?worker&url` + `maplibregl.setWorkerUrl()`, mais `worker: { format: 'es' }` no
  `vite.config.js`.

  Precisa ser `?worker&url` e **não** `?url`: o worker importa um irmão
  (`./maplibre-gl-shared.mjs`, 482 kB). O `?url` copia um arquivo só, verbatim, e o import
  relativo aponta para um asset inexistente.

  Verificado no **build servido** e no **dev server**: worker sem erro, `isStyleLoaded()`
  true, **31 UFs renderizadas**, `fill-color` como `match` de 57 entradas no primeiro
  carregamento, popup de hover ("PA · Pará · 2,9 bi R$") e controles de zoom intactos.
  Bundle: chunk maplibre 786 → 980 kB, mais um worker de 470 kB (no 4.x esse código vinha
  inline como blob dentro do bundle único).

### Fixed
- **Correção da nota do v1.24.22.** Aquela entrada atribuiu a falha ao `manualChunks` do
  `vite.config.js` "não acompanhar" o maplibre 5+. Está **errado**: o `manualChunks` só trata
  `plotly` e `react` e nunca menciona maplibre — o chunk vem do code-splitting automático do
  `import()` dinâmico. As causas reais são as duas acima. A nota original ficou preservada
  como registro histórico, mas mandaria o próximo leitor para o caminho errado.

### Added
- Terceiro teste em `BrazilChoropleth.test.jsx`: trava a **ordem** `setWorkerUrl` → `new Map()`.
  O maplibre sobe o pool de workers no primeiro `new Map()`, então um `setWorkerUrl` que chegue
  depois é ignorado e a biblioteca volta a adivinhar a URL — de novo com o mapa em branco. O
  mock também deixou de expor `default`, espelhando o ESM real: um mock com `default` deixaria
  passar um componente que quebra contra a biblioteca de verdade. 792/792.

---

## [1.24.23] - 2026-08-20

### Fixed
- **Coroplético "Distribuição por UF" nascia cinza.** Ao abrir a Geografia o mapa vinha todo
  na cor de "sem dado"; trocar a métrica (Valor → Quantidade) fazia as cores aparecerem, e
  voltar para Valor as mantinha. Não era a métrica: era a **ordem de carregamento**.

  O `paint()` desistia em silêncio em duas condições **transitórias** — o estilo do maplibre
  ainda assentando, e a camada `uf-fill` ainda não criada (ela nasce no `map.on('load')`,
  assíncrono). Na prática a API responde ANTES do mapa terminar de carregar, então o efeito
  de dados rodava exatamente nesse intervalo e saía sem pintar. Como só uma mudança de
  `data`/`valueKey` re-disparava o efeito, aquele instante virava **permanente** — e mexer no
  seletor de métrica era a única coisa que refazia a pintura com tudo já pronto.

  O `map.on('load')` também pintava a partir do próprio closure, congelado no PRIMEIRO render,
  quando `data` ainda estava vazio: pintava o cinza de "sem dado" e nada o corrigia depois.

  Agora `paint()` **adia em vez de desistir** (`map.once('idle', paint)`, que se remove
  sozinho — nunca empilha handlers), o `load` apenas sinaliza prontidão via `layerReady`, e
  esse estado entra nas dependências do efeito, que repinta com o dado ATUAL. Verificado no
  build de produção: `fill-color` deixa de ser o cinza plano `"#eef0ef"` e passa a ser uma
  expressão `match` com as 27 UFs, no primeiro carregamento, sem tocar em nada.

### Added
- `frontend/src/charts/BrazilChoropleth.test.jsx` — dois testes de regressão que reproduzem a
  ordem real (dado antes do `load`; estilo ainda assentando) com um mapa falso. Ambos **falham
  no código antigo** e passam no corrigido. 791/791 no total.

---

## [1.24.22] - 2026-08-20

### Changed
- **Plotly 2 → 3.** Sem mudança de código: 789/789, lint e build limpos. Verificado **no build
  de produção**, não só no dev server — série histórica 1986-2024, rosca de composição, mapa de
  calor e os três gráficos da Geografia, com dado real e zero erros no console.

### Nota — maplibre 4 → 6 REPROVADO, e por quê
O bump **quebra o coroplético em produção**, e passa despercebido por tudo que normalmente
usamos para aprovar:

    [choropleth] maplibre init failed:
      TypeError: Cannot read properties of undefined (reading 'Map')

Testes (789/789), lint e `vite build` passam. **No dev server o mapa renderiza normalmente** —
o Vite serve os módulos direto. Só o `dist` servido de verdade expõe a falha: a biblioteca não
entra no pacote. O sinal estava no tamanho — o chunk do maplibre cai de **786 kB para 514
bytes** e o `index` não cresce; os 786 kB simplesmente desaparecem. O maplibre 5+ mudou de
arquitetura e o `manualChunks` do `vite.config.js` não acompanha.

Revertido para 4.7.1. Reabrir exige ajustar o bundling primeiro, e **validar no build**, nunca
no dev server.

Registro de método: cheguei a suspeitar que o maplibre 6 apagava as cores do coroplético.
Comparei com o 4 antes de acusar — a aparência é idêntica, então **não era regressão**. O
coroplético renderiza sem preenchimento por cor nas DUAS versões, o que confirma em navegador
o item que a auditoria de 2026-06 deixou em aberto. É um defeito pré-existente, separado deste
PR.

## [1.24.21] - 2026-08-20

### Changed
- **React 18 → 19** (`react`, `react-dom`, `@testing-library/react` 16.1 → 16.3). **Nenhuma
  linha de código da aplicação precisou mudar** — a suíte passou 789/789 e o `vite build`
  saiu limpo já na primeira tentativa.

  Verificado **no navegador**, não só nos testes, porque teste unitário não vê renderização:
  a Visão geral do PEVS carregou com dado real (KPIs, sparklines, série histórica 1986-2024 no
  Plotly, rosca de composição, mapa de UF, painel de qualidade), sem um único erro no console.
  É o primeiro dos quatro majors que a política do #256 passou a entregar individualmente.

### Nota — o major que NÃO foi feito
**eslint 9 → 10 está bloqueado a montante.** O `eslint-plugin-react@latest` continua em 7.37.5,
com peer `^3 || … || ^9.7` — sem suporte a eslint 10. Fazer o bump exigiria `--legacy-peer-deps`,
que mascara uma incompatibilidade real em vez de resolvê-la. Fica esperando o upstream; foi
exatamente este conflito que quebrava o `npm ci` no PR agrupado que motivou a mudança de política.

## [1.24.20] - 2026-08-20

### Changed
- **Node 22 → 24 (LTS)** em `.nvmrc`, `deploy/webapi/Dockerfile` e `docs/testing.md`, juntos —
  que é a única forma segura de mover essa versão. Como o `.nvmrc` virou fonte única na
  v1.24.7, o CI (`ci.yml` e `release.yml`, via `node-version-file`) acompanha sozinho.

  **Verificado antes de mudar, não depois:** suíte do frontend **789/789** e `vite build`
  limpo no node 24, com o `npm ci` refeito do zero. Manutenção deliberada, não resgate — o
  node 22 tem suporte até abril/2027; a motivação é não repetir a defasagem em que o
  Dockerfile constrói o bundle de produção num runtime que nenhum teste exercita.

## [1.24.19] - 2026-08-20

**O Service ficou defasado do Gold que ele lê, e derrubou as views de cruzamento.**

### Fixed
- **Incidente (resolvido no mesmo dia):** o `dbt build` da v1.24.18 publicou as linhas
  `pam`/`ppm` no `gold_produto_agrupamento` de produção, mas o Service seguia na v1.24.14 —
  cuja `produto_catalog()` indexava um dicionário fixo `pevs/comex/comtrade` por
  `c[r.source]`. A primeira linha `pam` levantava `KeyError` e **todas as views multi-fonte
  respondiam 500**. Reproduzido contra o crosswalk real antes de corrigir; Service atualizado
  para v1.24.18 e verificado.

  A causa não foi o código: **a correção do `KeyError` estava no próprio PR que quebrou**. Foi
  a assimetria de entrega — mudanças de dbt chegam à produção no instante do build, mudanças de
  Service só no deploy manual —, que abre uma janela em que o Gold já mudou e o código que o lê
  ainda não.

### Added
- **Workflow `Deploy webapi service`**: a cada merge no `main` que toque
  `src/embrapa_dashboard/**`, `frontend/**`, `pyproject.toml`, `uv.lock` ou `deploy/webapi/**`,
  reconstrói a imagem e aponta o Service com `gcloud run services update --image` cirúrgico —
  env, secret, SA de runtime, escalonamento e anotações do IAP persistem. Depois **lê o Service
  de volta** e falha se a imagem, qualquer env var crítica ou o `iap-enabled` não tiverem
  sobrevivido.

  Fecha a mesma classe que o `ingestion-job-deploy.yml` fechou para o Job — que existia porque
  aquela imagem tinha ficado um mês atrás do `main`. Os dois artefatos agora se mantêm no HEAD
  sozinhos.

  Requer configuração GCP one-time (identidade `sa-webapi-deploy-ci` + variável
  `GCP_WEBAPI_DEPLOY_SERVICE_ACCOUNT`), documentada no cabeçalho. **Enquanto a variável não
  existir o job pula** (verde), então o merge não muda nada.

## [1.24.18] - 2026-08-20

**PAM e PPM entram na ponte entre fontes.** A castanha-de-caju passa a cruzar quatro fontes,
com produção **extrativa (PEVS)** e **cultivada (PAM)** disponíveis no mesmo eixo.

### Added
- **`gold_pam_production` e `gold_ppm_production` unidos ao `gold_produto_agrupamento`** — a
  "coordinated change" que o próprio modelo reservava: união no crosswalk, `pam`/`ppm` no
  `accepted_values`, e os buckets no `seam_base.produto_catalog`.

  **Não altera cálculo nenhum existente.** Toda view multi-fonte pede suas fontes **pelo nome**
  (`_codes(agrupamento_id, 'pevs')` no coeficiente de exportação; `'comex'`/`'comtrade'` no
  market share), então nada soma entre fontes de produção pelas costas do pesquisador. O que
  muda é a **escolha**: a camada multi-fonte é orientada a séries, então PAM e PPM viram séries
  que o pesquisador coloca no eixo ao lado do PEVS e decide, olhando as curvas, se extrativo e
  cultivado se comparam lado a lado ou se somam.

  Uma métrica agregada "extrativo + cultivado", se algum dia for desejada, terá de ser uma
  métrica **nomeada e opcional** — nunca uma mudança silenciosa num denominador existente.

### Fixed
- **Adicionar um banco à ponte não pode mais derrubar as views multi-fonte.** Os buckets do
  `produto_catalog` eram um literal `pevs/comex/comtrade` indexado por `c[r.source]`, então a
  primeira linha de uma fonte nova levantaria `KeyError` e derrubaria **todas** as views de
  cruzamento. Agora derivam de `sqlbuild.GOLD_CODE_SOURCES` (a mesma fonte única que o gate de
  visibilidade e o check de órfãos já usam), e cada agrupamento carrega uma lista — vazia
  quando for o caso — para toda fonte conhecida. O `_codes` também passou a usar `.get`: uma
  fonte desconhecida devolve "sem códigos" em vez de 500.

## [1.24.17] - 2026-08-19

**A cota do COMTRADE é cobrada por CHAMADA, e cada chunk era exatamente uma.** Medido antes
de otimizar — e a medição descartou a otimização que eu vinha recomendando.

### Changed
- **`REPORTER_BATCH_SIZE` 8 → 16** (`comtrade/pipeline.py`): uma re-busca completa cai de
  **864 para 432 chamadas**, passando a caber numa única janela diária (~500) em vez de exigir
  duas.

  A medição que orientou isso: sobre uma corrida mundial completa de 2026-08, as respostas
  reais tiveram média de **9,5 mil linhas** e pico de **35,8 mil**, contra um cap de **100 mil**
  por chamada. O splitter adaptativo, portanto, **nunca dispara** — cada chunk é uma chamada, e
  é o tamanho do lote de reporters, não o splitter, que determina o custo de cota.

  16 mantém margem larga (pico projetado ~72 mil, 72% do cap) e um lote que eventualmente
  estourar continua protegido pelo splitter. **24 projetaria 107 mil, acima do cap**, passando
  a pagar splits e devolvendo o ganho — por isso 16, não mais.

  ⚠ Trocar esta constante **invalida todos os raws arquivados**: o basename é hash do conjunto
  de reporters, então o agrupamento novo não casa com nada e a história inteira é re-buscada.
  Feito agora justamente porque a ampliação de escopo de coco/caju **já obrigava** uma
  re-busca completa — a migração sai junto, e pela metade do custo.

### Nota — a otimização que NÃO foi feita
Vinha recomendando um *re-fetch dirigido*: buscar só os códigos adicionados, em vez do chunk
inteiro. A medição mostrou que ela **não reduziria a cota em nada** — 864 chunks continuariam
sendo 864 chamadas, só com respostas menores. O gargalo era o número de chamadas, não o volume
por chamada. Registrado para não ser reproposta sem novo dado.

Os três testes que fixavam o lote em 8 passam a derivá-lo da constante: testam a lógica de
particionar, não o valor, e não quebram na próxima calibragem.

## [1.24.16] - 2026-08-19

### Fixed
- **A série do coco dessecado terminava em 2014** (`config.py`, `comex_ncm_succession.csv`).
  A v1.24.15 ingeriu `08011110` e `08011190` supondo que `08011100` fosse o código
  pré-revisão sendo desdobrado — **é o contrário**. Os dados provam: os dois rodam de 1997 a
  2014 e param; o `08011100` assume de 2014 em diante. Foi uma **consolidação**, não um
  desdobramento.

  Isso importava porque a incerteza que me fez excluí-lo não existia: um desdobramento exige
  escolher um alvo entre vários (daí a hesitação), mas uma consolidação tem alvo **inequívoco**.
  Os três agora são ingeridos e a seed mapeia o par aposentado em `08011100`, deixando a série
  contínua **1997–2026** em vez de sumir em 2014.

  O catálogo acompanha: `08011100` (atual) entra, `08011110`/`08011190` saem — seu dado é
  normalizado para o atual, então nunca teriam linha própria na Gold e ficariam como lacuna
  permanente no check `Catalog → Gold arrival`.

### Nota
`gold_produto_agrupamento` continua sem `pam`/`ppm` — é **deliberado e documentado** no próprio
modelo ("RESERVED for when PAM cross-source linkage is wired in, not a bug"). Os produtos de PAM
cadastrados aqui (castanha de caju, coco-da-baía) já têm dado na Gold e aparecem nas visões de
banco único; entram no cruzamento quando essa fiação for feita.

## [1.24.15] - 2026-08-19

**Coco e Castanha-de-caju eram agrupamentos vazios; a madeira manufaturada era escopo
excluído de propósito.** O check `Catalog → Gold arrival` apontou 95 produtos cadastrados sem
dado — investigados um a um, deram dois diagnósticos opostos.

### Added
- **Coco e Castanha-de-caju agora existem de verdade.** Os dois apareciam na lista de
  agrupamentos do dashboard com **zero dado de qualquer fonte** — um pesquisador que
  escolhesse qualquer um via nada, sem explicação. Nada no `config.py` documentava exclusão,
  diferente da madeira: era lacuna, não decisão.

  Escopo ampliado nas quatro fontes: **PEVS** `3404` (castanha-de-caju extrativa), **PAM**
  `40143` (castanha de caju) + `40145` (coco-da-baía), **COMEX** 6 NCMs e **COMTRADE** 5 HS6.
  A castanha-de-caju passa a ter as duas óticas — extrativa e cultivada — que é exatamente o
  cruzamento que o painel existe para permitir. Custo medido: ~1,7× no Gold do COMTRADE,
  contra os 15,8× que a madeira manufaturada custaria.

  Duas decisões de granularidade registradas no próprio `config.py`: **`40330` ("Caju", o
  pseudofruto) fica de fora** — é produto diferente da castanha, e juntá-los no mesmo
  agrupamento confundiria fruta com noz; e **`08011100` (NCM pré-revisão) não é ingerido** —
  seu desdobramento em "sem casca/ralados" vs "outros secos" não tem lado dominante óbvio, e
  uma linha de sucessão precisa afirmar um. Chutar seria fabricar história, então o coco começa
  na revisão até um pesquisador decidir o mapeamento.

### Changed
- **90 códigos de madeira manufaturada removidos do catálogo do COMTRADE.** São exatamente os
  que o `config.py` documenta como excluídos — *"manufactured-wood articles (móveis/marcenaria)
  that polluted the whole-chapter scope and are not comparable to PEVS extractive output"*.
  Mantê-los cadastrados fazia o dashboard prometer dado que o desenho decidiu não ter, e o
  check os apontaria como lacuna para sempre.

  Eles apareciam com dado até ontem por **resíduo**: o backfill de 2026-06 tinha escopo mais
  largo, e os anos nunca re-buscados desde então ainda carregavam aquelas linhas. A retomada
  do COMTRADE re-buscou todos os anos assentados e o dedupe por *latest batch* as substituiu —
  terminando de aplicar a migração para totals-only que estava pela metade.

  O catálogo do COMEX já estava alinhado (zero produtos sem dado), tendo passado pela migração
  de granularidade em 02/07. O do COMTRADE era o pendente.

## [1.24.14] - 2026-08-18

### Fixed
- **A tela prometia que uma edição valia "em alguns minutos" — erra por até um dia**
  (`ViewCadastroProdutos.jsx`). Os marts de serving aplicam o gate de visibilidade no **build**
  (`hidden_code_predicate`), e a prod se reconstrói no agendamento **diário** do
  `dbt-build-prod` (`cron: '30 11 * * *'` = 08:30 BRT). Um pesquisador que ocultasse um produto,
  esperasse cinco minutos e continuasse vendo-o nos gráficos concluiria — com razão — que o
  controle está quebrado.

  As cinco ocorrências passam a nomear a cadência real: confirmação de ocultar (individual e em
  lote), o aviso anexado aos toasts de salvar/renomear, e a legenda de ajuda. Teste novo trava a
  promessa, para "alguns minutos" não voltar.

- **A ajuda de "Adicionar produto" prometia ingestão para qualquer fonte**, mesmo agora que a
  tela já distingue por banco (v1.24.9). O texto passa a dizer que o produto entra como
  *pendente de ingestão* nas fontes dirigidas pelo cadastro e como *sem dados* nas demais, cujo
  escopo vem da configuração do pipeline.

## [1.24.13] - 2026-08-18

**Limpar uma anotação pela tela tinha parado de funcionar** — regressão introduzida hoje,
encontrada testando as ações do Cadastro à mão.

### Fixed
- **`''` no campo ✎ voltou a apagar a anotação** (`webapi/routes.py`). Duas mudanças se
  anularam: o writer passou a **preservar** um `descricao_produto` omitido (v1.24.8, para que
  uma edição não relacionada não apague a nota do pesquisador), enquanto a rota já colapsava
  `''` → `None` para **todos** os campos. Juntas: `None` virou "mantenha" e `''` virou `None`,
  então a nota limpa **reaparecia** na recarga — sem erro, sem aviso e sem caminho para
  removê-la.

  `_coerce_str_fields` ganhou `keep_blank`, e `descricao_produto` entra nele: para os demais
  campos em branco continua significando ausente (é o que faz o 400 de campo obrigatório
  funcionar), mas para a anotação **ausente = manter, `''` = apagar**, e os dois sentidos
  agora atravessam a pilha inteira sem se perder.

  Vale o registro de como apareceu: os testes de unidade da preservação passavam (cobriam o
  writer) e os da rota também (cobriam a coerção). O defeito só existia na **junção** dos
  dois — e só apareceu ao limpar uma nota pela interface de verdade.

## [1.24.12] - 2026-08-18

**A cota diária do UN Comtrade responde 403, não 429 — e por isso paginava um humano.**
Descoberto na primeira execução real do backfill de escopo.

### Fixed
- **403 "Out of call volume quota" agora vira `ComtradeQuotaError`**
  (`comtrade/client.py`). O backfill rodou 1h39, arquivou **508 chunks** e então bateu a cota
  diária. A API sinaliza isso com **403**:

      {"statusCode":403,"message":"Out of call volume quota.
       Quota will be replenished in 19:07:31."}

  O cliente só mapeava **429** para cota, então o 403 caía em `ComtradeRequestError` — "not
  transient" — e a execução saía **1**, disparando o alerta vermelho de "unexpected —
  investigate" para a condição mais esperada e autocurável que existe nesse pipeline. Toda a
  infraestrutura para tratá-la bem já existia (a classe, o "pare e re-execute" do CLI, o
  código de saída limpo, o raw resumível); faltava só reconhecer o status certo.

  **Casado pela mensagem, não pelo status:** um 403 de chave revogada ou inválida continua
  sendo falha real e segue paginando — lavá-lo como "cota, tente depois" travaria a ingestão
  em silêncio para sempre.

  Nada se perdeu: os 508 chunks estão arquivados e a re-execução retoma exatamente os
  restantes. E como os já processados foram regravados com o `cmd_scope` atual, eles pulam —
  a retomada custa só o que falta.

## [1.24.11] - 2026-08-17

### Fixed
- **Um re-fetch por escopo ampliado logava DUAS razões, e uma era falsa**
  (`comtrade/pipeline.py`). A checagem de escopo da v1.24.10 entrou como *fall-through*, então
  um ano assentado re-buscado por escopo também imprimia *"recent year — re-fetching"* —
  visivelmente errado para, digamos, o ano 2000. Pego observando a primeira execução real de
  ponta a ponta. Agora é `else`: cada caminho imprime **uma** razão, e a correta. O
  comportamento sempre esteve certo; o log é que desorientava quem fosse diagnosticar o gasto
  de cota.

## [1.24.10] - 2026-08-17

**A última fonte sem defesa contra ampliação de escopo, e uma rede que cobre as futuras.**

### Fixed
- **COMTRADE agora retroage a história quando um produto é adicionado**
  (`comtrade/pipeline.py`). Um ano "assentado" cujo raw já existia era pulado para sempre —
  correto enquanto o escopo é estável, e **errado** no instante em que um produto entra: o
  objeto arquivado só contém os códigos pedidos na época, então o produto novo apareceria
  apenas a partir da janela de re-fetch recente. Truncamento silencioso de história, do tipo
  que o pesquisador não tem como perceber.

  O `cmd_scope` **já era gravado** na proveniência do raw (confirmado: 400/400 objetos
  amostrados o carregam) — faltava consultá-lo. Agora um ano assentado é re-buscado quando o
  escopo gravado não cobre os códigos configurados.

  **Deliberadamente unidirecional:** só códigos *adicionados* disparam trabalho. Remover ou
  reordenar deixa o superconjunto arquivado perfeitamente utilizável (o Silver filtra), e
  re-buscar por isso queimaria a cota diária à toa. Objeto sem `cmd_scope` gravado não dispara
  nada — não dá para saber o que ele cobria, e chutar "re-buscar" re-cobraria o acervo inteiro
  por um palpite.

  Com isso as três famílias de pipeline finalmente cumprem a mesma promessa, cada uma pela
  economia da sua fonte: IBGE re-consulta o SIDRA em janela completa quando um produto está
  ausente do Bronze; COMEX re-filtra o raw arquivado quando o fingerprint do filtro muda (sem
  tocar na fonte); COMTRADE re-busca o ano assentado quando o `cmd_scope` ficou defasado.

### Added
- **Check `Catalog → Gold arrival` no `embrapa doctor`**: produtos cadastrados sem dado
  nenhum na Gold, agrupados por banco. É a rede **agnóstica de fonte** para a classe inteira
  — não importa *como* um banco ingere, só se o que o pesquisador cadastrou de fato apareceu.

  É o que faltava para que a falha do COMTRADE fosse visível: ela existia desde sempre e
  **nenhum** sinal a reportava. Um banco futuro, com mecanismo ausente ou quebrado, ganha a
  mesma proteção de graça — que é justamente o caso que nenhum teste por pipeline cobre.

  Consultivo (`ok=True`): um produto cadastrado há minutos está legitimamente vazio. Medido
  antes de construir para não repetir o erro do check de órfãos: **2 de 308** hoje, e os dois
  são exatamente os códigos de bambu do COMTRADE. Zero ruído.

## [1.24.9] - 2026-08-16

**Bambu entra no dashboard — e o teste prático do cadastro revelou uma promessa falsa na
tela.** Percorrido o fluxo real de ponta a ponta (criar agrupamento → cadastrar produtos
pelo formulário → conferir status), como um pesquisador faria.

### Added
- **Bambu no escopo de ingestão** (`config.py`): `14011000` (bambus para cestaria) e
  `20059100` (brotos de bambu) no COMEX; os SH6 equivalentes `140110` / `200591` no
  COMTRADE. Códigos confirmados na **referência HS oficial do UN Comtrade** e na
  **nomenclatura NCM do MDIC** — não deduzidos.

  Ingerido por **NCM explícita, não por heading**: cada SH6 de bambu tem um único NCM (sem
  desdobramento brasileiro), e as headings seriam largas demais — `1401` arrasta
  ratan/vime/junco, `2005` traria todo o capítulo de conservas vegetais. Escopo =
  matéria-prima agrícola; manufaturados de bambu (móveis, pisos, utensílios, celulose) ficam
  **fora**, pela mesma razão que a madeira largou o capítulo inteiro.

  Registro no catálogo de Curadoria feito **pela própria tela**, sob o agrupamento "Bambu".
  Nota de campo: **bambu não existe em nenhuma fonte do IBGE** (confirmado nas tabelas SIDRA
  289, 5457, 3939 e 74) — só vem do comércio exterior.

### Fixed
- **A tela de Cadastro prometia uma ingestão que nunca viria** (`ViewCadastroProdutos.jsx`,
  `webapi/seam_curation.py`, `ibge/catalog_resolver.py`). Ao cadastrar um código ainda não
  ingerido, o aviso dizia *"será buscado na próxima ingestão"* — e o status repetia
  *"Pendente de ingestão"* — para **qualquer** banco.

  É falso para COMEX e COMTRADE: o `catalog_resolver` é usado só pelos três pipelines do
  IBGE, e o escopo do comércio exterior vem da configuração. Um produto cadastrado ali fica
  "pendente" para sempre. E é falso para **todos** os bancos quando
  `catalog_authoritative_ingestion` está desligado — flag que o frontend sequer conhecia.

  Novo `catalog_driven_bancos()` reporta quais bancos um cadastro **de fato** dirige (o
  conjunto do IBGE ∩ flag ligado), exposto em `/api/catalog/entries`. Fora dessa lista a tela
  agora diz o que é verdade: status **"Sem dados"** e um aviso explicando que o escopo da
  fonte vem da configuração do pipeline, com o tom de alerta em vez do neutro que sugeria
  "aguarde". O código já raciocinava sobre isso no caso vizinho — havia um comentário
  dizendo que chamar um produto pausado de "pendente" *"would promise an ingestion that will
  never come"* —, mas o caso por banco tinha passado.

## [1.24.8] - 2026-08-16

**Dois diagnósticos que mentiam em silêncio**, achados na verificação final da sessão.

### Fixed
- **O check de órfãos do `doctor` contava tombstones, não órfãos** (`doctor.py`). Um órfão é
  uma remoção que **deixou dado para trás** — tombstone (`active=false`) **e** o código exato
  ainda presente no Gold do banco. Só esses são marcados pelo `mark-orphans`. Contando
  tombstones puros, uma remoção **limpa** (sem dado remanescente) nunca é marcada — e
  corretamente, não há o que expurgar —, então `removed > marked` virava o estado permanente
  após qualquer faxina.

  O resultado: o check avisava para sempre, culpava um passo de build que na verdade tinha
  rodado com sucesso (`detected=0`), e prescrevia um `mark-orphans` que era no-op garantido.
  Neste repositório, a migração dos catálogos de comércio de HS-4 para NCM-8/HS-6 em
  **02/07** deixou 20 tombstones limpos, e o alerta era 100% falso positivo desde então. O
  custo real não é o texto — é treinar o operador a ignorar a saída do `doctor`.

  A constante `GOLD_CODE_SOURCES` (banco → tabela Gold + coluna do código) saiu do `gateway`
  para o `serving/sql.py`, que é flask-free: os dois consumidores — a worklist de
  Descontinuados na UI e o check do `doctor`, que roda num `embrapa doctor` puro e por isso
  não pode importar o gateway — precisam concordar sobre o que é um órfão.

- **`frontend/package.json` estava em 1.11.0** contra um projeto em 1.24.7 — treze minors
  atrás, enquanto um comentário no `ViewAbout.jsx` afirmava que era "kept in sync". Ele é o
  fallback de pré-carga do número de versão, então a **primeira pintura** da página *Sobre*
  mostrava uma versão errada até `/api/source-meta` resolver. Sincronizado (manifest + os dois
  campos do `package-lock.json`) e agora **coberto por teste**, que falha se divergirem do
  `pyproject.toml` — a afirmação do comentário deixa de ser aspiracional.

## [1.24.7] - 2026-08-16

**A versão do node não estava declarada em lugar nenhum** — CI, Dockerfile e dev local
podiam divergir sem nada avisar, e divergiam.

### Added
- **`.nvmrc` (node 22) como fonte única**, lido agora pelo `ci.yml` e pelo `release.yml` via
  `node-version-file` em vez de `"22"` escrito à mão nos dois. O `deploy/webapi/Dockerfile`
  ganhou comentário amarrando o `node:22-slim` a ele. Antes, a versão aparecia hardcoded em
  três lugares independentes e em nenhum que uma máquina de desenvolvimento fosse ler.

  O sintoma que revelou isso: com node 25 local, os **36 testes do `AppShell` falham** com
  `localStorage.removeItem is not a function` — uma interação do jsdom, sem relação com o
  código — enquanto o CI, em node 22, fica verde. Um desenvolvedor perseguiria um bug que não
  existe, ou pior, ignoraria a suíte por considerá-la quebrada. Sob node 22 passam 787/787.

- **Nota em `docs/testing.md`** com o caminho para alinhar, inclusive sem gerenciador de versão
  (`brew install node@22`, keg-only, sem tocar no node global).

Fecha o outro lado da regra de node do #256: lá, impedir que a base do Dockerfile suba de major
sozinha; aqui, garantir que os três pontos concordem e que o dev local saiba qual é.

## [1.24.6] - 2026-08-16

**A data ao lado da versão, na página *Sobre*, não era a data da versão.**

### Fixed
- **A data exibida ao lado da versão passa a ser a data da release**
  (`ViewAbout.jsx`, `webapi/serializers.py`, novo `embrapa_dashboard/release.py`). Sob um único
  rótulo "Versão", a linha juntava a versão do app com a **data de refresh do Gold do PEVS** —
  então lia-se `v1.24.3 · 01 ago 2026` para um build publicado naquele mesmo dia. Dois problemas
  num campo só: a versão parecia velha, e a data falava por *um* banco entre cinco, escolhido
  silenciosamente (o PEVS é o mais parado; o PAM atualizou hoje).

  A data agora vem do `CHANGELOG.md` — a mesma fonte única que o `release.yml` já usa para
  compor o corpo da GitHub Release, então ela não tem como divergir do registro de release.
  Nada é gerado no build nem hardcoded: **versão sem seção no CHANGELOG simplesmente não tem
  data, e a UI mostra a versão sozinha** em vez de inventar uma. Substituir por "hoje"
  apresentaria um build antigo como recém-publicado — exatamente a desonestidade que este
  campo existe para remover.

  Frescor por banco continua sendo trabalho do hero, da *Saúde do sistema* e de *Dados*, que
  dizem a qual banco cada data pertence.

  O `CHANGELOG.md` passa a ser copiado para a imagem do webapi (fica em `/app`, ao lado do
  `pyproject.toml`; o pacote instala sob `/app/.venv/…`, então uma busca relativa ao `__file__`
  não o encontraria). Um teste roda contra o CHANGELOG **real** e falha se a versão publicada
  não tiver seção — guarda de que o checklist de release foi seguido.

## [1.24.5] - 2026-08-16

**Dependabot agrupava majors com patches, e o resultado é que nada entrava.** Três PRs
abertos (o mais antigo de 23/06) travados pelo mesmo motivo estrutural.

### Changed
- **Grupos do Dependabot restritos a `minor`/`patch`** (`.github/dependabot.yml`, os três
  grupos: github-actions, python, npm). Um bump breaking em qualquer ponto do grupo bloqueava
  **todos** os bumps seguros junto — o PR apodrecia e, um mês depois, ninguém distinguia mais o
  rotineiro do arriscado. Majors continuam chegando, agora como PRs **individuais**, um por
  dependência, cada um revisável e revertível sozinho.

  O caso concreto: o PR #242 empacotou `react` 18→19, `plotly.js` 2→3, `maplibre-gl` 4→6 e
  `eslint` 9→10 com uma dúzia de patches de rotina. Os três primeiros são breaking changes na UI
  **viva** (gráficos, coroplético, renderização); o `eslint` 10 ainda quebrava o `npm ci` de
  saída, por conflito com o peer range do `eslint-plugin-react`. Nada ali podia entrar, nem o
  que era seguro.

- **Base `node` do Dockerfile do webapi fixada no major** (mesmo arquivo), espelhando a regra
  que já existia para o `python`. `ci.yml` e `release.yml` rodam build e testes da SPA em
  **node 22**; um bump de major só no Dockerfile publicaria um bundle de produção compilado por
  um runtime que nenhum job de CI exercita. **A divergência é o risco — não o build falhar.** Um
  PR de node 26 ficou ~2 meses aberto exatamente por isso. Bumps de patch do major fixado seguem
  fluindo; mover de major é migração deliberada, mudando Dockerfile **e** os dois workflows
  juntos, de preferência para uma linha LTS.

## [1.24.4] - 2026-08-16

**A imagem do Job de ingestão ficou um mês atrás do `main` — e ninguém tinha como perceber.**
Descoberto ao disparar o Job manualmente para validar a v1.24.3.

### Added
- **Workflow `Deploy ingestion job`** (`.github/workflows/ingestion-job-deploy.yml`): a cada
  merge no `main` que toque `src/embrapa_dashboard/**`, `pyproject.toml`, `uv.lock` ou
  `deploy/ingestion/**`, reconstrói a imagem e aponta o Job para ela com um
  `gcloud run jobs update --image` cirúrgico — só a imagem muda, então env, o secret
  `COMTRADE_API_KEY`, a SA de runtime, `maxRetries` e o timeout persistem. **Nunca executa**
  o Job (a identidade de CI não recebe `run.jobs.run`); a próxima execução agendada pega a
  imagem. A tag é o SHA curto do commit, para que "qual commit o Job está rodando?" seja
  respondível pelo console — a defasagem passou despercebida justamente por não ser.

  Não entrou no `release.yml` de propósito: aquele workflow **desacopla build de deploy** por
  design, e não foi uma tag `v*` que defasou — foi o `main` andando à frente do Job. O
  precedente correto é o `dbt-build-prod.yml`, que já auto-roda contra prod no merge. Auto-deploy
  é seguro para *este* artefato: é batch, sem UI e sem sessão de usuário viva — a imagem nova só
  afeta a próxima execução, e o rollback é um `--image <anterior>`. O Service do webapi segue
  manual.

  Requer configuração GCP one-time (identidade dedicada `sa-ingest-deploy-ci` + variável
  `GCP_INGEST_DEPLOY_SERVICE_ACCOUNT`), documentada no cabeçalho do workflow. **Enquanto a
  variável não existir o job pula** (verde), então o merge não muda nada e o workflow se ativa
  sozinho depois.

### Contexto — o que a defasagem custou
O Job rodava a imagem `v1.17.0`, de 14/07, até 16/08. A correção de alertas transientes da
v1.19.0 nunca chegou à produção, então a execução mensal do UN Comtrade saía 1 e disparava
alerta vermelho nos dias 15/07 e 15/08 — em ambos os casos por 2 chunks com `HTTP 429`
rate-limited (`Retry-After` de 6s e 13s, ou seja `ComtradeTransientError`) contra 862 chunks
bem-sucedidos. O log de 15/08 prova a versão: a linha de resumo não traz o qualificador
`(all transient — expected)` que o código atual sempre imprime.

## [1.24.3] - 2026-08-16

**Segunda rodada da auditoria — verificação mais profunda e busca por bugs relacionados.**
Um achado ativo em produção e uma assimetria latente; três suspeitas foram investigadas e
descartadas (ver *Verificado*).

### Fixed
- **PAM e PPM ainda alertavam em falha transiente** (`cli.py`): a correção da v1.24.2 cobriu os
  comandos em chunks (`ibge-batch`/`comex`/`comtrade`) e os multi-fonte (`all`/`reconcile`), mas
  os de **disparo único** continuaram sem tratamento — a exceção subia crua e o typer saía 1.
  Dois deles têm gatilho próprio do Cloud Scheduler **habilitado em produção**
  (`embrapa-ingest-all-pam-monthly`, dia 2; `embrapa-ingest-all-ppm-monthly`, dia 3), usam o
  mesmo cliente SIDRA que levanta `SidraTransientError`, e a política de alerta observa o
  `result="failed"` do **job** — não os argumentos do comando. Ou seja: uma instabilidade do
  SIDRA nos dias 2 ou 3 disparava o mesmo e-mail vermelho de "falha inesperada" que um bug real.
  Novo `_transient_aware_exit` (gêmeo de disparo único do `_summarize_and_exit`) aplicado a
  `ibge`, `ibge-pam`, `ibge-ppm`, `bcb-inflation` e `bcb-currency`. Entra **por fora** do
  `pipeline_run`, então o log de eventos ainda registra a falha antes do código de saída ser
  rebaixado; qualquer exceção não marcada continua propagando intacta (saída 1, com traceback).

### Changed
- **`descricao_produto` agora é preserve-on-omit** (`serving/curation.py`): a escrita é um
  overwrite de linha inteira, e os dois eixos de ciclo de vida e o `sidra_tabela` já preservavam
  o valor armazenado quando omitidos — a anotação livre do pesquisador, não. Nenhum cliente vivo
  disparava isso (a UI reenvia a entrada inteira em todos os caminhos, e o
  `seed_catalog_from_env` é protegido pela deduplicação do `change_id` determinístico), mas a
  assimetria deixava um PATCH parcial de script/curl apagar anotações em silêncio — e uma nota
  digitada à mão, diferente de um eixo, não se recupera de um dropdown. `None` = omitido
  (preserva); `''` = limpeza explícita (grava), que é como o campo ✎ esvazia uma nota.

### Verificado (investigado, sem defeito)
- **Reescrita `EXISTS`→`JOIN` da detecção de órfãos** (v1.19.0): preserva a semântica —
  `tombstoned` tem exatamente uma linha por `(codigo_produto, banco)` (`_rn = 1`), então as
  quatro colunas do fan-out do join são idênticas e o `distinct` colapsa de volta a uma linha.
- **Leitura do Gold na detecção de órfãos não passa pelo gate de visibilidade** — correto e
  proposital: ocultar um produto não pode escondê-lo da detecção, senão "ocultar + remover"
  deixaria dado órfão invisível para sempre.
- **`auto_mark_orphans` escreve em log separado** (`catalog_lifecycle_log`, não
  `produto_catalog_log`): o detector automático não tem como sobrescrever linha de catálogo nem
  apagar anotação.

## [1.24.2] - 2026-08-16

**Correção dos 3 achados da auditoria da própria sessão (v1.19.0 → v1.24.1).** Nenhum causava
perda de dado nem expunha produto oculto; o segundo era silencioso.

### Fixed
- **Chunks do IBGE em lote nunca eram marcados como transientes** (`cli.py`): o `ChunkOutcome`
  do caminho de falha era criado sem `transient=`, então `ingest ibge-batch` e a fase IBGE do
  `reconcile` sempre saíam com código 1 e disparavam o alerta — mesmo numa queda de conexão do
  SIDRA, que se autocorrige na próxima execução. É justamente a falha que esse comando existe
  para sobreviver (janelas grandes), e COMEX/COMTRADE já marcavam. A direção do erro era segura
  (alerta a mais), mas a feature não funcionava na fonte transiente mais provável.
- **Coluna ausente fazia a ingestão abandonar o catálogo em silêncio**
  (`ibge/catalog_resolver.py`): a consulta passou a referenciar `ingestao`; numa tabela que
  ainda não tem essa coluna o `BadRequest` era engolido pelo `except` amplo do chamador e a
  ingestão caía para os códigos do `.env` — deixando de buscar o que o pesquisador cadastrou e
  buscando o que ele **pausou**, tudo com o job saindo 0 (nada alertava). Agora o resolver
  refaz a consulta **sem o filtro de pausa**, o que é exatamente equivalente: se a coluna não
  existe, nenhuma linha pode estar pausada. O caminho de leitura já tinha proteção análoga.
- **Renomear agrupamento fazia uma consulta extra por membro** (`serving/agrupamentos.py`):
  `_restamp_members` não repassava os dois eixos, então cada membro caía no ramo de preservação
  do writer e disparava um `_current_lifecycle` — apesar de a linha já ter sido lida. Num
  agrupamento grande (Madeira tem 226 entradas) isso somava ~20-25% a uma operação já lenta.
  Os eixos agora são repassados; a leitura tolera uma tabela pré-split (senão o rename passaria
  a quebrar nela, que seria a mesma classe de bug do achado anterior).

### Changed
- 6 testes novos fixam as três correções: falha transiente do IBGE sai 0 **e** uma não-transiente
  junto ainda sai 1; o resolver continua usando o catálogo quando a coluna falta (e o filtro de
  pausa está mesmo na consulta); o rename repassa `ingestao`/`visibilidade` e sobrevive à tabela
  antiga.

## [1.24.1] - 2026-08-16

### Changed
- **A legenda do Cadastro separa visualmente "o que se lê" de "o que se faz".** Antes as duas
  seções eram divididas só por um espaçamento e um título pequeno, e como a grade de duas
  colunas seguia igual dos dois lados, tudo lia como uma lista contínua. Agora cada metade é
  um painel delimitado (borda, fundo próprio e título com régua e contagem), com uma faixa
  lateral que carrega o tipo: **azul** para a referência (colunas) e **verde** para o que
  escreve (edições) — a mesma convenção de acento do bloco de convenções métricas.
- Títulos mais diretos: "O que cada coluna mostra" e "O que cada edição faz", no lugar de
  "As colunas" / "As edições".

## [1.24.0] - 2026-08-16

### Added
- **Legenda in-product no Cadastro de produtos**: "Como ler esta tabela e o que cada edição
  faz" — o que cada uma das 10 colunas representa e o que cada uma das 8 edições realmente
  provoca. Recolhida por padrão (mesmo padrão `<details>` da legenda de flags da Qualidade),
  então não empurra a tabela para baixo.
- As edições ganharam **etiquetas de consequência** — *reversível*, *pede confirmação*,
  *em lote* — porque o risco real varia muito entre elas e não dava para inferir da tela.
  A legenda é explícita justamente nos dois pontos mais fáceis de ler errado: **remover não
  apaga dado** (os dados ficam órfãos no Gold, só um operador apaga, com backup) e **ocultar
  não para a ingestão** (é só decisão de exibição). Fecha lembrando que o registro é
  somente-adição e que as mudanças valem na próxima atualização.

### Changed
- O card de introdução dizia que "o **Ciclo de Vida** controla a exibição" — desatualizado
  desde a divisão em dois eixos (v1.23.0). Agora explica que **Ingestão** e **Exibição**
  controlam, separadamente, se o pipeline busca dados novos e se o pesquisador vê o produto.
- Um teste passa a exigir que **toda coluna da tabela esteja documentada** na legenda: se
  alguém adicionar uma coluna e esquecer de explicá-la, o teste quebra em vez de o
  pesquisador encontrar um cabeçalho sem explicação. Os contadores do resumo ("10 colunas ·
  8 ações") saem dos dados, não são digitados à mão.

## [1.23.1] - 2026-08-16

### Changed
- **"Ingestão" e "Exibição" viraram colunas próprias no Cadastro de produtos**, no lugar
  dos dois seletores empilhados dentro de uma coluna "Ciclo de vida". Os dois eixos são
  decisões independentes, então lêem melhor como irmãos de "Agrupamento" do que como duas
  metades de um campo composto — e o `<th>` passa a rotular cada seletor, dispensando os
  rótulos internos que a célula fundida exigia. No mobile o ganho é maior: cada eixo vira
  uma linha rotulada do card, sem a duplicação de rótulo que havia antes.
- Larguras rebalanceadas para 10 colunas, sem scroll horizontal e sem select cortado
  (verificado em 1400px, 1280px e 375px). A ~1280px os 10 cabeçalhos não cabem todos em
  uma linha; a folga foi deixada com **"Descrição (fonte)"**, que quebra no espaço
  ("Descrição / (fonte)") — dar esse ponto percentual a ela faria "Agrupamento", uma
  palavra só, quebrar no meio ("Agrupame/nto"), o que lê como defeito. Uma linha de
  cabeçalho um pouco mais alta, não.

## [1.23.0] - 2026-08-16

**Ciclo de vida do produto virou DOIS EIXOS independentes, com códigos estáveis.** O enum
único de duas frases era um antipadrão em três frentes: prometia uma escolha sobre ingestão
que não existia, chamava-se "ciclo de vida" controlando só visibilidade, e a frase pt-BR de
exibição *era* a chave no banco.

### Added
- **Eixo `ingestao` (ativa | pausada).** "Pausada" congela a série: para de buscar dados
  novos e mantém todo o histórico no Gold — e o produto **continua visível**. Antes esse
  estado era inexprimível: as duas opções começavam com "Fazer Ingestão" e o
  `catalog_resolver` **nunca lia a coluna**, então a única forma de parar a ingestão era
  *remover* o produto, virando órfão à espera de purga. Agora o resolver filtra de verdade.
- **Coluna `Status` derivada (somente leitura)** — Ativo / Oculto / Pausado / Pendente de
  ingestão. É consequência dos eixos, nunca um controle: era exatamente o que faltava, já
  que o dropdown antigo se chamava "ciclo de vida" mas governava um eixo só. Absorveu a
  coluna "Dados" (produto sem linhas na Gold = pendente de ingestão era o mesmo fato dito
  duas vezes), então a tabela **manteve 9 colunas** e o alinhamento conquistado na v1.20.1.

### Changed
- **Eixo `visibilidade` (visivel | oculto) com código estável.** A frase
  `'Fazer Ingestão mas deixar indisponível'` estava hardcoded em `dim_produto_visibility.sql`,
  no Python e no dropdown — renomear o rótulo exigia migração de dados coordenada em três
  lugares, e uma divergência silenciosa faria o gate **fail open**. Agora o banco guarda
  `oculto` e o rótulo pt-BR existe só na UI.
- **Migração sem reescrever histórico.** O log é append-only: as linhas antigas continuam
  com a prosa e são **traduzidas na leitura** pelo macro `catalog_lifecycle` (SQL) e por
  `visibilidade_efetiva`/`ingestao_efetiva` (Python) — gêmeos, com um teste fixando a tabela
  verdade dos dois. Valor desconhecido **nunca** oculta: o gate falha para o lado seguro.
- **Preservação de eixo no servidor.** Omitir um eixo num update preserva o valor guardado.
  O writer sobrescreve a linha inteira, então antes uma edição não relacionada (renomear o
  agrupamento) apagava o `ciclo_de_vida` — só não quebrava porque a UI reenviava tudo. Agora
  qualquer cliente ou script está seguro por padrão.
- Verificado contra a **produção**: a lógica antiga e a nova escondem exatamente os **mesmos
  3 produtos** entre os 308 ativos; o teste unitário do gate cobre linha legada, linha nova,
  a transição entre elas, independência dos eixos e o caso tudo-NULL. Colunas adicionadas à
  tabela real antes do deploy (aditivas, nullable) — expandir o schema antes de subir o
  código evita que o `dbt build` quebre ao selecionar coluna inexistente.

---

## [1.22.0] - 2026-08-16

**As séries do BCB — câmbio PTAX e índices de inflação — agora aparecem em "Tabelas de
referência".** São a calibração por trás de todo valor monetário exibido, mas só eram
consultáveis dentro de "Estrutura de dados", na camada Silver de cada banco.

### Added
- **"Câmbio PTAX (BCB)"** (17.386 linhas, USD e EUR, desde 1984) e **"Índices de inflação
  (BCB)"** (1.564 linhas, IPCA/IGP-M/IGP-DI desde 1980, com variação mensal e índice
  encadeado) na perspectiva **Referências**, com a mesma grade read-only das demais
  (paginação e ordenação no servidor, filtro por coluna, exportação, e o botão de reportar
  valor suspeito). Elas respondem exatamente às perguntas "de onde veio essa cotação?" e
  "qual índice foi aplicado nessa correção?" — o mesmo ato de consultar
  `historical_currency_factors`, que já estava listado. A inconsistência era ter a metade
  "moedas antigas → Real" visível e a metade "BRL ↔ USD/EUR" não.

### Changed
- **Novo catálogo `_REFERENCE_TABLE_CATALOG`, separado de `_SEED_CATALOG`.** As tabelas do
  BCB são modelos dbt alimentados por ingestão, não seeds CSV — e um teste existente exige
  uma **bijeção estrita** entre `_SEED_CATALOG` e `dbt/seeds/*.csv` (para que um seed novo
  nunca passe despercebido sem ser exposto). Em vez de afrouxar essa invariante, os dois
  catálogos ficam separados e se juntam só no ponto de leitura (`_CONSULTABLE_BY_ID`), que
  é o allowlist de segurança do endpoint. Ambas as tabelas vivem no mesmo dataset `silver`,
  então o caminho de leitura é idêntico.
- **Novo teste espelhando o rigor do existente**: cada id de `_REFERENCE_TABLE_CATALOG`
  precisa ter um modelo dbt `<id>.sql` correspondente, os dois catálogos precisam ser
  disjuntos, e tudo que é listado precisa ser resolvível. Sem isso, um id renomeado só
  falharia na leitura, como um 404 do BigQuery — a mesma classe de bug que o teste dos
  seeds previne.
- **Ordem do seletor por TEMA, não por catálogo de origem** (`_REFERENCE_DISPLAY_AFTER`):
  as duas tabelas do BCB aparecem logo após "Fatores de reforma monetária", de modo que
  reforma monetária → câmbio → inflação se leiam como uma história só, em vez de as do BCB
  ficarem no fim, depois das dimensões de fonte. Um teste garante que o reordenamento é
  *loss-free* (nada sumido nem duplicado) antes de checar a adjacência — reordenar lista é
  justamente o tipo de código que perde um item silenciosamente.
- Verificado ao vivo contra o BigQuery de produção: as duas tabelas carregam com dados
  reais, ordenação e paginação funcionam até o fim das 17 mil linhas, e um id fora do
  allowlist continua recebendo 400.

---

## [1.21.0] - 2026-08-16

**O título da página voltou a ser a primeira coisa da página.** Nas perspectivas, os blocos de
filtro e de convenções métricas eram renderizados ACIMA do `MainScreen` — ou seja, dois blocos
de controles vinham antes do `<h1>` da própria página.

### Changed
- **`page-hero` agora precede as barras de filtro e de convenções métricas.** O `<h1>` da view
  é o **único** cabeçalho da página (o AppShell não tem nenhum), e vinha em terceiro lugar
  dentro do `<main>`. Isso penalizava justamente quem depende de estrutura: navegar por
  cabeçalhos é um dos modos principais de leitores de tela, e a ordem de tabulação chegava a
  "Editar filtros" / "Exportar CSV" / "Editar métricas" antes de qualquer indicação de em que
  página se está. Também era a causa de o hero ficar empurrado para baixo — o problema que
  motivou recolher o bloco de convenções na v1.20.0. Nova ordem: hero → filtros → convenções →
  conteúdo.
- **Implementado como *slot*, não como prop drilling.** As duas barras continuam sendo
  construídas e conectadas no `main.jsx` (estado, handlers e condições de renderização
  inalterados) e são passadas ao `MainScreen` por um único prop `controls`, que decide apenas
  ONDE colocá-las. Isso evitou passar ~7 props (`onOpen`/`onExport`/`setConventions`/
  `metricsExpanded`/…) e manteve o `MainScreen` sem conhecer o encanamento de filtros.
- **Deliberadamente NÃO usamos `order` do flexbox**, que seria o atalho óbvio: ele reordena só
  o visual e deixa o DOM intacto, então leitor de tela e tabulação continuariam na ordem
  antiga — trocaria um problema de acessibilidade por outro (descasamento entre ordem visual e
  ordem de leitura, WCAG 1.3.2), consertando apenas o sintoma estético.
- Visibilidade preservada: `{controls}` foi inserido nos **6** branches do `MainScreen` que já
  mostravam as barras (view normal, glossário do banco com e sem verbete, banco *planejado* —
  onde a barra aparece no modo *preview* e as convenções seguem ausentes por não ser banco
  live —, view incompatível e view *em breve*). Páginas informativas continuam sem as barras.
  Espaçamento idêntico: `.screen` tem o mesmo `flex column; gap: 24px` do `.content`.
  Verificado ao vivo em cada branch pela ordem real do DOM (não só pelo visual), incluindo que
  trocar a moeda continua aplicando e mantendo o painel de convenções aberto.

---

## [1.20.1] - 2026-08-15

**Cadastro de produtos: a célula "Descrição" carregava três linhas sem rótulo — duas delas
nem pertenciam ali.** Reorganização, sem coluna nova e sem truncar nada.

### Changed
- **A tag da tabela SIDRA saiu da Descrição e foi para junto do Banco.** "Rebanho (efetivo)" /
  "Produção animal" identifica de QUAL das duas tabelas SIDRA a linha veio — o PPM é o único
  banco que guarda duas tabelas (3939 rebanho / 74 produção animal) sob o mesmo token, então o
  mesmo produto pode estar cadastrado duas vezes e a tag é o que as distingue. É metadado da
  FONTE, irmão do banco e do código; renderizada logo abaixo da anotação do pesquisador, lia-se
  como parte da anotação. Agora fica sob o nome do banco (`.cc-sidra-tag`), tingida como
  metadado de fonte e quebrando linha em vez de truncar.
- **A anotação vazia deixou de ocupar todas as ~300 linhas.** O placeholder aparecia em toda
  linha do cadastro, mesmo sem anotação — a maior fonte de ruído visual da tela. Agora uma
  anotação vazia fica transparente e só aparece ao passar o mouse na linha (como um "+ anotação"),
  ou ao receber foco pelo teclado (`:focus-within`). Usa `opacity`, não `display`/`visibility`:
  a caixa permanece, então a altura da linha não "pula" quando o ponteiro cruza a tabela, e o
  campo continua na árvore de acessibilidade e alcançável por Tab. Uma anotação PREENCHIDA nunca
  é afetada (segue sempre visível) e recuperou o marcador **✎** que a distingue da descrição da
  fonte logo acima. Em telas de toque (≤768px), onde não há hover, a anotação vazia permanece
  visível — senão ficaria invisível e sem como ser descoberta. Para quem está em **modo somente
  leitura**, o "+ anotação" nem aparece no hover: não faz sentido oferecer uma ação indisponível.
  Verificado ao vivo com os 308 produtos reais: 95 anotações vazias invisíveis, 213 preenchidas
  visíveis, a linha sob o cursor revelada e as outras 94 intactas, sem overflow horizontal.

---

## [1.20.0] - 2026-08-15

**Curadoria: a descrição manual do produto (a anotação livre do pesquisador — não a
descrição oficial da fonte) agora é editável a qualquer momento, não só na criação.**

### Added
- **Campo "Descrição" editável inline** no Cadastro de produtos (`ViewCadastroProdutos.jsx`):
  cada linha da tabela ganhou um input compacto (componente `CcDescricaoField`, no mesmo
  padrão module-level de `CcGroupSelect`) para a anotação `descricao_produto`, que estava
  sujeita a edição SOMENTE no formulário de "+ Adicionar produto" — depois de cadastrado o
  produto, não havia como corrigir ou atualizar a anotação. Commita no blur/Enter, só quando
  o valor (trimado) realmente muda (evita escrita no-op a cada clique); Esc reverte sem
  salvar. Nenhuma mudança de backend/BigQuery/dbt foi necessária: `descricao_produto` já era
  uma coluna mutável comum em `research_inputs.produto_catalog_log` (mesmo mecanismo
  append-only + "latest-wins" já usado por `agrupamento`/`ciclo_de_vida`), e o endpoint
  `POST /api/catalog/entry` já a aceitava sem lógica de write-once — só faltava o controle na
  UI. Verificado ponta a ponta contra o BigQuery real (dev local): editar, recarregar a
  página e confirmar que o valor persistiu.

### Changed
- **Colunas da tabela de produtos alinhadas entre agrupamentos, sem scroll horizontal**
  (`dashboard.css`, ≥769px): cada agrupamento renderiza sua PRÓPRIA `<table>` (uma por card);
  com o layout automático do navegador, cada tabela calculava a largura das colunas a partir
  do seu próprio conteúdo, então a mesma coluna caía numa posição x diferente em cada card —
  forçando o olho a "zigzaguear" entre caixas — e textos longos empurravam a tabela além da
  largura do card, exigindo scroll lateral em cada uma. Fix: `table-layout: fixed` +
  larguras percentuais fixas por `nth-child`, IDÊNTICAS em toda `.cc-table` (compartilhadas
  via CSS, sem tocar o componente React), alinhando as colunas entre todos os cards; texto
  agora QUEBRA (`white-space: normal` + `overflow-wrap: anywhere`) em vez de forçar
  overflow — nada é truncado. As duas colunas `<select>` (Agrupamento/Ciclo de vida) — que
  nunca quebram seu próprio valor exibido, apenas cortam nativamente quando estreitas —
  cederam proporção às colunas de texto/número que realmente precisam evitar quebras feias
  no meio de um número. Escopado a `min-width:769px` para não colidir com o layout de cards
  empilhados do mobile (≤768px, inalterado). Verificado sem overflow horizontal em 1280px,
  1400px e 820px (medição via `scrollWidth`/`clientWidth`), com o layout mobile intacto.
- **"Convenções métricas" recolhida por padrão, no mesmo padrão do bloco de filtros**
  (`MetricConventions.jsx`): a tira sempre vinha 100% aberta (moeda, correção monetária,
  grupos de unidade por família + checkbox de auto-escala), ocupando bastante altura e
  empurrando o page hero de cada perspectiva para bem mais abaixo — diferente do bloco de
  filtros, que já ficava atrás de um botão "Editar filtros". Agora mostra só um resumo
  compacto (chips somente-leitura reaproveitando `.fm-chip-filter`/`.fm-chip-k`/`.fm-edit-btn`
  do próprio bloco de filtros, para leitura visual consistente) + um botão "Editar métricas";
  os grupos completos só entram no DOM quando expandido, com "Recolher" para fechar de volta.
  **Achado durante a implementação:** o estado de expandido/recolhido não podia ficar local
  ao componente — `DataGate` (main.jsx) desmonta TODOS os seus filhos (incluindo este) e
  mostra um placeholder de carregamento a cada troca de convenção (toda mudança de
  moeda/correção/unidade recarrega o snapshot), o que resetaria um `useState` interno e
  fecharia o painel sozinho a cada clique — inviabilizando editar várias convenções em
  sequência. Corrigido subindo o estado (`metricsExpanded`) para `main.jsx`, acima do
  `DataGate`, no mesmo padrão já usado por `filterOpen`. Verificado ao vivo: 3 mudanças de
  convenção em sequência (moeda → correção → unidade) mantêm o painel aberto; "Recolher"
  fecha e o resumo reflete corretamente o estado final.

---

## [1.19.0] - 2026-08-15

**Correção do erro 500 em "Cadastro de produtos" (órfãos) + classificação transiente vs. real
nos alertas de ingestão.** Disparado pela investigação de dois alertas simultâneos (Cloud
Monitoring `embrapa-ingest-all` + o aviso amarelo na tela de curadoria), que se mostraram
independentes — mas ambos valiam correção.

### Fixed
- **`GET /api/catalog/orphans` 500 quando 2+ bancos têm produtos removidos simultaneamente**
  (`gateway.fetch_orphan_produtos`): o `EXISTS` correlacionado contra um `UNION ALL` de 2+
  tabelas Gold não é algo que o BigQuery consegue decorrelacionar
  ("Correlated subqueries that reference other tables are not supported..."). Reescrito como
  `JOIN` simples, semanticamente idêntico. Bug latente desde a v1.10.8 (#206) — só se manifestou
  agora que a primeira remoção cross-banco (comex + comtrade) aconteceu em produção. Confirmado
  reproduzindo a query real no BigQuery antes e depois da correção.

### Changed
- **Classificação transiente vs. inesperado no CLI de ingestão** (`embrapa ingest all` /
  `comtrade` / `comex` / `reconcile`): cada falha por chunk/fonte agora carrega se foi um
  `SourceTransientError` marcado (upstream já esgotou o orçamento de retry do `tenacity` —
  esperado, autocurável na próxima janela delta) ou algo inesperado (bug de código, erro de
  permissão/schema). Se **todas** as falhas de uma execução forem transientes, o comando sai com
  código 0 (mesma lógica já usada para a exaustão de cota diária do COMTRADE, agora generalizada
  a qualquer rate-limit/timeout esgotado); se **qualquer** falha não for transiente, sai com
  código 1 como antes. O log de cada execução marca cada falha com `(transient)` ou
  `(unexpected — investigate)`. Objetivo: o alerta `embrapa-ingest-job-failed` do Cloud
  Monitoring deixa de disparar para condições que se autocorrigem na próxima execução agendada,
  reservando a página para bugs reais. O texto do alerta (`deploy/ingestion/alert_policy.json`)
  também deixou de afirmar erroneamente que o job é só "nightly" (é compartilhado pelos gatilhos
  mensais de comtrade/pam/ppm/reconcile) e agora aponta para essa nova marcação nos logs.

---

## [1.18.0] - 2026-07-14

**Anomalia agronômica do PAM promovida a flag de qualidade in-product + correção de docs.**
Seguindo a auditoria de fluxos de dados (v1.17.0), a inconsistência "área plantada < área
colhida" — antes visível só no log do build (`assert_pam_area_planted_ge_harvested`, WARN) —
agora aparece como uma flag própria na janela de Qualidade, para o pesquisador ver que o dado
é um erro da fonte (SIDRA), não um erro do pipeline.

### Added
- **Flag `AREA_INCONSISTENT`** (só PAM): um registro cujo `area_planted_ha < area_harvested_ha`
  (agronomicamente impossível) recebe essa flag no `gold_pam_production`, com **precedência**
  sobre a flag de completude (todas as linhas afetadas eram `OK`, então nada é mascarado). Fiada
  ponta a ponta: `data_quality_flag` (Gold) → `serving_quality_by_source` (contagem genérica) →
  serializer (`_FLAG_KEY` + label pt-BR `_FLAG_LABEL_PT`) → registro `QUALITY_FLAGS` + `QTS_KEY`
  do frontend (donut, série temporal e legenda "O que significa cada flag?"). Erros de fonte
  continuam **carregados fielmente** (regra do projeto: marcar anomalias, nunca substituir).

### Fixed
- **Docs desatualizadas sobre a semântica do SIDRA `-`** (após a mudança `dash_is_zero` da
  v1.17.0): README, ARCHITECTURE e `docs/adding_a_data_source.md` diziam que `-` → NULL; agora
  esclarecem que os placeholders de "sem dado" (`...`, `..`, `*`, `X`) → NULL, mas o `-` do SIDRA
  é um **zero exato medido** → `0` para o IBGE (mantido distinto de ausente).

---

## [1.17.1] - 2026-07-14

**Hardenings defensivos opcionais dos 2 achados latentes restantes da auditoria de fluxos de
dados (L7/L8), após verificação adversarial.** Ambos os achados foram avaliados como não-ativos
(precondição jamais observada em toda a história ingerida; L7 ainda protegido pelos testes de
conservação Silver→Gold; L8 lido pelo gráfico via `qty_base`, unit-safe). Estas são blindagens
preventivas — nenhuma corrige um bug atual. Mudança **somente dbt**, sem alteração de runtime;
entra em vigor no próximo build de prod agendado (sem redeploy da webapi).

### Changed
- **Chave de dedup do IBGE Silver normalizada** (`silver_ibge_{pevs,pam,ppm}.sql`): o `partition
  by` do `qualify` passa a usar `lower(trim(unidade_de_medida))` — a MESMA normalização que os
  joins de seed já aplicam. Sem isso, um re-rótulo cosmético (caixa/espaço) da unidade de uma
  célula já ingerida colocaria a linha revisada numa partição diferente da obsoleta, ambas
  sobrevivendo ao latest-wins, e o pivô `max()` do Gold as colapsaria por magnitude, não recência.
  No-op nos dados atuais (uma unidade por célula).

### Added
- **Teste defensivo `assert_comex_single_stat_unit_per_ncm`** (WARN): alerta se um NCM do COMEX
  algum dia reportar sob mais de uma unidade estatística nativa (uma reclassificação do MDIC entre
  unidades da MESMA família — ex. QUILOGRAMA↔TONELADA — que a `serving_comex_annual` misturaria sob
  um único rótulo). Converte o ponto-cego silencioso num aviso de build no primeiro sinal.

---

## [1.17.0] - 2026-07-14

**Auditoria enxuta de fluxos de dados e ciclo de vida — 12 achados confirmados corrigidos**
(6 críticos de perda/deturpação de dado + 6 antipadrões latentes de config-drift; verificação
adversarial por 2 lentes de refutação). Foco exclusivo em perda de dados / dado errado exibido
ao pesquisador como correto, e desenhos que viram isso quando dado/config derivam.

> ⚠️ **Requer rebuild do dbt Gold em prod** (a mudança de `safe_numeric` propaga Silver→Gold) —
> não basta deploy de imagem. A retenção dos zeros publicados do IBGE **aumenta** a contagem de
> linhas do Gold (linhas de zero exato antes descartadas passam a ser retidas). A correção de
> ingestão do COMTRADE re-busca os 2 anos mais recentes a cada rodada.

### Fixed
- **COMTRADE congelava anos parcialmente publicados** — reporters entram com atraso de ~1-2 anos,
  então um ano buscado cedo ficava com poucos reporters e o `sync_raw` fazia resume-skip para
  sempre. Agora a janela recente é re-buscada integralmente (não só sentinelas vazias), absorvendo
  reporters atrasados e revisões.
- **`safe_numeric` apagava os zeros exatos do SIDRA** — `'-'` (zero medido, "não resultante de
  arredondamento") era mapeado para NULL igual a `'...'` (indisponível), confundindo "produção
  cessou/zero" com "não pesquisado" e descartando/marcando como ausente. Novo parâmetro
  `dash_is_zero`: PEVS/PAM/PPM mapeiam `'-'`→0; BCB/COMEX/COMTRADE inalterados.
- **Renomear agrupamento revertia movimentações e ressuscitava produtos removidos** —
  `_active_member_rows` filtrava por `agrupamento_id` (atributo mutável) **antes** do dedup
  latest-wins; agora deduplica o log completo e só então filtra pelo estado atual.
- **Chave de idempotência engolia a próxima edição diferente** — a chave era por-entidade e
  retida entre falhas, então uma segunda edição *diferente* do mesmo produto reusava o `change_id`
  e era descartada em silêncio com toast de sucesso. Agora a chave inclui uma impressão do payload.
- **Adaptadores de comércio ignoravam os filtros server-side** — sazonalidade, Sankey (COMTRADE)
  e ranking de parceiros não recebiam flow/regime/tipo-de-mercado que o `/snapshot` já honra,
  exibindo totais de todos os fluxos sob um filtro ativo. Fiados agora ponta a ponta.
- **"Brasil no mercado mundial" dividia por denominador mundial parcial** — o último ano comum
  podia ter uma fração dos reporters, inflando a "participação atual". Série e KPI capados no
  último ano com cobertura de reporters assentada (≥90% do máximo).
- **Backfill de produto novo (IBGE/PAM/PPM)** — a janela delta era por-tabela; um produto novo
  recebia só a sobreposição recente. Agora um código sem linhas no Bronze força janela completa.
- **Marcador de carga do COMEX ganhou impressão do filtro** — uma mudança no conjunto de produtos
  re-roda a Fase 2 sobre os arquivos históricos (antes um NCM novo nunca fazia backfill).
- **Série BCB fria vazia agora falha alto no delta** (código com typo/descontinuado deixava de
  entrar em silêncio, com colunas Gold NULL).
- **PAM/PPM `family`** passou a consultar o override de unidade por-produto (`ufp.family`),
  alinhado a PEVS/COMEX.
- **Guard anti-dupla-contagem do COMTRADE (`sum_flows`)** aplicado a `product_timeseries` e ao
  ranking de parceiros (soma X+M, não X+M+RX+RM).
- **`backup-gold` registra e verifica o dataset de origem** — um snapshot de dev não satisfaz
  mais o gate de frescor do doctor nem o gate de backup do `purge-orphan` para prod.

---

## [1.16.0] - 2026-07-12

**Remediação da rodada seguinte da auditoria da Curadoria + varredura sistêmica dos mesmos
padrões de defeito no projeto inteiro.** Duas frentes: (1) correção dos 27 achados menores
confirmados que restavam da auditoria da Curadoria/Cadastro; (2) varredura de 12 classes de
defeito por todo o projeto (backend, frontend, dbt) com verificação adversarial, corrigindo
27 recorrências confirmadas + itens de menor confiança. Sem mudança de contrato de API que
quebre clientes; a mudança de `dbt` é aditiva (testes + descrições) e num `view`.

### Fixed
- **Honestidade de dados — falha de fetch exibida como "sem dados" em ~10 telas** (regra dura
  do projeto: nunca afirmar um valor sobre dado que não carregou). Raiz sistêmica na camada de
  dados: `data/resource.js` ganhou `errorOf()` e `data/producers.js` propaga `loadError` nos
  shells (flow/partner/monthly/productivity/cross-source/cross-analytics/products-by-uf); novo
  `LoadErrorNote` (acessível, `role="alert"`, pt-BR) ligado em Fluxos, Parceiros, Sazonalidade,
  Produtividade, Cruzamento de fontes, Multi-fonte (4 sub-análises), Análises curadas (2) e
  Geografia — além do read de órfãos do Cadastro. Uma falha de `/api/*` agora mostra erro
  honesto em vez de "US$ 0 / 0 rotas / sem dados".
- **Idioma (regra pt-BR ↔ inglês)**: mensagens de erro que o pesquisador vê passaram a pt-BR
  (validação de campo obrigatório e autorização nas rotas do catálogo/atributos; erros de
  filtro em `serving/sql.py`; `seam.seed_page`); strings só-operador/CLI passaram a inglês.
- **Trilha de auditoria anônima**: `embrapa editors add` / `attribute-editors add` (concessões
  de permissão) e `purge-orphan --mark-purged` agora registram o operador real do SO
  (`operator:<usuário>`) em vez do default anônimo.
- **Idempotência (`change_id`)**: os writers de atributo (FROZEN) passaram a devolver a linha
  ARMAZENADA no dedup e a sinalizar conflito (HTTP 409) quando um `change_id` é reusado com
  chave diferente (espelha `curation`/`agrupamentos`); `change_id` agora tem limite de tamanho.
- **Limites de tamanho ausentes** em campos graváveis pelo usuário (`agrupamento_id`,
  `change_id` do feedback e dos writers, `source`/`code`/`customs_code`/`flow_code`).
- **Leitura resiliente do catálogo**: `gateway.fetch_produto_catalog` faz self-heal do schema
  (coluna `sidra_tabela`) e retry ao ler uma tabela antiga, em vez de dar 500 no Cadastro.
- **Acessibilidade**: `aria-label` em selects de filtro/ano sem nome acessível (Cruzamento,
  Base de dados, Referências, Cadeia, Curadoria, FilterMenu) e `role="alert"` em banners de erro.
- **Vocabulário/nomenclatura**: "commodity(s)" como sinônimo do assunto → "produto(s)" (×6 em
  `registries.py`); jargão "marts"/"Refresh" removido do hero (`MainScreen`); "seeds" →
  "valores de referência" (Referências).
- **Validação de parâmetros de URL** (`main.jsx`): `flow`/`customs`/`market` deep-linked são
  validados contra as opções do banco (espelha `?cur`/`?v`/`?b`).
- **`dbt`**: `accepted_values` no vocabulário `ciclo_de_vida` (gate F7) e em
  `serving_comtrade_annual.market_nature`; teste `unit_test` de latest-wins em
  `dim_produto_catalog`; `sidra_tabela` documentada em `_sources.yml`.

## [1.15.0] - 2026-07-11

**Auditoria da Curadoria/Cadastro de produtos + varredura dos mesmos padrões no resto do
projeto.** Duas rodadas: (1) remediação dos achados confirmados da feature de curadoria;
(2) correção de 11 recorrências dos mesmos padrões de defeito em outras telas/rotas. Sem
mudança de contrato de API que quebre clientes; a mudança de `dbt` é em `view` (propaga no
próximo `dbt build`).

### Fixed
- **Purga de órfãos — pontos cegos do único fluxo destrutivo** (`serving/catalog_lifecycle.py`,
  `cli.py`): o gate agora recusa purgar um produto **re-adicionado** ao catálogo (o log
  append-only continuava lendo `descontinuado`); o backup deixou de ser aviso e virou **gate
  rígido** (sem snapshot fresco os DELETEs não são impressos, salvo `--force`); `--mark-purged`
  trata erro com mensagem limpa em vez de traceback; a nota do plano explicita que a purga só é
  permanente apagando Bronze **e** reconstruindo os Silver incrementais com `--full-refresh`.
- **`_current_sidra_tabela` engolia erro transitório** (`serving/curation.py`): `except`
  estreitado para `(NotFound, BadRequest)`, evitando gravar `sidra_tabela` NULL numa edição PPM
  e excluir o código da ingestão dirigida por catálogo. Mesmo ajuste em
  `serving/attribute_engineering.py` (`seed_flow_market`, estreitado para `NotFound`).
- **Renomear agrupamento permitia nome duplicado** (`serving/agrupamentos.py`): validação de
  colisão de nome no rename (a criação já bloqueava); re-stamp dos membros converge num retry
  idempotente.
- **Editor do Cadastro lia marts com gate de visibilidade F7** (`serving/gateway.py`,
  `webapi/seam_curation.py`): novo leitor **ungated** `fetch_source_products_gold` para o editor
  admin, que por design deve ver produtos ocultos (antes um produto oculto virava falso "ainda
  não ingerido").
- **Falhas de fetch exibidas como "vazio legítimo"** — agora distinguem erro de ausência:
  ranking/mapa por UF (`ViewProductProfile.jsx`, `ViewRebanho.jsx`), catálogo de referências
  (`ViewReferencias.jsx`, catálogo estático nunca vazio) e exportação de CSV
  (`ViewReferencias.jsx`, `ViewDados.jsx`, antes falhava sem aviso).
- **Falha ao carregar agrupamentos** (`ViewCadastroProdutos.jsx`) deixou de ser engolida (todos
  os produtos apareciam como "Sem agrupamento registrado").
- **Parâmetros de deep-link sem validação**: `?v` (view), `?b` (banco) e `?ip` (info page)
  agora são validados contra o menu/registro; um valor desconhecido cai no padrão em vez de
  renderizar tela quebrada / banco errado (`frontend/src/main.jsx`, `frontend/src/ui/views.js`).
- **Strings em inglês visíveis ao pesquisador → pt-BR**: autorização do catálogo, validação de
  filtro em Dados/Referências (`serving/sql.py`), 500 genérico (`webapi/routes.py`) e mensagens
  de validação do feedback (`serving/feedback.py`).

### Added
- **Idempotência nos writes do cliente** (`change_id`): o Cadastro de produtos e o canal de
  **feedback** agora enviam uma chave estável por operação; o backend deduplica um reenvio
  (timeout que aterrissou / duplo-clique), evitando linha duplicada no BigQuery **e** issue
  duplicada no GitHub. Confirmação + aviso de latência ao **ocultar** um produto; a lista de
  Descontinuados exibe `status`/`warning` (um código já purgado que retornou não aparece mais
  como "aguardando remoção").
- **Check de órfãos no `embrapa doctor`** (`Catalog orphan lifecycle`) — soft-warn quando há
  remoções ainda não marcadas pelo `mark-orphans` (previsto na spec da curadoria).

### Changed
- **Gate de visibilidade F7 nos contadores de `gold_source_metadata`** (dbt): `total_rows`/
  `products_total` que o pesquisador vê (Saúde do sistema, chips) passam a excluir produtos
  ocultos, alinhando ao restante dos marts. NO-OP até algo ser ocultado.

## [1.14.1] - 2026-07-11

**Correção de UI · legendas duplicadas** nos gráficos de várias janelas. Nenhuma mudança de
schema/dbt/API — puramente frontend (renderização Plotly).

### Fixed
- **Legenda duplicada em gráficos com legenda customizada** — vários gráficos Plotly
  desenhavam a legenda **nativa do Plotly** *e* uma legenda HTML customizada (`qa-legend`,
  `pc-legend`, `xs-legend`) para a **mesma** série, aparecendo duas vezes. Reportado na
  janela **Qualidade dos dados** ("Por produto" e "Share por flag") e, na varredura do
  projeto, encontrado também em **Comparar produtos**, **Sazonalidade e tendências**,
  **Multi-fonte** (Porteira vs. porto · Markup, MDIC × Comtrade) e **Fonte cruzada**
  (modos base-100 e eixo-duplo). Os componentes de gráfico (`FlagBars`, `StackedArea`,
  `MultiLineChart`, `DualAxisLineChart`) ganharam uma prop `showLegend` (padrão `true`,
  preservando o comportamento onde a legenda nativa é a única); as views que já desenham a
  própria legenda passam `showLegend={false}`. Gráficos sem legenda customizada (ex.:
  `Rebanho`, a razão em `Fonte cruzada`) seguem com a legenda nativa. Cobertura de testes
  adicionada para a prop em cada componente.

## [1.14.0] - 2026-07-06

**UN COMTRADE país filter** + uma **auditoria focada no glossário** (33 correções aplicadas) +
crédito de autoria/manutenção no rodapé. Nenhuma mudança de schema/dbt — os filtros de país
consomem colunas (`reporter_iso_a3`, `partner_iso_a3`) que já existiam na
`serving_comtrade_annual` (backfill mundial já concluído); só a leitura server-side + a UI
são novas.

### Added
- **País reporter · País parceiro (UN COMTRADE)** — dois multi-seletores de país no menu
  "Editar filtros", espelhando o filtro de Fluxo já existente ponta a ponta (schema, seam,
  gateway, SQL, dataStore, URL, chips). `reporter` é um codificador de 3 estados — ausente
  = Brasil (idêntico ao comportamento atual), `__all__` = mundo (sem pin, soma todos os
  reporters), lista = `IN (...)`; `partner` segue a regra padrão null-quando-cheio. Novo
  endpoint `GET /api/countries` (203 reporters × 246 parceiros, cacheado). Verificado
  byte-a-byte contra o BigQuery (Brasil 2024 = 73,42 · mundo = 615,37 · Brasil↔China = 36,18,
  em bi US$ IPCA).
- **Autoria/manutenção no rodapé** — nova coluna no `<footer>` global (`AppShell.jsx`), ao
  lado do crédito institucional da Embrapa, com contato técnico e o link do repositório
  GitHub, para quem quiser reportar um problema ou contribuir encontrar isso facilmente em
  qualquer tela.

### Fixed
- **Espaçamento do hint de produtos no menu de filtros** (`.fm-cascade-hint`): o texto
  descritivo do dimensionamento de produtos ficava colado na borda esquerda e no cabeçalho
  da seção (sem margem) em todos os bancos com hint. Corrigido com inset alinhado ao
  cabeçalho (22px desktop / 14px mobile) + respiro vertical.
- **Auditoria do glossário (33 achados verificados, todos corrigidos)** — a pior classe:
  **códigos de produto fabricados** que nunca bateram com o SIDRA real (PEVS `49xxx`/PAM
  `54xxx` → códigos reais `34xx`/`40xxx`), um **produto-fantasma** ("Erva-mate", nunca
  esteve na base) removido, e dois produtos reais que faltavam (Carvão vegetal, Pinheiro
  brasileiro) adicionados. Também corrigidas descrições desatualizadas (COMTRADE Flow
  agora é totals-only; `BEC` era um termo órfão; Reporter/Partner descritos como colunas
  passivas, agora são filtros; o eixo "tipo de mercado" da Engenharia de atributos está
  congelado e agora é rotulado como tal) e reescritas ~12 definições genéricas demais para
  o pesquisador leigo (HHI, FOB/CIF, SH4·SH6, entre outras). Adicionado o vocabulário-base
  do app (produto · agrupamento · cesta) que nunca havia sido glossado.

---

## [1.13.5] - 2026-07-06

Remediação de uma **auditoria de segurança da feature Curadoria** (catálogo editável). Nenhum
achado crítico — sem acesso não-autenticado, sem destruição de dados, sem injeção; o purge
humano-gated e o log append-only se sustentam. Prod está **travado** (2 editores em
`catalog_editors`). Os achados são das costuras + bugs funcionais reais. *(Assume #224/1.13.1
… #229/1.13.4 antes; reconciliação trivial. O ajuste de tie-breaker SCD2 (#10) foi ADIADO — é
uma mudança de 13 pontos para um empate inalcançável; ver PR.)*

### Fixed
- **Autorização fail-OPEN em erro transitório vira fail-CLOSED.** `routes._authorize_*_editor`:
  se criar a tabela de allowlist FALHA (BQ/perms) E a allowlist está vazia, agora nega (503) em
  vez de cair silenciosamente em "modo aberto" — um allowlist vazio só é confiável quando o
  estado da tabela pôde ser confirmado.
- **`sidra_tabela` era descartado na seam do catálogo** (`seam_curation.record_catalog_entry`):
  entradas PPM (SIDRA 3939/74) criadas via web API falhavam a validação (400). Repassado.
- **Códigos só-espaço passavam pelo resolver** (`catalog_resolver`): `strip` antes do filtro →
  `' '` virava `''` na URL SIDRA (`c289/3405,,3450`). Filtra depois de aparar.
- **Revogação de editor não invalidava o cache** (catálogo + atributo): um editor removido
  mantinha acesso de escrita por ~30s. `add`/`remove` agora invalidam a allowlist memoizada.
- **Dedup de idempotência devolvia o corpo da requisição, não a linha ARMAZENADA**
  (`curation._row_for_change_id`): um retry com o mesmo change_id e valores diferentes agora
  devolve o que foi persistido (consistência read-after-write).
- **Regex do purge afrouxado** (`catalog_lifecycle.purge_plan`): `[A-Za-z0-9.\-]+` →
  `[0-9]+`, em lockstep com a validação de escrita do catálogo (só dígitos).

### Added
- **Teste de acoplamento cross-layer do Ciclo de Vida** — o literal "oculto" acopla 3 camadas
  (validador Python, gate dbt `dim_produto_visibility`, dropdown do frontend); um reword numa
  só falha o gate em silêncio. Pinado por teste.
- **Teste de unicidade em `dim_produto_visibility`** (`(source, code)`), espelhando o de
  `dim_produto_catalog` — pina o grão SCD2 "latest-wins" contra uma regressão.

## [1.13.4] - 2026-07-06

Remediação de uma **auditoria profunda do banco IBGE PEVS** (extração vegetal) — a fonte
FUNDACIONAL e a mais sólida das cinco auditadas: os núcleos difíceis (reforma monetária
pré-1994, Silver incremental, unidades multi-família) estão **corretos por design**. Os
achados são lacunas de GUARDA — paradoxalmente, PEVS (a fonte mais antiga) tinha MENOS
guardas que o PAM, feito depois. *(Assume que #224/1.13.1 + #225/1.13.2 + #226/1.13.3 entram
antes; reconciliação trivial da versão caso a ordem mude.)*

### Added
- **Guarda de paridade das variáveis PEVS (144 quantidade / 145 valor).** Expostas em
  `config.py` (`ibge_variable_*_code`) + ponte `env_var()` no `dbt_project.yml` + novo
  `doctor._check_ibge_variable_codes` — espelha o guard do PAM. Um código mistypado
  (144→143) em `.env`/`dbt_project.yml` agora **falha no doctor** em vez de silenciosamente
  esvaziar a coluna de quantidade no Gold. Inclui `.env.example` + testes.
- **Teste dbt `assert_product_single_family`** (`warn`) — cada `(produto, gold)` deve ter
  uma única família física; se um produto passasse a ter 2 famílias (erro de seed/ingestão),
  as somas de quantidade misturariam t + m³ num total sem sentido. Verificado limpo em prod
  (0 violações) sobre pevs/pam/ppm.

### Changed (docs)
- **Runbook**: nova seção "Editando um seed dbt → `--full-refresh`" — um edit em
  `historical_currency_factors` (reforma pré-1994), `unit_family_conversions` ou
  `product_unit_factors` NÃO propaga num build incremental; exige `--full-refresh` do
  `silver_ibge_pevs+`.
- **Frontend**: nota de escala (`mil t` / `mi m³`) em `bancos.js` + entradas de glossário —
  a unidade-base é t/m³, mas os gráficos exibem em escala (×1e3 / ×1e6); não é divergência.

## [1.13.3] - 2026-07-05

Remediação de uma **auditoria profunda do banco IBGE PAM** (produção agrícola). O maior risco
— o rendimento ser uma RAZÃO somada indevidamente — está **correto por design** (o serving
descarta o rendimento reportado e o front-end recalcula Σqty ÷ Σárea). Os achados são portões
de qualidade de dados + 1 bug de UI. *(Assume que #224/1.13.1 e #225/1.13.2 entram antes;
reconciliação trivial da versão caso a ordem mude.)*

### Fixed
- **Botão "Exportar" da perspectiva Produtividade (falha silenciosa).** `views.js`:
  `exportable:false` — não havia case `'productivity'` em `csvExport.buildRows` (a view é
  `selfData` e recalcula rendimento = qty/área fora do contexto de export), então o botão
  renderizava e o clique caía no caminho `default → null` sem baixar nada.

### Added
- **Teste dbt `assert_pam_area_planted_ge_harvested`** (`warn`) — sinaliza linhas SIDRA
  agronomicamente impossíveis (área plantada < colhida; ex. 1990 Manaus Mandioca 50<650 ha,
  1993 Cana 790<890 ha) sem bloquear o build; os dados são carregados fielmente (regra do
  projeto: marcar anomalias, nunca substituir em silêncio).
- **Validação de FORMA da resposta SIDRA** (`ibge/client.py`) — rejeita um corpo JSON que
  não seja lista antes da conversão para DataFrame; documenta que a COMPLETUDE depende do
  contrato do SIDRA (HTTP 400 em overflow, não truncamento silencioso em 200).
- **Teste de completude das 5 variáveis PAM** (`test_pam_pipeline`) — pin do conjunto
  {8331, 216, 214, 112, 215}; largar o 215 (valor) zeraria `gold_pam_production.val_raw`.

### Changed (docs)
- `gold_pam_production`: documentado que `yield_kg_ha` é o rendimento REPORTADO pelo SIDRA,
  cru e NÃO-autoritativo (diverge de qty/área em algumas linhas; é uma razão, nunca somável;
  o serving não o expõe — recalcula).
- Glossário: nota de que o **IGP-M começa em 1989** — `val_real_igpm_*` fica NULL antes disso
  (não é defeito do pipeline), enquanto IPCA/IGP-DI (desde 1980) preenchem.

## [1.13.2] - 2026-07-05

Remediação de uma **auditoria profunda do banco IBGE PPM** (pecuária) — a base mais
saudável auditada até agora. Os 2 achados são defensivos: NÃO há bug ativo (verificado em
produção — o front-end já segrega corretamente estoque/fluxo por toda parte). *(Assume que a
PR #224 — COMEX, 1.13.1 — entra antes; reconciliação trivial da versão caso a ordem mude.)*

### Changed (defesa em profundidade)
- **Agregação de valor "flow-only" para fontes com `measure_kind` (PPM).** Os builders de
  produção (`production_overview` / `_by_uf` / `_by_uf_yearly`, `product_timeseries`) agora
  envolvem a soma de valor num `CASE WHEN measure_kind = 'flow'` quando a fonte carrega o
  discriminador estoque/fluxo (via `has_measure_kind`, derivado de `source ∈
  _MEASURE_KIND_SOURCES`). Torna EXPLÍCITO o contrato "efetivo de rebanho (estoque, cabeças)
  não tem valor" e defende contra uma futura linha de estoque que vaze valor não-nulo.
  Semanticamente um **no-op hoje** — verificado em prod: valor de estoque é 100% NULL, e a
  soma de fluxo é idêntica (US$/R$ 2.418,88 bi). A QUANTIDADE fica sem guarda de propósito
  (cabeças é uma quantidade válida — alimenta a perspectiva Rebanho).
- **Nota de cache (forward-compat).** O tratamento `measure_kind` é derivado da fonte, e
  `source` já está na chave do `@cache.memoize` de cada reader → sem colisão possível.
  Documentado que, se `measure_kind` virar um filtro do usuário, deve entrar na assinatura do
  reader para compor a chave de cache (precedente `flow`/`customs`/`market`).

## [1.13.1] - 2026-07-05

Remediação de uma **auditoria profunda do banco MDIC COMEX** (7 achados verificados
adversarialmente — a base é fundamentalmente sólida, sem nenhum bug de corrupção de dados
ativo em produção; os achados são lacunas defensivas, rótulos e documentação).

### Fixed
- **Validação de largura dos códigos COMEX.** `comex_ncm/heading/chapter_map` agora exigem
  8/4/2 dígitos — um código mal-configurado (ex. NCM de 7 dígitos) falha no carregamento em
  vez de silenciosamente não casar nenhuma linha no filtro do ingest (violava "no invisible
  filtering").
- **Guarda EUR-pré-1999 em `gold_comex_flows`.** O CTE `fx_month` (mensal) ganhou
  `and reference_year >= 1999` no ramo EUR, espelhando `annual_deflation_ctes` — impede que um
  eventual backfill de PTAX EUR pré-euro vaze taxas em `val_yearfx_eur`.

### Added
- **Tripwire dbt `assert_comex_no_gross_kg_unit`** (severity `warn`) — alerta se `co_unid=24`
  (QUILOGRAMA BRUTO / kg bruto) aparecer nos dados, antes que sua conversão (idêntica a kg
  líquido) misture peso bruto e líquido no agregado.

### Changed (docs / rótulos)
- **"UF de origem"** (glossário + hint): é sempre o lado **brasileiro** da operação (origem na
  exportação, destino na importação), não o país estrangeiro.
- **"Via"** (glossário): documentada como agregada / não filtrável; comentário do
  `filtersSchema` corrigido ("summed away in Silver" → camada de **serving**; Silver/Gold
  mantêm `transport_route_code`).
- Comentário falso de "Gold guard" em `serving_comex_annual` corrigido (o NULL pré-1994 vem do
  LEFT JOIN sem linhas correspondentes, não de uma guarda de ano explícita).
- `config.py`: documentado o acoplamento de **nome** das env-vars `BCB_INFLATION_SERIES_*_CODE`
  entre `config.py` e `dbt_project.yml` (renomear em só um lado faz o dbt cair no default).

## [1.13.0] - 2026-07-05

**COMTRADE totais-só (homogeneidade + sem dupla contagem) + "Tipo de Mercado" congelado.**
Decisão de produto após a auditoria (1.12.1): a base COMTRADE passa a carregar **apenas os
totais de cada dimensão**, para todos os países como reportador *e* parceiro, a partir de
2000. Isso torna a base **homogênea** (todo país reporta os totais, mesmo os que nunca
detalham) e **estruturalmente livre de dupla contagem** (regime C00-vs-detalhe, hierarquia de
fluxo X⊇RX, modais). Como o detalhe de regime aduaneiro deixa de existir na base, a
subfuncionalidade **"Tipo de Mercado"** (natureza econômica) fica **congelada**.

### Changed — ingestão totais-só
- **`COMTRADE_FLOWS` = `X,M`** (só os dois totais de direção — exportação/importação). Os
  sub-fluxos RX/RM/DX/FM/… são subconjuntos de X/M e passariam a duplicar; não são mais
  ingeridos.
- **Novo `COMTRADE_CUSTOMS_CODE` = `C00`** — o request agora manda `customsCode=C00`, baixando
  só o agregado "todos os regimes / total". Onde um reportador também detalha, `C00 =
  Σ(detalhes)`, então C00 sozinho é *lossless* para o total. Vazio ⇒ baixa todos os regimes
  (comportamento pré-2026-07).
- **`COMTRADE_REPORTERS` = `all`** — todos os reportadores × todos os parceiros (a matriz
  bilateral completa: comércio do Brasil + o espelho + market-share mundial). A duplicação é
  contida a jusante (readers do serving fixam o reportador; o Silver derruba o parceiro World
  e mantém só os totais; dedup por lote mais recente).
- **`COMTRADE_START_YEAR` = `2000`** — a base all-reporters é ancorada no marco de 2000.
- **`silver_comtrade_flows`**: mantém só `customsCode=C00` + fluxo em `X/M` +
  `reference_year >= var('comtrade_min_year', 2000)`; removida a lógica de exclusão-mútua
  C00-vs-detalhe (não há mais detalhe). Requer **um `--full-refresh`** no cutover para expurgar
  as linhas de detalhe/pré-2000 do incremental.

### Frozen — "Tipo de Mercado" (congelado, NÃO removido)
- Escondidos da UI (andaime mantido, dormível): o item de sidebar **"Tipo de Mercado"**, a rota
  `enrich_market` (editor da matriz), a análise curada **"Finalidade econômica"**, o filtro
  **"Tipo de mercado"** e — como consequência do totais-só (customs_code vira constante C00) —
  o filtro **"Regime aduaneiro"**. O picker de **Fluxo** passa a oferecer só exportação/importação.
- Motivo (gravado na memória do projeto): a natureza econômica se infere do regime aduaneiro,
  que a maioria dos países (Brasil: 100%) só reporta como C00. Reviver só faria sentido para o
  subconjunto de países que detalham — uma feature de cobertura parcial, adiada.

### Migration / operação de dados (operador)
- Requer **re-ingest total** com o novo escopo (all-reporters, 2000+, totais-só) — ver
  `docs/comtrade_world_backfill.md`. O re-ingest APENDA no Bronze; a dedup por lote-mais-recente
  + o floor de ano do Silver fazem a base virar totais-só sem DELETE obrigatório. As linhas de
  detalhe/pré-2000 antigas no Bronze ficam órfãs (nunca selecionadas); podem ser deletadas para
  economizar armazenamento (DELETE rodado por humano — hook de segurança). Depois, um
  `dbt build --full-refresh` no `silver_comtrade_flows` propaga para Silver/Gold/serving.

## [1.12.1] - 2026-07-05

Remediação dos achados de uma **auditoria profunda do banco UN COMTRADE** (ingestão →
Silver → Gold → mart de serving → "Tipo de Mercado" → frontend), verificados
adversarialmente. NÃO inclui o achado crítico de produto (o C00 — ~94% do valor — é
inclassificável por regime, e o Brasil reporta só C00, então "Tipo de Mercado" cobre ~5% do
valor e 0% do Brasil; decisão de produto pendente).

### Fixed
- **`market=''` (limpar par) agora lê como NULL, não como classificação vazia.**
  `dim_flow_market_scd2` filtra `market != ''`, então um par limpo não tem linha is_current →
  o LEFT JOIN do mart devolve `market_nature` NULL (contrato "não classificado → NULL") e a
  leitura ao vivo concorda — uma fonte de verdade simétrica.
- **Todas as classificações de tipo de mercado renderizam na matriz.** `flow_market_worklist`
  emite uma célula (valor 0) para todo par CLASSIFICADO mesmo sem dado COMTRADE — antes, uma
  classificação salva para um par sem dado sumia silenciosamente da UI e do KPI.
- **Anos COMTRADE recém-publicados são recuperados.** Um ano recente cujo Bronze é um
  sentinela vazio (buscado antes de o UN publicar) é RE-buscado dentro de uma janela
  (`COMTRADE_RECENT_REFETCH_YEARS`, default 2) — antes o sentinela fazia o chunk pular para
  sempre e o `reconcile` exclui o COMTRADE, então o ano nunca era ingerido.
- **`val_yearfx_eur` é NULL antes de 1999** (o euro não existia): a média-ano de EUR é
  guardada em `annual_deflation_ctes` para `reference_year >= 1999`, eliminando um valor 1998
  espúrio (afeta todos os golds — correto em todos).

### Changed
- **`COMTRADE_FLOWS` aceita os 10 regimes** (os 6 de aperfeiçoamento além de X/M/RX/RM) — o
  default ainda ingere 4, mas a allowlist não rejeita mais os outros, que o Silver já
  normaliza; alinha o comentário do Silver com o comportamento real.
- Correções de doc/rótulo: `24 → 25` pares em todo lugar; comentários "seed-driven" →
  "edit-driven" pós-v1.12.0; hints de valor-vs-registro (C00 é ~86% dos registros / 94% do
  valor); grão do Gold com `customs_code`; contagem do gap de qualidade (~830 → ~56,5k).

## [1.12.0] - 2026-07-05

**Engenharia de Atributos 100% descongelada.** As "Análises curadas" voltam ao topnav
(Parte A) e a **"Tipo de Mercado"** volta a ser uma **matriz editável na UI** — revertida
do seed estático `comtrade_market_nature` (v1.9.0) de volta para o log editável por
pesquisador. O **filtro "Tipo de mercado" e a análise "Finalidade econômica" continuam
funcionando** (a coluna `market_nature` do mart segue existindo — só muda a fonte: seed →
matriz editável). Ambos os atributos derivados (industrialização + tipo de mercado) ficam
atrás do mesmo `enable_curation` (default `true`; prod via `DBT_ENABLE_CURATION`).

### Added
- **`dim_flow_market_scd2`** (`dbt/models/core/`): view SCD2 Type-2 sobre o log
  `research_inputs.flow_market_log` — grão `(customs_code, flow_code)`, `valid_from` /
  `valid_to` / `is_current` via `LEAD()`, gated por `enable_curation` (espelha
  `dim_code_industrialization_scd2`). `flow_code` carrega o **token normalizado** de fluxo
  (`export`/`import`/…), casando `serving_comtrade_annual.flow`.
- **Editor "Tipo de Mercado"** (`?ip=enrich_market`, item na sidebar): a matriz 16×10
  (regime aduaneiro × fluxo) com um `<select>` consumo/processamento por célula e o valor
  US$ realmente transacionado por par (materialidade). Escrita append-only autenticada por
  IAP (`POST /api/attributes/flow-market`), guardada pela mesma allowlist de editores de
  atributos; leitura ao vivo (`GET /api/attributes/flow-worklist`, view SCD2, TTL curto).
- **`embrapa flow-market-seed`** (+ `make ensure-flow-market`): backfill idempotente dos 25
  pares do seed retirado para o log editável — o cutover (nada regride).

### Changed
- **`serving_comtrade_annual.market_nature`** passa a derivar de `dim_flow_market_scd2`
  (LEFT JOIN, `is_current`) em vez do seed. **`silver_comtrade_flows` / `gold_comtrade_flows`
  não carregam mais `market_nature`** (uma classificação editável fica fora do fato do
  medalhão; requer **um** `--full-refresh` no `silver_comtrade_flows` incremental para
  purgar a coluna fantasma). O editor reflete a edição na hora (view ao vivo); o filtro +
  a análise refletem após o próximo `dbt build` (latência documentada).
- **Parte A — descongelamento:** o grupo `curated` ("Análises curadas") volta ao topnav
  (`webapi/registries.py`) e `enable_curation` passa a `true` por padrão em `dbt_project.yml`.

### Removed
- Seed `comtrade_market_nature.csv` + seu registro em "Referências" (substituído pela matriz
  editável). O caminho editável antigo (`record_flow_market`, `dim_flow_market_scd2`) volta
  re-home no pacote `embrapa_dashboard` e adaptado às convenções atuais (`dev_author`,
  `/api/attributes/*`, escala de 8 níveis, guard `_authorize_attribute_editor`).

## [1.11.0] - 2026-07-05

A **Curadoria** vira a fonte única de verdade que **dirige a ingestão** dos bancos
IBGE (PEVS/PAM/PPM): a lista de códigos baixados do SIDRA passa a sair do catálogo
editável em "Cadastro de produtos", não mais do `.env`. Tudo atrás de uma flag
reversível (`CATALOG_AUTHORITATIVE_INGESTION`, default `false`) — o resolver sempre
cai no `.env` se o catálogo estiver ausente/vazio/inacessível, então nada quebra.

### Added
- **Ingestão dirigida pelo catálogo** (`ibge/catalog_resolver.py`): quando a flag está
  ligada, os pipelines IBGE resolvem os códigos de produto a partir de
  `research_inputs.produto_catalog_log` (lido cru, antes do dbt), com **fallback para o
  `.env`** e um **cap de segurança** (`CATALOG_RESOLVER_MAX_CODES`, default 500) contra
  um cadastro acidental gigante. Metadados de engenharia (tabela/classificação/variáveis/
  janelas) permanecem no `.env`.
- **Coluna `sidra_tabela`** no log do catálogo: o PPM (rebanho SIDRA 3939 / produção
  animal 74) é roteado por ela na ingestão; auto-migrada via `ALTER TABLE ADD COLUMN IF
  NOT EXISTS`. Sub-select "Tabela PPM" no formulário de cadastro.
- **Autorização**: env override `CATALOG_EDITORS_ALLOWED_EMAILS` (paridade com
  `CURATION_ALLOWED_EMAILS`), flag `can_edit` em `GET /api/catalog/entries` (a UI esconde/
  desabilita os controles para não-autorizados; o servidor continua autoritativo com 403),
  e comandos CLI `embrapa editors|curators add|remove` para gerenciar as duas listas.
- **`embrapa catalog-seed-from-env`**: semeia os códigos atuais do `.env` no catálogo
  (idempotente; marca o `sidra_tabela` do PPM) — o backfill de cutover.
- **`embrapa doctor`**: checagem "Catalog↔env product codes" que mostra o drift entre o
  catálogo e o `.env` por banco (informativa — nunca falha).

### Changed
- **Cadastro de produtos aceita produto "pendente de ingestão"**: um código ainda não
  presente no Gold não é mais bloqueado (o catálogo agora dirige a ingestão; a próxima
  execução o busca) — vira um aviso suave em vez de erro. Um typo grosseiro (código não
  numérico) continua rejeitado.
- `deploy/ingestion/deploy.sh`: a allowlist de env do Job passa a encaminhar `CATALOG_*` +
  o dataset/tabela do log do catálogo, para a flag chegar ao Job de ingestão.

## [1.10.11] - 2026-07-04

Correções de uma auditoria manual profunda de todo o repositório (75 achados
verificados). Nenhuma mudança de schema; comportamento preservado exceto os
defeitos abaixo.

### Fixed
- **Filtros "Regime aduaneiro" e "Tipo de mercado" (COMTRADE) agora afetam de
  fato os gráficos.** Antes chegavam só à série de visão geral, que nenhuma view
  renderiza — o usuário via totais sem filtro achando que estavam filtrados. O
  filtro passou a ser aplicado no servidor à série de produtos (`productTS`) que
  as views realmente desenham, e as quantidades da visão geral usam o mesmo
  escopo filtrado.
- **Segurança dos hooks de proteção (`scripts/claude-hooks`).** As guardas de
  deleção deixavam passar `gcloud storage buckets delete`, `bq --flag rm`,
  `gcloud alpha storage rm` e `bq query … DELETE/TRUNCATE`; chaves de conta de
  serviço no padrão do repositório (`sa-*-key.json`) não eram protegidas.
  Fechadas, com testes positivos e negativos para cada regra (antes 30 de 33
  regras não tinham teste).
- **IDs de projeto GCP corrompidos na documentação de IAM/auth/custos/Looker** —
  o find/replace da renomeação v1.10.8 trocara o ID imutável
  `embrapa-dashboard-commodities` por um nome inválido (com espaço e acento);
  todo comando `gcloud`/`bq` copiado dessas páginas falhava. Restaurado.
- **Robustez da API:** endpoints POST com corpo JSON não-objeto agora respondem
  400 (antes 500); a grade de Dados rejeita mais de 5 filtros em vez de descartá-los
  em silêncio (afetava o CSV exportado); paginação de tabela filtrada recebeu
  ordenação determinística; injeção de Markdown no issue de feedback do GitHub via
  `url`/`view`/`banco` foi neutralizada.
- **Curadoria:** idempotência de criar/excluir agrupamento corrigida (retry deixou
  de dar 400); `mark_purged` passou a exigir status *Descontinuado*; caches de
  catálogo/agrupamentos invalidam juntos.
- **Configuração e docs:** `COMEX_END_YEAR` deixou de vir fixado no `.env.example`
  (evita parar a ingestão do ano corrente); `doctor` valida as variáveis do PPM;
  diversos comentários/documentos desatualizados alinhados ao código
  (vocabulário de industrialização, taxonomia de flags, CHANGELOG, SECURITY,
  índices de PLANS).

## [1.10.10] - 2026-07-03

Melhoria de UI: o alternador de modo foi para a barra lateral.

### Changed
- **O alternador "Banco único · Multi-fonte" saiu do menu superior e passou para o
  topo da barra lateral**, junto da seleção de dados — é ele que decide se a lista
  abaixo é de um único banco ou do conjunto multi-fonte —, deixando a barra superior
  mais limpa. No celular ele já ficava no topo do menu lateral; agora o desktop segue
  o mesmo lugar. Em larguras de barra lateral bem estreitas, os dois segmentos
  empilham em duas linhas de largura total, sem cortar os rótulos.

## [1.10.9] - 2026-07-03

Conclusão da renomeação de terminologia na interface — o v1.10.8 renomeou os
identificadores e o schema do BigQuery, mas deixou várias strings visíveis ainda
como "commodity".

### Fixed
- **Rótulos da interface acertados para "produto" (item individual) ou
  "agrupamento" (cesta cruzada de fontes):** o seletor das perspectivas cruzadas
  agora mostra de fato **"Todos os agrupamentos"** (era "Cesta completa" —
  anunciado no v1.10.8, mas não aplicado no código); os seletores de "Valor
  agregado", "Finalidade econômica" e "Nível de industrialização" passaram a
  exibir **"Agrupamento"**; e as telas "Perfil do produto", "Comparativo entre
  produtos", "Cadastro de produtos", "Sobre o dashboard" e os textos do topo
  deixaram de chamar o item de "commodity". O termo "commodity" segue reservado
  ao eixo de industrialização ("Commodity Pura").

### Changed
- **Documentação e scripts alinhados ao novo nome:** `docs/setup.md`, os
  cabeçalhos dos skills, comentários de `ci.yml`/`dbt-build-prod.yml` e a prosa de
  `ARCHITECTURE.md` / `docs/frontend_data_contract.md` / `docs/gold_data_model.md`
  / `docs/operations_runbook.md` deixaram de descrever o sistema atual com o nome
  antigo; os scripts de exportação passaram a rotular o CSV com "Produto"/
  "Agrupamento".
- **`docs/migration_history.md`** recebeu o registro (que faltava) do cutover de
  schema do v1.10.8: renomes de tabela/coluna, remoção de `code_prefix` e o drop
  das 5 tabelas antigas.

## [1.10.8] - 2026-07-03

Terminologia precisa + renomeação do projeto para **"produtos agrícolas"**.

### Changed
- **Terminologia de 5 termos, consistente na UI:** **produto** = 1 item de um
  banco; **agrupamento** = produtos de *vários* bancos (perspectivas multi-fonte);
  **cesta** = produtos de *um único* banco (seleção por filtros); **commodity** =
  produto *sem* diferenciação (eixo "nível de industrialização"); **manufaturado**
  = produto *com* diferenciação. As perspectivas cruzadas passam a chamar a
  seleção de "Agrupamento" (era "Commodity"), com "Todos os agrupamentos" no lugar
  de "Cesta completa". "commodity" fica reservado ao eixo de industrialização;
  os itens individuais seguem como "produto".
- **Projeto renomeado de "commodities" para "produtos agrícolas"** — o dashboard
  cobre produtos agrícolas como um todo, não só commodities. Renomeados: o título
  da aba e do topo ("Análise histórica de produtos agrícolas"), a tela "Sobre o
  dashboard", a descrição do pacote e o título nos docs (README, ARCHITECTURE,
  CONTRIBUTING, CLAUDE.md). O **repositório GitHub** virou
  `embrapa-dashboard-produtos-agricolas` (com o Workload Identity Federation do CI
  repontado) e o **nome de exibição do projeto GCP** virou "Produtos Agricolas
  Dashboard". O **ID do projeto GCP permanece `embrapa-dashboard-commodities`**
  (imutável; embutido em BigQuery/Cloud Run/IAM) — só o nome de exibição mudou.

## [1.10.7] - 2026-07-02

Correção de um bug de servidor que derrubava as perspectivas multi-fonte com
seletor de commodity (Coeficiente de exportação, entre outras).

### Fixed
- **`/api/catalog` retornava 500 em produção, quebrando as análises cruzadas.**
  Duas commodities no `gold_produto_agrupamento` — PEVS **3433 (Carvão vegetal)** e
  **3434 (Lenha)** — estavam com `agrupamento_id` NULL (uma entrada do catálogo salva
  sem agrupamento). No `produto_catalog()` isso virava uma **chave de dicionário
  `float` NaN** misturada com as chaves texto; o provedor JSON do Flask serializa
  com `sort_keys=True`, tentava ordenar `NaN` contra `str` e estourava
  (`'<' not supported between float and str`), **derrubando o endpoint inteiro**.
  Com o `agrupamentoCatalog()` vazio, a perspectiva "Coeficiente de exportação" (e os
  seletores de commodity das demais cruzadas) exibia "Indicador indisponível".
  Agora uma linha com `agrupamento_id` nulo é **ignorada** (com log de aviso) em vez
  de derrubar a resposta — uma única linha malformada nunca mais quebra todas as
  views. As duas commodities ficam fora das análises cruzadas até receberem um
  agrupamento (continuam normais nas views de banco único). Teste de regressão
  adicionado. Diagnosticado reproduzindo no preview contra os dados reais de prod.

## [1.10.6] - 2026-07-02

Correção **real** do menu de filtros no celular e no desktop — a v1.10.5 não
resolveu (e piorou no iPhone). O diagnóstico desta vez foi feito reproduzindo o
bug num navegador real na largura de iPhone, não às cegas.

### Fixed
- **Seções do menu de filtros "achatadas" e modal sem rolagem (celular E desktop).**
  A causa real não era a rolagem aninhada do iOS (hipótese da v1.10.5), e sim um
  colapso de layout: o corpo do modal (`.fm-body`) é uma coluna flex e suas seções
  ficavam com o `flex-shrink` padrão (1) — então, quando a seção Geografia ficava
  alta, o flexbox **encolhia** Produtos/Período/Qualidade até virarem tiras de ~5px
  e o corpo nunca transbordava, logo **não rolava** e não dava para ver nem editar
  as opções. Afetava todo celular e janelas de desktop com menos de ~950px de
  altura. Corrigido com `.fm-body > .fm-section { flex-shrink: 0 }`: as seções
  mantêm a altura natural e o corpo rola como uma única região (como o próprio
  design já pretendia). A v1.10.5 havia "achatado" as listas internas no celular,
  o que inflava a Geografia para ~48000px e agravava o colapso — isso foi
  **revertido**; as listas voltam a ser roladores internos compactos (a coluna de
  municípios pode ter até 300 linhas).
- **"Círculo" cinza atrás do resumo da Geografia no celular.** Era o *pill* de dica
  em cascata (`.fm-cascade-hint`, `border-radius:999px`): com o texto longo
  quebrando em várias linhas num telefone estreito, ele inchava num borrão quase
  circular. Agora usa cantos normais e alinha o ícone ao topo.

### Changed (internal)
- `index.html` passa a ser servido com `Cache-Control: no-cache`, para que o
  `?v=<versão>` dos CSS estáticos (nomes sem hash) sempre chegue ao navegador em
  vez de uma casca antiga em cache prender a versão velha do CSS/JS. Teste
  adicionado (`test_webapi_app`). `?v=` dos CSS → 1.10.6.
- Removido `-webkit-overflow-scrolling: touch` (obsoleto no iOS moderno) e mantido
  `overscroll-behavior: contain` para conter a rolagem interna. Sem mudança visual
  no desktop além da correção do colapso.

## [1.10.5] - 2026-07-02

Correção do menu de filtros travado no iPhone/iOS Safari — funcionava no emulador do
Chrome, mas não no aparelho real.

### Fixed
- **Menu de filtros ("Editar filtros") inutilizável no iPhone (iOS Safari).** O modal tinha
  listas com rolagem *aninhada* (`.fm-grid-scroll` dos produtos/flags de qualidade e cada
  coluna `.fm-geo-list` da geografia) dentro do corpo rolável. O iOS Safari **não encadeia**
  a rolagem restante de um scroller interno para o pai (o Chrome encadeia — por isso o
  emulador passava): um toque que começasse sobre uma dessas listas prendia o gesto e o
  modal parecia **congelado**, sem alcançar o rodapé (Redefinir/Cancelar/Aplicar). No
  celular (≤600px) as listas internas agora são só layout (`max-height: none; overflow:
  visible`), deixando **uma única região de rolagem** (o corpo do modal); adicionados
  `overscroll-behavior: contain` + `-webkit-overflow-scrolling: touch`. O DOM de municípios
  continua limitado por `GEO_RENDER_CAP=300`.
- **Rodapé do modal fora da tela no iOS.** O teto de altura usava `100vh`, que no iOS mede a
  viewport *grande* (barra de URL recolhida), empurrando o rodapé fixo para baixo da dobra.
  Adicionado par de *fallback* com `100dvh` (viewport visível/dinâmica) — o `vh` fica como
  reserva para navegadores sem `dvh`.
- Toques nas caixas de seleção da geografia ganharam área maior (padding 5px → 9px), acima
  do conforto mínimo do iOS. Trilho decorativo do cabeçalho de seção agora tem
  `pointer-events: none` (nunca intercepta um toque).

### Changed (internal)
- Os CSS estáticos (`colors_and_type.css`, `dashboard.css`, `filter-menu.css`) têm nomes
  fixos (sem hash), então navegadores os mantêm em cache. Adicionado `?v=<versão>` aos
  `<link>` em `frontend/index.html` para forçar o download da versão nova — **incremente
  junto com a versão do app** a cada mudança de CSS. Sem alteração no desktop.

## [1.10.4] - 2026-07-02

Mobile/tablet responsiveness pass for four admin/utility surfaces that still assumed
desktop width.

### Fixed
- **"Cadastro de commodities" e "Nível de industrialização" no celular/tablet.** As
  tabelas largas (9 e 4 colunas) transbordavam ~800–960px no celular e ~400–580px no
  tablet — viravam um scroll horizontal inútil. Agora **reflow em cartões empilhados**
  (mesma convenção da tela "Saúde do sistema", via `data-label`): o cadastro vira cartões
  ≤768px (celular + tablet retrato) e o classificador de industrialização ≤560px (celular;
  cabe no tablet). A barra "Aplicar à base" e o seletor "Agrupar por" passam a quebrar
  linha. Nada muda no desktop.
- **Menu de filtros:** o rodapé da seção de geografia ("Malha IBGE: 5571 municípios ·
  mesorregião/microrregião…") era um único filho flex com `flex-shrink: 0` e vazava ~230px
  do painel no celular — agora encolhe e quebra em duas linhas.
- **Janela "Citar painel":** tinha `overflow: hidden` sem `max-height`, então em telas
  baixas (ou citações longas) o modal era **cortado sem rolagem**. Agora é limitado à
  altura da viewport com o **corpo rolável** (o cabeçalho e o ✕ ficam fixos e visíveis).

## [1.10.3] - 2026-07-02

Post-migration audit follow-ups (v1.10.0→v1.10.2): a multi-agent audit found no
high-severity bugs; this fixes the confirmed medium/low findings plus stale-doc and
dead-code cleanup.

### Fixed
- **Cadastro rejects an invalid `banco` token.** A banco outside the 5 valid catalog
  tokens (pevs/pam/ppm/comex/comtrade) silently bypassed the code-existence guard and
  wrote a junk catalog row that never joined in `gold_produto_agrupamento`. The writer
  now rejects it loudly (400).
- **Add form no longer loses your input on a failed write.** A 400 (duplicate/inexistent
  code) or 403 (not on the editor allowlist) kept the red banner but wiped the form; it
  now resets + closes **only on success**, preserving your input to correct.
- **"Cadastro de commodities" no longer remounts every dropdown on each keystroke.** The
  agrupamento `<select>` was defined inside the render (new identity per render); hoisted
  to a stable module-level component — also fixes an unassigned "stray" entry showing the
  first group instead of a blank placeholder.
- **Descontinuados now shows the orphan's agrupamento.** It was sourced from the
  removal tombstone (always NULL); now taken from the commodity's last *active* row.
- Add form: the ✓/✗ code hint is now banco-aware (no brief false "✓" right after switching
  banco); `catalog_status` uses a NaN-safe year guard.

### Changed (docs / internal)
- Corrected stale `code_prefix`/prefix wording to exact-code across the gateway/lifecycle
  docstrings, the `hidden_code_predicate` macro, and the `gold_produto_agrupamento`
  BigQuery description; documented the quality taxonomy as **11-value** (9 emitted + 2
  reserved) in README / CLAUDE.md / the quality PLAN.
- Removed dead `code_prefix` test fixtures; retired the misleading `commodity_crosswalk`
  mock in the Referências test; added the reverse (catalog→CSV) seed-bijection guard.

## [1.10.2] - 2026-07-02

Make the data-quality tags self-explanatory in the dashboard, and reserve the
structure for future auto-filled ("inferido") values.

### Added
- **Legenda de qualidade na perspectiva "Qualidade dos dados"** — um painel
  *"O que significa cada flag?"* (recolhível) documenta **todas** as marcas de
  qualidade com uma descrição em pt-BR clara (redação da aba "Qualidades" do Contrato
  de Dados), independente das flags selecionadas. Além disso, cada card e legenda de
  gráfico agora mostra a descrição como *tooltip* ao passar o mouse. O catálogo
  (Glossário) aponta para essa legenda como referência canônica.
- **Dois níveis reservados `inferido`** (`Quantidade inferida` / `Valor financeiro
  inferido`) — marcados como *reservada* na legenda e plumbados por toda a stack
  (registro de flags, mapas do backend, contrato `qualityTs`, filtro, `accepted_values`
  do dbt) exatamente como os níveis outlier/problemático: **aceitos-mas-ausentes**
  (sempre 0 hoje), prontos para quando um pipeline de preenchimento automático existir.
  Nenhum modelo do Gold os emite ainda — a taxonomia apenas reserva os ids.

### Notes
- Deploy é image-only (a única mudança de dbt é `accepted_values`, um teste — sem
  rebuild). Também leva a correção do seed "Tipos de mercado" (v1.10.1) ao prod.

## [1.10.1] - 2026-07-02

### Fixed
- **"Tipos de mercado" agora aparece em "Tabelas de referência".** A seed
  `comtrade_market_nature` (a natureza de mercado — consumo / processamento — por par
  regime aduaneiro × fluxo do COMTRADE) materializava no `silver` e já alimentava o
  pipeline, mas nunca havia sido registrada no catálogo de Referências (`_SEED_CATALOG`),
  então não era consultável. Registrada como somente-leitura (calibração). Verificada
  fiel à aba "Tipos de Mercado" da planilha Contrato de Dados (25 pares de natureza
  definida; os pares ausentes = "Não se aplica").

### Added
- Teste de regressão (`test_every_seed_csv_is_a_consultable_reference_table`) que garante
  a bijeção seed CSV ↔ `_SEED_CATALOG`: uma nova seed que materialize no `silver` mas não
  for registrada no catálogo de Referências passa a quebrar o CI (com uma lista de exclusão
  explícita e documentada para casos intencionais, como a `commodity_crosswalk` aposentada).

## [1.10.0] - 2026-07-02

Simplify the commodity catalog: each commodity is registered by its **exact source
code**, one at a time — no more prefixes. A redesigned, guided add screen that **won't
let you register a code that doesn't exist**, and status columns showing each
commodity's current state in the dashboard.

### Added
- **Catalog status columns** — the "Cadastro de commodities" table now shows, per
  commodity, its current Gold state: **linhas na Gold**, **período coberto**
  (ano mais antigo–recente) and a **tem-dados** indicator (a registered code with no
  Gold rows reads "sem dados"). Backed by one cheap cached aggregate per source
  (`GET /api/catalog/status` → `gateway.fetch_source_code_stats`).
- **Code autocomplete + hard existence check on the add form** — the code field
  autocompletes from the source's REAL product list (`GET /api/catalog/source-codes`),
  shows a live ✓/✗ hint, and both the client AND the server (`serving/curation.
  _assert_code_exists`) **reject a code that doesn't exist in the source** (HTTP 400,
  pt-BR reason). You can no longer register a phantom commodity.

### Changed
- **`code_prefix` eliminated end-to-end** (DB, backend, dbt, UI). Every commodity is
  keyed by its exact `(codigo_produto, banco)`; the cross-source bridge, the F7
  visibility gate (`dim_produto_visibility` + `hidden_code_predicate`), the PAM/PPM
  serving joins, the orphan diff and the purge plan all switched from
  `LIKE code_prefix||'%'` to exact `= code`. Behavior-preserving — after the v1.9.5
  import every entry's prefix already equalled its exact leaf code.
- **The "Adicionar commodity" screen was redesigned** — a clear labelled grid (banco ·
  código · agrupamento · ciclo · descrição) with inline validation feedback, replacing
  the cramped free-form row. Registration is one code at a time.

### Removed
- The prefix-disjointness write guard and the coarse-prefix purge resolution (both
  moot once codes are exact).

### Operator follow-up (zero-downtime column removal — two steps around the deploy)
- **Before deploy** (makes prod ready for the new writer; the old revision is unaffected —
  it still writes a non-null value into a now-nullable column):
  `ALTER TABLE research_inputs.produto_catalog_log ALTER COLUMN code_prefix DROP NOT NULL;`
- **After the new revision is live and verified** (fully removes the column — the new code
  never references it):
  `ALTER TABLE research_inputs.produto_catalog_log DROP COLUMN code_prefix;`

## [1.9.5] - 2026-07-02

Connect Curadoria (Cadastro de commodities) and Engenharia de Atributos (Nível de
industrialização) — one catalog, in sync.

### Changed
- **The industrialization worklist now reads the SAME live commodity catalog the
  "Cadastro de commodities" editor uses** (`seam_curation.catalog_worklist` → the
  append-only `produto_catalog_log`). So both features share identical
  banco+código+descrição+agrupamento, any catalog edit (new/renamed/moved/removed
  commodity or group) propagates to both automatically, and **PAM/PPM now group by
  commodity** (they live in the catalog with their agrupamentos, unlike the crosswalk).
  Replaces the old worklist that read the Gold code universe + the crosswalk (which
  lacked PAM/PPM). The value-added analysis is unchanged (it reads the classification
  log directly).
- **"Código" column** in the classifier no longer cramped — codes stay on one line with
  room to breathe.
- Page subtitle for "Nível de industrialização" updated for the 8-level scale (was
  "(bruta/processada)").

### Fixed
- `catalog_worklist` no longer 500s when a catalog entry has a NULL agrupamento/
  descrição/ciclo — BigQuery returns those as `NaN` (float), which broke the group sort;
  now normalized to None.

## [1.9.4] - 2026-07-02

Engenharia de Atributos — the per-code industrialization scale is now an **8-level ordinal
taxonomy** (Commodity Pura → Manufaturado Especializado), replacing the old 3-value
bruta/processada/misturado. Backend storage is open-vocabulary, so no schema change.

### Changed
- **Industrialization is now an 8-level ordinal scale** (`Commodity Pura`, `Higienizada`,
  `Acondicionada`, `Consumível`, `Subproduto`; `Manufaturado Artesanal`, `Industrial`,
  `Especializado`), each with a researcher-facing definition. The classifier editor offers the
  8 options + a reference legend ("O que significa cada nível") and per-option tooltips.
- **The "Valor agregado" analysis is redesigned as a per-level gradient** instead of a binary
  Bruto×Processado split: stacked-area of export value (US$ bi) and volume (mil t) by level, a
  per-level unit-price chart (US$/kg), and a "prêmio de processamento" = price of the most-
  processed present level ÷ the least-processed. New KPIs (níveis presentes, nível predominante).
  The seam/serializer now emit per-level series (`byLevel`/`byLevelWeight`/`byLevelPrice`).
- **PAM and PPM are now classifiable.** The industrialization worklist covers every live source
  (`CLASSIFIABLE_SOURCES`) — IBGE PEVS/PAM/PPM + MDIC COMEX + UN Comtrade — so their commodities
  can be classified too (the value-added analysis itself stays COMEX-only).

### Added
- Glossary + view descriptions updated for the 8-level scale and the two families
  (Commodity × Manufaturado).

## [1.9.3] - 2026-07-01

A mobile-responsiveness fix for the "Saúde do sistema" page — the per-banco operational
table now reflows to readable cards on phones. Frontend-only (no dbt/Gold change).

### Changed
- **"Saúde do sistema" is now properly adapted to phones.** On tablet the page was already
  fine, but on a phone the 6-column per-banco operational table ("Estado atual de cada fonte")
  had no mobile treatment: squeezed into ~290px it collapsed every cell to unreadable
  vertical letter-columns (bank names wrapping "I-B-G-E-P-P-M") behind a horizontal scroll.
  It now **reflows to one stacked label:value card per banco on phones (≤560px)** — the
  app's established "two-column sheet → list" convention (`.pp-spec` / `.ab-banco-meta`) — via
  `data-label` attributes read only by a phone-scoped `@media` block, so tablet (≥561px) and
  desktop render byte-identical. Also stacked, on the narrowest phones (≤480px): the
  "Arquitetura operacional" key/value rows, the shared `SectionHeader` title + caption
  (was crushing into two columns), and a wrapped alert timestamp (no longer flung to the
  right edge, orphaned from its title). Frontend-only; no dbt/Gold change.

## [1.9.2] - 2026-07-01

Curadoria "Cadastro de commodities" editor overhaul — agrupamentos become a first-class,
fully editable entity, each code now shows its original source description, and the vestigial
"Industrialização" field is removed. `dim_produto_catalog` drops one column (rebuilt on the
next prod build); no other Gold change.

### Added
- **First-class AGRUPAMENTOS (groups) in the "Cadastro de commodities" editor.** Groups were
  previously *derived* (the distinct set of `agrupamento` names on catalog entries) — no empty
  groups, no rename, no delete. They are now a real registry (`research_inputs.agrupamento_log`,
  append-only, IAP-attributed, keyed by `group_id` == a catalog entry's `agrupamento_id`) with a full
  lifecycle: **create** (incl. empty groups), **rename** (re-tags the group's member entries), and
  **delete** (blocked while the group still has members — reassign first). A researcher can also
  **move a commodity between groups** inline. Backend `serving/agrupamentos.py` +
  `/api/catalog/groups` (GET) + `/api/catalog/group` / `/api/catalog/group/remove` (POST).
- **The source's ORIGINAL description per code** in the editor — a read-only "Descrição (fonte)"
  column showing the name the source (IBGE / NCM / HS6) gives each code, via `fetch_products`.

### Removed
- **The catalog's free-text "Industrialização" field, everywhere** (writer, `gateway` read,
  `dim_produto_catalog`, `_sources.yml`, the editor column + Add form). It was vestigial —
  nothing downstream consumed it — and duplicated the concept owned by the separate **Engenharia de
  Atributos · Nível de industrialização** feature (the versioned `dim_code_industrialization_scd2`),
  which is now the single home for industrialization.

## [1.9.1] - 2026-07-01

UI polish across the shell — a bank-operability system-health page, a clearer feedback entry
point, and a roomier filter-menu product picker. Frontend-only (no dbt/Gold changes).

### Changed
- **The filter menu's product list is no longer cramped, for every banco.** The products
  section was capped at a tight 132px scroll box while the whole modal grew unbounded and the
  backdrop scrolled — a nested double-scroll that made picking from long product sets awkward
  (worst on PPM's 23 flat products and the COMEX/Comtrade NCM/HS trees). The modal is now a
  fixed-height flex column — a pinned header, a single scrolling body, and a **pinned footer**
  so "Aplicar filtros" always stays in view — and the product list gets a roomy,
  viewport-responsive height (`clamp(240px, 46vh, 460px)`, up from 132px). Short lists (e.g.
  PEVS/PAM) still size to their content with no wasted space; long lists and expanded trees get
  ~3× the visible rows. Verified across all five live bancos and on a short (640px) viewport.
- **The topbar "Reportar problema" action is now "Enviar feedback".** The button opened a
  dialog that already accepted a problem, a question (dúvida) OR a suggestion, but its label
  implied problems only — and, unlike "Citar painel" / "Compartilhar", it rendered with no
  icon (the `feedback` icon was missing from the registry, so `Icon` returned null). Relabeled
  to the encompassing "Enviar feedback" (+ a matching message-bubble icon), and the dialog
  title is now "Fale com a equipe".
- **"Saúde do sistema" is now focused on bank OPERABILITY, not data quality.** The page
  previously leaked single-bank data-quality content (a PEVS-only "% de linhas íntegras"
  chart + a PEVS quality-spike alert + a PEVS-scoped refresh KPI), which both duplicated the
  dedicated **Qualidade dos dados** perspective and ignored the other five banks. It now
  reports multi-bank operability only, from real backend signals:
  - KPIs: **Status geral**, **Bancos operando** (X/Y), **Volume total na Gold** (rows summed
    across sources), **Alertas operacionais** (real failed Gold queries).
  - The per-bank matrix gained **Fonte** + **Período coberto** columns (live `year_start–year_end`)
    alongside the real per-bank Gold-query status.
  - The architecture card surfaces the **running app version**, the system-wide temporal
    amplitude, an honest "telemetria de execuções não monitorada" note, and a pointer to the
    Qualidade dos dados perspective (where data-quality diagnostics live).
  - Removed the PEVS-only quality chart/alert/KPI + the retired run-history card, and swept the
    orphaned CSS (`hs-runs*`, `hs-dur/hs-delta`, `hs-status-ok`, `hs-alert-warn/info`). The
    page hero subtitle no longer promises "qualidade das tabelas Gold".

### Fixed
- **Missing icons that rendered blank.** Added the icons the app referenced but the registry
  lacked: `feedback` (topbar button), `bug_report` / `lightbulb` (the Problema / Sugestão
  category chips in the feedback dialog — only Dúvida had one before), `check_circle` (the
  feedback "enviado" confirmation), and `inventory_2` (the "Cadastro de commodities" sidebar
  item). All were silently rendering nothing.

## [1.9.0] - 2026-07-01

Unfroze **Engenharia de Atributos** and converted the market-nature (tipo de mercado) axis
from a researcher-editable-in-UI table to a **seed-driven** classification transcribed from
the "Contrato de Dados" sheet. Full UN Comtrade flow/regime/market filter surface, wired
reporter-agnostically so it lights up as more reporters are ingested.

### Added
- **Seed `comtrade_market_nature`** — the (customs_code × normalized flow) → {consumo, processamento}
  economic-purpose classification, transcribed from the "Tipos de Mercado" tab of the Contrato de
  Dados sheet. Joined in `silver_comtrade_flows` and propagated (`any_value`) through
  `gold_comtrade_flows` → `serving_comtrade_annual`. Uniqueness-tested on `(customs_code, flow)`;
  `market_nature` accepted-values-tested `[consumo, processamento]`.
- **"Finalidade econômica" analysis** (`curated_market_nature` → `ViewMarketNature`) — COMTRADE
  value by seed-classified purpose (consumo × processamento), read from the serving mart
  (`/api/cross/market-nature`). Replaces the frozen researcher-editable market-nature editor.
- **UN Comtrade filter dimensions** — "Tipo de mercado" (server param `market`) and "Regime
  aduaneiro" (`customs`) join "Fluxo" in the filter menu, trigger bar, and URL state (`mk`/`cx`).
  The predicates are reporter-agnostic; they currently return data only where a reporter declares
  per-customs-procedure detail.

### Changed
- **Engenharia de Atributos is live again.** The per-code industrialization editor ("Nível de
  industrialização" / "Valor agregado") is unfrozen and researcher-editable; `DBT_ENABLE_CURATION`
  is now `true` so the gated SCD2 view keeps rebuilding on every prod build. The `enable_curation`
  dbt var now gates **only** the industrialization SCD2 — market-nature is never gated.
- **Market-nature is no longer editable in the UI.** It is sourced entirely from the seed; there is
  no "Tipo de Mercado" editor entry and no write endpoint.

### Removed
- All flow-market editor machinery (no backward compatibility): the `flow_market_log` table +
  writer, `record_flow_market` / `flow_worklist` endpoints, the `_flow_market_map` /
  `_market_nature_accumulate` seam helpers, the frontend flow-market draft store, and
  `BQ_FLOW_MARKET_LOG_TABLE`. Market-nature now reads the serving mart directly (no Bronze scan).

### Also in this release
- **Filter-menu hardening** — a single URL-state encoder (`window.buildUrlState`) shared by every
  writer, fixing município loss on reload, the geo-mesh load race, over-100% "Linhas" shares, a
  focus-trap, and a handful of chip/value edge cases surfaced by the filter-menu audit.
- **NCM/HS6 product tree** — the COMEX/Comtrade product picker gained an expandable SH2 ▸ SH4 ▸ SH6
  tree with tri-state parents (a pure view over the leaf-code selection — no backend change).
- **SH-chapter labels** — human-readable SH2 chapter names for the product groups (`shChapters.js`).

### Notes
- **Reporter scope.** The `un_comtrade` banco is pinned to Brazil's own declaration, and Brazil
  reports only the aggregate customs procedure (C00), so the regime/market filters are empty for
  Brazil today. The classification is applied to every reporter in the mart, so the filters need
  **no code change** to light up as other reporters' data is used — the world view is already
  surfaced by the "Finalidade econômica" analysis. Spec: `PLANS/comtrade_flows_regimes_market.md`.

## [1.8.1] - 2026-06-30

Post-v1.8.0 adversarial audit of the change set (6-lens fan-out; 3 confirmed / 6 refuted,
0 critical). Three follow-up fixes.

### Fixed
- **Yield ranking no longer mislabels kg/ha with a magnitude word (audit CORR-1).** BarChart
  gained a `compact` flag and ViewProductivity passes `compact={false}`, so a 3.500 kg/ha yield
  reads "3.500" — matching the per-UF tile map — instead of "3,5 mil". The v1.8.0 compact-label
  change had applied magnitude scaling to unit metrics too.
- **Raw-table browse offset is now bounded (audit COST-1).** The "Estrutura de dados" explorer
  exposed Bronze/Silver tables to the free `tabledata.list` browse path, which passes the request
  `offset` straight to `start_index`. `RAW_TABLE_MAX_OFFSET` (5M) clamps it in `fetch_table_rows`
  and `fetch_seed_rows`, so an absurd `?offset=…` can't trigger a needless deep storage skip.
- **Backend "Estrutura de dados" view description matches the frontend (audit CONS-1).** The
  parity registry entry regained its trailing "Para conferir os dados ou rastrear de onde vem
  cada número." clause.

## [1.8.0] - 2026-06-30

Mobile-responsive pass, a 4-layer data-structure explorer, a per-(banco × perspectiva)
page hero, width-adaptive charts, and a 17-dimension audit remediation. Backend 1200
pytest / 99.91% coverage, frontend 730 vitest; all live-verified on prod BigQuery.

### Added
- **"Estrutura de dados" perspective** — browse every table across all four medallion layers
  (Bronze → Silver → Gold → Serving), grouped by layer, with row-level inspection (server-side
  pagination, sort, per-column filters, CSV export) (#185).
- **Mobile-responsive layout** — off-canvas sidebar drawer (hamburger, ≤768px), a
  pinned-to-viewport perspective sheet, and a decluttered phone topbar (mode toggle → drawer,
  utility actions → "⋯" menu) (#180, #183, #184).
- **Per-(banco × perspectiva) page hero** — the intro text now reflects the active banco *and*
  perspective; selfData perspectives (Produtividade/PAM, Fluxos, Sazonalidade) on a live banco
  now render the full hero with the maturity banner + provenance/selection box (#185).
- **PR-level dbt unit-test gate** in CI (#179).

### Changed
- **Dynamic app version** — the dashboard reads its version from the package metadata instead of
  a hardcoded `v0.1.0` (#185).
- **Charts adapt to tight space** — annual axes thin their year labels to the rendered width
  (`yearAxis()`), bar value labels use compact magnitude ("2,9 bi"), and the year × UF heatmap
  moved to a linear axis so its labels never crush (#185).
- **About / status indicators** — friendlier per-banco onboarding copy, a dedicated colour for
  the "ingestão" maturity tag, harmonized hero status pills (maturity + usage), and a beta caveat
  banner that reads the same registry description as the "Sobre" legend (#185).
- **~99% test coverage** with CI coverage gates (backend → 100%, frontend src/ui → ~88%) (#181).

### Fixed
- **Solid chart hover tooltips** — the shared layout pins an opaque background (was transparent),
  and the year-over-year chart drops a d3 sign flag that made Plotly dump the raw unrounded
  percentage (#185).
- **Card text never overflows** — a global overflow-wrap guard, and the geographic auto-scale uses
  per-tile magnitude so small UFs aren't rounded to zero nor large ones clipped (#185).
- **17-dimension audit remediation** — purge `code_prefix` resolution, REST `flow` validation,
  curation orphan-cache invalidation, and assorted backend / dbt / frontend hardening (#185).
- **dbt** — PPM unit test mocks `product_unit_factors` (un-breaks the prod build) and the 1985
  PAM/PPM currency-reform correction (#178, #179).

## [1.7.0] - 2026-06-27

### Added — Curadoria: researcher-editable commodity catalog

Replaces the rejected Google-Sheets "contrato de dados" proposal with an **in-dashboard**
admin surface writing to BigQuery `research_inputs`. Researchers now control what enters and
exits the dashboard without a deploy, with the destructive path kept human-gated. Spec:
`PLANS/curadoria_catalogo.md`. 941 pytest / 273 vitest green; the Gold cutover was proven
row-identical on real data and the whole feature was live-verified end-to-end on prod BigQuery.

- **3-way nomenclature split.** The frozen feature historically called "Curadoria" is really
  *feature engineering* → renamed `serving/attribute_engineering.py`; the shared
  append-log / IAP-author / idempotency infra is `serving/research_inputs.py`; the name
  **Curadoria** now means the catalog (what enters/exits).
- **Referências** — a read-only viewer for the calibration seeds (currency-reform factors, unit
  conversions, code/country dimensions, …) with a per-row "reportar valor incorreto" →
  feedback loop. No edit rights; engineers fix the version-controlled CSVs.
- **Editable commodity catalog.** `research_inputs.produto_catalog_log` →
  `core/dim_produto_catalog` → `gold_produto_agrupamento`; the `commodity_crosswalk` **seed is
  RETIRED**. Append-only writer (IAP author + `change_id` idempotency), a per-catalog editor
  allowlist (`research_inputs.catalog_editors`), an on-write prefix-disjointness guard, and the
  **"Cadastro de commodities"** admin UI (add / remove / edit; the in/out *Ciclo de Vida* per
  Agrupamento).
- **Orphan → Descontinuado lifecycle.** A commodity removed from the catalog whose Gold data
  still lingers is auto-detected (on the dbt-build boundary) and marked Descontinuado with a
  deletion warning — **never auto-deleted** (the orphan definition is the *removal transition*,
  grounded on real data to avoid false-flagging legitimately-uncataloged products).
- **Human-gated purge.** `embrapa purge-orphan` is a backup-gated *planner* that prints the
  scoped `DELETE`s for an operator to run (the agent never runs them); `embrapa mark-orphans`
  drives the auto-mark on the build cadence.

### Added — Q1 quality outlier/problemático detection

`data_quality_flag` is now a **9-value taxonomy** (was 4–5), surfacing implied-price anomalies on
top of the missing/incomplete flags. Spec: `PLANS/quality_outliers_and_visibility_gate.md`.
Activated in prod via a Gold rebuild (it rewrites `data_quality_flag` row-by-row).

- **The 9 values** (id → pt-BR label): `OK` → *Normais*; `MISSING_VALUE` → *Valor financeiro
  ausente*; `MISSING_QUANTITY` → *Quantidade ausente*; `MISSING_WEIGHT` → *Peso ausente*
  (COMEX/COMTRADE only); `INCOMPLETE` → *Incompleto*; `OUTLIER_QUANTITY` → *Quantidade atípica
  (válida)*; `PROBLEMATIC_QUANTITY` → *Quantidade problemática (provável erro)*; `OUTLIER_VALUE` →
  *Valor atípico (válido)*; `PROBLEMATIC_VALUE` → *Valor problemático (provável erro)*.
- **Outlier vs problemático.** An **outlier** is a high-magnitude but price-consistent row (a real
  big number). A **problemático** row has an implied unit price (value ÷ quantity) more than
  `quality_price_k` (=100×) above or below the product's median — i.e. a likely typo (e.g. the
  COMTRADE `weight = 1` placeholders).
- **Magnitude floor.** `quality_value_floor` (=100 000) skips rows below this deflated-BRL / USD
  value, stripping tiny-municipality rounding noise so a single global threshold works across all 5
  sources. IBGE is scored on the **deflated** `val_real_ipca_brl` (nominal would manufacture a fake
  pre-1995 hyperinflation tail); trade on nominal USD value / `net_weight_kg`. PPM stock (herd) rows
  have no value, so they are scored qty-only.
- **dbt vars** (`dbt/dbt_project.yml`): `enable_quality_outliers` (now **TRUE** in prod; `false`
  falls back to the legacy 4-value flag, compiled byte-identical), `quality_price_k` = 100,
  `quality_outlier_k` = 4.0, `quality_min_obs` = 100, `quality_value_floor` = 100 000.
- **Materialized rates** (share of **all rows**, from `serving.serving_quality_by_source`) —
  *problemático*: PEVS 0.0009 %, COMEX 0.0057 %, PAM 0.020 %, PPM 0.0003 %, COMTRADE 0.15 %;
  *outlier* (the valid-but-large tail): PEVS 0.42 %, PAM 0.29 %, PPM 0.46 %, COMEX 0.61 %,
  COMTRADE 0.24 %.

### Added — F7 Ciclo de Vida visibility gate

A commodity a researcher marks **"Fazer Ingestão mas deixar indisponível"** (ingest, but keep
unavailable) is now hidden from every researcher-facing Gold read, while still visible to the admin
editor and the crosswalk. **No-op today** (0 hidden rows). Spec:
`PLANS/quality_outliers_and_visibility_gate.md`.

- New dbt model `core/dim_produto_visibility` (a view of `(source, code_prefix)` for the hidden
  commodities), the `hidden_code_predicate` macro, and `serving/sql.visibility_clause` (the Python
  builder used by the gateway's direct-Gold readers).
- The gate is applied at every researcher-facing Gold read: the 6 serving marts,
  `serving_quality_by_source`, the cross-source picker (`seam_base`), and the gateway direct readers
  (município cube, quality timeseries, quality-by-product).
- Kept **separate** from `dim_produto_catalog` so the admin editor and `gold_produto_agrupamento`
  still see the hidden rows.

### Fixed — Contrato de Dados integration

- **7th maturity stage "Ingestão".** Bank maturity gained an `ingestao` level (label *Ingestão*,
  order 3, `has_data = false` — "pipeline built, data still loading") in both `frontend/.../bancos.js`
  (`window.MATURITY`) and `webapi/registries.py` (`MATURITY`), kept at parity.
- **Quality healthy label renamed `OK` → `Normais`**, including the **"(flag = OK)" → "(Normais)"**
  KPI relabel.
- **"Tabelas de referência" sidebar entry** regained its `table_chart` icon.

Remediation of the 2026-06-24 post-v1.6.0 deep audit (report:
`docs/audits/deep_audit_2026-06-24_v1.6.0.md`; grade A−, 0 critical). All confirmed findings
(1 high, 4 medium, 3 low) fixed; 915 pytest / 267 vitest green.

### Fixed
- **`deploy.sh` no longer disables the feedback GitHub loop on redeploy (audit INFRA-1).**
  `FEEDBACK_GITHUB_REPO` is now in the env allowlist and the `FEEDBACK_GITHUB_TOKEN` secret is
  mounted via `--set-secrets` when it exists, so a routine `make webapi-deploy` keeps the loop
  active (it was silently dropping both before).
- **Feedback is written to BigQuery BEFORE the GitHub forward (audit FB-1).** The durable row
  lands first (`issue_url` NULL) and is stamped after a successful forward, so a GitHub failure
  can never orphan an issue without a log row; the docstring is corrected.
- **Curadoria freeze completed (audit FREEZE-1).** Stale `?ip=curation` / `enrich_*` deep links
  now render a neutral "Versão Futura" notice instead of the frozen editor, and the curation
  glossary section is hidden — the app is fully decoupled from curation, even via direct URL.
- **No dev-vs-prod JSX-runtime divergence (audit DEV-1).** The classic JSX runtime is now used
  in dev, build AND Vitest (`vitest.setup.js` supplies the global `React`), so all three
  exercise the same compilation path instead of dev-only-classic vs build/test-automatic.
- **Feedback message is fenced in the GitHub issue (audit SEC-1)** — no Markdown / @-mention
  injection — and a **per-author cooldown** debounces double-clicks/abuse (audit SEC-2,
  `FEEDBACK_COOLDOWN_SECONDS`, default 5s, returns 429).

### Added (tests)
- Coverage for the GitHub-forward success path, the FB-1 write-then-stamp ordering, the SEC-1
  fence, and the SEC-2 cooldown (audit TEST-1).

### Docs
- Operations runbook + `.env.example`: the feedback `FEEDBACK_GITHUB_*` Secret Manager wiring +
  the fine-grained `issues:write` token guidance (audit DOC-1).
- Completed the 2026-06-24 deep audit (`docs/audits/deep_audit_2026-06-24_v1.6.0_complete.md`):
  confirms every fix above holds, corrects a stale `CLAUDE.md` line that called the **frozen**
  Curadoria "activatable" (audit DOC-2), and records the **live prod grain + conservation
  re-check** (audit DATA-1) — all 7 Gold tables grain-unique, `gold_source_metadata` ties exactly
  to the facts (e.g. comtrade 2,294,874 rows), and the COMTRADE World-partner double-count guard
  holds (0 rows).

### Changed
- **`deploy.sh` preserves prod-only env across routine deploys.** A new git-ignored
  `deploy/webapi/.env.prod` (template: `deploy/webapi/.env.prod.example`) is layered on top of
  the repo-root `.env` (same allowlist; prod values win), so `IAP_AUDIENCE` and
  `FEEDBACK_GITHUB_REPO` — which don't belong in a dev/worktree `.env` — are applied on every
  `make webapi-deploy` instead of being silently dropped. This removes the image-only-deploy
  workaround and keeps the in-app IAP JWT verification + the feedback cooldown armed. With
  Curadoria frozen, the feedback channel (`submitted_by`) is now the live consumer of
  `IAP_AUDIENCE`.

## [1.6.0] — 2026-06-24

Headline release of the 2026-06-24 work: the **in-app feedback channel** ("Reportar problema" →
append-only BigQuery log + IAP author + optional best-effort GitHub-issue loop), **roadmap management
moved to Google Drive** (`ROADMAP.md` / `TODO.md` retired), the **Curadoria feature frozen** (deferred
to the "Versão Futura" roadmap phase, hidden from the UI), and the **rolldown-vite dev server repaired**
(`npm run dev` was blank-screening on a CJS `require` the dev server didn't rewrite to ESM). Plus the
second-pass remediation of the 2026-06-23 **post-release audit** of v1.5.3 (15-dimension,
adversarially-verified; 37 confirmed findings) and a focused deduplication sweep. Validated:
910 pytest / 267 vitest green; ruff+format+eslint clean; `vite build`, `dbt parse`, `dbt compile`
and `sqlfluff` clean.

### Fixed
- **CAGR ("CAGR a.a.") no longer inflated for series with internal year gaps.** Both
  ViewProductCompare AND ViewCrossSource annualized over the array length instead of the
  calendar-year span; per-product series are ragged (the backend emits only existing
  `(code, year)` rows), so a gapped window overstated the rate. Both now derive the period from
  the year span via a shared `window.spanYears` helper.
- **The "Valor e volume" view no longer blanks on auto-scaled stacked composition.** Its
  per-year stack total was computed by array index across ragged product layers, throwing a
  `TypeError` (or silently dropping tail years). Now aggregates by year via `window.stackYearMax`.
- **The composition Donut renders a visible ring for a single 100% slice** (a full-circle SVG
  arc collapsed to a blank ring — the common single-product selection).
- **Sub-UF/município IBGE ingestion robustness:** the IBGE-1 deadline fix had saturated every
  per-state retry budget to the 600s drain ceiling; the retry budget is now decoupled (geo-scaled
  drain CAP, request-volume retry budget), so one slow state can't eat the nightly task timeout.
- **dbt:** the `commodity_crosswalk` seed now pre-accepts `'ppm'` (the documented PPM-linkage step
  no longer hard-fails `dbt build`); `comtrade_cpc_value` pins the `mot/mos/partner2` breakdown
  axes like Silver (no double-count); the flow-market "current" read breaks `edited_at` ties on
  `change_id` deterministically.
- **Local safety hook:** the `mkfs` guard now blocks `mkfs.ext4`/`mkfs.xfs` (a `\\w` regex typo let
  the only form anyone types through), and the dbt-prod guard no longer false-positives on
  `--full-refresh --target prod` flag order.

### Changed (security / hardening / internal)
- **Cost guard:** the product-basket `codes` IN-list is now capped symmetrically with `cityCodes`
  (`_MAX_BASKET_CODES`), via `_csv_param` (SEC-1).
- **Promoted the COMTRADE single-year invariant from `assert` to an unconditional raise** (survives
  `python -O`).
- **Deduplication** (each behaviour-preserving + verified): a shared `annual_deflation_ctes()` dbt
  macro replaces the FX+inflation CTE block copied across the four Gold models (−243 lines; compiled
  SQL proven byte-identical via offline `dbt compile` + normalized diff); `resolve_clients` /
  `resolve_bq_client` now own client construction (was inlined in 5+ sites); a `magnitude.js`
  kernel + `window.scaleLabel` end the bi/mi/mil ladder + currency-label grammar duplication; an
  `EmptyCard` atom replaces three copied empty-states. PAM/PPM now wire the `product_unit_factors`
  override like PEVS (inert today — uniform behaviour).
- **Docs/parity sweep:** COMTRADE coverage start year reconciled to 1989 in both filter hints;
  `webapi/registries.py` gains the PPM `herd` capability + `rebanho` view; `contracts.js`,
  `cache.py` and `.env.example` (`BQ_BANCO_METADATA_TABLE`) brought current.

### Removed
- **`ROADMAP.md` and `TODO.md` retired from the repo.** Project vision and evolution tracking now
  live in a Google Drive document maintained for business leadership (a simpler, render-friendly
  view for non-technical stakeholders). The doc map in `README.md` / `CLAUDE.md` points there;
  `PLANS/` (engineering specs) stays in-repo and `CHANGELOG.md` remains the canonical per-version
  record of what shipped.

### Changed (product / scope)
- **Curation/enrichment ("Curadoria") frozen — deferred to the "Versão Futura" roadmap phase.**
  Per leadership decision, the partially-built, not-yet-validated data-curation feature (the per-code
  industrialization + market-nature editor and its two curated analyses) is now HIDDEN from the
  dashboard UI: the "Análises curadas" perspectives (`frontend/src/ui/views.js`) and the "Engenharia
  de atributos" sidebar editor (`AppShell.jsx`) are commented out behind FROZEN banners. The app runs
  100% decoupled from it; the backend routes, serving writers, and the SCD2 dbt view (already gated by
  `enable_curation`, default false) are kept in place + tested as the scaffold for the real future
  implementation, each marked with FROZEN comments. The operations runbook now warns against prod
  activation while frozen. No data or behaviour change for any active view.

### Added
- **In-app feedback channel ("Reportar problema").** A new dashboard button opens a modal
  (bug / dúvida / sugestão) that POSTs to `/api/feedback`; the report is written to an
  append-only `feedback_log` BigQuery table, with the author captured from the IAP identity
  and reproduction context auto-attached (the permalink to the current view/filters, app
  version, optional user-agent). When `FEEDBACK_GITHUB_REPO` + `FEEDBACK_GITHUB_TOKEN` are
  set, each report ALSO opens a GitHub issue (best-effort — a failure never blocks or loses
  the BigQuery write); unset = BigQuery-only. Reuses the curation append-log + IAP-author
  pattern. (`serving/feedback.py`, `webapi/routes.py`, `frontend/src/ui/FeedbackModal.jsx`,
  `frontend/src/data/feedback.js`.)

### Added (tests)
- Regression tests for the ragged-series fixes (`cagrPct`/`spanYears`/`stackYearMax`, single-slice
  Donut), the `_MAX_MUNICIPIO_CODES`/`_MAX_BASKET_CODES` caps, the n6 retry-budget decoupling, the
  dbt `change_id` tiebreaker + breakdown pins, and `scaleLabel`.
- **First automated coverage for `scripts/`:** Node `--test` cases for the safety-hook regexes (wired
  into CI) and a fixture test for the IBGE municipal mesh-seed generator (`_row()`).

---

## [1.5.3] — 2026-06-23

Remediation of the 2026-06-23 **full-codebase audit** (13-dimension, adversarially-verified;
report at `docs/audits/full_codebase_audit_2026-06-23.md`). Baseline health was already A− with
0 critical issues; the changes below close 2 displayed-number HIGHs, a cluster of geography-feature
gaps, and routine hardening.

### Fixed
- **The UN Comtrade banco no longer sums the whole world's trade for 2022-2023.** Its own
  overviewTS + productTS read the multi-reporter `serving_comtrade_annual` mart WITHOUT pinning a
  reporter, so for the all-reporters backfill years the "Valor total" KPI and the value/volume
  series conflated every country's trade (a large spurious jump at 2022). Both readers now pin
  `reporter = Brazil`, matching the already-correct partner/flow/cross-source readers. (audit NUM-1)
- **Sub-UF / município geography filters now survive Compartilhar / Citar.** The five v1.5.2 geo
  dimensions were missing from the share-link codec, so a cited panel silently dropped the
  territorial narrowing; they now round-trip through the URL (and `urlDecodeNum` rejects a malformed
  numeric param instead of propagating `NaN`). (audit RVC-1)
- **The Geography "Município" granularity panel shows real data.** It rendered an always-empty
  legacy list (no backend producer); it now ranks municípios from the live município cube, with an
  honest empty-state, and the button is hidden for UF-only trade bancos. (audit GEO-1)
- **Value/Volume and Concentration views no longer flash a basket-dropped figure** during the
  product × UF cube load — they honour the same `geoComboPending` guard the Overview already used.
  (audit DATA-1)
- **Ingestion robustness:** an empty/truncated COMEX download is retried as a transient instead of a
  hard chunk failure (COMEX-1); the SIDRA drain deadline scales with a state's município count so a
  dense state can't time out on a slow night (IBGE-1); the run monitor no longer crashes on a null
  scalar and stops printing a bogus `rows=0` (OBS-1/2).
- **`embrapa doctor`** backup-freshness compares fractional days, so a snapshot just past the
  threshold is correctly flagged stale.

### Changed
- **API hardening:** `POST /api/municipio-yearly` caps + type-checks `cityCodes` (a pathological or
  non-list payload is a clean 400), the app sets `MAX_CONTENT_LENGTH`, and `_json_safe` serializes
  `decimal.Decimal`. (audit SEC-1/2/4, JSON-1)
- **dbt tests:** the Gold→serving value-conservation test and the unconvertible-quantity
  curation-surface test now cover PPM and COMTRADE; `dim_geo_municipio`'s sub-UF columns are
  documented for `persist_docs`. (audit DBT-1/2/3)
- **CI / infra:** the release workflow runs a lint+test gate before publishing the prod image; the
  deploy scripts fail loudly instead of silently defaulting to `:latest`; the destructive-command
  hook now covers `gcloud run jobs` / `scheduler` / `secrets` / `iam` / `monitoring` delete.
  (audit INFRA-1/2/3)
- Documentation sweep (README / ARCHITECTURE / ROADMAP / SECURITY / dbt) to reflect IBGE PPM, the
  v1.5.2 geography feature, and the current supported version. (audit DOC-1..9)

### Security
- **Dependency CVE bumps** (`uv lock --upgrade`): cryptography 48 → 49 (the one with unambiguous prod
  reach — the TLS path to GCP), Flask 3.0.3 → 3.1.3, Werkzeug 3.0.6 → 3.1.8, pydantic-settings
  2.14.1 → 2.14.2, msgpack 1.1.2 → 1.2.1. The remaining advisories in the set were present in the
  lockfile but not reachable in this codebase.

---

## [1.5.2] — 2026-06-23

The **IBGE sub-UF geography** feature (shipped in #157 but previously undocumented) plus
two rounds of audit remediation: the 2026-06-22 quality audit (11 findings — see
`docs/audits/quality_audit_2026-06-22.md`) and a 2026-06-23 manual-scan follow-up on the
freshly-shipped geo code (3 edge-case robustness bugs). Security core re-confirmed clean.

### Added
- **Sub-UF geography + live município filter (IBGE municipal mesh).** The geography filter
  now offers the IBGE territorial levels BETWEEN UF and município — BOTH parallel divisions:
  classic **mesorregião → microrregião** and 2017 **região intermediária → imediata** — plus
  **município** as a live filter. Backed by a new `ibge_municipio_mesh` seed (~5570 municípios
  → both divisions; refreshed by `scripts/refresh_ibge_municipio_mesh.py`), the conformed
  `dim_geo_municipio` dim, a município-grained serving cube read straight from Gold
  (city-scoped + `maximum_bytes_billed`-guarded), and two BFF routes: `GET /api/geo-mesh`
  (the cascade universe) + `POST /api/municipio-yearly` (the basket + city-scoped cube). The
  cascade engine reconciles two parallel sub-UF branches with a "following" refill (re-selecting
  a parent restores its children). Applies to the municipality-grained IBGE bancos
  (`ibge_pevs`/`ibge_pam`/`ibge_ppm`); COMEX (UF-origin) / COMTRADE (international) are unaffected.

### Fixed
- **The Geography view now honours the flow filter for a COMEX product basket.** The
  basket-scoped `/api/geo-yearly` cube dropped the active export/import direction (while
  the snapshot applied it), so VALOR TOTAL + the choropleth showed all-flows figures,
  internally inconsistent with the flow-filtered rest of the app. `flow` now threads the
  frontend cache key + request → `/geo-yearly` → `seam.geo_yearly` → the gateway reader
  (which already applied it). (audit M2)
- **`ingest reconcile` now covers the PAM and PPM SIDRA sources.** The old-year
  upstream-revision escape hatch skipped every `in_all=False` source, so a correction to
  an old PPM (live) or PAM year was never re-queried; reconcile now re-fetches them
  `--full` alongside BCB/COMEX (COMTRADE stays excluded, key-gated). (audit M1)
- **UN Comtrade daily-quota exhaustion exits 0, not 1.** Quota is expected and
  self-healing (the next scheduled run resumes), so it no longer trips the Cloud Run
  job-failure alert; a genuine non-quota chunk failure still exits 1. (audit L6)
- **`fetch_banco_metadata` now honours `CACHE_CLASSIFICATION_TIMEOUT`.** It was the one
  curation-class read left pinned at the decoration-time default, contradicting its own
  "a Console maturity flip reflects within the window" contract. (audit L8c)
- **The município cube is requested via POST, so a broad sub-UF selection no longer 414s.**
  A wide narrowing (e.g. most mesorregiões of a large UF) resolves to thousands of city codes;
  sent in a GET query string they overflowed gunicorn's request-line limit (~4 KB → HTTP 414).
  They now travel in the POST body, and a non-empty city set is required — so the backend never
  scans the full ~146k-row município grid. (audit 2026-06-23 A/D)
- **An empty sub-UF selection reads as honest "no data", not an eternal spinner.** A
  legitimately-empty município cube (`[]`) was conflated with not-yet-loaded (`null`), pinning
  the view at a permanent loading state; an empty result also no longer silently falls back to
  the all-UF grid (which showed data the selection excludes). (audit 2026-06-23 B)
- **A not-yet-built `dim_geo_municipio` degrades to an empty payload, not a 500.** The geo
  readers now catch `NotFound` (mirroring `banco_metadata_overrides`), so a fresh/dev/PEVS-only
  environment returns `{municipios: []}` instead of 500-ing the whole geography menu — matching
  the documented contract. (audit 2026-06-23 C)

### Changed
- **pre-commit ruff pinned to v0.15.13** (was v0.6.9), matching the ruff CI runs, so the
  local hook can't format/lint differently than CI. (audit L1)
- **Dependabot now watches the Docker base images** (`deploy/webapi`, `deploy/ingestion`)
  so a `python:3.12-slim` / `node:22-slim` CVE surfaces as a PR. (audit L2)
- **`__version__` reads from package metadata** and `pyproject` version bumped to `1.5.1`
  (was a stale `1.0.0`; `__init__` was `0.1.0`). Nothing user-facing read either —
  cosmetic. (audit L3)
- **A warn-severity `not_null` test on the curation `edited_by` author** closes the one
  untested column on the SCD2 audit trail. (audit L8b)
- **`sa-secret-reader-prod` dev-workflow grant doc corrected** to `roles/bigquery.user`
  (matching the permission matrix + the ps1 grant script; the walkthrough said
  `jobUser`). (audit L7)

### Docs
- Added IBGE PPM to the ARCHITECTURE folder/model/scheduler trees, the `doctor` sample in
  `docs/testing.md`, and the dataset list in `docs/ownership_transfer.md` (PPM has been
  live since v1.3.0 but was missing from these). (audit L4)
- Documented the one accepted long-lived SA key (`sa-claude-code-web-dev`) + a 90-day
  rotation reminder in `SECURITY.md` / `docs/auth_architecture.md` (both previously
  claimed "no long-lived keyfiles"). (audit L7)
- Noted that editing a seed an incremental model consumes needs `--full-refresh`
  (silver_ibge_pevs header + the dbt-workflow skill). (audit L8a)
- **Documented the sub-UF geography feature across the living docs** (ARCHITECTURE,
  `docs/gold_data_model.md`, `docs/frontend_data_contract.md`, CLAUDE.md, `scripts/README.md`) —
  it had shipped in #157 with only a `PLANS/` entry. Added a cross-source `dim_geo_municipio`
  vs `dim_geo_br` UF→região consistency test. (audit 2026-06-23 docs)

---

## [1.5.1] — 2026-06-21

Hardening pass on the new **"Dados (tabela)"** raw-table endpoint, from a security-weighted
adversarial audit (40-agent sweep). The audit **confirmed the security core holds** — no SQL
injection, no arbitrary-table read past the `(banco, table)` allowlist, no cache exhaustion —
so this release is robustness + correctness on the same surface, not a vulnerability fix.

### Fixed
- **Malformed filter input now returns a clean `400`, never an opaque `500`.** A missing/`null`,
  non-numeric, non-finite (`inf`/`nan`), or non-scalar (list/dict) filter value used to raise a
  bare `TypeError`/BigQuery error that fell through to the 500 handler (with a spurious
  "Unhandled error" log). `serving/sql._coerce_filter_value` + `webapi/routes._parse_table_filters`
  now reject these as `ValueError → 400`.
- **Filtering a `DATE`/`TIMESTAMP` column works.** Such a column bound its value as `STRING`,
  so `last_refresh = <string>` was a BigQuery type mismatch → 500. The comparison now runs
  against `CAST(col AS STRING)` (verified on prod: `reference_date`/`last_refresh` filters
  on `gold_pevs_production`).
- **NULL in an `INTEGER`/`BOOLEAN`/`DATE` column no longer 500s the page.** BigQuery surfaces
  these as pandas `pd.NA`/`pd.NaT` (not float `NaN`); the JSON encoder rejected `pd.NA` and
  `pd.NaT.isoformat()` leaked the literal string `"NaT"`. `webapi/app._json_safe` now maps both
  to JSON `null`.
- **`contains` filter matches literally.** It used `LIKE '%val%'` with no wildcard escaping
  (BigQuery `LIKE` has no `ESCAPE` clause), so a value with `%`/`_` over-matched. Now uses
  `CONTAINS_SUBSTR` (bound literal needle; verified on prod: `'%'` matches 0 rows, not all).
- **Transient `400` flash on banco switch removed.** `ViewDados` now gates the rows fetch on
  `tableBanco === database`, so it won't request the previous banco's table mid-switch.

### Security / cost
- **Tighter per-request byte cap for raw-table queries** (`RAW_TABLE_MAX_BYTES` = 10 GiB, vs
  the 100 GiB global guard) — defense-in-depth for a raw-data endpoint, while still allowing a
  full sort of the largest Gold table.
- **No internal attr on the wire** — the `/api/tables` payload dropped the dead `dataset`
  field (it leaked an internal config-attr name and the frontend never used it).

### Tests / docs
- End-to-end allowlist-rejection route test (out-of-allowlist `(banco, table)` → `400` through
  the real route→seam→gateway, no BigQuery), filter-coercion `400` tests, `_json_safe` NA/NaT
  test, `CAST`-comparison + `CONTAINS_SUBSTR` SQL tests, non-scalar-value `400` test, and a
  banco-switch render test. **868 pytest / 231 vitest green.**
- `/api/tables` + `/api/table` added to the canonical endpoint table in
  `PLANS/react_migration_contract_map.md`.

---

## [1.5.0] — 2026-06-21

New **"Dados (tabela)"** perspective on every banco — a faithful, unsummarized window onto
the actual rows so researchers can verify data line-by-line or hunt a value they suspect is
wrong. Preview-verified on real production data (2,4 mi linhas de `gold_ppm_production`).

### Added
- **Tabular data-inspection view** (`frontend/src/ui/ViewDados.jsx`, in the "Documentação
  do banco" group, universal). Per banco it lists the **principal (Gold) table + the serving
  marts that feed its charts** (so the derived tables are inspectable too), and for the
  selected table browses the RAW rows with **server-side pagination, ordenação (clique no
  cabeçalho) e filtros por coluna** (=, ≠, >, ≥, <, ≤, contém, é nulo) + **exportação do
  recorte em CSV** (até 500 linhas).
- **`/api/tables` + `/api/table` endpoints** (`webapi/routes.py` → `seam` → `gateway` →
  `serving/sql.py`). Security + cost by construction:
  - **(banco, table) allowlist** (`gateway._INSPECT_TABLES`) — only a banco's own Gold +
    serving marts; any other table → HTTP 400 (no arbitrary-table reads, no Silver/Bronze).
  - **The table's live schema IS the column allowlist** — ORDER BY / filter columns are
    validated against `client.get_table().schema`; filter VALUES stay bound `@params`.
  - **Hybrid read**: a plain browse uses the FREE `tabledata.list` (no bytes billed); only
    an actual sort/filter spends a query, capped by `BQ_MAX_BYTES_BILLED`. Page size capped
    at 500 rows.

### Tests
- `ViewDados.test.jsx` (picker + grid + empty state); `serving/sql.raw_table_*` (column
  allowlist, bound filters, limit cap, bad-op/value rejection); `gateway` allowlist boundary;
  `serialize_table_page`; the `/api/tables` + `/api/table` routes (arg + filter-JSON parsing,
  400 on malformed). **863 pytest / 230 vitest green; eslint + ruff clean; build OK.**

---

## [1.4.2] — 2026-06-21

Audit remediation. A post-feature adversarial sweep (45 agents) found that making the
herd value-aware in 6 views still left the **same value-assumption bug class** in code
paths not touched by `1.4.0`/`1.4.1`: a herd basket (a value-less stock) silently
rendered R$ 0, empty maps, or wrong exports. Preview-verified on real production PPM data.

### Fixed
- **`dataFilters` cube path dropped `q_count`** — once a product-subset loaded the geo
  cube, the herd's geographic Gini/HHI/Lorenz collapsed to all-zero (the snapshot path
  kept it; the cube path didn't). `regionData` likewise now carries `q_count`.
- **Overview "Quantidade · Contagem" KPI blended incompatible quantities** — it summed
  ~68 bi eggs (a flow) + ~1.9 bi heads (a stock) across 8 non-additive species into one
  meaningless headline on PPM's default view. It is now **suppressed when the basket
  contains a stock**, with a note pointing to the per-species **Rebanho** view; the geo
  digest map + "UFs cobertas" counter read headcount for a value-less basket.
- **`ViewGeography` was herd-blind** — it now offers a **"Quantidade (cabeças)"**
  dimension (with a não-somar-entre-espécies caveat) instead of an all-zero Valor map;
  `value` is gated on having value so a herd defaults to cabeças.
- **`ViewValueVolume` showed R$ 0** for a herd — the monetary cards are gated on having
  value, with an honest note redirecting a herd basket to Rebanho.
- **CSV export** — added a `qtd_contagem_un` column to the aggregate/geo/concentration
  exports, and fixed the per-product export that **mislabelled a headcount as tonnes**
  (`fam==='volume'?…:t`) and scaled it 1000× wrong; now a family→unit map.
- **`ViewProductProfile` "Participação no efetivo"** denominator no longer blends the
  herd stock with egg/milk count-flows (a stock's share is among other stocks).
- **`serialize_products_by_uf`** now emits the `q_count` its SQL already computed (was a
  dead column), so 'Produtos do estado' can rank a herd by headcount.

### Changed / docs / tests
- `ViewProductCompare` titles the normalized chart "do efetivo (cabeças)" for an all-herd
  basket (was hardcoded "do valor"); `overviewTS` contract + `serialize_geo_yearly`
  docstring corrected; `frontend_data_contract.md` documents `measure_kind`/`q_count`;
  added the missing `.qa-facet` CSS.
- New lock-in tests: `serialize_product_uf` + `serialize_products_by_uf` q_count,
  ViewConcentration cabeças fallback, ViewOverview count-KPI suppression, `pearsonByYear`
  `key='q'`. **854 pytest / 228 vitest green; eslint + ruff clean; build OK.**
- **Baseline health stayed excellent** (96% backend coverage, sql.py 100%, max CC C(12)
  pre-existing, MI all A); security review confirmed **no new injection/SSRF/auth-bypass**.

---

## [1.4.1] — 2026-06-20

Refinement to the livestock herd feature (`1.4.0`), preview-verified end-to-end against
the local webapi on real production PPM data (composição Galináceos 82% / Bovino 12%, UF
líder PR; Perfil stock=Bovino mostra efetivo 238 mi cab sem Valor/Preço).

### Added
- **Stock/flow facet on the Qualidade view** — for a banco carrying `measure_kind`
  (livestock), the per-product data-quality breakdown splits into **Estoque** (the herd —
  value-less, so its flags are OK vs quantidade-ausente) and **Fluxo** (animal products —
  value + quantity). The two have structurally different flag profiles, so one merged list
  blurred the diagnosis.

### Changed
- **Overview count KPI relabelled** `Efetivo/contagem` → **`Quantidade · Contagem`** — the
  KPI sums the herd (a stock) AND eggs (a flow), so "Efetivo" overclaimed; the neutral
  label is consistent with the Massa/Volume quantity KPIs.
- **`vite.config.js`** — a `preview` proxy now mirrors the dev `/api` proxy, so a production
  build can be smoke-tested against the local webapi (`npm run preview`). Used to
  preview-verify this change: the experimental rolldown-vite **dev** server mishandles the
  injected JSX runtime ("require is not defined"), so the **build** preview is the reliable
  local-verification path.

---

## [1.4.0] — 2026-06-20

Makes the **IBGE PPM herd visible**. The livestock headcount — ~⅔ of
`gold_ppm_production`, the largest single body of rows the new banco added — was
structurally invisible as a quantity (every chart showed `q: null` for it). This
release gives `contagem` its own quantity track end-to-end and adds a dedicated
**Rebanho** perspective; no Gold rebuild (the headcount was already in `qty_base`).

### Added
- **New perspective: "Rebanho"** (`frontend/src/ui/ViewRebanho.jsx`) — the herd
  (efetivo dos rebanhos) view, gated on a new `herd` capability that only IBGE PPM
  provides. Cabeças-only (no monetary axis): latest-year composition by species
  (donut), 50-year per-species evolution (multi-line — never stacked, since heads of
  different species are not additive) and a per-UF headcount tile map of the focused
  species, with honest "estoque, não somar entre espécies" caveats.
- **`q_count` quantity track (the keystone)** — `contagem` (livestock head + eggs) gets
  its own per-family `qty_base` column across the serving readers (`serving/sql.py`) and
  the serializer (`webapi/serializers.py`), so the herd now renders a real quantity where
  it previously emitted `q: null`. `serialize_product_uf` also carries `q_count`, so a
  value-less stock ranks UFs by headcount instead of an all-zero value.
- **`measure_kind` (stock|flow) on the products list** — exposed PPM-only via a gateway
  flag (`with_measure_kind`), letting the UI separate the value-less herd (stock) from
  the animal-product flows (eggs/milk) that share the `contagem` family.

### Changed
- **Analytical views are now value-less-aware** — each perspective implicitly treated
  monetary `value` as the universal measure, which a stock (the herd) breaks. **Perfil
  do produto** swaps Valor/Preço for Efetivo/Pico and ranks UFs by headcount for a stock;
  **Visão geral** adds an efetivo KPI; **Comparativo** indexes (base 100) and correlates
  a herd on headcount instead of a flat-zero value line; **Concentração** falls back to
  cabeças (Gini/HHI/Lorenz) for a value-less basket.
- **Count formatters + unit registry** — new `formatCountQty`/`countQtyMul`/
  `countAxisLabel` (mirroring mass/volume); `UNIT_FAMILIES` re-keyed `contagem`→`count`
  to match the token the serializer emits — a latent mismatch that was dormant until the
  first count-family product rendered a quantity.

### Tests
- New `ViewRebanho.test.jsx` (herd built from stock species only; cabeças-only
  composition/evolution; honest empty state) + a count-KPI lock-in in
  `ViewOverview.test.jsx`; serializer + `sql.products`/`product_timeseries` gain
  `q_count`/`measure_kind` coverage. **853 pytest / 223 vitest green; eslint + ruff
  clean; vite build OK.**

---

## [1.3.0] — 2026-06-20

New dashboard banco **IBGE PPM** (livestock), now **LIVE in production**, plus a SIDRA
ingestion-robustness fix that unblocked its historical backfill.

### Added
- **New data source: IBGE PPM** (Pesquisa da Pecuária Municipal) — a new dashboard
  banco `ibge_ppm` for livestock: herd headcount (SIDRA 3939, Cabeças) + animal
  production (SIDRA 74 — leite/ovos/mel/lã, with value). PPM is **multi-table**
  (a first for the SIDRA sources): one `ingest ibge-ppm` ingests both tables into
  two Bronze tables, unioned in `silver_ibge_ppm` with a `measure_kind` (stock|flow)
  discriminator. New `gold_ppm_production` (no área/yield — livestock) + serving mart
  `serving_ppm_annual` ride the full deflation/FX matrix and the PEVS-shaped gateway
  readers with no new query SQL. Capability-wise PEVS-shaped (`provides` product/geo/
  quality, **no** produtividade). New `PPM_*` knobs + `BQ_BRONZE_PPM_{HERD,ANIMAL}_TABLE`;
  excluded from nightly `ingest all` (annual) — on-demand via `ingest ibge-ppm` + the
  monthly `schedule_ppm.sh` (cron `0 4 3 * *`). New unit_family_conversions seed rows
  fold the SIDRA ×1000 "Mil litros"/"Mil dúzias" scale. **Activated 2026-06-20**:
  Bronze backfilled 1974→2024 (2.27M herd + 3.41M animal rows) via the Cloud Run Job,
  Gold/serving built (2.4M-row `gold_ppm_production`, all dbt tests green on prod data),
  and the `banco_metadata` maturity set to `beta`.

### Changed
- **Volume-based dynamic SIDRA timeout + jittered exponential backoff** (#148) — the
  flat 75s per-request drain budget was too tight to stream a wide-window / many-product
  IBGE response when SIDRA is slow (it killed the PPM backfill: a cell-halved 13y ×
  8-product query for a big state couldn't drain in 75s, and a slow-byte timeout — unlike
  a cell-limit error — never triggered further halving). The drain + retry budgets now
  scale with the request's period×product×variable volume (above the lean floor, clamped
  to a ceiling), and `http_retry_policy` uses full-jitter exponential backoff to
  de-synchronise the parallel state-fetch workers. Shared by IBGE/BCB/COMEX.

---

## [1.2.0] — 2026-06-19

Capability-aware UI: the dashboard now surfaces **only what each data source can
actually do** — across the single-banco filter menu, the multi-fonte perspectives,
and the cross-source pickers — so the screen is never cluttered with options that
lead nowhere. Plus a leaner analytical bundle and a dead-code/doc sweep. No data or
mart-grain change — the new code runs against the existing prod Gold/serving tables.

### Added
- **Dynamic, capability-gated filter menu** (#143) — every filter option now loads
  from a per-banco schema (`FILTER_SCHEMAS`): a dimension appears only when the active
  banco provides it, instead of always-on filters that silently no-op. The **Fluxo**
  segment (exportação/importação) became a real **server-side** filter — it re-fetches
  the snapshot scoped to the chosen flow (the marts already carry `flow`; no dbt change).
- **Capability-gated multi-fonte perspectives** (#144) — the cross-source perspective
  picker now **disables** (with a "Demonstração" badge + reason) the perspectives whose
  source does not exist yet (`cross_chain`/`cross_lag` — they need SEFAZ inter-UF flows /
  monthly PEVS), via a new `crossViewApplies` gate (data-blocked / source-availability /
  ≥2 comparable series). The cross-source **series picker** hides banco cards with no
  comparable metric (PAM) and disables the chips of metric-but-no-data bancos (SEFAZ).
- **Family-gated commodity pickers** (#145) — the **Coeficiente de exportação** and
  **Preço: porteira vs. FOB** views (which compare PEVS mass to COMEX weight) now offer
  ONLY pure-mass commodities and open on a real indicator, instead of defaulting to the
  always-incompatible "Cesta completa". `/api/catalog` now carries each commodity's PEVS
  `family` (derived from the existing `_pevs_family_by_agrupamento` index).

### Changed
- **Leaner analytical bundle** (#141) — the audit-polish pass trimmed the Plotly
  payload, raised `webapi` test coverage, and documented `PYTHONUTF8=1` for local dbt
  on Windows (cp1252 crash fix).
- **Dead-code & doc-staleness sweep** (#142) — removed backend + frontend orphans,
  wired the dormant `contracts.js` runtime contract-lint, and fixed 5 stale docs;
  0 synthetic-data leftovers remain.

---

## [1.1.0] — 2026-06-19

Full remediation of the 2026-06-18 repository audit (#138) — **0 critical / 0 high**;
the focus was displayed-number correctness, plus security/robustness hardening and
test coverage. Verified live in production (dashboard reads + curation writes).

### Added
- **Security hardening** — `current_author()` fails CLOSED on Cloud Run without
  `IAP_AUDIENCE` (refuses to stamp a forgeable curation author); `deploy/webapi/deploy.sh`
  hard-fails post-deploy if `invoker-iam-disabled=true` or `iap-enabled≠true`; the
  `release.yml` `version` input is env-indirected + validated. New `embrapa doctor`
  **`currency-codes`** probe guards `BCB_CURRENCY_SERIES` against a stale-`.env` FX
  regression.
- **dbt numeric + grain tests** — a deflation/FX `unit_test` on `gold_pevs_production`
  (the scientific core, previously untested numerically; validated on BigQuery),
  uniqueness tests on the `silver_bcb_inflation`/`silver_bcb_currency` grain, and an
  `if: failure()` stale-marts alert on the nightly prod build.
- **Test coverage** — `serving/gateway.py` 80% → 99% (parametrized reader-wiring
  tests), frontend View render tests (ViewQuality/Overview/Concentration), and
  nested snapshot-contract drift detection.
- **Dependabot** now also covers the `pip` (Python) and `npm` (frontend) trees.

### Changed
- **ESLint now lints `frontend/src/ui/`** (the live production UI), fixing the
  previously-hidden dead code, stale `eslint-disable` directives, and hook deps.
- **Sidebar + modal accessibility** — sidebar items are keyboard/screen-reader
  operable (role/tabindex/Enter), and the filter + citation modals close on Escape
  with `aria-modal`.
- **`v1.1.0` deployed** — `IAP_AUDIENCE` is now set on the prod Cloud Run service, so
  curation uses the cryptographic IAP-JWT verification (no longer the spoofable
  plaintext header).

### Fixed
- **Quality-flag taxonomy** — the frontend registry now matches the real Gold flags
  (`OK/MISSING_VALUE/MISSING_QUANTITY/MISSING_WEIGHT/INCOMPLETE`). The stale prototype
  taxonomy was silently dropping `INCOMPLETE`/`MISSING_WEIGHT` from the Quality view +
  filter and leaking raw English ids in place of the pt-BR labels.
- **Physical-quantity scaling** — `product_timeseries` emits per-family base sums
  (`q_mass`/`q_vol`) so mass and volume are never blended and count/energy/area
  quantities are no longer mis-scaled (no more `count ÷ 1e6`).
- **COMTRADE partner ranking + flow Sankey** pin the reporter to Brazil, fixing the
  2022–2023 all-reporters multi-count.
- **COMEX freshness** — only the ETag confirms "current" (Last-Modified is too weak
  for a same-second republish); **COMTRADE** permanent truncations are logged
  distinctly (operator action required) instead of buried as a generic failure.
- **Docs** — a stale `src/proto` reference, 5 repo-escaping `../` links in
  `ARCHITECTURE.md`, the renamed curation SCD2 view/log-table names, the CONTRIBUTING
  CI-checks list, and the BCB delta-overlap granularity wording.

---

## [1.0.0] — 2026-06-18

### Added
- **Dedicated dashboard rebuilt as a React SPA + Flask REST `webapi`** (Plotly.js
  charts), replacing the Dash UI entirely — served from one origin behind Cloud Run
  direct IAP (`src/embrapa_dashboard/webapi/`, `frontend/`). The Dash package was
  removed at cutover.
- **Decoupled release CI** — `.github/workflows/release.yml` (#132) builds a
  versioned, immutable `webapi` image to Artifact Registry on a `v*` tag; deploy
  without rebuild via `WEBAPI_SKIP_BUILD=1 WEBAPI_TAG=vX deploy/webapi/deploy.sh`.
  Pinned action SHAs bumped to Node-24 majors (#133). `v1.0.0` released + deployed.
- **Per-UF chart scoping + new chart metrics (P1–P6, #131)** — partner metric
  toggle (value|weight|price), OLS trendlines, value-added volume+price, and a
  dual-metric seasonality; `serving_comex_seasonality` grain now includes
  `state_acronym` (×UF).
- **UN Comtrade world/all-reporters full-history backfill runbook** —
  `docs/comtrade_world_backfill.md` (#128), with a daily Cloud Run Job scheduler.

### Changed
- **IAP-only ingress + scale-to-zero, no load balancer (#122).** The dashboard runs
  Cloud Run direct IAP (`ingress=all` + IAP, `min-instances=0`) — the zero-fixed-cost
  posture; an external HTTPS LB stays future-only / out of scope.
- **`silver_comtrade_flows` is now incremental** (`insert_overwrite` by
  `reference_year`, #127) — caps the cost of the all-reporters backfill.
- **`reconcile` is operator-triggered + a monthly reminder issue**
  (`.github/workflows/reconcile-reminder.yml`, #130) — no longer an unconditional
  scheduled run.
- **Enrichment is now a sidebar SECTION with one screen per tool** (was a single
  "Curadoria" item opening one window with internal tabs). The "Enriquecimento"
  section holds **Nível de industrialização** (`?ip=enrich_industrial`) and **Tipo
  de Mercado** (`?ip=enrich_market`), each its own screen over the same shared
  institutional store — so each enrichment can be done separately. `ViewCuration`
  split into `ViewEnrichmentIndustrialization` + `ViewEnrichmentMarketNature` with a
  shared apply bar; the old `?ip=curation` deep link still resolves (→ industrialization).
- **9-commodity scope across every source** — castanha-do-brasil, madeira, açaí,
  cupuaçu, banana, mandioca, soja, milho, arroz, each on the sources that carry it.
  Codes verified (live SIDRA, official NCM table, WCO/HS); COMEX gained a 4-digit SH
  *heading* tier in the product matcher.
- **Full historical backfill**: IBGE PAM back to **1974** (monetary reform absorbed
  via `historical_currency_factors`, was 1994+); UN COMTRADE Brazil-reporter to **1989**.
- **IBGE PAM and UN COMTRADE graduated `beta → estável`** (complete data, no caveat),
  flipped through the new editable `research_inputs.banco_metadata` override table
  (maturity/coverage edits are a BigQuery `MERGE`, merged over the registry by
  `/api/source-meta` — no rebuild/redeploy).
- **Geo filter nação restricted to Brasil** for domestic bancos: the cascade no
  longer offers foreign "export destinations" (China/EUA/…) — a prototype fabrication
  that mapped to no column in any geo-cascade banco (dead options). International
  partners stay a real dimension only for COMEX/COMTRADE, via their own país/partner
  filters.

### Fixed
- **The VALOR TOTAL hero ignored the state filter and the choropleth ignored the
  product basket** (Overview/Geografia). Both stemmed from the per-banco snapshot
  lacking a product × UF × year grain (the honest "a cesta não recorta a distribuição
  por UF" note). A new basket-scoped cube — `/api/geo-yearly`, reusing the existing
  `serving_*_annual` `*_by_uf_yearly` readers with `product_codes` (**no new dbt
  model**) — now lets the hero, choropleth, ranking and series respect **state +
  product + período together** (the note clears once the cube loads). `applyFilters`
  pulls it on demand and sums it over the selected states client-side; the value
  column matches the snapshot's via the active currency×correction.
- **Transparent retired→current code translation** — the dashboard now exposes only
  current codes, with retired-code history folded into them: `comtrade_hs_succession`
  + `comex_ncm_succession` seeds applied in the silver models (`coalesce(succ.current
  _code, code)`; raw kept in `*_code_reported`, the true natural key for the uniqueness
  tests). Verified: 0 retired codes leak to Gold.
- **Full codebase audit + live visual inspection: 117 confirmed defects resolved.**
  A two-phase audit (automated metrics + an adversarially-verified manual sweep)
  found **106 issues, all fixed** — including the three once-deferred items: the
  commodity-level curation dead-code removal, the UF/state filter wired into the
  trade flow/partner readers, and **real year-FX BRL/EUR for trade bancos**
  (retiring the frontend mock-FX rates; trade values now come from the Gold
  columns). A subsequent **live dashboard inspection** found and fixed **11 more
  UI/data issues**, most notably: the Overview/Geografia **per-UF map showed an
  all-years cumulative mislabeled as the latest year** (the per-UF readers now
  scope to the latest year, matching the national KPI and the `ano × UF` heatmap);
  a **misleading year-over-year on an incomplete latest year** (now anchored on
  the last complete year, with the partial year marked "(parcial)" on the series,
  composition donut and map — the backend exposes `monthsInLatestYear` /
  `latestYearComplete` / `latestCompleteYear` on `/source-meta`); **"UFs cobertas"
  counted COMEX pseudo-origin codes** (ND/EX/ZN…) against the 27 real states
  (ufData rows now carry a `real` flag); stale filter-summary chips; a duplicate
  `/source-meta` fetch; and the Saúde "saudáveis" denominators. Also corrected:
  the dbt 1994 `val_yearfx_*` CR$/R$ changeover, the append-only Comtrade
  `cpc_value` dedup, the quality-flag taxonomy (real Gold flags), the implicit
  price for volume-family products (1000× overstatement), and COMEX/COMTRADE mass
  quantities (kg summed and scaled as tonnes). Decomposed all radon grade-C
  functions and added ~210 tests (Python 497→701, frontend 47→103); full suite
  green. Detailed report: `docs/audits/codebase_audit_2026-06-12.md`.
- **Geografia choropleth ("Mapa" mode) rendered blank.** Confirmed in production
  (not a headless artifact): `brazilUfGeo` shipped **143 empty `[]` sub-polygons**
  inside its MultiPolygons (a shape-simplification artifact), and maplibre-gl 4.x's
  geojson-vt worker throws "Cannot read properties of undefined (reading 'length')"
  on an empty sub-polygon, dropping the ENTIRE feature → 0 features → blank map. The
  GeoJSON is now sanitized once at load (`charts/geoSanitize.js`, unit-tested) into
  valid GeoJSON, and a `map.on('error')` handler surfaces any future maplibre error
  under our own prefix. The Geografia per-UF map/bars also gained the "(parcial)"
  marker on an incomplete latest year, matching the Overview.

### Removed
- **Chinese Yuan (CNY) dropped entirely.** The dashboard now offers only BRL, USD and EUR. Removed the external-FX path that sourced BRL/CNY (the `extfx_cny_brl` seed, `silver_extfx_currency`, and `scripts/refresh_cny_seed.py`) and dropped the `val_yearfx_cny` / `val_real_ipca_cny` / `val_real_igpm_cny` / `val_real_igpdi_cny` columns from every Gold fact (`gold_pevs_production`, `gold_pam_production`, `gold_comex_flows`, `gold_comtrade_flows`). Requires a `dbt build --full-refresh` to physically drop the columns; Looker Studio reports bound to the CNY metrics must unbind them (see `docs/looker_studio_setup.md`). China-the-country trade flows (COMEX/COMTRADE partner geography) are unaffected.

### Added
- **New data source: IBGE PAM (Produção Agrícola Municipal, SIDRA table 5457)** —
  annual crop production (área, quantidade, rendimento, valor) by municipality,
  the second IBGE/SIDRA source alongside PEVS. Lean first cut: 5 highest-value
  crops (soja, milho, café, cana, arroz) from 2010, surfacing **quantidade** and
  **valor da produção** in the dashboard (área/rendimento are carried in Gold for
  a follow-up). Reuses the generic SIDRA client; new `ibge/pam_pipeline.py`
  (two-phase Bronze, own `bronze_pam` dataset + `raw/ibge/pam/` segment),
  `ingest ibge-pam` CLI (**excluded from nightly `ingest all`** — annual,
  slow-changing — runnable on demand), `doctor` PAM probe + Bronze/serving
  targets. dbt: `silver_ibge_pam` → `gold_pam_production` → `serving_pam_annual`
  (column-identical to the PEVS mart, so PAM rides the source-parameterized
  gateway readers, the currency/correction toggles, and the quality views), plus
  a Silver→Gold conservation test. Banco `ibge_pam` graduates `planejado → beta`.
  Lean assumption: the monetary value is nominal R$ via ×1000 from "Mil Reais",
  valid for the post-1994 window (`PAM_START_YEAR` ≥ 1994). New knobs:
  `PAM_TABLE_ID`/`PAM_CLASSIFICATION_ID`/`PAM_PRODUCT_CODES`/`PAM_START_YEAR`/
  `PAM_END_YEAR`/`PAM_DELTA_OVERLAP_YEARS`, `BQ_BRONZE_PAM_{DATASET,TABLE}`.
- **IBGE PEVS is now delta by default** (like the BCB). `ingest ibge` / `ingest all`
  re-fetch only from `latest_bronze_year - IBGE_DELTA_OVERLAP_YEARS` (default 1)
  forward — absorbing PEVS revisions and a newly published year — instead of
  re-pulling 1986→today on every run (a huge request that blows SIDRA's slow-byte
  deadline on an unattended Cloud Run Job). `--full` forces the full window;
  `ingest ibge-batch` remains for the initial chunked historical backfill; a cold
  Bronze falls back to the full window. New helper `latest_reference_year`
  (`gcp/bigquery.py`) + `IBGE_DELTA_OVERLAP_YEARS` knob. Motivated by a Cloud Run
  Job smoke-run that failed on exactly this IBGE full-history fetch.
- **Architectural pivot — Pushdown Computing in the dashboard (replaces the
  in-memory/Pandas design, with its OOM/concurrency risk).** The dashboard (now the
  React SPA + Flask `webapi`) is **stateless**: UI filters turn into **parameterized SQL** (`@param`) on
  BigQuery, cached by **flask-caching**, instead of loading Gold tables into memory.
  - **dbt `serving/`**: marts pre-aggregated at the chart grains
    (`serving_pevs_annual`, `serving_comex_annual`, `serving_comex_seasonality`,
    `serving_comtrade_annual`, `serving_quality_by_source`) in the `serving` dataset
    (`BQ_SERVING_DATASET`), materialized as **tables** (cutting scan from GB→MB).
  - **dbt `core/`**: conformed dimensions `dim_date`, `dim_geo_br`; and the SCD
    Type 2 view `dim_code_industrialization_scd2` (gated by `--vars 'enable_curation: true'`).
  - **Dynamic curation (SCD2)**: append-only log
    `research_inputs.code_industrialization_log` (author captured from the IAP
    header `X-Goog-Authenticated-User-Email`); the UI does a live LEFT JOIN of the
    static mart to the classification dimension.
  - **Python BFF** (`src/embrapa_dashboard/serving/`, optional `serving` extra):
    `sql` (@param + anti-injection allowlist), `gateway` (`@cache.memoize`), `cache`
    (flask-caching — `SimpleCache` scales multi-instance for free; `RedisCache`
    optional), `iap`, `curation` (append-only INSERT + cache invalidation).
  - **Multi-instance scaling without Redis (for free).** The dashboard scales to
    3–5+ Cloud Run instances without Memorystore: marts converge on
    `CACHE_DEFAULT_TIMEOUT` (overnight data) and the curation classification read
    uses a **short TTL** (`CACHE_CLASSIFICATION_TIMEOUT`, default 30s) that bounds
    the staleness between instances (eventual consistency ≤30s) — the instance that
    edits invalidates immediately. `RedisCache` becomes **optional** (only for
    instant cross-instance consistency under high traffic).
  - **Automated ingestion**: `embrapa ingest all` packaged as a **Cloud Run
    Job** (`deploy/ingestion/`: Dockerfile, cloudbuild.yaml, deploy.sh, schedule.sh)
    + **Cloud Scheduler** overnight (off-peak). Shortcuts `make ingest-job-deploy` /
    `make ingest-job-schedule`.
  - **Reverts the previous "never pre-aggregate" stance**: Gold remains the
    comprehensive per-source table (ad-hoc aggregation at query time), but `serving/`
    materializes pre-aggregated marts for Pushdown — they derive from Gold, they do
    not replace it.
- **New source: UN Comtrade (global bilateral trade) — `gold_comtrade_flows`.**
  A global complement to COMEX (Brazil): worldwide `reporter→partner` flows for
  HS **0801** (nuts) + **chapter 44** (wood/charcoal), ingested at the
  **HS6** level (scope expanded to the 156 six-digit leaves), across the **four
  primary regimes** X/M/RX/RM, all reporters × all partners, annual grain.
  - **Ingestion** (`embrapa ingest comtrade [--full] [--from-raw]`): a *keyed*
    JSON API (`COMTRADE_API_KEY`, free), with the key **only** in the
    `Ocp-Apim-Subscription-Key` header (never in the URL/log). Two-phase raw zone,
    *chunked* by `(year, batch of 8 reporters)` and **resumable**. **Adaptive
    split** against truncation (`fetch_chunk_adaptive`): when a call hits the
    100k-row cap (a single dense reporter already overflows it), it recursively
    splits reporters→flows→cmd and concatenates. It stays **outside
    `embrapa ingest all`** (key/quota-gated).
  - **dbt**: `silver_comtrade_flows` (keeps only the fully aggregated record —
    `motCode=0`/`customsCode=C00`/`partner2Code=0`/`mosCode=0` — and HS6 only; drops
    the World partner `0`; normalizes `flowCode` X/M/RX/RM →
    `export`/`import`/`re-export`/`re-import`) and `gold_comtrade_flows` (the 4
    monetary conventions over `primaryValue` US$, **annual** deflation; bilateral
    reporter+partner geography via M49). Reuses `silver_currency` (USD/EUR/CNY) and
    `unit_family_conversions` (families).
  - **Seeds** of authoritative reference: `comtrade_country` (M49 → ISO3/name,
    `partnerAreas.json`), `comtrade_unit` (qtyUnitCode → family — 5=items, 8=kg,
    12=m³) and `comtrade_hs` (0801 + ch. 44, `HS.json`). Script
    `scripts/refresh_comtrade_country_seed.py`.
  - Initial historical window limited to **2022-2023** (config `COMTRADE_START_YEAR`/
    `COMTRADE_END_YEAR`) for development; extend later to older history.
- **Transport-modal dimension in COMEX (`via`).** `gold_comex_flows` gains
  `transport_route_code` (in the grain) + `via_name` via the new `comex_via` seed
  (MDIC CO_VIA codes → PT labels: Marítima, Aérea, Rodoviária…).
- **Cross-source product crosswalk** — seed `commodity_crosswalk` (links by
  *prefix*, at the commodity-concept level) + model `gold_produto_agrupamento`
  (resolves to an exact `(source, code) → commodity`). Links the same commodity
  across PEVS (extractive code) / COMEX (NCM8) / COMTRADE (HS6) — the basis for the
  cross analyses (export coefficient, market share, trade mirror).
- **Data contract document** `docs/frontend_data_contract.md` — a Gold →
  frontend-snapshot map (field, magnitude, unit) for the BFF handoff.
- **Per-source provenance metadata** — view `gold_source_metadata` (one row per
  source: table, cadence, year coverage, counters `total_rows`/
  `products_total`/`ufs_total`, `last_refresh`), derived from the Gold tables. It
  feeds the frontend `dataStore.meta(id)` seam (provenance comes from the backend,
  not from literals); `implStatus`/`visible` stay as runtime config, documented in
  the contract.

### Changed
- **Quantities by physical unit family (schema break, no backward
  compatibility).** The fixed `[kg, t, m³, L]` format was removed. Every quantity
  row in Gold now exposes `family` (`massa`|`volume`|`energia`|
  `contagem`|`area`|`desconhecida`), `unit_native` (source label), `qty_native`
  (native value), `qty_base` (converted to the family's base unit) and
  `base_unit` (`t`/`m³`/`MWh`/`un`/`ha`). The conversion happens in **Silver**
  (Gold already delivers the final format). **`gold_pevs_production`** swaps
  `quantity_tons`/`quantity_m3` for these columns; **`gold_comex_flows`** swaps
  `stat_unit`/`stat_unit_symbol`/`statistical_quantity` for
  `unit_native`/`unit_native_symbol`/`qty_native`+`qty_base`+`family`+`base_unit`
  (statistical-unit resolution moved from Gold to Silver;
  `net_weight_kg` remains as a parallel mass-kg). **Rule:** never sum
  `qty_base` across families — every aggregation requires `GROUP BY family` (build
  `q_by_family = {massa:Σt, volume:Σm³, …}` at query time). Monetary value
  remains family-agnostic and summable.
  - New versioned seeds: **`unit_family_conversions`** (unit →
    family + `to_base`, single source — no factor hardcoded in queries) and
    **`product_unit_factors`** (a product→factor crosswalk for commodity units
    like saca/@/bushel/barril, which overrides the generic seed; no row → null
    `qty_base`, flagged for curation — never an invented conversion).
  - `data_quality_flag` reassigned to `(qty, val_brl)`. New curation (warn) test
    `assert_unconvertible_quantities_for_curation` and a
    **dbt unit test** with one case per family + a crosswalk override.
  - ⚠️ **Operational:** `silver_ibge_pevs` is incremental — run
    `dbt build --select silver_ibge_pevs+ --full-refresh` (dev **and** prod) when
    applying this change, otherwise the old partitions are left with the new
    columns null.

### Fixed
- **COMTRADE: resume now identifies the reporter batch by content, not by
  positional index.** The raw object was named `<ano>_r<índice>`, where the index
  came from slicing `list_reporters()` in the order of the UN reference JSON — if
  the UN reordered/changed the reporter set between runs, the same index would map
  to different reporters and resume silently skipped a batch whose composition had
  changed, leaving data never ingested. Now the reporters are **sorted** before
  batching and the basename is a **stable hash** of the batch's codes
  (`<ano>_r<hash>`), with `reporter_codes` recorded in the provenance.
  **Operation:** the first run after this change re-fetches the past years once
  (old basenames become orphaned; Silver dedupes).
- **COMEX/COMTRADE: the delta skip could leave a `(flow,year)`/batch
  permanently missing from Bronze.** When the raw was current, Phase 2 was skipped
  assuming "raw present ⇒ Bronze loaded" — false if a previous run archived the raw
  and aborted before the load. Now a `bronze_loaded_at` marker in the raw object's
  metadata (written after Phase 2; cleared automatically on a re-extract) is the
  source of truth: the skip happens only when the raw is current **and** has
  already been loaded.
- **BCB: the raw basename/provenance reflect the window actually archived.**
  In delta mode each series fetches only its recent overlap window, but the raw
  object was labeled with the configured `bcb_start_year` (e.g. "1980-2026") — a
  window the object does not contain. Now the label derives from the actual range
  of years in the data (`min`/`max` of `reference_date_str`).
- **`pyproject.toml`: license corrected from `MIT` to `Apache-2.0`** (the
  `LICENSE` file and all the other docs were already Apache 2.0); description
  updated to include COMEX/COMTRADE.
- **COMTRADE: ~2.5× double-counting in the Gold values/quantities.** The keyed API
  returns, per `(reporter, partner, cmd, flow)`, a **fully aggregated** record
  (`motCode=0`/`customsCode=C00`/`partner2Code=0`/`mosCode=0`) **plus** breakdown
  rows by transport mode / customs / 2nd partner — whose value **sums into the
  aggregate**. Silver kept everything and Gold summed it all together. Fixed by
  keeping only the aggregated record in `silver_comtrade_flows` (lossless: 546,812
  groups = 546,812 rows; Bronze untouched, no re-ingest). Total COMTRADE
  US$1,779bn → US$692bn; the COMEX↔COMTRADE mirror now matches.
- **COMTRADE: wrong physical unit families.** The `comtrade_unit` seed used a
  legacy qtyUnitCode table that does not match the API's codes. Validated against
  the HS6 `standardUnitAbbr`: **5=number of items (count)**, **8=kg
  (mass)**, **12=m³ (volume)** — previously ~24% of rows fell into the wrong family.
- **BCB FX series corrected (affected PEVS and COMEX).** The configured series
  were wrong: `3694` (USD) is **annual** — insufficient for COMEX's monthly
  deflation (it only filled Januaries); `4393` (EUR) returned ~127 and `20542`
  (CNY) ~4 million — **these are not BRL/unit quotes**. Swapped for PTAX **daily
  sell**: `1`=USD, `21619`=EUR (Gold averages by year/month). **CNY was removed** —
  the BCB does not publish BRL/CNY (nor USD/CNY) in the SGS or PTAX; a yuan column
  would require an external source (follow-up). This fixes
  `val_yearfx_{brl,usd,eur}` and `val_real_*_{brl,usd,eur}` in
  `gold_pevs_production` **and** `gold_comex_flows`.
- **`bcb/client`: SGS HTTP 404 treated as a window with no data**, not an error —
  series have different start dates (USD 1984, EUR 1999), so the `--full`
  year-chunking queries windows that predate some series. Previously, a `--full`
  from `BCB_START_YEAR` broke with a 404 on the first empty window.

### Added
- **COMEX reference dimensions — readable labels on `gold_comex_flows`.**
  Three seeds from the MDIC auxiliary tables (`bd/tabelas/`): `comex_unit`
  (`NCM_UNIDADE.csv` → statistical unit, e.g. `16`=METRO CUBICO, `10`=
  QUILOGRAMA LIQUIDO), `comex_country` (`PAIS.csv` → ISO-3 + PT name) and
  `comex_ncm` (`NCM.csv`, filtered for nuts `0801*` + ch. 44 → PT description).
  `gold_comex_flows` gains readable columns via `ref()`: `ncm_description`,
  `country_name`/`country_iso_a3`, `stat_unit`/`stat_unit_symbol` — 100%
  coverage of the current data. Clarifies the quantity semantics: `net_weight_kg`
  is always kg (comparable across products); `statistical_quantity` is in the NCM
  unit (m³ for most wood, kg for nuts) — do not sum across different units.

### Changed
- **Two-phase ingestion with a `raw/` zone — standardized across ALL sources.**
  Every source now follows **extract→raw→bronze**: Phase 1 archives the extract
  *verbatim* in GCS (`raw/<source>/<dataset>/<basename>.parquet`, with provenance
  metadata — URL, ETag/Last-Modified, `fetched_at`, `rows`); Phase 2 reads the
  raw back, filters/shapes it and loads Bronze. Re-filtering, changing
  products/rules or re-deriving Bronze **does not hit the source again** — only a
  real data revision triggers a re-fetch. New primitive `core/raw.py`
  (`land_raw`/`land_raw_file`/`read_raw`/`download_raw`/`list_raw`/`raw_provenance`)
  + `GCS_RAW_PREFIX`.
  - **COMEX:** Phase 1 downloads the full CSV→Parquet (all NCMs) and re-downloads
    **only when the ETag changed** (catching revisions to any year, not just the
    current one); Phase 2 filters the raw via `iter_batches`. `--from-raw`
    re-filters with no internet.
  - **IBGE:** Phase 1 archives the SIDRA response; Phase 2 loads Bronze.
  - **BCB:** each delta window becomes a raw object stamped per run (an
    append-only trail); `--from-raw` rebuilds Bronze by re-reading the trail.
  - Every `embrapa ingest <source>` gains `--from-raw`. The dead primitive
    `core/bronze.land_and_load` was removed (all sources use the new flow).
    Plan: `PLANS/raw_zone_architecture.md`. dbt/Silver/Gold unchanged.

### Added
- **COMEX source (MDIC Comex Stat) — complete Bronze→Silver→Gold pipeline.**
  A new *foreign trade* source (the first of the `flows` form —
  origin→destination), cross-referencing production × trade × FX × inflation of the
  same product. Scope: export **and** import, Brazil nut (NCM `08012100`/
  `08012200`) + the entire chapter 44 (wood/charcoal), at the month×NCM×country×UF
  grain.
  - **Bronze (`src/embrapa_dashboard/comex/`):** `client.py` bulk-downloads the
    annual CSVs from Comex Stat (`EXP_<ano>.csv`/`IMP_<ano>.csv`; `;`/latin-1)
    — *stream to disk* (100+ MB files), pandas parse in chunks, column-precise
    filter on `CO_NCM`/`CO_NCM[:2]`. EXP (11 cols) and IMP (13 cols: +
    `VL_FRETE`/`VL_SEGURO`) unified into a schema-union (export writes NULL in the
    two). It does **NOT** use the JSON API (which returned the aggregated Brazil
    total under a malformed filter, HTTP 200). `pipeline.py` has its own `run()`
    with delta by `(flow, year)` (re-fetches the current year, skips years already
    in Bronze). The command `embrapa ingest comex` is multi-chunk (events per
    `(flow, year)` in the monitor); registered in `cli.INGESTS`,
    `doctor.SOURCE_CHECKS` (`_check_comex`) and `doctor.BRONZE_TARGETS`. Config
    `COMEX_*` in `config.py`/`.env.example`.
  - **TLS:** the host `balanca.economia.gov.br` omits the intermediate CA from the
    handshake (`requests`/certifi fails; curl passes via AIA). The public
    intermediate (Sectigo R36) is vendored in `comex/_ca.py` and appended to the
    certifi bundle at runtime — **without disabling verification**.
  - **Silver/Gold (dbt):** `silver_comex_flows` (dedup at the full source grain);
    `gold_comex_flows` (ONE comprehensive `flows` table, grain
    flow×month×NCM×country×UF, aggregation via `GROUP BY` in queries). Applies the
    4 monetary conventions over `VL_FOB` (US$): `val_yearfx_*` at the month FX and
    `val_real_{ipca,igpm,igpdi}_*` (US$→BRL at the month FX → BCB index → today).
  - Coverage: `tests/test_comex_client.py` + `tests/test_comex_pipeline.py`;
    schema tests in `_silver.yml`/`_gold.yml`. Plan in
    `PLANS/comex_flows.md`.
- **Shared Bronze landing primitive (D4).** The identical tail of the Bronze
  pipelines (`ensure_bucket` → Parquet upload → `load_dataframe` with
  partition/cluster keys) was extracted into a source-agnostic primitive,
  analogous to D1 (`core/http.py`): each `run()` keeps only what is specific to the
  source. `ensure_dataset` is left out because the BCB needs the dataset *before*
  the extract (delta lookup). **Note:** this step evolved, still within this
  cycle, into the two-phase ingestion with a `raw/` zone — the final primitive is
  `core/raw.py` (see "Changed" above), not an intermediate
  `core/bronze.land_and_load` (introduced and removed within this same cycle).
  Observable behavior preserved; coverage in `tests/test_core_raw.py`.
- **`core/http.py` — shared HTTP primitives (D1).** A new factory
  `http_retry_policy(transient_exc, deadline_s, max_attempts=5, before_sleep=None)`
  and helper `get_drained(url, *, total_deadline_s, transient_exc, context, ...)`
  encapsulate the tenacity retry policy and the manual body drain under a
  wall-clock deadline (slow-byte defense) that were previously duplicated in the
  IBGE and BCB clients. Shared constants: `DEFAULT_TIMEOUT`, `DEFAULT_HEADERS`,
  `RETRYABLE_STATUS_CODES`. Observable behavior preserved byte for byte —
  source-specific deadlines (75s/180s in IBGE, 60s/120s in BCB) remain in the
  clients; unique defensive logic (IBGE period-halving, BCB year-chunking) also
  did not migrate. Coverage: 11 new tests in
  `tests/test_core_http.py` (including the slow-byte deadline test migrated from
  `test_ibge_client.py`) + 2 "delegate" tests asserting the kwargs passed to
  `get_drained` in each client.
- **Retry observability in the BCB client (D1.1).** `_fetch_window` now wires a
  `before_sleep=_emit_retry` hook into the tenacity policy, symmetric to IBGE —
  SGS series retries now emit a `retry` event
  (`series`, `window`, `attempt`, `reason`) that shows up in `embrapa monitor`.
  Unlike IBGE (which uses a contextvar because the UF lives one frame up), the
  `(code, window)` context comes directly from `retry_state.args`, since
  `_fetch_window` is itself the retried function. Coverage: a test of the hook's
  logic + a regression guard on the wiring (`before_sleep`).

### Changed
- **BCB inflation/currency pipelines collapsed into `bcb/series.py`.** The two
  pipelines were ~90% identical (`_extract`, `_effective_start_year`, `run`);
  they now share a generic SGS series pipeline parameterized by a
  `BcbSeriesSpec` (`kind`, `label_column`, `series_map`, `table`, `schema`, and the
  only genuinely source-specific line — `overlap_start_year(last) -> int`).
  `bcb/inflation.py` and `bcb/currency.py` became thin shims defining their spec
  and delegating. Public entry points (`inflation.run`/`currency.run`),
  constants (`DELTA_OVERLAP_MONTHS`, `BRONZE_SCHEMA`) and observable behavior
  preserved. **Deliberately reverts** the old note in
  `docs/adding_a_data_source.md` ("do not extract `_effective_start_year`"):
  on closer inspection, the difference was one line, today a `Callable` knob. The
  doc was updated to steer SGS series toward the spec, and differently-shaped
  sources toward writing their own `run()`. Tests consolidated: the duplication
  of the two test files became a single `tests/test_bcb_series.py` parameterized
  over the two specs + two thin per-variant files (the spec contract).
- **Gold renamed `gold_commodity_matrix` → `gold_pevs_production`**, adopting the
  `gold_<source>_<form>` convention (`production` for output measurement like PEVS;
  `flows` for origin→destination flow in future trade databases). Reinforces the
  rule of **one comprehensive Gold table per source** (ad-hoc aggregation at
  query time; pre-aggregated marts live in the `serving/` layer — see the
  Pushdown Computing item above).
  **External action required:** repoint the Looker Studio source to
  `gold.gold_pevs_production` and drop the orphaned `gold.gold_commodity_matrix`
  table in prod after the next `make dbt-build-prod` (see `docs/migration_history.md`).

### Fixed
<!-- Bug fixes -->

### Removed
- **Dash + Plotly UI layer removed (2026-05-29).** The frontend is being
  rebuilt with the Claude Design System in a separate flow. The following were
  deleted: the `src/embrapa_dashboard/dashboard/` package, the
  `tests/test_dashboard_*` tests, the scripts `scripts/dashboard_*` /
  `scripts/check_dashboard_size.py` / `scripts/dashboard-*.ps1`, the
  `Dockerfile`, the workflow `.github/workflows/dashboard-smoke.yml`, the
  `docs/auth.md` and the Claude Code skills `run-dashboard`,
  `dash-page-scaffold`, `new-chart-component`, `deploy-cloud-run`. The `dashboard`
  and `visual` extras in `pyproject.toml`, the `check-dashboard-size` hook
  in `.pre-commit-config.yaml`, the `--extra dashboard` in `ci.yml` and the
  `dashboard-*` / `test-smoke` targets in the `Makefile` were also removed.
  The backend (Medallion pipeline + dbt + `embrapa` CLI) remains 100%
  functional. The next handoff will join the new design system with
  this backend.

---

## [0.1.0] — 2026-05-26

> Initial release — functional end-to-end Medallion pipeline.

### Added

- **IBGE PEVS ingestion pipeline** via the SIDRA API with support for multiple products and periods.
- **BCB ingestion pipeline** (IPCA/IGP-M/IGP-DI inflation + USD/EUR/CNY FX) via the SGS API.
- **Delta ingestion** for the BCB — only new data is fetched by default.
- **Chunked ingestion** (`ibge-batch --chunk-years`) for large historical windows.
- **Silver layer (dbt)**: typing, dedup, IPCA chain index.
- **Seed `historical_currency_factors`**: absorbs Brazilian currency reforms (1942–1994).
- **Gold layer (dbt)**: `gold_commodity_matrix` table with 22 denormalized columns.
- **Aggregated Gold tables**: `gold_commodity_state_year`, `gold_commodity_year_product`.
- **Unified CLI** with Typer: `embrapa ingest|discover|dbt|doctor|backup-gold`.
- **Web dashboard** with Dash + Plotly (multi-page), deployed via Cloud Run.
- **Multi-stage Dockerfile** with a slim, non-root image, Gunicorn.
- **Service Account Impersonation** (OAuth 2.0) — no distributed keyfiles.
- **Four Service Accounts** with separation of responsibilities (reader, pipeline, dashboard, AI).
- **Gold backup → GCS** (`embrapa backup-gold`, `make dbt-build-prod-with-backup`).
- **`embrapa doctor`**: environment health diagnostics.
- **dev/prod separation** in the dbt schemas with auto-expiration of dev tables (7 days).
- **CI/CD**: GitHub Actions with lint (Ruff), test (pytest), dbt parse.
- **Pre-commit hooks**: gitleaks, ruff, file-hygiene, dashboard size ceiling (500 LOC).
- **Smoke test** of the dashboard with real BQ.
- **Visual check** with Playwright (headless screenshots → `artifacts/`).
- **Cross-platform automated setup**: `setup.sh`, `setup.bat`, `setup.ps1`.
- **Complete documentation**: setup, IAM, auth, cost safety, ownership transfer, testing.

---

<!-- Template for new versions:

## [X.Y.Z] — YYYY-MM-DD

### Added
### Changed
### Fixed
### Removed
### Security
### Deprecated

-->
