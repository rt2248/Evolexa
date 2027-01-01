const {
    getJobsByUserId,
    getTrackedListingMap,
    createManualJob,
    createJobFromListing,
    updateJobStatus,
    updateJob,
    deleteJobById,
    getJobByIdForUser,
    getJobStatusHistory,
} = require("../models/files/jobs.model");

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_REGEX = /^[A-Z]{3}$/;

const VALID_STATUSES = ["saved", "applied", "oa", "interview", "offer", "accepted", "rejected"];
const VALID_JOB_TYPES = ["internship", "fulltime", "parttime", "contract"];
const VALID_WORK_MODES = ["remote", "onsite", "hybrid"];
const VALID_COMP_PERIODS = ["monthly", "yearly"];
const MAX_FIELD_LENGTH = 160;
const MAX_URL_LENGTH = 2048;
const MAX_NOTES_LENGTH = 5000;

const parseOptionalDate = (raw, fieldName) => {
    if (raw === null || raw === "") return { value: null };
    if (typeof raw !== "string") return { error: `${fieldName} must be a YYYY-MM-DD date string` };
    const trimmed = raw.trim();
    if (!trimmed) return { value: null };
    if (!DATE_REGEX.test(trimmed)) return { error: `${fieldName} must be formatted as YYYY-MM-DD` };
    const [y, m, d] = trimmed.split("-").map(Number);
    const parsed = new Date(Date.UTC(y, m - 1, d));
    if (
        parsed.getUTCFullYear() !== y ||
        parsed.getUTCMonth() !== m - 1 ||
        parsed.getUTCDate() !== d
    ) {
        return { error: `${fieldName} is not a valid calendar date` };
    }
    return { value: trimmed };
};

const parseOptionalUrl = (raw) => {
    if (raw === null || raw === "") return { value: null };
    if (typeof raw !== "string") return { error: "Job link must be a valid URL string" };
    const trimmed = raw.trim();
    if (!trimmed) return { value: null };
    if (trimmed.length > MAX_URL_LENGTH) return { error: `Job link must be at most ${MAX_URL_LENGTH} characters` };
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return { error: "Job link must start with http:// or https://" };
        }
        return { value: trimmed };
    } catch {
        return { error: "Job link must be a valid http:// or https:// URL" };
    }
};

const parseOptionalAmount = (raw, fieldName) => {
    if (raw === null || raw === "") return { value: null };
    const num = typeof raw === "number" ? raw : Number(raw);
    if (!Number.isFinite(num) || num <= 0 || num > 100000000000) {
        return { error: `${fieldName} must be a positive number` };
    }
    return { value: num };
};

const parseJobOptionalFields = (body, { onlyPresent = false } = {}) => {
    const has = (key) => Object.prototype.hasOwnProperty.call(body || {}, key);
    const parsed = {};

    if (!onlyPresent || has("jobType")) {
        const raw = body?.jobType;
        if (raw === undefined || raw === null || raw === "") {
            if (!onlyPresent) parsed.jobType = "fulltime";
        } else if (typeof raw !== "string" || !VALID_JOB_TYPES.includes(raw.trim().toLowerCase())) {
            return { error: `Job type must be one of: ${VALID_JOB_TYPES.join(", ")}` };
        } else {
            parsed.jobType = raw.trim().toLowerCase();
        }
    }

    if (!onlyPresent || has("workMode")) {
        const raw = body?.workMode;
        if (raw === undefined || raw === null || raw === "") {
            if (onlyPresent || has("workMode")) parsed.workMode = null;
        } else if (typeof raw !== "string" || !VALID_WORK_MODES.includes(raw.trim().toLowerCase())) {
            return { error: `Work mode must be one of: ${VALID_WORK_MODES.join(", ")}` };
        } else {
            parsed.workMode = raw.trim().toLowerCase();
        }
    }

    if (has("appliedDate")) {
        const res = parseOptionalDate(body.appliedDate, "Applied date");
        if (res.error) return { error: res.error };
        parsed.appliedDate = res.value;
    }

    if (has("deadline")) {
        const res = parseOptionalDate(body.deadline, "Deadline");
        if (res.error) return { error: res.error };
        parsed.deadline = res.value;
    }

    if (has("resumeUsed")) {
        const raw = body.resumeUsed;
        if (raw === null || raw === "") {
            parsed.resumeUsed = null;
        } else if (typeof raw !== "string" || raw.trim().length > MAX_FIELD_LENGTH) {
            return { error: `Resume version must be at most ${MAX_FIELD_LENGTH} characters` };
        } else {
            parsed.resumeUsed = raw.trim() || null;
        }
    }

    if (has("link")) {
        const res = parseOptionalUrl(body.link);
        if (res.error) return { error: res.error };
        parsed.link = res.value;
    }

    if (has("notes")) {
        const raw = body.notes;
        if (raw === null || raw === "") {
            parsed.notes = null;
        } else if (typeof raw !== "string" || raw.length > MAX_NOTES_LENGTH) {
            return { error: `Notes must be at most ${MAX_NOTES_LENGTH} characters` };
        } else {
            parsed.notes = raw.trim() || null;
        }
    }

    if (has("compensationMin")) {
        const res = parseOptionalAmount(body.compensationMin, "Minimum compensation");
        if (res.error) return { error: res.error };
        parsed.compensationMin = res.value;
    }

    if (has("compensationMax")) {
        const res = parseOptionalAmount(body.compensationMax, "Maximum compensation");
        if (res.error) return { error: res.error };
        parsed.compensationMax = res.value;
    }

    if (
        parsed.compensationMin !== undefined &&
        parsed.compensationMin !== null &&
        parsed.compensationMax !== undefined &&
        parsed.compensationMax !== null &&
        parsed.compensationMin > parsed.compensationMax
    ) {
        return { error: "Minimum compensation cannot exceed maximum compensation" };
    }

    if (!onlyPresent || has("compensationPeriod")) {
        const raw = body?.compensationPeriod;
        if (raw === undefined || raw === null || raw === "") {
            if (has("compensationPeriod")) parsed.compensationPeriod = null;
        } else if (typeof raw !== "string" || !VALID_COMP_PERIODS.includes(raw.trim().toLowerCase())) {
            return { error: `Compensation period must be one of: ${VALID_COMP_PERIODS.join(", ")}` };
        } else {
            parsed.compensationPeriod = raw.trim().toLowerCase();
        }
    }

    if (!onlyPresent || has("compensationCurrency")) {
        const raw = body?.compensationCurrency;
        if (raw === undefined || raw === null || raw === "") {
            if (!onlyPresent) parsed.compensationCurrency = "INR";
            else if (has("compensationCurrency")) parsed.compensationCurrency = "INR";
        } else if (typeof raw !== "string" || !CURRENCY_REGEX.test(raw.trim().toUpperCase())) {
            return { error: "Currency must be a 3-letter ISO code (e.g. INR, USD)" };
        } else {
            parsed.compensationCurrency = raw.trim().toUpperCase();
        }
    }

    return { fields: parsed };
};

// snake_case -> camelCase happens here, in the controller layer.
const formatJob = (job) => ({
    id: job.id,
    company: job.company,
    role: job.role,
    status: job.status,
    appliedDate: job.applied_date,
    deadline: job.deadline,
    resumeUsed: job.resume_used,
    notes: job.notes,
    link: job.link,
    jobType: job.job_type,
    workMode: job.work_mode,
    compensationMin: job.compensation_min,
    compensationMax: job.compensation_max,
    compensationPeriod: job.compensation_period,
    compensationCurrency: job.compensation_currency,
    sourceListingId: job.source_listing_id,
    createdAt: job.created_at,
    updatedAt: job.updated_at,
});

const getJobs = async (req, res) => {
    try {
        const userId = req.user.userId;
        const jobs = await getJobsByUserId(userId);

        res.status(200).json({
            message: "Jobs fetched successfully",
            jobs: jobs.map(formatJob),
        });
    }
    catch (error) {
        console.log(error);
        res.status(500).json({ message: "Server error" });
    }
};

// { tracked: { "<listingId>": "<jobId>", ... } }
const getTrackedListings = async (req, res) => {
    try {
        const rows = await getTrackedListingMap(req.user.userId);

        const tracked = {};
        for (const row of rows) {
            tracked[row.listing_id] = row.job_id;
        }

        res.status(200).json({ tracked });
    }
    catch (error) {
        console.log(error);
        res.status(500).json({ message: "Server error" });
    }
};

const addJobFromListing = async (req, res) => {
    try {
        const { listingId } = req.body;

        if (!listingId || !UUID_REGEX.test(listingId)) {
            return res.status(400).json({ message: "A valid listingId is required" });
        }

        const result = await createJobFromListing(req.user.userId, listingId);

        if (result.notFound) {
            return res.status(404).json({ message: "Listing not found" });
        }

        if (!result.created) {
            return res.status(409).json({
                message: "This job is already in your tracker",
                job: formatJob(result.job),
            });
        }

        res.status(201).json({
            message: "Job added to tracker",
            job: formatJob(result.job),
        });
    }
    catch (error) {
        console.log(error);
        res.status(500).json({ message: "Server error" });
    }
};

const addManualJob = async (req, res) => {
    try {
        const company = typeof req.body?.company === "string" ? req.body.company.trim() : "";
        const role = typeof req.body?.role === "string" ? req.body.role.trim() : "";
        const rawStatus = typeof req.body?.status === "string" ? req.body.status.trim().toLowerCase() : "applied";
        const status = rawStatus || "applied";

        if (!company || company.length > MAX_FIELD_LENGTH) {
            return res.status(400).json({ message: `Company is required (max ${MAX_FIELD_LENGTH} characters)` });
        }
        if (!role || role.length > MAX_FIELD_LENGTH) {
            return res.status(400).json({ message: `Role is required (max ${MAX_FIELD_LENGTH} characters)` });
        }
        if (!VALID_STATUSES.includes(status)) {
            return res.status(400).json({ message: `Status must be one of: ${VALID_STATUSES.join(", ")}` });
        }

        const optionalResult = parseJobOptionalFields(req.body, { onlyPresent: false });
        if (optionalResult.error) {
            return res.status(400).json({ message: optionalResult.error });
        }

        const result = await createManualJob(req.user.userId, {
            company,
            role,
            status,
            ...optionalResult.fields,
        });

        if (!result.created) {
            return res.status(409).json({
                message: "This job is already in your tracker",
                job: formatJob(result.job),
            });
        }

        res.status(201).json({
            message: "Job added to tracker",
            job: formatJob(result.job),
        });
    }
    catch (error) {
        console.log(error);
        res.status(500).json({ message: "Server error" });
    }
};

const changeJobStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        if (!id || !UUID_REGEX.test(id)) {
            return res.status(400).json({ message: "A valid jobId is required" });
        }
        if (!status || !VALID_STATUSES.includes(status)) {
            return res.status(400).json({ message: `Status must be one of: ${VALID_STATUSES.join(", ")}` });
        }

        const updatedJob = await updateJobStatus(req.user.userId, id, status);
        if (!updatedJob) {
            return res.status(404).json({ message: "Job not found" });
        }

        res.status(200).json({
            message: "Status updated successfully",
            job: formatJob(updatedJob),
        });
    }
    catch (error) {
        console.log(error);
        res.status(500).json({ message: "Server error" });
    }
};

const editJob = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id || !UUID_REGEX.test(id)) {
            return res.status(400).json({ message: "A valid jobId is required" });
        }

        const body = req.body || {};
        const fields = {};

        if (Object.prototype.hasOwnProperty.call(body, "company")) {
            const company = typeof body.company === "string" ? body.company.trim() : "";
            if (!company || company.length > MAX_FIELD_LENGTH) {
                return res.status(400).json({ message: `Company is required (max ${MAX_FIELD_LENGTH} characters)` });
            }
            fields.company = company;
        }

        if (Object.prototype.hasOwnProperty.call(body, "role")) {
            const role = typeof body.role === "string" ? body.role.trim() : "";
            if (!role || role.length > MAX_FIELD_LENGTH) {
                return res.status(400).json({ message: `Role is required (max ${MAX_FIELD_LENGTH} characters)` });
            }
            fields.role = role;
        }

        if (Object.prototype.hasOwnProperty.call(body, "status")) {
            const rawStatus = typeof body.status === "string" ? body.status.trim().toLowerCase() : "";
            if (!VALID_STATUSES.includes(rawStatus)) {
                return res.status(400).json({ message: `Status must be one of: ${VALID_STATUSES.join(", ")}` });
            }
            fields.status = rawStatus;
        }

        const optionalResult = parseJobOptionalFields(body, { onlyPresent: true });
        if (optionalResult.error) {
            return res.status(400).json({ message: optionalResult.error });
        }

        const updatedJob = await updateJob(req.user.userId, id, { ...fields, ...optionalResult.fields });
        if (!updatedJob) {
            return res.status(404).json({ message: "Job not found" });
        }
        if (updatedJob.invalidRange) {
            return res.status(400).json({ message: "Minimum compensation cannot exceed maximum compensation" });
        }

        res.status(200).json({
            message: "Application updated successfully",
            job: formatJob(updatedJob),
        });
    }
    catch (error) {
        console.log(error);
        res.status(500).json({ message: "Server error" });
    }
};

const removeJob = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id || !UUID_REGEX.test(id)) {
            return res.status(400).json({ message: "A valid jobId is required" });
        }

        const deleted = await deleteJobById(req.user.userId, id);
        if (!deleted) {
            return res.status(404).json({ message: "Job not found" });
        }

        res.status(200).json({
            message: "Application deleted successfully",
            deletedId: deleted.id,
        });
    }
    catch (error) {
        console.log(error);
        res.status(500).json({ message: "Server error" });
    }
};

const getJobHistory = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id || !UUID_REGEX.test(id)) {
            return res.status(400).json({ message: "A valid jobId is required" });
        }

        const ownedJob = await getJobByIdForUser(req.user.userId, id);
        if (!ownedJob) {
            return res.status(404).json({ message: "Job not found" });
        }

        const rows = await getJobStatusHistory(req.user.userId, id);
        res.status(200).json({
            history: rows.map((row) => ({
                id: row.id,
                jobId: row.job_id,
                fromStatus: row.from_status,
                toStatus: row.to_status,
                changedAt: row.changed_at,
            })),
        });
    }
    catch (error) {
        console.log(error);
        res.status(500).json({ message: "Server error" });
    }
};

module.exports = {
    getJobs,
    getTrackedListings,
    addManualJob,
    addJobFromListing,
    changeJobStatus,
    editJob,
    removeJob,
    getJobHistory,
};