import { defineConfig } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'

process.env.W1_E2E_PASSWORD ??= randomBytes(20).toString('base64url')
const channel = process.env.PLAYWRIGHT_CHANNEL || (
  existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' :
  existsSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe') ? 'msedge' : undefined
)
const baseURL = 'http://127.0.0.1:31847'
export default defineConfig({
  testDir:'tests/e2e',
  workers:1,
  timeout:30000,
  use:{baseURL,channel,locale:'zh-CN',viewport:{width:1440,height:900}},
  webServer:{command:'node tests/e2e/boot.mjs',url:baseURL,reuseExistingServer:false,timeout:20000}
})
