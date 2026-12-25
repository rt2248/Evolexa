/**
 * Insights & Analytics — Core Product Guide
 */

export const insightsModule = {
  slug: "insights",
  title: "Insights & Analytics",
  shortTitle: "Insights",
  description:
    "Read submission momentum, active versus closed stage distribution, skill-fit patterns, and stale-application alerts calculated from your tracked jobs.",
  appRoute: "/insights",
  appLabel: "Open Insights",
  metadata: [
    { label: "Time Ranges", value: "30 days, 90 days, All time" },
    { label: "Stale Threshold", value: "14 days without stage change" },
  ],
  pages: [
    {
      slug: "",
      id: "insights-overview",
      navLabel: "Metrics & Charts",
      title: "Insights & Analytics",
      eyebrow: "Product Guide",
      summary:
        "Insights turns your tracked applications and profile skills into live charts, pipeline snapshots, inactivity alerts, and rule-based takeaways.",
      readingTime: "3 min read",
      keywords: [
        "insights",
        "analytics",
        "submission activity",
        "pipeline distribution",
        "skill fit",
        "stale alerts",
        "30d",
        "90d",
        "all",
        "empty state",
        "recommendations",
      ],
      blocks: [
        {
          type: "heading",
          level: 2,
          id: "time-ranges",
          text: "Date Ranges & Caching",
        },
        {
          type: "paragraph",
          text: "Switch between 30-day (30d), 90-day (90d), and All-time (all) views. Analytics are fetched with per-user session isolation so switching accounts or signing out clears cached metrics immediately. Use the Refresh button in the header to pull updated figures after bulk changes.",
        },
        {
          type: "heading",
          level: 2,
          id: "charts",
          text: "Core Visualizations",
        },
        {
          type: "kv",
          items: [
            { key: "Metric Strip", value: "Headline counts for tracked opportunities, submitted applications, active pipeline (Applied, OA, Interview), pending offers, and yield." },
            { key: "Submission Activity", value: "Continuous daily time-series filling zero-submission dates so momentum trends and quiet periods stay visually honest." },
            { key: "Pipeline Distribution", value: "Splits your jobs into Active and Closed segments with per-stage counts. Selecting a stage highlights matching details." },
            { key: "Skill Fit Chart", value: "Compares skills listed in your profile against requirements extracted from your tracked opportunities to surface strengths and gaps." },
          ],
        },
        {
          type: "heading",
          level: 2,
          id: "stale-alerts",
          text: "Stale Application Alerts",
        },
        {
          type: "paragraph",
          text: "Applications with no stage transition for 14 or more days appear in Stale Alerts so you can prioritize follow-ups or archive stale leads.",
        },
        {
          type: "callout",
          tone: "warning",
          title: "How Inactivity Is Measured",
          body: "Inactivity is calculated from your most recent stage transition timestamp in Evolexa. It indicates lack of recorded stage movement, not verified employer response time.",
        },
        {
          type: "heading",
          level: 2,
          id: "rule-based-insights",
          text: "Rule-Based Insights & Empty States",
        },
        {
          type: "paragraph",
          text: "Alongside charts, Insights generates deterministic observations based on your pipeline counts and skill overlap. Empty charts appear intentionally when no qualifying records exist yet — add skills to your profile or save/advance linked jobs to populate them.",
        },
      ],
    },
  ],
};
