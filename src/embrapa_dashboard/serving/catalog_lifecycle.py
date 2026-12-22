"""Curadoria lifecycle — orphan → Descontinuado (NON-destructive).

When a commodity is removed from the catalog (a tombstone, active=false) its already
ingested Gold data does not vanish — it lingers, "órfão". This module detects that
transition and appends a ``descontinuado`` lifecycle event WITH a deletion warning —
but it NEVER deletes anything. The actual purge is a separate, human-gated, backup-first
operator action (the lead's decision #2): auto-detect + auto-mark + warn is automatic;
the delete waits for a person.

Detection is precise (see ``gateway.fetch_orphan_produtos``): only a REMOVAL that
leaves Gold data behind counts — not every uncataloged Gold code (the catalog is a
cross-source bridge, not a full registry; that diff would false-flag legitimate products).

Append-only log ``research_inputs.catalog_lifecycle_log`` (latest-wins per
(element_kind, banco, code, tabela)); the auto-mark is idempotent (a deterministic change_id
per element), so re-running it is a no-op. The author is a reserved SYSTEM identity, so the
audit row is honest about being machine-generated.

The element is a produto, ``(banco, tabela, código)``, from detection to the printed DELETE.
Since v1.108.70 the table travels the whole way: orphan detection joins Gold on it, the
lifecycle keys and change_ids carry it, and the purge plan of a multi-table banco deletes
only the half that was marked. Until then everything here matched by (banco, code), and a
code in both tables of PEVS or PPM would have been purged in full. In memory the table is in
the panel's form, a single-table banco's default filled in (``sql.tabela_com_padrao``, as the
catalog reader does); the log stores that default as NULL, the form its key always had.
"""

from __future__ import annotations

import logging
import re

from google.api_core.exceptions import NotFound
from google.cloud import bigquery

from embrapa_dashboard.config import Settings, get_settings
from embrapa_dashboard.gcp.bigquery import ensure_dataset
from embrapa_dashboard.serving import gateway
from embrapa_dashboard.serving import sql as sqlbuild
from embrapa_dashboard.serving.cache import cache
from embrapa_dashboard.serving.research_inputs import _bq_client, _change_id_seen

logger = logging.getLogger(__name__)

# The machine identity that marks orphans (never an IAP person — auto-mark has no request).
ORPHAN_DETECTOR_AUTHOR = "system:orphan-detector"
# The warning every Descontinuado element carries. The purge is human-gated, backup-first.
PURGE_WARNING = (
    "Descontinuada: será removida da base analítica por um operador (com backup), nunca "
    "automaticamente."
)

CATALOG_LIFECYCLE_LOG_SCHEMA = [
    bigquery.SchemaField("element_kind", "STRING", mode="REQUIRED"),  # 'commodity' | 'banco'
    bigquery.SchemaField("banco", "STRING", mode="REQUIRED"),
    bigquery.SchemaField("code", "STRING", mode="NULLABLE"),  # codigo_produto; NULL for a banco
    bigquery.SchemaField("status", "STRING", mode="REQUIRED"),  # 'descontinuado' | 'purged'
    bigquery.SchemaField("reason", "STRING", mode="NULLABLE"),
    bigquery.SchemaField("scheduled_purge_note", "STRING", mode="NULLABLE"),
    bigquery.SchemaField("edited_by", "STRING", mode="REQUIRED"),
    bigquery.SchemaField("edited_at", "TIMESTAMP", mode="REQUIRED"),
    bigquery.SchemaField("change_id", "STRING", mode="REQUIRED"),
    # Part of the produto's IDENTITY since the key became (banco, tabela, código). NULLABLE: the
    # single-table bancos do not fill it, and the `ifnull` of `sql.CHAVE_*` collapses it into the
    # sentinel. Without it here, a NEW installation would create the log without the column and the
    # partitioning would break — a hole a test caught.
    bigquery.SchemaField("tabela", "STRING", mode="NULLABLE"),
]


def _lifecycle_log_ref(cfg: Settings) -> str:
    return sqlbuild.table_ref(cfg, "bq_research_inputs_dataset", cfg.bq_catalog_lifecycle_log_table)


def ensure_catalog_lifecycle_log_table(
    settings: Settings | None = None,
    client: bigquery.Client | None = None,
) -> str:
    """Create the append-only lifecycle log if missing (clustered by element). Idempotent."""
    cfg = settings or get_settings()
    bq = client or _bq_client(cfg)
    table_fqn = _lifecycle_log_ref(cfg)
    ensure_dataset(bq, f"{cfg.gcp_project_id}.{cfg.bq_research_inputs_dataset}", cfg.bq_location)
    table = bigquery.Table(table_fqn, schema=CATALOG_LIFECYCLE_LOG_SCHEMA)
    table.clustering_fields = ["element_kind", "banco"]
    bq.create_table(table, exists_ok=True)
    logger.info("Catalog-lifecycle log ready at %s", table_fqn)
    return table_fqn


def _produto_id(banco: str, tabela: str | None, code: str) -> str:
    """The produto segment of a lifecycle change_id.

    A multi-table banco's carries the table, so the two halves of one code are two elements
    with two idempotency keys. A single-table banco's keeps the ``banco:code`` it always had,
    so every change_id already in the log is still the one a re-run computes."""
    from embrapa_dashboard.serving.curation import _BANCOS_MULTI_TABELA

    return f"{banco}:{tabela}:{code}" if banco in _BANCOS_MULTI_TABELA else f"{banco}:{code}"


def _insert_lifecycle_event(
    bq,
    table_fqn,
    *,
    element_kind,
    banco,
    code,
    tabela,
    status,
    reason,
    purge_note,
    edited_by,
    change_id,
    settings: Settings | None = None,
) -> None:
    """Append one lifecycle event (parameterized DML, server-side timestamp).

    The one funnel of both writers (``auto_mark_orphans``, ``mark_purged``), so the SIDRA
    table enters here once. It is part of a produto's KEY: without it the event lands on the
    ``sql.SEM_TABELA`` sentinel, an identity of its own, and the real produto would go
    without the event while the marking reported success.

    ``tabela`` comes from the caller, who knows which produto the event is about: the orphan
    detection that found it, or the operator who named it. It used to be looked up in the
    catalog by (banco, code), which with entries in both tables of a banco answered with
    either. It arrives in the panel's form and is stored in the log's: a single-table banco's
    default becomes NULL.
    """
    from embrapa_dashboard.serving.curation import _sem_tabela_padrao

    tabela = _sem_tabela_padrao(banco, tabela, settings or get_settings())
    sql = f"""
        insert into `{table_fqn}`
            (element_kind, banco, code, status, reason, scheduled_purge_note,
             edited_by, edited_at, change_id, tabela)
        values
            (@element_kind, @banco, @code, @status, @reason, @purge_note,
             @edited_by, current_timestamp(), @change_id, @tabela)
    """
    p = bigquery.ScalarQueryParameter
    params = [
        p("element_kind", "STRING", element_kind),
        p("banco", "STRING", banco),
        p("code", "STRING", code),
        p("tabela", "STRING", tabela),
        p("status", "STRING", status),
        p("reason", "STRING", reason),
        p("purge_note", "STRING", purge_note),
        p("edited_by", "STRING", edited_by),
        p("change_id", "STRING", change_id),
    ]
    bq.query(sql, job_config=bigquery.QueryJobConfig(query_parameters=params)).result()


def _texto(valor) -> str | None:
    """A key component as text, and None for an absent one however the reader spelled it:
    None, the float NaN a NULL STRING cell becomes in a DataFrame, or pandas' NA. Without
    this a NULL table read as NaN keyed as ``'nan'``, and missed the same element read as
    None."""
    # NA first: ``pd.NA != pd.NA`` is NA itself, whose truth value raises.
    if valor is None or type(valor).__name__ == "NAType":
        return None
    if isinstance(valor, float) and valor != valor:
        return None
    return str(valor)


def _chave(element_kind, banco, code, tabela) -> tuple:
    """A lifecycle element's key: ``(element_kind, banco, code, tabela)``, the table in the
    panel's form. Built in one place so the readers and the writers cannot disagree on it."""
    return (element_kind, banco, _texto(code), _texto(tabela))


def _current_status(settings: Settings) -> dict:
    """{(element_kind, banco, code, tabela): status} from the lifecycle log; {} when absent."""
    try:
        df = gateway.fetch_lifecycle_status()
    except NotFound:
        return {}
    if df is None or df.empty:
        return {}
    return {_chave(r.element_kind, r.banco, r.code, r.tabela): r.status for r in df.itertuples()}


def _current_lifecycle(settings: Settings) -> dict:
    """{(element_kind, banco, code, tabela): (status, flagged_at)} from the lifecycle log
    (latest-wins); {} when absent. Carries ``flagged_at`` so the auto-marker can tell a
    FRESH removal (an entry re-added then re-removed AFTER a prior descontinuado/purge)
    from one already covered — status alone can't, because the log is immutable and the
    old terminal status would suppress the new generation forever."""
    try:
        df = gateway.fetch_lifecycle_status()
    except NotFound:
        return {}
    if df is None or df.empty:
        return {}
    return {
        _chave(r.element_kind, r.banco, r.code, r.tabela): (r.status, r.flagged_at)
        for r in df.itertuples()
    }


def auto_mark_orphans(
    settings: Settings | None = None,
    client: bigquery.Client | None = None,
) -> dict:
    """Detect orphan commodities and append a ``descontinuado`` event for any not already
    marked (the automatic half of the lifecycle). Idempotent; NON-destructive. Returns
    ``{detected, newly_marked, already_marked}``."""
    cfg = settings or get_settings()
    try:
        orphans = gateway.fetch_orphan_produtos()
    except NotFound:
        return {"detected": 0, "newly_marked": 0, "already_marked": 0}
    if orphans is None or orphans.empty:
        return {"detected": 0, "newly_marked": 0, "already_marked": 0}

    already = _current_lifecycle(cfg)
    bq = client or _bq_client(cfg)
    table_fqn = _lifecycle_log_ref(cfg)
    ensure_catalog_lifecycle_log_table(cfg, bq)

    newly = 0
    for o in orphans.itertuples():
        code = str(o.codigo_produto)
        banco = o.banco
        # The half the tombstone removed: each half of a code is its own element, with its
        # own event and its own change_id.
        tabela = o.tabela
        removed_at = getattr(o, "removed_at", None)
        prev = already.get(_chave("commodity", banco, code, tabela))
        if prev is not None:
            prev_status, prev_at = prev
            # Skip only when the latest lifecycle event already covers THIS removal —
            # i.e. it was recorded at/after the tombstone. A NEWER removal (re-added →
            # re-removed after a prior descontinuado/purge) has removed_at > prev_at, so
            # it re-marks: a fresh flagged_at + re-opening the purge gate (which requires
            # the CURRENT status to be 'descontinuado', not the stale 'purged').
            if removed_at is not None and prev_at is not None:
                if prev_at >= removed_at:
                    continue
            elif prev_status in ("descontinuado", "purged"):
                continue  # no timestamps to compare → fall back to status (idempotent)
        # change_id is generation-aware (carries the removal time) so a genuine re-removal
        # is not collapsed by the idempotency check, while a re-run within one generation is.
        gen = removed_at.isoformat() if removed_at is not None else "0"
        change_id = f"descontinuado:commodity:{_produto_id(banco, tabela, code)}:{gen}"
        if _change_id_seen(bq, table_fqn, change_id):
            continue
        reason = (
            f"Removida do cadastro; dados na base analítica pendentes "
            f"(agrupamento {getattr(o, 'agrupamento', None) or '—'})."
        )
        _insert_lifecycle_event(
            bq,
            table_fqn,
            element_kind="commodity",
            banco=banco,
            code=code,
            tabela=tabela,
            status="descontinuado",
            reason=reason,
            purge_note=PURGE_WARNING,
            edited_by=ORPHAN_DETECTOR_AUTHOR,
            change_id=change_id,
            settings=cfg,
        )
        newly += 1
        logger.info("Lifecycle: %s:%s:%s -> descontinuado (orphan)", banco, tabela, code)

    if newly:
        invalidate_lifecycle_cache()
    return {
        "detected": len(orphans),
        "newly_marked": newly,
        "already_marked": len(orphans) - newly,
    }


def invalidate_lifecycle_cache() -> None:
    """Drop the cached lifecycle-status + orphan reads (best-effort)."""
    for fn in (gateway.fetch_lifecycle_status, gateway.fetch_orphan_produtos):
        try:
            cache.delete_memoized(fn)
        except Exception as exc:  # pragma: no cover - cache unbound / backend down
            logger.warning("Could not invalidate lifecycle cache: %s", exc)


# ── Human-gated purge (the LAST destructive step — never automatic) ───────────
# The Gold fact table(s) whose rows an orphan's purge would delete (matched by the exact
# code, and on a multi-table banco by the table too). Gold is rebuilt from Bronze by dbt, so
# a true purge also needs the Bronze rows gone + the ingestion scope updated — the plan
# spells that out.
_PURGE_TARGETS = {
    "pevs": [("bq_gold_dataset", "gold_pevs_production", "product_code")],
    "pam": [("bq_gold_dataset", "gold_pam_production", "product_code")],
    "ppm": [("bq_gold_dataset", "gold_ppm_production", "product_code")],
    "comex": [("bq_gold_dataset", "gold_comex_flows", "ncm_code")],
    "comtrade": [("bq_gold_dataset", "gold_comtrade_flows", "cmd_code")],
}


def _backup_status(settings: Settings) -> tuple[bool, str]:
    """Is there a COMPLETE Gold snapshot OF THE DATASET BEING PURGED, newer than
    BACKUP_STALENESS_DAYS? Reuses the doctor's backup-freshness logic — the purge MUST NOT
    proceed without a fresh rollback point (the project's backup-first posture). Because
    ``_latest_complete_run`` now matches the snapshot's recorded dataset against
    ``settings.bq_gold_dataset``, a dev-dataset snapshot can no longer satisfy a prod purge
    gate (the exact dev/prod .env drift the runbook warns about)."""
    from datetime import UTC, datetime

    from google.cloud import storage

    from embrapa_dashboard import doctor
    from embrapa_dashboard.config import get_credentials

    try:
        client = storage.Client(
            project=settings.gcp_project_id, credentials=get_credentials(settings)
        )
        runs = doctor._list_backup_runs(client, settings)
        if not runs:
            return False, "no Gold snapshot — run `make dbt-build-prod-with-backup` first."
        latest, _ = doctor._latest_complete_run(client, settings, runs)
        if latest is None:
            return (
                False,
                "no COMPLETE Gold snapshot (all partial) — run a backup first.",
            )
        age_days = (datetime.now(UTC) - latest).total_seconds() / 86400
        if age_days > settings.backup_staleness_days:
            return (
                False,
                f"latest snapshot is {age_days:.0f}d old "
                f"(> {settings.backup_staleness_days}d) — run a fresh backup first.",
            )
        return (
            True,
            f"complete Gold snapshot of {settings.bq_gold_dataset!r} at "
            f"{latest.strftime('%Y-%m-%d %H:%M UTC')}",
        )
    except Exception as exc:  # pragma: no cover - GCS unreachable / perms
        return False, f"could not verify the backup: {exc}"


def _nome(banco: str, code: str, tabela: str | None) -> str:
    """How an operator message names the produto: the table appears on a multi-table banco,
    where it tells the two produtos of a code apart."""
    from embrapa_dashboard.serving.curation import _BANCOS_MULTI_TABELA

    if banco in _BANCOS_MULTI_TABELA and tabela:
        return f"{banco}:{code} (table {tabela})"
    return f"{banco}:{code}"


def _tabela_do_orfao(
    cfg: Settings, chaves, banco: str, code: str, tabela: str | None
) -> str | None:
    """The table of the orphan an operator names, in the panel's form.

    ``tabela`` is the operator's ``--tabela``, checked against the banco: a table of a
    multi-table banco must be one of its own, and a single-table banco takes only its default
    (or nothing). Omitted, it is read from the lifecycle elements in ``chaves`` that carry
    this (banco, code): one → its table; more → refused, since each table is a different
    produto and a destructive plan must not guess between them; none → the single-table
    default (the gate then refuses an unmarked element on its own). English messages: only
    an operator reads them."""
    from embrapa_dashboard.serving.curation import _tabelas_validas_por_banco

    validas = _tabelas_validas_por_banco(cfg).get(banco)
    padrao = sqlbuild.tabela_padrao_por_banco(cfg).get(banco)
    tabela = (tabela or "").strip() or None
    if tabela is not None:
        if validas is None and tabela != padrao:
            raise ValueError(
                f"{banco} has a single table ({padrao}); drop --tabela or pass {padrao}."
            )
        if validas is not None and tabela not in validas:
            raise ValueError(
                f"--tabela {tabela!r} is not a table of {banco} (use one of {sorted(validas)})."
            )
        return tabela
    marcadas = sorted({k[3] for k in chaves if k[:3] == ("commodity", banco, code)}, key=str)
    if len(marcadas) > 1:
        raise ValueError(
            f"{banco}:{code} is marked in more than one table ({', '.join(map(str, marcadas))})"
            " — each is a different produto; pass --tabela to name the one to purge."
        )
    return marcadas[0] if marcadas else padrao


def _refuse_if_re_added(cfg: Settings, banco: str, code: str, tabela: str | None) -> None:
    """Refuse the purge when the produto was RE-ADDED to the catalog after being marked
    Descontinuado. The lifecycle log is append-only and record_produto_catalog writes NO
    reactivation event, so ``_current_status`` still reads 'descontinuado' for a re-added
    (currently active) produto — the gate's blind spot. Cross-check the catalog's live state
    (latest-wins active) and reject an in-use product, so the operator can never purge the
    Gold data of a commodity that is back in the dashboard.

    The produto is the whole key: the OTHER table of the same code being active (a
    different produto) does not block the purge of this one, whose DELETE leaves it alone."""
    from embrapa_dashboard.serving import curation

    bq = _bq_client(cfg)
    no_log = curation._sem_tabela_padrao(banco, tabela, cfg)
    if curation._is_active_entry(bq, curation._catalog_log_ref(cfg), code, banco, tabela=no_log):
        raise ValueError(
            f"{_nome(banco, code, tabela)} was re-added to the catalog (active) — no longer an "
            "orphan; refuse to purge (remove it from the catalog again first if you truly "
            "intend to)."
        )


def purge_plan(
    banco: str, code: str, tabela: str | None = None, settings: Settings | None = None
) -> dict:
    """Build the human-runnable PURGE PLAN for a Descontinuado orphan: the scoped DELETE
    for each Gold table whose rows carry the produto, the backup status, and the
    re-ingestion caveat. Does NOT delete anything — the operator runs the printed
    statements (the project hands destructive deletes to a human). Raises ValueError if
    the element is not currently Descontinuado, or the banco/code/table is malformed or
    ambiguous.

    ``code`` is the codigo_produto — the orphan worklist identity AND the exact Gold
    code (commodities are registered by exact code now; no prefixes), so the DELETE is a
    plain equality that matches exactly what orphan detection flagged.

    The DELETE matches the whole key on a multi-table banco: ``AND tabela = '<table>'``, so
    the half that was NOT marked orphan keeps its rows. ``tabela`` is required there only
    when the code is marked in both tables (``_tabela_do_orfao``); otherwise it is read from
    the lifecycle, and the plan names it. A single-table banco's DELETE is by code, as it
    always was: its Gold table holds one table only. Until v1.108.70 the plan took only
    (banco, code), and a code in both halves of a banco would have been purged in full."""
    cfg = settings or get_settings()
    banco = (banco or "").strip()
    code = (code or "").strip()
    # The code is interpolated verbatim into a printed DELETE, so it must be a plain literal
    # token. Enforce DIGITS-ONLY to match the catalog write validation (_validate_catalog_edit
    # accepts only [0-9]+): a lifecycle entry can only originate from a validated catalog_log
    # row today, but a looser regex here would let a future direct lifecycle writer slip a
    # dot/hyphen code into a DELETE. Keep the two validators in lockstep.
    if not banco or not code or not re.fullmatch(r"[0-9]+", code):
        raise ValueError("banco and a digits-only product code are required.")
    status = _current_status(cfg)
    tabela = _tabela_do_orfao(cfg, status, banco, code, tabela)
    if status.get(_chave("commodity", banco, code, tabela)) != "descontinuado":
        raise ValueError(
            f"{_nome(banco, code, tabela)} is not marked Descontinuado — refuse to plan a purge "
            "(only orphans that were detected + marked may be purged)."
        )
    _refuse_if_re_added(cfg, banco, code, tabela)
    from embrapa_dashboard.serving.curation import _BANCOS_MULTI_TABELA, _tabelas_validas_por_banco

    if banco in _BANCOS_MULTI_TABELA:
        # The table goes into a printed DELETE too, so it must be one of the banco's own
        # (a value read back from the log is checked like the operator's). An element marked
        # with NO table (the sentinel, from before the table was part of the key) cannot be
        # planned: by code alone the DELETE would take both tables' rows.
        if tabela not in _tabelas_validas_por_banco(cfg)[banco]:
            raise ValueError(
                f"{banco}:{code} is marked with table {tabela!r}, not one of {banco}'s; a "
                "DELETE by code alone would take both tables' rows — refuse."
            )
        filtro = f" AND tabela = '{tabela}'"
        # The note goes IN THE PLAN, not only in the docstring: whoever runs it reads this.
        cabecalho = [
            f"-- only table {tabela} of {banco}: the DELETE matches the whole key "
            "(banco, SIDRA table, code), so the other table's rows of this code stay."
        ]
    else:
        filtro, cabecalho = "", []
    statements = [
        *cabecalho,
        *(
            f"DELETE FROM `{sqlbuild.table_ref(cfg, dataset_attr, table)}` "
            f"WHERE {col} = '{code}'{filtro};"
            for dataset_attr, table, col in _PURGE_TARGETS.get(banco, [])
        ),
    ]
    backup_ok, backup_msg = _backup_status(cfg)
    return {
        "banco": banco,
        "code": code,
        "tabela": tabela,
        "statements": statements,
        "backup_ok": backup_ok,
        "backup_msg": backup_msg,
    }


def mark_purged(
    banco: str,
    code: str,
    *,
    edited_by: str,
    tabela: str | None = None,
    settings: Settings | None = None,
    client: bigquery.Client | None = None,
) -> dict:
    """Append a terminal ``purged`` lifecycle event AFTER the operator ran the DELETEs
    (who/when, for the audit trail). Idempotent PER GENERATION. Does NOT itself delete data.

    The change_id carries the current descontinuado GENERATION (its ``flagged_at``), mirroring
    auto_mark_orphans: a retry within one generation dedups, but a code that was re-added,
    re-removed (a NEW descontinuado generation) and re-purged records its OWN terminal event
    instead of being silently collapsed onto the first purge's audit row. An element whose
    CURRENT status is already ``purged`` (no fresh removal) is a no-op; one that is NOT currently
    Descontinuado raises ValueError (mirrors purge_plan's gate) rather than recording a premature
    terminal event that would lock the purge plan out while Gold data still lingers.

    ``tabela`` names the half, as in ``purge_plan``: required only when the code is marked in
    both tables of the banco, read from the lifecycle otherwise."""
    cfg = settings or get_settings()
    bq = client or _bq_client(cfg)
    table_fqn = _lifecycle_log_ref(cfg)
    ensure_catalog_lifecycle_log_table(cfg, bq)
    code = str(code)
    lifecycle = _current_lifecycle(cfg)
    tabela = _tabela_do_orfao(cfg, lifecycle, banco, code, tabela)
    status, flagged_at = lifecycle.get(_chave("commodity", banco, code, tabela), (None, None))
    resposta = {"banco": banco, "code": code, "tabela": tabela, "status": "purged"}
    if status == "purged":
        # Already purged for the current generation — nothing fresh to record.
        return {**resposta, "deduped": True}
    if status != "descontinuado":
        # Mirror purge_plan's gate: a terminal 'purged' event may only be recorded for an
        # element the lifecycle currently marks Descontinuado. Recording it for anything else
        # (never-marked → gen falls back to '0') would falsely lock the purge plan out while
        # Gold data still lingers, and auto_mark_orphans would not re-mark it.
        raise ValueError(
            f"{_nome(banco, code, tabela)} is not marked Descontinuado — refuse to record the "
            "purge (only orphans that were detected + marked may be purged)."
        )
    # Marked Descontinuado — but the code may have been RE-ADDED (active) to the catalog (the
    # append-only lifecycle log still reads 'descontinuado'). Refuse to stamp a terminal
    # 'purged' event on an in-use product (checked last: it hits BQ for the live catalog state).
    _refuse_if_re_added(cfg, banco, code, tabela)
    # Generation = the descontinuado event's flagged_at (stable for the whole purge window), so a
    # later re-removal (a new descontinuado, new flagged_at) is NOT collapsed onto this change_id.
    gen = flagged_at.isoformat() if (status == "descontinuado" and flagged_at is not None) else "0"
    change_id = f"purged:commodity:{_produto_id(banco, tabela, code)}:{gen}"
    if _change_id_seen(bq, table_fqn, change_id):
        return {**resposta, "deduped": True}
    _insert_lifecycle_event(
        bq,
        table_fqn,
        element_kind="commodity",
        banco=banco,
        code=code,
        tabela=tabela,
        status="purged",
        reason="Purga manual executada pelo operador.",
        purge_note=None,
        edited_by=edited_by,
        change_id=change_id,
        settings=cfg,
    )
    invalidate_lifecycle_cache()
    logger.info("Lifecycle: %s -> purged by %s", _nome(banco, code, tabela), edited_by)
    return {**resposta, "deduped": False}
