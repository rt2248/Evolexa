import { Browser } from '../Frontend/.agents/skills/design-taste-frontend/scripts/lib/cdp.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../Backend/node_modules/dotenv').config({ path: './Backend/.env' });
const jwt = require('../Backend/node_modules/jsonwebtoken');

const ADMIN_USER_ID = '6564608c-35f5-40da-ac8a-b47f6e595d2d';
const adminToken = jwt.sign({ userId: ADMIN_USER_ID, tokenVersion: 1 }, process.env.JWT_SECRET, { expiresIn: '2h' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function setTheme(page, mode) {
  await page.eval((m) => {
    localStorage.setItem('evolexa.theme', m);
    document.documentElement.setAttribute('data-theme', m);
    document.documentElement.classList.remove('light', 'dark');
    document.documentElement.classList.add(m);
    window.dispatchEvent(new CustomEvent('evolexa:theme-change', { detail: m }));
  }, mode);
  await sleep(350);
}

async function captureAllPages() {
  console.log('--- Launching CDP Browser for Standardized 3D Design Verification ---');
  const browser = await Browser.launch({ width: 1440, height: 1000 });
  const page = await browser.newPage({ width: 1440, height: 1000, dsf: 1 });

  await page.goto('http://localhost:5173/login', { settleMs: 400 });
  await page.eval((t) => localStorage.setItem('token', t), adminToken);

  // 1. Dashboard Dark - Upper Section
  await page.goto('http://localhost:5173/dashboard', { settleMs: 1500 });
  await setTheme(page, 'dark');
  await page.screenshot({ path: './scratch/border_verification_screenshots/standardized_01_dashboard_dark.png' });

  // 2. Dashboard Dark - Pipeline Board (Scrolled down)
  await page.eval(() => {
    const el = document.querySelector('section[aria-label="Pipeline Board"]');
    if (el) el.scrollIntoView({ behavior: 'instant', block: 'start' });
  });
  await sleep(400);
  await page.screenshot({ path: './scratch/border_verification_screenshots/standardized_02_pipeline_board_dark.png' });

  // 3. Dashboard Light - Pipeline Board
  await setTheme(page, 'light');
  await page.screenshot({ path: './scratch/border_verification_screenshots/standardized_03_pipeline_board_light.png' });

  // 4. Dashboard Light - Upper Section
  await page.eval(() => window.scrollTo(0, 0));
  await sleep(300);
  await page.screenshot({ path: './scratch/border_verification_screenshots/standardized_04_dashboard_light.png' });

  // 5. Applications Page Dark
  await page.goto('http://localhost:5173/applications', { settleMs: 1500 });
  await setTheme(page, 'dark');
  await page.screenshot({ path: './scratch/border_verification_screenshots/standardized_05_applications_dark.png' });

  // 6. Job Search Page Dark
  await page.goto('http://localhost:5173/jobsearch', { settleMs: 1500 });
  await setTheme(page, 'dark');
  await page.screenshot({ path: './scratch/border_verification_screenshots/standardized_06_jobsearch_dark.png' });

  // 7. Career Strategist Page Dark
  await page.goto('http://localhost:5173/career-strategist', { settleMs: 1500 });
  await setTheme(page, 'dark');
  await page.screenshot({ path: './scratch/border_verification_screenshots/standardized_07_career_strategist_dark.png' });

  // 8. Insights Page Dark
  await page.goto('http://localhost:5173/insights', { settleMs: 1500 });
  await setTheme(page, 'dark');
  await page.screenshot({ path: './scratch/border_verification_screenshots/standardized_08_insights_dark.png' });

  // 9. Profile Page Dark
  await page.goto('http://localhost:5173/profile', { settleMs: 1500 });
  await setTheme(page, 'dark');
  await page.screenshot({ path: './scratch/border_verification_screenshots/standardized_09_profile_dark.png' });

  // 10. Network Page Dark
  await page.goto('http://localhost:5173/network', { settleMs: 1500 });
  await setTheme(page, 'dark');
  await page.screenshot({ path: './scratch/border_verification_screenshots/standardized_10_network_dark.png' });

  console.log('--- All 10 Verification Screenshots Captured! ---');
  await browser.close();
}

captureAllPages().catch(err => {
  console.error(err);
  process.exit(1);
});
