import { Browser, sleep } from '../Frontend/.agents/skills/design-taste-frontend/scripts/lib/cdp.mjs';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
require('../Backend/node_modules/dotenv').config({ path: './Backend/.env' });
const jwt = require('../Backend/node_modules/jsonwebtoken');
const dummyListings = require('../Backend/src/scripts/data/listingsSeedData.js');

const ADMIN_USER_ID = '6564608c-35f5-40da-ac8a-b47f6e595d2d';
const adminToken = jwt.sign(
  { userId: ADMIN_USER_ID, tokenVersion: 1 },
  process.env.JWT_SECRET || 'dev-secret-key',
  { expiresIn: '4h' }
);

const mode = process.argv[2] || 'baseline';
const outDir = path.join('./scratch', `obsidian_${mode}_screenshots`);
if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

// Realistic mock dataset matching exact Backend DTO contracts
const MOCK_PROFILE = {
  id: ADMIN_USER_ID,
  firstName: 'Aarav',
  middleName: '',
  lastName: 'Mehta',
  username: 'aarav_dev',
  email: 'aarav.mehta@evolexa.dev',
  headline: 'Senior Frontend Systems Engineer · React & Design Systems',
  bio: 'Building resilient, accessible web applications and data-dense telemetry interfaces with React, TypeScript, and modern CSS.',
  location: 'Bengaluru, India',
  skills: ['React', 'TypeScript', 'JavaScript', 'CSS', 'Node.js', 'PostgreSQL', 'GraphQL'],
  experience: [
    {
      title: 'Senior Frontend Engineer',
      company: 'Atlassian',
      startDate: '2023-04',
      endDate: '',
      current: true,
      description: 'Led the design system migration and performance optimization for real-time collaboration views.',
    },
    {
      title: 'Software Engineer II',
      company: 'Razorpay',
      startDate: '2021-01',
      endDate: '2023-03',
      current: false,
      description: 'Built merchant payout workflows and high-throughput checkout dashboards.',
    },
  ],
  portfolioUrl: 'https://aaravmehta.dev',
  githubUrl: 'https://github.com/aaravmehta',
  linkedinUrl: 'https://linkedin.com/in/aaravmehta',
  twitterUrl: 'https://twitter.com/aarav_dev',
  isPublicProfile: true,
  showEmail: false,
  showLocation: true,
  showBio: true,
  showSkills: true,
  showExperience: true,
  showLinks: true,
  avatarUrl: null,
  createdAt: '2025-08-12T10:00:00Z',
  passwordChangedAt: '2026-10-02T14:30:00Z',
};

const MOCK_LISTINGS = dummyListings.slice(0, 18).map((item, idx) => ({
  id: `listing-${idx + 1}`,
  ...item,
  compensationCurrency: 'INR',
  score: idx < 4 ? 92 - idx * 4 : idx < 9 ? 76 - (idx - 4) * 3 : 55,
  tier: idx < 4 ? 'EXCELLENT' : idx < 9 ? 'GOOD' : 'POTENTIAL',
  matchedSkills: (item.tags || []).slice(0, 2),
  missingSkills: (item.tags || []).slice(2),
}));

const MOCK_JOBS = [
  { id: 'job-1', company: 'Atlassian', role: 'Frontend Developer', jobType: 'fulltime', workMode: 'hybrid', status: 'interview', appliedDate: '2026-11-18', deadline: '2026-12-15', compensationMin: 1800000, compensationMax: 2400000, compensationPeriod: 'yearly', compensationCurrency: 'INR', listingId: 'listing-1', notes: 'Completed system design round cleanly.' },
  { id: 'job-2', company: 'Razorpay', role: 'Backend Engineer - Node.js', jobType: 'fulltime', workMode: 'hybrid', status: 'oa', appliedDate: '2026-11-22', deadline: '2026-12-10', compensationMin: 1600000, compensationMax: 2000000, compensationPeriod: 'yearly', compensationCurrency: 'INR', listingId: 'listing-2', notes: 'HackerRank assessment due soon.' },
  { id: 'job-3', company: 'CRED', role: 'Product Designer', jobType: 'fulltime', workMode: 'onsite', status: 'offer', appliedDate: '2026-10-28', deadline: '2026-12-18', compensationMin: 1800000, compensationMax: 2400000, compensationPeriod: 'yearly', compensationCurrency: 'INR', listingId: 'listing-26', notes: 'Compensation breakdown under review.' },
  { id: 'job-4', company: 'Google', role: 'Software Engineer Intern', jobType: 'internship', workMode: 'hybrid', status: 'applied', appliedDate: '2026-11-29', deadline: '2026-12-22', compensationMin: 100000, compensationMax: 130000, compensationPeriod: 'monthly', compensationCurrency: 'INR', listingId: 'listing-3', notes: 'Referred by staff engineer.' },
  { id: 'job-5', company: 'Groww', role: 'Site Reliability Engineer', jobType: 'fulltime', workMode: 'remote', status: 'saved', appliedDate: null, deadline: '2026-12-30', compensationMin: 2000000, compensationMax: 2600000, compensationPeriod: 'yearly', compensationCurrency: 'INR', listingId: 'listing-12', notes: 'Tailoring resume for Kubernetes experience.' },
  { id: 'job-6', company: 'Innovaccer', role: 'Full Stack Developer', jobType: 'fulltime', workMode: 'remote', status: 'accepted', appliedDate: '2026-10-12', deadline: null, compensationMin: 1400000, compensationMax: 1800000, compensationPeriod: 'yearly', compensationCurrency: 'INR', listingId: 'listing-5', notes: 'Signed initial offer.' },
  { id: 'job-7', company: 'Paytm', role: 'Backend Developer', jobType: 'fulltime', workMode: 'hybrid', status: 'rejected', appliedDate: '2026-10-05', deadline: null, compensationMin: 1200000, compensationMax: 1500000, compensationPeriod: 'yearly', compensationCurrency: 'INR', listingId: 'listing-13', notes: 'Position filled internally.' },
  { id: 'job-8', company: 'Cars24', role: 'Frontend Engineer', jobType: 'fulltime', workMode: 'remote', status: 'applied', appliedDate: '2026-11-10', deadline: '2026-12-12', compensationMin: 1500000, compensationMax: 1900000, compensationPeriod: 'yearly', compensationCurrency: 'INR', listingId: 'listing-14', notes: 'Follow up with recruiter.' },
  { id: 'job-9', company: 'Zoho', role: 'DevOps Engineer', jobType: 'fulltime', workMode: 'onsite', status: 'interview', appliedDate: '2026-11-15', deadline: '2026-12-14', compensationMin: 1800000, compensationMax: 2400000, compensationPeriod: 'yearly', compensationCurrency: 'INR', listingId: 'listing-6', notes: 'Final managerial panel scheduled.' },
];

const MOCK_INSIGHTS_SUMMARY = {
  success: true,
  range: '30d',
  volumeMetrics: {
    trackedOpportunities: 9,
    submittedApplications: 8,
    cumulativeOffers: 2,
    cumulativeRejections: 1,
  },
  snapshotMetrics: {
    activeInPipeline: 5,
    interviewsInProgress: 2,
    pendingOffers: 1,
  },
  submissionActivity: {
    totalInPeriod: 8,
    dailySeries: [
      { date: '2026-11-10', count: 1 },
      { date: '2026-11-14', count: 2 },
      { date: '2026-11-18', count: 1 },
      { date: '2026-11-22', count: 2 },
      { date: '2026-11-28', count: 1 },
      { date: '2026-12-03', count: 1 },
    ],
  },
  staleAlerts: {
    thresholdDays: 14,
    staleCount: 1,
    applications: [
      {
        id: 'job-8',
        company: 'Cars24',
        role: 'Frontend Engineer',
        status: 'applied',
        daysInactive: 26,
        lastUpdated: '2026-11-10T10:00:00Z',
      },
    ],
  },
  ruleBasedInsights: [
    {
      id: 'ins-1',
      type: 'positive',
      title: 'Strong Interview Conversion',
      message: '25% of your submitted applications progressed to technical interviews.',
    },
    {
      id: 'ins-2',
      type: 'warning',
      title: 'Follow-Up Recommended',
      message: 'Cars24 · Frontend Engineer has remained in Applied stage for 26 days.',
    },
  ],
};

const MOCK_PIPELINE = {
  success: true,
  snapshotTotal: 9,
  activeSegment: {
    totalActive: 7,
    stages: [
      { status: 'saved', label: 'Saved', count: 1, percentage: 11.1 },
      { status: 'applied', label: 'Applied', count: 2, percentage: 22.2 },
      { status: 'oa', label: 'Online Assessment', count: 1, percentage: 11.1 },
      { status: 'interview', label: 'Interview', count: 2, percentage: 22.2 },
      { status: 'offer', label: 'Offer', count: 1, percentage: 11.1 },
    ],
  },
  closedSegment: {
    totalClosed: 2,
    stages: [
      { status: 'accepted', label: 'Accepted', count: 1, percentage: 11.1 },
      { status: 'rejected', label: 'Rejected', count: 1, percentage: 11.1 },
    ],
  },
};

const MOCK_SKILL_FIT = {
  success: true,
  userDeclaredSkills: MOCK_PROFILE.skills,
  coverage: {
    totalTrackedJobs: 9,
    listingLinkedJobs: 7,
    unlinkedJobs: 2,
    coveragePercentage: 78,
  },
  jobFitSummaries: [
    { jobId: 'job-1', company: 'Atlassian', role: 'Frontend Developer', status: 'interview', matchPercentage: 92, identifiableSkills: ['React', 'JavaScript', 'CSS'], matchedSkills: ['React', 'JavaScript', 'CSS'], missingSkills: [], qualitativeRequirements: ['3+ years React'], unrecognizedTerms: [] },
    { jobId: 'job-2', company: 'Razorpay', role: 'Backend Engineer', status: 'oa', matchPercentage: 78, identifiableSkills: ['Node.js', 'PostgreSQL', 'REST API'], matchedSkills: ['Node.js', 'PostgreSQL'], missingSkills: ['REST API'], qualitativeRequirements: [], unrecognizedTerms: [] },
    { jobId: 'job-8', company: 'Cars24', role: 'Frontend Engineer', status: 'applied', matchPercentage: 88, identifiableSkills: ['React', 'TypeScript', 'CSS'], matchedSkills: ['React', 'TypeScript', 'CSS'], missingSkills: [], qualitativeRequirements: [], unrecognizedTerms: [] },
  ],
};

function getMockResponse(urlStr) {
  const url = new URL(urlStr);
  const p = url.pathname;
  if (p === '/api/profile/me') return { success: true, profile: MOCK_PROFILE };
  if (p === '/api/auth/me') return { success: true, user: MOCK_PROFILE };
  if (p === '/api/resume') return { success: true, resume: { id: 'res-1', filename: 'Aarav_Mehta_Frontend_2026.pdf', fileSize: 284120, uploadedAt: '2026-10-14T09:00:00Z' } };
  if (p === '/api/settings') return { success: true, settings: { returnPromptsEnabled: true } };
  if (p === '/api/jobs/tracked-listings') return { success: true, trackedMap: { 'listing-1': 'job-1', 'listing-2': 'job-2', 'listing-3': 'job-4', 'listing-5': 'job-6' } };
  if (p === '/api/jobs') return { success: true, jobs: MOCK_JOBS };
  if (p === '/api/listings/recommendations') {
    return {
      success: true,
      profileState: 'EVALUATED',
      candidateEvidenceCoverage: 0.85,
      summary: { totalRecommended: 9, excellentCount: 4, goodCount: 3, potentialCount: 2, totalEvaluated: 18, onboardingCount: 0 },
      recommendations: {
        excellent: MOCK_LISTINGS.slice(0, 4),
        good: MOCK_LISTINGS.slice(4, 7),
        potential: MOCK_LISTINGS.slice(7, 9),
        onboarding: [],
      },
    };
  }
  if (p === '/api/listings/locations') return { success: true, locations: ['Bangalore', 'Remote', 'Hyderabad', 'Mumbai', 'Gurugram'] };
  if (p === '/api/listings/tags') return { success: true, tags: ['react', 'typescript', 'nodejs', 'css', 'postgresql', 'aws'] };
  if (p === '/api/listings') return { success: true, listings: MOCK_LISTINGS };
  if (p === '/api/insights/summary') return MOCK_INSIGHTS_SUMMARY;
  if (p === '/api/insights/pipeline') return MOCK_PIPELINE;
  if (p === '/api/insights/skill-fit') return MOCK_SKILL_FIT;
  return { success: true };
}

async function setTheme(page, themeMode) {
  await page.eval((m) => {
    localStorage.setItem('evolexa.theme', m);
    document.documentElement.setAttribute('data-theme', m);
    document.documentElement.classList.remove('light', 'dark');
    document.documentElement.classList.add(m);
    window.dispatchEvent(new CustomEvent('evolexa:theme-change', { detail: m }));
  }, themeMode);
  await sleep(450);
}

const ROUTES = [
  { name: '01_landing', path: '/', auth: false },
  { name: '02_login', path: '/login', auth: false },
  { name: '03_signup', path: '/signup', auth: false },
  { name: '04_dashboard', path: '/dashboard', auth: true },
  { name: '05_jobsearch', path: '/jobsearch', auth: true },
  { name: '06_applications', path: '/applications', auth: true },
  { name: '07_insights', path: '/insights', auth: true },
  { name: '08_career_strategist', path: '/career-strategist', auth: true },
  { name: '09_network', path: '/network', auth: true },
  { name: '10_profile', path: '/profile', auth: true },
];

async function run() {
  const browser = await Browser.launch({ width: 1440, height: 960 });
  const page = await browser.newPage({ width: 1440, height: 960, dsf: 1 });

  // Intercept /api/ calls cleanly so UI states render richly regardless of backend state
  await page.send('Fetch.enable', {
    patterns: [{ urlPattern: '*/api/*', requestStage: 'Request' }],
  });
  browser.on(page.sessionId, 'Fetch.requestPaused', async (ev) => {
    const { requestId, request } = ev;
    if (request.method === 'OPTIONS') {
      await page.send('Fetch.fulfillRequest', {
        requestId,
        responseCode: 204,
        responseHeaders: [
          { name: 'Access-Control-Allow-Origin', value: '*' },
          { name: 'Access-Control-Allow-Methods', value: 'GET, POST, PUT, PATCH, DELETE, OPTIONS' },
          { name: 'Access-Control-Allow-Headers', value: 'Authorization, Content-Type' },
        ],
      }).catch(() => {});
      return;
    }
    const payload = getMockResponse(request.url);
    const bodyBase64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
    await page.send('Fetch.fulfillRequest', {
      requestId,
      responseCode: 200,
      responseHeaders: [
        { name: 'Content-Type', value: 'application/json' },
        { name: 'Access-Control-Allow-Origin', value: '*' },
      ],
      body: bodyBase64,
    }).catch(() => {});
  });

  await page.goto('http://localhost:5174/login', { settleMs: 600 });
  await page.eval((t) => localStorage.setItem('token', t), adminToken);

  const report = [];

  for (const r of ROUTES) {
    console.log(`[${mode}] Capturing ${r.path}...`);
    await page.setViewport({ width: 1440, height: 960, dsf: 1, mobile: false });
    await page.goto(`http://localhost:5174${r.path}`, { settleMs: 1400 });

    await setTheme(page, 'dark');
    await page.screenshot({ path: path.join(outDir, `${r.name}_dark_desktop.png`) });

    const darkMetrics = await page.eval(() => {
      const h1 = document.querySelector('h1');
      const body = document.body;
      const rootEl = document.querySelector('.dashboard-window') || document.querySelector('.landing-page') || document.querySelector('.auth-page');
      const win = document.querySelector('[data-theme]');
      return {
        h1Font: h1 ? getComputedStyle(h1).fontFamily : null,
        h1Size: h1 ? getComputedStyle(h1).fontSize : null,
        bodyFont: getComputedStyle(body).fontFamily,
        rootBg: win ? getComputedStyle(win).backgroundColor : getComputedStyle(body).backgroundColor,
        innerBg: rootEl ? getComputedStyle(rootEl).backgroundColor : null,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      };
    });

    await setTheme(page, 'light');
    await page.screenshot({ path: path.join(outDir, `${r.name}_light_desktop.png`) });

    const lightMetrics = await page.eval(() => {
      const h1 = document.querySelector('h1');
      const win = document.querySelector('[data-theme]');
      return {
        h1Font: h1 ? getComputedStyle(h1).fontFamily : null,
        rootBg: win ? getComputedStyle(win).backgroundColor : getComputedStyle(document.body).backgroundColor,
      };
    });

    // Mobile capture for key pages (390x844)
    await page.setViewport({ width: 390, height: 844, dsf: 1, mobile: true });
    await sleep(350);
    await setTheme(page, 'dark');
    await page.screenshot({ path: path.join(outDir, `${r.name}_dark_mobile.png`) });

    const mobileMetrics = await page.eval(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }));

    report.push({
      route: r.path,
      dark: darkMetrics,
      light: lightMetrics,
      mobile: mobileMetrics,
      consoleErrors: [...page.consoleErrors],
    });
    page.consoleErrors.length = 0;
  }

  fs.writeFileSync(path.join(outDir, 'metrics.json'), JSON.stringify(report, null, 2));
  await browser.close();
  console.log(`Capture [${mode}] completed cleanly in ${outDir}`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
