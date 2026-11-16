import { Browser } from '../Frontend/.agents/skills/design-taste-frontend/scripts/lib/cdp.mjs';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
require('../Backend/node_modules/dotenv').config({ path: './Backend/.env' });
const jwt = require('../Backend/node_modules/jsonwebtoken');

const ADMIN_USER_ID = '6564608c-35f5-40da-ac8a-b47f6e595d2d';
const adminToken = jwt.sign({ userId: ADMIN_USER_ID, tokenVersion: 1 }, process.env.JWT_SECRET, { expiresIn: '2h' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const outDir = './scratch/border_verification_screenshots';
if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

async function setTheme(page, mode) {
  await page.eval((m) => {
    localStorage.setItem('evolexa.theme', m);
    document.documentElement.setAttribute('data-theme', m);
    document.documentElement.classList.remove('light', 'dark');
    document.documentElement.classList.add(m);
    window.dispatchEvent(new CustomEvent('evolexa:theme-change', { detail: m }));
  }, mode);
  await sleep(400);
}

const routes = [
  { name: '01_dashboard', path: '/dashboard' },
  { name: '02_applications', path: '/applications' },
  { name: '03_jobsearch', path: '/jobsearch' },
  { name: '04_career_strategist', path: '/career-strategist' },
  { name: '05_insights', path: '/insights' },
  { name: '06_profile', path: '/profile' },
  { name: '07_network', path: '/network' },
];

async function runVerification() {
  console.log('Starting Live Headless CDP Verification for Light and Dark 3D Box & Card Standardization...\n');
  const browser = await Browser.launch({ width: 1440, height: 1000 });
  const page = await browser.newPage({ width: 1440, height: 1000, dsf: 1 });

  await page.goto('http://localhost:5173/login', { settleMs: 500 });
  await page.eval((t) => localStorage.setItem('token', t), adminToken);

  const results = [];

  for (const route of routes) {
    console.log(`Testing route: ${route.path} (${route.name})...`);
    await page.goto(`http://localhost:5173${route.path}`, { settleMs: 1600 });

    // 1. Light Mode Check
    await setTheme(page, 'light');
    const lightMetrics = await page.eval(() => {
      const win = document.querySelector('.dashboard-window');
      const cards = Array.from(document.querySelectorAll('.card-3d, .dashboard-panel, .dashboard-panel-focal'));
      const sampleCard = cards[0];
      return {
        mode: 'light',
        rootBg: win ? window.getComputedStyle(win).backgroundColor : null,
        cardCount: cards.length,
        sampleCardClass: sampleCard ? sampleCard.className : null,
        sampleCardBorderTop: sampleCard ? window.getComputedStyle(sampleCard).borderTop : null,
        sampleCardBorderBottom: sampleCard ? window.getComputedStyle(sampleCard).borderBottom : null,
        sampleCardShadow: sampleCard ? window.getComputedStyle(sampleCard).boxShadow : null,
      };
    });

    const lightScreenshotPath = path.join(outDir, `${route.name}_light.png`);
    await page.screenshot({ path: lightScreenshotPath });

    // 2. Dark Mode Check
    await setTheme(page, 'dark');
    const darkMetrics = await page.eval(() => {
      const win = document.querySelector('.dashboard-window');
      const cards = Array.from(document.querySelectorAll('.card-3d, .dashboard-panel, .dashboard-panel-focal'));
      const sampleCard = cards[0];
      return {
        mode: 'dark',
        rootBg: win ? window.getComputedStyle(win).backgroundColor : null,
        cardCount: cards.length,
        sampleCardClass: sampleCard ? sampleCard.className : null,
        sampleCardBorderTop: sampleCard ? window.getComputedStyle(sampleCard).borderTop : null,
        sampleCardBorderBottom: sampleCard ? window.getComputedStyle(sampleCard).borderBottom : null,
        sampleCardShadow: sampleCard ? window.getComputedStyle(sampleCard).boxShadow : null,
      };
    });

    const darkScreenshotPath = path.join(outDir, `${route.name}_dark.png`);
    await page.screenshot({ path: darkScreenshotPath });

    console.log(`  [Light] Root: ${lightMetrics.rootBg} | Cards: ${lightMetrics.cardCount} | Shadow: ${lightMetrics.sampleCardShadow}`);
    console.log(`  [Dark]  Root: ${darkMetrics.rootBg} | Cards: ${darkMetrics.cardCount} | Shadow: ${darkMetrics.sampleCardShadow}`);

    results.push({
      route: route.path,
      name: route.name,
      lightMetrics,
      darkMetrics,
      lightScreenshotPath,
      darkScreenshotPath,
    });
  }

  await browser.close();
  console.log('\nVerification complete! All screenshots saved.');
  fs.writeFileSync('./scratch/verification_results.json', JSON.stringify(results, null, 2));
}

runVerification().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
