const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { hashPassword, comparePassword } = require("../utils/hash");
const { validatePassword } = require("../utils/passwordPolicy");
const {
    findUserbyEmail,
    findUserbyUsername,
    findUserByGoogleId,
    findUserById,
    getUserAuthDetailsById,
    createUser,
    createGoogleUser,
    linkGoogleAccountToUser,
    updateUserPasswordAndInvalidateSessions,
} = require("../models/files/user.model");
const {
    OAUTH_STATE_COOKIE,
    OAUTH_PKCE_COOKIE,
    parseCookies,
    generatePkcePair,
    createSignedState,
    verifySignedState,
    getRequestProtocol,
    getFrontendUrl,
    getRedirectUri,
    buildOAuthCookie,
    buildGoogleAuthorizationUrl,
    exchangeCodeForTokens,
    verifyGoogleIdTokenPayload,
    buildUsernameBase,
    appendRandomSuffix,
} = require("../services/auth/googleOAuth");

/**
 * User Registration
 * Checks both email and username uniqueness, enforces password policy,
 * and signs JWT containing the initial tokenVersion.
 */
const signup = async (req, res) => {
    try {
        const { firstname, midname, lastname, email, username, password } = req.body;

        if (!firstname || !lastname || !email || !username || !password) {
            return res.status(400).json({ message: "Required fields are missing" });
        }

        // 1. Server-side password strength policy check
        const passwordError = validatePassword(password);
        if (passwordError) {
            return res.status(400).json({ message: passwordError });
        }

        // 2. Email uniqueness check
        const existingEmail = await findUserbyEmail(email.trim().toLowerCase());
        if (existingEmail) {
            return res.status(409).json({ message: "Email already in use" });
        }

        // 3. Username uniqueness check
        const existingUsername = await findUserbyUsername(username.trim().toLowerCase());
        if (existingUsername) {
            return res.status(409).json({ message: "Username already in use" });
        }

        // 4. Hash password and persist user
        const passwordHash = await hashPassword(password);
        const newUser = await createUser({
            firstName: firstname.trim(),
            middleName: midname ? midname.trim() : null,
            lastName: lastname.trim(),
            email: email.trim().toLowerCase(),
            userName: username.trim().toLowerCase(),
            passwordHash,
        });

        // 5. Issue initial JWT containing tokenVersion (1)
        const token = jwt.sign(
            {
                userId: newUser.id,
                email: newUser.email,
                tokenVersion: newUser.token_version || 1,
            },
            process.env.JWT_SECRET,
            { expiresIn: "7d" }
        );

        res.status(201).json({
            message: "User registered successfully",
            token,
            user: {
                id: newUser.id,
                firstName: newUser.first_name,
                middleName: newUser.middle_name,
                lastName: newUser.last_name,
                email: newUser.email,
                username: newUser.user_name,
                createdAt: newUser.created_at,
                passwordChangedAt: newUser.password_changed_at || null,
            },
        });
    } catch (error) {
        // Handle concurrent registration race conditions via PostgreSQL unique violations (23505)
        if (error.code === "23505") {
            const detail = String(error.detail || "");
            const constraint = String(error.constraint || "");
            if (detail.includes("email") || constraint.includes("email")) {
                return res.status(409).json({ message: "Email already in use" });
            }
            if (detail.includes("user_name") || constraint.includes("user_name")) {
                return res.status(409).json({ message: "Username already in use" });
            }
            return res.status(409).json({ message: "An account with these credentials already exists" });
        }
        console.error("Signup error:", error.message);
        res.status(500).json({ message: "Server error" });
    }
};

/**
 * User Login
 * Authenticates via email or username and issues JWT containing current tokenVersion.
 */
const login = async (req, res) => {
    try {
        const { identifier, password } = req.body;

        if (!identifier || !password) {
            return res.status(400).json({ message: "Email/Username and password are required" });
        }

        const isEmail = identifier.includes("@");
        const cleanIdentifier = identifier.trim().toLowerCase();

        const user = isEmail
            ? await findUserbyEmail(cleanIdentifier)
            : await findUserbyUsername(cleanIdentifier);

        if (!user) {
            return res.status(401).json({ message: "Invalid credentials" });
        }

        if (!user.password_hash) {
            return res.status(401).json({ message: "This account uses Google Sign-In. Please continue with Google." });
        }

        const passwordMatch = await comparePassword(password, user.password_hash);
        if (!passwordMatch) {
            return res.status(401).json({ message: "Invalid credentials" });
        }

        const token = jwt.sign(
            {
                userId: user.id,
                email: user.email,
                tokenVersion: user.token_version || 1,
            },
            process.env.JWT_SECRET,
            { expiresIn: "7d" }
        );

        res.status(200).json({
            message: "Login successful",
            token,
            user: {
                id: user.id,
                firstName: user.first_name,
                lastName: user.last_name,
                email: user.email,
                username: user.user_name,
                passwordChangedAt: user.password_changed_at || null,
            },
        });
    } catch (error) {
        console.error("Login error:", error.message);
        res.status(500).json({ message: "Server error" });
    }
};

/**
 * Get Authenticated User Identity
 */
const getMe = async (req, res) => {
    try {
        const userId = req.user.userId;
        const user = await findUserById(userId);
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }
        res.status(200).json({
            user: {
                id: user.id,
                firstName: user.first_name,
                middleName: user.middle_name,
                lastName: user.last_name,
                email: user.email,
                username: user.user_name,
                createdAt: user.created_at,
                passwordChangedAt: user.password_changed_at || null,
                authProvider: user.auth_provider || "local",
                hasPassword: user.has_password !== undefined ? Boolean(user.has_password) : true,
            },
        });
    } catch (error) {
        console.error("Error fetching current user profile:", error.message);
        res.status(500).json({ message: "Server error" });
    }
};

/**
 * PUT /api/auth/change-password
 *
 * Secure password change workflow:
 * 1. Validates current password via bcrypt.
 * 2. Enforces password strength policy and rejection of identical new password.
 * 3. Atomically updates password hash, increments token_version, and updates password_changed_at.
 * 4. Issues fresh JWT with incremented tokenVersion, immediately revoking all other active sessions.
 */
const changePassword = async (req, res) => {
    try {
        const userId = req.user.userId;
        const { currentPassword, newPassword, confirmPassword } = req.body;

        // 1. Validate required fields
        if (!currentPassword || typeof currentPassword !== "string") {
            return res.status(400).json({ message: "Current password is required" });
        }
        if (!newPassword || typeof newPassword !== "string") {
            return res.status(400).json({ message: "New password is required" });
        }
        if (!confirmPassword || typeof confirmPassword !== "string") {
            return res.status(400).json({ message: "Please confirm your new password" });
        }

        // 2. Validate new password against security policy
        const policyError = validatePassword(newPassword);
        if (policyError) {
            return res.status(400).json({ message: policyError });
        }

        // 3. Confirm password matching
        if (newPassword !== confirmPassword) {
            return res.status(400).json({ message: "New password and confirmation do not match" });
        }

        // 4. Reject new password identical to current password
        if (currentPassword === newPassword) {
            return res.status(400).json({ message: "New password cannot be identical to the current password" });
        }

        // 5. Retrieve current auth state
        const user = await getUserAuthDetailsById(userId);
        if (!user) {
            return res.status(404).json({ message: "User account not found" });
        }

        if (!user.password_hash) {
            return res.status(400).json({ message: "This account signs in with Google and does not have a password set." });
        }

        // 6. Verify current password
        const isCurrentMatch = await comparePassword(currentPassword, user.password_hash);
        if (!isCurrentMatch) {
            return res.status(401).json({ message: "Incorrect current password" });
        }

        // 7. Hash new password
        const newPasswordHash = await hashPassword(newPassword);

        // 8. Atomically update hash, increment token_version, and set password_changed_at
        const updatedUser = await updateUserPasswordAndInvalidateSessions(
            userId,
            newPasswordHash,
            user.token_version
        );

        if (!updatedUser) {
            return res.status(409).json({ message: "Password update conflict. Please try again." });
        }

        // 9. Issue fresh JWT with incremented tokenVersion for the active session
        const freshToken = jwt.sign(
            {
                userId: updatedUser.id,
                email: updatedUser.email,
                tokenVersion: updatedUser.token_version,
            },
            process.env.JWT_SECRET,
            { expiresIn: "7d" }
        );

        res.status(200).json({
            message: "Password changed successfully",
            token: freshToken,
            passwordChangedAt: updatedUser.password_changed_at,
        });
    } catch (error) {
        console.error("Change password error:", error.message);
        res.status(500).json({ message: "Server error changing password" });
    }
};

/**
 * GET /api/auth/google
 * Initiates the server-side Google OAuth 2.0 Authorization Code flow with PKCE and CSRF state.
 */
const googleAuthStart = (req, res) => {
    const frontendUrl = getFrontendUrl();
    const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();

    if (!clientId || !clientSecret || !process.env.JWT_SECRET) {
        console.error("Google OAuth start error: missing GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, or JWT_SECRET");
        return res.redirect(`${frontendUrl}/login?oauth_error=not_configured`);
    }

    const nonce = crypto.randomBytes(24).toString("base64url");
    const state = createSignedState(nonce);
    const { codeVerifier, codeChallenge } = generatePkcePair();
    const redirectUri = getRedirectUri(req);
    const secure = process.env.NODE_ENV === "production" || getRequestProtocol(req) === "https";

    res.setHeader("Set-Cookie", [
        buildOAuthCookie(OAUTH_STATE_COOKIE, nonce, { maxAgeSeconds: 600, secure }),
        buildOAuthCookie(OAUTH_PKCE_COOKIE, codeVerifier, { maxAgeSeconds: 600, secure }),
    ]);

    const authUrl = buildGoogleAuthorizationUrl({
        clientId,
        redirectUri,
        state,
        codeChallenge,
    });

    return res.redirect(authUrl);
};

/**
 * GET /api/auth/google/callback
 * Verifies CSRF state + PKCE, exchanges the Google authorization code server-side,
 * finds/links/creates the user, issues Evolexa's JWT, and redirects back via URL fragment.
 */
const googleAuthCallback = async (req, res) => {
    const frontendUrl = getFrontendUrl();
    const secure = process.env.NODE_ENV === "production" || getRequestProtocol(req) === "https";

    // Always clear one-time OAuth cookies immediately to prevent replay
    res.setHeader("Set-Cookie", [
        buildOAuthCookie(OAUTH_STATE_COOKIE, "", { maxAgeSeconds: 0, secure }),
        buildOAuthCookie(OAUTH_PKCE_COOKIE, "", { maxAgeSeconds: 0, secure }),
    ]);

    const redirectWithError = (code) => res.redirect(`${frontendUrl}/login?oauth_error=${encodeURIComponent(code)}`);

    if (req.query.error) {
        return redirectWithError("google_denied");
    }

    const code = typeof req.query.code === "string" ? req.query.code.trim() : "";
    const stateParam = typeof req.query.state === "string" ? req.query.state : "";

    if (!code) {
        return redirectWithError("missing_code");
    }

    const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
    if (!clientId || !clientSecret || !process.env.JWT_SECRET) {
        return redirectWithError("not_configured");
    }

    const cookies = parseCookies(req.headers.cookie);
    const cookieNonce = cookies[OAUTH_STATE_COOKIE];
    const codeVerifier = cookies[OAUTH_PKCE_COOKIE];

    const stateCheck = verifySignedState(stateParam, cookieNonce);
    if (!stateCheck.valid || !codeVerifier) {
        return redirectWithError("invalid_state");
    }

    try {
        const redirectUri = getRedirectUri(req);
        const tokens = await exchangeCodeForTokens({
            code,
            codeVerifier,
            clientId,
            clientSecret,
            redirectUri,
        });

        const profile = verifyGoogleIdTokenPayload(tokens.id_token, { expectedClientId: clientId });

        let user = await findUserByGoogleId(profile.googleId);

        if (!user) {
            const existingByEmail = await findUserbyEmail(profile.email);
            if (existingByEmail) {
                if (existingByEmail.google_id && existingByEmail.google_id !== profile.googleId) {
                    return redirectWithError("account_conflict");
                }
                user = (await linkGoogleAccountToUser(existingByEmail.id, profile.googleId)) || existingByEmail;
            } else {
                const usernameBase = buildUsernameBase(profile.email);
                let created = null;

                for (let attempt = 0; attempt < 6; attempt++) {
                    const candidateUsername = attempt === 0 ? usernameBase : appendRandomSuffix(usernameBase);
                    try {
                        created = await createGoogleUser({
                            firstName: profile.firstName,
                            lastName: profile.lastName,
                            email: profile.email,
                            userName: candidateUsername,
                            googleId: profile.googleId,
                        });
                        break;
                    } catch (insertErr) {
                        if (insertErr.code !== "23505") throw insertErr;
                        const detail = String(insertErr.detail || "");
                        const constraint = String(insertErr.constraint || "");
                        if (detail.includes("email") || constraint.includes("email")) {
                            const racedUser = await findUserbyEmail(profile.email);
                            if (racedUser && (!racedUser.google_id || racedUser.google_id === profile.googleId)) {
                                created = racedUser.google_id
                                    ? racedUser
                                    : (await linkGoogleAccountToUser(racedUser.id, profile.googleId)) || racedUser;
                                break;
                            }
                            return redirectWithError("account_conflict");
                        }
                        if (detail.includes("google_id") || constraint.includes("google_id")) {
                            created = await findUserByGoogleId(profile.googleId);
                            if (created) break;
                        }
                        // Otherwise username collided; retry with random suffix
                    }
                }

                if (!created) {
                    return redirectWithError("server_error");
                }
                user = created;
            }
        }

        const appToken = jwt.sign(
            {
                userId: user.id,
                email: user.email,
                tokenVersion: user.token_version || 1,
            },
            process.env.JWT_SECRET,
            { expiresIn: "7d" }
        );

        // Return token in URL fragment so it is never sent to servers or Referer headers
        return res.redirect(`${frontendUrl}/oauth/callback#token=${encodeURIComponent(appToken)}`);
    } catch (error) {
        console.error("Google OAuth callback error:", error.message);
        if (error.code === "EMAIL_UNVERIFIED") {
            return redirectWithError("email_unverified");
        }
        if (error.code === "TOKEN_EXCHANGE_FAILED") {
            return redirectWithError("token_exchange_failed");
        }
        return redirectWithError("server_error");
    }
};

module.exports = {
    signup,
    login,
    getMe,
    changePassword,
    googleAuthStart,
    googleAuthCallback,
};
