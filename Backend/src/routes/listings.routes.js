const express = require("express");
const router = express.Router();

const {
  getJobListings,
  getLocations,
  getTags,
  getRecommendations,
} = require("../controller/listings.controller");
const verifyToken = require("../middleware/auth.middleware");
const { listingsLimiter, recommendationsLimiter } = require("../middleware/rateLimiter");

router.get("/recommendations", verifyToken, recommendationsLimiter, getRecommendations);
router.get("/locations", verifyToken, listingsLimiter, getLocations);
router.get("/tags", verifyToken, listingsLimiter, getTags);
router.get("/", verifyToken, listingsLimiter, getJobListings);

module.exports = router;