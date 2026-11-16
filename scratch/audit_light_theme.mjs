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

async function audit() {
  const browser = await Browser.launch({ width: 1440, height: 1000 });
  const page = await browser.newPage({ width: 1440, height: 1000, dsf: 1 });

  await page.goto('http://localhost:5173/login', { settleMs: 400 });
  await page.eval((t) => localStorage.setItem('token', t), adminToken);

  console.log('=== AUDITING LIGHT THEME ACROSS ALL DASHBOARD PAGES ===\n');

  // 1. Dashboard
  await page.goto('http://localhost:5173/dashboard', { settleMs: 1500 });
  await setTheme(page, 'light');

  const dashboardInfo = await page.eval(() => {
    const kpi = Array.from(document.querySelectorAll('section[aria-label="Key Pipeline Metrics"] > div')).map(el => ({
      class: el.className,
      borderTop: window.getComputedStyle(el).borderTop,
      borderBottom: window.getComputedStyle(el).borderBottom,
      boxShadow: window.getComputedStyle(el).boxShadow,
    }));

    const nextAction = document.querySelector('[role="region"][aria-labelledby="next-best-action-title"]');
    const deadlines = document.querySelector('[role="region"][aria-labelledby="upcoming-deadlines-title"]');

    const firstCol = document.querySelector('[id^="kanban-col-"]');
    const firstCard = document.querySelector('[id^="kanban-col-"] div[draggable="true"]');

    return {
      kpiCount: kpi.length,
      kpiSample: kpi[0],
      nextActionShadow: nextAction ? window.getComputedStyle(nextAction).boxShadow : null,
      deadlinesShadow: deadlines ? window.getComputedStyle(deadlines).boxShadow : null,
      colBorder: firstCol ? window.getComputedStyle(firstCol).borderTop : null,
      colShadow: firstCol ? window.getComputedStyle(firstCol).boxShadow : null,
      cardBorder: firstCard ? window.getComputedStyle(firstCard).borderTop : null,
      cardShadow: firstCard ? window.getComputedStyle(firstCard).boxShadow : null,
    };
  });
  console.log('1. Dashboard Light:', JSON.stringify(dashboardInfo, null, 2));
  await page.screenshot({ path: './scratch/border_verification_screenshots/audit_light_01_dashboard.png' });

  // 2. Applications
  await page.goto('http://localhost:5173/applications', { settleMs: 1500 });
  await setTheme(page, 'light');

  const appsInfo = await page.eval(() => {
    const toolbar = document.querySelector('main > div.flex.flex-col.sm\\:flex-row');
    const firstJobCard = document.querySelector('main div.flex.flex-col.gap-3 > div');
    return {
      toolbarShadow: toolbar ? window.getComputedStyle(toolbar).boxShadow : null,
      jobCardBorder: firstJobCard ? window.getComputedStyle(firstJobCard).borderTop : null,
      jobCardShadow: firstJobCard ? window.getComputedStyle(firstJobCard).boxShadow : null,
      jobCardClass: firstJobCard ? firstJobCard.className : null,
    };
  });
  console.log('2. Applications Light:', JSON.stringify(appsInfo, null, 2));
  await page.screenshot({ path: './scratch/border_verification_screenshots/audit_light_02_applications.png' });

  // 3. Job Search
  await page.goto('http://localhost:5173/jobsearch', { settleMs: 1500 });
  await setTheme(page, 'light');

  const jobSearchInfo = await page.eval(() => {
    const filterBar = document.querySelector('div.card-3d');
    const firstListing = document.querySelector('div.space-y-3 > div');
    const detailPane = document.querySelector('article.card-3d');
    return {
      filterBarShadow: filterBar ? window.getComputedStyle(filterBar).boxShadow : null,
      listingBorder: firstListing ? window.getComputedStyle(firstListing).borderTop : null,
      listingShadow: firstListing ? window.getComputedStyle(firstListing).boxShadow : null,
      detailPaneShadow: detailPane ? window.getComputedStyle(detailPane).boxShadow : null,
    };
  });
  console.log('3. Job Search Light:', JSON.stringify(jobSearchInfo, null, 2));
  await page.screenshot({ path: './scratch/border_verification_screenshots/audit_light_03_jobsearch.png' });

  // 4. Insights
  await page.goto('http://localhost:5173/insights', { settleMs: 1500 });
  await setTheme(page, 'light');

  const insightsInfo = await page.eval(() => {
    const firstMetric = document.querySelector('div.card-3d');
    const chartPanels = Array.from(document.querySelectorAll('div[role="region"]')).map(el => ({
      label: el.getAttribute('aria-label'),
      shadow: window.getComputedStyle(el).boxShadow,
      borderTop: window.getComputedStyle(el).borderTop,
    }));
    return {
      firstMetricShadow: firstMetric ? window.getComputedStyle(firstMetric).boxShadow : null,
      chartPanels,
    };
  });
  console.log('4. Insights Light:', JSON.stringify(insightsInfo, null, 2));
  await page.screenshot({ path: './scratch/border_verification_screenshots/audit_light_04_insights.png' });

  // 5. Profile
  await page.goto('http://localhost:5173/profile', { settleMs: 1500 });
  await setTheme(page, 'light');

  const profileInfo = await page.eval(() => {
    const cards = Array.from(document.querySelectorAll('section.card-3d')).map(el => ({
      label: el.getAttribute('aria-label') || el.id,
      shadow: window.getComputedStyle(el).boxShadow,
      borderTop: window.getComputedStyle(el).borderTop,
    }));
    return { cardsCount: cards.length, sampleCard: cards[0] };
  });
  console.log('5. Profile Light:', JSON.stringify(profileInfo, null, 2));
  await page.screenshot({ path: './scratch/border_verification_screenshots/audit_light_05_profile.png' });

  // 6. Network
  await page.goto('http://localhost:5173/network', { settleMs: 1500 });
  await setTheme(page, 'light');

  const networkInfo = await page.eval(() => {
    const card = document.querySelector('div.card-3d');
    return {
      shadow: card ? window.getComputedStyle(card).boxShadow : null,
      border: card ? window.getComputedStyle(card).borderTop : null,
    };
  });
  console.log('6. Network Light:', JSON.stringify(networkInfo, null, 2));
  await page.screenshot({ path: './scratch/border_verification_screenshots/audit_light_06_network.png' });

  await browser.close();
}

audit().catch(err => {
  console.error(err);
  process.exit(1);
});
