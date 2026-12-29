import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react"
import { flushSync } from "react-dom"
import { useNavigate, useSearchParams } from "react-router-dom"
import LogoutModal from "../../components/dashboard_page/LogoutModal"
import DeleteResumeModal from "../../components/profile/DeleteResumeModal"
import UnsavedChangesModal from "../../components/profile/UnsavedChangesModal"
import ProfileOverviewTab from "../../components/profile/ProfileOverviewTab"
import EditProfileTab from "../../components/profile/EditProfileTab"
import AccountSecurityTab from "../../components/profile/AccountSecurityTab"
import { useSettings } from "../../hooks/useSettings"
import { useToast } from "../../hooks/useToast"
import { clearPromptStorageOnLogout } from "../../utils/promptStorage"
import { getApiUrl } from "../../utils/config"
import { cn } from "../../utils/cn"
import ThemeToggleButton from "../../components/shared/ThemeToggleButton"

const PROFILE_NAV_ITEMS = [
  {
    id: "overview",
    label: "Overview",
    icon: (
      <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
      </svg>
    ),
  },
  {
    id: "edit",
    label: "Edit Profile",
    icon: (
      <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
      </svg>
    ),
  },
  {
    id: "account",
    label: "Account & Security",
    icon: (
      <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
      </svg>
    ),
  },
]

const TAB_ORDER = {
  overview: 0,
  edit: 1,
  account: 2,
}

const ProfileHeader = () => (
  <div className="flex items-start justify-between gap-4">
    <div>
      <h1 className="font-display text-2xl sm:text-3xl text-ink font-bold tracking-tight">
        Profile & Account
      </h1>
      <p className="text-ink-secondary text-sm sm:text-base mt-1.5 font-sans leading-relaxed">
        Manage your developer identity, professional portfolio, resume, and security preferences.
      </p>
    </div>
    <ThemeToggleButton className="hidden md:inline-flex" />
  </div>
)

const Profile = () => {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const toast = useToast()

  // Workspace Navigation & Unsaved Changes
  const tabFromUrl = searchParams.get("tab")
  const initialTab = ["overview", "edit", "account"].includes(tabFromUrl) ? tabFromUrl : "overview"
  const [activeTab, setActiveTab] = useState(initialTab)
  const [slideDirection, setSlideDirection] = useState("forward")
  const [useFallbackSlide, setUseFallbackSlide] = useState(false)
  const [editFormResetKey, setEditFormResetKey] = useState(0)
  const [isDirty, setIsDirty] = useState(false)
  const [pendingTab, setPendingTab] = useState(null)
  const [showUnsavedModal, setShowUnsavedModal] = useState(false)
  const transitionSeqRef = useRef(0)
  const activeTransitionRef = useRef(null)
  const prevTabFromUrlRef = useRef(tabFromUrl)

  // Navbar sliding underline indicator state & refs
  const navTrackRef = useRef(null)
  const tabButtonRefs = useRef({})
  const [navIndicator, setNavIndicator] = useState({
    left: 0,
    width: 0,
    ready: false,
    animate: false,
  })
  const hasMeasuredNavRef = useRef(false)

  const measureNavIndicator = useCallback((tabId, shouldAnimate) => {
    const btn = tabButtonRefs.current[tabId]
    const track = navTrackRef.current
    if (!btn || !track) return null
    const btnRect = btn.getBoundingClientRect()
    const trackRect = track.getBoundingClientRect()
    const scaleX = track.offsetWidth > 0 ? trackRect.width / track.offsetWidth : 1
    return {
      left: (btnRect.left - trackRect.left) / scaleX - track.clientLeft + track.scrollLeft,
      width: btnRect.width / scaleX,
      ready: true,
      animate: shouldAnimate,
    }
  }, [])

  useLayoutEffect(() => {
    const next = measureNavIndicator(activeTab, hasMeasuredNavRef.current)
    hasMeasuredNavRef.current = true
    if (next) {
      setNavIndicator((prev) =>
        prev.ready && prev.left === next.left && prev.width === next.width
          ? prev
          : next
      )
    }

    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => {
      const resized = measureNavIndicator(activeTab, false)
      if (resized) {
        setNavIndicator((prev) =>
          prev.ready && prev.left === resized.left && prev.width === resized.width
            ? prev
            : resized
        )
      }
    })
    if (navTrackRef.current) observer.observe(navTrackRef.current)
    const activeBtn = tabButtonRefs.current[activeTab]
    if (activeBtn) observer.observe(activeBtn)
    return () => observer.disconnect()
  }, [activeTab, measureNavIndicator])

  // Switch tab with native CSS View Transitions API (unified track push-slide)
  const performTabSwitch = useCallback(
    (targetTab, { resetEditForm = false, syncUrl = true } = {}) => {
      if (targetTab === activeTab) return

      const nextOrder = TAB_ORDER[targetTab] ?? 0
      const currentOrder = TAB_ORDER[activeTab] ?? 0
      const direction = nextOrder >= currentOrder ? "forward" : "backward"
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
      const canUseVT =
        typeof document !== "undefined" &&
        typeof document.startViewTransition === "function" &&
        !prefersReduced
      // When View Transitions run, snap indicator inside flushSync so ::view-transition-group morphs it cleanly
      const nextIndicator = measureNavIndicator(targetTab, !canUseVT)

      const commitTabDOM = () => {
        setSlideDirection(direction)
        if (nextIndicator) {
          setNavIndicator(nextIndicator)
        }
        if (resetEditForm) {
          setEditFormResetKey((k) => k + 1)
        }
        setActiveTab(targetTab)
      }

      const commitUrl = () => {
        if (syncUrl && searchParams.get("tab") !== targetTab) {
          prevTabFromUrlRef.current = targetTab
          setSearchParams({ tab: targetTab }, { replace: true })
        }
      }

      if (canUseVT) {
        if (activeTransitionRef.current) {
          try {
            activeTransitionRef.current.skipTransition()
          } catch {
            // Safe to ignore if already finished
          }
        }
        const seq = ++transitionSeqRef.current
        document.documentElement.dataset.profileDir = direction

        const transition = document.startViewTransition(() => {
          flushSync(commitTabDOM)
        })
        activeTransitionRef.current = transition

        transition.finished.finally(() => {
          if (transitionSeqRef.current === seq) {
            delete document.documentElement.dataset.profileDir
            activeTransitionRef.current = null
            commitUrl()
          }
        })
      } else {
        setUseFallbackSlide(true)
        commitTabDOM()
        commitUrl()
      }
    },
    [activeTab, measureNavIndicator, searchParams, setSearchParams]
  )

  useEffect(() => {
    return () => {
      if (activeTransitionRef.current) {
        try {
          activeTransitionRef.current.skipTransition()
        } catch {
          // Ignore
        }
      }
      delete document.documentElement.dataset.profileDir
    }
  }, [])

  // Modals state
  const [showLogoutModal, setShowLogoutModal] = useState(false)
  const [showDeleteResumeModal, setShowDeleteResumeModal] = useState(false)
  const { returnPromptsEnabled, setReturnPromptsEnabled } = useSettings()

  // User profile state
  const [userData, setUserData] = useState(null)
  const [isLoadingUser, setIsLoadingUser] = useState(true)
  const [isSavingProfile, setIsSavingProfile] = useState(false)

  // Resume section state
  const [resume, setResume] = useState(null)
  const [isLoadingResume, setIsLoadingResume] = useState(true)
  const [isUploadingResume, setIsUploadingResume] = useState(false)
  const [isViewingResume, setIsViewingResume] = useState(false)
  const [isDeletingResume, setIsDeletingResume] = useState(false)
  const [selectedResumeFile, setSelectedResumeFile] = useState(null)
  const resumeFileInputRef = useRef(null)

  // 1. Fetch authenticated user profile data
  const fetchProfileData = useCallback(async () => {
    const token = localStorage.getItem("token")
    if (!token) {
      setIsLoadingUser(false)
      return
    }

    try {
      setIsLoadingUser(true)
      const res = await fetch(getApiUrl("/api/profile/me"), {
        headers: { Authorization: `Bearer ${token}` },
      })

      if (res.ok) {
        const data = await res.json()
        setUserData(data.profile)
        if (data.profile?.resume) {
          setResume(data.profile.resume)
        }
      } else {
        // Fallback to /api/auth/me if needed
        const authRes = await fetch(getApiUrl("/api/auth/me"), {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (authRes.ok) {
          const authData = await authRes.json()
          setUserData(authData.user)
        }
      }
    } catch (err) {
      console.error("Error fetching user profile data:", err)
    } finally {
      setIsLoadingUser(false)
    }
  }, [])

  // 2. Fetch authenticated user's resume metadata
  const fetchResume = useCallback(async () => {
    const token = localStorage.getItem("token")
    if (!token) {
      setIsLoadingResume(false)
      return
    }

    try {
      setIsLoadingResume(true)
      const res = await fetch(getApiUrl("/api/resume"), {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) {
        const data = await res.json()
        setResume(data.resume || null)
      } else {
        console.error("Failed to fetch resume metadata")
      }
    } catch (err) {
      console.error("Error fetching resume:", err)
    } finally {
      setIsLoadingResume(false)
    }
  }, [])

  useEffect(() => {
    fetchProfileData()
    fetchResume()
  }, [fetchProfileData, fetchResume])

  // Sync tab with URL query parameter only when URL actually changes (prevents bounce-back during deferred URL commit)
  useEffect(() => {
    if (tabFromUrl === prevTabFromUrlRef.current) return
    prevTabFromUrlRef.current = tabFromUrl
    if (
      tabFromUrl &&
      ["overview", "edit", "account"].includes(tabFromUrl) &&
      tabFromUrl !== activeTab
    ) {
      if (activeTab === "edit" && isDirty) {
        setPendingTab(tabFromUrl)
        setShowUnsavedModal(true)
        return
      }
      performTabSwitch(tabFromUrl, { syncUrl: false })
    }
  }, [tabFromUrl, activeTab, isDirty, performTabSwitch])

  // Tab change with dirty state guard
  const handleTabChange = useCallback((targetTab) => {
    if (activeTab === targetTab) return

    if (activeTab === "edit" && isDirty) {
      setPendingTab(targetTab)
      setShowUnsavedModal(true)
      return
    }

    performTabSwitch(targetTab)
  }, [activeTab, isDirty, performTabSwitch])

  const handleConfirmDiscard = () => {
    setIsDirty(false)
    setShowUnsavedModal(false)
    const target = pendingTab || "overview"
    setPendingTab(null)
    performTabSwitch(target, { resetEditForm: true })
  }

  const handleCancelDiscard = () => {
    setPendingTab(null)
    setShowUnsavedModal(false)
    if (searchParams.get("tab") !== activeTab) {
      setSearchParams({ tab: activeTab }, { replace: true })
    }
  }

  // Save profile changes (PUT /api/profile/me)
  const handleSaveProfile = async (payload) => {
    const token = localStorage.getItem("token")
    if (!token) {
      toast.error("Authentication required. Please sign in again.")
      return
    }

    try {
      setIsSavingProfile(true)
      const res = await fetch(getApiUrl("/api/profile/me"), {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      })

      const data = await res.json().catch(() => ({}))

      if (res.ok) {
        toast.success(data.message || "Profile updated successfully!")
        setUserData(data.profile)
        window.dispatchEvent(new CustomEvent("profile:updated", { detail: data.profile }))
        if (data.profile?.resume) {
          setResume(data.profile.resume)
        }
        setIsDirty(false)
        performTabSwitch("overview")
      } else {
        toast.error(data.message || "Failed to update profile.")
      }
    } catch (err) {
      console.error("Error updating profile:", err)
      toast.error("An error occurred while saving your profile. Please try again.")
    } finally {
      setIsSavingProfile(false)
    }
  }

  const handleCancelEdits = () => {
    if (isDirty) {
      setPendingTab("overview")
      setShowUnsavedModal(true)
    } else {
      performTabSwitch("overview")
    }
  }

  // Resume file selection & upload handlers
  const handleResumeFileSelect = (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    const isPdf = file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf"
    if (!isPdf) {
      toast.error("Only PDF files are supported.")
      if (resumeFileInputRef.current) resumeFileInputRef.current.value = ""
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("File size exceeds the 5 MB limit.")
      if (resumeFileInputRef.current) resumeFileInputRef.current.value = ""
      return
    }

    if (file.size === 0) {
      toast.error("Selected file is empty.")
      if (resumeFileInputRef.current) resumeFileInputRef.current.value = ""
      return
    }

    setSelectedResumeFile(file)
  }

  const handleCancelSelectedResume = () => {
    setSelectedResumeFile(null)
    if (resumeFileInputRef.current) resumeFileInputRef.current.value = ""
  }

  const handleUploadResume = async () => {
    if (!selectedResumeFile) return
    const token = localStorage.getItem("token")
    if (!token) {
      toast.error("Authentication required. Please sign in again.")
      return
    }

    try {
      setIsUploadingResume(true)
      const formData = new FormData()
      formData.append("resume", selectedResumeFile)

      const res = await fetch(getApiUrl("/api/resume"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      })

      const data = await res.json().catch(() => ({}))

      if (res.ok) {
        toast.success(data.message || (resume ? "Resume replaced successfully" : "Resume uploaded successfully"))
        setResume(data.resume)
        setSelectedResumeFile(null)
        if (resumeFileInputRef.current) resumeFileInputRef.current.value = ""
      } else {
        toast.error(data.message || "Failed to upload resume.")
      }
    } catch (err) {
      console.error("Upload error:", err)
      toast.error("An error occurred while uploading. Please try again.")
    } finally {
      setIsUploadingResume(false)
    }
  }

  const handleViewResume = async () => {
    const token = localStorage.getItem("token")
    if (!token) {
      toast.error("Authentication required. Please sign in again.")
      return
    }

    try {
      setIsViewingResume(true)
      const res = await fetch(getApiUrl("/api/resume/file"), {
        headers: { Authorization: `Bearer ${token}` },
      })

      if (!res.ok) {
        let msg = "Failed to load resume"
        try {
          const errData = await res.json()
          if (errData.message) msg = errData.message
        } catch {
          // Fallback
        }
        toast.error(msg)
        return
      }

      const blob = await res.blob()
      const pdfBlob = new Blob([blob], { type: "application/pdf" })
      const blobUrl = URL.createObjectURL(pdfBlob)

      const win = window.open(blobUrl, "_blank")
      if (!win) {
        toast.info("Pop-up blocked. Please allow pop-ups to view the resume.")
      }

      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
    } catch (err) {
      console.error("View resume error:", err)
      toast.error("Could not retrieve resume. Please try again.")
    } finally {
      setIsViewingResume(false)
    }
  }

  const handleDeleteResume = async () => {
    const token = localStorage.getItem("token")
    if (!token) {
      toast.error("Authentication required. Please sign in again.")
      setShowDeleteResumeModal(false)
      return
    }

    try {
      setIsDeletingResume(true)
      const res = await fetch(getApiUrl("/api/resume"), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      })

      const data = await res.json().catch(() => ({}))

      if (res.ok) {
        toast.success(data.message || "Resume removed successfully.")
        setResume(null)
        setSelectedResumeFile(null)
        if (resumeFileInputRef.current) resumeFileInputRef.current.value = ""
        setShowDeleteResumeModal(false)
      } else {
        toast.error(data.message || "Failed to remove resume.")
      }
    } catch (err) {
      console.error("Delete resume error:", err)
      toast.error("An error occurred while removing the resume. Please try again.")
    } finally {
      setIsDeletingResume(false)
    }
  }

  const handleConfirmLogout = () => {
    clearPromptStorageOnLogout()
    localStorage.removeItem("token")
    setShowLogoutModal(false)
    navigate("/login")
  }

  return (
    <>
      <main
        className="flex-1 min-h-0 flex flex-col px-4 pt-4 sm:px-6 sm:pt-6 lg:px-8 lg:pt-8 pb-4 sm:pb-6 lg:pb-4 overflow-y-auto lg:overflow-hidden custom-scrollbar"
      >
        <div className="w-full max-w-6xl mx-auto flex flex-col gap-5 sm:gap-6 lg:flex-1 lg:min-h-0">
          <div className="shrink-0">
            <ProfileHeader />
          </div>

          {/* Profile Horizontal Navbar — Open Hairline Track + Sliding Solar Underline */}
          <nav
            ref={navTrackRef}
            className="shrink-0 relative flex items-center gap-1 sm:gap-2 w-full border-b border-border-subtle/80 overflow-x-auto overflow-y-hidden scrollbar-rail flex-nowrap"
            role="tablist"
            aria-label="Profile navigation sections"
          >
            {/* Sliding Active Beam + Upward Ambient Veil */}
            <div
              aria-hidden="true"
              className={cn(
                "profile-nav-indicator pointer-events-none absolute bottom-0 left-0 z-0",
                navIndicator.animate && "transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
                navIndicator.ready ? "opacity-100" : "opacity-0"
              )}
              style={{
                transform: `translate3d(${navIndicator.left}px, 0, 0)`,
                width: `${navIndicator.width}px`,
              }}
            >
              <div className="profile-nav-veil h-9 w-full" />
              <div className="profile-nav-beam h-[2.5px] w-full rounded-t-full" />
            </div>

            {PROFILE_NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id

              return (
                <button
                  key={item.id}
                  ref={(el) => { tabButtonRefs.current[item.id] = el }}
                  role="tab"
                  id={`profile-tab-${item.id}`}
                  aria-selected={isActive}
                  aria-controls={`profile-panel-${item.id}`}
                  type="button"
                  onClick={() => handleTabChange(item.id)}
                  className={cn(
                    "group relative z-10 flex items-center justify-center gap-2 px-2.5 sm:px-3.5 pb-3.5 pt-2 whitespace-nowrap text-center transition-colors duration-200 outline-none cursor-pointer select-none",
                    "focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:rounded-md",
                    "after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-ink/25 after:origin-center after:scale-x-0 after:transition-transform after:duration-200",
                    !isActive && "hover:after:scale-x-100",
                    isActive
                      ? "text-ink font-display font-semibold"
                      : "text-ink-secondary hover:text-ink font-display font-medium"
                  )}
                >
                  <span
                    className={cn(
                      "shrink-0 transition-colors duration-200",
                      isActive
                        ? "text-brand"
                        : "text-ink-secondary group-hover:text-ink"
                    )}
                  >
                    {item.icon}
                  </span>

                  <span className="inline-grid justify-items-center text-sm sm:text-base tracking-tight">
                    <span className="col-start-1 row-start-1 font-semibold invisible pointer-events-none select-none" aria-hidden="true">
                      {item.label}
                    </span>
                    <span className="col-start-1 row-start-1">
                      {item.label}
                    </span>
                  </span>
                </button>
              )
            })}
          </nav>

          {/* Tab Content with CSS View Transitions Slide-Out / Slide-In (Consistent max-w-6xl frame) */}
          <div className="w-full profile-tab-viewport lg:flex-1 lg:min-h-0">
            {/* 1. Overview Tab */}
            <div
              id="profile-panel-overview"
              role="tabpanel"
              aria-labelledby="profile-tab-overview"
              aria-hidden={activeTab !== "overview"}
              className={cn(
                "w-full profile-tab-panel lg:h-full",
                activeTab === "overview"
                  ? (useFallbackSlide
                      ? (slideDirection === "forward"
                          ? "animate-profile-slide-forward"
                          : "animate-profile-slide-backward")
                      : "block")
                  : "hidden"
              )}
            >
              <ProfileOverviewTab
                userData={userData}
                isLoadingUser={isLoadingUser}
                resume={resume}
                isLoadingResume={isLoadingResume}
                isUploadingResume={isUploadingResume}
                isViewingResume={isViewingResume}
                isDeletingResume={isDeletingResume}
                selectedResumeFile={selectedResumeFile}
                onSelectResumeFile={handleResumeFileSelect}
                onCancelSelectedResume={handleCancelSelectedResume}
                onUploadResume={handleUploadResume}
                onViewResume={handleViewResume}
                onRequestDeleteResume={() => setShowDeleteResumeModal(true)}
                resumeFileInputRef={resumeFileInputRef}
                returnPromptsEnabled={returnPromptsEnabled}
                onToggleReturnPrompts={() => setReturnPromptsEnabled(!returnPromptsEnabled)}
                onRequestSignOut={() => setShowLogoutModal(true)}
                onNavigateToEdit={(anchorId) => {
                  handleTabChange("edit")
                  if (anchorId) {
                    setTimeout(() => {
                      const el = document.getElementById(anchorId)
                      if (el) {
                        el.scrollIntoView({ behavior: "smooth", block: "start" })
                      }
                    }, 360)
                  }
                }}
              />
            </div>

            {/* 2. Edit Profile Tab */}
            <div
              id="profile-panel-edit"
              role="tabpanel"
              aria-labelledby="profile-tab-edit"
              aria-hidden={activeTab !== "edit"}
              className={cn(
                "w-full profile-tab-panel lg:h-full",
                activeTab === "edit"
                  ? (useFallbackSlide
                      ? (slideDirection === "forward"
                          ? "animate-profile-slide-forward"
                          : "animate-profile-slide-backward")
                      : "block")
                  : "hidden"
              )}
            >
              <EditProfileTab
                key={editFormResetKey}
                initialData={userData}
                isActive={activeTab === "edit"}
                onSaveProfile={handleSaveProfile}
                onCancelEdits={handleCancelEdits}
                isSaving={isSavingProfile}
                isDirty={isDirty}
                setIsDirty={setIsDirty}
                onAvatarUploaded={(newUrl) => {
                  setUserData((prev) => ({ ...prev, avatarUrl: newUrl }))
                  window.dispatchEvent(new CustomEvent("profile:updated", { detail: { avatarUrl: newUrl } }))
                }}
              />
            </div>

            {/* 3. Account & Security Tab */}
            <div
              id="profile-panel-account"
              role="tabpanel"
              aria-labelledby="profile-tab-account"
              aria-hidden={activeTab !== "account"}
              className={cn(
                "w-full profile-tab-panel lg:h-full lg:overflow-y-auto custom-scrollbar lg:pr-2 lg:pb-8",
                activeTab === "account"
                  ? (useFallbackSlide
                      ? (slideDirection === "forward"
                          ? "animate-profile-slide-forward"
                          : "animate-profile-slide-backward")
                      : "block")
                  : "hidden"
              )}
            >
              <AccountSecurityTab
                userData={userData}
                returnPromptsEnabled={returnPromptsEnabled}
                onToggleReturnPrompts={() => setReturnPromptsEnabled(!returnPromptsEnabled)}
                onRequestSignOut={() => setShowLogoutModal(true)}
                onPasswordChanged={(newTimestamp) => {
                  setUserData((prev) => ({
                    ...prev,
                    passwordChangedAt: newTimestamp,
                  }))
                }}
              />
            </div>
          </div>
        </div>
      </main>

      {/* Delete Resume Modal */}
      <DeleteResumeModal
        isOpen={showDeleteResumeModal}
        onClose={() => setShowDeleteResumeModal(false)}
        onConfirm={handleDeleteResume}
        isDeleting={isDeletingResume}
        filename={resume?.filename}
      />

      {/* Unsaved Changes Confirmation Modal */}
      <UnsavedChangesModal
        isOpen={showUnsavedModal}
        onConfirmDiscard={handleConfirmDiscard}
        onCancel={handleCancelDiscard}
      />

      {/* Logout Modal */}
      <LogoutModal
        isOpen={showLogoutModal}
        onClose={() => setShowLogoutModal(false)}
        onConfirm={handleConfirmLogout}
      />
    </>
  )
}

export default Profile
