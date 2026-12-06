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

const outDir = './scratch/baseline_screenshots';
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
  { name: '02_jobsearch', path: '/jobsearch' },
  { name: '03_applications', path: '/applications' },
  { name: '04_career_strategist', path: '/career-strategist' },
  { name: '05_network', path: '/network' },
  { name: '06_profile', path: '/profile' },
];

async function capture() {
  console.log('Capturing baseline screenshots for all 6 sections in dark and light modes...');
  const browser = await Browser.launch({ width: 1440, height: 1000 });
  const page = await browser.newPage({ width: 1440, height: 1000, dsf: 1 });

  await page.goto('http://localhost:5173/login', { settleMs: 500 });
  await page.eval((t) => localStorage.setItem('token', t), adminToken);

  for (const r of routes) {
    console.log(`Navigating to ${r.path}...`);
    await page.goto(`http://localhost:5173${r.path}`, { settleMs: 1600 });

    // Dark Mode
    await setTheme(page, 'dark');
    await page.screenshot({ path: path.join(outDir, `${r.name}_dark_baseline.png`) });
    console.log(`Saved ${r.name}_dark_baseline.png`);

    // Light Mode
    await setTheme(page, 'light');
    await page.screenshot({ path: path.join(outDir, `${r.name}_light_baseline.png`) });
    console.log(`Saved ${r.name}_light_baseline.png`);
  }

  await browser.close();
  console.log('All baseline screenshots captured.');
}

capture().catch(err => {
  console.error(err);
  process.exit(1);
});
