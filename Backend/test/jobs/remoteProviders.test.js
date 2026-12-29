const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { fetchHimalayasJobs } = require("../../src/services/jobs/ingestion/providers/himalayas");
const { fetchRemotiveJobs, parseRemotiveSalary } = require("../../src/services/jobs/ingestion/providers/remotive");
const { fetchArbeitnowJobs } = require("../../src/services/jobs/ingestion/providers/arbeitnow");
const { expandLocationTerms, buildListingConditions } = require("../../src/models/files/listings.model");

function mockFetchSequence(pages) {
    const calls = [];
    let idx = 0;
    const fetchImpl = async (url, init) => {
        calls.push({ url, init });
        const payload = pages[Math.min(idx, pages.length - 1)];
        idx++;
        return {
            ok: true,
            status: 200,
            json: async () => payload,
        };
    };
    return { fetchImpl, calls };
}

describe("remote job board adapters & catalog filtering", () => {
    it("parses Himalayas jobs, preserves applicationLink and guid attribution, and passes optional Bearer key", async () => {
        const mock = mockFetchSequence([
            {
                jobs: [
                    {
                        guid: "https://himalayas.app/companies/lithic/jobs/swe",
                        title: "Senior Software Engineer",
                        companyName: "Lithic",
                        locationRestrictions: ["United States", "Netherlands"],
                        employmentType: "Full Time",
                        seniority: ["Senior"],
                        minSalary: 160000,
                        maxSalary: 200000,
                        currency: "USD",
                        pubDate: 1798528324,
                        applicationLink: "https://himalayas.app/companies/lithic/jobs/swe?utm_source=api",
                        parentCategories: ["Developer"],
                        categories: ["Backend", "Go"],
                        description: "<p>Build card issuing APIs.</p>",
                    },
                ],
            },
        ]);

        const res = await fetchHimalayasJobs(
            { sourceKey: "global" },
            { fetchImpl: mock.fetchImpl, apiKey: "test-key", limit: 50, maxPages: 2 }
        );

        assert.equal(mock.calls.length, 1);
        assert.equal(mock.calls[0].init.headers.Authorization, "Bearer test-key");
        assert.equal(res.isFullSnapshot, false);
        assert.equal(res.rawListings[0].link, "https://himalayas.app/companies/lithic/jobs/swe?utm_source=api");
        assert.equal(res.rawListings[0].sourceUrl, "https://himalayas.app/companies/lithic/jobs/swe");
        assert.equal(res.rawListings[0].workMode, "remote");
        assert.equal(res.rawListings[0].experienceLevel, "Senior");
        assert.deepEqual(res.rawListings[0].compensation, {
            min: 160000,
            max: 200000,
            currency: "USD",
            period: "yearly",
        });
    });

    it("parses Remotive jobs and free-form salary strings safely", async () => {
        assert.deepEqual(parseRemotiveSalary("$75k - $95k"), {
            min: 75000,
            max: 95000,
            currency: "USD",
            period: "yearly",
        });
        assert.deepEqual(parseRemotiveSalary("€60,000 - €80,000"), {
            min: 60000,
            max: 80000,
            currency: "EUR",
            period: "yearly",
        });
        assert.deepEqual(parseRemotiveSalary("₹12L - ₹18L"), {
            min: 1200000,
            max: 1800000,
            currency: "INR",
            period: "yearly",
        });
        assert.equal(parseRemotiveSalary("$45/hr"), null);

        const mock = mockFetchSequence([
            {
                jobs: [
                    {
                        id: 2091220,
                        url: "https://remotive.com/remote-jobs/software-dev/backend-2091220",
                        title: "Backend Engineer",
                        company_name: "YNAB",
                        category: "Software Development",
                        tags: ["node.js", "sql"],
                        job_type: "full_time",
                        publication_date: "2026-12-17T08:53:56",
                        candidate_required_location: "Worldwide",
                        salary: "$120k - $150k",
                        description: "<p>Remote role</p>",
                    },
                ],
            },
        ]);

        const res = await fetchRemotiveJobs({ sourceKey: "software-dev" }, { fetchImpl: mock.fetchImpl });
        assert.equal(mock.calls[0].url, "https://remotive.com/api/remote-jobs?category=software-dev");
        assert.equal(res.isFullSnapshot, false);
        assert.equal(res.rawListings[0].location, "Remote - Worldwide");
        assert.equal(res.rawListings[0].sourceUrl, "https://remotive.com/remote-jobs/software-dev/backend-2091220");
    });

    it("parses Arbeitnow jobs and stops when links.next is absent", async () => {
        const mock = mockFetchSequence([
            {
                data: [
                    {
                        slug: "backend-eng-berlin-1",
                        company_name: "Acme GmbH",
                        title: "Backend Engineer",
                        description: "<p>Kotlin & Postgres</p>",
                        remote: true,
                        url: "https://www.arbeitnow.com/jobs/acme/backend-eng-berlin-1",
                        tags: ["Kotlin"],
                        job_types: ["Full Time"],
                        location: "Berlin, Germany",
                        created_at: 1798526417,
                    },
                ],
                links: { next: null },
            },
        ]);

        const res = await fetchArbeitnowJobs({ sourceKey: "global" }, { fetchImpl: mock.fetchImpl, maxPages: 3 });
        assert.equal(mock.calls.length, 1);
        assert.equal(res.isFullSnapshot, false);
        assert.equal(res.rawListings[0].workMode, "remote");
        assert.equal(res.rawListings[0].location, "Berlin, Germany (Remote)");
        assert.equal(res.rawListings[0].sourceUrl, "https://www.arbeitnow.com/jobs/acme/backend-eng-berlin-1");
    });

    it("expands location aliases and builds ILIKE ANY filter clause cleanly", () => {
        const blrTerms = expandLocationTerms("Bangalore");
        assert.ok(blrTerms.includes("bangalore"));
        assert.ok(blrTerms.includes("bengaluru"));

        const { whereClause, values } = buildListingConditions({ location: "NYC" });
        assert.ok(whereClause.includes("jl.is_active = TRUE"));
        assert.ok(whereClause.includes("jl.location ILIKE ANY($1)"));
        assert.ok(values[0].includes("%new york%"));
        assert.ok(values[0].includes("%nyc%"));
    });
});
