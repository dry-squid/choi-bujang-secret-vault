import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSafeAlerts, XDR_MODULE_KEYS } from '../src/xdr-response.mjs';

export async function readXdrAlerts({ root, moduleKey }) {
  if (!XDR_MODULE_KEYS.includes(moduleKey)) throw new Error('invalid_xdr_module');
  const fixture = JSON.parse(await readFile(join(root, 'xdr', 'fixtures', moduleKey + '.json'), 'utf8'));
  if (fixture?.schema !== 'aleph.xdr.fixture.v1' || fixture.moduleKey !== moduleKey) {
    throw new Error('invalid_xdr_fixture');
  }
  return readSafeAlerts(fixture.alerts);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  try {
    const alerts = await readXdrAlerts({ root, moduleKey: process.argv[2] });
    process.stdout.write(alerts.map(item => JSON.stringify(item)).join('\n') + '\n');
  } catch {
    console.error('XDR 경보 읽기 실패: 모듈 키 또는 fixture를 확인하세요.');
    process.exitCode = 1;
  }
}
