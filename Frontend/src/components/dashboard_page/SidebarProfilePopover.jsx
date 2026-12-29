import React from "react"
import UserAvatar from "../shared/UserAvatar"
import { cn } from "../../utils/cn"
import { getApiUrl } from "../../utils/config"

const getInitials = (user) => {
  if (!user) return "EV"
  const first = user.firstName?.[0] || ""
  const last = user.lastName?.[0] || ""
  if (first || last) return (first + last).toUpperCase()
  return user.username?.slice(0, 2).toUpperCase() || "EV"
}

const NAV_OPTIONS = [
  {
    id: "overview",
    label: "Overview",
    icon: (
      <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
      </svg>
    ),
  },
  {
    id: "edit",
    label: "Edit Profile",
    icon: (
      <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
      </svg>
    ),
  },
  {
    id: "account",
    label: "Account & Security",
    icon: (
      <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
      </svg>
    ),
  },
]

const SidebarProfilePopover = ({
  popoverRef,
  userData,
  isLoadingUser,
  currentPath,
  currentTab = "overview",
  onSelectTab,
  onOpenDocs,
  className,
}) => {
  const fullName = userData
    ? [userData.firstName, userData.middleName, userData.lastName].filter(Boolean).join(" ") || userData.username || "Evolexa User"
    : "Evolexa User"

  const userEmail = userData?.email || (userData?.username ? `@${userData.username}` : "Job Tracker")

  const avatarSrc = userData?.avatarUrl
    ? (userData.avatarUrl.startsWith("http") ? userData.avatarUrl : getApiUrl(userData.avatarUrl))
    : null

  return (
    <div
      ref={popoverRef}
      role="menu"
      aria-label="Profile navigation popover menu"
      className={cn(
        "absolute bottom-[calc(100%+0.625rem)] left-2.5 right-2.5 z-50",
        "glass-floating text-ink rounded-2xl p-2.5",
        "flex flex-col gap-1.5 select-none transition-all duration-150 animate-modal-content",
        className
      )}
      style={{ minWidth: "220px" }}
    >
      {/* A. Profile Identity Section */}
      <div className="flex items-center gap-2.5 p-1.5 min-w-0">
        <UserAvatar
          src={avatarSrc}
          alt={fullName}
          initials={getInitials(userData)}
          sizeClass="w-9 h-9"
          textSizeClass="text-sm"
          fallbackClassName="bg-brand text-brand-foreground"
        />

        <div className="flex flex-col min-w-0 flex-1">
          {isLoadingUser ? (
            <div className="flex flex-col gap-1 py-0.5">
              <div className="h-3.5 w-20 bg-surface-elevated rounded animate-pulse" />
              <div className="h-2.5 w-28 bg-surface-secondary rounded animate-pulse" />
            </div>
          ) : (
            <>
              <span className="text-sm font-bold font-display text-ink truncate tracking-tight">
                {fullName}
              </span>
              <span className="text-xs text-ink-secondary font-medium truncate font-sans" title={userEmail}>
                {userEmail}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Subtle Divider */}
      <div className="border-t border-border-subtle my-0.5" />

      {/* B. Navigation Options (compact menu list) */}
      <div className="flex flex-col gap-0.5 w-full" role="none">
        {NAV_OPTIONS.map((item) => {
          const isActive = currentPath === "/profile" && currentTab === item.id

          return (
            <button
              key={item.id}
              role="menuitem"
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "group flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-sm font-medium transition-colors duration-150 outline-none cursor-pointer select-none min-h-[32px]",
                "focus-visible:ring-2 focus-visible:ring-brand/50",
                isActive
                  ? "bg-brand/15 text-brand font-semibold"
                  : "text-ink-secondary hover:text-ink hover:bg-surface-overlay/60"
              )}
            >
              <span
                className={cn(
                  "p-0.5 rounded-md shrink-0 transition-colors",
                  isActive
                    ? "text-brand"
                    : "text-ink-secondary group-hover:text-ink"
                )}
              >
                {item.icon}
              </span>

              <span className="truncate flex-1 tracking-tight font-sans text-sm">
                {item.label}
              </span>

              {isActive && (
                <span className="w-1.5 h-1.5 rounded-full bg-brand shrink-0" aria-hidden="true" />
              )}
            </button>
          )
        })}
      </div>

      {/* Subtle Divider & Documentation Link */}
      {onOpenDocs && (
        <>
          <div className="border-t border-border-subtle my-0.5" />
          <div className="flex flex-col gap-0.5 w-full" role="none">
            <button
              role="menuitem"
              type="button"
              onClick={onOpenDocs}
              className={cn(
                "group flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-sm font-medium transition-colors duration-150 outline-none cursor-pointer select-none min-h-[32px]",
                "focus-visible:ring-2 focus-visible:ring-brand/50",
                "text-ink-secondary hover:text-ink hover:bg-surface-overlay/60"
              )}
            >
              <span className="p-0.5 rounded-md shrink-0 text-ink-secondary group-hover:text-ink transition-colors">
                <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
              </span>
              <span className="truncate flex-1 tracking-tight font-sans text-sm">
                Docs
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  )
}

export default SidebarProfilePopover
