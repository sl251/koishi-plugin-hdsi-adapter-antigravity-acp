const assert = require('node:assert/strict')
const { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

function fixture(t, { images = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'hdsi-mock-acp-'))
  const journal = join(dir, 'events')
  const command = { file: process.execPath, args: [join(__dirname, 'fake-acp.mjs'), journal, String(images)] }
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const events = () => existsSync(journal) ? readFileSync(journal, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : []
  function clean() {
    const started = events().filter(event => event.event === 'started')
    assert.ok(started.length)
    for (const { pid, root } of started) {
      assert.equal(existsSync(root), false, 'temporary ACP state is removed')
      assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' }, 'only the owned fixture process has exited')
    }
  }
  return { command, events, clean, release: () => writeFileSync(journal + '.release', '') }
}

module.exports = { fixture }
