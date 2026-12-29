const express = require("express");
const router = express.Router();

const {
    getJobs,
    getTrackedListings,
    addJobFromListing,
    changeJobStatus,
} = require("../controller/jobs.controller");
const verifyToken = require("../middleware/auth.middleware");
const { jobsLimiter } = require("../middleware/rateLimiter");

router.get("/", verifyToken, jobsLimiter, getJobs);
router.get("/tracked-listings", verifyToken, jobsLimiter, getTrackedListings);
router.post("/from-listing", verifyToken, jobsLimiter, addJobFromListing);
router.patch("/:id/status", verifyToken, jobsLimiter, changeJobStatus);

module.exports = router;