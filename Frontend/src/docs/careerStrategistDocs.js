/**
 * Career Strategist — Product & Technical Documentation
 *
 * Declarative, zero-HTML content model covering capabilities, architecture,
 * consent & privacy, planning workflows, persistent goals, limitations,
 * and self-hosting database setup.
 */

export const careerStrategistModule = {
  slug: "career-strategist",
  title: "Career Strategist",
  shortTitle: "Career Strategist",
  description:
    "Conversational career guidance connected to your profile, saved jobs, matching intelligence, planning workflows, and persistent goals.",
  appRoute: "/career-strategist",
  appLabel: "Open Career Strategist",
  metadata: [
    { label: "Module", value: "Career Strategist" },
    { label: "AI Provider", value: "Groq API" },
    { label: "Database", value: "PostgreSQL 15+" },
    { label: "Default Access", value: "General advisory (opt-in data sharing)" },
  ],
  pages: [
    {
      slug: "",
      id: "career-strategist-overview",
      navLabel: "Overview",
      title: "Career Strategist",
      eyebrow: "Product Guide",
      summary:
        "An integrated career advisor combining conversational AI, opt-in access to your Evolexa career data, deterministic job matching, structured planning workflows, and persistent goal tracking.",
      readingTime: "3 min read",
      keywords: [
        "overview",
        "career strategist",
        "advisor chat",
        "diagnosis studio",
        "capabilities",
        "grounding",
        "goals",
        "workflows",
      ],
      blocks: [
        {
          type: "paragraph",
          text: "Career Strategist connects conversational guidance with your Evolexa workspace — including your career profile, skills, work history, saved jobs, and deterministic matching scores — while keeping you in control of what the assistant can read and what gets saved.",
        },
        {
          type: "callout",
          tone: "brand",
          title: "Private by Default",
          body: "All career-context permissions start disabled. Until you explicitly enable specific categories under Data Access, Career Strategist runs in general advisory mode without reading your profile, skills, experience, or saved jobs.",
        },
        {
          type: "heading",
          level: 2,
          id: "core-principles",
          text: "How It Operates",
        },
        {
          type: "list",
          style: "unordered",
          items: [
            { lead: "Opt-in context sharing:", text: "Choose independently which categories the assistant may read. Every category defaults to off." },
            { lead: "Read-only on core records:", text: "Chat responses cannot modify your profile, resume records, skills, or saved job entries." },
            { lead: "Grounded in existing scores:", text: "Uses Evolexa's deterministic matching, skill classification, and experience calculations rather than inventing separate scores." },
            { lead: "Confirmed goal saving:", text: "Suggested plans become persistent goals only after you explicitly confirm them." },
            { lead: "Clear grounding indicators:", text: "Live indicators show whether a reply used authorized account context or general advisory knowledge." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "capabilities",
          text: "Key Capabilities",
        },
        {
          type: "table",
          columns: [
            { key: "capability", label: "Capability" },
            { key: "description", label: "What It Provides" },
          ],
          rows: [
            { capability: "Advisor Chat", description: "Streaming career conversations with Markdown formatting and copyable code blocks." },
            { capability: "Data Access Controls", description: "Seven independent permission toggles persisted per account." },
            { capability: "Grounding Transparency", description: "Per-turn indicators distinguishing grounded guidance from general advice." },
            { capability: "Conversation Navigation", description: "Title-based sidebar search and automatic first-prompt conversation titles." },
            { capability: "Strategy Workflows", description: "Guided planners for career transitions, interview prep, skill roadmaps, and job applications." },
            { capability: "Career Overview", description: "Aggregated active and completed goals, milestone progress, upcoming/overdue items, and priorities." },
            { capability: "Goals & Milestones", description: "Persistent career objectives with inline editing, progress tracking, and ownership protection." },
            { capability: "Open Thread Continuity", description: "Jump directly between goals, workflows, Career Overview, and linked conversations." },
            { capability: "Theme & Mobile Support", description: "Responsive desktop and mobile layouts supporting both Dark Obsidian Glass and Light Solar Frost themes." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "workspace-sections",
          text: "Inside the Workspace",
        },
        {
          type: "kv",
          items: [
            { key: "Advisor Chat", value: "Primary conversational workspace with streaming replies, Markdown rendering, sidebar search, and linked-goal indicators." },
            { key: "Diagnosis Studio", value: "One-shot structured career assessment covering summary, recommendations, skill gaps, pipeline diagnostics, and evidence grounding." },
            { key: "Overview", value: "Snapshot of active and completed goals, upcoming and overdue milestones, skill priorities, and interview-prep context." },
            { key: "Workflows", value: "Structured planning flows for career transitions, interviews, skill development, and application strategy." },
            { key: "Goals", value: "Checklist-driven management for confirmed career objectives, progress tracking, inline edits, and deletion confirmation." },
            { key: "Data Access", value: "Control panel for enabling or revoking each of the seven career-context permissions independently." },
          ],
        },
      ],
    },
    {
      slug: "diagnosis-studio",
      id: "career-strategist-diagnosis-studio",
      navLabel: "Diagnosis Studio",
      title: "Diagnosis Studio",
      eyebrow: "Structured Assessment",
      summary:
        "Run a structured, evidence-checked assessment of your tracked pipeline and skills — complementing open-ended Advisor Chat conversations.",
      readingTime: "3 min read",
      keywords: [
        "diagnosis studio",
        "assessment",
        "candidate summary",
        "strategic recommendations",
        "skill gap",
        "pipeline diagnostics",
        "evidence grounding",
        "fallback",
      ],
      blocks: [
        {
          type: "heading",
          level: 2,
          id: "studio-vs-chat",
          text: "Diagnosis Studio vs. Advisor Chat",
        },
        {
          type: "table",
          columns: [
            { key: "mode", label: "Mode" },
            { key: "bestFor", label: "Best Used For" },
            { key: "output", label: "Output Format" },
          ],
          rows: [
            {
              mode: "Advisor Chat",
              bestFor: "Back-and-forth coaching, interview prep, workflows, and goal tracking.",
              output: "Streaming Markdown conversation with optional context grounding.",
            },
            {
              mode: "Diagnosis Studio",
              bestFor: "A single, structured health check across your tracked applications and skills.",
              output: "Five validated assessment panels derived from your pipeline.",
            },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "assessment-sections",
          text: "What Each Assessment Includes",
        },
        {
          type: "kv",
          items: [
            { key: "Candidate Summary", value: "Summarizes your career stage and overall pipeline health indicator." },
            { key: "Strategic Recommendations", value: "Prioritized, categorized action items aimed at improving conversion and positioning." },
            { key: "Skill Gap Analysis", value: "Separates verified skills already present in your profile from missing market skills detected across tracked roles." },
            { key: "Pipeline Diagnostics", value: "Highlights stage bottlenecks, pipeline health signals, and data limitations noted during analysis." },
            { key: "Evidence Grounding", value: "Shows validation audit status, verified candidate skills, telemetry summary, and correlation ID for traceability." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "controls-and-fallback",
          text: "Generation Controls & Fallback Notice",
        },
        {
          type: "list",
          style: "unordered",
          items: [
            { lead: "Cancel anytime:", text: "In-flight assessments can be cancelled immediately with Cancel Generation." },
            { lead: "Regenerate or reset:", text: "Clear the current snapshot with Reset or run a fresh analysis after updating your profile or pipeline." },
            { lead: "Fallback transparency:", text: "If the external AI provider is temporarily unavailable or validation triggers fallback mode, a banner clearly identifies why and which fallback path was used." },
          ],
        },
      ],
    },
    {
      slug: "architecture",
      id: "career-strategist-architecture",
      navLabel: "Architecture & Data Flow",
      title: "Architecture & Data Flow",
      eyebrow: "System Design",
      summary:
        "How each message flows through permission checks, deterministic Evolexa intelligence, context sanitization, Groq streaming, and PostgreSQL persistence.",
      readingTime: "4 min read",
      keywords: [
        "architecture",
        "request flow",
        "diagram",
        "jobMatchingEngine",
        "skillMatcher",
        "experienceCalculator",
        "CareerContextBuilder",
        "CareerContextSanitizer",
        "12288 bytes",
        "SSE",
        "Groq",
      ],
      blocks: [
        {
          type: "heading",
          level: 2,
          id: "request-lifecycle",
          text: "Request Lifecycle",
        },
        {
          type: "paragraph",
          text: "Every Career Strategist turn moves through authenticated request admission, lease-fenced dispatch, live permission resolution, optional deterministic context assembly, sanitization, and Server-Sent Events (SSE) streaming back to the workspace.",
        },
        {
          type: "diagram",
          caption: "Conceptual request flow from the workspace through permission checks, intelligence enrichment, sanitization, AI streaming, and persistence.",
        },
        {
          type: "heading",
          level: 2,
          id: "reused-intelligence",
          text: "Deterministic Intelligence Integration",
        },
        {
          type: "paragraph",
          text: "Instead of creating a separate AI scoring model, Career Strategist pulls directly from Evolexa's existing matching and calculation modules so recommendations stay consistent with the rest of the app.",
        },
        {
          type: "table",
          columns: [
            { key: "module", label: "Module", mono: true },
            { key: "exports", label: "Exports", mono: true },
            { key: "role", label: "Role in Grounded Advice" },
          ],
          rows: [
            {
              module: "jobMatchingEngine.js",
              exports: "scoreListing(), TIERS",
              role: "Deterministic opportunity scoring, tiering, and score breakdowns.",
            },
            {
              module: "skillMatcher.js",
              exports: "parseAndClassifyListing(), computeMatchFit()",
              role: "Matched, transferable, and missing skill classification plus seniority and title alignment.",
            },
            {
              module: "experienceCalculator.js",
              exports: "calculateYearsOfExperienceFromHistory()",
              role: "Consistent years-of-experience calculation from recorded work history.",
            },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "context-builder",
          text: "Context Assembly",
        },
        {
          type: "paragraph",
          text: "For each turn, the context builder gathers only the categories the user has enabled and degrades gracefully when individual sources are empty or temporarily unavailable.",
        },
        {
          type: "list",
          style: "unordered",
          items: [
            { text: "Validates identifiers strictly and applies default-deny authorization." },
            { text: "Skips database queries completely for categories that are disabled." },
            { text: "Uses explicit column allowlists so restricted fields never enter prompt assembly." },
            { text: "Enriches saved jobs with linked listing tags and deterministic match scores when authorized." },
            { text: "Prevents saved-opportunity signals from leaking through job_matching when saved_jobs is disabled." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "context-sanitizer",
          text: "Context Sanitization & Budget",
        },
        {
          type: "paragraph",
          text: "Before authorized context is sent to the AI provider, it passes through sanitization, prompt-boundary neutralization, and a strict byte cap.",
        },
        {
          type: "code",
          language: "text",
          filename: "Sanitization Pipeline",
          content: `Maximum serialized context budget : 12,288 UTF-8 bytes
Steps:
  1. Explicit field allowlisting (sensitive fields omitted at query level)
  2. PII removal (email addresses, account IDs, credential hashes)
  3. Role and title normalization
  4. Untrusted delimiter tag neutralization (prompt-injection boundary)
  5. Metadata prioritization when approaching the 12,288-byte limit`,
        },
        {
          type: "heading",
          level: 2,
          id: "skill-gap-and-grounding",
          text: "Skill-Gap Signals & Grounding Stream",
        },
        {
          type: "paragraph",
          text: "When authorized, responses can factor in matched skills, transferable skills, missing skills, seniority alignment, and title alignment. Grounding metadata is streamed live over SSE so the interface clearly indicates whether each category was populated, empty, unavailable, or not shared.",
        },
        {
          type: "callout",
          tone: "warning",
          title: "Grounding Captions After Reload",
          body: "Grounding indicators are streamed during the active session and are not stored on historical message rows. Earlier replies will not display their original grounding caption after refreshing the page.",
        },
      ],
    },
    {
      slug: "privacy-and-consent",
      id: "career-strategist-privacy",
      navLabel: "Consent, Privacy & Security",
      title: "Consent, Privacy & Security",
      eyebrow: "Privacy & Governance",
      summary:
        "Independent opt-in context permissions, per-turn enforcement, excluded sensitive fields, cross-user isolation, and account session protection.",
      readingTime: "4 min read",
      keywords: [
        "consent",
        "privacy",
        "security",
        "default deny",
        "permissions",
        "career_profile",
        "skills",
        "experience",
        "career_insights",
        "saved_jobs",
        "job_matching",
        "resume_metadata",
        "isolation",
        "prompt injection",
        "jwt",
      ],
      blocks: [
        {
          type: "heading",
          level: 2,
          id: "consent-categories",
          text: "Context Categories",
        },
        {
          type: "paragraph",
          text: "Permissions are stored per user in PostgreSQL. Every category is controlled independently, there is no blanket opt-in switch, and all seven start disabled.",
        },
        {
          type: "table",
          columns: [
            { key: "category", label: "Category", mono: true },
            { key: "default", label: "Default", mono: true },
            { key: "purpose", label: "Authorized Scope" },
          ],
          rows: [
            { category: "career_profile", default: "false", purpose: "Career profile summary and role-target information." },
            { category: "skills", default: "false", purpose: "User skills and related competency data." },
            { category: "experience", default: "false", purpose: "Professional work history and computed experience duration." },
            { category: "career_insights", default: "false", purpose: "Existing career intelligence and derived insights." },
            { category: "saved_jobs", default: "false", purpose: "Saved opportunities and linked listing metadata where available." },
            { category: "job_matching", default: "false", purpose: "Deterministic job-matching scores and alignment breakdowns." },
            { category: "resume_metadata", default: "false", purpose: "Limited resume metadata only (no automated document parsing)." },
          ],
        },
        {
          type: "code",
          language: "json",
          filename: "Default Permission State",
          content: `{
  "career_profile": false,
  "skills": false,
  "experience": false,
  "career_insights": false,
  "saved_jobs": false,
  "job_matching": false,
  "resume_metadata": false
}`,
        },
        {
          type: "heading",
          level: 2,
          id: "enforcement-and-revocation",
          text: "Enforcement & Revocation",
        },
        {
          type: "list",
          style: "unordered",
          items: [
            { lead: "Atomic updates:", text: "Permission toggles are authenticated and updated atomically per account." },
            { lead: "Fail-closed handling:", text: "If permissions cannot be resolved or are missing, access defaults to denied." },
            { lead: "Evaluated every turn:", text: "Permissions are checked live on each turn instead of relying on cached authorization." },
            { lead: "Immediate revocation:", text: "Turning off a category applies to all subsequent turns right away." },
            { lead: "Strict boundaries:", text: "No blanket permission, no automatic resume parsing, and no automatic memory extraction." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "grounding-states",
          text: "Grounding States",
        },
        {
          type: "table",
          columns: [
            { key: "state", label: "State" },
            { key: "meaning", label: "Meaning" },
          ],
          rows: [
            { state: "Authorized & populated", meaning: "Permission enabled and relevant account records were included for this turn." },
            { state: "Authorized & empty", meaning: "Permission enabled, but no records exist in that category yet." },
            { state: "Temporarily unavailable", meaning: "Data source could not be loaded for this turn; the reply continued safely." },
            { state: "Not shared", meaning: "Permission disabled; the source was not queried or included." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "identity-and-isolation",
          text: "Identity & Data Isolation",
        },
        {
          type: "paragraph",
          text: "Authenticated server identity is authoritative; client-supplied user identifiers or permission overrides are rejected. Users cannot read, update, delete, or link conversations or career goals belonging to another account.",
        },
        {
          type: "heading",
          level: 2,
          id: "excluded-fields",
          text: "Fields Never Shared with the AI Provider",
        },
        {
          type: "list",
          style: "unordered",
          items: [
            { text: "Private job notes and personal annotations." },
            { text: "External job links and application URLs." },
            { text: "Resume storage filenames and original uploaded filenames." },
            { text: "User email addresses and internal account identifiers." },
            { text: "Password hashes and authentication credentials." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "session-integrity",
          text: "Account Session Protection",
        },
        {
          type: "callout",
          tone: "success",
          title: "Separate Security Domains",
          body: "Upstream AI provider authentication errors are handled separately from Evolexa sign-in sessions. A missing or invalid provider key surfaces an AI service error without logging you out of your account.",
        },
      ],
    },
    {
      slug: "workflows-and-goals",
      id: "career-strategist-workflows",
      navLabel: "Workflows, Goals & Features",
      title: "Workflows, Goals & Features",
      eyebrow: "Product Features",
      summary:
        "Advisor Chat features, four structured career-planning workflows, persistent confirmed goals and milestones, Career Overview, and current limitations.",
      readingTime: "4 min read",
      keywords: [
        "workflows",
        "goals",
        "milestones",
        "career overview",
        "markdown",
        "auto titling",
        "sidebar search",
        "transition planner",
        "interview prep",
        "skill roadmap",
        "application strategy",
        "limitations",
      ],
      blocks: [
        {
          type: "heading",
          level: 2,
          id: "advisor-chat-features",
          text: "Advisor Chat Features",
        },
        {
          type: "kv",
          items: [
            { key: "Formatted Replies", value: "Clean Markdown rendering for headings, paragraphs, ordered and unordered lists, bold/italic text, inline code, and fenced code blocks with copy controls. Raw HTML is not rendered." },
            { key: "Automatic Titling", value: "Untitled conversations receive a provisional title generated from your first prompt (72-character target, 120-character maximum). Manual renames are never overwritten." },
            { key: "Conversation Search", value: "Search saved conversations by title directly from the sidebar." },
            { key: "Advisory Mode Indicator", value: "Displays when the assistant is replying without shared account data." },
            { key: "Streaming Safety", value: "Workflow actions show busy-state feedback and are paused during active response streaming to prevent conflicting requests." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "strategy-workflows",
          text: "Structured Strategy Workflows",
        },
        {
          type: "paragraph",
          text: "Workflows run on the same chat, streaming, consent, and context foundation as Advisor Chat. Duplicate active-plan protection prevents accidental duplicate plans, and proposed drafts remain clearly separated from confirmed objectives.",
        },
        {
          type: "table",
          columns: [
            { key: "workflow", label: "Workflow" },
            { key: "purpose", label: "What It Helps You Plan" },
          ],
          rows: [
            { workflow: "Career Transition Planner", purpose: "Explore target directions and structure a step-by-step role transition." },
            { workflow: "Interview Preparation", purpose: "Guided interview prep grounded in authorized role and skill context." },
            { workflow: "Personalized Skill Roadmap", purpose: "Targeted learning sequence based on identified skill gaps." },
            { workflow: "Job Application Strategy", purpose: "Positioning and approach planning for relevant saved opportunities." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "persistent-goals",
          text: "Career Goals & Milestones",
        },
        {
          type: "paragraph",
          text: "Goals and milestones persist independently of chat threads — deleting a conversation does not delete your saved career goals.",
        },
        {
          type: "list",
          style: "unordered",
          items: [
            { lead: "Explicit confirmation:", text: "Draft plans are never saved silently. A goal is only created after you explicitly confirm it." },
            { lead: "Full tracking:", text: "View active or completed goals, edit titles and details inline, check off milestones, track progress, and spot overdue items." },
            { lead: "Safe deletion:", text: "Removing a goal or conversation requires explicit confirmation." },
            { lead: "Data integrity:", text: "Milestone ownership is enforced at the database level and cascades cleanly if an account is deleted." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "career-overview",
          text: "Career Overview",
        },
        {
          type: "paragraph",
          text: "Career Overview summarizes active and completed goals, milestone progress, upcoming and overdue items, skill priorities, and interview-prep context — with direct Open Thread links back to related conversations.",
        },
        {
          type: "heading",
          level: 2,
          id: "limitations",
          text: "Current Limitations",
        },
        {
          type: "kv",
          items: [
            { key: "Resume Parsing", value: "Automated resume content parsing is not enabled; only limited resume metadata is supported." },
            { key: "Education & Job Preferences", value: "Not yet available until their underlying profile data sources are introduced." },
            { key: "Automatic Memory", value: "Disabled by default — the assistant does not silently extract long-term memories across chats." },
            { key: "Historical Grounding Captions", value: "Original grounding indicators are shown live during a session and are not persisted across page reloads." },
            { key: "Unlinked Manual Jobs", value: "Saved jobs added manually without a linked listing may lack tag enrichment." },
          ],
        },
      ],
    },
    {
      slug: "database-and-operations",
      id: "career-strategist-database",
      navLabel: "Database & Setup",
      title: "Database & Self-Hosting Setup",
      eyebrow: "Technical Reference",
      summary:
        "PostgreSQL tables, required schema initialization order, migration scripts, environment variables, and health-check endpoints.",
      readingTime: "3 min read",
      keywords: [
        "database",
        "postgresql",
        "migrations",
        "user.sql",
        "ai_context_consent",
        "ai_career_goals",
        "ai_career_goal_milestones",
        "db:migrate",
        "db:verify",
        "test:schema",
        "health/live",
        "health/ready",
        "DATABASE_URL",
        "JWT_SECRET",
        "GROQ_API_KEY",
      ],
      blocks: [
        {
          type: "heading",
          level: 2,
          id: "persistent-tables",
          text: "Database Tables",
        },
        {
          type: "table",
          columns: [
            { key: "table", label: "Table", mono: true },
            { key: "purpose", label: "Purpose" },
            { key: "schema", label: "Schema File", mono: true },
          ],
          rows: [
            {
              table: "ai_context_consent",
              purpose: "Independent per-user boolean permissions for all seven context categories.",
              schema: "ai_context_consent.sql",
            },
            {
              table: "ai_career_goals",
              purpose: "User-confirmed persistent career objectives (independent of conversation deletion).",
              schema: "ai_career_goals.sql",
            },
            {
              table: "ai_career_goal_milestones",
              purpose: "Goal-specific milestones with composite ownership foreign key and locked ordering.",
              schema: "ai_career_goals.sql",
            },
          ],
        },
        {
          type: "paragraph",
          text: "Rollback scripts accompany each AI schema file under Backend/src/models/schema/.",
        },
        {
          type: "heading",
          level: 2,
          id: "base-prerequisites",
          text: "Initialization Order",
        },
        {
          type: "callout",
          tone: "warning",
          title: "Apply Base Schemas First",
          body: "The migration runner does not initialize an empty database by itself. Apply the five base schemas in order first. Line 1 of user.sql contains CREATE DATABASE job_tracker; — run it separately or omit it when targeting an already-created database.",
        },
        {
          type: "code",
          language: "bash",
          filename: "Setup Commands",
          content: `# 1. Apply base schemas in order (omit CREATE DATABASE in user.sql if DB already exists)
#    1) Backend/src/models/schema/user.sql
#    2) Backend/src/models/schema/jobs.sql
#    3) Backend/src/models/schema/job_listing.sql
#    4) Backend/src/models/schema/add_to_tracker.sql
#    5) Backend/src/models/schema/resume.sql

# 2. Run ordered account & AI migrations
npm --prefix Backend run db:migrate

# 3. Verify schema assertions and conversation persistence
npm --prefix Backend run db:verify`,
        },
        {
          type: "heading",
          level: 2,
          id: "migration-sequence",
          text: "Migration Sequence",
        },
        {
          type: "list",
          style: "ordered",
          items: [
            { text: "account_security.sql" },
            { text: "profile.sql" },
            { text: "status_history.sql (legacy script; not fully idempotent on full reruns)" },
            { text: "ai_admission_and_dispatch.sql" },
            { text: "ai_conversations.sql" },
            { text: "ai_context_consent.sql" },
            { text: "ai_career_goals.sql" },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "compatibility",
          text: "Compatibility & Environment",
        },
        {
          type: "kv",
          items: [
            { key: "PostgreSQL", value: "Documented minimum PostgreSQL 15+; tested on PostgreSQL 18.4." },
            { key: "Required Env Vars", value: "DATABASE_URL, JWT_SECRET, and GROQ_API_KEY." },
            { key: "Health Endpoints", value: "/health/live (process liveness) and /health/ready (readiness check)." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "backend-scripts",
          text: "Backend Scripts",
        },
        {
          type: "table",
          columns: [
            { key: "command", label: "Command", mono: true },
            { key: "purpose", label: "Purpose" },
          ],
          rows: [
            { command: "npm test", purpose: "Runs the backend test suite." },
            { command: "npm run test:ai", purpose: "Runs AI-specific unit and integration tests." },
            { command: "npm run test:schema", purpose: "Runs database schema assertions." },
            { command: "npm run db:migrate", purpose: "Applies ordered account and AI migrations." },
            { command: "npm run db:verify", purpose: "Checks schema assertions and conversation persistence." },
          ],
        },
      ],
    },
  ],
};
