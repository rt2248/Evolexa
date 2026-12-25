import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  DOC_MODULES,
  findDocEntry,
  getAllDocPages,
  getDocPath,
  getPageHeadings,
  searchDocs,
} from "../src/docs/registry.js";

const EMOJI_PATTERN = /[\p{Extended_Pictographic}]/u;
const INTERNAL_NOISE_PATTERN = /\b(Phase\s+1\.\d+|CONDITIONAL\s+GO|U[1-7]\b|Antigravity|ChatGPT|port\s+5056|42P08|commit\s+plan)\b/i;

describe("Documentation Registry", () => {
  it("registers all 6 Core Product Guide modules with 14 unique chapters", () => {
    assert.equal(DOC_MODULES.length, 6, "Expected 6 registered documentation modules");

    const pages = getAllDocPages();
    assert.equal(pages.length, 14, "Expected 14 total documentation chapters");

    const ids = new Set();
    const paths = new Set();

    for (const entry of pages) {
      assert.ok(entry.page.id, "Every doc page must have an id");
      assert.ok(!ids.has(entry.page.id), `Duplicate page id: ${entry.page.id}`);
      ids.add(entry.page.id);

      assert.ok(!paths.has(entry.path), `Duplicate doc path: ${entry.path}`);
      paths.add(entry.path);
    }
  });

  it("maintains unique heading anchor ids on every page", () => {
    for (const entry of getAllDocPages()) {
      const headings = getPageHeadings(entry.page);
      assert.ok(headings.length > 0, `Page ${entry.path} should expose section headings`);

      const seen = new Set();
      for (const h of headings) {
        assert.ok(!seen.has(h.id), `Duplicate heading id "${h.id}" on ${entry.path}`);
        seen.add(h.id);
      }
    }
  });

  it("resolves overview, subpages, cross-module prev/next traversal, and missing routes", () => {
    const start = findDocEntry("getting-started", "");
    assert.ok(start);
    assert.equal(start.path, getDocPath("getting-started"));
    assert.equal(start.prev, null);
    assert.equal(start.next?.path, "/docs/job-search");

    const diagnosis = findDocEntry("career-strategist", "diagnosis-studio");
    assert.ok(diagnosis);
    assert.equal(diagnosis.prev?.path, "/docs/career-strategist");
    assert.equal(diagnosis.next?.path, "/docs/career-strategist/architecture");

    const last = findDocEntry("profile-and-security", "resume-and-security");
    assert.ok(last);
    assert.equal(last.prev?.path, "/docs/profile-and-security");
    assert.equal(last.next, null);

    assert.equal(findDocEntry("unknown-module", ""), null);
    assert.equal(findDocEntry("career-strategist", "does-not-exist"), null);
  });

  it("supports keyword search across all product guide modules", () => {
    const allResults = searchDocs("");
    assert.equal(allResults.length, getAllDocPages().length);

    assert.ok(searchDocs("transferable").some((r) => r.path === "/docs/job-search/matching-engine"));
    assert.ok(searchDocs("Online Assessment").some((r) => r.path === "/docs/pipeline-and-dashboard"));
    assert.ok(searchDocs("14 or more days").some((r) => r.path === "/docs/insights"));
    assert.ok(searchDocs("Diagnosis Studio").some((r) => r.path === "/docs/career-strategist/diagnosis-studio"));
    assert.ok(searchDocs("career_profile").some((r) => r.path === "/docs/career-strategist/privacy-and-consent"));
    assert.ok(searchDocs("user.sql").some((r) => r.path === "/docs/career-strategist/database-and-operations"));
    assert.ok(searchDocs("All-Star Profile").some((r) => r.path === "/docs/profile-and-security"));
    assert.ok(searchDocs("PDF signature").some((r) => r.path === "/docs/profile-and-security/resume-and-security"));

    assert.equal(searchDocs("xyznonexistenttoken999").length, 0);
  });

  it("contains zero emojis and no internal phase or release-tracking noise", () => {
    const serialized = JSON.stringify(DOC_MODULES);
    assert.equal(
      EMOJI_PATTERN.test(serialized),
      false,
      "Documentation content must strictly avoid emojis (Hard Rule 13)"
    );
    assert.equal(
      INTERNAL_NOISE_PATTERN.test(serialized),
      false,
      "User-facing documentation must not include internal phase numbers, milestones, or audit tracking labels"
    );
  });
});
