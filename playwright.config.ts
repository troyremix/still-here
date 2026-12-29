import { defineConfig, webkit } from '@playwright/test'
import { existsSync } from 'node:fs'
import { sitePath } from './site-path'

const baseURL = 'http://127.0.0.1:4174' + sitePath()
export default defineConfig({
  testDir: './tests',
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 8_000 },
  reporter: 'list',
  use: {
    baseURL,
    locale: 'zh-CN',
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
    deviceScaleFactor: 1,
    screenshot: 'only-on-failure',
    actionTimeout: 8_000,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4174 --strictPort',
    url: baseURL,
    timeout: 20_000,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        launchOptions: {
          executablePath: existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined,
          args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
        },
      },
    },
    {
      name: 'webkit',
      use: {
        browserName: 'webkit',
        viewport: { width: 375, height: 667 },
        launchOptions: { executablePath: webkit.executablePath() },
      },
    },
  ],
})
