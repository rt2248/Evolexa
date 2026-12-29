import React, { useState } from "react";
import { STATUS_META } from "../../constants/jobStatus";
import KanbanCard from "./KanbanCard";
import { cn } from "../../utils/cn";

function KanbanColumn({
    status,
    jobs = [],
    onCardClick,
    onDropCard,
    onCardDragStart,
    onCardDragEnd,
    draggingCardId,
    isHighlighted = false,
}) {
    const [isDragOver, setIsDragOver] = useState(false);
    const meta = STATUS_META[status] || { label: status, color: "muted" };

    const handleDragOver = (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (!isDragOver) setIsDragOver(true);
    };

    const handleDragLeave = (e) => {
        // Only trigger if leaving the column container
        if (!e.currentTarget.contains(e.relatedTarget)) {
            setIsDragOver(false);
        }
    };

    const handleDrop = (e) => {
        e.preventDefault();
        setIsDragOver(false);
        if (onDropCard) {
            let jobData = null;
            try {
                const raw = e.dataTransfer.getData("application/json");
                if (raw) jobData = JSON.parse(raw);
            } catch (err) {
                console.error("Failed to parse drag payload: ", err);
            }
            const jobId = e.dataTransfer.getData("text/plain");
            onDropCard(status, jobId, jobData);
        }
    };

    return (
        <div
            id={`kanban-col-${status}`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={cn(
                "glass-primary rounded-3xl w-[280px] sm:w-80 shrink-0 flex flex-col max-h-full transition-all duration-200",
                isDragOver && "glass-elevated border-brand/70 ring-2 ring-brand/30 scale-[1.01]",
                isHighlighted && "ring-2 ring-brand/75 border-brand/75 shadow-md"
            )}
        >
            {/* Column Header */}
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-border-subtle/60 rounded-t-3xl">
                <div className="flex items-center gap-2">
                    <span
                        aria-hidden="true"
                        className={cn(
                            "w-2 h-2 rounded-full shrink-0",
                            status === "saved" && "bg-ink-secondary",
                            status === "applied" && "bg-cyan",
                            status === "oa" && "bg-brand",
                            status === "interview" && "bg-red",
                            status === "offer" && "bg-brand",
                            status === "accepted" && "bg-green",
                            status === "rejected" && "bg-red"
                        )}
                    />
                    <h3 className="font-display text-ink text-sm sm:text-base font-bold tracking-tight">
                        {meta.label}
                    </h3>
                </div>
                <span className="font-mono text-[13px] font-bold text-ink-secondary tabular-nums">
                    {jobs.length}
                </span>
            </div>

            {/* Column Cards Container */}
            <div className="flex flex-col gap-3 px-3 py-3.5 overflow-y-auto scrollbar-subtle flex-1 min-h-[150px]">
                {jobs.length === 0 ? (
                    <div className={cn(
                        "flex flex-col items-center justify-center py-8 px-4 rounded-lg border border-dashed text-center transition-all my-auto",
                        isDragOver ? "border-brand/60 bg-brand/10 text-brand" : "border-border-subtle text-ink-secondary/75"
                    )}>
                        <p className="text-sm font-sans font-medium">
                            {isDragOver ? "Drop application here" : "No applications"}
                        </p>
                        <p className="text-[13px] sm:text-sm text-muted/60 mt-1.5 font-sans">
                            {isDragOver ? "Release mouse to move" : "Drag cards to change status"}
                        </p>
                    </div>
                ) : (
                    jobs.map((job) => (
                        <KanbanCard
                            key={job.id}
                            job={job}
                            isDragging={String(draggingCardId) === String(job.id)}
                            onDragStart={onCardDragStart}
                            onDragEnd={onCardDragEnd}
                            onClick={() => onCardClick(job)}
                        />
                    ))
                )}
            </div>
        </div>
    );
}

export default KanbanColumn;