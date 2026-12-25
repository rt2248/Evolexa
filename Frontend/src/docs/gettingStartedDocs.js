/**
 * Getting Started — Core Product Guide
 */

export const gettingStartedModule = {
  slug: "getting-started",
  title: "Getting Started",
  shortTitle: "Getting Started",
  description:
    "Set up your Evolexa account, build your career profile, track your first applications, and turn on analytics and advisory tools.",
  appRoute: "/dashboard",
  appLabel: "Open Dashboard",
  metadata: [
    { label: "Audience", value: "New users" },
    { label: "Core Workspace", value: "Dashboard, Search Jobs, Applications, Insights, Profile" },
  ],
  pages: [
    {
      slug: "",
      id: "getting-started-quickstart",
      navLabel: "Quick Start",
      title: "Getting Started with Evolexa",
      eyebrow: "Product Guide",
      summary:
        "Evolexa brings job discovery, application tracking, pipeline analytics, profile management, and career strategy into one connected workspace.",
      readingTime: "3 min read",
      keywords: [
        "getting started",
        "onboarding",
        "quick start",
        "signup",
        "login",
        "google oauth",
        "first application",
        "setup",
      ],
      blocks: [
        {
          type: "heading",
          level: 2,
          id: "create-account",
          text: "1. Create Your Account",
        },
        {
          type: "paragraph",
          text: "Sign up using your email and password or continue with Google OAuth. Passwords must be 8 to 128 characters long and include lowercase, uppercase, numeric, and special characters.",
        },
        {
          type: "heading",
          level: 2,
          id: "build-profile",
          text: "2. Complete Your Profile & Skills",
        },
        {
          type: "paragraph",
          text: "Visit Profile to add your headline, location, bio, skills, and work experience history. Evolexa uses these details across three places:",
        },
        {
          type: "list",
          style: "unordered",
          items: [
            { lead: "Job Match Scoring:", text: "Calculates deterministic compatibility scores across discovered listings." },
            { lead: "Insights Skill Fit:", text: "Compares your declared skills against the roles you track." },
            { lead: "Career Strategist:", text: "Provides grounded advice only if you explicitly enable Data Access categories." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "upload-resume",
          text: "3. Upload Your Resume (Optional)",
        },
        {
          type: "paragraph",
          text: "Attach a PDF resume up to 5 MB from the Profile Overview tab. Evolexa validates file extension, MIME type, and PDF file signature before saving. You can preview, replace, or delete your resume at any time.",
        },
        {
          type: "heading",
          level: 2,
          id: "save-and-track",
          text: "4. Discover & Track Opportunities",
        },
        {
          type: "paragraph",
          text: "Open Search Jobs to browse listings, filter by role details, and inspect match breakdowns. Click Add to Tracker on any listing to save it into your pipeline as a Saved opportunity with its listing context linked automatically.",
        },
        {
          type: "heading",
          level: 2,
          id: "manage-pipeline",
          text: "5. Move Applications Through the Pipeline",
        },
        {
          type: "paragraph",
          text: "Use the Dashboard Kanban board to drag applications between stages (Saved, Applied, Online Assessment, Interview, Offer, Accepted, Rejected), or open Applications for a searchable list view. Every stage transition feeds your Insights metrics and follow-up radar.",
        },
        {
          type: "heading",
          level: 2,
          id: "workspace-map",
          text: "Workspace Overview",
        },
        {
          type: "kv",
          items: [
            { key: "Dashboard", value: "Kanban pipeline board, KPI strip, Next Best Action card, upcoming deadlines, and insights preview." },
            { key: "Search Jobs", value: "Discovery filters, detail panel, recommendation tiers, deterministic match scores, and Add to Tracker." },
            { key: "Applications", value: "Filterable list view with deep-link support, search by role or company, and stage filtering." },
            { key: "Insights", value: "Submission momentum, active vs. closed pipeline distribution, skill fit, and stale-application alerts." },
            { key: "Career Strategist", value: "Advisor Chat, Diagnosis Studio, planning workflows, persistent career goals, and opt-in Data Access." },
            { key: "Profile", value: "Completeness checklist, identity, skills, work history, PDF resume, theme preference, and security settings." },
          ],
        },
        {
          type: "callout",
          tone: "info",
          title: "Themes & Preferences",
          body: "Switch between Dark Obsidian Glass and Light Solar Frost at any time using the theme toggle in the header or inside Profile.",
        },
      ],
    },
  ],
};
