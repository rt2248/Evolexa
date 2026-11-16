import { Browser } from '../Frontend/.agents/skills/design-taste-frontend/scripts/lib/cdp.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../Backend/node_modules/dotenv').config({ path: './Backend/.env' });
const jwt = require('../Backend/node_modules/jsonwebtoken');

const ADMIN_USER_ID = '6564608c-35f5-40da-ac8a-b47f6e595d2d';
const token = jwt.sign({ userId: ADMIN_USER_ID, tokenVersion: 1 }, process.env.JWT_SECRET, { expiresIn: '2h' });

async function checkRoot() {
  const browser = await Browser.launch({ width: 1440, height: 1000 });
  const page = await browser.newPage();
  await page.goto('http://localhost:5173/login', { settleMs: 400 });
  await page.eval(t => localStorage.setItem('token', t), token);
  await page.goto('http://localhost:5173/dashboard', { settleMs: 1200 });

  // Light
  await page.eval(() => {
    localStorage.setItem('evolexa.theme', 'light');
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.className = 'light';
    window.dispatchEvent(new CustomEvent('evolexa:theme-change', { detail: 'light' }));
  });
  await new Promise(r => setTimeout(r, 400));
  const lightBg = await page.eval(() => {
    const el = document.querySelector('[class*="dashboard-window"]');
    return {
      classes: el.className,
      bgColor: window.getComputedStyle(el).backgroundColor,
    };
  });

  // Dark
  await page.eval(() => {
    localStorage.setItem('evolexa.theme', 'dark');
    document.documentElement.setAttribute('data-theme', 'dark');
    document.documentElement.className = 'dark';
    window.dispatchEvent(new CustomEvent('evolexa:theme-change', { detail: 'dark' }));
  });
  await new Promise(r => setTimeout(r, 400));
  const darkBg = await page.eval(() => {
    const el = document.querySelector('[class*="dashboard-window"]');
    return {
      classes: el.className,
      bgColor: window.getComputedStyle(el).backgroundColor,
    };
  });

  console.log('Light Root Window:', lightBg);
  console.log('Dark Root Window:', darkBg);
  await browser.close();
}

checkRoot().catch(console.error);
