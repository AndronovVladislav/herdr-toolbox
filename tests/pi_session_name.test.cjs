const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../mods/spaces-agents/pi-session-name.js'), 'utf8');
const name = vm.runInNewContext(source.replace('export ', '') + '\npiSessionName');

test('uses the exact Pi session name, even with punctuation and the separator in it', () => {
  const cwd = '/work/project - copy';
  const session = '[1932] - @ UNO 🚀';
  assert.equal(name({app:'pi', cwd, title:`π - ${session} - project - copy`}), session);
  assert.equal(name({program:{key:'pi'}, cwd, title:'π - Я - project - copy'}), 'Я');
});

test('does not reinterpret an unnamed Pi, a shell, or an unrelated title', () => {
  const title = 'π - project - copy';
  const cwd = '/work/project - copy';
  assert.equal(name({app:'pi', cwd, title}), null);
  assert.equal(name({app:'zsh', cwd, title:'π - UNO - project - copy'}), null);
  assert.equal(name({app:'pi', cwd, title:'π - UNO - other-folder'}), null);
});
