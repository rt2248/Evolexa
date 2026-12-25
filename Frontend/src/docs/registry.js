import { gettingStartedModule } from "./gettingStartedDocs.js";
import { jobSearchModule } from "./jobSearchDocs.js";
import { pipelineModule } from "./pipelineDocs.js";
import { insightsModule } from "./insightsDocs.js";
import { careerStrategistModule } from "./careerStrategistDocs.js";
import { profileModule } from "./profileDocs.js";

/**
 * Centralized Documentation Registry.
 * Add new documentation modules to DOC_MODULES to expose them automatically
 * in the Docs index, sidebar navigation, search, and prev/next traversal.
 */
export const DOC_MODULES = [
  gettingStartedModule,
  jobSearchModule,
  pipelineModule,
  insightsModule,
  careerStrategistModule,
  profileModule,
];

/**
 * Builds the canonical URL path for a documentation page.
 */
export function getDocPath(moduleSlug, pageSlug = "") {
  if (!moduleSlug) return "/docs";
  if (!pageSlug) return `/docs/${moduleSlug}`;
  return `/docs/${moduleSlug}/${pageSlug}`;
}

/**
 * Flattened ordered list of every page across all registered modules.
 */
export function getAllDocPages() {
  return DOC_MODULES.flatMap((mod) =>
    mod.pages.map((page) => ({
      module: mod,
      page,
      path: getDocPath(mod.slug, page.slug),
    }))
  );
}

/**
 * Resolves a module and page from route parameters.
 * Returns null if no matching documentation page exists.
 */
export function findDocEntry(moduleSlug, pageSlug = "") {
  const mod = DOC_MODULES.find((m) => m.slug === moduleSlug);
  if (!mod) return null;

  const page = mod.pages.find((p) => p.slug === (pageSlug || ""));
  if (!page) return null;

  const all = getAllDocPages();
  const currentPath = getDocPath(mod.slug, page.slug);
  const index = all.findIndex((entry) => entry.path === currentPath);

  return {
    module: mod,
    page,
    path: currentPath,
    prev: index > 0 ? all[index - 1] : null,
    next: index >= 0 && index < all.length - 1 ? all[index + 1] : null,
  };
}

/**
 * Extracts level-2 headings from a page for the "On this page" outline.
 */
export function getPageHeadings(page) {
  if (!page?.blocks) return [];
  return page.blocks
    .filter((block) => block.type === "heading" && block.id && block.text)
    .map((block) => ({
      id: block.id,
      text: block.text,
      level: block.level || 2,
    }));
}

function collectBlockText(block) {
  if (!block) return "";
  switch (block.type) {
    case "paragraph":
    case "heading":
      return block.text || "";
    case "callout":
      return `${block.title || ""} ${block.body || ""}`;
    case "code":
      return `${block.filename || ""} ${block.content || ""}`;
    case "list":
      return (block.items || [])
        .map((item) => (typeof item === "string" ? item : `${item.lead || ""} ${item.text || ""}`))
        .join(" ");
    case "table":
      return (block.rows || [])
        .map((row) => Object.values(row).join(" "))
        .join(" ");
    case "kv":
      return (block.items || []).map((item) => `${item.key} ${item.value}`).join(" ");
    case "metrics":
      return (block.items || []).map((item) => `${item.value} ${item.label}`).join(" ");
    case "timeline":
      return (block.items || [])
        .map((item) => `${item.tag} ${item.title} ${item.summary} ${item.metrics || ""}`)
        .join(" ");
    default:
      return "";
  }
}

/**
 * Lightweight client-side documentation search across pages, sections, and content.
 */
export function searchDocs(query) {
  const normalized = (query || "").trim().toLowerCase();
  const entries = getAllDocPages();

  if (!normalized) {
    return entries.map((entry) => ({
      moduleTitle: entry.module.title,
      title: entry.page.navLabel,
      pageTitle: entry.page.title,
      summary: entry.page.summary,
      path: entry.path,
      sectionId: "",
      matchedHeading: "",
    }));
  }

  const terms = normalized.split(/\s+/).filter(Boolean);
  const results = [];

  for (const entry of entries) {
    const pageMeta = [
      entry.module.title,
      entry.page.title,
      entry.page.navLabel,
      entry.page.summary,
      ...(entry.page.keywords || []),
    ]
      .join(" ")
      .toLowerCase();

    let bestHeading = null;
    let bodyText = pageMeta;

    for (const block of entry.page.blocks || []) {
      const text = collectBlockText(block);
      bodyText += ` ${text.toLowerCase()}`;
      if (!bestHeading && block.type === "heading" && block.text) {
        const lowerHeading = block.text.toLowerCase();
        if (terms.some((term) => lowerHeading.includes(term))) {
          bestHeading = { id: block.id, text: block.text };
        }
      }
    }

    const matchesAll = terms.every((term) => bodyText.includes(term));
    if (!matchesAll) continue;

    // Prioritize title/keyword matches ahead of body-only matches
    const titleLower = `${entry.page.title} ${entry.page.navLabel}`.toLowerCase();
    let score = 1;
    if (titleLower.includes(normalized)) score += 10;
    else if (terms.every((t) => titleLower.includes(t))) score += 6;
    if (bestHeading) score += 3;

    results.push({
      score,
      moduleTitle: entry.module.title,
      title: entry.page.navLabel,
      pageTitle: entry.page.title,
      summary: entry.page.summary,
      path: entry.path,
      sectionId: bestHeading?.id || "",
      matchedHeading: bestHeading?.text || "",
    });
  }

  return results
    .sort((a, b) => b.score - a.score)
    .map(({ score: _score, ...rest }) => rest);
}
