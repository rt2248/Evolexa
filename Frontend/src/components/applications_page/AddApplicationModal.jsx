import React, { useEffect, useState } from "react";
import Modal, { ModalHeader, ModalTitle, ModalContent, ModalFooter } from "../shared/Modal";
import Button from "../shared/Button";
import Input from "../shared/Input";
import Select from "../shared/Select";
import { STATUS_META, STATUS_ORDER } from "../../constants/jobStatus";
import {
  COMP_CURRENCY_OPTIONS,
  COMP_PERIOD_OPTIONS,
  JOB_TYPE_OPTIONS,
  WORK_MODE_OPTIONS,
  isSafeHttpUrl,
} from "../../utils/jobMeta";
import { getLocalDateString } from "../../utils/formatDate";
import { getApiUrl } from "../../utils/config";

const INITIAL_FORM = () => ({
  company: "",
  role: "",
  status: "applied",
  jobType: "fulltime",
  workMode: "",
  appliedDate: getLocalDateString(),
  deadline: "",
  resumeUsed: "",
  link: "",
  compensationMin: "",
  compensationMax: "",
  compensationPeriod: "yearly",
  compensationCurrency: "INR",
  notes: "",
});

export default function AddApplicationModal({ isOpen, onClose, onCreated, defaultStatus = "applied" }) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setForm({
        ...INITIAL_FORM(),
        status: defaultStatus || "applied",
        appliedDate: defaultStatus === "saved" ? "" : getLocalDateString(),
      });
      setError("");
    }
  }, [isOpen, defaultStatus]);

  const updateField = (key) => (e) => {
    const val = e.target.value;
    setForm((prev) => {
      const next = { ...prev, [key]: val };
      if (key === "status" && val === "saved") {
        next.appliedDate = "";
      } else if (key === "status" && prev.status === "saved" && val !== "saved" && !prev.appliedDate) {
        next.appliedDate = getLocalDateString();
      }
      return next;
    });
    if (error) setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const company = form.company.trim();
    const role = form.role.trim();
    if (!company || !role) {
      setError("Company and role are required.");
      return;
    }
    if (form.link.trim() && !isSafeHttpUrl(form.link)) {
      setError("Job link must start with http:// or https://");
      return;
    }

    const minVal = form.compensationMin.trim() ? Number(form.compensationMin) : null;
    const maxVal = form.compensationMax.trim() ? Number(form.compensationMax) : null;
    if ((minVal !== null && (!Number.isFinite(minVal) || minVal <= 0)) || (maxVal !== null && (!Number.isFinite(maxVal) || maxVal <= 0))) {
      setError("Compensation values must be positive numbers.");
      return;
    }
    if (minVal !== null && maxVal !== null && minVal > maxVal) {
      setError("Minimum compensation cannot exceed maximum compensation.");
      return;
    }

    const token = localStorage.getItem("token");
    if (!token) return;

    try {
      setIsSubmitting(true);
      setError("");
      const res = await fetch(getApiUrl("/api/jobs"), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          company,
          role,
          status: form.status,
          jobType: form.jobType,
          workMode: form.workMode || null,
          appliedDate: form.appliedDate || null,
          deadline: form.deadline || null,
          resumeUsed: form.resumeUsed.trim() || null,
          link: form.link.trim() || null,
          compensationMin: minVal,
          compensationMax: maxVal,
          compensationPeriod: minVal || maxVal ? form.compensationPeriod || null : null,
          compensationCurrency: form.compensationCurrency || "INR",
          notes: form.notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Could not add application.");
        return;
      }
      onCreated?.(data.job);
      onClose?.();
    } catch {
      setError("Network error while adding application.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFormKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg">
      <ModalHeader onClose={onClose}>
        <ModalTitle className="text-xl sm:text-2xl tracking-tight">Add Application</ModalTitle>
      </ModalHeader>

      <ModalContent className="py-0">
        <form id="add-application-form" onSubmit={handleSubmit} onKeyDown={handleFormKeyDown} className="space-y-4">
          {error && (
            <div className="px-3.5 py-2.5 rounded-lg bg-red/10 border border-red/40 text-red text-[14px] font-sans">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Company *"
              value={form.company}
              onChange={updateField("company")}
              placeholder="e.g. Stripe"
              required
              autoFocus
              className="h-10"
            />
            <Input
              label="Role *"
              value={form.role}
              onChange={updateField("role")}
              placeholder="e.g. Frontend Engineer"
              required
              className="h-10"
            />
            <Select
              label="Stage"
              value={form.status}
              onChange={updateField("status")}
              className="h-10"
            >
              {STATUS_ORDER.map((stage) => (
                <option key={stage} value={stage}>
                  {STATUS_META[stage].label}
                </option>
              ))}
            </Select>
            <Select
              label="Job Type"
              value={form.jobType}
              onChange={updateField("jobType")}
              className="h-10"
            >
              {JOB_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
            <Select
              label="Work Mode"
              value={form.workMode}
              onChange={updateField("workMode")}
              className="h-10"
            >
              <option value="">Not specified</option>
              {WORK_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
            <Input
              label="Resume Version"
              value={form.resumeUsed}
              onChange={updateField("resumeUsed")}
              placeholder="e.g. Resume_Fullstack_v3.pdf"
              className="h-10"
            />
            <Input
              label="Applied Date"
              type="date"
              value={form.appliedDate}
              onChange={updateField("appliedDate")}
              className="h-10"
            />
            <Input
              label="Deadline"
              type="date"
              value={form.deadline}
              onChange={updateField("deadline")}
              className="h-10"
            />
          </div>

          <div className="pt-3.5 border-t border-border-subtle/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <Input
              label="Comp Min"
              type="number"
              min="0"
              step="any"
              value={form.compensationMin}
              onChange={updateField("compensationMin")}
              placeholder="e.g. 1200000"
              className="h-10"
            />
            <Input
              label="Comp Max"
              type="number"
              min="0"
              step="any"
              value={form.compensationMax}
              onChange={updateField("compensationMax")}
              placeholder="e.g. 1800000"
              className="h-10"
            />
            <Select
              label="Period"
              value={form.compensationPeriod}
              onChange={updateField("compensationPeriod")}
              className="h-10"
            >
              {COMP_PERIOD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
            <Select
              label="Currency"
              value={form.compensationCurrency}
              onChange={updateField("compensationCurrency")}
              className="h-10"
            >
              {COMP_CURRENCY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="pt-3.5 border-t border-border-subtle/80 space-y-3.5">
            <Input
              label="Job Posting URL"
              type="url"
              value={form.link}
              onChange={updateField("link")}
              placeholder="https://company.com/careers/..."
              className="h-10"
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="add-job-notes" className="text-[13px] font-medium text-ink-secondary">
                Notes
              </label>
              <textarea
                id="add-job-notes"
                rows={2}
                value={form.notes}
                onChange={updateField("notes")}
                placeholder="Referral details, assessment link, key requirements..."
                className="w-full px-3.5 py-2 text-[14px] leading-relaxed bg-surface-secondary/65 text-ink placeholder:text-muted rounded-lg border border-border-primary focus:border-brand focus:ring-2 focus:ring-brand/30 outline-none resize-y"
              />
            </div>
          </div>
        </form>
      </ModalContent>

      <ModalFooter>
        <span />
        <div className="flex items-center gap-2.5 ml-auto">
          <Button variant="ghost" onClick={onClose} disabled={isSubmitting} className="text-[14px]">
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="add-application-form"
            isLoading={isSubmitting}
            className="text-[14px]"
          >
            Add Application
          </Button>
        </div>
      </ModalFooter>
    </Modal>
  );
}
