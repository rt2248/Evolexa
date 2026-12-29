const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
    stripHtml,
    sanitizeHttpUrl,
    inferWorkMode,
    inferJobType,
    inferExperienceLevel,
    normalizeCurrency,
    normalizeCompensation,
    extractTags,
    computeDedupHash,
    normalizeJobListing,
} = require("../../src/services/jobs/ingestion/normalizer");

describe("ingestion normalizer", () => {
    it("strips double-encoded HTML and preserves bullet items", () => {
        const raw = "&lt;div&gt;&lt;p&gt;Build APIs.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;5+ years React &amp; Node.js&lt;/li&gt;&lt;/ul&gt;&lt;/div&gt;";
        const cleaned = stripHtml(raw);
        assert.ok(cleaned.includes("Build APIs."));
        assert.ok(cleaned.includes("- 5+ years React & Node.js"));
        assert.ok(!cleaned.includes("<div"));
    });

    it("validates URLs strictly to http/https", () => {
        assert.equal(sanitizeHttpUrl("https://boards.greenhouse.io/stripe/jobs/123"), "https://boards.greenhouse.io/stripe/jobs/123");
        assert.equal(sanitizeHttpUrl("javascript:alert(1)"), null);
        assert.equal(sanitizeHttpUrl("not-a-url"), null);
    });

    it("infers workMode, jobType, and experienceLevel conservatively without inventing missing values", () => {
        assert.equal(inferWorkMode(null, "Remote - Global", "Software Engineer"), "remote");
        assert.equal(inferWorkMode(null, "Bengaluru (Hybrid)", "Backend Engineer"), "hybrid");
        assert.equal(inferWorkMode(null, "Mumbai, India", "Software Engineer"), null);

        assert.equal(inferJobType(null, "Software Engineering Intern"), "internship");
        assert.equal(inferJobType(null, "Frontend Contractor"), "contract");
        assert.equal(inferJobType(null, "Part-time QA Engineer"), "parttime");
        assert.equal(inferJobType(null, "Backend Engineer"), "fulltime");

        assert.equal(inferExperienceLevel(null, "Senior Backend Engineer"), "senior");
        assert.equal(inferExperienceLevel(null, "Junior Frontend Developer"), "entry");
        assert.equal(inferExperienceLevel(null, "Software Engineer"), null);
    });

    it("normalizes global currencies without blindly defaulting to INR", () => {
        assert.equal(normalizeCurrency("usd"), "USD");
        assert.equal(normalizeCurrency("€"), "EUR");
        assert.equal(normalizeCurrency(null), null);
        assert.equal(normalizeCurrency("INVALID"), null);

        const swapped = normalizeCompensation({
            min: 180000,
            max: 140000,
            period: "annual",
            currency: "usd",
        });
        assert.deepEqual(swapped, {
            compensationMin: 140000,
            compensationMax: 180000,
            compensationPeriod: "yearly",
            compensationCurrency: "USD",
        });

        const empty = normalizeCompensation({ min: null, max: 0, period: "yearly", currency: "INR" });
        assert.deepEqual(empty, {
            compensationMin: null,
            compensationMax: null,
            compensationPeriod: null,
            compensationCurrency: null,
        });
    });

    it("extracts canonical tags using skillMatcher vocabulary and respects the Go guard", () => {
        const tags = extractTags({
            explicitTags: ["ReactJS", "k8s"],
            title: "Backend Engineer",
            description: "We go fast every day. Experience with C++, Node.js, PostgreSQL, and CI/CD.",
            requirements: ["3+ years with TypeScript"],
        });

        assert.ok(tags.includes("react"));
        assert.ok(tags.includes("kubernetes"));
        assert.ok(tags.includes("c++"));
        assert.ok(tags.includes("node.js"));
        assert.ok(tags.includes("postgresql"));
        assert.ok(tags.includes("ci/cd"));
        assert.ok(tags.includes("typescript"));
        assert.ok(!tags.includes("go"), "English word 'go' must not trigger Golang tag");
    });

    it("produces identical dedupHash for equivalent company/title/location aliases", () => {
        const a = computeDedupHash({
            company: "Stripe, Inc.",
            title: "Senior Backend Engineer (Payments)",
            location: "Bangalore, Karnataka, India",
            workMode: "hybrid",
        });
        const b = computeDedupHash({
            company: "Stripe",
            title: "Senior Backend Engineer",
            location: "Bengaluru, India",
            workMode: "hybrid",
        });
        assert.equal(a, b);
    });

    it("normalizes a complete raw listing and rejects invalid payloads", () => {
        const valid = normalizeJobListing({
            source: "greenhouse",
            sourceKey: "stripe",
            externalId: 12345,
            title: "Senior Backend Engineer",
            company: "Stripe",
            location: "Dublin, Ireland (Remote)",
            department: "Engineering",
            compensation: { min: 110000, max: 145000, period: "yearly", currency: "EUR" },
            postedDate: "2026-12-20T10:30:00Z",
            description: "<ul><li>Build resilient distributed systems in Go programming and PostgreSQL</li></ul>",
            link: "https://boards.greenhouse.io/stripe/jobs/12345",
        });

        assert.equal(valid.valid, true);
        assert.equal(valid.listing.externalId, "12345");
        assert.equal(valid.listing.workMode, "remote");
        assert.equal(valid.listing.experienceLevel, "senior");
        assert.equal(valid.listing.compensationCurrency, "EUR");
        assert.equal(valid.listing.postedDate, "2026-12-20");
        assert.ok(valid.listing.tags.includes("go"));
        assert.ok(valid.listing.tags.includes("postgresql"));

        assert.deepEqual(normalizeJobListing({ source: "greenhouse", title: "SWE" }), {
            valid: false,
            reason: "missing_external_id",
        });
        assert.deepEqual(
            normalizeJobListing({
                source: "greenhouse",
                externalId: "1",
                title: "SWE",
                company: "Acme",
                link: "ftp://bad.example.com",
            }),
            { valid: false, reason: "invalid_link" }
        );
    });
});
