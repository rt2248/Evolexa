/**
 * Verified Default ATS Source Registry
 *
 * Every slug below returned HTTP 200 with active job postings during live verification
 * on 2026-12-29. Seeded into `job_sources` with ON CONFLICT DO NOTHING so admins can
 * disable/rename/add rows directly in Postgres without code edits.
 */

const DEFAULT_JOB_SOURCES = Object.freeze([
    // Greenhouse — Global Tech
    { provider: "greenhouse", sourceKey: "stripe", displayName: "Stripe" },
    { provider: "greenhouse", sourceKey: "databricks", displayName: "Databricks" },
    { provider: "greenhouse", sourceKey: "cloudflare", displayName: "Cloudflare" },
    { provider: "greenhouse", sourceKey: "discord", displayName: "Discord" },
    { provider: "greenhouse", sourceKey: "figma", displayName: "Figma" },
    { provider: "greenhouse", sourceKey: "gitlab", displayName: "GitLab" },
    { provider: "greenhouse", sourceKey: "rubrik", displayName: "Rubrik" },
    { provider: "greenhouse", sourceKey: "mongodb", displayName: "MongoDB" },
    { provider: "greenhouse", sourceKey: "airbnb", displayName: "Airbnb" },
    { provider: "greenhouse", sourceKey: "dropbox", displayName: "Dropbox" },
    { provider: "greenhouse", sourceKey: "anthropic", displayName: "Anthropic" },
    { provider: "greenhouse", sourceKey: "scaleai", displayName: "Scale AI" },
    { provider: "greenhouse", sourceKey: "elastic", displayName: "Elastic" },
    { provider: "greenhouse", sourceKey: "brex", displayName: "Brex" },
    { provider: "greenhouse", sourceKey: "vercel", displayName: "Vercel" },
    { provider: "greenhouse", sourceKey: "twilio", displayName: "Twilio" },
    { provider: "greenhouse", sourceKey: "reddit", displayName: "Reddit" },
    { provider: "greenhouse", sourceKey: "coinbase", displayName: "Coinbase" },
    { provider: "greenhouse", sourceKey: "robinhood", displayName: "Robinhood" },
    { provider: "greenhouse", sourceKey: "airtable", displayName: "Airtable" },
    { provider: "greenhouse", sourceKey: "datadog", displayName: "Datadog" },
    { provider: "greenhouse", sourceKey: "duolingo", displayName: "Duolingo" },
    { provider: "greenhouse", sourceKey: "instacart", displayName: "Instacart" },
    { provider: "greenhouse", sourceKey: "pinterest", displayName: "Pinterest" },

    // Greenhouse — India Tech
    { provider: "greenhouse", sourceKey: "razorpaysoftwareprivatelimited", displayName: "Razorpay" },
    { provider: "greenhouse", sourceKey: "groww", displayName: "Groww" },

    // Lever — India & Global Tech
    { provider: "lever", sourceKey: "cred", displayName: "CRED" },
    { provider: "lever", sourceKey: "meesho", displayName: "Meesho" },
    { provider: "lever", sourceKey: "paytm", displayName: "Paytm" },
    { provider: "lever", sourceKey: "zeta", displayName: "Zeta" },
    { provider: "lever", sourceKey: "fampay", displayName: "FamPay" },
    { provider: "lever", sourceKey: "hevo", displayName: "Hevo Data" },
    { provider: "lever", sourceKey: "palantir", displayName: "Palantir" },
    { provider: "lever", sourceKey: "outreach", displayName: "Outreach" },

    // Ashby — Global Tech & AI
    { provider: "ashby", sourceKey: "linear", displayName: "Linear" },
    { provider: "ashby", sourceKey: "openai", displayName: "OpenAI" },
    { provider: "ashby", sourceKey: "supabase", displayName: "Supabase" },
    { provider: "ashby", sourceKey: "render", displayName: "Render" },
    { provider: "ashby", sourceKey: "ramp", displayName: "Ramp" },
    { provider: "ashby", sourceKey: "notion", displayName: "Notion" },
    { provider: "ashby", sourceKey: "perplexity", displayName: "Perplexity" },
    { provider: "ashby", sourceKey: "replit", displayName: "Replit" },
    { provider: "ashby", sourceKey: "cohere", displayName: "Cohere" },
    { provider: "ashby", sourceKey: "posthog", displayName: "PostHog" },
    { provider: "ashby", sourceKey: "resend", displayName: "Resend" },
    { provider: "ashby", sourceKey: "sentry", displayName: "Sentry" },
    { provider: "ashby", sourceKey: "modal", displayName: "Modal" },
    { provider: "ashby", sourceKey: "ashby", displayName: "Ashby" },

    // Free Remote & Global Tech Boards (Attribution required in UI)
    { provider: "himalayas", sourceKey: "global", displayName: "Himalayas" },
    { provider: "remotive", sourceKey: "software-dev", displayName: "Remotive (Software Dev)" },
    { provider: "arbeitnow", sourceKey: "global", displayName: "Arbeitnow" },

    // Optional Regional Aggregators (auto-skipped until country API key is configured)
    { provider: "jooble", sourceKey: "in", displayName: "Jooble (India)" },
    { provider: "jooble", sourceKey: "us", displayName: "Jooble (US)" },
    { provider: "jooble", sourceKey: "gb", displayName: "Jooble (UK)" },
]);

module.exports = {
    DEFAULT_JOB_SOURCES,
};
