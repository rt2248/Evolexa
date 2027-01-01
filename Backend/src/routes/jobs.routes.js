const express = require("express");
const router = express.Router();

const {
    getJobs,
    getTrackedListings,
    addManualJob,
    addJobFromListing,
    changeJobStatus,
    editJob,
    removeJob,
    getJobHistory,
} = require("../controller/jobs.controller");
const verifyToken = require("../middleware/auth.middleware");
const { jobsLimiter } = require("../middleware/rateLimiter");

router.get("/", verifyToken, jobsLimiter, getJobs);
router.post("/", verifyToken, jobsLimiter, addManualJob);
router.get("/tracked-listings", verifyToken, jobsLimiter, getTrackedListings);
router.post("/from-listing", verifyToken, jobsLimiter, addJobFromListing);
router.get("/:id/history", verifyToken, jobsLimiter, getJobHistory);
router.patch("/:id/status", verifyToken, jobsLimiter, changeJobStatus);
router.patch("/:id", verifyToken, jobsLimiter, editJob);
router.delete("/:id", verifyToken, jobsLimiter, removeJob);

module.exports = router;