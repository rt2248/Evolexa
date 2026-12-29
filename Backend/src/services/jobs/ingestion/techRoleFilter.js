/**
 * Broader-Tech Role Filter
 *
 * Keeps Evolexa's catalog focused on software engineering, cloud/DevOps/SRE,
 * data/AI/ML, cybersecurity, QA/testing, product management, and UI/UX/product
 * design while excluding non-tech corporate functions (sales, HR, recruiting,
 * legal, finance, marketing, support, facilities, etc.).
 */

const NON_TECH_TITLE_PATTERNS = [
    /\b(recruiter|recruiting|talent acquisition|sourcer)\b/i,
    /\b(account executive|sales representative|sales rep|sales manager|sales director|account manager|business development|bdr|sdr|inside sales|field sales|channel sales|partnerships manager)\b/i,
    /\b(human resources|hr business partner|hr manager|hr generalist|hr coordinator|people partner|people ops|people operations|compensation|benefits specialist|payroll)\b/i,
    /\b(legal counsel|general counsel|corporate counsel|attorney|lawyer|paralegal|compliance officer|privacy counsel)\b/i,
    /\b(accountant|accounting|bookkeeper|controller|treasury|tax manager|auditor|financial analyst|fp&a|finance manager|investor relations|billing specialist)\b/i,
    /\b(customer support|customer service|customer success|technical support representative|call center|helpdesk|help desk)\b/i,
    /\b(marketing manager|growth marketer|content writer|copywriter|social media|brand manager|pr manager|public relations|communications manager|events? manager|event coordinator|demand gen|seo specialist)\b/i,
    /\b(executive assistant|administrative assistant|office manager|receptionist|facilities|workplace coordinator|real estate|travel coordinator|procurement|supply chain|warehouse|logistics coordinator)\b/i,
    /\b(nurse|physician|doctor|therapist|teacher|instructor|yoga|driver|chef|cashier|retail associate)\b/i,
];

const TECH_TITLE_PATTERNS = [
    // Software Engineering & Development
    /\b(software|full[\s-]?stack|front[\s-]?end|back[\s-]?end|web|mobile|ios|android|flutter|react native|kotlin|swift|java|python|golang|rust|ruby|php|node\.?js|typescript|javascript|embedded|firmware|systems?|kernel|compiler|graphics|game|blockchain|web3|smart contract)\s+(engineer|developer|programmer|architect|lead|intern|scientist)\b/i,
    /\b(software engineering|swe|sde|mts|member of technical staff)\b/i,
    /\b(engineer|developer|architect)\b.*\b(react|angular|vue|next\.?js|node|python|java|go|golang|rust|c\+\+|c#|\.net|kubernetes|aws|gcp|azure|cloud|platform|infrastructure|api|distributed|backend|frontend|fullstack)\b/i,
    /\b(staff|principal|senior|sr\.?|junior|jr\.?|lead|associate)\s+(engineer|developer)\b/i,
    /\b(engineering manager|director of engineering|vp of engineering|head of engineering|cto|chief technology officer|tech lead|technical lead)\b/i,
    /\b(solutions? architect|solutions? engineer|sales engineer|forward deployed engineer|integration engineer|developer advocate|developer relations|devrel|technical writer)\b/i,

    // Cloud, DevOps, SRE, Infrastructure, Platform
    /\b(devops|devsecops|site reliability|sre|cloud engineer|cloud architect|infrastructure engineer|platform engineer|release engineer|build engineer|network engineer|systems? administrator|sysadmin|linux engineer|database administrator|dba)\b/i,

    // Data, AI, ML
    /\b(data scientist|data science|data engineer|data analyst|analytics engineer|business intelligence|bi analyst|bi engineer|machine learning|ml engineer|ai engineer|ai researcher|deep learning|nlp engineer|computer vision|llm engineer|research scientist|applied scientist|mlops)\b/i,

    // Security
    /\b(security engineer|cybersecurity|infosec|information security|appsec|application security|cloud security|penetration tester|pentester|red team|blue team|soc analyst|threat intelligence|vulnerability researcher|security analyst|security architect)\b/i,

    // QA & Testing
    /\b(qa engineer|qa developer|qa analyst|quality assurance|sdet|test engineer|automation engineer|performance engineer|reliability engineer)\b/i,

    // Product & Design
    /\b(product manager|technical product manager|group product manager|product owner|product lead|head of product|vp of product|director of product)\b/i,
    /\b(product designer|ux designer|ui designer|ui\/ux|ux researcher|ux engineer|design engineer|interaction designer|visual designer|design systems?)\b/i,
];

const NON_TECH_DEPARTMENT_PATTERNS = [
    /\b(sales|marketing|human resources|hr|people|recruiting|talent|legal|finance|accounting|workplace|facilities|operations|customer success|customer support|communications)\b/i,
];

const TECH_DEPARTMENT_PATTERNS = [
    /\b(engineering|software|technology|tech|platform|infrastructure|devops|sre|cloud|data|analytics|machine learning|ai|security|infosec|product|design|ux|qa|quality)\b/i,
];

/**
 * Determines whether a raw or normalized listing belongs to Evolexa's broader tech scope.
 *
 * @param {Object} input
 * @param {string} [input.title]
 * @param {string} [input.department]
 * @param {string[]} [input.tags]
 * @returns {boolean}
 */
function isTechRole({ title = "", department = "" } = {}) {
    const cleanTitle = typeof title === "string" ? title.trim() : "";
    const cleanDept = typeof department === "string" ? department.trim() : "";

    if (!cleanTitle) return false;

    // 1. Explicit non-tech role titles are rejected immediately (e.g. "Technical Recruiter", "Account Executive")
    if (NON_TECH_TITLE_PATTERNS.some((re) => re.test(cleanTitle))) {
        return false;
    }

    // 2. Strong positive match on role title
    if (TECH_TITLE_PATTERNS.some((re) => re.test(cleanTitle))) {
        return true;
    }

    // 3. Fallback to department only when department is clearly tech and not excluded
    if (
        cleanDept &&
        !NON_TECH_DEPARTMENT_PATTERNS.some((re) => re.test(cleanDept)) &&
        TECH_DEPARTMENT_PATTERNS.some((re) => re.test(cleanDept))
    ) {
        return true;
    }

    return false;
}

module.exports = {
    isTechRole,
    TECH_TITLE_PATTERNS,
    NON_TECH_TITLE_PATTERNS,
};
