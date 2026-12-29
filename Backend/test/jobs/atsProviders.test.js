const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { fetchGreenhouseJobs } = require("../../src/services/jobs/ingestion/providers/greenhouse");
const { fetchLeverJobs } = require("../../src/services/jobs/ingestion/providers/lever");
const { fetchAshbyJobs } = require("../../src/services/jobs/ingestion/providers/ashby");
const { fetchJobsForSource } = require("../../src/services/jobs/ingestion/providers");

function mockFetch(payload, { ok = true, status = 200 } = {}) {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({ url, init });
        return {
            ok,
            status,
            json: async () => payload,
        };
    };
    return { fetchImpl, calls };
}

describe("ATS provider adapters", () => {
    it("parses Greenhouse jobs payload including departments and pay ranges", async () => {
        const mock = mockFetch({
            jobs: [
                {
                    id: 6231864004,
                    title: "Senior Backend Engineer",
                    absolute_url: "https://job-boards.greenhouse.io/vercel/jobs/6231864004",
                    updated_at: "2026-12-02T13:26:25-05:00",
                    location: { name: "Remote - Europe" },
                    departments: [{ name: "Engineering" }],
                    content: "&lt;p&gt;Build distributed systems&lt;/p&gt;",
                    pay_input_ranges: [
                        { min_cents: 12000000, max_cents: 16000000, currency_type: "EUR", interval: "yearly" },
                    ],
                },
            ],
        });

        const res = await fetchGreenhouseJobs(
            { sourceKey: "vercel", displayName: "Vercel" },
            { fetchImpl: mock.fetchImpl }
        );

        assert.equal(mock.calls[0].url, "https://boards-api.greenhouse.io/v1/boards/vercel/jobs?content=true");
        assert.equal(res.isFullSnapshot, true);
        assert.equal(res.rawListings.length, 1);
        assert.equal(res.rawListings[0].externalId, "6231864004");
        assert.equal(res.rawListings[0].company, "Vercel");
        assert.equal(res.rawListings[0].department, "Engineering");
        assert.deepEqual(res.rawListings[0].compensation, {
            min: 120000,
            max: 160000,
            currency: "EUR",
            period: "yearly",
        });
    });

    it("parses Lever postings payload including lists, EU host, and salaryRange", async () => {
        const mock = mockFetch([
            {
                id: "lev-abc-123",
                text: "Platform Engineer",
                hostedUrl: "https://jobs.lever.co/cred/lev-abc-123",
                applyUrl: "https://jobs.lever.co/cred/lev-abc-123/apply",
                createdAt: 1795675777902,
                workplaceType: "hybrid",
                categories: {
                    commitment: "Full time",
                    department: "Engineering",
                    team: "Infra",
                    location: "Bengaluru",
                },
                descriptionPlain: "Own Kubernetes infrastructure.",
                lists: [
                    { text: "Requirements", content: "<li>3+ years AWS</li><li>Terraform experience</li>" },
                ],
                salaryRange: { min: 3000000, max: 4500000, currency: "INR", interval: "per-year-salary" },
            },
        ]);

        const res = await fetchLeverJobs(
            { sourceKey: "cred", displayName: "CRED", region: "eu" },
            { fetchImpl: mock.fetchImpl }
        );

        assert.equal(mock.calls[0].url, "https://api.eu.lever.co/v0/postings/cred?mode=json");
        assert.equal(res.isFullSnapshot, true);
        assert.equal(res.rawListings[0].workMode, "hybrid");
        assert.equal(res.rawListings[0].department, "Engineering / Infra");
        assert.deepEqual(res.rawListings[0].requirements, ["3+ years AWS", "Terraform experience"]);
        assert.deepEqual(res.rawListings[0].compensation, {
            min: 3000000,
            max: 4500000,
            currency: "INR",
            period: "yearly",
        });
    });

    it("parses Ashby postings payload including compensation summaryComponents", async () => {
        const mock = mockFetch({
            jobs: [
                {
                    id: "ash-999",
                    title: "Staff Fullstack Engineer",
                    location: "Remote",
                    isRemote: true,
                    workplaceType: "Remote",
                    employmentType: "FullTime",
                    department: "Product",
                    team: "Engineering",
                    publishedAt: "2026-12-01T10:00:00.000Z",
                    jobUrl: "https://jobs.ashbyhq.com/linear/ash-999",
                    applyUrl: "https://jobs.ashbyhq.com/linear/ash-999/application",
                    descriptionPlain: "Build fast software.",
                    compensation: {
                        summaryComponents: [
                            { compensationType: "Equity", minValue: 0.1, maxValue: 0.2 },
                            {
                                compensationType: "Salary",
                                minValue: 190000,
                                maxValue: 240000,
                                currencyCode: "USD",
                                interval: "1_YEAR",
                            },
                        ],
                    },
                },
            ],
        });

        const res = await fetchAshbyJobs(
            { sourceKey: "linear", displayName: "Linear" },
            { fetchImpl: mock.fetchImpl }
        );

        assert.equal(
            mock.calls[0].url,
            "https://api.ashbyhq.com/posting-api/job-board/linear?includeCompensation=true"
        );
        assert.equal(res.isFullSnapshot, true);
        assert.equal(res.rawListings[0].jobType, "fulltime");
        assert.equal(res.rawListings[0].workMode, "remote");
        assert.deepEqual(res.rawListings[0].compensation, {
            min: 190000,
            max: 240000,
            currency: "USD",
            period: "yearly",
        });
    });

    it("surfaces HTTP failures and rejects unsupported providers", async () => {
        const failing = mockFetch({}, { ok: false, status: 404 });
        await assert.rejects(
            () => fetchGreenhouseJobs({ sourceKey: "missing" }, { fetchImpl: failing.fetchImpl }),
            /HTTP 404/
        );
        await assert.rejects(
            () => fetchJobsForSource({ provider: "unknown", sourceKey: "x" }),
            /Unsupported job source provider/
        );
    });
});
