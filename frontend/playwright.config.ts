import { defineConfig } from '@playwright/test';
import path from 'node:path';

const python = process.env.CODEMAFIA_PYTHON ?? 'python3';
const pythonCommand = process.platform === 'win32'
  ? `"${python}"`
  : `'${python.replace(/'/g, "'\\''")}'`;

/*
 * Cross-browser QA (CM-14-GA-2): CI runs Chromium. Locally, pick another engine or an
 * installed browser, and optionally phone width, without editing this file:
 *   PW_BROWSER=firefox | webkit    (after `npx playwright install firefox webkit`)
 *   PW_CHANNEL=msedge | chrome     (uses the Edge/Chrome already installed)
 *   PW_VIEWPORT=360x740            (phone-width layout)
 */
const browserName = (process.env.PW_BROWSER ?? 'chromium') as 'chromium' | 'firefox' | 'webkit';
const channel = process.env.PW_CHANNEL || undefined;
const [viewportWidth, viewportHeight] = (process.env.PW_VIEWPORT ?? '').split('x').map(Number);
const viewport = viewportWidth && viewportHeight ? { width: viewportWidth, height: viewportHeight } : undefined;
const realMedia = process.env.PW_REAL_MEDIA === 'true';
const nativeMic = process.env.PW_NATIVE_MIC === 'true';
const publicBots = process.env.PW_PUBLIC_BOTS === 'true';
const roleAbilities = process.env.PW_ROLE_ABILITIES === 'true';
const roomCommunication = process.env.PW_ROOM_COMMUNICATION === 'true';

export default defineConfig({
  testDir: './e2e',
  ...(realMedia ? { testMatch: '**/online.spec.ts' } : publicBots ? { testMatch: '**/public-bots.spec.ts' }
    : roleAbilities ? { testMatch: '**/role-abilities.spec.ts' }
    : roomCommunication ? { testMatch: '**/room-communication.spec.ts' }
    : { testIgnore: ['**/online.spec.ts', '**/public-bots.spec.ts', '**/role-abilities.spec.ts', '**/room-communication.spec.ts'] }),
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: 'http://127.0.0.1:15173',
    browserName,
    channel,
    ...(realMedia && nativeMic ? { launchOptions: { args: [
      '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
    ] } } : {}),
    ...(viewport ? { viewport } : {}),
    // Player credentials are sensitive even in test runs; don't record traces/video.
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  webServer: [
    {
      command: `${pythonCommand} -m uvicorn backend.app.main:create_app --factory --host 127.0.0.1 --port 18000`,
      cwd: path.resolve(process.cwd(), '..'),
      url: 'http://127.0.0.1:18000/health',
      // Short phase windows (sabotage, challenge, discussion, voting, results) so a full round fits in a test.
      // CHALLENGE is 45 s so the challenge QA spec can absorb a 15 s wrong-answer penalty and a reload.
      env: {
        CODEMAFIA_CORS_ORIGINS: 'http://127.0.0.1:15173',
        CODEMAFIA_PHASE_SECONDS: realMedia ? '4,45,35,20,3' : publicBots ? '3,9,4,6,2'
          : roleAbilities ? '10,55,16,16,2' : roomCommunication ? '6,25,15,15,4' : '4,45,3,20,3',
        CODEMAFIA_PUBLIC_BOTS_ENABLED: publicBots || roomCommunication ? 'true' : 'false',
        CODEMAFIA_PUBLIC_BOT_DELAYS: publicBots || roomCommunication ? '1,2,3' : '3,5,7',
        CODEMAFIA_BOT_SOLVE_PROBABILITY: publicBots ? '1' : '0.55',
        CODEMAFIA_VOICE_ENABLED: 'true',
        CODEMAFIA_VOICE_PUBLIC_ENABLED: 'true',
        CODEMAFIA_VOICE_PUBLIC_RELAY_ONLY: 'false',
        CODEMAFIA_VOICE_RELAY_ONLY: 'false',
        CODEMAFIA_VOICE_STUN_URLS: '',
        CODEMAFIA_VOICE_TURN_URLS: '',
        CODEMAFIA_VOICE_TURN_SECRET: '',
        CODEMAFIA_VOICE_TURNIX_TOKEN: '',
      },
      reuseExistingServer: false,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 15173 --strictPort',
      url: 'http://127.0.0.1:15173',
      env: {
        VITE_USE_MOCK_API: 'false',
        VITE_MOCK_BOTS: 'false',
        VITE_API_URL: 'http://127.0.0.1:18000',
      },
      reuseExistingServer: false,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
    },
  ],
});
