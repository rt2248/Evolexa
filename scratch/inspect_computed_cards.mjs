import { Browser } from '../Frontend/.agents/skills/design-taste-frontend/scripts/lib/cdp.mjs';
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
require('../Backend/node_modules/dotenv').config({ path: './Backend/.env' });
const jwt = require('../Backend/node_modules/jsonwebtoken');

const ADMIN_USER_ID = '6564608c-35f5-40da-ac8a-b47f6e595d2d';
const adminToken = jwt.sign({ userId: ADMIN_USER_ID, tokenVersion: 1 }, process.env.JWT_SECRET, { expiresIn: '2h' });

async function run() {
  const browser = await Browser.launch({ width: 1440, height: 1000 });
  const page = await browser.newPage({ width: 1440, height: 1000, dsf: 1 });
  await page.goto('http://localhost:5173/login', { settleMs: 500 });
  await page.eval((t) => localStorage.setItem('token', t), adminToken);

  const testRoutes = ['/dashboard', '/jobsearch', '/applications', '/profile', '/career-strategist', '/network'];
  for (const r of testRoutes) {
    await page.goto('http://localhost:5173' + r, { settleMs: 1500 });
    const info = await page.eval(() => {
      const cards = Array.from(document.querySelectorAll('.card-3d, .dashboard-panel, .dashboard-well, [class*="rounded-xl"]:not(button):not(input)'));
      return cards.slice(0, 4).map(el => ({
        tag: el.tagName,
        classes: el.className,
        bg: window.getComputedStyle(el).backgroundColor,
        borderTop: window.getComputedStyle(el).borderTopColor,
        borderBottom: window.getComputedStyle(el).borderBottomColor,
        borderLeft: window.getComputedStyle(el).borderLeftColor,
        borderRight: window.getComputedStyle(el).borderRightColor,
        boxShadow: window.getComputedStyle(el).boxShadow,
      }));
    });
    console.log('=== Route: ' + r + ' ===');
    console.dir(info, { depth: null });
  }
  await browser.close();
}

run().catch(console.error);
