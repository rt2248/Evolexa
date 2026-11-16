import { Browser } from '../Frontend/.agents/skills/design-taste-frontend/scripts/lib/cdp.mjs';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../Backend/node_modules/dotenv').config({ path: './Backend/.env' });
const jwt = require('../Backend/node_modules/jsonwebtoken');

const ADMIN_USER_ID = '6564608c-35f5-40da-ac8a-b47f6e595d2d';
const adminToken = jwt.sign({ userId: ADMIN_USER_ID, tokenVersion: 1 }, process.env.JWT_SECRET, { expiresIn: '2h' });

mkdirSync('./scratch/border_verification_screenshots', { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function setTheme(page, mode) {
  await page.eval((m) => {
    document.documentElement.setAttribute('data-theme', m);
    document.documentElement.classList.remove('light', 'dark');
    document.documentElement.classList.add(m);
  }, mode);
  await sleep(350);
}

async function run() {
  console.log('--- Launching CDP Browser for Verification ---');
  const browser = await Browser.launch({ width: 1440, height: 1000 });
  const page = await browser.newPage({ width: 1440, height: 1000, dsf: 1 });

  // 1. Check Dashboard in Dark Theme
  await page.goto('http://localhost:5173/login', { settleMs: 400 });
  await page.eval((t) => localStorage.setItem('token', t), adminToken);

  await page.goto('http://localhost:5173/dashboard', { settleMs: 1500 });
  await setTheme(page, 'dark');

  const dashboardEval = await page.eval(() => {
    // Root window check
    const rootWindow = document.querySelector('div.flex.h-screen > div.flex.flex-col.flex-1');
    const rootStyle = rootWindow ? window.getComputedStyle(rootWindow) : null;
    const rootBg = rootStyle ? rootStyle.backgroundColor : null;

    // Outer stage columns on Pipeline Board
    const stageCols = Array.from(document.querySelectorAll('[id^="kanban-col-"]')).map(col => {
      const style = window.getComputedStyle(col);
      return {
        id: col.id,
        className: col.className,
        hasCard3d: col.classList.contains('card-3d') || col.classList.contains('dashboard-well'),
        borderTopWidth: style.borderTopWidth,
        borderTopColor: style.borderTopColor,
        borderBottomColor: style.borderBottomColor,
        boxShadow: style.boxShadow,
      };
    });

    // Inner Kanban cards inside columns
    const kanbanCards = Array.from(document.querySelectorAll('[id^="kanban-col-"] div[draggable="true"]')).map(card => {
      const style = window.getComputedStyle(card);
      return {
        className: card.className,
        hasCard3d: card.classList.contains('card-3d'),
        hasDashboardWell: card.classList.contains('dashboard-well'),
        boxShadow: style.boxShadow,
        borderWidth: style.borderTopWidth,
        borderColor: style.borderTopColor,
        backgroundColor: style.backgroundColor,
      };
    });

    // KPI cards
    const kpiCards = Array.from(document.querySelectorAll('section[aria-label="Key Pipeline Metrics"] > div')).map(card => {
      const style = window.getComputedStyle(card);
      return {
        hasCard3d: card.classList.contains('card-3d'),
        borderTopColor: style.borderTopColor,
        boxShadow: style.boxShadow,
      };
    });

    return {
      rootBg,
      stageColsCount: stageCols.length,
      stageCols,
      kanbanCardsCount: kanbanCards.length,
      sampleKanbanCard: kanbanCards[0] || null,
      kpiCardsCount: kpiCards.length,
      allKpiHaveCard3d: kpiCards.every(c => c.hasCard3d),
    };
  });

  console.log('Dashboard Eval Result (Dark Theme):');
  console.log(JSON.stringify(dashboardEval, null, 2));

  await page.screenshot({ path: './scratch/border_verification_screenshots/dashboard_pipeline_dark.png' });

  // 2. Check Light Theme Root & Columns
  await setTheme(page, 'light');
  const lightEval = await page.eval(() => {
    const rootWindow = document.querySelector('div.flex.h-screen > div.flex.flex-col.flex-1');
    const rootStyle = rootWindow ? window.getComputedStyle(rootWindow) : null;
    const rootBg = rootStyle ? rootStyle.backgroundColor : null;

    const firstCol = document.querySelector('[id^="kanban-col-"]');
    const colStyle = firstCol ? window.getComputedStyle(firstCol) : null;

    const firstCard = document.querySelector('[id^="kanban-col-"] div[draggable="true"]');
    const cardStyle = firstCard ? window.getComputedStyle(firstCard) : null;

    return {
      rootBg,
      colBorderTopColor: colStyle ? colStyle.borderTopColor : null,
      colBoxShadow: colStyle ? colStyle.boxShadow : null,
      cardBoxShadow: cardStyle ? cardStyle.boxShadow : null,
      cardHasCard3d: firstCard ? firstCard.classList.contains('card-3d') : false,
    };
  });

  console.log('Dashboard Eval Result (Light Theme):');
  console.log(JSON.stringify(lightEval, null, 2));

  await page.screenshot({ path: './scratch/border_verification_screenshots/dashboard_pipeline_light.png' });

  // 3. Check Applications page (Outer toolbar vs inner job cards)
  await page.goto('http://localhost:5173/applications', { settleMs: 1500 });
  await setTheme(page, 'dark');

  const appsEval = await page.eval(() => {
    const filterToolbar = document.querySelector('main > div.flex.flex-col.sm\\:flex-row');
    const toolbarStyle = filterToolbar ? window.getComputedStyle(filterToolbar) : null;

    const jobCards = Array.from(document.querySelectorAll('main div.flex.flex-col.gap-3 > div')).map(card => {
      const style = window.getComputedStyle(card);
      return {
        hasCard3d: card.classList.contains('card-3d'),
        boxShadow: style.boxShadow,
      };
    });

    return {
      toolbarHasCard3d: filterToolbar ? filterToolbar.classList.contains('card-3d') : false,
      toolbarBoxShadow: toolbarStyle ? toolbarStyle.boxShadow : null,
      jobCardsCount: jobCards.length,
      allJobCardsExcludedFrom3d: jobCards.every(c => !c.hasCard3d && c.boxShadow === 'none'),
    };
  });

  console.log('Applications Eval Result:');
  console.log(JSON.stringify(appsEval, null, 2));

  await page.screenshot({ path: './scratch/border_verification_screenshots/applications_dark.png' });

  // 4. Check Job Search page (Outer filter + detail pane vs inner listing cards)
  await page.goto('http://localhost:5173/jobsearch', { settleMs: 1500 });
  await setTheme(page, 'dark');

  const jobSearchEval = await page.eval(() => {
    const filterBar = document.querySelector('div.bg-surface\\/60.card-3d');
    const detailPane = document.querySelector('article.card-3d') || document.querySelector('div.card-3d');
    const listingCards = Array.from(document.querySelectorAll('div.space-y-3 > div')).map(card => {
      const style = window.getComputedStyle(card);
      return {
        hasCard3d: card.classList.contains('card-3d'),
        boxShadow: style.boxShadow,
      };
    });

    return {
      filterBarHasCard3d: Boolean(filterBar),
      detailPaneHasCard3d: Boolean(detailPane),
      listingCardsCount: listingCards.length,
      allListingCardsExcludedFrom3d: listingCards.every(c => !c.hasCard3d && c.boxShadow === 'none'),
    };
  });

  console.log('Job Search Eval Result:');
  console.log(JSON.stringify(jobSearchEval, null, 2));

  await page.screenshot({ path: './scratch/border_verification_screenshots/jobsearch_dark.png' });

  // 5. Check Career Strategist page (Outer cards vs inner recommendations)
  await page.goto('http://localhost:5173/career-strategist', { settleMs: 1500 });
  await setTheme(page, 'dark');

  const careerStrategistEval = await page.eval(() => {
    const outerCards = Array.from(document.querySelectorAll('div.card-3d')).map(card => {
      const title = card.querySelector('h2, h3')?.textContent?.trim() || 'Outer Card';
      return {
        title,
        hasCard3d: card.classList.contains('card-3d'),
      };
    });

    const recommendationCards = Array.from(document.querySelectorAll('div[class*="rounded-lg bg-surface border"]')).map(card => {
      const style = window.getComputedStyle(card);
      return {
        hasCard3d: card.classList.contains('card-3d'),
        boxShadow: style.boxShadow,
      };
    });

    return {
      outerCardsCount: outerCards.length,
      outerCards,
      recommendationCardsCount: recommendationCards.length,
      allRecommendationsExcludedFrom3d: recommendationCards.every(c => !c.hasCard3d && c.boxShadow === 'none'),
    };
  });

  console.log('Career Strategist Eval Result:');
  console.log(JSON.stringify(careerStrategistEval, null, 2));

  await page.screenshot({ path: './scratch/border_verification_screenshots/career_strategist_dark.png' });

  await browser.close();
  console.log('--- Verification Complete! ---');
}

run().catch(err => {
  console.error('Test run failed:', err);
  process.exit(1);
});
