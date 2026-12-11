const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { readFileSync, writeFileSync } = require('node:fs')
const { createRequire } = require('node:module')
const { join } = require('node:path')

const pkg = 'koishi-plugin-hdsi-adapter-antigravity-acp'
const hostPkg = 'koishi-plugin-hds-interlude'
const hostSRI = 'sha512-SeVqdLup8/QVDZ84a6iYvzK6rDU0K/tW1KbN5W6Oa6tYXMI9nEii0UD+DRYVvYPC2JyzDvJ4Zjzzi+tqEqZfIQ=='
const hostBundleSHA = 'f4d6fb2a6e68643a1ad0ae74b8b2dc58965256685b93eb5fed1201c23813b380'
const sha = (file, algorithm, encoding) => createHash(algorithm).update(readFileSync(file)).digest(encoding)

function installTarball(project, archive) {
  assert.ok(process.env.npm_execpath, 'Run this script through npm.')
  const manifest = join(project, 'package.json')
  writeFileSync(manifest, JSON.stringify({ name: 'hdsi-packaged-test-host', private: true }))
  const load = createRequire(manifest)
  const npmRun = args => execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd: project, stdio: ['ignore', 'ignore', 'inherit'], timeout: 120_000,
  })
  npmRun(['install', '--save-exact', '--no-audit', '--no-fund', '--prefer-offline', archive, 'koishi@4.18.11',
    '@koishijs/plugin-http@0.6.3', '@koishijs/console@5.30.11', '@koishijs/plugin-database-memory@3.7.0',
    'koishi-plugin-adapter-onebot@6.9.5', hostPkg + '@1.0.1'])
  const lock = JSON.parse(readFileSync(join(project, 'package-lock.json'), 'utf8'))
  assert.equal(lock.packages['node_modules/' + hostPkg].integrity, hostSRI)
  assert.equal(lock.packages['node_modules/' + pkg].integrity, 'sha512-' + sha(archive, 'sha512', 'base64'))
  const verifyHost = () => assert.equal(sha(load.resolve(hostPkg), 'sha256', 'hex'), hostBundleSHA)
  verifyHost()
  return { load, npmRun, verifyHost, version: lock.packages['node_modules/' + pkg].version }
}

const packagedRoot = process.env.HDSI_PACKAGED_TEST_ROOT
const loadHost = packagedRoot ? createRequire(join(packagedRoot, 'package.json')) : require
const loadAdapter = file => packagedRoot ? loadHost(pkg + '/' + file) : require('../' + file)

module.exports = { pkg, hostPkg, sha, installTarball, loadHost, loadAdapter }
