// Запуск автотестов голосового модуля после компиляции: npm run test:voice
// Сборка лежит в .voice-test/ в формате CommonJS (package.json mobile — "type": "module").
import { spawnSync } from 'node:child_process'
import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const outDir = join(process.cwd(), '.voice-test')
writeFileSync(join(outDir, 'package.json'), '{"type":"commonjs"}\n')
const testDir = join(outDir, 'tests', 'voice')
const files = readdirSync(testDir).filter((f) => f.endsWith('.test.js')).map((f) => join(testDir, f))
if (!files.length) {
  console.error('Не найдены собранные тесты в', testDir)
  process.exit(1)
}
const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' })
process.exit(result.status ?? 1)
