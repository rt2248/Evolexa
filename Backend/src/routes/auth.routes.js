const express = require("express");
const router = express.Router();

const { signup, login, getMe, changePassword, googleAuthStart, googleAuthCallback } = require("../controller/auth.controller");
const verifyToken = require("../middleware/auth.middleware");
const { signupLimiter, loginLimiter, changePasswordLimiter, googleAuthLimiter } = require("../middleware/rateLimiter");

// Public authentication routes (rate limited by IP)
router.post("/signup", signupLimiter, signup);
router.post("/login", loginLimiter, login);

// Public Google OAuth 2.0 Authorization Code flow routes
router.get("/google", googleAuthLimiter, googleAuthStart);
router.get("/google/callback", googleAuthLimiter, googleAuthCallback);

// Authenticated user identity route
router.get("/me", verifyToken, getMe);

// Authenticated password change route (rate limited by authenticated user/IP: 5 per 15 min)
router.put("/change-password", verifyToken, changePasswordLimiter, changePassword);

module.exports = router;
