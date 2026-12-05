// Запуск автотестов mobile после компиляции: npm run test:voice / test:cells.
// Сборка лежит в .voice-test/ в формате CommonJS (package.json mobile — "type": "module").
import { spawnSync } from 'node:child_process'
import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const outDir = join(process.cwd(), '.voice-test')
writeFileSync(join(outDir, 'package.json'), '{"type":"commonjs"}\n')
const suite = process.argv[2] ?? 'voice'
if (!['voice', 'cells'].includes(suite)) {
  console.error('Неизвестная группа тестов:', suite)
  process.exit(1)
}
const testDir = join(outDir, 'tests', suite)
const files = readdirSync(testDir).filter((f) => f.endsWith('.test.js')).map((f) => join(testDir, f))
if (!files.length) {
  console.error('Не найдены собранные тесты в', testDir)
  process.exit(1)
}
const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' })
process.exit(result.status ?? 1)
