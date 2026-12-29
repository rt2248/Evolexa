import React, { useState, useRef, useEffect, useCallback, useMemo } from "react"
import { createPortal } from "react-dom"
import Input from "../shared/Input"
import Button from "../shared/Button"
import ToggleSwitch from "../shared/ToggleSwitch"
import UserAvatar from "../shared/UserAvatar"
import AvatarPreviewModal from "./AvatarPreviewModal"
import AvatarCropModal from "./AvatarCropModal"
import { cn } from "../../utils/cn"
import { useToast } from "../../hooks/useToast"
import { getApiUrl } from "../../utils/config"
import { calculateProfileCompleteness } from "../../utils/profileCompleteness"
import { validateAvatarFile } from "../../utils/imageCrop"

const getInitials = (first, last, username) => {
  const f = first?.[0] || ""
  const l = last?.[0] || ""
  if (f || l) return (f + l).toUpperCase()
  return username?.slice(0, 2).toUpperCase() || "EV"
}

const DEFAULT_LINK_PLACEHOLDERS = [
  "https://yourportfolio.dev",
  "https://github.com/username",
  "https://linkedin.com/in/username",
  "https://x.com/handle",
]
const MAX_TOTAL_LINKS = 24 // 4 default slots + up to 20 custom links

const buildInitialLinks = (data) => {
  const social = data?.socialLinks || {}
  const base = [
    social.portfolio || data?.portfolioUrl || "",
    social.github || data?.githubUrl || "",
    social.linkedin || data?.linkedinUrl || "",
    social.twitter || data?.twitterUrl || "",
  ]
  const extras = Array.isArray(data?.customLinks)
    ? data.customLinks.filter((u) => typeof u === "string")
    : []
  return [...base, ...extras]
}

const VISIBILITY_FIELDS = [
  { key: "headline", label: "Headline", desc: "Role title and specialty" },
  { key: "bio", label: "Bio", desc: "Summary and background" },
  { key: "avatar", label: "Photo", desc: "Profile picture" },
  { key: "location", label: "Location", desc: "City or country · Off by default" },
  { key: "portfolio", label: "Primary Link", desc: "First link slot URL" },
  { key: "socialLinks", label: "Other Links", desc: "Remaining profile and custom URLs" },
  { key: "skills", label: "Skills", desc: "Technical skill list" },
  { key: "experience", label: "Experience", desc: "Work history timeline" },
  { key: "email", label: "Email", desc: "Direct address · Off by default" },
  { key: "resume", label: "Resume", desc: "Document metadata · Off by default" },
]

const EditProfileTab = ({
  initialData,
  onSaveProfile,
  onCancelEdits,
  isSaving,
  isDirty,
  setIsDirty,
  onAvatarUploaded,
  isActive = true,
}) => {
  const toast = useToast()

  // Form State
  const [formData, setFormData] = useState({
    firstName: "",
    middleName: "",
    lastName: "",
    headline: "",
    bio: "",
    location: "",
    avatarUrl: "",
    links: ["", "", "", ""],
    skills: [],
    experience: [],
    isPublicProfile: false,
    visibilitySettings: {
      email: false,
      resume: false,
      location: false,
      headline: true,
      bio: true,
      avatar: true,
      portfolio: true,
      socialLinks: true,
      skills: true,
      experience: true,
    },
  })

  // Skill input state
  const [skillInput, setSkillInput] = useState("")

  // Avatar preview, crop, menu & remove state
  const [cropSession, setCropSession] = useState(null)
  const [showAvatarPreview, setShowAvatarPreview] = useState(false)
  const [isPhotoMenuOpen, setIsPhotoMenuOpen] = useState(false)
  const [editIconPulseSeq, setEditIconPulseSeq] = useState(0)
  const [isPhotoMenuRendered, setIsPhotoMenuRendered] = useState(false)
  const [isPhotoMenuVisible, setIsPhotoMenuVisible] = useState(false)
  const [photoMenuPos, setPhotoMenuPos] = useState({ top: 0, left: 0, placement: "right" })
  const [isSaveBarRendered, setIsSaveBarRendered] = useState(false)
  const [isSaveBarVisible, setIsSaveBarVisible] = useState(false)
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false)
  const [isRemovingAvatar, setIsRemovingAvatar] = useState(false)
  const avatarInputRef = useRef(null)
  const photoMenuRef = useRef(null)
  const photoMenuBtnRef = useRef(null)
  const hasInitializedRef = useRef(false)
  const initialDataRef = useRef(initialData)
  initialDataRef.current = initialData

  const updatePhotoMenuPosition = useCallback(() => {
    const btn = photoMenuBtnRef.current
    if (!btn) return
    const rect = btn.getBoundingClientRect()
    const menuWidth = 160
    const gap = 10
    const pad = 12
    const rightSpace = window.innerWidth - rect.right - gap - pad

    if (rightSpace >= menuWidth) {
      setPhotoMenuPos({
        top: Math.max(pad, Math.min(rect.top - 4, window.innerHeight - 160)),
        left: rect.right + gap,
        placement: "right",
      })
    } else {
      setPhotoMenuPos({
        top: Math.min(rect.bottom + 8, window.innerHeight - 160),
        left: Math.max(pad, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - pad)),
        placement: "bottom",
      })
    }
  }, [])

  // Smooth mount/unmount lifecycle for avatar menu enter & exit transitions
  useEffect(() => {
    let raf1 = 0
    let raf2 = 0
    let timer = 0

    if (isPhotoMenuOpen) {
      updatePhotoMenuPosition()
      setIsPhotoMenuRendered(true)
      // Two rAF ticks ensure the browser paints the initial closed frame before transitioning in
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setIsPhotoMenuVisible(true)
        })
      })
    } else if (isPhotoMenuRendered) {
      setIsPhotoMenuVisible(false)
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
      timer = window.setTimeout(() => {
        setIsPhotoMenuRendered(false)
      }, prefersReduced ? 0 : 180)
    }

    return () => {
      if (raf1) cancelAnimationFrame(raf1)
      if (raf2) cancelAnimationFrame(raf2)
      if (timer) clearTimeout(timer)
    }
  }, [isPhotoMenuOpen, isPhotoMenuRendered, updatePhotoMenuPosition])

  // Smooth mount/unmount lifecycle for the unsaved-changes save pop-up
  const shouldShowSaveBar = Boolean(isDirty && isActive)
  useEffect(() => {
    let raf1 = 0
    let raf2 = 0
    let timer = 0

    if (shouldShowSaveBar) {
      setIsSaveBarRendered(true)
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setIsSaveBarVisible(true)
        })
      })
    } else if (isSaveBarRendered) {
      setIsSaveBarVisible(false)
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
      timer = window.setTimeout(() => {
        setIsSaveBarRendered(false)
      }, prefersReduced ? 0 : 220)
    }

    return () => {
      if (raf1) cancelAnimationFrame(raf1)
      if (raf2) cancelAnimationFrame(raf2)
      if (timer) clearTimeout(timer)
    }
  }, [shouldShowSaveBar, isSaveBarRendered])

  // Outside click, Escape, scroll & resize handling for the avatar action menu
  useEffect(() => {
    if (!isPhotoMenuOpen) return

    const handlePointerDownOutside = (e) => {
      if (
        photoMenuRef.current &&
        !photoMenuRef.current.contains(e.target) &&
        photoMenuBtnRef.current &&
        !photoMenuBtnRef.current.contains(e.target)
      ) {
        setIsPhotoMenuOpen(false)
      }
    }

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setIsPhotoMenuOpen(false)
        photoMenuBtnRef.current?.focus()
      }
    }

    const handleScrollOrResize = (e) => {
      if (e.type === "resize") {
        updatePhotoMenuPosition()
      } else {
        setIsPhotoMenuOpen(false)
      }
    }

    document.addEventListener("pointerdown", handlePointerDownOutside)
    document.addEventListener("keydown", handleKeyDown)
    window.addEventListener("resize", handleScrollOrResize)
    window.addEventListener("scroll", handleScrollOrResize, true)
    return () => {
      document.removeEventListener("pointerdown", handlePointerDownOutside)
      document.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("resize", handleScrollOrResize)
      window.removeEventListener("scroll", handleScrollOrResize, true)
    }
  }, [isPhotoMenuOpen, updatePhotoMenuPosition])

  // Initialize form from saved profile once, without wiping out unsaved changes on subsequent avatar updates
  useEffect(() => {
    if (!initialData) return

    if (!hasInitializedRef.current) {
      const vis = initialData.visibilitySettings || {}

      setFormData({
        firstName: initialData.firstName || "",
        middleName: initialData.middleName || "",
        lastName: initialData.lastName || "",
        headline: initialData.headline || "",
        bio: initialData.bio || "",
        location: initialData.location || "",
        avatarUrl: initialData.avatarUrl || "",
        links: buildInitialLinks(initialData),
        skills: Array.isArray(initialData.skills) ? [...initialData.skills] : [],
        experience: Array.isArray(initialData.experience)
          ? initialData.experience.map((e) => ({ ...e }))
          : [],
        isPublicProfile: Boolean(initialData.isPublicProfile),
        visibilitySettings: {
          email: Boolean(vis.email),
          resume: Boolean(vis.resume),
          location: Boolean(vis.location),
          headline: vis.headline !== undefined ? Boolean(vis.headline) : true,
          bio: vis.bio !== undefined ? Boolean(vis.bio) : true,
          avatar: vis.avatar !== undefined ? Boolean(vis.avatar) : true,
          portfolio: vis.portfolio !== undefined ? Boolean(vis.portfolio) : true,
          socialLinks: vis.socialLinks !== undefined ? Boolean(vis.socialLinks) : true,
          skills: vis.skills !== undefined ? Boolean(vis.skills) : true,
          experience: vis.experience !== undefined ? Boolean(vis.experience) : true,
        },
      })
      setIsDirty(false)
      hasInitializedRef.current = true
    } else {
      // If initialData.avatarUrl changed externally (e.g. upload/delete committed), synchronize avatarUrl only
      setFormData((prev) => {
        if (prev.avatarUrl !== (initialData.avatarUrl || "")) {
          return { ...prev, avatarUrl: initialData.avatarUrl || "" }
        }
        return prev
      })
    }
  }, [initialData, setIsDirty])

  // Check dirty state against initialData
  const checkDirtyState = useCallback((current) => {
    const baseData = initialDataRef.current
    if (!baseData) return false

    const initialVis = baseData.visibilitySettings || {}
    const initialLinks = buildInitialLinks(baseData)
    const normalizedCurrentLinks = (current.links || []).map((u) => (u || "").trim())
    const normalizedInitialLinks = initialLinks.map((u) => (u || "").trim())

    const isDifferent =
      (current.firstName || "") !== (baseData.firstName || "") ||
      (current.middleName || "") !== (baseData.middleName || "") ||
      (current.lastName || "") !== (baseData.lastName || "") ||
      (current.headline || "") !== (baseData.headline || "") ||
      (current.bio || "") !== (baseData.bio || "") ||
      (current.location || "") !== (baseData.location || "") ||
      JSON.stringify(normalizedCurrentLinks) !== JSON.stringify(normalizedInitialLinks) ||
      Boolean(current.isPublicProfile) !== Boolean(baseData.isPublicProfile) ||
      JSON.stringify(current.skills) !== JSON.stringify(baseData.skills || []) ||
      JSON.stringify(current.experience) !== JSON.stringify(baseData.experience || []) ||
      JSON.stringify(current.visibilitySettings) !== JSON.stringify({
        email: Boolean(initialVis.email),
        resume: Boolean(initialVis.resume),
        location: Boolean(initialVis.location),
        headline: initialVis.headline !== undefined ? Boolean(initialVis.headline) : true,
        bio: initialVis.bio !== undefined ? Boolean(initialVis.bio) : true,
        avatar: initialVis.avatar !== undefined ? Boolean(initialVis.avatar) : true,
        portfolio: initialVis.portfolio !== undefined ? Boolean(initialVis.portfolio) : true,
        socialLinks: initialVis.socialLinks !== undefined ? Boolean(initialVis.socialLinks) : true,
        skills: initialVis.skills !== undefined ? Boolean(initialVis.skills) : true,
        experience: initialVis.experience !== undefined ? Boolean(initialVis.experience) : true,
      })

    setIsDirty(isDifferent)
  }, [setIsDirty])

  // Clean up crop session object URL on change or unmount
  useEffect(() => {
    const activeUrl = cropSession?.url
    return () => {
      if (activeUrl) {
        URL.revokeObjectURL(activeUrl)
      }
    }
  }, [cropSession])

  // Handle avatar file selection: validate upfront and open crop workspace
  const handleAvatarSelect = (e) => {
    const file = e.target.files?.[0]
    if (avatarInputRef.current) avatarInputRef.current.value = ""
    if (!file) return

    const validation = validateAvatarFile(file)
    if (!validation.valid) {
      toast.error(validation.error)
      return
    }

    const previewUrl = URL.createObjectURL(file)
    setCropSession({
      url: previewUrl,
      fileName: file.name,
      preferredMimeType: file.type,
    })
  }

  const handleCancelCrop = useCallback(() => {
    if (isUploadingAvatar) return
    setCropSession(null)
  }, [isUploadingAvatar])

  // Upload cropped avatar file to existing backend endpoint
  const handleConfirmCropUpload = async (croppedFile) => {
    if (!croppedFile || isUploadingAvatar) return
    const token = localStorage.getItem("token")
    if (!token) {
      toast.error("Authentication required. Please sign in again.")
      return
    }

    try {
      setIsUploadingAvatar(true)
      const formDataUpload = new FormData()
      formDataUpload.append("avatar", croppedFile)

      const res = await fetch(getApiUrl("/api/profile/avatar"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formDataUpload,
      })

      const data = await res.json().catch(() => ({}))

      if (res.ok) {
        toast.success(data.message || "Avatar uploaded successfully!")
        setFormData((prev) => ({ ...prev, avatarUrl: data.avatarUrl }))
        onAvatarUploaded?.(data.avatarUrl)
        setCropSession(null)
      } else {
        toast.error(data.message || "Failed to upload avatar.")
      }
    } catch (err) {
      console.error("Avatar upload error:", err)
      toast.error("An error occurred while uploading avatar. Please try again.")
    } finally {
      setIsUploadingAvatar(false)
    }
  }

  // Remove avatar from backend immediately (preserving unsaved form inputs)
  const handleRemoveAvatar = async () => {
    const token = localStorage.getItem("token")
    if (!token) {
      toast.error("Authentication required. Please sign in again.")
      return
    }

    try {
      setIsRemovingAvatar(true)
      const res = await fetch(getApiUrl("/api/profile/avatar"), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      })

      const data = await res.json().catch(() => ({}))

      if (res.ok) {
        toast.success(data.message || "Avatar removed successfully.")
        setFormData((prev) => ({ ...prev, avatarUrl: "" }))
        onAvatarUploaded?.(null)
      } else {
        toast.error(data.message || "Failed to remove avatar.")
      }
    } catch (err) {
      console.error("Avatar remove error:", err)
      toast.error("An error occurred while removing avatar. Please try again.")
    } finally {
      setIsRemovingAvatar(false)
    }
  }

  // Field change handler
  const handleFieldChange = (field, value) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value }
      checkDirtyState(next)
      return next
    })
  }

  // Visibility toggle handler
  const handleVisibilityToggle = (key) => {
    setFormData((prev) => {
      const next = {
        ...prev,
        visibilitySettings: {
          ...prev.visibilitySettings,
          [key]: !prev.visibilitySettings[key],
        },
      }
      checkDirtyState(next)
      return next
    })
  }

  // Link handlers (4 default unrestricted slots + expandable custom links)
  const handleUpdateLink = (index, value) => {
    const nextLinks = formData.links.map((link, i) => (i === index ? value : link))
    handleFieldChange("links", nextLinks)
  }

  const handleAddLink = () => {
    if (formData.links.length >= MAX_TOTAL_LINKS) {
      toast.error(`Maximum ${MAX_TOTAL_LINKS} links supported.`)
      return
    }
    handleFieldChange("links", [...formData.links, ""])
  }

  const handleRemoveLink = (index) => {
    if (index < DEFAULT_LINK_PLACEHOLDERS.length) return
    const nextLinks = formData.links.filter((_, i) => i !== index)
    handleFieldChange("links", nextLinks)
  }

  // Skills handlers
  const handleAddSkill = () => {
    const trimmed = skillInput.trim()
    if (!trimmed) return

    if (formData.skills.includes(trimmed)) {
      toast.info("This skill is already in your list.")
      return
    }

    if (formData.skills.length >= 100) {
      toast.error("Maximum 100 skills supported.")
      return
    }

    const nextSkills = [...formData.skills, trimmed]
    setSkillInput("")
    handleFieldChange("skills", nextSkills)
  }

  const handleRemoveSkill = (skillToRemove) => {
    const nextSkills = formData.skills.filter((s) => s !== skillToRemove)
    handleFieldChange("skills", nextSkills)
  }

  // Experience handlers
  const handleAddExperience = () => {
    if (formData.experience.length >= 50) {
      toast.error("Maximum 50 experience entries supported.")
      return
    }

    const newExp = {
      company: "",
      title: "",
      location: "",
      startDate: "",
      endDate: "",
      current: false,
      description: "",
    }
    handleFieldChange("experience", [...formData.experience, newExp])
  }

  const handleUpdateExperience = (index, field, value) => {
    const updated = formData.experience.map((exp, i) => {
      if (i !== index) return exp
      const nextExp = { ...exp, [field]: value }
      if (field === "current" && value === true) {
        nextExp.endDate = ""
      }
      return nextExp
    })
    handleFieldChange("experience", updated)
  }

  const handleRemoveExperience = (index) => {
    const filtered = formData.experience.filter((_, i) => i !== index)
    handleFieldChange("experience", filtered)
  }

  // Jump smoothly to a section inside the form
  const handleJumpToSection = (sectionId) => {
    const el = document.getElementById(sectionId)
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" })
    }
  }

  // Form Submission
  const handleSubmit = (e) => {
    e.preventDefault()

    if (!formData.firstName.trim()) {
      toast.error("First name is required.")
      return
    }
    if (!formData.lastName.trim()) {
      toast.error("Last name is required.")
      return
    }

    const trimmedLinks = formData.links.map((u) => (u || "").trim())

    // Prepare payload matching backend allowlist
    const payload = {
      firstName: formData.firstName.trim(),
      middleName: formData.middleName ? formData.middleName.trim() : null,
      lastName: formData.lastName.trim(),
      headline: formData.headline ? formData.headline.trim() : null,
      bio: formData.bio ? formData.bio.trim() : null,
      location: formData.location ? formData.location.trim() : null,
      portfolioUrl: trimmedLinks[0] || null,
      githubUrl: trimmedLinks[1] || null,
      linkedinUrl: trimmedLinks[2] || null,
      twitterUrl: trimmedLinks[3] || null,
      customLinks: trimmedLinks.slice(4).filter(Boolean),
      skills: formData.skills,
      experience: formData.experience,
      isPublicProfile: formData.isPublicProfile,
      visibilitySettings: formData.visibilitySettings,
    }

    onSaveProfile(payload)
  }

  const currentDisplayAvatar = formData.avatarUrl
    ? (formData.avatarUrl.startsWith("http") ? formData.avatarUrl : getApiUrl(formData.avatarUrl))
    : null
  const displayFullName = [formData.firstName, formData.lastName].filter(Boolean).join(" ") || "Your Profile"
  const avatarInitials = getInitials(formData.firstName, formData.lastName, initialData?.username)

  const completeness = useMemo(() => {
    const trimmedLinks = formData.links.map((u) => (u || "").trim())
    return calculateProfileCompleteness(
      {
        ...initialData,
        ...formData,
        portfolioUrl: trimmedLinks[0] || "",
        githubUrl: trimmedLinks[1] || "",
        linkedinUrl: trimmedLinks[2] || "",
        twitterUrl: trimmedLinks[3] || "",
        customLinks: trimmedLinks.slice(4).filter(Boolean),
      },
      initialData?.resume
    )
  }, [initialData, formData])

  const linksCount = formData.links.filter((url) => Boolean(url?.trim())).length

  const sectionLinks = [
    {
      id: "edit-section-personal",
      label: "Personal Details",
      meta: formData.firstName.trim() && formData.lastName.trim() ? "Done" : "Required",
      done: Boolean(formData.firstName.trim() && formData.lastName.trim()),
    },
    {
      id: "edit-section-profile",
      label: "Headline & Bio",
      meta: formData.headline.trim() || formData.bio.trim() ? "Set" : "Empty",
      done: Boolean(formData.headline.trim() && formData.bio.trim()),
    },
    {
      id: "edit-section-skills",
      label: "Skills",
      meta: String(formData.skills.length),
      done: formData.skills.length > 0,
    },
    {
      id: "edit-section-experience",
      label: "Experience",
      meta: String(formData.experience.length),
      done: formData.experience.length > 0,
    },
    {
      id: "edit-section-links",
      label: "Links",
      meta: `${linksCount}/${formData.links.length}`,
      done: linksCount > 0,
    },
    {
      id: "edit-section-privacy",
      label: "Public Profile",
      meta: formData.isPublicProfile ? "Public" : "Private",
      done: Boolean(formData.isPublicProfile),
    },
  ]

  return (
    <>
      <form
        id="edit-profile-form"
        onSubmit={handleSubmit}
        className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)] gap-6 lg:gap-8 lg:h-full lg:min-h-0 items-start"
      >
        {/* Left Column — Stationary Identity, Photo & Section Rail */}
        <aside
          aria-label="Profile Photo and Section Index"
          className="w-full lg:h-full lg:overflow-y-auto custom-scrollbar lg:pb-2"
        >
          <section
            id="edit-section-avatar"
            className="glass-elevated rounded-3xl p-6 sm:p-7 flex flex-col gap-6 scroll-mt-20"
          >
            {/* Avatar + Live Name Preview */}
            <div className="flex flex-col items-center text-center gap-4">
              <div className="relative inline-flex shrink-0 w-24 h-24">
                <div
                  className="w-full h-full"
                  style={{
                    WebkitMaskImage:
                      "radial-gradient(circle at calc(100% - 14px) calc(100% - 14px), transparent 0px, transparent 13.5px, #000 14.5px)",
                    maskImage:
                      "radial-gradient(circle at calc(100% - 14px) calc(100% - 14px), transparent 0px, transparent 13.5px, #000 14.5px)",
                  }}
                >
                  <UserAvatar
                    src={currentDisplayAvatar}
                    alt={displayFullName}
                    initials={avatarInitials}
                    sizeClass="w-24 h-24"
                    textSizeClass="text-3xl"
                    onClick={() => setShowAvatarPreview(true)}
                    ariaLabel="View profile picture"
                    title="Click to view profile picture"
                  />
                </div>

                {/* Bottom-Right Edit Icon Trigger (standalone icon nestled in avatar cutout) */}
                <button
                  ref={photoMenuBtnRef}
                  type="button"
                  onClick={() => {
                    setEditIconPulseSeq((seq) => seq + 1)
                    setIsPhotoMenuOpen((open) => !open)
                  }}
                  disabled={isUploadingAvatar || isRemovingAvatar}
                  aria-haspopup="menu"
                  aria-expanded={isPhotoMenuOpen}
                  aria-label="Edit profile photo"
                  title="Edit profile photo"
                  className={cn(
                    "absolute bottom-0 right-0 w-7 h-7 rounded-md flex items-center justify-center",
                    "bg-transparent text-ink dark:text-white hover:scale-110 active:scale-90 transition-transform duration-150 cursor-pointer motion-reduce:transition-none motion-reduce:transform-none",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                    "disabled:opacity-50 disabled:cursor-not-allowed",
                    isPhotoMenuOpen && "scale-105"
                  )}
                >
                  <svg
                    key={editIconPulseSeq}
                    className={cn(
                      "w-5 h-5 origin-center",
                      editIconPulseSeq > 0 && "animate-avatar-edit-click"
                    )}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                </button>
              </div>

              <input
                ref={avatarInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp"
                onChange={handleAvatarSelect}
                className="hidden"
                id="avatar-upload-input"
              />

              <div className="min-w-0 w-full space-y-1">
                <h2 className="text-xl sm:text-2xl font-bold font-display text-ink tracking-tight truncate">
                  {displayFullName}
                </h2>
                <p
                  className={cn(
                    "text-sm font-sans leading-relaxed line-clamp-2",
                    formData.headline ? "text-ink-secondary" : "text-muted italic"
                  )}
                >
                  {formData.headline || "No headline added yet."}
                </p>
                {formData.location && (
                  <p className="text-xs sm:text-sm text-ink-secondary pt-0.5 flex items-center justify-center gap-1.5">
                    <svg className="w-3.5 h-3.5 text-muted shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                    <span className="truncate">{formData.location}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Quiet Progress Line (No percentage pill) */}
            <div className="pt-5 border-t border-border-subtle/70 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs sm:text-sm font-sans">
                <span className="text-ink-secondary font-medium">Profile Completion</span>
                <span className="font-mono font-semibold text-ink tabular-nums">
                  {completeness.completedCount}/{completeness.totalCount}
                </span>
              </div>
              <div className="w-full glass-well rounded-full h-1.5 overflow-hidden">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-300",
                    completeness.score >= 90
                      ? "bg-gradient-to-r from-brand to-green"
                      : "bg-brand"
                  )}
                  style={{ width: `${Math.max(4, completeness.score)}%` }}
                  role="progressbar"
                  aria-valuenow={completeness.score}
                  aria-valuemin="0"
                  aria-valuemax="100"
                  aria-label="Profile completion progress"
                />
              </div>
            </div>

            {/* Quick Section Index (Desktop) */}
            <nav
              aria-label="Edit profile sections"
              className="hidden lg:flex flex-col pt-4 border-t border-border-subtle/70 divide-y divide-border-subtle/40"
            >
              {sectionLinks.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleJumpToSection(item.id)}
                  className="py-2.5 flex items-center justify-between gap-3 text-left text-sm font-sans text-ink-secondary hover:text-ink transition-colors cursor-pointer group"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "w-1.5 h-1.5 rounded-full shrink-0 transition-colors",
                        item.done ? "bg-brand" : "bg-border-primary group-hover:bg-ink-secondary"
                      )}
                    />
                    <span className="truncate font-medium">{item.label}</span>
                  </span>
                  <span
                    className={cn(
                      "font-mono text-xs tabular-nums shrink-0",
                      item.id === "edit-section-privacy" && formData.isPublicProfile
                        ? "text-brand font-semibold"
                        : "text-muted"
                    )}
                  >
                    {item.meta}
                  </span>
                </button>
              ))}
            </nav>
          </section>
        </aside>

        {/* Right Column — Independently Scrollable Form Workspace */}
        <div
          className={cn(
            "w-full min-w-0 lg:h-full lg:overflow-y-auto custom-scrollbar lg:pr-2 flex flex-col gap-6 sm:gap-8 transition-[padding] duration-200",
            shouldShowSaveBar ? "pb-24 lg:pb-24" : "pb-6 lg:pb-8"
          )}
        >
          {/* 1. Identity & Bio (Personal Details + Headline & Bio unified cleanly) */}
          <section className="glass-primary rounded-3xl p-6 sm:p-8 flex flex-col gap-7">
            <div id="edit-section-personal" className="scroll-mt-20 flex flex-col gap-5">
              <div className="pb-3 border-b border-border-subtle">
                <h3 className="text-xl sm:text-2xl font-bold font-display text-ink tracking-tight">
                  Personal Details
                </h3>
                <p className="text-xs sm:text-sm text-ink-secondary font-sans mt-0.5">
                  Name shown across your workspace.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input
                  label="First Name *"
                  value={formData.firstName}
                  onChange={(e) => handleFieldChange("firstName", e.target.value)}
                  placeholder="e.g. Jane"
                  required
                />
                <Input
                  label="Middle Name"
                  value={formData.middleName}
                  onChange={(e) => handleFieldChange("middleName", e.target.value)}
                  placeholder="Optional"
                />
                <Input
                  label="Last Name *"
                  value={formData.lastName}
                  onChange={(e) => handleFieldChange("lastName", e.target.value)}
                  placeholder="e.g. Doe"
                  required
                />
              </div>
            </div>

            <div
              id="edit-section-profile"
              className="scroll-mt-20 pt-6 border-t border-border-subtle/70 flex flex-col gap-5"
            >
              <div>
                <h3 className="text-xl sm:text-2xl font-bold font-display text-ink tracking-tight">
                  Headline &amp; Bio
                </h3>
                <p className="text-xs sm:text-sm text-ink-secondary font-sans mt-0.5">
                  Role focus, location, and background summary.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-7">
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="headline-input" className="text-xs sm:text-sm font-medium text-ink-secondary">
                      Headline
                    </label>
                    <span className="text-xs font-mono text-muted tabular-nums">
                      {formData.headline.length}/150
                    </span>
                  </div>
                  <Input
                    id="headline-input"
                    value={formData.headline}
                    onChange={(e) => handleFieldChange("headline", e.target.value)}
                    placeholder="e.g. Full Stack Engineer · React & Node.js"
                    maxLength={150}
                  />
                </div>

                <div className="md:col-span-5">
                  <label htmlFor="location-input" className="text-xs sm:text-sm font-medium text-ink-secondary block mb-1.5">
                    Location
                  </label>
                  <Input
                    id="location-input"
                    value={formData.location}
                    onChange={(e) => handleFieldChange("location", e.target.value)}
                    placeholder="e.g. Bengaluru or Remote"
                    maxLength={150}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="bio-textarea" className="text-xs sm:text-sm font-medium text-ink-secondary">
                    Bio
                  </label>
                  <span className="text-xs font-mono text-muted tabular-nums">
                    {formData.bio.length}/2000
                  </span>
                </div>
                <textarea
                  id="bio-textarea"
                  value={formData.bio}
                  onChange={(e) => handleFieldChange("bio", e.target.value)}
                  rows={4}
                  maxLength={2000}
                  placeholder="Brief overview of your background, focus areas, and projects..."
                  className="w-full px-3 py-2.5 text-sm bg-surface-secondary/65 backdrop-blur-md text-ink placeholder:text-muted rounded-lg border border-border-primary focus:border-brand focus:ring-2 focus:ring-brand/25 transition-all outline-none resize-y font-sans"
                />
              </div>
            </div>
          </section>

          {/* 2. Skills */}
          <section
            id="edit-section-skills"
            className="glass-primary rounded-3xl p-6 sm:p-8 flex flex-col gap-5 scroll-mt-20"
          >
            <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-border-subtle">
              <div>
                <h3 className="text-xl sm:text-2xl font-bold font-display text-ink tracking-tight">
                  Skills
                </h3>
                <p className="text-xs sm:text-sm text-ink-secondary font-sans mt-0.5">
                  Languages, frameworks, and tools.
                </p>
              </div>
              <span className="font-mono text-xs sm:text-sm font-semibold text-ink-secondary tabular-nums shrink-0">
                {formData.skills.length}/100
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <Input
                value={skillInput}
                onChange={(e) => setSkillInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    handleAddSkill()
                  }
                }}
                placeholder="Add a skill (e.g. TypeScript, React, Docker)..."
                className="flex-1"
              />
              <Button
                type="button"
                variant="secondary"
                onClick={handleAddSkill}
                className="shrink-0 text-sm h-10 px-4"
              >
                Add
              </Button>
            </div>

            {formData.skills.length > 0 ? (
              <div className="flex flex-wrap gap-2 pt-1">
                {formData.skills.map((skill) => (
                  <span
                    key={skill}
                    className="inline-flex items-center gap-1.5 pl-3 pr-2 py-1 rounded-md text-xs sm:text-sm font-medium glass-well text-ink"
                  >
                    <span>{skill}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveSkill(skill)}
                      className="text-ink-secondary hover:text-red cursor-pointer transition-colors p-0.5 inline-flex items-center"
                      title={`Remove ${skill}`}
                      aria-label={`Remove ${skill}`}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted italic font-sans">No skills added yet.</p>
            )}
          </section>

          {/* 3. Experience (Hairline-divided entries — no nested boxed cards) */}
          <section
            id="edit-section-experience"
            className="glass-primary rounded-3xl p-6 sm:p-8 flex flex-col gap-5 scroll-mt-20"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-subtle">
              <div>
                <h3 className="text-xl sm:text-2xl font-bold font-display text-ink tracking-tight">
                  Experience
                </h3>
                <p className="text-xs sm:text-sm text-ink-secondary font-sans mt-0.5">
                  Work history and key contributions.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddExperience}
                className="shrink-0 text-sm h-9 px-3.5 self-start sm:self-auto"
              >
                + Add Role
              </Button>
            </div>

            {formData.experience.length === 0 ? (
              <p className="text-sm text-muted italic font-sans py-4 text-center">
                No roles added yet.
              </p>
            ) : (
              <div className="divide-y divide-border-subtle/70">
                {formData.experience.map((exp, idx) => (
                  <div
                    key={`exp-entry-${idx}`}
                    className={cn("space-y-4", idx === 0 ? "pb-6" : "py-6", idx === formData.experience.length - 1 && "pb-1")}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-mono uppercase tracking-wider font-semibold text-ink-secondary">
                        Role {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveExperience(idx)}
                        className="text-xs sm:text-sm text-red hover:text-red/80 font-medium cursor-pointer transition-colors"
                      >
                        Remove
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Input
                        label="Company *"
                        value={exp.company}
                        onChange={(e) => handleUpdateExperience(idx, "company", e.target.value)}
                        placeholder="e.g. Acme Tech"
                        required
                      />
                      <Input
                        label="Title *"
                        value={exp.title}
                        onChange={(e) => handleUpdateExperience(idx, "title", e.target.value)}
                        placeholder="e.g. Software Engineer"
                        required
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <Input
                        label="Location"
                        value={exp.location || ""}
                        onChange={(e) => handleUpdateExperience(idx, "location", e.target.value)}
                        placeholder="e.g. New York, NY"
                      />
                      <Input
                        label="Start Date"
                        value={exp.startDate || ""}
                        onChange={(e) => handleUpdateExperience(idx, "startDate", e.target.value)}
                        placeholder="YYYY-MM"
                      />
                      <Input
                        label="End Date"
                        value={exp.endDate || ""}
                        disabled={exp.current}
                        onChange={(e) => handleUpdateExperience(idx, "endDate", e.target.value)}
                        placeholder={exp.current ? "Present" : "YYYY-MM"}
                      />
                    </div>

                    <label
                      htmlFor={`current-role-${idx}`}
                      className="inline-flex items-center gap-2 text-xs sm:text-sm text-ink-secondary cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        id={`current-role-${idx}`}
                        checked={Boolean(exp.current)}
                        onChange={(e) => handleUpdateExperience(idx, "current", e.target.checked)}
                        className="rounded border-border-primary text-brand focus:ring-brand/30 cursor-pointer"
                      />
                      <span>Current role</span>
                    </label>

                    <div>
                      <label htmlFor={`exp-desc-${idx}`} className="text-xs sm:text-sm font-medium text-ink-secondary block mb-1.5 font-sans">
                        Highlights
                      </label>
                      <textarea
                        id={`exp-desc-${idx}`}
                        value={exp.description || ""}
                        onChange={(e) => handleUpdateExperience(idx, "description", e.target.value)}
                        rows={3}
                        maxLength={2000}
                        placeholder="Key responsibilities, technologies used, and outcomes..."
                        className="w-full px-3 py-2 text-sm bg-surface-secondary/65 backdrop-blur-md text-ink placeholder:text-muted rounded-lg border border-border-primary focus:border-brand focus:ring-2 focus:ring-brand/25 transition-all outline-none font-sans resize-y"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 4. Links (4 default unrestricted boxes + expandable Add Link) */}
          <section
            id="edit-section-links"
            className="glass-primary rounded-3xl p-6 sm:p-8 flex flex-col gap-5 scroll-mt-20"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-subtle">
              <div>
                <h3 className="text-xl sm:text-2xl font-bold font-display text-ink tracking-tight">
                  Links
                </h3>
                <p className="text-xs sm:text-sm text-ink-secondary font-sans mt-0.5">
                  Add any profile, portfolio, or project URLs.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddLink}
                disabled={formData.links.length >= MAX_TOTAL_LINKS}
                className="shrink-0 text-sm h-9 px-3.5 self-start sm:self-auto"
              >
                + Add Link
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {formData.links.map((url, idx) => {
                const isExtra = idx >= DEFAULT_LINK_PLACEHOLDERS.length
                const placeholder =
                  DEFAULT_LINK_PLACEHOLDERS[idx] || "https://example.com/your-profile"

                return (
                  <div key={`profile-link-${idx}`} className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={`profile-link-input-${idx}`}
                        className="text-xs sm:text-sm font-medium text-ink-secondary"
                      >
                        Link {idx + 1}
                      </label>
                      {isExtra && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLink(idx)}
                          className="text-xs text-red hover:text-red/80 font-medium cursor-pointer transition-colors"
                          aria-label={`Remove link ${idx + 1}`}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <Input
                      id={`profile-link-input-${idx}`}
                      value={url}
                      onChange={(e) => handleUpdateLink(idx, e.target.value)}
                      placeholder={placeholder}
                    />
                  </div>
                )
              })}
            </div>
          </section>

          {/* 5. Public Profile & Field Visibility Ledger (No nested bordered toggle boxes) */}
          <section
            id="edit-section-privacy"
            className="glass-primary rounded-3xl p-6 sm:p-8 flex flex-col gap-6 scroll-mt-20"
          >
            <div className="flex items-start sm:items-center justify-between gap-4 pb-5 border-b border-border-subtle">
              <div>
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <h3 className="text-xl sm:text-2xl font-bold font-display text-ink tracking-tight">
                    Public Profile
                  </h3>
                  <span
                    className={cn(
                      "text-xs sm:text-sm font-sans font-semibold",
                      formData.isPublicProfile ? "text-brand" : "text-ink-secondary"
                    )}
                  >
                    {formData.isPublicProfile ? "Public" : "Private"}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-ink-secondary font-sans mt-0.5">
                  Allow anyone with your link to view selected profile fields.
                </p>
              </div>
              <ToggleSwitch
                checked={Boolean(formData.isPublicProfile)}
                onChange={(next) => handleFieldChange("isPublicProfile", next)}
                ariaLabel="Toggle Public Profile Mode"
                className="shrink-0"
              />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-3">
                <h4 className="text-xs font-semibold text-ink-secondary tracking-wider uppercase font-mono">
                  Field Visibility
                </h4>
                <span
                  className={cn(
                    "text-xs font-mono",
                    formData.isPublicProfile ? "text-brand font-semibold" : "text-muted"
                  )}
                >
                  {formData.isPublicProfile ? "Active" : "Applies when public"}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8">
                {VISIBILITY_FIELDS.map(({ key, label, desc }) => {
                  const isChecked = Boolean(formData.visibilitySettings[key])
                  return (
                    <div
                      key={key}
                      onClick={() => handleVisibilityToggle(key)}
                      className="py-3.5 border-b border-border-subtle/50 flex items-center justify-between gap-4 cursor-pointer group"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-sm text-ink block font-sans group-hover:text-brand transition-colors">
                          {label}
                        </span>
                        <span className="text-xs text-ink-secondary block mt-0.5 font-sans">
                          {desc}
                        </span>
                      </div>
                      <ToggleSwitch
                        checked={isChecked}
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleVisibilityToggle(key)
                        }}
                        ariaLabel={`Toggle ${label} visibility`}
                        className="shrink-0"
                      />
                    </div>
                  )
                })}
              </div>
            </div>
          </section>
        </div>
      </form>

      <AvatarPreviewModal
        isOpen={showAvatarPreview}
        onClose={() => setShowAvatarPreview(false)}
        src={currentDisplayAvatar}
        alt={displayFullName}
        initials={avatarInitials}
        displayName={displayFullName}
        username={initialData?.username}
      />

      <AvatarCropModal
        isOpen={Boolean(cropSession)}
        imageUrl={cropSession?.url}
        fileName={cropSession?.fileName}
        preferredMimeType={cropSession?.preferredMimeType}
        isUploading={isUploadingAvatar}
        onCancel={handleCancelCrop}
        onConfirm={handleConfirmCropUpload}
      />

      {/* Portal-mounted Avatar Action Menu (opens beside edit icon, zero clipping) */}
      {isPhotoMenuRendered &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={photoMenuRef}
            role="menu"
            aria-label="Profile photo options"
            aria-hidden={!isPhotoMenuVisible}
            style={{
              position: "fixed",
              top: `${photoMenuPos.top}px`,
              left: `${photoMenuPos.left}px`,
            }}
            className={cn(
              "z-50 w-40 bg-surface-primary dark:bg-surface-elevated border border-border-primary shadow-elevated rounded-xl p-1.5 flex flex-col gap-0.5 text-left",
              "transition-[opacity,transform] duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:transform-none",
              photoMenuPos.placement === "right" ? "origin-left" : "origin-top-right",
              isPhotoMenuVisible
                ? "opacity-100 scale-100 translate-x-0 translate-y-0 pointer-events-auto"
                : cn(
                    "opacity-0 scale-95 pointer-events-none",
                    photoMenuPos.placement === "right" ? "-translate-x-2" : "-translate-y-1.5"
                  )
            )}
          >
            <button
              type="button"
              role="menuitem"
              tabIndex={isPhotoMenuOpen ? 0 : -1}
              onClick={() => {
                setIsPhotoMenuOpen(false)
                setShowAvatarPreview(true)
              }}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-sans font-medium text-ink-secondary hover:text-ink hover:bg-surface-overlay/60 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            >
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
              <span>View</span>
            </button>

            <button
              type="button"
              role="menuitem"
              tabIndex={isPhotoMenuOpen ? 0 : -1}
              onClick={() => {
                setIsPhotoMenuOpen(false)
                avatarInputRef.current?.click()
              }}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-sans font-medium text-ink-secondary hover:text-ink hover:bg-surface-overlay/60 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            >
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <span>Change</span>
            </button>

            <div className="my-1 border-t border-border-subtle/70" />

            <button
              type="button"
              role="menuitem"
              tabIndex={isPhotoMenuOpen ? 0 : -1}
              disabled={!formData.avatarUrl || isRemovingAvatar}
              onClick={() => {
                setIsPhotoMenuOpen(false)
                handleRemoveAvatar()
              }}
              className={cn(
                "flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-sans font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-red/50",
                !formData.avatarUrl || isRemovingAvatar
                  ? "text-muted/60 cursor-not-allowed"
                  : "text-red hover:bg-red/10 cursor-pointer"
              )}
            >
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
              <span>Remove</span>
            </button>
          </div>,
          document.body
        )}

      {/* Floating Unsaved-Changes Pop-Up (hidden by default; appears when profile is edited) */}
      {isSaveBarRendered &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 md:left-[calc(50%+44px)] z-40 w-fit max-w-[calc(100vw-2rem)] pointer-events-none">
            <div
              role="region"
              aria-label="Unsaved profile changes"
              aria-hidden={!isSaveBarVisible}
              className={cn(
                "flex items-center gap-3 sm:gap-4 px-3.5 sm:px-4 py-2.5 rounded-xl",
                "bg-surface-primary dark:bg-[#101318] border border-brand/45",
                "shadow-[0_14px_38px_-10px_rgba(23,25,30,0.22)] dark:shadow-[0_18px_44px_-10px_rgba(0,0,0,0.92),0_0_0_1px_hsl(var(--brand-primary)/0.14)]",
                "transition-[opacity,transform] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:transform-none origin-bottom",
                isSaveBarVisible
                  ? "opacity-100 translate-y-0 scale-100 pointer-events-auto"
                  : "opacity-0 translate-y-3 scale-95 pointer-events-none"
              )}
            >
              <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-sans font-medium text-ink whitespace-nowrap">
                <span className="w-2 h-2 rounded-full bg-brand animate-pulse shrink-0" aria-hidden="true" />
                <span>Unsaved changes</span>
              </span>

              <span className="h-4 w-px bg-border-primary/70 shrink-0" aria-hidden="true" />

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onCancelEdits}
                  disabled={isSaving}
                  tabIndex={shouldShowSaveBar ? 0 : -1}
                  className="text-xs sm:text-sm font-medium h-8 px-3 text-ink-secondary hover:text-ink"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="edit-profile-form"
                  variant="primary"
                  size="sm"
                  isLoading={isSaving}
                  tabIndex={shouldShowSaveBar ? 0 : -1}
                  className="text-xs sm:text-sm font-semibold h-8 px-3.5 whitespace-nowrap"
                >
                  Save Changes
                </Button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}

export default EditProfileTab
