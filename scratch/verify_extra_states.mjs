import { Browser, sleep } from '../Frontend/.agents/skills/design-taste-frontend/scripts/lib/cdp.mjs';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
require('../Backend/node_modules/dotenv').config({ path: './Backend/.env' });
const jwt = require('../Backend/node_modules/jsonwebtoken');
const dummyListings = require('../Backend/src/scripts/data/listingsSeedData.js');

const ADMIN_USER_ID = '6564608c-35f5-40da-ac8a-b47f6e595d2d';
const adminToken = jwt.sign({ userId: ADMIN_USER_ID, tokenVersion: 1 }, process.env.JWT_SECRET || 'dev-secret-key', { expiresIn: '4h' });

const outDir = './scratch/obsidian_extra_screenshots';
fs.mkdirSync(outDir, { recursive: true });

const MOCK_PROFILE = {
  id: ADMIN_USER_ID,
  firstName: 'Aarav', middleName: '', lastName: 'Mehta', username: 'aarav_dev',
  email: 'aarav.mehta@evolexa.dev',
  headline: 'Senior Frontend Systems Engineer · React & Design Systems',
  bio: 'Building resilient, accessible web applications and data-dense telemetry interfaces with React, TypeScript, and modern CSS.',
  location: 'Bengaluru, India',
  skills: ['React', 'TypeScript', 'JavaScript', 'CSS', 'Node.js', 'PostgreSQL', 'GraphQL'],
  experience: [{ title: 'Senior Frontend Engineer', company: 'Atlassian', startDate: '2023-04', endDate: '', current: true, description: 'Led design system migration.' }],
  portfolioUrl: 'https://aaravmehta.dev', githubUrl: 'https://github.com/aaravmehta',
  linkedinUrl: 'https://linkedin.com/in/aaravmehta', twitterUrl: 'https://twitter.com/aarav_dev',
  isPublicProfile: true, avatarUrl: null, createdAt: '2025-08-12T10:00:00Z', passwordChangedAt: '2026-10-02T14:30:00Z',
};

const MOCK_JOBS = [
  { id: 'job-1', company: 'Atlassian', role: 'Frontend Developer', jobType: 'fulltime', workMode: 'hybrid', status: 'interview', appliedDate: '2026-11-18', deadline: '2026-12-15', compensationMin: 1800000, compensationMax: 2400000, compensationPeriod: 'yearly', compensationCurrency: 'INR', listingId: 'listing-1' },
  { id: 'job-2', company: 'Razorpay', role: 'Backend Engineer - Node.js', jobType: 'fulltime', workMode: 'hybrid', status: 'oa', appliedDate: '2026-11-22', deadline: '2026-12-10', compensationMin: 1600000, compensationMax: 2000000, compensationPeriod: 'yearly', compensationCurrency: 'INR', listingId: 'listing-2' },
];

const MOCK_ASSESSMENT = {
  success: true,
  fallbackActive: false,
  assessment: {
    candidateSummary: {
      careerStage: 'senior',
      pipelineHealth: 'healthy',
      primaryBottleneck: 'Two interview loops active; optimize conversion into final-round offers.',
    },
    strategicRecommendations: [
      {
        priority: 'high',
        category: 'interview_prep',
        action: 'Prepare architecture walkthroughs for the active Atlassian and Zoho interview panels.',
        rationale: 'Interview conversion sits at 25% across submitted roles, representing the highest near-term offer leverage.',
        evidence: '2 active interview loops out of 8 submitted applications.',
      },
      {
        priority: 'medium',
        category: 'skill_alignment',
        action: 'Highlight Next.js server rendering and Kubernetes basics on tailored applications.',
        rationale: 'Transferable skills cover 85% of senior frontend roles; closing cloud deployment gaps increases shortlist rate.',
        evidence: 'Matches React, TypeScript, CSS across 4 excellent matches.',
      },
    ],
    skillGapAnalysis: {
      verifiedCandidateSkills: ['React', 'TypeScript', 'JavaScript', 'CSS', 'Node.js'],
      criticalMissingSkills: ['Kubernetes', 'Next.js App Router'],
      skillBridgingAdvice: 'Focus 2 short architecture notes on SSR caching and container rollout observability.',
    },
    pipelineDiagnostics: {
      volumeAssessment: 'Healthy weekly cadence of 8 submitted applications across 30 days.',
      stageProgressionVelocity: '37.5% progression from Applied into OA/Interview.',
      staleApplicationRisk: 'Low — 1 applied role pending follow-up beyond 14 days.',
    },
    evidenceGrounding: {
      citedMetrics: ['8 submitted applications (30d)', '2 active interviews', '85% average evidence match'],
      dataLimitationsNoted: '',
    },
  },
  validationAudit: { schemaValid: true, evidenceGrounded: true, discrepancies: [], evidenceCitationCount: 3 },
  telemetry: { latencyMs: 642, model: 'llama-3.3-70b-versatile' },
};

async function setTheme(page, theme) {
  await page.eval((t) => {
    localStorage.setItem('evolexa-theme', t);
    document.documentElement.setAttribute('data-theme', t);
    document.documentElement.classList.remove('light', 'dark');
    document.documentElement.classList.add(t);
    document.querySelectorAll('[data-theme]').forEach((el) => el.setAttribute('data-theme', t));
  }, theme);
  await sleep(300);
}

async function run() {
  const browser = await Browser.launch({ width: 1440, height: 960 });
  const page = await browser.newPage({ width: 1440, height: 960, dsf: 1 });

  await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/*', requestStage: 'Request' }] });
  browser.on(page.sessionId, 'Fetch.requestPaused', async ({ requestId, request }) => {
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
    const u = request.url;
    let payload = { success: true };
    if (u.includes('/api/auth/me') || u.includes('/api/user/profile')) payload = { success: true, user: MOCK_PROFILE, ...MOCK_PROFILE };
    else if (u.includes('/api/user/resume')) payload = { success: true, resume: null };
    else if (u.includes('/api/jobs')) payload = { success: true, jobs: MOCK_JOBS, total: 2 };
    else if (u.includes('/api/listings/recommended')) payload = { success: true, listings: dummyListings.slice(0, 6) };
    else if (u.includes('/api/listings')) payload = { success: true, listings: dummyListings.slice(0, 6), total: 6 };
    else if (u.includes('/api/career-strategist')) payload = MOCK_ASSESSMENT;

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

  // 1. Career Strategist generated assessment state
  await page.goto('http://localhost:5174/career-strategist', { settleMs: 900 });
  await setTheme(page, 'dark');
  await page.eval(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Generate Career Assessment'));
    if (btn) btn.click();
  });
  await sleep(900);
  await page.screenshot({ path: path.join(outDir, 'cs_report_dark.png') });

  await setTheme(page, 'light');
  await page.screenshot({ path: path.join(outDir, 'cs_report_light.png') });

  // 2. Profile Edit & Account Security Tabs
  await page.goto('http://localhost:5174/profile', { settleMs: 900 });
  await setTheme(page, 'dark');
  await page.eval(() => document.getElementById('profile-tab-edit')?.click());
  await sleep(450);
  await page.screenshot({ path: path.join(outDir, 'profile_edit_dark.png') });
  await page.eval(() => document.getElementById('profile-tab-security')?.click());
  await sleep(450);
  await page.screenshot({ path: path.join(outDir, 'profile_security_dark.png') });

  // 3. Tablet 768x1024 on /dashboard
  await page.setViewport({ width: 768, height: 1024, dsf: 1, mobile: false });
  await page.goto('http://localhost:5174/dashboard', { settleMs: 900 });
  await setTheme(page, 'dark');
  const tabletDash = await page.eval(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  await page.screenshot({ path: path.join(outDir, 'tablet_dashboard_dark.png') });

  // 4. Mobile 390x844 Drawer Open state
  await page.setViewport({ width: 390, height: 844, dsf: 1, mobile: true });
  await sleep(450);
  await page.eval(() => document.querySelector('button[aria-label="Open navigation menu"]')?.click());
  await sleep(450);
  await page.screenshot({ path: path.join(outDir, 'mobile_drawer_open_dark.png') });

  console.log('EXTRA STATES CHECK:', JSON.stringify({ tabletDash, consoleErrors: [...page.consoleErrors] }));
  await browser.close();
}

run().catch((err) => { console.error(err); process.exit(1); });
