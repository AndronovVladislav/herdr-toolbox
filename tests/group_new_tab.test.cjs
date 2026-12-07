const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../mods/spaces-agents/group-new-tab.js'), 'utf8');
const newTab = vm.runInNewContext(source.replace('export ', '') + '\nnewTabInGroup');

function fixture(active = 'review') {
  const runs = [], requests = [];
  const key = 'spaces-agents.groups.v1';
  const data = {
    'gitview.own': { space: 'review' }, 'gitview.origins': { space: 'origin' },
    [key]: { space: { groups: [{id:'group'}, {id:'nested',parent:'group'}], tabs: { origin: 'nested' } } },
  };
  const tabs = ['review','origin','plain'].map(id=>({id,active:id===active}));
  const api = {
    spaces: () => [{ id:'space', active:true, tabs }], shared: k => data[k], setShared: (k,v) => { data[k] = v; },
    run: (...args) => runs.push(args), create: async args => { requests.push({...args}); return {space:'space',tab:'new'}; },
  };
  return { api, data, runs, requests, tabs, key };
}

test('new terminal inherits the exact nested group including when launched from its Gitview tab', async () => {
  const { api, data, runs, requests, key, tabs } = fixture();
  await newTab(api);
  assert.deepEqual(requests,[{space:'space',focus:false}]);
  assert.equal(data[key].space.tabs.new,'nested');
  assert.deepEqual(JSON.parse(JSON.stringify(runs)),[['tab.select',{id:'new'}]]);
  tabs.push({id:'new',status:'working',app:'pi'});
  assert.equal(data[key].space.tabs[tabs.at(-1).id],'nested');
});

test('an ungrouped tab keeps native creation and switching away does not steal focus', async () => {
  const loose = fixture('plain');
  await newTab(loose.api);
  assert.deepEqual(loose.runs,[['tab.new']]);
  assert.deepEqual(loose.requests,[]);
  const { api, data, runs, tabs, key } = fixture();
  api.create = async () => {
    tabs[0].active = false; tabs[2].active = true;
    data[key].space.tabs.concurrent = 'group';
    return {space:'space',tab:'exact'};
  };
  await newTab(api);
  assert.equal(data[key].space.tabs.exact,'nested');
  assert.equal(data[key].space.tabs.concurrent,'group');
  assert.deepEqual(runs,[]);
});
