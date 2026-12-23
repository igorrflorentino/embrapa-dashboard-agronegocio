# ─────────────────────────────────────────────────────────────────────────────
# Ingestion Cloud Run JOB image — runs `embrapa ingest all` to completion.
#
# This is the BATCH ingestion job, NOT the dashboard Service image (that one is
# deploy/webapi/Dockerfile — the React SPA + Flask REST service). It has no HTTP
# server; it runs the CLI and exits. Build context = repo ROOT (needs pyproject.toml, uv.lock,
# src/, README.md):
#   Cloud Build: gcloud builds submit --config deploy/ingestion/cloudbuild.yaml \
#                  --substitutions _IMAGE=<region>-docker.pkg.dev/<proj>/<repo>/embrapa-ingest-all:<tag> .
#   Local:       docker build -f deploy/ingestion/Dockerfile -t embrapa-ingest-all .
# ─────────────────────────────────────────────────────────────────────────────

FROM python:3.12-slim AS build

RUN pip install --no-cache-dir "uv>=0.5,<1.0"

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON=python3.12 \
    UV_PYTHON_DOWNLOADS=never

WORKDIR /app

# Dependency closure first (cached layer), then the package. --no-dev drops
# pytest/ruff; the `serving` extra is intentionally absent — the job only needs
# the ingestion CLI, so the image stays lean (no Flask, no flask-caching).
COPY pyproject.toml uv.lock README.md ./
COPY src ./src
RUN uv sync --frozen --no-dev --no-editable

# ── runtime ──────────────────────────────────────────────────────────────────
FROM python:3.12-slim AS runtime

# No pip in the runtime image. The base image installs it, but nothing here runs it:
# the CLI runs from the venv uv built above, which has none. The last vulnerability
# scan (2026-12-22) found pip 25.0.1 in two places, the installed copy and the wheel
# ensurepip keeps to reinstall it, with six CVEs fixed in later releases. Dependabot
# never sees that pip, because it is not in uv.lock. Both copies go, so `python -m venv`
# needs `--without-pip` here, and nothing in this image creates a venv.
# (tests/test_runtime_images_without_pip.py)
RUN rm -rf /usr/local/bin/pip /usr/local/bin/pip3 /usr/local/bin/pip3.* \
        /usr/local/lib/python3.*/site-packages/pip \
        /usr/local/lib/python3.*/site-packages/pip-*.dist-info \
        /usr/local/lib/python3.*/ensurepip/_bundled/pip-*.whl
# Then the build fails if any copy is left. `rm -rf` exits 0 when a glob matches
# nothing, so a base image that kept pip somewhere else would pass the line above, and
# no scanner has looked at these images since 2026-12-22. `-B` keeps the check from
# changing the image: the base has no .pyc for the modules the check imports, and
# without `-B` Python would write 85 of them (2.1 MB).
RUN python -B -c "import glob, importlib.metadata as md, importlib.util as u, os, sys; \
        e = u.find_spec('ensurepip'); \
        left = (glob.glob(os.path.join(os.path.dirname(e.origin), '_bundled', 'pip-*.whl')) if e else []) \
            + ['pip ' + d.version + ' metadata' for d in md.distributions() if (d.metadata['Name'] or '').lower() == 'pip'] \
            + (['import pip'] if u.find_spec('pip') else []); \
        sys.exit('pip is still in this image: %s' % left if left else 0)"

# Run as a non-root user.
RUN useradd --create-home --uid 1000 appuser
WORKDIR /app
COPY --from=build --chown=appuser:appuser /app /app

# Put the project venv on PATH so the `embrapa` console script resolves directly.
ENV PATH="/app/.venv/bin:$PATH"
USER appuser

# Batch entrypoint: run the full Bronze ingestion, then exit (a Job, not a
# Service). COMTRADE is excluded from `all` (key-gated), so no secret is needed.
# Override CMD at deploy time to ingest a single source, e.g. ["ibge"].
ENTRYPOINT ["embrapa", "ingest"]
CMD ["all"]
