const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { installTarball, pkg, sha } = require('./installation.cjs')

assert.ok(process.argv[2], 'Usage: npm run test:packaged -- <adapter.tgz>')
const archive = resolve(process.argv[2])
const project = mkdtempSync(join(tmpdir(), 'hdsi-packaged-'))
try {
  const { load, verifyHost, version } = installTarball(project, archive)
  const adapter = load(pkg)
  assert.deepEqual(adapter.inject.required, ['interlude', 'database'])
  assert.equal(adapter.Config({ owner: { platform: 'onebot', selfId: '01', userId: '02' } }).routes.privateText, true)
  console.log(JSON.stringify({ adapter: version, sha256: sha(archive, 'sha256', 'hex'), hdsi: '1.0.1', platform: process.platform }))
  const child = spawnSync(process.execPath, ['--test', '--test-concurrency=1', 'tests/acp.test.cjs', 'tests/host.test.cjs'], {
    env: { ...process.env, HDSI_PACKAGED_TEST_ROOT: project }, stdio: 'inherit', timeout: 120_000,
  })
  if (child.error) throw child.error
  assert.equal(child.status, 0)
  verifyHost()
} finally {
  rmSync(project, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 })
}
