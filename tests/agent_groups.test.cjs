const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dir = path.join(__dirname, '../mods/spaces-agents');
const source = ['tab-groups.js', 'agent-groups.js', 'group-menu.js'].map(file => fs.readFileSync(path.join(dir, file), 'utf8')
  .replace(/^import .*;$/gm, '').replace(/export /g, '')).join('\n');

test('creates nested groups, moves the whole tab, and rejects an unknown destination', () => {
  const saved = {};
  const space = { id: 's', tabs: [{ id: 'task', active: true }] };
  const { GroupMenu, groupTree, groupRows, migrateGroups, AGENT_GROUPS } = vm.runInNewContext(source + '\n({ GroupMenu, groupTree, groupRows, migrateGroups, AGENT_GROUPS })', {
    shared: key => saved[key], setShared: (key, value) => { saved[key] = value; }, spaces: () => [space], closeOverlay() {},
  });
  const act = (options, mode, name, destination) => {
    const editor = Object.create(GroupMenu.prototype);
    Object.assign(editor, { options: { space: 's', ...options }, mode, input: { value: () => name } });
    editor.save({ notify() {} }, destination);
    return editor.error;
  };
  act({}, 'new', 'Backend');
  const root = saved[AGENT_GROUPS].s.groups[0].id;
  act({ group: root }, 'new', 'Migrations');
  const inner = saved[AGENT_GROUPS].s.groups[1].id;
  assert.ok(act({ tab: 'task' }, null, null, 'missing'));
  assert.equal(act({ tab: 'task' }, null, null, inner), undefined);
  const tree = groupTree(saved[AGENT_GROUPS].s, [{tab:'task'}, {tab:'task'}]);
  const rows = [...groupRows(tree)];
  assert.deepEqual(rows.map(row => row.group?.name ?? row.members.length), ['Backend', 'Migrations', 2]);
  assert.equal(saved['spaces-agents.stashed-tabs.v1'], undefined);
  assert.equal(space.tabs[0].active, true);
});


test('migrates the old hidden lane into one ordinary nested group without dropping tabs', () => {
  const { migrateGroups } = vm.runInNewContext(source + '\n({ migrateGroups })');
  const previous = { s: { groups: [
    {id:'sub',name:'Experiments',lane:'stashed',folded:true},
    {id:'other',name:'Other',lane:'active'},
  ], tabs:{'stashed:t1':'sub','active:t2':'other'} } };
  const oldHidden = { t1: 's', t3: 's', t4: 'otherSpace' };
  const result = migrateGroups(previous, oldHidden, new Set(['s']));
  const root = result.s.groups.find(g => g.name === 'Припрятанные');
  assert.equal(root.folded, true);
  assert.equal(result.s.groups.find(g => g.id === 'sub').parent, root.id);
  assert.deepEqual({...result.s.tabs}, {t1:'sub',t2:'other',t3:root.id});
  assert.equal(result.otherSpace.tabs.t4, result.otherSpace.groups[0].id);
  assert.equal(migrateGroups(result, {}, new Set()), null);
});

test('removes the empty stash but keeps ordinary subgroups and live grouped tabs', () => {
  const { removeEmptyStash } = vm.runInNewContext(source + '\n({ removeEmptyStash })');
  const state = { groups: [
    {id:'stash', name:'Припрятанные'}, {id:'child', parent:'stash', name:'Child'}, {id:'other', name:'Other'},
  ], tabs:{closed:'stash', childTab:'child'} };
  assert.equal(removeEmptyStash(state, undefined), false);
  assert.equal(removeEmptyStash(state, [{id:'childTab'}]), false);
  assert.equal(removeEmptyStash(state, [{id:'unrelated'}]), true);
  assert.deepEqual(Array.from(state.groups, g => [g.id, g.parent ?? null]), [['child',null],['other',null]]);
  assert.equal(state.tabs.closed, undefined);
  assert.equal(removeEmptyStash(state, []), false);
});

test('lists Припрятанные after groups created later without reordering ordinary groups', () => {
  const { groupTree } = vm.runInNewContext(source + '\n({ groupTree })');
  const state = { groups: [
    {id:'first', name:'First'}, {id:'stash', name:'Припрятанные'},
    {id:'last', name:'Last'}, {id:'nested', parent:'stash', name:'Nested'},
  ], tabs:{} };
  const tree = groupTree(state, []);
  assert.deepEqual(Array.from(tree.groups, g => g.id), ['first','last','stash']);
  assert.equal(tree.groups[2].groups[0].id, 'nested');
});
