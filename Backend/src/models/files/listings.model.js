const pool = require("../../configs/db");

const LOCATION_ALIAS_GROUPS = [
    ["bengaluru", "bangalore"],
    ["mumbai", "bombay"],
    ["delhi", "new delhi", "delhi ncr", "noida", "gurgaon", "gurugram"],
    ["kolkata", "calcutta"],
    ["chennai", "madras"],
    ["san francisco", "sf", "bay area"],
    ["new york", "nyc", "new york city"],
];

const expandLocationTerms = (rawLocation) => {
    if (!rawLocation || typeof rawLocation !== "string") return [];
    const clean = rawLocation.trim().toLowerCase();
    if (!clean) return [];

    const terms = new Set([clean]);
    for (const group of LOCATION_ALIAS_GROUPS) {
        if (group.some((alias) => alias === clean)) {
            for (const alias of group) terms.add(alias);
        }
    }
    return Array.from(terms);
};

const buildListingConditions = (filters = {}) => {
    const {
        search, type, workMode, experienceLevel, location,
        salaryMin, salaryMax, postedWithin, tags, includeInactive,
    } = filters;

    const conditions = [];
    const values = [];
    let paramIndex = 1;

    if (!includeInactive) {
        conditions.push("jl.is_active = TRUE");
    }

    if (search) {
        conditions.push(`(jl.title ILIKE $${paramIndex} OR jl.company ILIKE $${paramIndex})`);
        values.push(`%${search}%`);
        paramIndex++;
    }

    if (type) {
        conditions.push(`jl.job_type = $${paramIndex}`);
        values.push(type);
        paramIndex++;
    }

    if (workMode) {
        conditions.push(`jl.work_mode = $${paramIndex}`);
        values.push(workMode);
        paramIndex++;
    }

    if (experienceLevel) {
        conditions.push(`jl.experience_level = $${paramIndex}`);
        values.push(experienceLevel);
        paramIndex++;
    }

    if (location) {
        const terms = expandLocationTerms(location);
        if (terms.length > 0) {
            const patterns = terms.map((term) => `%${term}%`);
            conditions.push(`jl.location ILIKE ANY($${paramIndex})`);
            values.push(patterns);
            paramIndex++;
        }
    }

    if (salaryMin) {
        conditions.push(`jl.compensation_max >= $${paramIndex}`);
        values.push(salaryMin);
        paramIndex++;
    }

    if (salaryMax) {
        conditions.push(`jl.compensation_min <= $${paramIndex}`);
        values.push(salaryMax);
        paramIndex++;
    }

    if (postedWithin) {
        const intervalMap = { day: "1 day", week: "7 days", month: "30 days" };
        const interval = intervalMap[postedWithin];
        if (interval) {
            conditions.push(`jl.posted_date >= NOW() - INTERVAL '${interval}'`);
        }
    }

    if (tags && tags.length > 0) {
        conditions.push(`jl.id IN (
            SELECT lt2.listing_id FROM listing_tags lt2
            JOIN tags t2 ON t2.id = lt2.tag_id
            WHERE t2.name = ANY($${paramIndex})
        )`);
        values.push(tags.map((t) => t.toLowerCase()));
        paramIndex++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    return { whereClause, values, nextParamIndex: paramIndex };
};

const getListings = async (filters = {}) => {
    const { whereClause, values } = buildListingConditions(filters);

    const query = `
        SELECT
            jl.id, jl.title, jl.company, jl.location, jl.raw_location, jl.department,
            jl.job_type, jl.work_mode, jl.experience_level,
            jl.compensation_min, jl.compensation_max, jl.compensation_period, jl.compensation_currency,
            jl.posted_date, jl.description, jl.requirements, jl.link,
            jl.source, jl.source_url, jl.is_active, jl.created_at,
            COALESCE(ARRAY_AGG(DISTINCT t.name) FILTER (WHERE t.name IS NOT NULL), '{}') AS tags
        FROM job_listings jl
        LEFT JOIN listing_tags lt ON lt.listing_id = jl.id
        LEFT JOIN tags t ON t.id = lt.tag_id
        ${whereClause}
        GROUP BY jl.id
        ORDER BY jl.posted_date DESC, jl.id ASC`;
    const result = await pool.query(query, values);
    return result.rows;
};

const getListingsPage = async (filters = {}, { page = 1, limit = 30 } = {}) => {
    const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 30, 1), 100);
    const safePage = Math.max(Number.parseInt(page, 10) || 1, 1);
    const offset = (safePage - 1) * safeLimit;

    const { whereClause, values, nextParamIndex } = buildListingConditions(filters);

    const countQuery = `
        SELECT COUNT(*)::int AS total
        FROM job_listings jl
        ${whereClause}`;
    const dataQuery = `
        SELECT
            jl.id, jl.title, jl.company, jl.location, jl.raw_location, jl.department,
            jl.job_type, jl.work_mode, jl.experience_level,
            jl.compensation_min, jl.compensation_max, jl.compensation_period, jl.compensation_currency,
            jl.posted_date, jl.description, jl.requirements, jl.link,
            jl.source, jl.source_url, jl.is_active, jl.created_at,
            COALESCE(ARRAY_AGG(DISTINCT t.name) FILTER (WHERE t.name IS NOT NULL), '{}') AS tags
        FROM job_listings jl
        LEFT JOIN listing_tags lt ON lt.listing_id = jl.id
        LEFT JOIN tags t ON t.id = lt.tag_id
        ${whereClause}
        GROUP BY jl.id
        ORDER BY jl.posted_date DESC, jl.id ASC
        LIMIT $${nextParamIndex} OFFSET $${nextParamIndex + 1}`;

    const [countRes, dataRes] = await Promise.all([
        pool.query(countQuery, values),
        pool.query(dataQuery, [...values, safeLimit, offset]),
    ]);

    const total = countRes.rows[0]?.total ?? 0;
    const totalPages = Math.max(Math.ceil(total / safeLimit), 1);

    return {
        rows: dataRes.rows,
        total,
        page: safePage,
        limit: safeLimit,
        totalPages,
        hasMore: safePage < totalPages,
    };
};

const getDistinctLocations = async () => {
    const result = await pool.query(
        "SELECT DISTINCT location FROM job_listings WHERE is_active = TRUE ORDER BY location ASC"
    );
    return result.rows.map((row) => row.location);
};

const getDistinctTags = async () => {
    const result = await pool.query(
        `SELECT DISTINCT t.name
         FROM tags t
         JOIN listing_tags lt ON lt.tag_id = t.id
         JOIN job_listings jl ON jl.id = lt.listing_id
         WHERE jl.is_active = TRUE
         ORDER BY t.name ASC`
    );
    return result.rows.map((row) => row.name);
};

module.exports = {
    expandLocationTerms,
    buildListingConditions,
    getListings,
    getListingsPage,
    getDistinctLocations,
    getDistinctTags,
};