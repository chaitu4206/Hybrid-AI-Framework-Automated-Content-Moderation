# Hybrid AI Framework for Automated Content Moderation

A report-driven, human-in-the-loop content moderation platform combining **five fine-tuned BERT text classifiers**, a **Random Forest severity scoring model**, a **rule-based Decision Engine**, **PostgreSQL persistence**, **audit logging**, **controlled model retraining**, and an enterprise **React + TypeScript + Tailwind** moderator dashboard.

> **Important Scope Note:** This is a **report-driven** moderation system supporting reported posts and comments from **X (Twitter)** and **YouTube**. It does not connect to or scrape live X or YouTube accounts.

---

## 1. Integrated AI & Hybrid Architecture

1. **Five Specialized BERT Classifiers** (`ml/classifiers/`):
   - **Toxicity Detection** (`BERT-Toxic-Content-Moderation`): Multi-label (`toxic`, `severe_toxic`, `obscene`, `threat`, `insult`, `identity_hate`) with tuned per-label thresholds (`best_thresholds.npy`).
   - **Hate Speech Detection** (`Hate-Speech-Detection`): 3-class (`HATE_SPEECH`, `OFFENSIVE_LANGUAGE`, `NEITHER`).
   - **Spam Detection** (`Spam-Detection`): 2-class (`HAM`, `SPAM`).
   - **Sensitive Content Detection** (`Sensitive-Content-Detection`): 2-class (`NOT_SENSITIVE`, `SENSITIVE`).
   - **Violence-Related Content Detection** (`Violence-Detection`): 2-class (`NOT_VIOLENCE`, `VIOLENCE`).
2. **Random Forest Severity Scoring** (`ml/severity/`):
   - Estimates `Low`, `Medium`, or `High` severity using classifier probabilities, violation count, cross-classifier disagreement, and contextual report signals (`report_count_log`, `reporter_credibility`, `repeated_reporting_pattern`).
   - Enforces a strict non-evidentiary guardrail: reporter frequency or credibility alone never escalates clean content above `Low`.
3. **Rule-Based Decision Engine** (`ml/decision_engine/`):
   - Combines classifier outputs, confidence scores, disagreement, contextual discussion signals, and RF severity to produce `ALLOW`, `WARN`, `REMOVE`, or `ESCALATE` with human-readable rule explanations.
   - Never auto-removes on low-confidence predictions.
4. **Human-in-the-Loop, Auditing & Controlled Retraining**:
   - Escalated, severe, uncertain, and context-sensitive reports route to the Moderation Queue.
   - All lifecycle actions (report ingestion, predictions, severity, decisions, overrides, threshold updates, retraining, model promotions) write immutable records to `audit_logs`.
   - Only human-reviewed and validated `feedback_records` enter retraining snapshots, and candidate models must pass validation gates before promotion.

---

## 2. Project Structure

```text
Hybrid-AI-Content-Moderation/
├── backend/
│   ├── app/
│   │   ├── api/            # Auth, Reports, AI, Moderation, Analytics, Retraining routes
│   │   ├── core/           # Config & JWT/bcrypt security
│   │   ├── database/       # SQLAlchemy engine, sessions, seeding
│   │   ├── models/         # 10 normalized PostgreSQL tables
│   │   ├── schemas/        # Pydantic request/response contracts
│   │   ├── services/       # Report, ML orchestration, analytics, retraining services
│   │   ├── moderation/     # Human-in-the-loop queue & review/override logic
│   │   ├── auditing/       # Immutable audit event recorder
│   │   └── main.py
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── components/     # Badges, StatCard, ConfirmDialog
│       ├── layouts/        # Responsive SaaS sidebar & topbar
│       ├── pages/          # 10 pages (Login, Dashboard, Reports, Detail, AI, Queue, Analytics, Audit, Models, Settings)
│       ├── services/       # Typed REST client
│       └── hooks/          # Auth context
├── ml/
│   ├── preprocessing/      # Shared & per-model text cleaners
│   ├── classifiers/        # 5 BERT wrappers + HybridClassifierPipeline
│   ├── severity/           # RF training, evaluation, feature importance, scorer
│   ├── decision_engine/    # Configurable thresholds & rule engine
│   ├── evaluation/         # Real saved metrics & confusion matrices
│   ├── retraining/         # Dataset snapshots & gated candidate retraining
│   └── model_registry/     # Local BERT weights & configs
├── scripts/
│   ├── download_models.py  # Pull & SHA-256 verify all 5 BERT weights from GitHub LFS
│   └── seed_sample_reports.py
├── tests/                  # Classifier, severity, decision engine, API & workflow tests
├── docs/
├── .env.example
├── docker-compose.yml
└── README.md
```

---

## 3. Setup & Local Execution

### Option A: Docker Compose (Recommended for PostgreSQL + Full Stack)
```powershell
copy .env.example .env
python scripts/download_models.py
docker compose up --build
```
- Frontend: `http://localhost:5173`
- Backend API & Swagger Docs: `http://localhost:8000/docs`

### Option B: Run Locally (PostgreSQL + Backend + Frontend)
1. **Configure Environment**
   ```powershell
   copy .env.example .env
   # Update DATABASE_URL in .env to point to your PostgreSQL instance
   ```
2. **Download Trained BERT Weights** (pulls all 5 `model.safetensors` files and verifies SHA-256)
   ```powershell
   python scripts/download_models.py
   ```
3. **Train / Verify Random Forest Severity Model** (already generated in `ml/severity/artifacts/`)
   ```powershell
   python -m ml.severity.train_severity
   ```
4. **Install Backend Dependencies & Start FastAPI**
   ```powershell
   pip install -r backend/requirements.txt
   python scripts/seed_sample_reports.py
   uvicorn backend.app.main:app --reload --host 0.0.0.0 --port 8000
   ```
5. **Start React Frontend**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

### Default Local Demo Accounts
- **Reporter User:** `user` / `User@123` (submits reports and views their own outcomes)
- **Human Moderator:** `moderator` / `Moderator@123` (reviews AI-escalated reports & overrides)
- **Admin:** `admin` / `Admin@123` (full control including model promotion & policy thresholds)
- **Analyst:** `analyst` / `Analyst@123` (read-only analytics & auditing)

---

## 4. Running Tests

```powershell
# Backend + ML + Integration Tests
pytest -v

# Frontend Tests & Production Build
cd frontend
npm run test
npm run build
```
