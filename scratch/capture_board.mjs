import { Browser } from '../Frontend/.agents/skills/design-taste-frontend/scripts/lib/cdp.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../Backend/node_modules/dotenv').config({ path: './Backend/.env' });
const jwt = require('../Backend/node_modules/jsonwebtoken');

const ADMIN_USER_ID = '6564608c-35f5-40da-ac8a-b47f6e595d2d';
const adminToken = jwt.sign({ userId: ADMIN_USER_ID, tokenVersion: 1 }, process.env.JWT_SECRET, { expiresIn: '2h' });

async function captureBoard() {
  const browser = await Browser.launch({ width: 1440, height: 1000 });
  const page = await browser.newPage({ width: 1440, height: 1000, dsf: 1 });

  await page.goto('http://localhost:5173/login', { settleMs: 400 });
  await page.eval((t) => localStorage.setItem('token', t), adminToken);

  await page.goto('http://localhost:5173/dashboard', { settleMs: 1500 });

  await page.eval(() => {
    const el = document.querySelector('section[aria-label="Pipeline Board"]');
    if (el) el.scrollIntoView({ behavior: 'instant', block: 'start' });
  });

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(500);

  await page.screenshot({ path: './scratch/border_verification_screenshots/kanban_board_columns_dark.png' });
  await browser.close();
}

captureBoard().catch(err => {
  console.error(err);
  process.exit(1);
});
