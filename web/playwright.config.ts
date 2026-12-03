import { defineConfig } from '@playwright/test';

function uiqPort(name: string, fallback: number): number {
  const value = process.env[name];
  if (value === undefined) return fallback;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`${name} must be an integer port from 1024 through 65535`);
  }
  return port;
}

const productPort = 4173;
const visualProductPort = uiqPort('UIQ_PRODUCT_PORT', 4273);
const galleryPort = uiqPort('UIQ_KIT_PORT', 4274);
const visualReportEnabled = process.env['UIQ_ROUTE_REPORT'] === '1';
const visualReportSpecs = ['**/visual/*-report.spec.ts', '**/visual/*-screenshots.spec.ts'];
const chromiumExecutablePath = process.env['PW_CHROMIUM_PATH'] ?? '/opt/pw-browsers/chromium';
const productServer = {
  command: [
    'npm run build',
    `npm run preview -- --host 127.0.0.1 --port ${productPort} --strictPort`,
  ].join(' && '),
  url: `http://127.0.0.1:${productPort}`,
  reuseExistingServer: !process.env['CI'],
  timeout: 120_000,
};
const visualProductServer = {
  command: [
    'npm run build -- --mode web04',
    `npm run preview -- --outDir dist-web04 --host 127.0.0.1 --port ${visualProductPort} --strictPort`,
  ].join(' && '),
  url: `http://127.0.0.1:${visualProductPort}`,
  reuseExistingServer: false,
  timeout: 120_000,
};

export default defineConfig({
  testDir: './e2e',
  reporter: visualReportEnabled
    ? [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]]
    : 'list',
  preserveOutput: visualReportEnabled ? 'always' : 'failures-only',
  use: {
    baseURL: `http://127.0.0.1:${productPort}`,
  },
  projects: [
    {
      testIgnore: visualReportSpecs,
      use: {
        browserName: 'chromium',
        launchOptions: { executablePath: chromiumExecutablePath },
      },
    },
    {
      name: 'visual',
      testMatch: visualReportSpecs,
      use: {
        baseURL: `http://127.0.0.1:${visualProductPort}`,
        browserName: 'chromium',
        deviceScaleFactor: 1,
        launchOptions: { executablePath: chromiumExecutablePath },
        reducedMotion: 'reduce',
      },
    },
    {
      name: 'visual-webkit',
      testMatch: visualReportSpecs,
      use: {
        baseURL: `http://127.0.0.1:${visualProductPort}`,
        browserName: 'webkit',
        deviceScaleFactor: 1,
        reducedMotion: 'reduce',
      },
    },
  ],
  webServer: visualReportEnabled
    ? [
        visualProductServer,
        {
          command: [
            'npm run build:kit',
            `npm run preview -- --outDir dist-kit --host 127.0.0.1 --port ${galleryPort} --strictPort`,
          ].join(' && '),
          url: `http://127.0.0.1:${galleryPort}/kit.html`,
          reuseExistingServer: false,
          timeout: 120_000,
        },
      ]
    : productServer,
});
