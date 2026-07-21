import {defineConfig} from '@playwright/test';

const REQUIRED_PATHNAME = '/beonyeok-ttukttak-portfolio/';
const LOCAL_BASE_URL = `http://127.0.0.1:4321${REQUIRED_PATHNAME}`;

const normalizeBaseUrl = (raw: string): string => {
  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('PLAYWRIGHT_BASE_URL must use HTTP or HTTPS');
  if (url.username || url.password || url.search || url.hash) throw new Error('PLAYWRIGHT_BASE_URL must not include credentials, query or fragment');
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/`;
  if (url.pathname !== REQUIRED_PATHNAME) {
    throw new Error(`PLAYWRIGHT_BASE_URL pathname must be exactly ${REQUIRED_PATHNAME}`);
  }
  return url.href;
};

const runtimeProcess = Reflect.get(globalThis, 'process') as {env?: Record<string, string | undefined>} | undefined;
const external = runtimeProcess?.env?.PLAYWRIGHT_BASE_URL;
const baseURL = normalizeBaseUrl(external ?? LOCAL_BASE_URL);

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  outputDir: 'node_modules/.cache/playwright/test-results',
  use: {
    baseURL,
    contextOptions: {reducedMotion: 'reduce'},
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  webServer: external ? undefined : {
    command: 'npm run preview -- --host 127.0.0.1 --port 4321',
    url: LOCAL_BASE_URL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
