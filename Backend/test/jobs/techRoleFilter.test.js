const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { isTechRole } = require("../../src/services/jobs/ingestion/techRoleFilter");

describe("techRoleFilter", () => {
    it("accepts broader tech titles across engineering, cloud, data, security, QA, product, and design", () => {
        const accepted = [
            { title: "Senior Software Engineer" },
            { title: "Staff Frontend Developer" },
            { title: "Backend Engineer (Go)" },
            { title: "Full-Stack Developer" },
            { title: "iOS Engineer" },
            { title: "Software Engineering Intern" },
            { title: "DevOps Engineer" },
            { title: "Site Reliability Engineer" },
            { title: "Platform Engineer" },
            { title: "Cloud Architect" },
            { title: "Data Scientist" },
            { title: "Data Engineer" },
            { title: "Machine Learning Engineer" },
            { title: "AI Engineer" },
            { title: "Cybersecurity Engineer" },
            { title: "AppSec Engineer" },
            { title: "QA Automation Engineer" },
            { title: "SDET" },
            { title: "Technical Product Manager" },
            { title: "Product Designer" },
            { title: "UI/UX Designer" },
            { title: "Engineering Manager" },
            { title: "Member of Technical Staff" },
        ];

        for (const item of accepted) {
            assert.equal(isTechRole(item), true, `Expected tech role to pass: ${item.title}`);
        }
    });

    it("rejects non-tech roles even when they contain tech-adjacent words", () => {
        const rejected = [
            { title: "Technical Recruiter" },
            { title: "Staff Accountant" },
            { title: "Engineering Finance Manager" },
            { title: "Enterprise Account Executive" },
            { title: "Product Marketing Manager" },
            { title: "HR Business Partner" },
            { title: "People Operations Coordinator" },
            { title: "General Counsel" },
            { title: "Customer Success Manager" },
            { title: "Customer Support Specialist" },
            { title: "Executive Assistant" },
            { title: "Yoga Trainer" },
            { title: "Online English Teacher" },
        ];

        for (const item of rejected) {
            assert.equal(isTechRole(item), false, `Expected non-tech role to be filtered: ${item.title}`);
        }
    });

    it("uses department fallback cautiously for ambiguous titles", () => {
        assert.equal(isTechRole({ title: "Senior Associate", department: "Data Platform" }), true);
        assert.equal(isTechRole({ title: "Senior Associate", department: "People Operations" }), false);
        assert.equal(isTechRole({ title: "Coordinator", department: "Engineering Operations" }), false);
        assert.equal(isTechRole({ title: "" }), false);
    });
});
