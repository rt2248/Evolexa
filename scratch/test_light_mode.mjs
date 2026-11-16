import { Browser } from '../Frontend/.agents/skills/design-taste-frontend/scripts/lib/cdp.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../Backend/node_modules/dotenv').config({ path: './Backend/.env' });
const jwt = require('../Backend/node_modules/jsonwebtoken');

const ADMIN_USER_ID = '6564608c-35f5-40da-ac8a-b47f6e595d2d';
const adminToken = jwt.sign({ userId: ADMIN_USER_ID, tokenVersion: 1 }, process.env.JWT_SECRET, { expiresIn: '2h' });

async function testLight() {
  const browser = await Browser.launch({ width: 1440, height: 1000 });
  const page = await browser.newPage({ width: 1440, height: 1000, dsf: 1 });

  await page.goto('http://localhost:5173/login', { settleMs: 400 });
  await page.eval((t) => {
    localStorage.setItem('token', t);
    localStorage.setItem('evolexa.theme', 'light');
  }, adminToken);

  await page.goto('http://localhost:5173/dashboard', { settleMs: 1500 });

  const result = await page.eval(() => {
    const rootWindow = document.querySelector('div.flex.h-screen > div.flex.flex-col.flex-1');
    const rootBg = rootWindow ? window.getComputedStyle(rootWindow).backgroundColor : null;

    const firstCol = document.querySelector('[id^="kanban-col-"]');
    const colStyle = firstCol ? window.getComputedStyle(firstCol) : null;

    const firstCard = document.querySelector('[id^="kanban-col-"] div[draggable="true"]');
    const cardStyle = firstCard ? window.getComputedStyle(firstCard) : null;

    return {
      rootBg,
      htmlTheme: document.documentElement.getAttribute('data-theme'),
      colBorderTopColor: colStyle ? colStyle.borderTopColor : null,
      colBoxShadow: colStyle ? colStyle.boxShadow : null,
      cardBorderColor: cardStyle ? cardStyle.borderTopColor : null,
      cardBoxShadow: cardStyle ? cardStyle.boxShadow : null,
      cardHasCard3d: firstCard ? firstCard.classList.contains('card-3d') : false,
    };
  });

  console.log('Light Theme Test Result (evolexa.theme = light):', result);
  await page.screenshot({ path: './scratch/border_verification_screenshots/light_theme_verified.png' });
  await browser.close();
}

testLight().catch(err => {
  console.error(err);
  process.exit(1);
});
