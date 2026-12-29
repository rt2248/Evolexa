import React, { useEffect, useState } from "react";
import ThemeToggleButton from "../shared/ThemeToggleButton";
import { cn } from "../../utils/cn";

function getTimeGreeting(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatGreetingDate(date = new Date()) {
  return date.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
}

function getDisplayName(user) {
  if (!user) return "";
  const first = user.firstName?.trim();
  if (first) return first;
  const full = user.fullName?.trim();
  if (full) return full.split(/\s+/)[0];
  return user.username?.trim() || "";
}

function formatDateIso(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function DashboardGreeting({ user, className }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  const greeting = getTimeGreeting(now);
  const displayName = getDisplayName(user);
  const formattedDate = formatGreetingDate(now);
  const dateIso = formatDateIso(now);

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pb-4 mb-6 border-b border-border-subtle/70 shrink-0 animate-page-enter",
        className
      )}
    >
      <p className="font-editorial italic text-lg sm:text-[21px] leading-snug text-ink-secondary tracking-[-0.01em]">
        <span>{greeting}</span>
        {displayName ? (
          <>
            <span>, </span>
            <span className="text-ink font-medium">{displayName}</span>
          </>
        ) : null}
        <span className="text-brand">.</span>
      </p>

      <div className="flex items-center gap-3 sm:gap-4 shrink-0">
        <time
          dateTime={dateIso}
          className="font-mono text-[13px] text-ink-secondary tracking-wide whitespace-nowrap"
        >
          {formattedDate}
        </time>
        <ThemeToggleButton className="hidden md:inline-flex -mr-2" />
      </div>
    </div>
  );
}
