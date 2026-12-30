import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDenyProposals, XDR_MODULE_KEYS } from '../src/xdr-response.mjs';
import { runXdr } from './xdr-run.mjs';

export async function prepareXdrResponse({ root, moduleKey, nowMs = Date.now() }) {
  if (!XDR_MODULE_KEYS.includes(moduleKey)) throw new Error('invalid_xdr_module');

  const result = await runXdr({ root, moduleKey });
  const fixture = JSON.parse(await readFile(join(root, 'xdr', 'fixtures', moduleKey + '.json'), 'utf8'));
  const denyProposals = buildDenyProposals(moduleKey, fixture.alerts, result.decisions, nowMs);
  const plan = {
    schema: 'aleph.xdr.response-plan.v1',
    moduleKey,
    generatedAt: new Date(nowMs).toISOString(),
    source: 'repository_fixture',
    enforcement: 'proposal_only',
    alertCount: fixture.alerts.length,
    counts: result.counts,
    denyProposalCount: denyProposals.length,
    denyProposals,
    note: '제안 파일은 로컬 fixture 분석 결과이며 방화벽·서버·판정기에 적용되지 않습니다.',
  };

  const outputDirectory = join(root, 'xdr', moduleKey);
  await mkdir(outputDirectory, { recursive: true });
  await writeFile(join(outputDirectory, 'response-plan.json'), JSON.stringify(plan, null, 2) + '\n', 'utf8');
  return plan;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  try {
    const plan = await prepareXdrResponse({ root, moduleKey: process.argv[2] });
    process.stdout.write('XDR 분석 완료: ' + plan.alertCount + '건 · 차단 제안 ' + plan.denyProposalCount + '건 (실제 적용 안 함)\n');
  } catch {
    console.error('XDR 응답 계획 생성 실패: 모듈 키 또는 fixture를 확인하세요.');
    process.exitCode = 1;
  }
}
