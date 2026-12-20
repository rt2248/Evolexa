export const DEFAULT_CONVERSATION_TITLE = "New Career Strategy Chat";
export const MAX_AUTO_CONVERSATION_TITLE_LENGTH = 72;
const BACKEND_MAX_TITLE_LENGTH = 120;

/**
 * Derive a concise, backend-compliant conversation title from the first user prompt.
 * Never returns an empty string; returns null if the input contains no usable text.
 */
export function deriveConversationTitleFromPrompt(
  prompt,
  maxLength = MAX_AUTO_CONVERSATION_TITLE_LENGTH
) {
  if (typeof prompt !== "string") return null;

  const limit = Math.max(12, Math.min(Number(maxLength) || MAX_AUTO_CONVERSATION_TITLE_LENGTH, BACKEND_MAX_TITLE_LENGTH));
  const normalized = prompt
    .replace(/\r?\n+/g, " ")
    .replace(/^#+\s+/, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) return null;
  if (normalized.length <= limit) return normalized;

  const sliceLimit = limit - 3;
  let cut = normalized.slice(0, sliceLimit);
  const lastSpace = cut.lastIndexOf(" ");
  if (lastSpace > Math.floor(sliceLimit * 0.5)) {
    cut = cut.slice(0, lastSpace);
  }
  cut = cut.replace(/[,.;:!?-]+$/, "").trim();
  if (!cut) {
    cut = normalized.slice(0, sliceLimit).trim();
  }
  return `${cut}...`;
}

/**
 * Parse a single line/segment into inline AST tokens without evaluating HTML.
 * Supports: `inline code`, **bold**, __bold__, *italic*, _italic_.
 */
export function parseInlineMarkdown(text) {
  if (typeof text !== "string" || text.length === 0) {
    return [];
  }

  const tokens = [];
  let cursor = 0;

  // Ordered pattern: inline code > **bold** > __bold__ > *italic* > _italic_
  const tokenRegex = /`([^`\n]+?)`|\*\*([^\n]+?)\*\*|(?:^|(?<=[^\w]))__([^\n]+?)__(?=$|[^\w])|\*([^*\n]+?)\*|(?:^|(?<=[^\w]))_([^_\n]+?)_(?=$|[^\w])/g;

  let match;
  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > cursor) {
      tokens.push({ type: "text", text: text.slice(cursor, match.index) });
    }

    if (match[1] !== undefined) {
      tokens.push({ type: "code", text: match[1] });
    } else if (match[2] !== undefined) {
      tokens.push({ type: "bold", text: match[2] });
    } else if (match[3] !== undefined) {
      tokens.push({ type: "bold", text: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ type: "italic", text: match[4] });
    } else if (match[5] !== undefined) {
      tokens.push({ type: "italic", text: match[5] });
    }

    cursor = tokenRegex.lastIndex;
  }

  if (cursor < text.length) {
    tokens.push({ type: "text", text: text.slice(cursor) });
  }

  return tokens;
}

const HEADING_RE = /^(#{1,4})\s+(.+)$/;
const UNORDERED_LIST_RE = /^\s*[-*]\s+(.+)$/;
const ORDERED_LIST_RE = /^\s*\d+[.)]\s+(.+)$/;
const CODE_FENCE_RE = /^```([a-zA-Z0-9_+-]*)\s*$/;

/**
 * Parse assistant markdown content into structured block tokens.
 * Tolerates unclosed fenced code blocks during live SSE streaming.
 * Produces pure data structures (zero HTML interpolation).
 */
export function parseMarkdownBlocks(content) {
  if (typeof content !== "string" || content.length === 0) {
    return [];
  }

  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let paragraphLines = [];
  let activeList = null;

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const text = paragraphLines.join("\n").trim();
    paragraphLines = [];
    if (text) {
      blocks.push({ type: "paragraph", children: parseInlineMarkdown(text) });
    }
  };

  const flushList = () => {
    if (!activeList) return;
    blocks.push(activeList);
    activeList = null;
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // Check fenced code block start
    const fenceMatch = line.match(CODE_FENCE_RE);
    if (fenceMatch) {
      flushParagraph();
      flushList();

      const language = fenceMatch[1] || "";
      const codeLines = [];
      let isClosed = false;
      i += 1;

      while (i < lines.length) {
        if (/^```\s*$/.test(lines[i])) {
          isClosed = true;
          i += 1;
          break;
        }
        codeLines.push(lines[i]);
        i += 1;
      }

      blocks.push({
        type: "code",
        language,
        content: codeLines.join("\n"),
        isClosed,
      });
      continue;
    }

    // Blank line terminates paragraph / list
    if (!line.trim()) {
      flushParagraph();
      flushList();
      i += 1;
      continue;
    }

    // Heading (# to ####)
    const headingMatch = line.match(HEADING_RE);
    if (headingMatch) {
      flushParagraph();
      flushList();
      blocks.push({
        type: "heading",
        level: headingMatch[1].length,
        children: parseInlineMarkdown(headingMatch[2].trim()),
      });
      i += 1;
      continue;
    }

    // Unordered list item (- or *)
    const ulMatch = line.match(UNORDERED_LIST_RE);
    if (ulMatch) {
      flushParagraph();
      if (!activeList || activeList.ordered !== false) {
        flushList();
        activeList = { type: "list", ordered: false, items: [] };
      }
      activeList.items.push(parseInlineMarkdown(ulMatch[1]));
      i += 1;
      continue;
    }

    // Ordered list item (1. or 1))
    const olMatch = line.match(ORDERED_LIST_RE);
    if (olMatch) {
      flushParagraph();
      if (!activeList || activeList.ordered !== true) {
        flushList();
        activeList = { type: "list", ordered: true, items: [] };
      }
      activeList.items.push(parseInlineMarkdown(olMatch[1]));
      i += 1;
      continue;
    }

    // Plain paragraph text line
    flushList();
    paragraphLines.push(line);
    i += 1;
  }

  flushParagraph();
  flushList();

  return blocks;
}

const GROUNDING_CATEGORY_LABELS = Object.freeze({
  career_profile: "Career Profile",
  skills: "Recorded Skills",
  experience: "Work Experience",
  career_insights: "Career Insights",
  saved_jobs: "Saved & Tracked Jobs",
  job_matching: "Job Matching & Fit",
  resume_metadata: "Resume Metadata",
});

function formatGroundingLabels(keys = []) {
  return keys
    .map((k) => GROUNDING_CATEGORY_LABELS[k] || k)
    .filter(Boolean)
    .join(", ");
}

/**
 * Produces an understated, factual attribution caption for one assistant response.
 * Returns null if grounding metadata is unavailable (e.g. historical persisted reload).
 */
export function formatContextGroundingCaption(contextGrounding) {
  if (!contextGrounding || typeof contextGrounding !== "object") {
    return null;
  }

  const used = Array.isArray(contextGrounding.usedCategories) ? contextGrounding.usedCategories : [];
  const empty = Array.isArray(contextGrounding.emptyCategories) ? contextGrounding.emptyCategories : [];
  const degraded = Array.isArray(contextGrounding.degradedCategories) ? contextGrounding.degradedCategories : [];

  if (used.length > 0) {
    const parts = [`Grounded in: ${formatGroundingLabels(used)}`];
    if (empty.length > 0) {
      parts.push(`No records yet: ${formatGroundingLabels(empty)}`);
    }
    if (degraded.length > 0) {
      parts.push(`Unavailable: ${formatGroundingLabels(degraded)}`);
    }
    return parts.join(" · ");
  }

  if (degraded.length > 0) {
    return `General advisory · Authorized data temporarily unavailable (${formatGroundingLabels(degraded)})`;
  }

  if (empty.length > 0) {
    return `General advisory · Enabled categories have no saved records yet (${formatGroundingLabels(empty)})`;
  }

  if (contextGrounding.mode === "general") {
    return "General advisory · No Evolexa account context attached";
  }

  return null;
}
