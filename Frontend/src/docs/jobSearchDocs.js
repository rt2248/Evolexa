/**
 * Job Search & Matching Engine — Core Product Guide
 */

export const jobSearchModule = {
  slug: "job-search",
  title: "Job Search & Matching",
  shortTitle: "Job Search",
  description:
    "Discover opportunities using structured filters, understand deterministic match scores and recommendation tiers, and save listings directly to your pipeline.",
  appRoute: "/jobsearch",
  appLabel: "Open Search Jobs",
  metadata: [
    { label: "Scoring Model", value: "Deterministic, rule-based (0–100)" },
    { label: "Dimensions", value: "Skills, Seniority, Title, Location" },
  ],
  pages: [
    {
      slug: "",
      id: "job-search-discovery",
      navLabel: "Discovery & Filters",
      title: "Job Search & Discovery",
      eyebrow: "Product Guide",
      summary:
        "Browse curated listings, narrow results with focused filters, inspect skill alignment before applying, and save opportunities directly into your tracker.",
      readingTime: "3 min read",
      keywords: [
        "job search",
        "filters",
        "work mode",
        "remote",
        "onsite",
        "hybrid",
        "job type",
        "experience level",
        "posted within",
        "add to tracker",
        "manual jobs",
      ],
      blocks: [
        {
          type: "heading",
          level: 2,
          id: "available-filters",
          text: "Available Filters",
        },
        {
          type: "table",
          columns: [
            { key: "filter", label: "Filter" },
            { key: "options", label: "Options" },
          ],
          rows: [
            { filter: "Keyword", options: "Matches job titles, companies, and listing tags." },
            { filter: "Location", options: "Searchable location selector with normalized metropolitan aliases." },
            { filter: "Work Mode", options: "Remote, Onsite, or Hybrid." },
            { filter: "Job Type", options: "Internship, Full-time, Part-time, Contract, or Freelance." },
            { filter: "Experience Level", options: "Entry, Mid, or Senior." },
            { filter: "Posted Within", options: "Any time, Past 24 hours, Past week, or Past month." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "saving-listings",
          text: "Adding a Listing to Your Tracker",
        },
        {
          type: "paragraph",
          text: "Clicking Add to Tracker creates a Saved entry in your application pipeline linked to the original listing. Linked entries preserve structured tags and requirements so matching insights and optional Career Strategist grounding stay accurate.",
        },
        {
          type: "callout",
          tone: "warning",
          title: "Linked Listings vs. Manual Entries",
          body: "Jobs added manually without a linked listing can still be tracked through every pipeline stage, but they may not include the same structured tag metadata and skill-fit breakdown as linked listings.",
        },
        {
          type: "heading",
          level: 2,
          id: "detail-panel",
          text: "Inspecting Listing Fit",
        },
        {
          type: "paragraph",
          text: "Select any listing to review its role details, compensation (when provided), location/work mode, experience expectations, and match-score badge alongside matched, transferable, and missing skills.",
        },
      ],
    },
    {
      slug: "matching-engine",
      id: "job-search-matching-engine",
      navLabel: "Match Scoring & Tiers",
      title: "Match Scoring & Tiers",
      eyebrow: "Matching Engine",
      summary:
        "How Evolexa computes repeatable, rule-based 0–100 compatibility scores from your profile without calling external AI services.",
      readingTime: "4 min read",
      keywords: [
        "matching engine",
        "score",
        "weights",
        "skills",
        "seniority",
        "title",
        "location",
        "transferable",
        "remote",
        "excellent",
        "good",
        "potential",
        "onboarding baseline",
      ],
      blocks: [
        {
          type: "heading",
          level: 2,
          id: "scoring-weights",
          text: "Scoring Dimensions (100 Points Total)",
        },
        {
          type: "paragraph",
          text: "Every listing is scored locally using pure, deterministic rules across four weighted dimensions. If either your profile or the listing lacks data for a dimension, the engine tracks evidence coverage explicitly instead of guessing.",
        },
        {
          type: "table",
          columns: [
            { key: "dimension", label: "Dimension" },
            { key: "weight", label: "Max Points", mono: true },
            { key: "how", label: "How It Is Evaluated" },
          ],
          rows: [
            {
              dimension: "Skills Compatibility",
              weight: "50",
              how: "Direct matches earn 1.0 credit. Eligible directional transferable skills earn 0.75 credit (non-stacking).",
            },
            {
              dimension: "Seniority Alignment",
              weight: "25",
              how: "Compares derived years of experience from your work history against the listing's seniority requirement.",
            },
            {
              dimension: "Title Alignment",
              weight: "20",
              how: "Canonical role matching awards 20 pts for a direct role match, 12 pts for an adjacent role, or 0 otherwise.",
            },
            {
              dimension: "Location Compatibility",
              weight: "5",
              how: "Matches normalized metropolitan areas (e.g., Bangalore/Bengaluru, SF/Bay Area). Excluded for Remote roles.",
            },
          ],
        },
        {
          type: "callout",
          tone: "info",
          title: "Remote Invariance",
          body: "Remote listings exclude the Location dimension from scoring so you are never penalized or boosted by city mismatches on remote-first roles.",
        },
        {
          type: "heading",
          level: 2,
          id: "transferable-skills",
          text: "Directional Transferable Skills (0.75 Credit)",
        },
        {
          type: "paragraph",
          text: "Some related skills partially satisfy listing requirements in one direction only. Reverse credit is intentionally not applied.",
        },
        {
          type: "table",
          columns: [
            { key: "candidate", label: "Your Skill", mono: true },
            { key: "satisfies", label: "Partially Satisfies", mono: true },
          ],
          rows: [
            { candidate: "typescript", satisfies: "javascript" },
            { candidate: "postgresql", satisfies: "sql" },
            { candidate: "mysql", satisfies: "sql" },
            { candidate: "next.js", satisfies: "react" },
            { candidate: "kubernetes", satisfies: "docker" },
            { candidate: "express", satisfies: "node.js" },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "seniority-matrix",
          text: "Seniority Compatibility Matrix",
        },
        {
          type: "paragraph",
          text: "Experience levels are derived from valid work history entries: Entry (< 2 years), Mid (2 to < 5 years), and Senior (5+ years).",
        },
        {
          type: "table",
          columns: [
            { key: "candidate", label: "Your Level" },
            { key: "entry", label: "Entry Listing", mono: true },
            { key: "mid", label: "Mid Listing", mono: true },
            { key: "senior", label: "Senior Listing", mono: true },
          ],
          rows: [
            { candidate: "Entry (< 2 yrs)", entry: "25 pts", mid: "10 pts", senior: "0 pts" },
            { candidate: "Mid (2–4.9 yrs)", entry: "15 pts", mid: "25 pts", senior: "15 pts" },
            { candidate: "Senior (5+ yrs)", entry: "10 pts", mid: "20 pts", senior: "25 pts" },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "title-normalization",
          text: "Canonical & Adjacent Role Matching",
        },
        {
          type: "paragraph",
          text: "Titles are normalized into canonical roles so distinct tracks — such as Data Scientist, Data Analyst, and Data Engineer — are not mistakenly treated as identical. Curated adjacent pairs (for example, Full Stack with Frontend/Backend, or DevOps with SRE/Cloud) earn 12 of 20 points.",
        },
        {
          type: "heading",
          level: 2,
          id: "recommendation-tiers",
          text: "Recommendation Tiers",
        },
        {
          type: "table",
          columns: [
            { key: "tier", label: "Tier", mono: true },
            { key: "meaning", label: "When It Applies" },
          ],
          rows: [
            { tier: "EXCELLENT", meaning: "Score ≥ 75 with strong fit (≥ 0.80) and high evidence coverage (≥ 0.70)." },
            { tier: "GOOD", meaning: "Score ≥ 50 with solid fit (≥ 0.65) and moderate coverage (≥ 0.50)." },
            { tier: "POTENTIAL", meaning: "Score ≥ 25 where alignment exists but gaps or lower coverage remain." },
            { tier: "POTENTIAL_PARTIAL_EVIDENCE", meaning: "Strong evaluated fit (≥ 0.60) on limited profile or listing data." },
            { tier: "ONBOARDING_BASELINE", meaning: "Profile has no scorable skills, experience, title, or location yet." },
            { tier: "EXCLUDED", meaning: "Below minimum score and fit thresholds." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "improving-accuracy",
          text: "Improving Match Accuracy",
        },
        {
          type: "list",
          style: "unordered",
          items: [
            { text: "Add core technical skills to your profile — skills account for half of the total score." },
            { text: "Include start and end dates on work history entries so seniority can be calculated accurately." },
            { text: "Set a clear headline matching your target track (e.g., Backend Engineer or Data Analyst)." },
            { text: "Add your primary city or metro area for non-remote roles." },
          ],
        },
      ],
    },
  ],
};
