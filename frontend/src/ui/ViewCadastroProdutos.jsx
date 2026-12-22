// ViewCadastroProdutos — the Curadoria (catalog) editor: what ENTERS and EXITS the
// dashboard. Each commodity is registered by its EXACT source code (código+banco; no
// prefixes), points at one AGRUPAMENTO (first-class registry — create/rename/delete +
// inline move) and carries a Ciclo de Vida of TWO INDEPENDENT AXES: Ingestão
// (ativa|pausada — keep fetching?) and Exibição (visivel|oculto — researcher sees it?).
// A read-only Status column derives the resulting state (Ativo / Oculto / Pausado /
// Pendente de ingestão) so the lifecycle is legible without decoding two dropdowns.
// The add form autocompletes the code from the source's product list and flags whether it already exists in Gold, but a code
// that is not (yet) listed is ACCEPTED as *pendente de ingestão* (the catalog now drives
// ingestion), not rejected. The catalog table also shows each commodity's current STATE
// in the dashboard (rows in Gold, period covered, whether it has data). Writes go through
// /api/catalog/* (append-only, IAP-attributed; removal is a non-destructive tombstone).
//
// Authorization is enforced server-side (403); a 400 = bad key / invalid banco or axis /
// missing PPM tag / duplicate or non-empty group. We surface both honestly rather than hiding the failure.

// The names of the SIDRA tables (window.sidraTablesOf), imported rather than left to the
// script order in main.jsx, because the tests import this file alone.
import './sidraTables.js';

const { useState: useCcState, useEffect: useCcEffect, useMemo: useCcMemo, useRef: useCcRef } = React;

// Ciclo de vida = TWO INDEPENDENT AXES. The stored values are stable machine CODES; these
// pt-BR labels exist only here, in the UI — the retired design stored the display sentence
// itself, so a reword meant a data migration plus a coordinated change in dbt and Python.
const _CC_INGESTAO = [
  { v: 'ativa', label: 'Ativa', hint: 'Buscar dados novos a cada atualização' },
  { v: 'pausada', label: 'Pausada', hint: 'Para de buscar dados novos e guarda o que já foi baixado' },
];
const _CC_VISIBILIDADE = [
  { v: 'visivel', label: 'Visível', hint: 'Aparece nos gráficos e filtros' },
  { v: 'oculto', label: 'Oculto', hint: 'Some de TODOS os gráficos e filtros' },
];
// Hiding pulls a produto from EVERY researcher-facing chart/filter, so setting it is
// confirmed. Pausing is NOT confirmed: it is reversible and destroys nothing.
const _CC_OCULTO = 'oculto';
// A fresh idempotency key (change_id). The backend dedupes a retried POST carrying the SAME
// change_id (a network timeout that actually landed, or a fast re-submit), so a write is
// never double-applied. Kept STABLE per logical operation until it commits, then rotated.
const _ccUuid = () =>
  (window.crypto && window.crypto.randomUUID)
    ? window.crypto.randomUUID()
    : 'cid-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
// Catalog `banco` is the cross-source SOURCE TOKEN; show the friendly banco name. `id` is the
// banco's id in the SPA's registries, the key of the SIDRA table names (window.SIDRA_TABLES).
const _CC_BANCOS = [
  { v: 'pevs', label: 'IBGE PEVS', id: 'ibge_pevs' },
  { v: 'pam', label: 'IBGE PAM', id: 'ibge_pam' },
  { v: 'ppm', label: 'IBGE PPM', id: 'ibge_ppm' },
  { v: 'comex', label: 'MDIC COMEX', id: 'mdic_comex' },
  { v: 'comtrade', label: 'UN COMTRADE', id: 'un_comtrade' },
];
const _CC_BANCO_LABEL = Object.fromEntries(_CC_BANCOS.map((b) => [b.v, b.label]));
// Two bancos keep TWO SIDRA tables under one token, and the entry marks which — it is by
// this mark that the catalog-driven ingestion routes. Empty/NA in the others.
// The mark is MANDATORY in both since a produto's identity became
// (banco, tabela, código): without it the entry falls into neither of the two halves, it falls into a
// THIRD identity that corresponds to no data. It was optional in PEVS while the
// key ignored it.
//
// Which bancos ask for the table, and what the options are called, come from the registry of
// the SIDRA table names (sidraTables.js): a banco with more than one table there asks for it,
// as the server's writer does (`curation._BANCOS_MULTI_TABELA`, which
// tests/test_sidra_tables_registry.py holds to the registry). Until v1.108.84 the options were
// a copy of their own, and the PEVS ones had drifted to "Extração vegetal" and "Silvicultura"
// while the "Origem da produção" filter wrote "(nativa)" and "(plantada)". Only the field's
// label is this screen's.
const _CC_CAMPO_TABELA = { ppm: 'Tabela PPM', pevs: 'Metade do PEVS' };
const _CC_TABELAS = Object.fromEntries(_CC_BANCOS
  .map((b) => [b.v, window.sidraTablesOf(b.id)])
  .filter(([, tabelas]) => tabelas && tabelas.length > 1)
  .map(([banco, tabelas]) => [banco, {
    campo: _CC_CAMPO_TABELA[banco], obrigatorio: true,
    vazio: `Escolha ${tabelas.map((t) => t.short).join(' ou ')}…`,
    opcoes: tabelas.map((t) => ({ v: t.value, label: t.label })),
  }]));
const _CC_SIDRA_LABEL = Object.fromEntries(
  Object.entries(_CC_TABELAS).map(([banco, cfg]) => [
    banco, Object.fromEntries(cfg.opcoes.map((t) => [t.v, t.label])),
  ]),
);
// What the TABLE means in the bancos that have only one. The id exists in all five since v1.47.0
// — a produto's identity is (banco, tabela, código) in all of them —, but the id's origin
// differs and the reader needs to know that: PAM has a real SIDRA id, which can be looked up;
// COMEX and COMTRADE do not come from SIDRA and use a name THIS PROJECT chose. Saying so
// in the `title` is what keeps someone from going off to search for "ncm" on IBGE's site.
const _CC_TABELA_NOTA = {
  pam: 'Tabela SIDRA 5457 — a PAM tem uma só, então o valor é o mesmo em todas as linhas.',
  comex: 'O COMEX não vem do SIDRA: este id é uma convenção deste projeto, para que a '
       + 'identidade (banco, tabela, código) valha em todos os bancos.',
  comtrade: 'O COMTRADE não vem do SIDRA: este id é uma convenção deste projeto, para que a '
          + 'identidade (banco, tabela, código) valha em todos os bancos.',
};
// Catalog search. Without folding accents, "acai" does not find "Açaí" and "castanha do para" does not find
// "castanha-do-pará" — and that is exactly how the researcher types when they just want to know whether the
// produto is ALREADY registered. Hyphens and punctuation become a space for the same reason.
function _ccNorm(txt) {
  return String(txt ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
// All the terms must appear (AND, not OR): "arroz 1006" finds the arroz with code 1006xxxx,
// which is the real question. Each term can fall in any field.
function _ccCombina(termos, campos) {
  const alvo = campos.map(_ccNorm).join(' | ');
  return termos.every((t) => alvo.includes(t));
}

const _CC_EMPTY_DRAFT = {
  codigo_produto: '', banco: 'comex', agrupamento_id: '',
  descricao_produto: '', ingestao: 'ativa', visibilidade: 'visivel', tabela: '',
};
// Reference legend content (pt-BR — the researcher reads it). Kept as DATA next to the
// vocabulary it documents, so a new column/action is added in one place and the counts in the
// summary stay honest automatically. Order matches the table, left to right.
const _CC_HELP_COLUNAS = [
  { k: 'Banco', d: 'A fonte oficial do dado (IBGE PEVS/PAM/PPM, MDIC COMEX, UN Comtrade).' },
  { k: 'Tabela', d: 'A tabela do banco a que o produto pertence (passe o mouse para ver o que ela significa). Junto com o banco e o código, ela forma a identidade do produto, e o mesmo código em duas tabelas do mesmo banco são dois produtos diferentes. Só o PEVS (extração vegetal e silvicultura) e o PPM (rebanho e produção animal) têm duas tabelas. PEVS, PPM e PAM usam o número da tabela no SIDRA, o sistema do IBGE. COMEX e COMTRADE não vêm do SIDRA e usam um nome escolhido pelo projeto, só para a identidade funcionar igual em todos os bancos.' },
  { k: 'Código', d: 'O código real da fonte (NCM, HS ou código do SIDRA). É ele, junto com o banco e a tabela, que identifica o produto no cadastro, e não o nome.' },
  { k: 'Descrição (fonte)', d: 'O nome que a própria fonte dá a esse código; é somente leitura. Logo abaixo fica a sua anotação (✎), um texto livre seu que não altera nenhum dado.' },
  { k: 'Linhas', d: 'Quantas linhas desse produto já estão na base do painel. Zero quer dizer que ele ainda não foi baixado da fonte.' },
  { k: 'Período', d: 'O intervalo de anos que os dados já ingeridos cobrem.' },
  { k: 'Status', d: 'O estado do produto (Ativo, Oculto, Pausado ou Pendente de ingestão), calculado a partir das duas colunas seguintes e de haver ou não dados. É só um resumo. Para mudá-lo, use Ingestão ou Exibição.' },
  { k: 'Agrupamento', d: 'O conceito que unifica o mesmo produto entre fontes diferentes (ex.: "Soja" reunindo os códigos do COMEX e do Comtrade). É o que permite comparar fontes no mesmo gráfico.' },
  { k: 'Ingestão', d: 'Se o sistema continua buscando dados novos desse produto a cada atualização.' },
  { k: 'Exibição', d: 'Se o pesquisador vê esse produto nos gráficos e filtros do painel.' },
  { k: 'Ações', d: 'Remover o produto do cadastro.' },
];

const _CC_HELP_ACOES = [
  { k: 'Editar a anotação (✎)', tag: 'reversível', tone: 'ok',
    d: 'Texto livre seu, para registrar o que quiser sobre o produto. Não altera nenhum número nem a descrição oficial da fonte.' },
  { k: 'Trocar o Agrupamento', tag: 'reversível', tone: 'ok',
    d: 'Move o produto para outro conceito. Isso muda como ele é somado nas visões que cruzam fontes, mas o dado em si continua o mesmo.' },
  { k: 'Ingestão → Pausada', tag: 'reversível', tone: 'ok',
    d: 'Para de buscar dados novos, mas guarda tudo o que já foi baixado, e o produto continua aparecendo no painel. Use para congelar uma série sem perder o histórico.' },
  { k: 'Exibição → Oculto', tag: 'pede confirmação', tone: 'warn',
    d: 'Tira o produto de TODOS os gráficos e filtros dos pesquisadores. Os dados continuam guardados e a busca de dados novos segue normalmente. É só uma decisão de exibição.' },
  { k: 'Remover (🗑)', tag: 'pede confirmação', tone: 'warn',
    d: 'Marca o produto como descontinuado e o tira do cadastro. Os dados já baixados NÃO são apagados. Eles continuam guardados e aparecem na seção "Descontinuados", e só a equipe técnica pode apagá-los, depois de fazer uma cópia de segurança.' },
  { k: 'Aplicar a todos', tag: 'em lote', tone: 'warn',
    d: 'Aplica Ingestão ou Exibição a todos os produtos do agrupamento de uma vez. Ocultar em lote também pede confirmação.' },
  { k: 'Criar / renomear / excluir agrupamento', tag: null, tone: null,
    d: 'Renomear mantém os produtos e só muda o nome. Para excluir, o agrupamento precisa estar vazio, então reatribua ou remova os produtos antes.' },
  { k: 'Adicionar produto', tag: null, tone: null,
    d: 'Cadastra um código da fonte, mesmo que ele ainda não tenha sido baixado. Nas fontes ' +
       'cuja busca é guiada por este cadastro, ele entra como "pendente de ingestão" e é buscado ' +
       'na próxima atualização. Nas demais, fica "sem dados" até a equipe técnica incluir o ' +
       'código na configuração do sistema.' },
];

// A catalog write reaches the researcher-facing charts/filters only on the NEXT dbt build (+ the
// serving marts' cache TTL) — never instantly. Appended to save/rename toasts so the researcher
// isn't surprised the change doesn't show up in the dashboard right away (mirrors the hide notice).
//
// It used to say "alguns minutos", which is wrong by DAYS: the serving marts apply the
// visibility gate at BUILD time (hidden_code_predicate), and prod rebuilds on the
// dbt-build-prod schedule, `cron: '30 11 * * 1,4'` = Mondays and Thursdays, 08:30 BRT trigger,
// which GitHub starts 3h35–9h58 later (measured), so a build lands in the afternoon. A
// researcher who hid a produto, waited and still saw it charted would conclude the control
// was broken. Until v1.93.4 this said "reconstrução diária … 08:30", from before the cron
// went twice weekly on 2026-08-26, and four copies of it had drifted together.
// tests/test_cadastro_latency_matches_cron.py reads the cron and fails if the days differ.
// Every message that states the delay uses THIS constant, never a copy.
const _CC_LATENCIA =
  'A mudança aparece no painel no próximo processamento dos dados, que roda às segundas e ' +
  'quintas-feiras e costuma terminar à tarde (horário de Brasília).';

// The produto's LIFECYCLE STATE, derived from the two axes + whether its data actually
// landed in Gold. Read-only: it is a consequence of the controls, never a control itself —
// which is the point, since the retired "Ciclo de vida" dropdown was named for the whole
// lifecycle while only steering visibility. The remaining states (descontinuado, purgado)
// belong to removed produtos and live in the Descontinuados section, not in this table.
// PRECEDENCE matters: pausada wins over "sem dados" because a frozen produto that never
// arrived is paused, not "waiting for the next run" — saying "pendente" would promise an
// ingestion that will never come.
//
// The SAME reasoning applies per banco, and used not to: a produto with no data was called
// "Pendente de ingestão · será buscado na próxima ingestão" for EVERY source. For COMEX and
// COMTRADE that is false — their scope comes from config, not from this catalog — so a
// registration there sits "pendente" forever while the label keeps promising a fetch.
// `driven` (from /api/catalog/entries → catalog_driven_bancos) is the list of bancos a
// registration actually steers; outside it we say what is true instead.
function _ccStatus(entry, st, driven) {
  if ((entry.ingestao || 'ativa') === 'pausada') {
    return { key: 'pausado', label: 'Pausado', title: 'Não busca dados novos, e o histórico já baixado continua guardado' };
  }
  if (st && !st.has_data) {
    return (driven || []).includes(entry.banco)
      ? { key: 'pendente', label: 'Pendente de ingestão', title: 'Cadastrado. Será buscado na próxima atualização' }
      : { key: 'sem-dados', label: 'Sem dados',
          title: 'Cadastrado, mas nesta fonte quem decide o que é buscado é a configuração '
               + 'do sistema, não o cadastro. Registrar aqui não agenda uma busca. Fale com a '
               + 'equipe técnica para incluir o código.' };
  }
  if ((entry.visibilidade || 'visivel') === _CC_OCULTO) {
    return { key: 'oculto', label: 'Oculto', title: 'Ingerido, mas fora de todos os gráficos e filtros' };
  }
  return { key: 'ativo', label: 'Ativo', title: 'Ingerindo e visível no painel' };
}
const _ccInt = (n) => (n == null ? '—' : Number(n).toLocaleString('pt-BR'));

// Agrupamento <select>. MODULE-level (stable identity) so React reconciles it across the
// parent's frequent re-renders (every keystroke in "Novo agrupamento", every busy toggle)
// instead of unmounting/remounting the whole subtree. When `value` matches no known group
// (a stray / unassigned entry, or the empty add-form draft) it shows an explicit empty
// option instead of silently defaulting to whatever group sorts first.
function CcGroupSelect({ value, onChange, placeholder, groups, busy, ariaLabel }) {
  const known = groups.some((g) => g.group_id === value);
  const empty = placeholder || (known ? null : 'Sem agrupamento — reatribua…');
  return (
    <select value={known ? value : ''} disabled={busy} aria-label={ariaLabel}
            onChange={(ev) => onChange(ev.target.value)} className="cc-group-select">
      {empty != null && <option value="">{empty}</option>}
      {groups.map((g) => <option key={g.group_id} value={g.group_id}>{g.group_name}</option>)}
    </select>
  );
}

// Inline-editable "Descrição" (the researcher's own free-text annotation — NOT the read-only
// descrição da fonte) for one catalog entry, editable both at creation AND afterward. MODULE-level
// (stable identity, like CcGroupSelect) so React doesn't remount it — and so doesn't blow away
// in-progress typing — across the parent's frequent re-renders (any save anywhere reloads `data`).
// Keeps its own local draft so typing doesn't round-trip a save on every keystroke; commits on
// blur/Enter only when the trimmed value actually differs from the saved one (skips a no-op
// write). Esc reverts the draft without saving.
function CcDescricaoField({ value, onSave, busy, ariaLabel }) {
  const [draft, setDraft] = useCcState(value || '');
  // Re-seed the local draft whenever the SAVED value changes under us (e.g. after this field's
  // own commit reloads `data`, or a group rename re-stamps every member). A same-content string
  // is reference-equal for React's dependency check, so this never clobbers an unrelated row's
  // in-progress typing.
  useCcEffect(() => { setDraft(value || ''); }, [value]);
  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed !== (value || '')) onSave(trimmed);
    else if (trimmed !== draft) setDraft(trimmed); // normalize stray whitespace locally, no write
  };
  // The ✎ marks the line as YOUR note (vs the source description directly above it). Always
  // in the DOM — never conditional on content — so the input's left edge doesn't shift sideways
  // the moment you type the first character; CSS fades the whole wrapper instead.
  return (
    <span className="cc-descricao-wrap">
      <span className="cc-descricao-mark" aria-hidden="true">✎</span>
      <input type="text" className="cc-descricao-input" value={draft} disabled={busy}
             aria-label={ariaLabel} title="Sua anotação (opcional) — não é a descrição da fonte"
             placeholder="+ anotação"
             onChange={(ev) => setDraft(ev.target.value)}
             onBlur={commit}
             onKeyDown={(ev) => {
               if (ev.key === 'Enter') ev.currentTarget.blur(); // blur triggers commit
               else if (ev.key === 'Escape') { setDraft(value || ''); ev.currentTarget.blur(); }
             }} />
    </span>
  );
}

// Accessible in-app confirmation — replaces the browser's inaccessible window.confirm/prompt
// with the same modal chrome as the citation/feedback dialogs (cite-backdrop/cite-modal/…),
// so it's announced (role=dialog + aria-modal), Esc-dismissable and design-system-consistent.
// `spec` = null (closed) or { title, body?, confirmLabel?, danger?, input?, onConfirm }. When
// `input` is present the modal shows a text field (rename) whose trimmed value flows to onConfirm.
function CcConfirmModal({ spec, onClose }) {
  const [value, setValue] = useCcState('');
  // Seed the input (rename) whenever a new spec opens.
  useCcEffect(() => { setValue(spec && spec.input ? (spec.input.value || '') : ''); }, [spec]);
  // Esc closes (mirrors the citation/feedback modals).
  useCcEffect(() => {
    if (!spec) return undefined;
    const onKey = (ev) => { if (ev.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [spec, onClose]);
  if (!spec) return null;
  const submit = () => {
    if (spec.input) {
      const v = value.trim();
      if (!v) return; // require a non-empty value (mirrors the old window.prompt guard)
      spec.onConfirm(v);
    } else {
      spec.onConfirm();
    }
    onClose();
  };
  return (
    <div className="cite-backdrop" onClick={onClose}>
      <div className="cite-modal" onClick={(ev) => ev.stopPropagation()}
           role="dialog" aria-modal="true" aria-labelledby="cc-confirm-title">
        <header className="cite-head">
          <div>
            <div className="overline">Cadastro de produtos</div>
            <h2 id="cc-confirm-title">{spec.title}</h2>
            {spec.body && <p className="caption">{spec.body}</p>}
          </div>
          <button className="fm-close" onClick={onClose} aria-label="Fechar">
            <window.Icon name="close" size={18}/>
          </button>
        </header>
        <div className="cite-body">
          {spec.input && (
            <label className="fb-label">
              {spec.input.label}
              <input id="cc-confirm-input" type="text" value={value} autoFocus
                     style={{ display: 'block', width: '100%', marginTop: 4 }}
                     onChange={(ev) => setValue(ev.target.value)}
                     onKeyDown={(ev) => { if (ev.key === 'Enter') submit(); }} />
            </label>
          )}
          <div className="cite-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button>
            <button type="button" className="btn-primary" onClick={submit}
                    style={spec.danger ? { background: 'var(--err, #b71c1c)', borderColor: 'var(--err, #b71c1c)' } : undefined}>
              {spec.confirmLabel || 'Confirmar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Scrolls ALL the agrupamento cards together, horizontally.
//
// The fixed widths of `.cc-table` exist for one thing only: the same column at the same x in
// every card, so the eye does not zigzag between boxes. When the screen gets too narrow
// the table starts to scroll (v1.46.9) — and a bar PER card undoes precisely that
// grid, because each table would show a different window. It was the stated reason for the
// previous version preferring to squeeze the columns over scrolling.
//
// Synchronizing solves both sides: it scrolls, and stays aligned. It queries the DOM instead of
// keeping a registry of refs because `.cc-dt-wrap` only exists on this screen and the cards
// mount/unmount when the toggle opens and closes — a registry would have to get that
// lifecycle right, and getting it wrong leaves unmounted nodes in the set.
function useSyncedTableScroll() {
    const sincronizandoRef = useCcRef(false);

    return (ev) => {
        // Assigning `scrollLeft` fires `scroll` on the others; without the guard, each one
        // would react to its neighbour in a loop.
        if (sincronizandoRef.current) return;
        sincronizandoRef.current = true;
        const alvo = ev.currentTarget;
        const x = alvo.scrollLeft;
        for (const el of document.querySelectorAll('.cc-dt-wrap')) {
            if (el !== alvo && el.scrollLeft !== x) el.scrollLeft = x;
        }
        requestAnimationFrame(() => {
            sincronizandoRef.current = false;
        });
    };
}

function ViewCadastroProdutos() {
  const [data, setData] = useCcState({ entries: [], groups: [], loading: true, error: null, canEdit: true,
    // Bancos whose INGESTION a catalog actually drives (/api/catalog/entries →
    // catalog_driven_bancos). Empty until it resolves: we prefer NOT promising ingestion to
    // promising one that may never come.
    catalogDriven: [] });
  // One horizontal bar per card, all moving together — see useSyncedTableScroll.
  const sincronizarRolagem = useSyncedTableScroll();
  const [statusMap, setStatusMap] = useCcState({}); // "banco:tabela:code" (o TRIO) -> {n_rows, year_start, year_end, has_data}
  const [statusErr, setStatusErr] = useCcState(false); // the (cheap, lazy) Gold-state read FAILED — distinct from "sem dados"
  const [status, setStatus] = useCcState(null); // { kind: 'ok' | 'err', msg }
  const [busy, setBusy] = useCcState(false);
  const [draft, setDraft] = useCcState({ ..._CC_EMPTY_DRAFT });
  const [showAdd, setShowAdd] = useCcState(false);
  const [orphans, setOrphans] = useCcState([]);
  const [orphansErr, setOrphansErr] = useCcState(false); // the orphans (Descontinuados) read FAILED — distinct from "no orphans"
  // In-app confirmation dialog (replaces window.confirm/prompt with accessible modal chrome).
  // null = closed; otherwise { title, body?, confirmLabel?, danger?, input?, onConfirm } — see
  // CcConfirmModal. `input` present ⇒ a rename-style text field whose value flows to onConfirm.
  const [pendingConfirm, setPendingConfirm] = useCcState(null);
  const [newGroup, setNewGroup] = useCcState('');
  // The source's REAL codes for the add form's banco (autocomplete + advisory "já existe" hint).
  const [srcCodes, setSrcCodes] = useCcState({ banco: null, codes: [], loading: false, error: false });
  // Each agrupamento starts COLLAPSED: with 31 cards open the screen opens with ~234 rows and
  // nobody reads 234 rows — whoever arrives here wants ONE produto. We keep the open ones (not the
  // closed ones) so that a new agrupamento is born closed like all the others.
  const [abertos, setAbertos] = useCcState(() => new Set());
  const [busca, setBusca] = useCcState('');

  // Idempotency keys, one STABLE change_id per in-flight logical operation. The key is scoped
  // to the entity AND the payload (see _saveKey): a retry of the SAME edit reuses its key so a
  // double-click / timeout-then-retry dedupes server-side, but a DIFFERENT later edit of the
  // same entity gets a FRESH key. A key is rotated only on success (run's opKeys), so a FAILED
  // op keeps its key for the resume. Scoping the key to the entity ALONE was a bug: after a
  // partial-batch failure retained the key of an already-committed write, the researcher's next
  // DIFFERENT edit of that entity reused the change_id and the server swallowed it as a benign
  // duplicate (attribute-only divergence), silently discarding the edit under a success toast.
  const cidRef = useCcRef(new Map());
  const cidFor = (key) => {
    if (!cidRef.current.has(key)) cidRef.current.set(key, _ccUuid());
    return cidRef.current.get(key);
  };
  const cidDone = (key) => cidRef.current.delete(key);
  // Idempotency key for a catalog-entry write: entity + a fingerprint of the MEANINGFUL fields
  // the server records (agrupamento, ciclo de vida, descrição). Two edits that change different
  // attributes of the same product therefore get distinct change_ids and both apply; re-issuing
  // the identical edit reuses one and dedupes.
  // The TABLE enters the key along with banco+código: a produto is (banco, tabela, código)
  // since v1.39.0. Without it, editing the two halves of a shared code with the same
  // attributes would generate the SAME change_id, and the second edit would be discarded as a replay.
  const _saveKey = (e) =>
    `save:${e.banco}:${e.tabela ?? '-'}:${e.codigo_produto}:` +
    JSON.stringify([e.agrupamento_id ?? null, e.ingestao ?? null, e.visibilidade ?? null, e.descricao_produto ?? null]);

  // Server-authoritative edit permission (from /api/catalog/entries' can_edit). The UI
  // merely REFLECTS it — the POST handlers still 403 on a stale true, so this only ever
  // hides controls, never widens access. `locked` = a write is in flight, editing isn't
  // allowed, OR permission isn't known yet (still loading) — controls stay disabled until
  // can_edit resolves, so a non-editor never sees briefly-enabled controls.
  const canEdit = data.canEdit !== false;
  const locked = busy || !canEdit || data.loading;

  const load = () => {
    setData((d) => ({ ...d, loading: true, error: null }));
    Promise.all([
      fetch('/api/catalog/entries').then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))),
      // Reject (don't fall back to {groups:[]}) on a groups failure: an empty registry would
      // make EVERY product render under "Sem agrupamento registrado", inviting the researcher
      // to needlessly reassign them all. Surface the real error instead.
      fetch('/api/catalog/groups').then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status} (agrupamentos)`)))),
    ])
      // NOTE: /api/catalog/entries also returns `by_agrupamento` (a server-side per-Agrupamento
      // rollup). The UI intentionally IGNORES it and derives grouping client-side from the
      // first-class /api/catalog/groups registry (groupsSorted/membersOf below). Kept server-side
      // (harmless, tested — serializers.serialize_catalog_worklist) rather than removed.
      .then(([e, g]) => setData({ entries: e.entries || [], groups: g.groups || [], loading: false, error: null, canEdit: e.can_edit !== false, catalogDriven: e.catalog_driven_bancos || [] }))
      .catch((err) => setData({ entries: [], groups: [], loading: false, error: String(err.message || err), canEdit: true, catalogDriven: [] }));
    // Orphans (removed from the catalog, Gold data lingering) — shown as Descontinuados. A
    // failure is surfaced (orphansErr) rather than rendered as an empty list, which would
    // silently HIDE the whole Descontinuados section (gated on orphans.length > 0).
    fetch('/api/catalog/orphans')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => { setOrphans(d.orphans || []); setOrphansErr(false); })
      .catch(() => { setOrphans([]); setOrphansErr(true); });
    // Per-commodity Gold state (linhas + período) — a separate, cheap lazy read. A failure is
    // surfaced (statusErr) rather than rendered as an empty map, which reads like perpetual "…".
    fetch('/api/catalog/status')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => { setStatusMap(d.status || {}); setStatusErr(false); })
      .catch(() => { setStatusMap({}); setStatusErr(true); });
  };
  useCcEffect(load, []);

  // Fetch the source's real codes whenever the add form is open on a banco (backs the
  // <datalist> autocomplete + the advisory "código já existe na Gold?" hint). Skip if already loaded.
  useCcEffect(() => {
    if (!showAdd || !draft.banco) return;
    if (srcCodes.banco === draft.banco) return;
    const target = draft.banco;
    // Race guard: if the user switches banco again before this fetch resolves, ignore the
    // stale response — otherwise an out-of-order reply could overwrite the newer banco's codes,
    // stranding the hint at "verificando…" with an empty autocomplete.
    let cancelled = false;
    setSrcCodes({ banco: target, codes: [], loading: true, error: false });
    fetch('/api/catalog/source-codes?banco=' + encodeURIComponent(target))
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => { if (!cancelled) setSrcCodes({ banco: target, codes: d.codes || [], loading: false, error: false }); })
      // A load failure is surfaced (error: true) rather than masquerading as "0 códigos" — the
      // add-form hint then says the codes couldn't be verified instead of "ainda não ingerido".
      .catch(() => { if (!cancelled) setSrcCodes({ banco: target, codes: [], loading: false, error: true }); });
    return () => { cancelled = true; };
  }, [showAdd, draft.banco]);

  // POST a write; throw the server's pt-BR error on a non-2xx so callers can surface it.
  const post = async (path, body) => {
    const r = await fetch(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    if (!r.ok) {
      const b = await r.json().catch(() => null);
      throw new Error((b && b.error) || `HTTP ${r.status}`);
    }
    return r.json();
  };

  const run = async (fn, okMsg, opKeys) => {
    setBusy(true); setStatus(null);
    let ok = false;
    try {
      await fn();
      ok = true;
      setStatus({ kind: 'ok', msg: okMsg });
    } catch (e) {
      setStatus({ kind: 'err', msg: String(e.message || e) });
    } finally {
      // Always re-sync to the PERSISTED state — a multi-write op that fails midway has
      // already committed some rows; reloading only on success would show stale values.
      load();
      setBusy(false);
    }
    // Rotate the idempotency key(s) ONLY after a committed op — a FAILED op keeps its key so a
    // retry reuses it and dedupes server-side (a partial batch resumes without re-applying).
    if (ok && opKeys) [].concat(opKeys).forEach(cidDone);
    return ok; // callers (e.g. the add form) reset/close only on success
  };

  const saveEntry = (entry) => {
    const key = _saveKey(entry);
    return run(
      () => post('/api/catalog/entry', { ...entry, change_id: cidFor(key) }),
      `Produto ${entry.codigo_produto} salvo. ${_CC_LATENCIA}`,
      key,
    );
  };

  // Visibilidade. HIDING pulls the produto from EVERY researcher chart/filter, so confirm +
  // explain the consequence + the update latency first. Un-hiding needs no confirmation.
  const changeVisibilidade = (e, visibilidade) => {
    if (visibilidade === _CC_OCULTO) {
      setPendingConfirm({
        title: `Ocultar ${e.codigo_produto}?`,
        body: `Ele deixará de aparecer em TODOS os gráficos e filtros do painel para os ` +
          `pesquisadores. Os dados continuam guardados e a busca de dados novos segue ` +
          `normalmente. ${_CC_LATENCIA}`,
        confirmLabel: 'Ocultar', danger: true,
        onConfirm: () => saveEntry({ ...e, visibilidade }),
      });
      return;
    }
    saveEntry({ ...e, visibilidade });
  };

  // Ingestão. Pausing is REVERSIBLE and destroys nothing (the Gold history stays, and the
  // produto keeps showing) — so unlike hiding and removing, it needs no confirmation.
  const changeIngestao = (e, ingestao) => saveEntry({ ...e, ingestao });

  const removeEntry = (e) => {
    setPendingConfirm({
      title: `Remover ${e.codigo_produto} (${_CC_BANCO_LABEL[e.banco] || e.banco}) do cadastro?`,
      body: 'Os dados já baixados continuam guardados, não são apagados automaticamente e '
        + 'aparecem na seção "Descontinuados".',
      confirmLabel: 'Remover', danger: true,
      onConfirm: () => {
        const key = `rm:${e.banco}:${e.tabela ?? '-'}:${e.codigo_produto}`;
        run(() => post('/api/catalog/entry/remove', { codigo_produto: e.codigo_produto, banco: e.banco, tabela: e.tabela ?? null, change_id: cidFor(key) }),
          `Produto ${e.codigo_produto} marcado como descontinuado.`, key);
      },
    });
  };

  // Move a commodity to a DIFFERENT agrupamento (membership change) — re-upserts with the
  // target group's id + name, so it re-groups on reload.
  const moveEntry = (e, groupId) => {
    const g = data.groups.find((x) => x.group_id === groupId);
    if (!g || g.group_id === e.agrupamento_id) return;
    saveEntry({ ...e, agrupamento_id: g.group_id, agrupamento: g.group_name });
  };

  // ── Agrupamento (group) management — the first-class registry ──────────────────
  const createGroup = () => {
    const name = newGroup.trim();
    if (!name) { setStatus({ kind: 'err', msg: 'Informe o nome do novo agrupamento.' }); return; }
    const key = `grp-new:${name}`;
    // Clear the input ONLY on a committed create — clearing eagerly discarded the typed name
    // even when the save failed, so the researcher had to retype it.
    run(() => post('/api/catalog/group', { group_name: name, change_id: cidFor(key) }),
      `Agrupamento "${name}" criado.`, key).then((ok) => { if (ok) setNewGroup(''); });
  };
  const renameGroup = (g) => {
    setPendingConfirm({
      title: `Renomear o agrupamento "${g.group_name}"`,
      input: { label: 'Novo nome do agrupamento', value: g.group_name },
      confirmLabel: 'Renomear',
      onConfirm: (name) => {
        const trimmed = name.trim();
        if (!trimmed || trimmed === g.group_name) return;
        // Key on the target NAME, not just the group id: after a rename that committed but was
        // reported as failed (so its key was retained), a SECOND rename to a DIFFERENT name must
        // get a fresh change_id — else the server dedupes it and re-stamps the OLD name while the
        // toast announces the new one.
        const key = `grp:${g.group_id}:${trimmed}`;
        run(() => post('/api/catalog/group', { group_id: g.group_id, group_name: trimmed, change_id: cidFor(key) }),
          `Agrupamento renomeado para "${trimmed}". ${_CC_LATENCIA}`, key);
      },
    });
  };
  const deleteGroup = (g) => {
    if (g.n_members > 0) return; // the button is disabled; guard anyway
    setPendingConfirm({
      title: `Excluir o agrupamento vazio "${g.group_name}"?`,
      confirmLabel: 'Excluir', danger: true,
      onConfirm: () => {
        const key = `grp-del:${g.group_id}`;
        run(() => post('/api/catalog/group/remove', { group_id: g.group_id, change_id: cidFor(key) }),
          `Agrupamento "${g.group_name}" excluído.`, key);
      },
    });
  };

  // Per-Agrupamento lifecycle (the lead's edit grain): set ONE axis for every member.
  // `axis` is the field name ('ingestao' | 'visibilidade') so the bulk path can't drift from
  // the per-row one — both write the same coded field through the same saveEntry contract.
  const setAxisForGroup = (g, axis, value) => {
    const members = data.entries.filter((e) => e.agrupamento_id === g.group_id);
    const apply = () => {
      const writes = members.map((m) => ({ ...m, [axis]: value }));
      const keys = writes.map(_saveKey);
      run(async () => {
        let done = 0;
        try {
          for (const w of writes) {
            await post('/api/catalog/entry', { ...w, change_id: cidFor(_saveKey(w)) });
            done += 1;
          }
        } catch (e) {
          throw new Error(`${String(e.message || e)} — aplicado a ${done}/${writes.length} antes da falha.`);
        }
      }, `Ciclo de vida de "${g.group_name}" atualizado (${writes.length}).`, keys);
    };
    if (axis === 'visibilidade' && value === _CC_OCULTO) {
      setPendingConfirm({
        title: `Ocultar TODOS os ${members.length} produto(s) de "${g.group_name}"?`,
        body: 'Eles deixarão de aparecer em qualquer gráfico ou filtro do painel para os ' +
          'pesquisadores. ' + _CC_LATENCIA,
        confirmLabel: 'Ocultar', danger: true,
        onConfirm: apply,
      });
      return;
    }
    apply();
  };

  // ── Add form: derived validation state ────────────────────────────────────────
  const codeIndex = useCcMemo(() => {
    const m = new Map();
    (srcCodes.codes || []).forEach((c) => m.set(c.code, c.name));
    return m;
  }, [srcCodes]);
  const codeLoadedForBanco = srcCodes.banco === draft.banco && !srcCodes.loading;
  // The source-codes fetch for the current banco FAILED — distinct from "0 códigos" (empty but
  // loaded); the hint says the code couldn't be verified instead of falsely "não ingerido".
  const srcCodesErr = srcCodes.error && srcCodes.banco === draft.banco;
  // Only judge the code against the CURRENTLY-loaded banco's codes — otherwise, in the
  // paint right after a banco switch (before the codes reload), a code from the previous
  // banco could flash a false ✓ / enable Salvar.
  const codeMatch = (draft.codigo_produto && codeLoadedForBanco)
    ? codeIndex.has(draft.codigo_produto) : null;
  const groupChosen = !!data.groups.find((x) => x.group_id === draft.agrupamento_id);
  // Both two-table bancos (pevs, ppm) REQUIRE the table, and the others have none to give
  // (_CC_TABELAS, above: the tag became mandatory in the PEVS too when the table joined the
  // produto's identity). Read from the registry, so a banco that comes to need a table asks
  // for it here with no edit to this line.
  const sidraTagged = !_CC_TABELAS[draft.banco]?.obrigatorio || !!draft.tabela;
  // A code the source doesn't (yet) list is no longer blocked — it registers as *pendente
  // de ingestão* (the catalog now drives ingestion). We only need a code, a group, the PPM
  // tag when applicable, and edit permission.
  const canSubmit = !!draft.codigo_produto && groupChosen && sidraTagged && !locked;

  const submitAdd = async () => {
    if (!draft.codigo_produto || !draft.banco) {
      setStatus({ kind: 'err', msg: 'Código do produto e banco são obrigatórios (formam a chave).' });
      return;
    }
    const g = data.groups.find((x) => x.group_id === draft.agrupamento_id);
    if (!g) {
      setStatus({ kind: 'err', msg: 'Escolha um agrupamento (ou crie um novo acima).' });
      return;
    }
    const cfgSidra = _CC_TABELAS[draft.banco];
    if (cfgSidra?.obrigatorio && !draft.tabela) {
      setStatus({ kind: 'err', msg: `Escolha a ${cfgSidra.campo.toLowerCase()}.` });
      return;
    }
    // Reset + close ONLY on a successful write; a 400/403 keeps the form open with the
    // user's input intact so they can correct it.
    const ok = await saveEntry({ ...draft, agrupamento: g.group_name });
    if (ok) {
      setDraft({ ..._CC_EMPTY_DRAFT });
      setShowAdd(false);
    }
  };

  // Cancel the add form: close it AND discard the draft. Shared by the toolbar toggle and the
  // card's "Cancelar" so the two behave identically (the toggle previously left the draft intact).
  const cancelAdd = () => { setShowAdd(false); setDraft({ ..._CC_EMPTY_DRAFT }); };

  // Registry groups, sorted; each rendered as a card with its members.
  const groupsSorted = [...data.groups].sort((a, b) => a.group_name.localeCompare(b.group_name, 'pt-BR'));
  const membersOf = (gid) => data.entries.filter((e) => e.agrupamento_id === gid);
  // Entries pointing at a group not in the registry (legacy / pre-migration) → a fallback
  // bucket so nothing is hidden. After the seed migration this is empty.
  const knownIds = new Set(data.groups.map((g) => g.group_id));
  const strayEntries = data.entries.filter((e) => !knownIds.has(e.agrupamento_id));

  // ── Search ───────────────────────────────────────────────────────────────────────────
  // It searches the CODE and the two descriptions — the source's and the researcher's annotation —, plus
  // the banco and the agrupamento. The question it answers is "esse produto já está cadastrado?",
  // and whoever asks remembers the name OR the code, rarely which banco. It filters the ROW, not
  // just the card: showing a whole agrupamento because one item matched would hide which one matched.
  const termos = _ccNorm(busca).split(' ').filter(Boolean);
  const buscando = termos.length > 0;
  const nomeDoGrupo = new Map(data.groups.map((g) => [g.group_id, g.group_name]));
  const casa = (e) => !buscando || _ccCombina(termos, [
    e.codigo_produto, e.descricao_fonte, e.descricao_produto,
    _CC_BANCO_LABEL[e.banco] || e.banco, nomeDoGrupo.get(e.agrupamento_id) || '',
  ]);
  const filtrar = (lista) => (buscando ? lista.filter(casa) : lista);
  const achados = buscando ? data.entries.filter(casa).length : 0;

  // While searching, the result must be VISIBLE: a hit hidden behind a toggle is the
  // same as no hit. Outside a search, what the user opened stands — and an empty card
  // stays listed (collapsed), otherwise the agrupamento without produtos vanishes unexplained.
  const estaAberto = (gid) => (buscando ? true : abertos.has(gid));
  const alternar = (gid) => setAbertos((prev) => {
    const p = new Set(prev);
    if (p.has(gid)) p.delete(gid); else p.add(gid);
    return p;
  });
  const gruposVisiveis = buscando
    ? groupsSorted.filter((g) => membersOf(g.group_id).some(casa))
    : groupsSorted;
  const todosAbertos = groupsSorted.length > 0 && groupsSorted.every((g) => abertos.has(g.group_id));

  const memberRows = (members) => (
    <div className="dt-wrap cc-dt-wrap" onScroll={sincronizarRolagem}>
      <table className="dt-table cc-table">
        <thead>
          <tr>
            <th>Banco</th><th>Tabela</th><th>Código</th><th>Descrição (fonte)</th>
            <th className="num">Linhas</th><th>Período</th><th>Status</th>
            <th>Agrupamento</th><th>Ingestão</th><th>Exibição</th><th aria-label="ações"></th>
          </tr>
        </thead>
        <tbody>
          {members.map((e) => {
            // The status comes from Gold by the whole key: `gateway.fetch_source_code_stats`
            // groups by code AND table, and `seam_curation.catalog_status` keys it
            // banco:tabela:code, so each half of a code in both tables of a banco reads its
            // own rows. An entry stored with no table ('-') matches none, which is right: no
            // Gold row is of that identity.
            const st = statusMap[e.banco + ':' + (e.tabela ?? '-') + ':' + e.codigo_produto];
            return (
              // The key needs the WHOLE key: with banco+código only, the two halves of a
              // shared code would collide and React would reuse the wrong row.
              <tr key={e.banco + '|' + (e.tabela ?? '-') + '|' + e.codigo_produto}>
                <td className="cc-cell-title">{_CC_BANCO_LABEL[e.banco] || e.banco}</td>
                {/* A produto's identity is BANCO + TABELA + CÓDIGO, so the trio reads from
                    left to right in columns of its own. It used to be a badge inside the banco's
                    cell, which hid a third of the key inside another third. Bancos with a single
                    table show the dash: the column does not vanish, otherwise the reader cannot tell whether
                    that banco has no table or the screen stopped showing it. */}
                {/* The table's CODE, not the full name: it is the identifier the source
                    uses and that appears in the SIDRA URL, and the neighbouring column already shows the
                    produto's code — the two read together form the key. Same font, colour and
                    size as the rest of the table (the `tnum` class), instead of a coloured badge:
                    a badge said "isto é outra coisa", when it is just one more piece of the
                    identity. The meaning becomes a `title`, so nobody has to memorize that 289 is
                    extração vegetal.

                    It shows the value in ALL bancos. It used to branch — `_CC_TABELAS[banco]
                    ? valor : '—'` — and drew a dash without even looking at the data, because
                    comex/comtrade/pam had no table. Since v1.47.0 they do, and the backend
                    sends it: the 234 entries arrive with the column filled in. The screen was
                    ERASING a value it received, which is the same "este banco tem tabela?" branch
                    that v1.47.x removed everywhere else. The dash stays only for the real
                    case of absence. */}
                <td className="tnum" data-label="Tabela"
                    title={_CC_SIDRA_LABEL[e.banco]?.[e.tabela] || _CC_TABELA_NOTA[e.banco]}>
                  {e.tabela || <span className="dt-null">—</span>}
                </td>
                <td className="tnum" data-label="Código">{e.codigo_produto}</td>
                <td data-label="Descrição">
                  {e.descricao_fonte || <span className="dt-null">—</span>}
                  {/* The researcher's own free-text annotation — editable here, not just at
                      creation (commits on blur/Enter; see CcDescricaoField). Distinct from the
                      read-only descrição da fonte above; when empty it fades out (CSS) so an
                      un-annotated row reads as a single clean line. */}
                  <CcDescricaoField value={e.descricao_produto} busy={locked}
                                    ariaLabel={`Sua descrição de ${e.codigo_produto}`}
                                    onSave={(text) => saveEntry({ ...e, descricao_produto: text })} />
                </td>
                <td className="num tnum" data-label="Linhas">{st ? _ccInt(st.n_rows) : (statusErr ? '—' : '…')}</td>
                <td className="tnum" data-label="Período">{st && st.year_start != null ? `${st.year_start}–${st.year_end}` : '—'}</td>
                <td data-label="Status">
                  {/* DERIVED, read-only: the produto's lifecycle state as a consequence of the
                      two axes + whether its data reached Gold. Absorbs the old "Dados" column —
                      "sem dados na Gold" and "pendente de ingestão" were the same fact stated
                      twice. Until the Gold-state read resolves we show the loading/unknown mark
                      rather than guessing a state from the axes alone. */}
                  {!st ? <span className="dt-null">{statusErr ? '—' : '…'}</span> : (() => {
                    const s = _ccStatus(e, st, data.catalogDriven);
                    return <span className={'cc-status cc-status-' + s.key} title={s.title}>{s.label}</span>;
                  })()}
                </td>
                <td data-label="Agrupamento">
                  <CcGroupSelect value={e.agrupamento_id} onChange={(gid) => moveEntry(e, gid)}
                                 groups={groupsSorted} busy={locked}
                                 ariaLabel={`Agrupamento de ${e.codigo_produto}`} />
                </td>
                {/* One column per axis: the two are independent decisions, so they read as
                    siblings of Agrupamento rather than as two halves of a compound field. The
                    <th> labels them, which is why the cells carry no inner label. */}
                <td data-label="Ingestão">
                  <select disabled={locked} value={e.ingestao || 'ativa'}
                          aria-label={`Ingestão de ${e.codigo_produto}`}
                          title={(_CC_INGESTAO.find((o) => o.v === (e.ingestao || 'ativa')) || {}).hint}
                          onChange={(ev) => changeIngestao(e, ev.target.value)}>
                    {_CC_INGESTAO.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
                  </select>
                </td>
                <td data-label="Exibição">
                  <select disabled={locked} value={e.visibilidade || 'visivel'}
                          aria-label={`Visibilidade de ${e.codigo_produto}`}
                          title={(_CC_VISIBILIDADE.find((o) => o.v === (e.visibilidade || 'visivel')) || {}).hint}
                          onChange={(ev) => changeVisibilidade(e, ev.target.value)}>
                    {_CC_VISIBILIDADE.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
                  </select>
                </td>
                <td className="cc-cell-actions" data-label="Ações">
                  <button type="button" className="cc-remove" disabled={locked}
                          title="Remover (marca como descontinuado)" aria-label={`Remover ${e.codigo_produto}`}
                          onClick={() => removeEntry(e)}
                          style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--err, #b71c1c)' }}>
                    🗑
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <CcConfirmModal spec={pendingConfirm} onClose={() => setPendingConfirm(null)} />
      <div className="card subtle" style={{ marginBottom: 12 }}>
        <p className="caption" style={{ margin: 0 }}>
          Este é o <strong>cadastro de produtos</strong>, o lugar que decide o que entra e o que
          sai do painel. Cada produto é identificado pelo banco, pela tabela e pelo{' '}
          <strong>código real da fonte</strong> (a tabela conta porque o PEVS e o PPM reúnem duas
          pesquisas no mesmo banco), e pertence a um <strong>agrupamento</strong>, o conceito que
          reúne o mesmo produto em fontes diferentes. Aqui você cria, renomeia e exclui
          agrupamentos. As colunas <strong>Ingestão</strong> e <strong>Exibição</strong> decidem,
          cada uma por si, se o sistema continua buscando dados novos do produto e se o pesquisador
          o vê. <strong>Remover</strong> um produto o marca como descontinuado, e os dados já
          baixados só são apagados pela equipe técnica. Editar exige autorização, e cada edição
          fica registrada com seu e-mail.
        </p>
      </div>

      {/* Reference legend: what each column means and what each edit actually does. Collapsed
          by default (same <details> card pattern as the Qualidade flag legend) so it never
          pushes the table down — the page just spent two rounds getting more compact. */}
      <details className="cc-help card">
        <summary className="cc-help-summary">
          <span>Como ler esta tabela e o que cada edição faz</span>
          <span className="caption">{_CC_HELP_COLUNAS.length} colunas · {_CC_HELP_ACOES.length} ações</span>
        </summary>
        <div className="cc-help-body">
          {/* Two clearly separate panels: reference (what you READ) vs actions (what you DO).
              The left accent colour carries that distinction — blue for the informational
              half, green for the one that writes — mirroring .mc-bar's accent convention. */}
          <div className="cc-help-block cc-help-block-ler">
            <h3 className="cc-help-h">
              O que cada coluna mostra
              <span className="cc-help-h-n">{_CC_HELP_COLUNAS.length} colunas</span>
            </h3>
            <dl className="cc-help-list">
              {_CC_HELP_COLUNAS.map((c) => (
                <div key={c.k} className="cc-help-item">
                  <dt>{c.k}</dt>
                  <dd className="caption">{c.d}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="cc-help-block cc-help-block-editar">
            <h3 className="cc-help-h">
              O que cada edição faz
              <span className="cc-help-h-n">{_CC_HELP_ACOES.length} ações</span>
            </h3>
            <dl className="cc-help-list">
              {_CC_HELP_ACOES.map((a) => (
                <div key={a.k} className="cc-help-item">
                  <dt>
                    {a.k}
                    {a.tag && <span className={'cc-help-tag cc-help-tag-' + a.tone}>{a.tag}</span>}
                  </dt>
                  <dd className="caption">{a.d}</dd>
                </div>
              ))}
            </dl>
          </div>
          <p className="caption cc-help-foot">
            <strong>Nada aqui apaga dados.</strong> Cada edição vira uma nova entrada no registro,
            com seu e-mail e a data, e as anteriores continuam guardadas. {_CC_LATENCIA}
          </p>
        </div>
      </details>

      {!canEdit && (
        <p className="caption" role="status"
           style={{ padding: '8px 10px', borderRadius: 6, marginBottom: 10,
                    background: 'var(--warn-bg, #fff8e1)', color: 'var(--warn, #8a6d00)',
                    border: '1px solid var(--warn, #b8860b)' }}>
          <strong>Modo somente leitura</strong> — você não está autorizado a editar este
          cadastro. Peça a um editor autorizado (ou a um operador) para incluir seu e-mail
          na lista de editores.
        </p>
      )}

      {status && (
        <p className="caption" role={status.kind === 'err' ? 'alert' : 'status'}
           style={{ padding: '8px 10px', borderRadius: 6, marginBottom: 10,
                    background: status.kind === 'ok' ? 'var(--ok-bg, #e8f5e9)' : 'var(--err-bg, #fdecea)',
                    color: status.kind === 'ok' ? 'var(--ok, #1b7f3b)' : 'var(--err, #b71c1c)' }}>
          {status.msg}
        </p>
      )}

      {statusErr && !data.error && !data.loading && (
        // ONLY the partial-failure case: the catalog itself loaded but the (separate, lazy)
        // Gold-state read failed. Suppressed when the catalog itself failed/loading, so we never
        // claim "o cadastro continua válido" next to the catalog's own "Erro ao carregar".
        <p className="caption" role="status"
           style={{ padding: '8px 10px', borderRadius: 6, marginBottom: 10,
                    background: 'var(--warn-bg, #fff8e1)', color: 'var(--warn, #8a6d00)',
                    border: '1px solid var(--warn, #b8860b)' }}>
          Não foi possível carregar o estado dos produtos na base do painel (linhas, período e “tem dados”).
          O cadastro continua válido; recarregue a página para tentar de novo.
        </p>
      )}

      {orphansErr && !data.loading && (
        // The Descontinuados section is gated on orphans.length > 0, so a failed orphans read
        // would silently hide it — surface the failure instead (there MAY be discontinued produtos).
        <p className="caption" role="alert"
           style={{ padding: '8px 10px', borderRadius: 6, marginBottom: 10,
                    background: 'var(--warn-bg, #fff8e1)', color: 'var(--warn, #8a6d00)',
                    border: '1px solid var(--warn, #b8860b)' }}>
          Não foi possível carregar os produtos descontinuados. Pode haver itens
          aguardando remoção que não estão sendo exibidos; recarregue a página para tentar de novo.
        </p>
      )}

      {orphans.length > 0 && (
        <div className="card" style={{ marginBottom: 12, borderLeft: '4px solid var(--err, #b71c1c)' }}>
          <window.SectionHeader
            overline="Descontinuados"
            title={`${orphans.length.toLocaleString('pt-BR')} descontinuado(s)`}
          />
          <p className="caption" style={{ margin: '0 2px 8px' }}>
            Removidos do cadastro, mas os dados já baixados continuam guardados. Só a equipe
            técnica os apaga, depois de fazer uma cópia de segurança, e{' '}
            <strong>nunca automaticamente</strong>.
          </p>
          <div className="dt-wrap">
            <table className="dt-table">
              <thead>
                <tr><th>Agrupamento</th><th>Banco</th><th>Tabela</th><th>Código</th><th>Situação</th><th>Marcado em</th></tr>
              </thead>
              <tbody>
                {orphans.map((o) => {
                  // Honor the server's per-row status: a re-orphaned code already PURGED reads
                  // 'purged' (its Gold data returned via a rebuild), not a blanket "aguardando".
                  const purged = o.status === 'purged';
                  // An orphan is a produto, (banco, tabela, código): the two halves of a code
                  // removed from both tables of PEVS or PPM are two rows, each with its own
                  // status, and the table is what tells them apart on screen (as in the
                  // catalog table above, with its meaning in the `title`).
                  return (
                    <tr key={o.banco + '|' + (o.tabela ?? '-') + '|' + o.codigo_produto}
                        title={o.warning || ''}>
                      <td>{o.agrupamento || '—'}</td>
                      <td>{_CC_BANCO_LABEL[o.banco] || o.banco}</td>
                      <td className="tnum"
                          title={_CC_SIDRA_LABEL[o.banco]?.[o.tabela] || _CC_TABELA_NOTA[o.banco]}>
                        {o.tabela || <span className="dt-null">—</span>}
                      </td>
                      <td className="tnum">{o.codigo_produto}</td>
                      <td className="caption">{purged ? 'Purgado — dados voltaram à base analítica' : 'Aguardando remoção'}</td>
                      <td className="caption">{o.flagged_at ? String(o.flagged_at).slice(0, 10) : 'detectado agora'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* The search comes BEFORE the rest of the bar and takes the whole first row: with the cards
          collapsed by default, it becomes the main path to reach a produto,
          not an accessory filter. */}
      <div className="pp-selector cc-busca-barra" style={{ marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
        <label className="cc-busca">
          <span className="cc-busca-icone" aria-hidden="true">⌕</span>
          <input type="search" value={busca} className="cc-busca-input"
                 placeholder="Pesquisar produto por código ou descrição…"
                 aria-label="Pesquisar no cadastro por código ou descrição"
                 onChange={(e) => setBusca(e.target.value)}
                 onKeyDown={(e) => { if (e.key === 'Escape') setBusca(''); }} />
          {busca && (
            <button type="button" className="cc-busca-limpar" onClick={() => setBusca('')}
                    aria-label="Limpar busca" title="Limpar (Esc)">×</button>
          )}
        </label>
        {/* The result is said as a number: "0 produtos" answers "não, não está cadastrado" —
            which is precisely the question — in a way that an empty list does not answer. */}
        <span className="caption cc-busca-saldo" role="status">
          {buscando
            ? `${achados.toLocaleString('pt-BR')} produto(s) em ${gruposVisiveis.length} agrupamento(s)`
            : `${data.entries.length.toLocaleString('pt-BR')} produtos · ${data.groups.length} agrupamentos`}
        </span>
        <button type="button" className="btn-secondary" disabled={buscando || !groupsSorted.length}
                title={buscando ? 'Durante a busca os resultados ficam sempre abertos' : undefined}
                onClick={() => setAbertos(todosAbertos ? new Set()
                  : new Set(groupsSorted.map((g) => g.group_id)))}>
          {todosAbertos ? '▾ Recolher todos' : '▸ Expandir todos'}
        </button>
      </div>

      <div className="pp-selector" style={{ marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
        <label className="caption" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          Novo agrupamento:
          <input type="text" value={newGroup} placeholder="Ex.: Castanha" disabled={locked}
                 onChange={(e) => setNewGroup(e.target.value)}
                 onKeyDown={(e) => { if (e.key === 'Enter') createGroup(); }} />
          <button type="button" className="btn-secondary" onClick={createGroup} disabled={locked || !newGroup.trim()}>
            + Criar
          </button>
        </label>
        <button type="button" className="btn-secondary" disabled={locked}
                onClick={() => (showAdd ? cancelAdd() : setShowAdd(true))}>
          {showAdd ? 'Cancelar' : '+ Adicionar produto'}
        </button>
      </div>

      {showAdd && (
        <div className="card cc-add-card" style={{ marginBottom: 12 }}>
          <window.SectionHeader overline="Cadastro" title="Adicionar produto"
            action={<span className="caption">informe o código real da fonte</span>} />
          <div className="cc-add-grid">
            <label className="cc-field">
              <span className="cc-field-label">Banco (fonte)</span>
              <select value={draft.banco} disabled={locked}
                      onChange={(e) => setDraft((d) => ({ ...d, banco: e.target.value, codigo_produto: '', tabela: '' }))}>
                {_CC_BANCOS.map((b) => <option key={b.v} value={b.v}>{b.label}</option>)}
              </select>
            </label>

            {_CC_TABELAS[draft.banco] && (
              <label className="cc-field">
                <span className="cc-field-label">{_CC_TABELAS[draft.banco].campo}</span>
                <select value={draft.tabela} disabled={locked}
                        onChange={(e) => setDraft((d) => ({ ...d, tabela: e.target.value }))}>
                  <option value="">{_CC_TABELAS[draft.banco].vazio}</option>
                  {_CC_TABELAS[draft.banco].opcoes.map(
                    (t) => <option key={t.v} value={t.v}>{t.v} — {t.label}</option>)}
                </select>
              </label>
            )}

            <label className="cc-field">
              <span className="cc-field-label">Código do produto</span>
              <input type="text" list="cc-code-options" value={draft.codigo_produto} disabled={locked}
                     placeholder={srcCodes.loading && srcCodes.banco === draft.banco ? 'carregando códigos…' : 'digite ou escolha um código real'}
                     autoComplete="off"
                     onChange={(e) => setDraft((d) => ({ ...d, codigo_produto: e.target.value.trim() }))} />
              <datalist id="cc-code-options">
                {(srcCodes.banco === draft.banco ? srcCodes.codes : []).slice(0, 3000).map((c) => (
                  <option key={c.code} value={c.code}>{c.name}</option>
                ))}
              </datalist>
              {srcCodesErr ? (
                // The source's code list failed to load — we can't verify the code, so say so
                // instead of claiming "0 códigos" / "ainda não ingerido" (both misleading here).
                <small className="cc-hint" style={{ color: 'var(--err, #b71c1c)' }}>
                  Não foi possível carregar os códigos de {_CC_BANCO_LABEL[draft.banco]} para conferência.
                </small>
              ) : draft.codigo_produto ? (
                codeMatch === true ? (
                  <small className="cc-hint cc-hint-ok">✓ {codeIndex.get(draft.codigo_produto) || 'código válido'}</small>
                ) : codeLoadedForBanco ? (
                  // Not (yet) in the source list → accepted either way; a soft warning, not a
                  // block. What the warning PROMISES depends on the banco: the catalog steers
                  // ingestion only for the sources in `catalogDriven` (the IBGE pipelines, and
                  // only while catalog_authoritative_ingestion is on). Saying "será buscado na
                  // próxima ingestão" for COMEX/COMTRADE was simply untrue — their scope lives
                  // in the pipeline config, so the entry would sit pendente forever.
                  <small className="cc-hint" style={{ color: 'var(--warn, #b8860b)' }}>
                    {(data.catalogDriven || []).includes(draft.banco)
                      ? `⚠ ainda não ingerido em ${_CC_BANCO_LABEL[draft.banco]}, será buscado na próxima atualização`
                      : `⚠ ainda não ingerido em ${_CC_BANCO_LABEL[draft.banco]}. Nesta fonte o cadastro não agenda `
                        + `a busca (quem decide o que é buscado é a configuração do sistema), e o produto entra como “sem dados”`}
                  </small>
                ) : (
                  <small className="cc-hint">verificando…</small>
                )
              ) : (
                <small className="cc-hint">
                  {srcCodes.banco === draft.banco && !srcCodes.loading
                    ? `${srcCodes.codes.length.toLocaleString('pt-BR')} códigos reais nesta fonte`
                    : ' '}
                </small>
              )}
            </label>

            <label className="cc-field">
              <span className="cc-field-label">Agrupamento</span>
              <CcGroupSelect value={draft.agrupamento_id} groups={groupsSorted} busy={locked}
                           onChange={(gid) => setDraft((d) => ({ ...d, agrupamento_id: gid }))}
                           placeholder={data.groups.length ? 'Escolha um agrupamento…' : 'Crie um agrupamento primeiro'} />
            </label>

            <label className="cc-field">
              <span className="cc-field-label">Ingestão</span>
              <select value={draft.ingestao} disabled={locked}
                      onChange={(e) => setDraft((d) => ({ ...d, ingestao: e.target.value }))}>
                {_CC_INGESTAO.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
              </select>
            </label>

            <label className="cc-field">
              <span className="cc-field-label">Exibição</span>
              <select value={draft.visibilidade} disabled={locked}
                      onChange={(e) => setDraft((d) => ({ ...d, visibilidade: e.target.value }))}>
                {_CC_VISIBILIDADE.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
              </select>
            </label>

            <label className="cc-field cc-field-wide">
              <span className="cc-field-label">Descrição <small className="pc-cap">(opcional, anotação sua)</small></span>
              <input type="text" value={draft.descricao_produto} disabled={locked} placeholder="ex.: Castanha-do-pará com casca"
                     onChange={(e) => setDraft((d) => ({ ...d, descricao_produto: e.target.value }))} />
            </label>
          </div>
          <div className="cc-add-actions">
            <button type="button" className="btn-primary" onClick={submitAdd} disabled={!canSubmit}>
              {busy ? 'Salvando…' : 'Salvar produto'}
            </button>
            <button type="button" className="btn-secondary" onClick={cancelAdd} disabled={busy}>
              Cancelar
            </button>
            {draft.banco === 'ppm' && !draft.tabela && draft.codigo_produto && (
              <span className="caption" style={{ color: 'var(--err, #b71c1c)' }}>escolha a tabela PPM</span>
            )}
          </div>
        </div>
      )}

      {data.error ? (
        <p className="caption" style={{ padding: '20px 4px', color: 'var(--err)' }}>Erro ao carregar: {data.error}</p>
      ) : data.loading ? (
        <p className="caption" style={{ padding: '40px 4px', textAlign: 'center' }}>Carregando cadastro…</p>
      ) : !data.groups.length && !data.entries.length ? (
        <p className="caption" style={{ padding: '40px 4px', textAlign: 'center' }}>
          Nenhum agrupamento ainda. Crie um em “Novo agrupamento”, depois use “+ Adicionar produto”.
        </p>
      ) : (
        <>
          {gruposVisiveis.map((g) => {
            const members = filtrar(membersOf(g.group_id));
            const aberto = estaAberto(g.group_id);
            return (
              <div className="card cc-group-card" key={g.group_id} style={{ marginBottom: 10 }}>
                <div className="cc-group-head" style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: aberto ? 8 : 0, flexWrap: 'wrap' }}>
                  {/* The WHOLE name is the button, not just the little arrow: it is the obvious click target and gives
                      a decent touch area. The header's other controls stay OUTSIDE
                      it — nesting a button inside a button is invalid HTML and makes rename/delete
                      collapse the card as well. That is why we do not use <details>/<summary>. */}
                  <button type="button" className="cc-group-toggle" aria-expanded={aberto}
                          onClick={() => alternar(g.group_id)} disabled={buscando}
                          title={buscando ? 'Durante a busca os resultados ficam abertos'
                                          : (aberto ? 'Recolher' : 'Expandir')}>
                    <span className="cc-group-chevron" aria-hidden="true">{aberto ? '▾' : '▸'}</span>
                    <strong>{g.group_name}</strong>
                    <small className="pc-cap">
                      ({buscando ? `${members.length} de ${g.n_members}` : g.n_members})
                    </small>
                  </button>
                  <button type="button" className="btn-secondary" disabled={locked}
                          onClick={() => renameGroup(g)} title="Renomear agrupamento">✎ Renomear</button>
                  <button type="button" className="btn-secondary" disabled={locked || g.n_members > 0}
                          onClick={() => deleteGroup(g)}
                          title={g.n_members > 0 ? 'Reatribua ou remova os produtos antes de excluir' : 'Excluir agrupamento vazio'}>
                    🗑 Excluir
                  </button>
                  {/* Bulk per-agrupamento, one option group per axis. The option VALUE carries
                      the axis ('ingestao:pausada'), so the two can never be confused. */}
                  {g.n_members > 0 && (
                    <label className="caption" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      Aplicar a todos:
                      <select disabled={locked} defaultValue=""
                              aria-label={`Aplicar ciclo de vida a todos de ${g.group_name}`}
                              onChange={(ev) => {
                                const v = ev.target.value;
                                ev.target.value = '';
                                if (!v) return;
                                const [axis, value] = v.split(':');
                                setAxisForGroup(g, axis, value);
                              }}>
                        <option value="">escolha…</option>
                        <optgroup label="Ingestão">
                          {_CC_INGESTAO.map((o) => (
                            <option key={o.v} value={`ingestao:${o.v}`}>{o.label}</option>
                          ))}
                        </optgroup>
                        <optgroup label="Exibição">
                          {_CC_VISIBILIDADE.map((o) => (
                            <option key={o.v} value={`visibilidade:${o.v}`}>{o.label}</option>
                          ))}
                        </optgroup>
                      </select>
                    </label>
                  )}
                </div>
                {/* Collapsed does not render the table — the cost of 234 <select> rows goes away
                    along with the visual clutter, instead of just being hidden by CSS. */}
                {aberto && (members.length ? memberRows(members) : (
                  <p className="caption" style={{ margin: '0 2px' }}>Agrupamento vazio. Adicione produtos ou exclua-o.</p>
                ))}
              </div>
            );
          })}

          {buscando && !gruposVisiveis.length && !filtrar(strayEntries).length && (
            <p className="caption" style={{ padding: '28px 4px', textAlign: 'center' }}>
              Nenhum produto cadastrado combina com <strong>“{busca.trim()}”</strong>. Se ele
              deveria estar aqui, use “+ Adicionar produto”.
            </p>
          )}

          {filtrar(strayEntries).length > 0 && (
            <div className="card" style={{ marginBottom: 10, borderLeft: '4px solid var(--warn, #b8860b)' }}>
              <div className="cc-group-head" style={{ marginBottom: 8 }}>
                <strong>Sem agrupamento registrado <small className="pc-cap">({filtrar(strayEntries).length})</small></strong>
                <p className="caption" style={{ margin: '4px 0 0' }}>
                  Reatribua cada um a um agrupamento existente na coluna “Agrupamento”.
                </p>
              </div>
              {memberRows(filtrar(strayEntries))}
            </div>
          )}
        </>
      )}
    </>
  );
}

window.ViewCadastroProdutos = ViewCadastroProdutos;
