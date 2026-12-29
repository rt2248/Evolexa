const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { deduplicateBatch } = require("../../src/services/jobs/ingestion/deduplicator");

describe("ingestion deduplicator", () => {
    it("prefers direct ATS source over aggregator copy while backfilling missing salary and tags", () => {
        const joobleCopy = {
            source: "jooble",
            externalId: "j-99",
            title: "Senior Platform Engineer",
            company: "Acme Corp",
            location: "Remote",
            workMode: "remote",
            experienceLevel: "senior",
            compensationMin: 150000,
            compensationMax: 180000,
            compensationPeriod: "yearly",
            compensationCurrency: "USD",
            description: "Longer aggregator description with full details about Kubernetes cluster ops.",
            requirements: ["5+ years Kubernetes"],
            tags: ["kubernetes", "aws"],
            link: "https://jooble.org/redirect/99",
            dedupHash: "same-hash",
            postedDate: "2026-12-28",
        };

        const greenhouseCopy = {
            source: "greenhouse",
            externalId: "gh-101",
            title: "Senior Platform Engineer",
            company: "Acme",
            location: "Remote",
            workMode: null,
            experienceLevel: null,
            compensationMin: null,
            compensationMax: null,
            compensationPeriod: null,
            compensationCurrency: null,
            description: "Short ATS blurb.",
            requirements: [],
            tags: ["docker"],
            link: "https://boards.greenhouse.io/acme/jobs/101",
            dedupHash: "same-hash",
            postedDate: "2026-12-27",
        };

        const { unique, duplicatesRemoved } = deduplicateBatch([joobleCopy, greenhouseCopy]);

        assert.equal(duplicatesRemoved, 1);
        assert.equal(unique.length, 1);
        assert.equal(unique[0].source, "greenhouse");
        assert.equal(unique[0].link, "https://boards.greenhouse.io/acme/jobs/101");
        assert.equal(unique[0].compensationMin, 150000);
        assert.equal(unique[0].compensationCurrency, "USD");
        assert.equal(unique[0].workMode, "remote");
        assert.equal(unique[0].experienceLevel, "senior");
        assert.deepEqual(unique[0].tags.sort(), ["aws", "docker", "kubernetes"]);
    });

    it("deduplicates exact (source, externalId) duplicates", () => {
        const item = {
            source: "lever",
            externalId: "lev-1",
            title: "Backend Engineer",
            company: "Beta",
            tags: ["node.js"],
            dedupHash: "h1",
            compensationMin: null,
            compensationMax: null,
        };
        const { unique, duplicatesRemoved } = deduplicateBatch([item, { ...item, tags: ["redis"] }]);
        assert.equal(duplicatesRemoved, 1);
        assert.equal(unique.length, 1);
        assert.deepEqual(unique[0].tags.sort(), ["node.js", "redis"]);
    });
});
