import React, { useState } from "react";
import DocsArchitectureDiagram from "./DocsArchitectureDiagram";
import { cn } from "../../utils/cn";

function CopyButton({ text, label = "Copy" }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? "Copied to clipboard" : `${label} to clipboard`}
      className={cn(
        "inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs font-mono transition-colors cursor-pointer",
        copied
          ? "text-green bg-green/10"
          : "text-ink-secondary hover:text-ink hover:bg-surface-overlay/70"
      )}
    >
      {copied ? (
        <>
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          <span>Copied</span>
        </>
      ) : (
        <>
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
            <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
          </svg>
          <span>{label}</span>
        </>
      )}
    </button>
  );
}

function getToneClasses(tone = "info") {
  switch (tone) {
    case "brand":
      return {
        border: "border-l-brand",
        bg: "bg-brand/[0.06]",
        title: "text-brand",
      };
    case "success":
      return {
        border: "border-l-green",
        bg: "bg-green/[0.07]",
        title: "text-green",
      };
    case "warning":
      return {
        border: "border-l-amber",
        bg: "bg-amber/[0.07]",
        title: "text-amber",
      };
    default:
      return {
        border: "border-l-cyan",
        bg: "bg-cyan/[0.06]",
        title: "text-cyan",
      };
  }
}

function getSemanticTextClass(value, tone) {
  const normalized = String(value || "").toLowerCase();
  if (tone === "severity") {
    if (normalized === "high") return "text-red font-semibold";
    if (normalized === "medium") return "text-brand font-semibold";
    if (normalized === "low") return "text-cyan font-medium";
    return "text-ink-secondary";
  }
  if (tone === "status") {
    if (
      normalized.includes("complete") ||
      normalized.includes("passed") ||
      normalized.includes("0 errors")
    ) {
      return "text-green font-semibold";
    }
  }
  return "";
}

function getMetricAccent(accent) {
  switch (accent) {
    case "green":
      return "text-green";
    case "cyan":
      return "text-cyan";
    case "brand":
      return "text-brand";
    default:
      return "text-ink";
  }
}

function HeadingBlock({ block }) {
  const Tag = block.level === 3 ? "h3" : "h2";
  return (
    <Tag
      id={block.id}
      className={cn(
        "group scroll-mt-24 flex items-center gap-2 font-display tracking-tight text-ink",
        block.level === 3
          ? "text-lg sm:text-xl font-semibold mt-8 mb-3"
          : "text-2xl sm:text-[26px] font-bold mt-12 mb-4 pt-8 border-t border-border-subtle/70 first:mt-0 first:pt-0 first:border-t-0"
      )}
    >
      <span>{block.text}</span>
      {block.id && (
        <a
          href={`#${block.id}`}
          aria-label={`Link to ${block.text}`}
          className="font-mono text-base font-normal text-ink-muted opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-brand transition-opacity"
        >
          #
        </a>
      )}
    </Tag>
  );
}

function CodeBlock({ block }) {
  return (
    <div className="my-6 rounded-md overflow-hidden border border-border-primary/80 bg-surface-primary/90 shadow-subtle">
      <div className="flex items-center justify-between gap-3 px-4 py-2 bg-surface-secondary/90 border-b border-border-subtle">
        <span className="font-mono text-xs text-ink-secondary truncate">
          {block.filename || block.language || "code"}
        </span>
        <CopyButton text={block.content} />
      </div>
      <pre className="p-4 sm:p-5 overflow-x-auto scrollbar-subtle font-mono text-[13px] leading-relaxed text-ink">
        <code>{block.content}</code>
      </pre>
    </div>
  );
}

function TableBlock({ block }) {
  return (
    <div className="my-6 overflow-x-auto scrollbar-subtle">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-border-primary">
            {block.columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className="py-3 pr-5 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-ink-secondary whitespace-nowrap"
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border-subtle/70">
          {block.rows.map((row, rowIndex) => (
            <tr
              key={rowIndex}
              className="hover:bg-surface-secondary/35 transition-colors"
            >
              {block.columns.map((col) => {
                const value = row[col.key];
                const toneClass = getSemanticTextClass(value, col.tone);
                return (
                  <td
                    key={col.key}
                    className={cn(
                      "py-3.5 pr-5 align-top leading-relaxed",
                      col.mono
                        ? "font-mono text-[13px] text-ink whitespace-nowrap"
                        : "font-sans text-[14.5px] text-ink/90",
                      toneClass
                    )}
                  >
                    {value}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MetricsStrip({ items = [] }) {
  return (
    <div className="my-8 py-6 border-y border-border-subtle/80 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-y-6 gap-x-4">
      {items.map((item) => (
        <div key={item.label} className="space-y-1">
          <div
            className={cn(
              "font-display text-3xl sm:text-[34px] font-bold tracking-tight leading-none",
              getMetricAccent(item.accent)
            )}
          >
            {item.value}
          </div>
          <div className="font-sans text-[13px] text-ink-secondary leading-snug">
            {item.label}
          </div>
        </div>
      ))}
    </div>
  );
}

function KeyValueList({ items = [] }) {
  return (
    <dl className="my-6 border-y border-border-subtle/80 divide-y divide-border-subtle/70">
      {items.map((item) => (
        <div
          key={item.key}
          className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-1.5 sm:gap-6 items-baseline"
        >
          <dt className="sm:col-span-4 font-display text-[15px] font-semibold text-ink">
            {item.key}
          </dt>
          <dd className="sm:col-span-8 font-sans text-[15px] leading-relaxed text-ink/85">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function TimelineBlock({ items = [] }) {
  return (
    <div className="my-6 relative pl-6 border-l border-border-primary/80 space-y-8">
      {items.map((item) => (
        <div key={item.tag} className="relative space-y-1.5">
          <span
            aria-hidden="true"
            className="absolute -left-[29px] top-1.5 w-2.5 h-2.5 rounded-full bg-brand ring-4 ring-canvas"
          />
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-mono text-sm font-bold text-brand">
              {item.tag}
            </span>
            <h3 className="font-display text-lg font-semibold text-ink">
              {item.title}
            </h3>
            <span className="font-mono text-xs font-semibold text-green">
              {item.status}
            </span>
          </div>
          <p className="font-sans text-[15px] leading-relaxed text-ink/85 max-w-[68ch]">
            {item.summary}
          </p>
          {item.metrics && (
            <p className="font-mono text-xs text-ink-secondary pt-0.5">
              {item.metrics}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

export default function DocsBlockRenderer({ block }) {
  if (!block) return null;

  switch (block.type) {
    case "heading":
      return <HeadingBlock block={block} />;

    case "paragraph":
      return (
        <p className="my-4 font-sans text-[15.5px] leading-[1.75] text-ink/90 max-w-[72ch]">
          {block.text}
        </p>
      );

    case "callout": {
      const tone = getToneClasses(block.tone);
      return (
        <aside
          className={cn(
            "my-6 px-5 py-4 border-l-2 rounded-r-md space-y-1",
            tone.border,
            tone.bg
          )}
        >
          {block.title && (
            <p className={cn("font-display text-sm sm:text-[15px] font-bold", tone.title)}>
              {block.title}
            </p>
          )}
          <p className="font-sans text-[14.5px] leading-relaxed text-ink/90">
            {block.body}
          </p>
        </aside>
      );
    }

    case "list": {
      const ListTag = block.style === "ordered" ? "ol" : "ul";
      return (
        <ListTag
          className={cn(
            "my-5 space-y-2.5 pl-6 font-sans text-[15px] leading-relaxed text-ink/90 max-w-[72ch]",
            block.style === "ordered" ? "list-decimal marker:font-mono marker:text-brand marker:text-sm" : "list-disc marker:text-brand/80"
          )}
        >
          {block.items.map((item, idx) => (
            <li key={idx} className="pl-1">
              {typeof item === "string" ? (
                item
              ) : (
                <>
                  {item.lead && (
                    <strong className="font-display font-semibold text-ink">
                      {item.lead}{" "}
                    </strong>
                  )}
                  <span>{item.text}</span>
                </>
              )}
            </li>
          ))}
        </ListTag>
      );
    }

    case "table":
      return <TableBlock block={block} />;

    case "code":
      return <CodeBlock block={block} />;

    case "metrics":
      return <MetricsStrip items={block.items} />;

    case "kv":
      return <KeyValueList items={block.items} />;

    case "timeline":
      return <TimelineBlock items={block.items} />;

    case "diagram":
      return <DocsArchitectureDiagram caption={block.caption} />;

    default:
      return null;
  }
}
