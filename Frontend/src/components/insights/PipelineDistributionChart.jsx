import React, { useState, useMemo, useRef } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import useAppTheme from "../../hooks/useAppTheme";
import { cn } from "../../utils/cn";
import EmptyStateVisual from "./EmptyStateVisual";

const STAGE_THEME_COLORS = {
  dark: {
    saved: "#A1A7B0",
    applied: "#76D9F5",
    oa: "#FDE047",
    interview: "#F05B61",
    offer: "#FDE047",
    accepted: "#36C98F",
    rejected: "#F05B61",
  },
  light: {
    saved: "#68717D",
    applied: "#087FAD",
    oa: "#946B00",
    interview: "#D63F49",
    offer: "#946B00",
    accepted: "#14875F",
    rejected: "#D63F49",
  },
};

/**
 * Stage visual meta mapping colors, accessible symbols, and semantic tags
 */
const STAGE_META = {
  saved: {
    label: "Saved",
    barColor: "bg-ink-secondary",
    color: "#A1A7B0",
    textColor: "text-ink-secondary",
    accentBorder: "border-ink-secondary/40",
    shape: "circle",
    isClosed: false,
  },
  applied: {
    label: "Applied",
    barColor: "bg-cyan",
    color: "#76D9F5",
    textColor: "text-cyan",
    accentBorder: "border-cyan/50",
    shape: "triangle",
    isClosed: false,
  },
  oa: {
    label: "Online Assessment",
    barColor: "bg-brand",
    color: "#FDE047",
    textColor: "text-brand",
    accentBorder: "border-brand/50",
    shape: "square",
    isClosed: false,
  },
  interview: {
    label: "Interview",
    barColor: "bg-red",
    color: "#F05B61",
    textColor: "text-red",
    accentBorder: "border-red/50",
    shape: "diamond",
    isClosed: false,
  },
  offer: {
    label: "Offer",
    barColor: "bg-brand",
    color: "#FDE047",
    textColor: "text-brand",
    accentBorder: "border-brand/50",
    shape: "star",
    isClosed: false,
  },
  accepted: {
    label: "Accepted",
    barColor: "bg-green",
    color: "#36C98F",
    textColor: "text-green",
    accentBorder: "border-green/50",
    shape: "check",
    isClosed: true,
  },
  rejected: {
    label: "Rejected",
    barColor: "bg-red",
    color: "#F05B61",
    textColor: "text-red",
    accentBorder: "border-red/50",
    shape: "cross",
    isClosed: true,
  },
};

/**
 * Accessible SVG Shape Icon ensuring non-color identification
 */
function StageShapeIcon({ shape, className }) {
  switch (shape) {
    case "square":
      return (
        <svg viewBox="0 0 12 12" className={cn("w-3 h-3 shrink-0", className)} aria-hidden="true">
          <rect x="2" y="2" width="8" height="8" rx="1.5" fill="currentColor" />
        </svg>
      );
    case "diamond":
      return (
        <svg viewBox="0 0 12 12" className={cn("w-3 h-3 shrink-0", className)} aria-hidden="true">
          <polygon points="6,1 11,6 6,11 1,6" fill="currentColor" />
        </svg>
      );
    case "triangle":
      return (
        <svg viewBox="0 0 12 12" className={cn("w-3 h-3 shrink-0", className)} aria-hidden="true">
          <polygon points="6,1.5 11,10.5 1,10.5" fill="currentColor" />
        </svg>
      );
    case "star":
      return (
        <svg viewBox="0 0 12 12" className={cn("w-3 h-3 shrink-0", className)} aria-hidden="true">
          <polygon points="6,1 7.5,4.5 11,4.5 8.2,6.8 9.2,10.5 6,8.2 2.8,10.5 3.8,6.8 1,4.5 4.5,4.5" fill="currentColor" />
        </svg>
      );
    case "check":
      return (
        <svg viewBox="0 0 12 12" className={cn("w-3 h-3 shrink-0", className)} aria-hidden="true">
          <path d="M2.5 6.5 L4.5 8.5 L9.5 3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "cross":
      return (
        <svg viewBox="0 0 12 12" className={cn("w-3 h-3 shrink-0", className)} aria-hidden="true">
          <path d="M3 3 L9 9 M9 3 L3 9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 12 12" className={cn("w-3 h-3 shrink-0", className)} aria-hidden="true">
          <circle cx="6" cy="6" r="4" fill="currentColor" />
        </svg>
      );
  }
}

/**
 * Custom Tooltip for the Pipeline Distribution Pie Chart
 * Renders rich segment details in a collision-aware container outside the central total.
 */
function CustomPieTooltip({ active, payload, snapshotTotal }) {
  if (!active || !payload || !payload.length) return null;
  const data = payload[0].payload;
  if (!data) return null;

  const isClosed = data.isClosed;
  const meta = STAGE_META[data.status] || {};
  const calculatedPct =
    snapshotTotal > 0
      ? ((data.count / snapshotTotal) * 100).toFixed(1)
      : "0.0";

  return (
    <div className="glass-floating rounded-xl p-3 w-[236px] text-sm pointer-events-none transition-all select-none">
      <div className="flex items-center justify-between gap-1.5 pb-1.5 mb-1.5 border-b border-border-subtle">
        <span className="font-display font-semibold text-ink text-sm flex items-center gap-1.5 truncate">
          <StageShapeIcon shape={meta.shape} className={meta.textColor} />
          <span className="truncate">{data.label}</span>
        </span>
        <span
          className={cn(
            "text-[11px] font-medium px-2 py-0.5 rounded-full border shrink-0",
            !isClosed
              ? "bg-cyan/10 text-cyan border-cyan/50"
              : "bg-surface-secondary text-ink-secondary border-border-subtle"
          )}
        >
          {!isClosed ? "Active Stage" : "Closed Outcome"}
        </span>
      </div>
      <div className="space-y-1 font-sans">
        <div className="flex items-center justify-between text-xs sm:text-sm text-muted">
          <span>Opportunities:</span>
          <span className="font-mono font-bold text-ink whitespace-nowrap">
            {data.count} {data.count === 1 ? "opportunity" : "opportunities"}
          </span>
        </div>
        <div className="flex items-center justify-between text-xs sm:text-sm text-muted">
          <span>Share of Total:</span>
          <span className="font-mono font-bold text-cyan">
            {calculatedPct}%
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Calculates a collision-free tooltip coordinate { x, y } for the hovered slice
 * ensuring:
 * 1. The tooltip renders near the hovered segment outside the central hole.
 * 2. It NEVER obscures the central total and labels ("20 Total Tracked opportunities").
 * 3. It is collision-aware, staying cleanly inside the chart container boundaries.
 * 4. It tracks smoothly without jitter.
 */
function getSliceTooltipPosition(slice, containerEl) {
  if (!slice) return undefined;

  const cw = containerEl?.clientWidth || (slice.cx ? slice.cx * 2 : 570);
  const ch = containerEl?.clientHeight || (slice.cy ? slice.cy * 2 : 280);

  const cx = slice.cx || cw / 2;
  const cy = slice.cy || ch / 2;

  // Tooltip dimensions
  const W = 236;
  const H = 104;

  const RADIAN = Math.PI / 180;
  const midAngle = slice.midAngle !== undefined ? slice.midAngle : 0;
  const angleRad = -midAngle * RADIAN;

  const sliceR = ((slice.innerRadius || 68) + (slice.outerRadius || 102)) / 2;
  const sx = cx + sliceR * Math.cos(angleRad);
  const sy = cy + sliceR * Math.sin(angleRad);

  let x = 0;
  let y = 0;

  // Protected central text zone: [cx - 50, cx + 50] x [cy - 40, cy + 40]
  if (cw >= 480) {
    const isRightSide = Math.cos(angleRad) >= 0;

    if (isRightSide) {
      // Place to the right of the center hole
      const minX = cx + 60;
      const targetX = Math.max(minX, sx + 22);
      x = Math.min(cw - W - 8, targetX);
      x = Math.max(minX, x);
    } else {
      // Place to the left of the center hole
      const maxX = cx - 55 - W;
      const targetX = Math.min(maxX, sx - W - 22);
      x = Math.max(8, targetX);
      x = Math.min(maxX, x);
    }

    // Vertical placement aligned with slice center Y, clamped to container
    const targetY = sy - H / 2;
    y = Math.max(8, Math.min(ch - H - 8, targetY));
  } else {
    // Narrow mobile viewport: position above or below the central text box
    const isTop = Math.sin(angleRad) < 0;
    if (isTop) {
      y = Math.max(6, cy - 46 - H);
    } else {
      y = Math.min(ch - H - 6, cy + 46);
    }
    x = Math.max(8, Math.min(cw - W - 8, cx - W / 2));
  }

  return { x: Math.round(x), y: Math.round(y) };
}

/**
 * PipelineDistributionChart - Reusable Pipeline Segmentation Chart Card
 *
 * Visualizes current application distribution in an intuitive Recharts Donut Pie Chart.
 * Designed to sit side-by-side with the Submission Activity graph on desktop.
 *
 * @param {Object} props
 * @param {Object} props.pipelineData - Data from GET /api/insights/pipeline
 * @param {number} [props.activeInPipeline] - KPI evaluation count (Applied + OA + Interview)
 * @param {string} [props.selectedStageKey] - Controlled selected stage key for synchronized highlighting
 * @param {(key: string|null) => void} [props.onSelectStageKey] - Selection change callback
 * @param {boolean} [props.showDetails=false] - When true, also renders the static details card internally
 * @param {string} [props.className]
 */
export default function PipelineDistributionChart({
  pipelineData,
  activeInPipeline,
  selectedStageKey: externalSelectedStageKey,
  onSelectStageKey: externalSetSelectedStageKey,
  showDetails = false,
  className,
}) {
  const { theme } = useAppTheme();
  const themePalette = STAGE_THEME_COLORS[theme === "light" ? "light" : "dark"];
  const [internalSelectedStageKey, setInternalSelectedStageKey] = useState(null);
  const selectedStageKey =
    externalSelectedStageKey !== undefined ? externalSelectedStageKey : internalSelectedStageKey;
  const setSelectedStageKey = externalSetSelectedStageKey || setInternalSelectedStageKey;

  const donutContainerRef = useRef(null);
  const [activeSlice, setActiveSlice] = useState(null);

  const snapshotTotal = pipelineData?.snapshotTotal ?? 0;
  const activeSegment = pipelineData?.activeSegment ?? { totalActive: 0, stages: [] };

  const tooltipPos = useMemo(() => {
    if (!activeSlice) return undefined;
    return getSliceTooltipPosition(activeSlice, donutContainerRef.current);
  }, [activeSlice]);

  // Combine stages with display metadata for Recharts Pie chart (non-zero slices only)
  const pieSlices = useMemo(() => {
    if (!pipelineData) return [];
    const items = [];
    const active = pipelineData.activeSegment?.stages || [];
    const closed = pipelineData.closedSegment?.stages || [];

    for (const stage of active) {
      if (stage.count > 0) {
        const meta = STAGE_META[stage.status] || {};
        items.push({
          status: stage.status,
          label: stage.label,
          count: stage.count,
          percentage: stage.percentage,
          isClosed: false,
          color: meta.color || "#06b6d4",
        });
      }
    }
    for (const stage of closed) {
      if (stage.count > 0) {
        const meta = STAGE_META[stage.status] || {};
        items.push({
          status: stage.status,
          label: stage.label,
          count: stage.count,
          percentage: stage.percentage,
          isClosed: true,
          color: meta.color || "#ef4444",
        });
      }
    }
    return items;
  }, [pipelineData]);

  if (!pipelineData) {
    return (
      <div className={cn("dashboard-panel rounded-xl p-6", className)}>
        <EmptyStateVisual iconType="pipeline" title="Pipeline Data Unavailable" description="No pipeline metrics could be retrieved." />
      </div>
    );
  }

  if (snapshotTotal === 0) {
    return (
      <div className={cn("dashboard-panel rounded-xl p-6", className)}>
        <EmptyStateVisual
          iconType="pipeline"
          title="Pipeline is Empty"
          description="Start tracking opportunities to visualize your current active stages and outcomes."
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "dashboard-panel rounded-xl p-5 sm:p-6 transition-all flex flex-col card-3d",
        className
      )}
      role="region"
      aria-label="Application pipeline distribution"
    >
      <div>
        {/* Header */}
        <div className="mb-4 sm:mb-5">
          <h3 className="font-display text-ink text-lg sm:text-xl font-semibold leading-tight">
            Application Pipeline Distribution
          </h3>
          <p className="text-sm text-muted mt-1">
            Current point-in-time distribution of opportunities across stages
          </p>
        </div>

        {/* Distinction Callout: Active Segment vs Evaluation-Only Metric */}
        {typeof activeInPipeline === "number" && (
          <div className="mb-3.5 sm:mb-4 pl-3.5 pr-3 py-2.5 rounded-r-lg border-l-2 border-l-cyan bg-surface-secondary/50 text-sm flex items-start gap-2.5 leading-relaxed">
            <svg viewBox="0 0 16 16" className="w-4 h-4 text-cyan shrink-0 mt-0.5" fill="none">
              <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" />
              <path d="M8 7v4M8 5h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <div className="leading-relaxed text-ink-secondary">
              <span className="font-semibold text-ink">Semantic Note:</span>{" "}
              The active pipeline contains <span className="font-mono text-cyan font-bold">{activeSegment.totalActive}</span> total opportunities (including saved and offers), while <span className="font-mono text-cyan font-bold">{activeInPipeline}</span> are actively undergoing employer evaluation (applied, assessment, and interviews).
            </div>
          </div>
        )}
      </div>

      {/* Donut Chart with Centered Total Tracked Opportunities */}
      <div
        ref={donutContainerRef}
        className="relative w-full flex-1 min-h-[240px] sm:min-h-[260px] flex items-center justify-center my-auto py-1"
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
            <Tooltip
              position={tooltipPos}
              isAnimationActive={false}
              content={<CustomPieTooltip snapshotTotal={snapshotTotal} />}
            />
            <Pie
              data={pieSlices}
              dataKey="count"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={68}
              outerRadius={102}
              paddingAngle={pieSlices.length > 1 ? 2 : 0}
              cornerRadius={pieSlices.length > 1 ? 3 : 0}
              onMouseEnter={(entry) => setActiveSlice(entry)}
              onMouseLeave={() => setActiveSlice(null)}
              onClick={(data) => {
                const status = data?.status || data?.payload?.status;
                if (status) {
                  setSelectedStageKey((prev) => (prev === status ? null : status));
                }
              }}
              cursor="pointer"
            >
              {pieSlices.map((entry) => {
                const isSelected = selectedStageKey === entry.status;
                const isDimmed = selectedStageKey && !isSelected;
                const sliceFill = themePalette[entry.status] || entry.color;

                return (
                  <Cell
                    key={`pie-cell-${entry.status}`}
                    fill={sliceFill}
                    stroke={
                      isSelected
                        ? "hsl(var(--text-primary))"
                        : "hsl(var(--surface-primary))"
                    }
                    strokeWidth={isSelected ? 2.5 : 1.5}
                    opacity={isDimmed ? 0.35 : 1}
                    style={{
                      outline: "none",
                      transition: "opacity 0.2s ease, stroke 0.2s ease",
                    }}
                  />
                );
              })}
            </Pie>
          </PieChart>
        </ResponsiveContainer>

        {/* Centered Total Opportunities Indicator */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center select-none">
          <span className="font-mono text-3xl sm:text-4xl font-bold text-ink leading-none">
            {snapshotTotal}
          </span>
          <span className="text-xs sm:text-sm text-muted font-sans font-semibold mt-1">
            Total Tracked
          </span>
          <span className="text-xs text-muted/70 font-sans">
            opportunities
          </span>
        </div>
      </div>

      {/* Optional Inlined Details (when showDetails is explicitly true) */}
      {showDetails && (
        <PipelineDistributionDetails
          pipelineData={pipelineData}
          selectedStageKey={selectedStageKey}
          onSelectStageKey={setSelectedStageKey}
          className="mt-6 border-t border-border-subtle pt-6 p-0 bg-transparent border-0 rounded-none"
        />
      )}
    </div>
  );
}

/**
 * PipelineDistributionDetails - Full-width Static Pipeline Information Section
 *
 * Renders the stage legend, active & closed metrics, detailed stage breakdown cards,
 * and point-in-time disclaimer. Positioned beneath the two-chart row spanning full available width.
 *
 * @param {Object} props
 * @param {Object} props.pipelineData - Data from GET /api/insights/pipeline
 * @param {string} [props.selectedStageKey] - Controlled selected stage key for synchronized highlighting
 * @param {(key: string|null) => void} [props.onSelectStageKey] - Selection change callback
 * @param {string} [props.className]
 */
export function PipelineDistributionDetails({
  pipelineData,
  selectedStageKey: externalSelectedStageKey,
  onSelectStageKey: externalSetSelectedStageKey,
  className,
}) {
  const [internalSelectedStageKey, setInternalSelectedStageKey] = useState(null);
  const selectedStageKey =
    externalSelectedStageKey !== undefined ? externalSelectedStageKey : internalSelectedStageKey;
  const setSelectedStageKey = externalSetSelectedStageKey || setInternalSelectedStageKey;

  if (!pipelineData || (pipelineData.snapshotTotal ?? 0) === 0) {
    return null;
  }

  const {
    activeSegment = { totalActive: 0, stages: [] },
    closedSegment = { totalClosed: 0, stages: [] },
    disclaimer = "This represents a point-in-time snapshot of current application stages, not a historical cohort conversion funnel.",
  } = pipelineData;

  const activeStages = activeSegment.stages || [];
  const closedStages = closedSegment.stages || [];

  const renderStageColumn = ({ title, dotColor, totalCount, totalColor, stages, keyPrefix, listLabel }) => (
    <div className="dashboard-panel rounded-xl p-4 sm:p-5 flex flex-col gap-2.5">
      <div className="flex items-center justify-between pb-3 mb-1.5 border-b border-border-subtle">
        <span className="font-display font-semibold text-sm sm:text-base text-ink flex items-center gap-2">
          <span className={cn("w-2 h-2 rounded-full shrink-0", dotColor)} aria-hidden="true" />
          {title}
        </span>
        <span className={cn("font-mono text-sm sm:text-base font-bold", totalColor)}>
          {totalCount} total
        </span>
      </div>

      <div className="space-y-1.5" role="list" aria-label={listLabel}>
        {stages.map((stage) => {
          const meta = STAGE_META[stage.status] || {};
          const isSelected = selectedStageKey === stage.status;
          const isDimmed = selectedStageKey && !isSelected;

          return (
            <div
              key={`${keyPrefix}-${stage.status}`}
              role="button"
              tabIndex={0}
              onClick={() => setSelectedStageKey(isSelected ? null : stage.status)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setSelectedStageKey(isSelected ? null : stage.status);
                }
              }}
              className={cn(
                "flex items-center justify-between p-2 rounded-lg transition-all cursor-pointer select-none",
                "hover:bg-surface-secondary/75",
                isSelected && "bg-surface-secondary ring-1 ring-border-accent/45",
                isDimmed && "opacity-40"
              )}
              aria-label={`${stage.label}: ${stage.count} applications (${stage.percentage}%)`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className={cn("p-1.5 rounded-md bg-surface-secondary/80 shrink-0", meta.textColor)}>
                  <StageShapeIcon shape={meta.shape} className={meta.textColor} />
                </span>
                <span className="font-sans text-sm font-medium text-ink-secondary truncate">
                  {stage.label}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {/* Mini SVG proportional track */}
                <div className="w-16 sm:w-20 h-1.5 rounded-full bg-surface-secondary/90 overflow-hidden hidden sm:block">
                  <div
                    className={cn("h-full rounded-full transition-all duration-300", meta.barColor)}
                    style={{ width: `${Math.min(100, stage.percentage)}%` }}
                  />
                </div>

                <span className="font-mono text-sm font-bold text-ink w-8 text-right">
                  {stage.count}
                </span>

                <span className="font-mono text-xs sm:text-sm text-muted w-14 text-right">
                  {stage.percentage}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div
      className={cn(
        "dashboard-workspace-deck rounded-xl p-5 sm:p-6 transition-all",
        className
      )}
      role="region"
      aria-label="Current pipeline overview"
    >
      {/* Section Header */}
      <h3 className="font-display text-ink text-lg sm:text-xl font-semibold leading-tight mb-5 sm:mb-6">
        Current Pipeline Overview
      </h3>

      {/* Detailed Stage Cards Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 lg:gap-7">
        {renderStageColumn({
          title: "Active Opportunities",
          dotColor: "bg-cyan",
          totalCount: activeSegment.totalActive,
          totalColor: "text-cyan",
          stages: activeStages,
          keyPrefix: "act",
          listLabel: "Active stages list",
        })}

        {renderStageColumn({
          title: "Closed Outcomes",
          dotColor: "bg-slate-400",
          totalCount: closedSegment.totalClosed,
          totalColor: "text-ink",
          stages: closedStages,
          keyPrefix: "cls",
          listLabel: "Closed stages list",
        })}
      </div>

      {/* Mandatory Snapshot Disclaimer Banner */}
      <div className="mt-7 sm:mt-8 pt-4 border-t border-border-subtle flex items-start gap-2 text-xs sm:text-sm text-muted leading-relaxed">
        <svg viewBox="0 0 14 14" className="w-3.5 h-3.5 text-muted shrink-0 mt-0.5" fill="none">
          <circle cx="7" cy="7" r="6" stroke="currentColor" strokeWidth="1.25" />
          <path d="M7 6v4M7 4h.01" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
        </svg>
        <span>{disclaimer}</span>
      </div>
    </div>
  );
}

PipelineDistributionChart.Details = PipelineDistributionDetails;
