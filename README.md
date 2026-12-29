<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://res.cloudinary.com/sfgdruev/image/upload/v1798212941/evolexa-wordmark-white.png" />
    <source media="(prefers-color-scheme: light)" srcset="https://res.cloudinary.com/sfgdruev/image/upload/v1798212940/evolexa-wordmark-black.png" />
    <img alt="Evolexa" src="https://res.cloudinary.com/sfgdruev/image/upload/v1798212941/evolexa-wordmark-white.png" width="320" />
  </picture>

  <p><strong>Intelligent career navigation, pipeline tracking, and job discovery in one workspace.</strong></p>
</div>

---

## Overview

**Evolexa** is a full-stack career strategist and job application tracker built with React, Vite, Express, and PostgreSQL. It replaces fragmented spreadsheets with a stage-enforced Kanban pipeline, automated job ingestion and matching, conversion analytics, resume management, and an evidence-grounded AI Career Strategist.

Both **Obsidian Dark** and **Solar Frost Light** themes are supported across the entire interface.

---

## Key Features

- **Dashboard & Application Pipeline** — Time-aware greeting, interactive 7-stage journey bar (`Saved`, `Applied`, `Online Assessment`, `Interview`, `Offer`, `Accepted`, `Rejected`), KPI strip, upcoming deadlines, next-best-action guidance, and drag-and-drop Kanban board.
- **Applications (`List` & `Board` views)** — Switch smoothly between a filterable application ledger and a full-height drag-and-drop Kanban board synced via URL (`?view=board`). Supports stage highlighting, optimistic status transitions, rollback on failure, and keyboard navigation (`←` / `→`).
- **Job Discovery & Matching** — Two-pane job browser featuring personalized **For You** recommendations (based on profile evidence coverage) alongside a searchable **Jobs** catalog ingested from multiple job sources and ATS providers (`Greenhouse`, `Lever`, `Ashby`, `Himalayas`, `Arbeitnow`, `Remotive`, and `Jooble`).
- **Insights & Analytics** — Submission velocity charts (`30d`, `90d`, `all`), pipeline conversion funnel, distribution breakdowns, skill-fit analysis, and stale application alerts.
- **AI Career Strategist** — Dedicated **Advisor Chat** and **Diagnosis Studio** backed by context consent controls, strategic workflows, goal/milestone tracking, and fallback notices.
- **Profile, Resume & Account Security** — Two-column Overview and Edit workspaces with live completeness tracking, avatar cropping and preview, PDF resume uploads, flexible custom profile links, granular public-profile visibility toggles, email/Google OAuth sign-in, token-versioned JWT sessions, and password management.
- **Built-in Documentation** — Searchable product and technical docs served directly at `/docs`.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 8, Tailwind CSS 3, React Router 6, React Hook Form, Recharts, GSAP, Oxlint |
| **Backend** | Node.js (CommonJS), Express 5, PostgreSQL (`pg`), Redis (`redis`, `rate-limit-redis`), JWT (`jsonwebtoken`), `bcryptjs`, `multer`, `express-rate-limit` |
| **Assets & Fonts** | Local typography (`Andika`, `Bricolage Grotesque`, `JetBrains Mono`, `Playfair Display`), custom SVG icon system, Cloudinary-hosted brand marks |

---

## Project Structure

```text
Evolexa/
├── Backend/
│   ├── src/
│   │   ├── configs/         # Database and service configuration
│   │   ├── controller/      # Auth, jobs, listings, profile, resume, insights, AI controllers
│   │   ├── models/          # SQL schemas, migrations, and data access models
│   │   ├── routes/          # Express route definitions
│   │   ├── scripts/         # Migration runner, job sync CLI, and test suites
│   │   ├── services/        # AI strategist, auth, cache, DB migrations, job ingestion
│   │   └── server.js        # Express app bootstrap and route mounting
│   └── test/                # Automated backend and AI test suites
├── Frontend/
│   ├── public/              # Static backdrop photography
│   ├── src/
│   │   ├── assets/          # Local fonts, icons, illustrations, ASSET_CATALOG.md
│   │   ├── components/      # Shared UI primitives and feature-scoped components
│   │   ├── context/         # Settings, toast, and tracking contexts
│   │   ├── docs/            # In-app documentation content
│   │   ├── hooks/           # Custom hooks for jobs, insights, listings, theme, AI chat
│   │   ├── pages/           # Landing, auth, docs, and dashboard route pages
│   │   ├── routes/          # Lazy-loaded routing and prefetching
│   │   └── utils/           # Formatting, cropping, completeness, API config helpers
│   └── index.html           # Entry document with theme-aware favicon
├── HARD_RULES.md            # UI/UX design governance principles
├── GEMINI.md                # Workspace instructions and conventions
└── package.json             # Root monorepo build/start scripts
```

---

## Getting Started

### Prerequisites

- **Node.js** (v18+ recommended)
- **PostgreSQL**
- **Redis** *(optional, for distributed rate limiting / caching)*

### 1. Clone the repository

```bash
git clone https://github.com/rt2248/Evolexa.git
cd Evolexa
```

### 2. Configure & start the Backend

```bash
cd Backend
npm install
```

Create a `Backend/.env` file with the variables you need:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string *(required)* |
| `JWT_SECRET` | Secret key for signing JWT tokens *(required)* |
| `PORT` | Backend server port |
| `FRONTEND_URL` | Allowed frontend origin for CORS and OAuth redirects |
| `NODE_ENV` | Runtime environment (`development` / `production`) |
| `AUTO_MIGRATE` | Automatically run schema migrations on server startup |
| `REDIS_URL` | Redis connection URL *(optional)* |
| `REDIS_KEY_PREFIX` | Optional Redis namespace prefix |
| `INSTANCE_ID` | Optional instance identifier for admission/lease control |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID *(optional)* |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret *(optional)* |
| `GOOGLE_REDIRECT_URI` | Google OAuth callback URL *(optional)* |
| `GROQ_API_KEY` | API key powering the AI Career Strategist *(optional)* |
| `HIMALAYAS_API_KEY` | Optional API key for the Himalayas job provider |
| `AVATAR_STORAGE_DIR` | Custom storage path for uploaded profile avatars *(optional)* |
| `RESUME_STORAGE_DIR` | Custom storage path for uploaded resumes *(optional)* |

Run database migrations, optionally seed job listings, and start the dev server:

```bash
npm run db:migrate
npm run sync:jobs    # optional: run job ingestion sync
npm run dev
```

### 3. Configure & start the Frontend

In a new terminal:

```bash
cd Frontend
npm install
```

*(Optional)* Create `Frontend/.env` if your backend runs on a separate origin:

```env
VITE_API_URL=http://localhost:5000
```

Start the Vite dev server:

```bash
npm run dev
```

---

## API Routes

All API routes are mounted under `/api`:

| Prefix | Domain |
| --- | --- |
| `/api/auth` | Signup, login, session check, Google OAuth, password updates |
| `/api/jobs` | Tracked applications CRUD and stage transitions |
| `/api/listings` | Indexed job catalog search, locations, tags, and recommendations |
| `/api/profile` | Authenticated profile, custom links, avatar upload/removal, public profile view |
| `/api/resume` | PDF resume upload, view, metadata, and deletion |
| `/api/insights` | Activity velocity, pipeline funnel, skill fit, and stale alerts |
| `/api/settings` | User workspace preferences |
| `/api/career-strategist` | Diagnosis assessments, `/conversations`, `/consent`, `/workflows`, and `/goals` |

---

## Scripts & Verification

### Backend (`Backend/`)

```bash
npm run dev           # Start with nodemon
npm start             # Start production server
npm run db:migrate    # Run tracked PostgreSQL schema migrations
npm run sync:jobs     # Sync job listings from configured providers
npm test              # Run backend test suites
npm run test:ai       # Run AI strategist test suites
npm run test:schema   # Verify AI admission schema suite
npm run db:verify     # Verify schema and conversation persistence
```

### Frontend (`Frontend/`)

```bash
npm run dev           # Start Vite dev server
npm run build         # Production build
npm run preview       # Preview production build
npm run lint          # Lint with Oxlint
```

---

## Design Governance

Frontend work in this repository follows the permanent UI/UX rules and asset registry documented in:

- [`HARD_RULES.md`](./HARD_RULES.md) — Typography, surface depth, spacing, contrast, and zero-emoji iconography standards
- [`GEMINI.md`](./GEMINI.md) — Workspace conventions and architecture notes
- [`Frontend/src/assets/ASSET_CATALOG.md`](./Frontend/src/assets/ASSET_CATALOG.md) — Verified icons, brand marks, illustrations, and fonts
