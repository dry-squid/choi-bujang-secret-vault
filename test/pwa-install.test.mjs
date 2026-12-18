import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const manifest = JSON.parse(await readFile(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
const serviceWorker = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
const offlinePage = await readFile(new URL('../public/offline.html', import.meta.url), 'utf8');
const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');

test('PWA manifest defines an installable standalone application with standard icons', async () => {
  assert.equal(manifest.name, 'BYTE BACK 개인 학습 자료실');
  assert.equal(manifest.short_name, 'BYTE BACK');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.theme_color, '#101a28');
  for (const [path, size] of [
    ['../public/icons/icon-192.png', 192],
    ['../public/icons/icon-512.png', 512],
    ['../public/icons/icon-maskable-192.png', 192],
    ['../public/icons/icon-maskable-512.png', 512],
  ]) {
    const image = await readFile(new URL(path, import.meta.url));
    assert.equal(image.readUInt32BE(16), size);
    assert.equal(image.readUInt32BE(20), size);
  }
  assert.ok(manifest.icons.some(icon => icon.sizes === '192x192' && icon.purpose === 'any'));
  assert.ok(manifest.icons.some(icon => icon.sizes === '512x512' && icon.purpose === 'any'));
  assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'));
});

test('app shell links the manifest and offers installation without treating installation as device trust', () => {
  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/u);
  assert.match(html, /beforeinstallprompt/u);
  assert.match(html, /appinstalled/u);
  assert.match(html, /설치 여부나 앱 아이콘은 기기 신뢰 증명이 아닙니다/u);
  assert.match(html, /navigator\.serviceWorker\.register\('\/sw\.js'/u);
  assert.doesNotMatch(html, /localStorage|sessionStorage|indexedDB/u);
});

test('service worker caches only the public app shell and never intercepts protected API requests', () => {
  assert.match(serviceWorker, /url\.pathname\.startsWith\('\/api\/'\)/u);
  assert.match(serviceWorker, /if \(url\.pathname\.startsWith\('\/api\/'\)\) return;/u);
  assert.match(serviceWorker, /request\.mode === 'navigate'/u);
  assert.match(serviceWorker, /cache\.addAll\(SHELL_ASSETS\)/u);
  assert.doesNotMatch(serviceWorker, /cache\.(?:put|add)\([^)]*\/api\//u);
  assert.doesNotMatch(serviceWorker, /training-notes|device\/register|auth\/login/u);
});

test('offline page clearly refuses protected data access while disconnected', () => {
  assert.match(offlinePage, /오프라인에서는 메모·계정·기기 정보를 저장하거나 표시하지 않습니다/u);
  assert.match(offlinePage, /앱 설치 여부는 기기 승인이나 접근 권한을 의미하지 않습니다/u);
  assert.ok(offlinePage.includes('href="/">'));
});
