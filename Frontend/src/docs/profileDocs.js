/**
 * Profile, Resume & Account Security — Core Product Guide
 */

export const profileModule = {
  slug: "profile-and-security",
  title: "Profile & Security",
  shortTitle: "Profile & Security",
  description:
    "Manage your career profile, completeness checklist, avatar, PDF resume, password policy, Google OAuth sign-in, and appearance preferences.",
  appRoute: "/profile",
  appLabel: "Open Profile",
  metadata: [
    { label: "Profile Tabs", value: "Overview, Edit Profile, Account & Security" },
    { label: "Resume Limit", value: "PDF only, max 5 MB" },
  ],
  pages: [
    {
      slug: "",
      id: "profile-completeness",
      navLabel: "Profile & Completeness",
      title: "Profile & Completeness",
      eyebrow: "Product Guide",
      summary:
        "Keep your identity, skills, work history, and links current to improve match accuracy, Insights skill fit, and optional Career Strategist grounding.",
      readingTime: "3 min read",
      keywords: [
        "profile",
        "completeness",
        "overview",
        "edit profile",
        "skills",
        "experience",
        "avatar",
        "crop",
        "social links",
        "all-star",
      ],
      blocks: [
        {
          type: "heading",
          level: 2,
          id: "profile-tabs",
          text: "Profile Sections",
        },
        {
          type: "kv",
          items: [
            { key: "Overview", value: "Displays your identity summary, completeness score, developer snapshot, opportunity preferences, and PDF resume section." },
            { key: "Edit Profile", value: "Update personal details, headline, bio, location, avatar (with interactive crop/zoom), skills, work experience, and social links. Warns if leaving with unsaved changes." },
            { key: "Account & Security", value: "Manage password updates, active session overview, sign-out controls, and Dark/Light/System theme preferences." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "completeness-categories",
          text: "How Profile Completeness Is Calculated",
        },
        {
          type: "paragraph",
          text: "Completeness is calculated strictly from nine verified fields. Missing fields are never marked complete automatically.",
        },
        {
          type: "table",
          columns: [
            { key: "category", label: "Category" },
            { key: "requirement", label: "What Counts as Complete" },
          ],
          rows: [
            { category: "Personal Information", requirement: "Both first and last name provided." },
            { category: "Professional Headline", requirement: "Current role or target title set." },
            { category: "Professional Summary / Bio", requirement: "Short career overview entered." },
            { category: "Location", requirement: "City, state, or primary timezone entered." },
            { category: "Profile Picture", requirement: "Avatar image uploaded." },
            { category: "Skills & Technologies", requirement: "At least one skill listed." },
            { category: "Work Experience", requirement: "At least one experience entry recorded." },
            { category: "Resume Document", requirement: "PDF resume attached." },
            { category: "Portfolio & Social Profiles", requirement: "GitHub, LinkedIn, Twitter, or portfolio URL added." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "completeness-tiers",
          text: "Completeness Labels",
        },
        {
          type: "table",
          columns: [
            { key: "score", label: "Score", mono: true },
            { key: "label", label: "Label" },
          ],
          rows: [
            { score: "90–100%", label: "All-Star Profile" },
            { score: "70–89%", label: "Strong Profile" },
            { score: "40–69%", label: "In Progress" },
            { score: "0–39%", label: "Getting Started" },
          ],
        },
      ],
    },
    {
      slug: "resume-and-security",
      id: "profile-resume-security",
      navLabel: "Resume & Account Security",
      title: "Resume & Account Security",
      eyebrow: "Security & Files",
      summary:
        "PDF resume upload validation, replacement and deletion behavior, password requirements, Google OAuth, rate limiting, and theme settings.",
      readingTime: "3 min read",
      keywords: [
        "resume",
        "pdf",
        "5mb",
        "password",
        "password policy",
        "change password",
        "google oauth",
        "rate limit",
        "theme",
        "session",
      ],
      blocks: [
        {
          type: "heading",
          level: 2,
          id: "resume-rules",
          text: "PDF Resume Uploads",
        },
        {
          type: "paragraph",
          text: "Upload your resume from the Overview tab on Profile. Each account stores one active resume at a time; uploading a new file cleanly replaces the previous one.",
        },
        {
          type: "list",
          style: "unordered",
          items: [
            { lead: "Format:", text: "PDF files only (.pdf extension and application/pdf MIME type)." },
            { lead: "Content verification:", text: "Server checks the file's actual %PDF- signature bytes to reject renamed non-PDF files." },
            { lead: "Size limit:", text: "Non-empty files up to 5 MB." },
            { lead: "Storage safety:", text: "Files are stored under randomized internal filenames. Original and storage filenames are never shared with AI providers." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "password-policy",
          text: "Password Policy",
        },
        {
          type: "paragraph",
          text: "Both account creation and password updates enforce the following server-side requirements:",
        },
        {
          type: "list",
          style: "unordered",
          items: [
            { text: "Between 8 and 128 characters long." },
            { text: "At least one lowercase letter (a–z)." },
            { text: "At least one uppercase letter (A–Z)." },
            { text: "At least one digit (0–9)." },
            { text: "At least one special character." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "auth-and-rate-limits",
          text: "Sign-In Methods & Protection",
        },
        {
          type: "kv",
          items: [
            { key: "Email & Password", value: "Authenticated with hashed passwords and signed session tokens." },
            { key: "Google OAuth 2.0", value: "Authorization-code flow supported from both Login and Sign Up screens." },
            { key: "Rate Limiting", value: "Sign-up, login, Google OAuth, and password-change routes are rate-limited (password changes are capped at 5 attempts per 15 minutes)." },
            { key: "Session Expiration", value: "Expired tokens redirect automatically back to sign-in while clearing temporary prompt state." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "theme-preferences",
          text: "Appearance & Themes",
        },
        {
          type: "paragraph",
          text: "Choose between Dark Obsidian Glass and Light Solar Frost. Your selection persists in browser storage and syncs instantly across all open views including Docs.",
        },
      ],
    },
  ],
};
