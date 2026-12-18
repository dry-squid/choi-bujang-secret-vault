import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWarRoomReport } from '../src/war-room.mjs';

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await buildWarRoomReport();
  process.stdout.write('=== BYTE BACK 보안 작전실 점검 ===\n');
  process.stdout.write('생성 시각: ' + report.generatedAt + '\n');
  for (const item of report.rows) {
    process.stdout.write('[' + item.status.toUpperCase() + '] ' + item.stage + ' ' + item.name + ' — ' + item.detail + '\n');
  }
  process.stdout.write(report.note + '\n');
}
