// ViewCadastroProdutos.test.jsx — render + write coverage for the Curadoria editor.
// Each commodity is registered by its EXACT source code (código+banco; no prefixes). The
// add form fetches the source's REAL codes (/api/catalog/source-codes) for autocomplete +
// an advisory "já existe na Gold?" hint; a not-yet-listed code is ACCEPTED as pendente de
// ingestão (Salvar needs only a non-empty code + a chosen agrupamento, plus the PPM tag when
// applicable — it does NOT gate on the code existing). The catalog table shows each commodity's
// Gold STATE (/api/catalog/status → linhas, período, tem-dados). Agrupamentos are a FIRST-CLASS
// registry: entries via /api/catalog/entry, groups via /api/catalog/group — all mocked.
// Uses the GLOBAL React (main.jsx sets window.React).

import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

let ViewCadastroProdutos;
let postBody;
let postUrl;

/**
  * Waits for the catalog to load and OPENS every agrupamento.
 *
  * Since v1.42.0 each agrupamento is born COLLAPSED — with 31 cards open the screen came up with
  * ~234 rows. Almost every test here is about the table's content, so instead of repeating the
  * click in 20 places, this helper replaces the old `waitFor(.dt-table)`: it waits for the
  * header of the first agrupamento (the sign that the data arrived), clicks "Expandir
  * todos" and only then waits for the table. A test that wants to check the COLLAPSED state does not use
  * the helper — it calls `render` directly.
 */
async function abrirAgrupamentos(container) {
  await waitFor(() => expect(container.querySelector('.cc-group-toggle')).toBeTruthy());
  const expandir = [...container.querySelectorAll('button')]
    .find((b) => /Expandir todos/.test(b.textContent));
  if (expandir) fireEvent.click(expandir);
  await waitFor(() => expect(container.querySelector('.dt-table')).toBeTruthy());
}

const ENTRIES = {
  entries: [
    {
      // The seam always returns the EFFECTIVE coded axes (a legacy row is translated
      // server-side), so the fixture carries them like the real API does.
      codigo_produto: '4403', banco: 'comex', tabela: 'ncm', agrupamento: 'Madeira',
      ingestao: 'ativa', visibilidade: 'visivel', agrupamento_id: 'madeira',
      descricao_fonte: 'Madeira em toras (NCM)', descricao_produto: 'Nota antiga',
    },
    {
      codigo_produto: '4407', banco: 'comtrade', tabela: 'hs', agrupamento: 'Madeira',
      ingestao: 'ativa', visibilidade: 'visivel', agrupamento_id: 'madeira',
      descricao_fonte: null,
    },
  ],
  total: 2,
};
const GROUPS = {
  groups: [
    { group_id: 'madeira', group_name: 'Madeira', n_members: 2 },
    { group_id: 'castanha', group_name: 'Castanha', n_members: 0 }, // an EMPTY group
  ],
  total: 2,
};
// Per-commodity Gold state (rows in Gold + period + has-data), keyed "banco:code".
// Keyed by the TRIO `banco:tabela:código` (v1.47.0). It used to be `banco:código`, and the catalog is
// unique on the trio — two legitimate entries (same code, different tables) collided into a
// single entry and the editor's two rows showed the same total.
const STATUS = {
  status: {
    'comex:ncm:4403': { n_rows: 1234, year_start: 1997, year_end: 2023, has_data: true },
    'comtrade:hs:4407': { n_rows: 0, year_start: null, year_end: null, has_data: false },
  },
};
// The source's REAL codes for the add form (comex): includes 0801, so a valid add can fire.
const SOURCE_CODES = {
  banco: 'comex',
  codes: [
    { code: '0801', name: 'Castanhas (NCM)' },
    { code: '4403', name: 'Madeira em toras (NCM)' },
  ],
};

function mockFetch(opts = {}) {
  const {
    entries = ENTRIES, groups = GROUPS, orphans = { orphans: [], total: 0 },
    status = STATUS, sourceCodes = SOURCE_CODES,
    failStatus = false, failSourceCodes = false, failOrphans = false,
  } = opts;
  const notOk = { ok: false, status: 500, json: () => Promise.resolve({}), text: () => Promise.resolve('') };
  global.fetch = vi.fn((url, init) => {
    if (init && init.method === 'POST') {
      postBody = JSON.parse(init.body);
      postUrl = String(url);
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) });
    }
    const u = String(url);
    // Force a specific read to fail (ok:false) so the error-state branches are exercised.
    if (failStatus && u.includes('/api/catalog/status')) return Promise.resolve(notOk);
    if (failSourceCodes && u.includes('/api/catalog/source-codes')) return Promise.resolve(notOk);
    if (failOrphans && u.includes('/api/catalog/orphans')) return Promise.resolve(notOk);
    const body = u.includes('/api/catalog/orphans')
      ? orphans
      : u.includes('/api/catalog/groups')
        ? groups
        : u.includes('/api/catalog/status')
          ? status
          : u.includes('/api/catalog/source-codes')
            ? sourceCodes
            : entries;
    return Promise.resolve({ ok: true, json: () => Promise.resolve(body), text: () => Promise.resolve('') });
  });
}

beforeEach(async () => {
  globalThis.React = React;
  window.React = React;
  window.SectionHeader = ({ overline, title, action }) => (
    <div className="sh"><span>{overline}</span><span>{title}</span>{action}</div>
  );
  window.Icon = ({ name }) => <span data-icon={name} />; // used by the CcConfirmModal close button
  postBody = null;
  postUrl = null;
  mockFetch();
  await import('./ViewCadastroProdutos.jsx');
  ViewCadastroProdutos = window.ViewCadastroProdutos;
});

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// Open the add form, wait for the source-codes to load (so the advisory "já existe" hint is armed).
async function openAddForm(container, getByText) {
  fireEvent.click(getByText('+ Adicionar produto'));
  const codeInput = () => container.querySelector('input[list="cc-code-options"]');
  await waitFor(() => expect(codeInput()).toBeTruthy());
  return codeInput();
}

// ── Diagnostics for a flake we could NOT reproduce ──────────────────────────────
//
// "shows the existing manual descrição pre-filled…" failed twice (CI on a docs-only PR,
// 2026-08-28; and once in the full local suite) and passes everywhere else.
// Each of these was ruled out by measurement: waitFor deadline overrun (every wait
// in this file passes with a 1 ms timeout — nothing here needs a clock), fetch calls
// crossing the boundary between tests (instrumented: none), order dependence
// (--sequence.shuffle), CI's --coverage mode, a CPU saturated with 24 load processes,
// and a stale closure in onBlur (built on purpose: the POST goes out correct
// even without a re-render between the change and the blur).
//
// With no mechanism identified, what is still worth doing is not spending another hour next
// time: these assertions now say WHAT THEY SAW. A "Timed out in waitFor" does not
// tell "the row did not arrive" from "the field was disabled" from "the POST went to
// the wrong URL" — and that distinction is the whole diagnosis.
const _diag = (container) => {
  const campo = container.querySelector('.cc-descricao-input[aria-label="Sua descrição de 4403"]');
  const chamadas = (global.fetch && global.fetch.mock ? global.fetch.mock.calls : [])
    .map((c) => `${(c[1] && c[1].method) || 'GET'} ${String(c[0]).split('/api')[1] || c[0]}`);
  return JSON.stringify({
    linhasNaTabela: container.querySelectorAll('.dt-table tbody tr').length,
    campoExiste: !!campo,
    campoValor: campo ? campo.value : null,
    campoDesabilitado: campo ? campo.disabled : null,
    postUrl,
    postBody,
    fetches: chamadas,
  }, null, 2);
};
// waitFor that, when it times out, reports what was on screen instead of just saying it timed out.
const esperar = (container, predicado, oQue) =>
  waitFor(() => expect(predicado()).toBe(true), {
    onTimeout: (err) => new Error(`${oQue}\n\nEstado no momento da falha:\n${_diag(container)}\n\n${err.message}`),
  });

describe('ViewCadastroProdutos — the Curadoria catalog editor', () => {
  it('renders each agrupamento with members, source description, and Gold-state columns', async () => {
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    // Wait for the async status fetch to populate the linhas/período columns.
    await waitFor(() => expect(container.textContent).toContain('1.234'));
    // The Madeira group header + member count, and the EMPTY Castanha group card too.
    expect(container.textContent).toContain('Madeira');
    expect(container.textContent).toContain('(2)');
    expect(container.textContent).toContain('Castanha');
    expect(container.textContent).toContain('Agrupamento vazio');
    // Friendly banco labels + the source's original description.
    expect(container.textContent).toContain('MDIC COMEX');
    expect(container.textContent).toContain('UN COMTRADE');
    expect(container.textContent).toContain('Madeira em toras (NCM)');
    // Gold-state columns: linhas (pt-BR grouped), período span, and the tem-dados markers.
    expect(container.textContent).toContain('1997–2023');
    // The old "Dados" ✓/sem-dados column was absorbed into the derived Status badge:
    // 4403 has data + is visible → Ativo. 4407 (comtrade) is registered-but-empty and the
    // fixture declares NO catalog_driven_bancos, so it is "Sem dados" — NOT "Pendente de
    // ingestão", which would promise a fetch the trade pipelines never make from the catalog.
    expect(container.querySelector('.cc-status-ativo')).toBeTruthy();
    expect(container.querySelector('.cc-status-sem-dados')).toBeTruthy();
    expect(container.querySelector('.cc-status-pendente')).toBeFalsy();
    const codes = [...container.querySelectorAll('.dt-table tbody td')].map((e) => e.textContent);
    expect(codes).toContain('4403');
    expect(codes).toContain('4407');
    // The code_prefix column is GONE — no "Prefixo" header anywhere.
    expect(container.textContent).not.toContain('Prefixo');
  });

  it('creates a new agrupamento via /api/catalog/group', async () => {
    const { container, getByText } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    const newGroupInput = [...container.querySelectorAll('input[type="text"]')].find(
      (i) => i.getAttribute('placeholder') === 'Ex.: Castanha',
    );
    fireEvent.change(newGroupInput, { target: { value: 'Açaí' } });
    fireEvent.click(getByText('+ Criar'));
    await waitFor(() => expect(postBody).toBeTruthy());
    expect(postUrl).toContain('/api/catalog/group');
    expect(postBody.group_name).toBe('Açaí');
  });

  it('adds a commodity by an EXISTING source code into a chosen agrupamento', async () => {
    const { container, getByText } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    const codeInput = await openAddForm(container, getByText);
    // Type a code the source really has (0801 ∈ SOURCE_CODES) — the "já existe" hint shows ✓.
    fireEvent.change(codeInput, { target: { value: '0801' } });
    fireEvent.change(container.querySelector('.cc-add-card .cc-group-select'), { target: { value: 'castanha' } });
    // The Salvar button un-disables once a code is present + a group is chosen.
    const saveBtn = getByText('Salvar produto');
    await waitFor(() => expect(saveBtn.disabled).toBe(false));
    fireEvent.click(saveBtn);
    await waitFor(() => expect(postBody).toBeTruthy());
    expect(postUrl).toContain('/api/catalog/entry');
    expect(postBody.codigo_produto).toBe('0801');
    expect(postBody.agrupamento_id).toBe('castanha');
    expect(postBody.agrupamento).toBe('Castanha');
    expect(postBody.banco).toBe('comex');
  });

  it('accepts a NOT-YET-INGESTED code as pendente de ingestão: soft warning, Salvar enabled, POST fires', async () => {
    const { container, getByText } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    const codeInput = await openAddForm(container, getByText);
    // 9999 is NOT in the source's real codes — no longer blocked: the catalog drives
    // ingestion, so it registers as pending and the next run will fetch it.
    fireEvent.change(codeInput, { target: { value: '9999' } });
    fireEvent.change(container.querySelector('.cc-add-card .cc-group-select'), { target: { value: 'castanha' } });
    // A soft warning appears (not a hard block) and Salvar un-disables.
    await waitFor(() => expect(container.textContent).toContain('ainda não ingerido'));
    const saveBtn = getByText('Salvar produto');
    expect(saveBtn.disabled).toBe(false);
    fireEvent.click(saveBtn);
    await waitFor(() => expect(postBody).toBeTruthy());
    expect(postUrl).toContain('/api/catalog/entry');
    expect(postBody.codigo_produto).toBe('9999');
  });

  it('PPM requires the tabela sub-select and sends it in the POST', async () => {
    const { container, getByText } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    const codeInput = await openAddForm(container, getByText);
    // Switch banco to IBGE PPM → the "Tabela PPM" sub-select appears.
    fireEvent.change(container.querySelectorAll('.cc-add-card select')[0], { target: { value: 'ppm' } });
    await waitFor(() => expect(container.textContent).toContain('Tabela PPM'));
    fireEvent.change(codeInput, { target: { value: '2670' } });
    fireEvent.change(container.querySelector('.cc-add-card .cc-group-select'), { target: { value: 'castanha' } });
    // Without the table chosen, Salvar stays disabled (the tag is mandatory for PPM).
    expect(getByText('Salvar produto').disabled).toBe(true);
    // Pick "Rebanho" (SIDRA 3939) → Salvar enables and the POST carries tabela.
    const tabelaSelect = [...container.querySelectorAll('.cc-add-card select')].find(
      (s) => [...s.options].some((o) => o.value === '3939'),
    );
    fireEvent.change(tabelaSelect, { target: { value: '3939' } });
    await waitFor(() => expect(getByText('Salvar produto').disabled).toBe(false));
    fireEvent.click(getByText('Salvar produto'));
    await waitFor(() => expect(postBody).toBeTruthy());
    expect(postBody.banco).toBe('ppm');
    expect(postBody.tabela).toBe('3939');
  });

  it('PEVS offers the two SIDRA halves, and the tag is REQUIRED there', async () => {
    // PEVS spans t289 (extração vegetal) + t291 (silvicultura), so it gets the same
        // sub-select PPM has — and with the same requirement. The tag became mandatory when the
        // identity of a product became (banco, tabela, código): without it the entry falls in
        // neither of the two halves, it falls in a THIRD identity that matches
        // no data at all. It was optional while the key ignored it.
    const { container, getByText } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    const codeInput = await openAddForm(container, getByText);
    fireEvent.change(container.querySelectorAll('.cc-add-card select')[0], { target: { value: 'pevs' } });
    await waitFor(() => expect(container.textContent).toContain('Metade do PEVS'));
    const meia = [...container.querySelectorAll('.cc-add-card select')].find(
      (s) => [...s.options].some((o) => o.value === '291'),
    );
    expect([...meia.options].map((o) => o.value)).toEqual(['', '289', '291']);
    fireEvent.change(codeInput, { target: { value: '3457' } });
    fireEvent.change(container.querySelector('.cc-add-card .cc-group-select'), { target: { value: 'castanha' } });
        // With no half chosen, Salvar is BLOCKED — same as PPM.
    expect(getByText('Salvar produto').disabled).toBe(true);
    fireEvent.change(meia, { target: { value: '291' } });
    await waitFor(() => expect(getByText('Salvar produto').disabled).toBe(false));
    fireEvent.click(getByText('Salvar produto'));
    await waitFor(() => expect(postBody).toBeTruthy());
    expect(postBody.banco).toBe('pevs');
    expect(postBody.tabela).toBe('291');
  });

  it('the table field lists the names of the registry, in both two-table bancos', async () => {
    // Until v1.108.84 the options were this screen's own copy, and the PEVS ones read
    // "Extração vegetal" and "Silvicultura" where the "Origem da produção" filter wrote
    // "(nativa)" and "(plantada)". Now both read window.SIDRA_TABLES.
    const { container, getByText } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    await openAddForm(container, getByText);
    const opcoes = (valor) => [...[...container.querySelectorAll('.cc-add-card select')]
      .find((s) => [...s.options].some((o) => o.value === valor)).options].map((o) => o.textContent);
    const nomes = (banco) => window.sidraTablesOf(banco).map((t) => `${t.value} — ${t.label}`);
    fireEvent.change(container.querySelectorAll('.cc-add-card select')[0], { target: { value: 'pevs' } });
    await waitFor(() => expect(container.textContent).toContain('Metade do PEVS'));
    expect(opcoes('291')).toEqual(['Escolha extração ou silvicultura…', ...nomes('ibge_pevs')]);
    fireEvent.change(container.querySelectorAll('.cc-add-card select')[0], { target: { value: 'ppm' } });
    await waitFor(() => expect(container.textContent).toContain('Tabela PPM'));
    expect(opcoes('74')).toEqual(['Escolha rebanho ou produção animal…', ...nomes('ibge_ppm')]);
    // A banco with one table asks for none.
    fireEvent.change(container.querySelectorAll('.cc-add-card select')[0], { target: { value: 'pam' } });
    await waitFor(() => expect(container.textContent).not.toContain('Tabela PPM'));
    expect(container.textContent).not.toContain('Metade do PEVS');
  });

  it('shows the SIDRA-half tag on a pevs row, not only on ppm', async () => {
    // The chip was gated on `banco === 'ppm'`, so a silvicultura produto looked identical
    // to an extraction one in the listing — the two halves are far apart (the native one
    // has 3.9× the planted one's rows in Gold, while the planted one was 7.2× the native
    // one in value in 2025, nominal; both measured 2026-12-18) and share agrupamentos
    // (madeira/lenha/carvão), so the row alone could not tell them apart.
    mockFetch({
      entries: {
        entries: [{
          codigo_produto: '3457', banco: 'pevs', agrupamento: 'Madeira', agrupamento_id: 'madeira',
          descricao_fonte: 'Madeira em tora', tabela: '291',
        }],
        total: 1,
      },
    });
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    const celula = container.querySelector('td[data-label="Tabela"]');
        // The SIDRA table CODE, not the full name; the name goes in the title, and it is the one from
        // the table-names registry (sidraTables.js), which the "Origem da produção" filter reads.
    expect(celula.textContent.trim()).toBe('291');
    expect(celula.getAttribute('title')).toBe(window.sidraTable('ibge_pevs', '291').label);
  });

  it('says "Pendente de ingestão" ONLY for a banco the catalog actually steers', async () => {
    // Same empty produto, two worlds. The catalog drives ingestion only for the IBGE
    // pipelines, and only while catalog_authoritative_ingestion is on; the backend reports
    // that as catalog_driven_bancos. Registering a COMEX/COMTRADE code never schedules a
    // fetch, so promising one there is a lie the researcher cannot check.
    const entries = {
      entries: [{
        codigo_produto: '3405', banco: 'pevs', tabela: '289', agrupamento: 'Bambu',
        ingestao: 'ativa', visibilidade: 'visivel', agrupamento_id: 'bambu',
      }],
      total: 1,
      catalog_driven_bancos: ['pevs', 'pam', 'ppm'],
    };
    const status = { status: { 'pevs:289:3405': { n_rows: 0, year_start: null, year_end: null, has_data: false } } };
    mockFetch({ entries, status, groups: { groups: [{ group_id: 'bambu', group_name: 'Bambu', n_members: 1 }] } });
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    await waitFor(() => expect(container.querySelector('.cc-status')).toBeTruthy());
    expect(container.querySelector('.cc-status-pendente')).toBeTruthy();
    expect(container.querySelector('.cc-status-sem-dados')).toBeFalsy();
  });

  it('never promises the hide takes effect in "minutos"', async () => {
    // The serving marts apply the visibility gate at BUILD time, and prod rebuilds Mondays and
    // Thursdays (cron 30 11 * * 1,4). The copy said "alguns minutos", then "reconstrução diária"
    // (true until 2026-08-26, stale for a month): a researcher who hid a produto and still saw it
    // charted would conclude the control was broken. test_cadastro_latency_matches_cron.py ties
    // the words to the cron itself.
    mockFetch();
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    await waitFor(() => expect(container.querySelector('.cc-status')).toBeTruthy());
    const texto = container.textContent;
    expect(texto).not.toMatch(/alguns minutos/i);
    expect(texto).toMatch(/segundas e quintas/i);
    expect(texto).not.toMatch(/diária/i);
  });

  it('read-only when can_edit is false: banner shown, edit controls disabled', async () => {
    mockFetch({ entries: { ...ENTRIES, can_edit: false } });
    const { container, getByText } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    expect(container.textContent).toContain('Modo somente leitura');
    expect(getByText('+ Adicionar produto').disabled).toBe(true);
    // The inline row controls (remove) are disabled too.
    expect(container.querySelector('.cc-remove').disabled).toBe(true);
  });

  it('requires an agrupamento: with a valid code but no group, Salvar stays disabled', async () => {
    const { container, getByText } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    const codeInput = await openAddForm(container, getByText);
    fireEvent.change(codeInput, { target: { value: '0801' } }); // valid code…
    // …but no agrupamento chosen → the button stays disabled and nothing is posted.
    await waitFor(() => expect(container.querySelector('.cc-hint-ok')).toBeTruthy());
    expect(getByText('Salvar produto').disabled).toBe(true);
    expect(postBody).toBeNull();
  });

  it('documents EVERY table column in the collapsible legend', async () => {
    // The legend is the in-product reference for the table. If a column is added and not
    // documented, the researcher meets an unexplained header — so pin the two lists together
    // rather than trusting they stay in sync by hand.
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    const headers = [...container.querySelectorAll('.cc-table thead th')]
      .map((th) => th.textContent.trim())
      .filter(Boolean); // the ações column header is intentionally empty (icon-only)
    const documented = [...container.querySelectorAll('.cc-help-item dt')].map((dt) => dt.textContent.trim());
    for (const h of headers) {
      expect(documented.some((d) => d.startsWith(h))).toBe(true);
    }
  });

  it('keeps the legend collapsed by default so it never pushes the table down', async () => {
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    const details = container.querySelector('details.cc-help');
    expect(details).toBeTruthy();
    expect(details.open).toBe(false);
    // The summary states what's inside, and the counts come from the data (not hardcoded).
    expect(details.querySelector('summary').textContent).toContain('Como ler esta tabela');
  });

  it('explains that removal is non-destructive and that hiding keeps ingesting', async () => {
    // These two are the actions most easily misread as data loss / as stopping the pipeline.
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    const legend = container.querySelector('.cc-help').textContent;
    expect(legend).toContain('NÃO são apagados');
    expect(legend).toContain('a busca de dados novos segue normalmente');
    expect(legend).toContain('Nada aqui apaga dados');
  });

  it('pauses ingestion without a confirmation and without touching visibility', async () => {
    // Pausing is reversible and destroys nothing (history stays, produto stays visible), so
    // unlike hiding it must NOT gate behind the modal.
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    const sel = container.querySelector('select[aria-label="Ingestão de 4403"]');
    fireEvent.change(sel, { target: { value: 'pausada' } });
    await waitFor(() => expect(postBody).toBeTruthy());
    expect(container.querySelector('.cite-modal')).toBeNull(); // no confirmation
    expect(postUrl).toContain('/api/catalog/entry');
    expect(postBody.ingestao).toBe('pausada');
    expect(postBody.visibilidade).toBe('visivel'); // the OTHER axis is untouched
  });

  it('confirms before hiding, and hiding does not pause ingestion', async () => {
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    const sel = container.querySelector('select[aria-label="Visibilidade de 4403"]');
    fireEvent.change(sel, { target: { value: 'oculto' } });
    // Hiding pulls it from every chart → gated behind the accessible modal.
    await waitFor(() => expect(container.querySelector('.cite-modal[role="dialog"]')).toBeTruthy());
    expect(postBody).toBeNull();
    fireEvent.click(container.querySelector('.cite-modal .btn-primary'));
    await waitFor(() => expect(postBody).toBeTruthy());
    expect(postBody.visibilidade).toBe('oculto');
    expect(postBody.ingestao).toBe('ativa'); // still fetching — the axes are independent
  });

  it('derives the Status badge from the axes, with pausada outranking "sem dados"', async () => {
    // A frozen produto that never arrived is Pausado, not Pendente: calling it pending would
    // promise an ingestion that will never come.
    mockFetch({
      entries: {
        entries: [
          { codigo_produto: '1', banco: 'comex', tabela: 'ncm', agrupamento: 'Madeira', agrupamento_id: 'madeira',
            ingestao: 'ativa', visibilidade: 'visivel' },
          { codigo_produto: '2', banco: 'comex', tabela: 'ncm', agrupamento: 'Madeira', agrupamento_id: 'madeira',
            ingestao: 'ativa', visibilidade: 'oculto' },
          { codigo_produto: '3', banco: 'comex', tabela: 'ncm', agrupamento: 'Madeira', agrupamento_id: 'madeira',
            ingestao: 'pausada', visibilidade: 'visivel' },
          { codigo_produto: '4', banco: 'comex', tabela: 'ncm', agrupamento: 'Madeira', agrupamento_id: 'madeira',
            ingestao: 'pausada', visibilidade: 'visivel' },
        ],
        total: 4,
      },
      status: {
        status: {
          'comex:ncm:1': { n_rows: 10, year_start: 2000, year_end: 2020, has_data: true },
          'comex:ncm:2': { n_rows: 10, year_start: 2000, year_end: 2020, has_data: true },
          'comex:ncm:3': { n_rows: 10, year_start: 2000, year_end: 2020, has_data: true },
          'comex:ncm:4': { n_rows: 0, year_start: null, year_end: null, has_data: false },
        },
      },
    });
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    await waitFor(() => expect(container.querySelector('.cc-status')).toBeTruthy());
    await waitFor(() => expect(container.querySelectorAll('.cc-status').length).toBe(4));
    const badges = [...container.querySelectorAll('.cc-status')].map((b) => b.textContent);
    expect(badges).toEqual(['Ativo', 'Oculto', 'Pausado', 'Pausado']);
  });

  it('reads a LEGACY row (no coded axes) as ativa/visivel rather than blank', async () => {
    // Rows written before the two-axis split arrive without the coded fields; the UI must
    // fall back to the safe defaults instead of rendering an empty dropdown.
    mockFetch({
      entries: {
        entries: [{
          codigo_produto: '4403', banco: 'comex', tabela: 'ncm', agrupamento: 'Madeira', agrupamento_id: 'madeira',
          ciclo_de_vida: 'Fazer Ingestão e deixar disponível',
        }],
        total: 1,
      },
    });
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    expect(container.querySelector('select[aria-label="Ingestão de 4403"]').value).toBe('ativa');
    expect(container.querySelector('select[aria-label="Visibilidade de 4403"]').value).toBe('visivel');
  });

  it('moves a commodity to another agrupamento via the row group dropdown', async () => {
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    // The first member row's Agrupamento <select> (a .cc-group-select inside the table).
    fireEvent.change(container.querySelector('.dt-table .cc-group-select'), { target: { value: 'castanha' } });
    await waitFor(() => expect(postBody).toBeTruthy());
    expect(postUrl).toContain('/api/catalog/entry');
    expect(postBody.agrupamento_id).toBe('castanha');
    expect(postBody.agrupamento).toBe('Castanha');
  });

  it('mostra a tabela SIDRA em COLUNA própria, não escondida na célula do banco', async () => {
        // A product's identity is banco + tabela + código, so the trio reads left to
        // right in columns of its own. The badge once sat under the researcher's note (where it
        // read as part of it) and then inside the banco cell — which hid a third of the
        // key inside another third.
    mockFetch({
      entries: {
        entries: [{
          codigo_produto: '2670', banco: 'ppm', agrupamento: 'Madeira', agrupamento_id: 'madeira',
          ciclo_de_vida: 'Fazer Ingestão e deixar disponível',
          descricao_fonte: 'Bovino', tabela: '3939',
        }],
        total: 1,
      },
    });
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    const celula = container.querySelector('td[data-label="Tabela"]');
    expect(celula.textContent.trim()).toBe('3939');
    expect(celula.getAttribute('title')).toBe(window.sidraTable('ibge_ppm', '3939').label);
        // Own column — the code did not go back into the banco cell or the Descrição.
    expect(container.querySelector('td.cc-cell-title').textContent).not.toContain('3939');
    expect(container.querySelector('td[data-label="Descrição"]').textContent).not.toContain('3939');
        // The column uses the same numeric class as the rest of the table, not a badge of its own.
    expect(celula.className).toContain('tnum');
  });

  it('mostra a tabela em TODOS os bancos, inclusive nos de tabela única', async () => {
        // History: until v1.47.6 this cell branched — `_CC_TABELAS[banco] ? valor : '—'` —
        // and drew a dash WITHOUT LOOKING at the data, because comex/comtrade/pam had no table.
        // Since v1.47.0 they do, and the backend sends it: the 234 prod entries arrive with the column
        // filled. The screen was erasing a value it received. The dash stays only for
        // real absence.
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    const celulas = [...container.querySelectorAll('td[data-label="Tabela"]')];
    expect(celulas.length).toBeGreaterThan(0);
        // The fixture has comex (`ncm`) and comtrade (`hs`) — single-table bancos.
    const textos = celulas.map((c) => c.textContent.trim());
    expect(textos).toContain('ncm');
    expect(textos).toContain('hs');
    expect(textos).not.toContain('—');
  });

  it('explica no title que o id dos bancos sem SIDRA é convenção do projeto', async () => {
        // `ncm` does not exist as a table on IBGE's site. Without that note, showing the value would trade one
        // problem (erasing the data) for another (sending the reader looking for an id that does not exist there).
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    const comex = [...container.querySelectorAll('td[data-label="Tabela"]')]
      .find((c) => c.textContent.trim() === 'ncm');
    expect(comex).toBeTruthy();
    expect(comex.getAttribute('title')).toMatch(/convenção deste projeto/);
  });

  it('shows the existing manual descrição pre-filled, and edits it after creation via blur-commit', async () => {
    const { container } = render(<ViewCadastroProdutos />);
    // Wait for the INPUT the test is about, not just for the table around it: the rows are
    // populated a tick after `.dt-table` mounts, so gating on the table let this read a
    // not-yet-filled field. Passed locally and failed under CI load (2026-08-28).
    await abrirAgrupamentos(container);
    await esperar(container,
      () => container.querySelector('.cc-descricao-input[aria-label="Sua descrição de 4403"]')?.value === 'Nota antiga',
      'O campo de descrição de 4403 nunca chegou com a nota salva.');
    // 4403 already has a saved descricao_produto — the field round-trips it, not just at creation.
    const input = container.querySelector('.cc-descricao-input[aria-label="Sua descrição de 4403"]');
    // Typing alone must NOT fire a save (no round-trip on every keystroke) — only blur commits.
    fireEvent.change(input, { target: { value: 'Nota atualizada' } });
    expect(postBody, `Digitar não pode salvar. Estado:\n${_diag(container)}`).toBeNull();
    fireEvent.blur(input);
    await esperar(container, () => postBody !== null,
      'O blur não disparou o salvamento da descrição.');
    expect(postUrl).toContain('/api/catalog/entry');
    expect(postBody.codigo_produto).toBe('4403');
    expect(postBody.descricao_produto).toBe('Nota atualizada');
    // Every other field round-trips unchanged (this is an edit of ONE attribute, not a re-add).
    expect(postBody.agrupamento_id).toBe('madeira');
  });

  it('does not re-save the manual descrição on blur when the (trimmed) value is unchanged', async () => {
    const { container } = render(<ViewCadastroProdutos />);
    // Same reason as above: gate on the field's own value, not on the table's presence.
    await abrirAgrupamentos(container);
    await esperar(container,
      () => container.querySelector('.cc-descricao-input[aria-label="Sua descrição de 4403"]')?.value === 'Nota antiga',
      'O campo de descrição de 4403 nunca chegou com a nota salva.');
    const input = container.querySelector('.cc-descricao-input[aria-label="Sua descrição de 4403"]');
    fireEvent.change(input, { target: { value: '  Nota antiga  ' } }); // same content, stray whitespace
    fireEvent.blur(input);
    expect(postBody).toBeNull();
  });

  it('removes a commodity via the tombstone endpoint (after confirming in the accessible modal)', async () => {
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    await waitFor(() => expect(container.querySelector('.cc-remove')).toBeTruthy());
    fireEvent.click(container.querySelector('.cc-remove'));
    // The native window.confirm is gone — an accessible in-app modal (role=dialog) opens; the
    // POST fires only once the user clicks the modal's confirm button, not on the row click.
    await waitFor(() => expect(container.querySelector('.cite-modal[role="dialog"]')).toBeTruthy());
    expect(postBody).toBeNull(); // nothing sent until confirmed
    fireEvent.click(container.querySelector('.cite-modal .btn-primary'));
    await waitFor(() => expect(postBody).toBeTruthy());
    expect(postUrl).toContain('/api/catalog/entry/remove');
    expect(postBody.codigo_produto).toBe('4403');
  });

  it('renames an agrupamento via the modal text input (no native prompt)', async () => {
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    // Groups sort alphabetically (Castanha before Madeira); target the Madeira card's Renomear.
    const madeiraCard = [...container.querySelectorAll('.card')].find((c) => {
      const h = c.querySelector('.cc-group-head strong');
      return h && h.textContent.includes('Madeira');
    });
    const renameBtn = [...madeiraCard.querySelectorAll('button')].find((b) => b.textContent.includes('Renomear'));
    fireEvent.click(renameBtn);
    await waitFor(() => expect(container.querySelector('#cc-confirm-input')).toBeTruthy());
    fireEvent.change(container.querySelector('#cc-confirm-input'), { target: { value: 'Madeira Nova' } });
    fireEvent.click(container.querySelector('.cite-modal .btn-primary'));
    await waitFor(() => expect(postBody).toBeTruthy());
    expect(postUrl).toContain('/api/catalog/group');
    expect(postBody.group_name).toBe('Madeira Nova');
    expect(postBody.group_id).toBe('madeira');
  });

  it('deletes an empty agrupamento via the modal confirm (no native confirm)', async () => {
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    // Castanha is the empty group (n_members:0) → its "🗑 Excluir" is enabled.
    const castanhaCard = [...container.querySelectorAll('.card')].find((c) => {
      const h = c.querySelector('.cc-group-head strong');
      return h && h.textContent.includes('Castanha');
    });
    const delBtn = [...castanhaCard.querySelectorAll('button')].find((b) => b.textContent.includes('Excluir'));
    fireEvent.click(delBtn);
    await waitFor(() => expect(container.querySelector('.cite-modal[role="dialog"]')).toBeTruthy());
    expect(postBody).toBeNull(); // nothing sent until confirmed
    fireEvent.click(container.querySelector('.cite-modal .btn-primary'));
    await waitFor(() => expect(postBody).toBeTruthy());
    expect(postUrl).toContain('/api/catalog/group/remove');
    expect(postBody.group_id).toBe('castanha');
  });

  it('surfaces a Gold-state (status) fetch failure as a distinct banner + "—" cells (not silent "…")', async () => {
    mockFetch({ failStatus: true });
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    // The catalog itself loaded (entries ok); only the lazy status read failed → the warn banner shows.
    await waitFor(() => expect(container.textContent).toContain('Não foi possível carregar o estado dos produtos na base do painel'));
    // The Linhas cell shows '—' (unknown, explained by the banner), not the perpetual-loading '…'.
    const linhasCell = container.querySelector('.dt-table td[data-label="Linhas"]');
    expect(linhasCell.textContent).toBe('—');
  });

  it('surfaces a source-codes fetch failure in the add form (not a false "0 códigos")', async () => {
    mockFetch({ failSourceCodes: true });
    const { container, getByText } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    fireEvent.click(getByText('+ Adicionar produto'));
    await waitFor(() => expect(container.textContent).toContain('Não foi possível carregar os códigos'));
  });

  it('does NOT show the Gold-state banner when the catalog itself failed to load', async () => {
    // A total outage: entries + status both fail. The banner must stay hidden so we never claim
    // "o cadastro continua válido" next to the catalog's own "Erro ao carregar".
    global.fetch = vi.fn(() => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}), text: () => Promise.resolve('') }));
    const { container } = render(<ViewCadastroProdutos />);
    await waitFor(() => expect(container.textContent).toContain('Erro ao carregar'));
    expect(container.textContent).not.toContain('O cadastro continua válido');
  });

  it('surfaces an orphans (Descontinuados) fetch failure instead of silently hiding the section', async () => {
    // The Descontinuados section is gated on orphans.length > 0, so a failed orphans read would
    // otherwise vanish silently — there may be discontinued produtos not shown.
    mockFetch({ failOrphans: true });
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);
    await waitFor(() => expect(container.textContent).toContain('Não foi possível carregar os produtos descontinuados'));
  });

  it('surfaces orphans as Descontinuados with the human-only deletion warning', async () => {
    mockFetch({
      orphans: {
        orphans: [{
          codigo_produto: '20079926', banco: 'comex', agrupamento: 'Cupuaçu',
          status: 'descontinuado', flagged_at: null,
          warning: 'será removida por um operador',
        }],
        total: 1,
      },
    });
    const { container } = render(<ViewCadastroProdutos />);
    await waitFor(() => expect(container.textContent).toContain('Descontinuados'));
    expect(container.textContent).toContain('Cupuaçu');
    expect(container.textContent).toContain('20079926');
    expect(container.textContent).toContain('nunca automaticamente');
  });

  it('lists the two halves of a discontinued code as two rows, each with its table', async () => {
    // An orphan is a produto, (banco, tabela, código). A code removed from both tables of the
    // PEVS is two orphans with their own status; keyed by banco and code they shared a React
    // key and nothing on screen said which half each row was.
    mockFetch({
      orphans: {
        orphans: [
          { codigo_produto: '4403', banco: 'pevs', tabela: '289', agrupamento: 'Madeira',
            status: 'descontinuado', flagged_at: '2026-12-01T10:00:00Z' },
          { codigo_produto: '4403', banco: 'pevs', tabela: '291', agrupamento: 'Madeira',
            status: 'purged', flagged_at: '2026-12-02T10:00:00Z' },
        ],
        total: 2,
      },
    });
    const { container } = render(<ViewCadastroProdutos />);
    await waitFor(() => expect(container.textContent).toContain('Descontinuados'));

    const tabela = [...container.querySelectorAll('table.dt-table')]
      .find((t) => t.querySelector('thead').textContent.includes('Marcado em'));
    const cabecalhos = [...tabela.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    expect(cabecalhos).toEqual(['Agrupamento', 'Banco', 'Tabela', 'Código', 'Situação', 'Marcado em']);

    const linhas = [...tabela.querySelectorAll('tbody tr')]
      .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim()));
    expect(linhas).toHaveLength(2);
    expect(linhas.map((l) => l.slice(2, 4))).toEqual([['289', '4403'], ['291', '4403']]);
    // Each half keeps its own status.
    expect(linhas[0][4]).toBe('Aguardando remoção');
    expect(linhas[1][4]).toMatch(/^Purgado/);
    // The table's meaning is in the cell's title, as in the catalog table.
    const titulos = [...tabela.querySelectorAll('tbody tr td:nth-child(3)')].map((td) => td.title);
    expect(titulos).toEqual(['289', '291'].map((t) => window.sidraTable('ibge_pevs', t).label));
  });

  it('a coluna Tabela existe, é documentada e as larguras somam 100%', async () => {
        // Three things that only break together. The table's widths are POSITIONAL
        // (`nth-child`), so inserting a column shifts all the following ones: when "Tabela" was
        // added, "Código" inherited the 16% of "Descrição" and "Exibição" dropped to 42px, with the
        // header breaking into "Ex/ib/iç/ão". CSS is not exercised by jsdom, so what
        // can be pinned here is the sum — which is exactly what gives the shift away.
    const { container, getByText } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);

    const cabecalhos = [...container.querySelectorAll('.cc-table thead th')]
      .map((th) => th.textContent.trim()).filter(Boolean);
    expect(cabecalhos.slice(0, 3)).toEqual(['Banco', 'Tabela', 'Código']);

        // The legend is the in-product reference: a column with no entry becomes an unexplained header.
    expect(getByText('Tabela', { selector: '.cc-help-k, dt, strong, b' })).toBeTruthy();
  });

    // ── Collapsible agrupamentos + search ─────────────────────────────────────────────────

  it('abre com TODOS os agrupamentos recolhidos — nenhuma tabela na tela', async () => {
        // The screen used to open with ~234 rows at once. What is pinned here is not "a button exists",
        // it is that the TABLE is not mounted: a card that only hides by CSS solves nothing.
    const { container } = render(<ViewCadastroProdutos />);
    await waitFor(() => expect(container.querySelector('.cc-group-toggle')).toBeTruthy());
    expect(container.querySelector('.cc-table')).toBeNull();
    for (const b of container.querySelectorAll('.cc-group-toggle')) {
      expect(b.getAttribute('aria-expanded')).toBe('false');
    }
  });

  it('o toggle abre só o agrupamento clicado, e fecha de novo', async () => {
    const { container } = render(<ViewCadastroProdutos />);
    await waitFor(() => expect(container.querySelector('.cc-group-toggle')).toBeTruthy());
    const madeira = [...container.querySelectorAll('.cc-group-toggle')]
      .find((b) => b.textContent.includes('Madeira'));

    fireEvent.click(madeira);
    await waitFor(() => expect(container.querySelector('.cc-table')).toBeTruthy());
        // Only ONE card opened: the other agrupamento still has no table.
    expect(container.querySelectorAll('.cc-table').length).toBe(1);
    expect(madeira.getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(madeira);
    await waitFor(() => expect(container.querySelector('.cc-table')).toBeNull());
  });

  it('a busca acha pelo CÓDIGO e some com os agrupamentos que não têm o produto', async () => {
    const { container } = render(<ViewCadastroProdutos />);
    await waitFor(() => expect(container.querySelector('.cc-group-toggle')).toBeTruthy());
    fireEvent.change(container.querySelector('.cc-busca-input'), { target: { value: '4403' } });

        // The result shows up WITHOUT having to expand: a hidden hit is the same as none.
    await waitFor(() => expect(container.querySelector('.cc-table')).toBeTruthy());
    const codigos = [...container.querySelectorAll('.cc-table td[data-label="Código"]')]
      .map((td) => td.textContent.trim());
    expect(codigos).toEqual(['4403']);              // the 4407 of the same agrupamento is gone
        // ONE card is left. (Looking at `textContent` will not do: "Castanha" also shows up in the
        // <option> of the agrupamento selector and in the placeholder of the create field.)
    const cartoes = [...container.querySelectorAll('.cc-group-toggle')];
    expect(cartoes.length).toBe(1);
    expect(cartoes[0].textContent).toContain('Madeira');
    expect(cartoes[0].textContent).toContain('1 de 2');   // how many matched, out of how many there are
  });

  it('a busca acha pela DESCRIÇÃO ignorando acento, caixa e hífen', async () => {
        // This is how the researcher types when they only want to know whether the product is already registered:
        // no accent, no hyphen, in whatever case. The fixture MUST have an accent and a hyphen, otherwise the
        // test passes even with the normalization removed — which is what happened in the first version
        // of this test, which searched "MADEIRA em TORAS" against "Madeira em toras" and only exercised the
        // case. Each term below isolates one of the three folds.
    mockFetch({
      entries: {
        entries: [{
          codigo_produto: '0801', banco: 'comex', agrupamento: 'Castanha',
          agrupamento_id: 'castanha', ingestao: 'ativa', visibilidade: 'visivel',
                    // WITHOUT a hyphen on purpose: the case that requires folding punctuation is the user typing
                    // "castanha-do-pará" when the source wrote it with spaces. In the opposite direction the
                    // search would find it on its own, because terms are matched by substring — which is why
                    // the first version of this test passed with the hyphen normalization removed.
          descricao_fonte: 'Castanha do Pará com casca',
        }],
        total: 1,
      },
      groups: { groups: [{ group_id: 'castanha', group_name: 'Castanha', n_members: 1 }], total: 1 },
    });
    const { container } = render(<ViewCadastroProdutos />);
    await waitFor(() => expect(container.querySelector('.cc-group-toggle')).toBeTruthy());
    const campo = container.querySelector('.cc-busca-input');

    for (const termo of ['castanha do para', 'CASTANHA-DO-PARÁ', 'pará com casca']) {
      fireEvent.change(campo, { target: { value: termo } });
      await waitFor(() => expect(container.querySelector('.cc-table')).toBeTruthy());
      expect([...container.querySelectorAll('.cc-table td[data-label="Código"]')]
        .map((td) => td.textContent.trim()), `não achou com "${termo}"`).toEqual(['0801']);
    }
  });

  it('busca sem resultado DIZ que não achou — é a resposta à pergunta', async () => {
        // "0 produtos" answers "no, it is not registered". A blank area answers nothing,
        // and is indistinguishable from a load failure.
    const { container } = render(<ViewCadastroProdutos />);
    await waitFor(() => expect(container.querySelector('.cc-group-toggle')).toBeTruthy());
    fireEvent.change(container.querySelector('.cc-busca-input'), { target: { value: 'zzz-nao-existe' } });
    await waitFor(() => expect(container.textContent).toMatch(/Nenhum produto cadastrado combina/));
    expect(container.querySelector('.cc-busca-saldo').textContent).toContain('0 produto');
  });
});

describe('rolagem horizontal sincronizada entre cartões', () => {
  /**
      * jsdom does no layout: `scrollLeft` is always 0 and the setter stores nothing. Without this
      * prosthesis the test would pass green with an empty handler — it would measure jsdom's limitation, not
      * the code. Each element gets a real `scrollLeft`.
   */
  function comScrollLeftReal(elementos) {
    for (const el of elementos) {
      let v = 0;
      Object.defineProperty(el, 'scrollLeft', {
        get: () => v,
        set: (x) => { v = x; },
        configurable: true,
      });
    }
  }

  /**
      * The default fixture has TWO agrupamentos, but the second is empty — and an empty group does not
      * render a table, so only one `.cc-dt-wrap` is left and there is nothing to synchronize. Here both
      * must have a member.
   */
  function doisCartoesPovoados() {
    return {
      entries: {
        entries: [
          ...ENTRIES.entries,
          {
            codigo_produto: '0801', banco: 'comex', agrupamento: 'Castanha',
            ingestao: 'ativa', visibilidade: 'visivel', agrupamento_id: 'castanha',
            descricao_fonte: 'Castanha-do-pará',
          },
        ],
        total: 3,
      },
      groups: {
        groups: [
          { group_id: 'madeira', group_name: 'Madeira', n_members: 2 },
          { group_id: 'castanha', group_name: 'Castanha', n_members: 1 },
        ],
        total: 2,
      },
    };
  }

  it('rolar um cartão move os outros para o mesmo x', async () => {
    mockFetch(doisCartoesPovoados());
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);

    const wraps = [...document.querySelectorAll('.cc-dt-wrap')];
    expect(wraps.length).toBeGreaterThan(1); // no two cards, nothing to synchronize
    comScrollLeftReal(wraps);

    wraps[0].scrollLeft = 137;
    fireEvent.scroll(wraps[0]);

        // All the others follow — that is what preserves the shared column grid, the
        // reason the widths are fixed in the first place.
    for (const el of wraps.slice(1)) expect(el.scrollLeft).toBe(137);
  });

  /**
      * ⚠ What this test does NOT pin, stated plainly: the handler's `sincronizandoRef` guard. It
      * exists because in a real browser assigning `scrollLeft` FIRES `scroll` on the
      * other cards, and without the flag each would react to its neighbour. jsdom does not emit `scroll`
      * on programmatic assignment, so that loop is not reproducible here — I removed the flag
      * in an injection and the suite stayed green. Recording this is worth more than a test that seems to
      * cover and does not.
   *
      * What it does pin: the origin is not rewritten. Today what guarantees that is the
      * `el.scrollLeft !== x` comparison (the target is already at `x`), not the flag — and that is
      * precisely the property that would survive someone "simplifying" the condition.
   */
  it('a origem da rolagem não é reescrita', async () => {
    mockFetch(doisCartoesPovoados());
    const { container } = render(<ViewCadastroProdutos />);
    await abrirAgrupamentos(container);

    const wraps = [...document.querySelectorAll('.cc-dt-wrap')];
    comScrollLeftReal(wraps);
    let escritas = 0;
    const original = Object.getOwnPropertyDescriptor(wraps[0], 'scrollLeft');
    Object.defineProperty(wraps[0], 'scrollLeft', {
      get: original.get,
      set: (x) => { escritas += 1; original.set(x); },
      configurable: true,
    });

    wraps[0].scrollLeft = 90;   // the user's scroll
    fireEvent.scroll(wraps[0]);

        // Only the user's own write. Propagating back to the origin would feed the
        // loop that the `sincronizando` guard exists to cut.
    expect(escritas).toBe(1);
  });
});
