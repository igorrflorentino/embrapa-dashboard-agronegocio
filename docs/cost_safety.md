# Cost Safety — Budget Alerts and Quotas on GCP

Even running manually, **one misbehaving query** (a loop in a dashboard, a full-scan
without partition) can generate an unexpected bill
within hours. This document lists the 2 cost guardrails that need to be
configured **once** in the Cloud Console — they are not code.

---

## 0. Cost posture — scale to zero; only storage is billed when idle

This is an **experimental** project with no expectation of daily use, so the
architecture is **scale-to-zero / pay-per-use**: no component is billed by the hour
whether or not anyone uses it. What a month with no traffic still pays is **storage**,
in proportion to what is kept: the images in Artifact Registry (under US$ 1 a month
with the 20-image ceiling), the BigQuery tables (~21 GiB) and the bucket (~21 GiB,
both measured 2026-12-22), about US$ 2 a month in all (§4). Until v1.108.99 this
section promised "ZERO fixed cost"; the Artifact Registry storage in the last bullet
is what that missed. What scales to zero:

- **Cloud Run** runs at **min-instances = 0** (scales to zero) for BOTH the webapi
  Service and the ingestion Job — no warm/provisioned instances, no
  always-allocated CPU.
- **Auth = Cloud Run _direct_ IAP** (free), **NOT** an external HTTPS Load Balancer
  (an LB is a fixed ~US$18+/mo charge even idle). There is no load balancer.
- **BigQuery is on-demand** (per-query bytes, capped — see §2). **No** reserved
  slots / flat-rate capacity commitments, and **no BI Engine reservation** (BI
  Engine is reserved acceleration capacity billed by GB-hour even at zero traffic).
- Batch via **Cloud Run Jobs + Cloud Scheduler** (run-then-stop; pay-per-invocation).
  GCS lifecycle tiers/deletes cold objects; dev BQ datasets auto-expire (7 days).
- **Artifact Registry keeps only recent images** (since 2026-12-22). A cleanup rule
  keeps the 20 newest images of each package and deletes the rest (since 2026-12-23;
  the first rule kept 7 days of images plus the 10 newest, which a busy week took past
  100), and automatic vulnerability scanning is off. Before that, the two
  image repositories were the project's largest cost, US$ 20–78 a month between 2026-08
  and 2026-12: images were never deleted (~201 GB), and each pushed image, two per merge,
  paid US$ 0.26 for its scan. Turning scanning back on bills every pushed image again, so
  do it only on an explicit decision (operations runbook § [Artifact Registry
  spend](operations_runbook.md#artifact-registry-spend--image-cleanup-and-vulnerability-scanning)).

> **Rule:** never add a fixed-cost component, one billed by the hour even at zero
> traffic (LB, min-instances>0, reserved BQ slots, BI Engine, provisioned concurrency,
> static IP, Cloud NAT, always-on VM), without an explicit instruction. Fixed-cost
> infra is a *future* concern. Storage cannot be avoided, so keep it bounded: the
> image cleanup rule, the dev datasets' 7-day expiry, the bucket's lifecycle tiers.

---

## 1. Monthly budget with alerts (3 minutes)

1. **Cloud Console → Billing → Budgets & alerts**
2. **Create budget**:
   - Name: `embrapa-produtos-agricolas-monthly`
   - Projects: select `embrapa-dashboard-commodities`
   - Services: leave blank (covers everything in the project)
3. **Budget amount**:
   - Type: **Specified amount**
   - Target amount: **R$ 100/month** (suggested for academic use — the real
     pipeline costs cents per run; the headroom is protection against a bug)
4. **Threshold rules** (automatic emails):
   - **50%** of budget — initial alert
   - **90%** — serious concern
   - **100%** — turn off the terminal and investigate
5. **Notifications**:
   - Check **Email alerts to billing admins and users**
   - (Optional) Connect a Pub/Sub topic + Cloud Function if you want an
     **automatic kill-switch** that disables billing when it exceeds
     100% — overkill for the academic case.

> Budget alerts are **warnings**, not blocks. For a hard limit, see §2.

---

## 2. Custom quota: hard cap on BigQuery bytes (5 minutes)

BigQuery runs **on-demand** (you pay per query byte scanned), so a single query —
a custom Looker query, a new join, an accidental full scan — can read several GB.
Set a daily ceiling. (The webapi serving path is also capped per-query via
`BQ_MAX_BYTES_BILLED`.)

1. **Cloud Console → IAM & Admin → Quotas & System Limits**
2. Filter by: `bigquery.googleapis.com` + `Query usage per day per user`
3. **Edit quota**:
   - Set to: **100 GB / day** (suggested — a full Silver+Gold build
     scans ~400 MB in the current state, so 100 GB covers ~250 builds/day)
4. **Submit**

When the limit is reached, BigQuery starts rejecting new queries until midnight
UTC with `quotaExceeded`. **No billing surprise.**

---

## 3. (Optional) Authorized View for external readers

If the dashboard is shared with third parties who should **not** incur
project costs:

1. Create a `gold_readonly` dataset in a separate project (`embrapa-readers`).
2. **Create authorized view** pointing to `gold.gold_pevs_production`.
3. Share that separate project with the readers.

The readers consume from their own project; yours stays isolated.

---

## 4. Quick check of current spend

```bash
gcloud billing accounts list
gcloud billing projects describe embrapa-dashboard-commodities
```

Both commands need the Cloud Billing API (`cloudbilling.googleapis.com`), which is
disabled on this project: on 2026-12-22 they failed with `SERVICE_DISABLED`. The
Console needs nothing: **Billing → Reports**, cost-by-SKU chart for the last 30 days.

**What to expect.** This section used to say the project stays under R$ 5 a month. It
did not: on 2026-12-22 the bill was about R$ 200 a month, almost all of it Artifact
Registry (§0). With the 20-image ceiling of 2026-12-23, Artifact Registry should cost
under US$ 1 a month and the rest of the project about US$ 1, mostly BigQuery storage and
the bucket. Queries stayed inside the free 1 TiB from 2026-10 to 2026-12; a month that passes
it pays US$ 6.25 per extra TiB. The breakdown is in the operations runbook,
§ [Artifact Registry spend](operations_runbook.md#artifact-registry-spend--image-cleanup-and-vulnerability-scanning)
and § [BigQuery spend](operations_runbook.md#bigquery-spend--embrapa-doctor--bq-spend).
