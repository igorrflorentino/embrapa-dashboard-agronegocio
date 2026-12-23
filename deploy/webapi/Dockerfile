# ─────────────────────────────────────────────────────────────────────────────
# React SPA + Flask REST Cloud Run SERVICE image (the Dash→React migration).
#
# Serves BOTH the built React SPA and the /api JSON endpoints from ONE origin
# (one service, one IAP, no CORS) via gunicorn → embrapa_dashboard.webapi.app:app.
# Replaces the Dash image (deploy/dashboard/) at cutover — same service, same
# runtime SA, same private+IAP posture.
#
# Build context = repo ROOT (needs frontend/, pyproject.toml, uv.lock, src/, README.md,
# CHANGELOG.md):
#   Cloud Build: gcloud builds submit . --config deploy/webapi/cloudbuild.yaml \
#                  --substitutions _IMAGE=<region>-docker.pkg.dev/<proj>/<repo>/embrapa-dashboard:<tag>
#   Local:       docker build -f deploy/webapi/Dockerfile -t embrapa-webapi .
# ─────────────────────────────────────────────────────────────────────────────

# ── Stage 1: build the React SPA (→ /fe/dist) ────────────────────────────────
# node 24 (LTS since 2025-10): Vite 8 requires node ^20.19 || >=22.12; 24-slim is well
# inside that. Moved off 22 in 2026-08 — 22 stays in maintenance until 2027-04, so this
# was deliberate housekeeping, not a rescue: done while the frontend suite and the
# production build were verified green on 24 (789/789, vite build clean) BEFORE the bump.
# KEEP THIS MAJOR IN SYNC WITH /.nvmrc — that file is what CI and local dev read, and a
# Dockerfile that drifts from it would build the production bundle on a runtime no test
# ever exercises. (Dependabot is configured not to bump this major on its own; moving it
# is a deliberate change to .nvmrc + this line together.)
FROM node:24-slim AS frontend
WORKDIR /fe
# Lockfile-first for a cached install layer; npm ci needs package-lock.json.
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ── Stage 2: python dependency closure (webapi extra — flask + gunicorn) ──────
FROM python:3.12-slim AS pybuild
RUN pip install --no-cache-dir "uv>=0.5,<1.0"
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON=python3.12 \
    UV_PYTHON_DOWNLOADS=never
WORKDIR /app
# --no-dev drops pytest/ruff; the `webapi` extra pulls flask + flask-caching +
# gunicorn (NO dash/plotly — the charts are client-side Plotly.js in the SPA).
# The seam (embrapa_dashboard.webapi.seam) is UI-framework-free and resolves
# without dash installed.
# CHANGELOG.md ships too: `embrapa_dashboard.release` reads the running version's
# release date from it for the Sobre page. It lands at /app (next to pyproject.toml)
# and is carried into the runtime stage by the `COPY --from=pybuild /app /app` below —
# the package itself installs under /app/.venv/…, so a __file__-relative lookup would
# NOT find it. Absent file ⇒ no date shown, never a fabricated one.
COPY pyproject.toml uv.lock README.md CHANGELOG.md ./
COPY src ./src
RUN uv sync --frozen --no-dev --extra webapi

# ── Stage 3: runtime ──────────────────────────────────────────────────────────
FROM python:3.12-slim AS runtime
# No pip in the runtime image. The base image installs it, but nothing here runs it:
# the app runs from the venv uv built above, which has none. The last vulnerability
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
RUN useradd --create-home --uid 1000 appuser
WORKDIR /app
COPY --from=pybuild --chown=appuser:appuser /app /app
# The built SPA goes where SPA_DIST_DIR points; Flask serves it for non-/api routes.
COPY --from=frontend --chown=appuser:appuser /fe/dist /app/frontend/dist

# Cloud Run injects PORT (default 8080). One gunicorn worker keeps the per-process
# flask-caching SimpleCache coherent within an instance (Cloud Run scales by
# ADDING instances, which converge via the cache TTL); threads serve the
# concurrent I/O-bound BigQuery reads. All overridable at deploy time.
ENV PATH="/app/.venv/bin:$PATH" \
    PORT=8080 \
    WEB_CONCURRENCY=1 \
    GUNICORN_THREADS=8 \
    SPA_DIST_DIR=/app/frontend/dist
USER appuser
EXPOSE 8080

# Importing webapi.app:app binds flask-caching to the env settings + serves the
# SPA dir (no BigQuery I/O at import → fast cold start). Shell form so $PORT etc.
# expand; exec makes gunicorn PID 1 for correct SIGTERM on Cloud Run scale-down.
CMD exec gunicorn --bind ":$PORT" --workers "$WEB_CONCURRENCY" --threads "$GUNICORN_THREADS" \
    --timeout 120 --graceful-timeout 30 --access-logfile - --error-logfile - \
    embrapa_dashboard.webapi.app:app
