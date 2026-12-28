import { defineConfig } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { browsers } from './tools/browser/old-browsers.mjs'
import { reports } from './tools/browser/page.mjs'

export default defineConfig({
  testDir: 'browser',
  outputDir: `${reports}/pictures`,
  globalSetup: './tools/browser/page.mjs',
  reporter: './tools/browser/reporter.mjs',
  fullyParallel: true,
  // A test that only passes the second time is broken, so nothing is tried again.
  retries: 0,
  forbidOnly: true,
  timeout: 15_000,
  // Time stands still on the page, so what is not there soon never comes.
  expect: { timeout: 2_000 },
  // An agent may not make the picture that it is compared with by running the tests.
  updateSnapshots: 'none',
  use: {
    baseURL: `${pathToFileURL(reports).href}/`,
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
    // The page may not need anything from outside.
    offline: true,
  },
  projects: browsers().map(({ version, program }) => ({ name: `Chrome ${version}`, use: { launchOptions: { executablePath: program } } })),
})
