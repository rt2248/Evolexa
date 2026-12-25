/**
 * Application Pipeline & Dashboard — Core Product Guide
 */

export const pipelineModule = {
  slug: "pipeline-and-dashboard",
  title: "Pipeline & Dashboard",
  shortTitle: "Pipeline",
  description:
    "Track every opportunity across seven pipeline stages, manage deadlines, review application history, and act on Dashboard priority signals.",
  appRoute: "/dashboard",
  appLabel: "Open Dashboard",
  metadata: [
    { label: "Views", value: "Kanban Board (Dashboard) & List View (Applications)" },
    { label: "Pipeline Stages", value: "7 stages" },
  ],
  pages: [
    {
      slug: "",
      id: "pipeline-stages-kanban",
      navLabel: "Stages & Applications",
      title: "Application Pipeline & Stages",
      eyebrow: "Product Guide",
      summary:
        "Every job in Evolexa moves through seven structured stages, giving you a clear Kanban workflow on the Dashboard and a filterable list inside Applications.",
      readingTime: "3 min read",
      keywords: [
        "pipeline",
        "kanban",
        "stages",
        "saved",
        "applied",
        "online assessment",
        "oa",
        "interview",
        "offer",
        "accepted",
        "rejected",
        "applications",
        "drag and drop",
        "status history",
      ],
      blocks: [
        {
          type: "heading",
          level: 2,
          id: "pipeline-stages",
          text: "The Seven Pipeline Stages",
        },
        {
          type: "table",
          columns: [
            { key: "stage", label: "Stage" },
            { key: "group", label: "Group" },
            { key: "meaning", label: "Typical Use" },
          ],
          rows: [
            { stage: "Saved", group: "Pre-submission", meaning: "Bookmarked roles you plan to evaluate or apply to later." },
            { stage: "Applied", group: "Active", meaning: "Submitted applications awaiting screening or response." },
            { stage: "Online Assessment", group: "Active", meaning: "Technical tests, coding challenges, or take-home tasks." },
            { stage: "Interview", group: "Active", meaning: "Recruiter calls, technical rounds, or hiring manager interviews." },
            { stage: "Offer", group: "Outcome", meaning: "Formal offer received and awaiting decision." },
            { stage: "Accepted", group: "Closed", meaning: "Accepted offer concluding the search for that role." },
            { stage: "Rejected", group: "Closed", meaning: "Application closed without an offer." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "moving-applications",
          text: "Updating Stages & Tracking History",
        },
        {
          type: "list",
          style: "unordered",
          items: [
            { lead: "Drag and drop:", text: "On the Dashboard Kanban board, drag any application card into a new column to update its stage immediately." },
            { lead: "Detail modal:", text: "Open any job from Dashboard or Applications to edit role details, deadlines, notes, links, or status." },
            { lead: "Stage transition history:", text: "Status updates record timestamps so inactivity alerts and analytics reflect actual stage movement." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "applications-list",
          text: "Applications List View",
        },
        {
          type: "paragraph",
          text: "Use Applications when you want a focused list instead of columns. Filter by role or company keyword and narrow by a single stage. Deep links such as /applications?job=<id> open the matching application detail modal automatically.",
        },
        {
          type: "heading",
          level: 2,
          id: "keyboard-navigation",
          text: "Board Keyboard Navigation",
        },
        {
          type: "paragraph",
          text: "When the Dashboard Kanban board region has focus, use Left and Right Arrow keys to scroll smoothly across stage columns. Respects your operating system's reduced-motion setting.",
        },
      ],
    },
    {
      slug: "dashboard-overview",
      id: "pipeline-dashboard-signals",
      navLabel: "Dashboard Signals",
      title: "Dashboard Signals & Priorities",
      eyebrow: "Workspace Guide",
      summary:
        "How the KPI strip, Next Best Action radar, Upcoming Deadlines, and Insights preview highlight what deserves your attention next.",
      readingTime: "3 min read",
      keywords: [
        "dashboard",
        "kpi",
        "next best action",
        "follow-up radar",
        "stale",
        "upcoming deadlines",
        "journey bar",
        "funnel",
      ],
      blocks: [
        {
          type: "heading",
          level: 2,
          id: "kpi-strip",
          text: "Metric Strip",
        },
        {
          type: "paragraph",
          text: "The top metric strip computes live counts and miniature visualizations directly from your tracked opportunities — including stage distribution across all seven stages, submitted ratio (everything beyond Saved), active pipeline count (Applied, Online Assessment, Interview), and offer/accepted yield.",
        },
        {
          type: "heading",
          level: 2,
          id: "next-best-action",
          text: "Next Best Action Priority Order",
        },
        {
          type: "paragraph",
          text: "The Next Best Action card surfaces a single focused recommendation based on live dates and stage timestamps:",
        },
        {
          type: "list",
          style: "ordered",
          items: [
            { lead: "Follow-Up Radar (highest priority):", text: "Highlights applications sitting in the same stage for 14+ days without movement, suggesting a check-in." },
            { lead: "Upcoming Deadlines:", text: "Flags the nearest upcoming deadline, distinguishing Due Today, Due Tomorrow, and days remaining." },
          ],
        },
        {
          type: "callout",
          tone: "info",
          title: "Quick Filtering & Jump",
          body: "Click any stage in the Pipeline Journey Bar to scroll the Kanban board directly to that column. Use the Dashboard search bar and job-type dropdown to filter cards on the board without leaving the view.",
        },
      ],
    },
  ],
};
