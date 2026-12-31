const express = require("express");
const router = express.Router();

const {
    getJobs,
    getTrackedListings,
    addManualJob,
    addJobFromListing,
    changeJobStatus,
} = require("../controller/jobs.controller");
const verifyToken = require("../middleware/auth.middleware");
const { jobsLimiter } = require("../middleware/rateLimiter");

router.get("/", verifyToken, jobsLimiter, getJobs);
router.post("/", verifyToken, jobsLimiter, addManualJob);
router.get("/tracked-listings", verifyToken, jobsLimiter, getTrackedListings);
router.post("/from-listing", verifyToken, jobsLimiter, addJobFromListing);
router.patch("/:id/status", verifyToken, jobsLimiter, changeJobStatus);

module.exports = router;