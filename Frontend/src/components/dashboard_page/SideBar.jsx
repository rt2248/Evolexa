import BrandLogo from "../shared/BrandLogo";
import React, { useRef, useEffect, useLayoutEffect, useState, useCallback } from "react"
import { useNavigate, useLocation } from "react-router-dom"
import dashboardIcon from "../../assets/icons/navigation/dashboard.svg"
import appsIcon from "../../assets/icons/applications/apps.svg"
import networknodeIcon from "../../assets/icons/navigation/network-node.svg"
import searchIcon from "../../assets/icons/actions/search.svg"
import insightsIcon from "../../assets/icons/analytics/insights.svg"
import careerStrategistIcon from "../../assets/icons/navigation/career-strategist.svg"
import SidebarProfilePopover from "./SidebarProfilePopover"
import UserAvatar from "../shared/UserAvatar"
import { getApiUrl } from "../../utils/config"
import { prefetchRoute } from "../../routes/routePrefetch"
import { cn } from "../../utils/cn"

const navItems = [
    { title: "Dashboard", icon: dashboardIcon, link: "/dashboard" },
    { title: "Search Jobs", icon: searchIcon, link: "/jobsearch" },
    { title: "Applications", icon: appsIcon, link: "/applications" },
    { title: "Insights", icon: insightsIcon, link: "/insights" },
    { title: "Career Strategist", icon: careerStrategistIcon, link: "/career-strategist" },
    { title: "Network", icon: networknodeIcon, link: "/network" },
]

const getInitials = (user) => {
    if (!user) return "EX"
    const first = user.firstName?.[0] || ""
    const last = user.lastName?.[0] || ""
    if (first || last) return (first + last).toUpperCase()
    return user.username?.slice(0, 2).toUpperCase() || "EX"
}

const SideBar = ({
    isSidebarOpen = false,
    onClose,
    onExpand,
    onCollapse,
    userData: userDataProp,
    isLoadingUser: isLoadingUserProp,
}) => {
    const navigate = useNavigate()
    const location = useLocation()
    const asideRef = useRef(null)
    const enterTimerRef = useRef(null)
    const leaveTimerRef = useRef(null)

    // Use parent-provided user profile when available; otherwise fetch locally
    const hasProvidedUser = userDataProp !== undefined
    const [localUserData, setLocalUserData] = useState(null)
    const [localIsLoadingUser, setLocalIsLoadingUser] = useState(!hasProvidedUser)
    const userData = hasProvidedUser ? userDataProp : localUserData
    const isLoadingUser = isLoadingUserProp !== undefined ? isLoadingUserProp : localIsLoadingUser
    const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false)
    const profileMenuRef = useRef(null)
    const profileButtonRef = useRef(null)

    // Sliding active-page indicator & speed-blitz transition state
    const navRef = useRef(null)
    const pillRef = useRef(null)
    const navItemRefs = useRef([])
    const prevActiveIndexRef = useRef(-1)
    const seqRef = useRef(0)
    const activeIndex = navItems.findIndex((item) => item.link === location.pathname)
    const [activeIndicator, setActiveIndicator] = useState({
        top: 0,
        height: 0,
        visible: false,
        blitz: null,
    })

    useLayoutEffect(() => {
        if (activeIndex === -1) {
            prevActiveIndexRef.current = -1
            setActiveIndicator((prev) => ({ ...prev, visible: false, blitz: null }))
            return
        }

        const el = navItemRefs.current[activeIndex]
        if (!el) return

        const toTop = el.offsetTop
        const toHeight = el.offsetHeight
        const prevIndex = prevActiveIndexRef.current
        prevActiveIndexRef.current = activeIndex

        if (prevIndex !== -1 && prevIndex !== activeIndex) {
            const prevEl = navItemRefs.current[prevIndex]
            let fromTop = prevEl ? prevEl.offsetTop : toTop
            let fromHeight = prevEl ? prevEl.offsetHeight : toHeight

            // If a rapid switch occurs mid-flight, launch from the pill's current rendered position
            if (pillRef.current && typeof window !== "undefined") {
                const computed = window.getComputedStyle(pillRef.current)
                const matrix = new DOMMatrixReadOnly(computed.transform)
                const liveTop = matrix.m42
                const liveHeight = parseFloat(computed.height)
                if (Number.isFinite(liveTop) && Math.abs(liveTop - toTop) > 2) {
                    fromTop = liveTop
                }
                if (Number.isFinite(liveHeight) && liveHeight > 0) {
                    fromHeight = liveHeight
                }
            }

            const delta = toTop - fromTop
            const distance = Math.abs(delta)
            const direction = delta >= 0 ? 1 : -1
            const durationMs = Math.round(Math.min(Math.max(290 + distance * 0.45, 320), 460))
            const stretchExtra = Math.min(distance * 0.62, 128)
            const stretchHeight = Math.round(Math.max(fromHeight, toHeight) + stretchExtra)
            const midTop = direction > 0
                ? fromTop + distance * 0.24
                : toTop + distance * 0.14
            const overshoot = direction * Math.min(Math.max(distance * 0.04, 2.5), 5.5)
            const overshootTop = toTop + overshoot
            const squashHeight = Math.max(toHeight - 3, 28)
            const trailTop = Math.min(fromTop, toTop)
            const trailHeight = distance + Math.max(fromHeight, toHeight)

            seqRef.current += 1
            setActiveIndicator({
                top: toTop,
                height: toHeight,
                visible: true,
                blitz: {
                    seq: seqRef.current,
                    fromIndex: prevIndex,
                    toIndex: activeIndex,
                    fromTop,
                    toTop,
                    fromHeight,
                    toHeight,
                    midTop,
                    stretchHeight,
                    overshootTop,
                    squashHeight,
                    trailTop,
                    trailHeight,
                    direction,
                    durationMs,
                },
            })
        } else {
            setActiveIndicator({
                top: toTop,
                height: toHeight,
                visible: true,
                blitz: null,
            })
        }

        if (typeof ResizeObserver === "undefined") return
        const observer = new ResizeObserver(() => {
            const currentEl = navItemRefs.current[activeIndex]
            if (!currentEl) return
            setActiveIndicator((prev) => {
                if (prev.top === currentEl.offsetTop && prev.height === currentEl.offsetHeight) {
                    return prev
                }
                return {
                    ...prev,
                    top: currentEl.offsetTop,
                    height: currentEl.offsetHeight,
                    blitz: null,
                }
            })
        })
        if (navRef.current) observer.observe(navRef.current)
        observer.observe(el)
        return () => observer.disconnect()
    }, [activeIndex])

    // Fetch authenticated profile details only when not supplied by parent layout
    useEffect(() => {
        if (hasProvidedUser) return

        const fetchUserData = async () => {
            const token = localStorage.getItem("token")
            if (!token) {
                setLocalIsLoadingUser(false)
                return
            }

            try {
                setLocalIsLoadingUser(true)
                const res = await fetch(getApiUrl("/api/profile/me"), {
                    headers: { Authorization: `Bearer ${token}` },
                })
                if (res.ok) {
                    const data = await res.json()
                    setLocalUserData(data.profile)
                } else {
                    const authRes = await fetch(getApiUrl("/api/auth/me"), {
                        headers: { Authorization: `Bearer ${token}` },
                    })
                    if (authRes.ok) {
                        const authData = await authRes.json()
                        setLocalUserData(authData.user)
                    }
                }
            } catch (err) {
                console.error("Failed to fetch user data for sidebar:", err)
            } finally {
                setLocalIsLoadingUser(false)
            }
        }

        fetchUserData()

        const handleProfileUpdate = (e) => {
            if (e.detail) {
                setLocalUserData((prev) => ({ ...prev, ...e.detail }))
            }
        }
        window.addEventListener("profile:updated", handleProfileUpdate)
        return () => window.removeEventListener("profile:updated", handleProfileUpdate)
    }, [hasProvidedUser])

    // Outside click & Escape listeners for the profile popover menu
    useEffect(() => {
        if (!isProfileMenuOpen) return

        const handlePointerDownOutside = (e) => {
            if (
                profileMenuRef.current &&
                !profileMenuRef.current.contains(e.target) &&
                profileButtonRef.current &&
                !profileButtonRef.current.contains(e.target)
            ) {
                setIsProfileMenuOpen(false)
            }
        }

        const handleKeyDown = (e) => {
            if (e.key === "Escape") {
                setIsProfileMenuOpen(false)
                profileButtonRef.current?.focus()
            }
        }

        document.addEventListener("pointerdown", handlePointerDownOutside)
        document.addEventListener("keydown", handleKeyDown)
        return () => {
            document.removeEventListener("pointerdown", handlePointerDownOutside)
            document.removeEventListener("keydown", handleKeyDown)
        }
    }, [isProfileMenuOpen])

    const clearTimers = useCallback(() => {
        if (enterTimerRef.current) {
            clearTimeout(enterTimerRef.current)
            enterTimerRef.current = null
        }
        if (leaveTimerRef.current) {
            clearTimeout(leaveTimerRef.current)
            leaveTimerRef.current = null
        }
    }, [])

    const handlePointerEnter = useCallback((e) => {
        // Only respond to mouse pointers to prevent synthetic touch events from sticking
        if (e.pointerType && e.pointerType !== "mouse") return

        // Cancel pending leave timer if any
        if (leaveTimerRef.current) {
            clearTimeout(leaveTimerRef.current)
            leaveTimerRef.current = null
        }

        if (isSidebarOpen) return

        if (!enterTimerRef.current) {
            enterTimerRef.current = setTimeout(() => {
                onExpand?.()
                enterTimerRef.current = null
            }, 120)
        }
    }, [isSidebarOpen, onExpand])

    const handlePointerLeave = useCallback((e) => {
        // Only respond to mouse pointers
        if (e.pointerType && e.pointerType !== "mouse") return

        // Cancel pending enter timer if any
        if (enterTimerRef.current) {
            clearTimeout(enterTimerRef.current)
            enterTimerRef.current = null
        }

        if (!isSidebarOpen) return
        if (isProfileMenuOpen) return

        if (!leaveTimerRef.current) {
            leaveTimerRef.current = setTimeout(() => {
                onCollapse?.()
                leaveTimerRef.current = null
            }, 200)
        }
    }, [isSidebarOpen, isProfileMenuOpen, onCollapse])

    // Expand when keyboard focus moves into the sidebar
    const handleFocus = useCallback(() => {
        clearTimers()
        if (!isSidebarOpen) {
            onExpand?.()
        }
    }, [clearTimers, isSidebarOpen, onExpand])

    // Collapse when keyboard focus leaves the sidebar entirely
    const handleBlur = useCallback((e) => {
        if (!asideRef.current?.contains(e.relatedTarget) && !isProfileMenuOpen) {
            clearTimers()
            if (isSidebarOpen) {
                onCollapse?.()
            }
        }
    }, [clearTimers, isSidebarOpen, isProfileMenuOpen, onCollapse])

    // Collapse when tapping or clicking outside the expanded sidebar
    useEffect(() => {
        if (!isSidebarOpen) return

        const handleOutsidePointer = (e) => {
            if (isProfileMenuOpen) return
            if (asideRef.current && !asideRef.current.contains(e.target)) {
                clearTimers()
                onCollapse?.()
                onClose?.()
            }
        }

        document.addEventListener("pointerdown", handleOutsidePointer)
        return () => {
            document.removeEventListener("pointerdown", handleOutsidePointer)
        }
    }, [isSidebarOpen, isProfileMenuOpen, onCollapse, onClose, clearTimers])

    // Clean up timers on unmount
    useEffect(() => {
        return () => {
            clearTimers()
        }
    }, [clearTimers])

    const handleNavigation = (item) => {
        navigate(item.link)
        // On mobile view (< 768px), close the drawer overlay
        if (typeof window !== "undefined" && window.innerWidth < 768) {
            if (onClose) onClose()
        }
    }

    const toggleProfileMenu = (e) => {
        e.stopPropagation()
        if (!isProfileMenuOpen) {
            if (!isSidebarOpen) {
                onExpand?.()
            }
            setIsProfileMenuOpen(true)
        } else {
            setIsProfileMenuOpen(false)
        }
    }

    const currentTab = location.pathname === "/profile"
        ? (new URLSearchParams(location.search).get("tab") || "overview")
        : "overview"

    const handleProfileSelectTab = (tabId) => {
        setIsProfileMenuOpen(false)
        if (location.pathname === "/profile" && currentTab === tabId) {
            return
        }
        navigate(`/profile?tab=${tabId}`)
        if (typeof window !== "undefined" && window.innerWidth < 768) {
            if (onClose) onClose()
        }
    }

    const handleOpenDocs = () => {
        setIsProfileMenuOpen(false)
        navigate("/docs")
        if (typeof window !== "undefined" && window.innerWidth < 768) {
            if (onClose) onClose()
        }
    }

    const fullName = userData
        ? [userData.firstName, userData.middleName, userData.lastName].filter(Boolean).join(" ") || userData.username || "Evolexa User"
        : "Evolexa User"

    const userEmail = userData?.email || (userData?.username ? `@${userData.username}` : "Job Tracker")

    const avatarSrc = userData?.avatarUrl
        ? (userData.avatarUrl.startsWith("http") ? userData.avatarUrl : getApiUrl(userData.avatarUrl))
        : null

    return (
        <>
            {/* Mobile Backdrop Overlay */}
            {isSidebarOpen && (
                <div
                    onClick={onClose}
                    className="md:hidden fixed inset-0 bg-canvas/80 backdrop-blur-sm z-40 transition-opacity"
                    aria-hidden="true"
                />
            )}

            {/* Sidebar Shell Container — Floating Obsidian Glass */}
            <aside
                ref={asideRef}
                onPointerEnter={handlePointerEnter}
                onPointerLeave={handlePointerLeave}
                onFocus={handleFocus}
                onBlur={handleBlur}
                aria-label="Sidebar Navigation"
                aria-expanded={isSidebarOpen}
                className={cn(
                    "fixed inset-y-0 left-0 z-50 flex flex-col justify-start items-center",
                    "glass-floating sidebar-shell text-ink transition-all duration-300 ease-in-out shrink-0 select-none",
                    "md:m-3 md:rounded-3xl md:h-[calc(100vh-1.5rem)]",
                    isSidebarOpen
                        ? "w-64 translate-x-0"
                        : "-translate-x-full md:translate-x-0 md:w-16"
                )}
            >
                {/* Logo */}
                <div className="logo overflow-hidden flex items-center justify-between px-4 h-16 w-full border-b border-border-subtle/80 shrink-0 md:rounded-t-3xl">
                    <div className="flex items-center">
                        {isSidebarOpen ? (
                            <BrandLogo variant="wordmark" className="h-5" />
                        ) : (
                            <BrandLogo className="h-8 w-8" />
                        )}
                    </div>
                    {onClose && (
                        <button
                            type="button"
                            onClick={onClose}
                            className="md:hidden bg-transparent text-ink-secondary hover:text-ink p-1.5 rounded-lg transition-all duration-200 ease-out hover:scale-125 motion-reduce:transition-none motion-reduce:transform-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                            aria-label="Close Sidebar"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    )}
                </div>

                {/* Navigation Links List */}
                <nav
                    ref={navRef}
                    className="links overflow-y-auto overflow-x-hidden scrollbar-subtle my-2 w-full"
                    aria-label="Main Navigation"
                >
                    <div className="relative flex flex-col justify-start w-full gap-1.5 px-2.5 py-2 overflow-hidden">
                        {/* Transient Speed-Blitz Effects (Trail, Speedlines, Impact Ripple) */}
                        {activeIndicator.visible && activeIndicator.blitz && (
                            <div
                                key={`fx-${activeIndicator.blitz.seq}`}
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-0 overflow-hidden z-0"
                                style={{
                                    "--blitz-duration": `${activeIndicator.blitz.durationMs}ms`,
                                    "--blitz-grad-dir": activeIndicator.blitz.direction > 0 ? "to bottom" : "to top",
                                }}
                            >
                                {/* Motion-blur ghost corridor */}
                                <div
                                    className="sidebar-blitz-trail absolute left-2.5 right-2.5 rounded-xl"
                                    style={{
                                        top: `${activeIndicator.blitz.trailTop}px`,
                                        height: `${activeIndicator.blitz.trailHeight}px`,
                                        transformOrigin: activeIndicator.blitz.direction > 0 ? "center bottom" : "center top",
                                    }}
                                />

                                {/* Left & Right kinetic speedlines */}
                                <div
                                    className="sidebar-blitz-speedline absolute left-[11px] w-[1.5px] rounded-full"
                                    style={{
                                        top: `${activeIndicator.blitz.trailTop}px`,
                                        height: `${activeIndicator.blitz.trailHeight}px`,
                                        transformOrigin: activeIndicator.blitz.direction > 0 ? "center bottom" : "center top",
                                        "--line-delay": "0ms",
                                    }}
                                />
                                <div
                                    className="sidebar-blitz-speedline absolute right-[11px] w-[1.5px] rounded-full"
                                    style={{
                                        top: `${activeIndicator.blitz.trailTop}px`,
                                        height: `${activeIndicator.blitz.trailHeight}px`,
                                        transformOrigin: activeIndicator.blitz.direction > 0 ? "center bottom" : "center top",
                                        "--line-delay": "28ms",
                                    }}
                                />

                                {/* Landing impact ripple */}
                                <div
                                    className="sidebar-blitz-ripple absolute left-2.5 right-2.5 rounded-xl"
                                    style={{
                                        top: `${activeIndicator.blitz.toTop}px`,
                                        height: `${activeIndicator.blitz.toHeight}px`,
                                    }}
                                />
                            </div>
                        )}

                        {/* Elastic Active Page Selector Pill + Subtle Ambient Glow + Specular Sheen */}
                        <div
                            ref={pillRef}
                            key={activeIndicator.blitz ? `pill-${activeIndicator.blitz.seq}` : "pill-static"}
                            aria-hidden="true"
                            className={cn(
                                "pointer-events-none absolute top-0 left-2.5 right-2.5 z-0 rounded-xl",
                                activeIndicator.blitz ? "sidebar-blitz-pill" : "sidebar-blitz-pill-idle",
                                activeIndicator.visible ? "opacity-100" : "opacity-0"
                            )}
                            style={
                                activeIndicator.blitz
                                    ? {
                                          transform: `translate3d(0, ${activeIndicator.blitz.toTop}px, 0)`,
                                          height: `${activeIndicator.blitz.toHeight}px`,
                                          "--blitz-duration": `${activeIndicator.blitz.durationMs}ms`,
                                          "--blitz-from-y": `${activeIndicator.blitz.fromTop}px`,
                                          "--blitz-mid-y": `${activeIndicator.blitz.midTop}px`,
                                          "--blitz-overshoot-y": `${activeIndicator.blitz.overshootTop}px`,
                                          "--blitz-to-y": `${activeIndicator.blitz.toTop}px`,
                                          "--blitz-from-h": `${activeIndicator.blitz.fromHeight}px`,
                                          "--blitz-stretch-h": `${activeIndicator.blitz.stretchHeight}px`,
                                          "--blitz-squash-h": `${activeIndicator.blitz.squashHeight}px`,
                                          "--blitz-to-h": `${activeIndicator.blitz.toHeight}px`,
                                      }
                                    : {
                                          transform: `translate3d(0, ${activeIndicator.top}px, 0)`,
                                          height: `${activeIndicator.height}px`,
                                      }
                            }
                        >
                            {/* Subtle ambient halo */}
                            <div
                                className={cn(
                                    "sidebar-blitz-halo absolute -inset-x-1 -inset-y-1.5 rounded-2xl",
                                    activeIndicator.blitz && "sidebar-blitz-halo-burst"
                                )}
                            />
                            {/* Solid theme-yellow pill body */}
                            <div className="sidebar-blitz-surface w-full h-full rounded-xl">
                                {activeIndicator.blitz && (
                                    <div className="sidebar-blitz-sheen absolute inset-0" />
                                )}
                            </div>
                        </div>

                        {navItems.map((item, index) => {
                            const isActive = index === activeIndex
                            const blitz = activeIndicator.blitz
                            const minIdx = blitz ? Math.min(blitz.fromIndex, blitz.toIndex) : -1
                            const maxIdx = blitz ? Math.max(blitz.fromIndex, blitz.toIndex) : -1
                            const isPassed = Boolean(blitz && index > minIdx && index < maxIdx)
                            const passDelay = isPassed
                                ? Math.abs(index - blitz.fromIndex) * 26
                                : 0

                            return (
                                <button
                                    key={item.title}
                                    ref={(el) => { navItemRefs.current[index] = el }}
                                    type="button"
                                    onClick={() => handleNavigation(item)}
                                    onMouseEnter={() => prefetchRoute(item.link)}
                                    onFocus={() => prefetchRoute(item.link)}
                                    title={!isSidebarOpen ? item.title : undefined}
                                    aria-label={item.title}
                                    aria-current={isActive ? "page" : undefined}
                                    className={cn(
                                        "group relative z-10 py-2.5 px-3 flex items-center text-sm sm:text-base rounded-xl text-left transition-colors duration-200 outline-none border border-transparent focus-visible:ring-2 focus-visible:ring-brand/50 hover:cursor-pointer",
                                        !isSidebarOpen && "md:justify-center md:px-0",
                                        isActive
                                            ? "bg-transparent text-brand-foreground font-display font-semibold"
                                            : "text-ink-secondary font-sans font-medium hover:text-ink hover:bg-surface-overlay/55"
                                    )}
                                >
                                    <span
                                        key={isPassed ? `pass-${blitz.seq}` : "item-inner"}
                                        style={
                                            isPassed
                                                ? {
                                                      "--pass-delay": `${passDelay}ms`,
                                                      "--pass-nudge": `${blitz.direction * 2.5}px`,
                                                  }
                                                : isActive && blitz
                                                  ? { "--icon-nudge": `${-blitz.direction * 4}px` }
                                                  : undefined
                                        }
                                        className={cn(
                                            "flex items-center gap-3 min-w-0 w-full",
                                            !isSidebarOpen && "md:justify-center",
                                            isPassed && "sidebar-item-pass"
                                        )}
                                    >
                                        <img
                                            key={isActive && blitz ? `icon-${blitz.seq}` : "icon"}
                                            src={item.icon}
                                            alt=""
                                            className={cn(
                                                "h-5 w-5 shrink-0 transition-[filter,opacity] duration-200",
                                                isActive
                                                    ? "sidebar-icon-active opacity-100"
                                                    : "sidebar-icon opacity-65 group-hover:opacity-100",
                                                isActive && blitz && "sidebar-icon-blitz"
                                            )}
                                        />
                                        {isSidebarOpen && (
                                            <span className="whitespace-nowrap truncate">{item.title}</span>
                                        )}
                                    </span>
                                </button>
                            )
                        })}
                    </div>
                </nav>

                {/* Footer User Info Indicator & Profile Popover Trigger */}
                <div className="relative mt-auto w-full p-2.5 border-t border-border-subtle/80 shrink-0 md:rounded-b-3xl">
                    {/* Expandable Profile Popover */}
                    {isProfileMenuOpen && (
                        <SidebarProfilePopover
                            popoverRef={profileMenuRef}
                            userData={userData}
                            isLoadingUser={isLoadingUser}
                            currentPath={location.pathname}
                            currentTab={currentTab}
                            onSelectTab={handleProfileSelectTab}
                            onOpenDocs={handleOpenDocs}
                        />
                    )}

                    {/* Bottom-most profile/avatar trigger button */}
                    <button
                        ref={profileButtonRef}
                        type="button"
                        onClick={toggleProfileMenu}
                        onMouseEnter={() => prefetchRoute("/profile")}
                        onFocus={() => prefetchRoute("/profile")}
                        aria-haspopup="menu"
                        aria-expanded={isProfileMenuOpen}
                        aria-label="User Profile & Account Menu"
                        title={!isSidebarOpen ? fullName : undefined}
                        className={cn(
                            "w-full flex items-center rounded-xl transition-colors duration-150 outline-none cursor-pointer focus-visible:ring-2 focus-visible:ring-brand/50 select-none",
                            isSidebarOpen
                                ? "gap-2.5 p-2 hover:bg-surface-overlay/60 text-left"
                                : "justify-center p-1.5 hover:bg-surface-overlay/60",
                            isProfileMenuOpen && "bg-surface-elevated/85"
                        )}
                    >
                        <UserAvatar
                            src={avatarSrc}
                            alt={fullName}
                            initials={getInitials(userData)}
                            sizeClass="w-8 h-8"
                            textSizeClass="text-sm"
                            fallbackClassName="bg-brand text-brand-foreground"
                        />

                        {isSidebarOpen && (
                            <>
                                <div className="flex flex-col min-w-0 flex-1">
                                    <span className="text-sm font-display font-bold text-ink truncate">
                                        {fullName}
                                    </span>
                                    <span className="text-xs text-ink-secondary font-medium truncate font-sans" title={userEmail}>
                                        {userEmail}
                                    </span>
                                </div>

                                <svg
                                    className={cn(
                                        "w-4 h-4 text-ink-secondary transition-transform duration-200 shrink-0",
                                        isProfileMenuOpen ? "rotate-180 text-brand" : ""
                                    )}
                                    fill="none"
                                    stroke="currentColor"
                                    viewBox="0 0 24 24"
                                    aria-hidden="true"
                                >
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 15l7-7 7 7" />
                                </svg>
                            </>
                        )}
                    </button>
                </div>
            </aside>
        </>
    )
}

export default SideBar
