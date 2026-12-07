const GROUPS = 'spaces-agents.groups.v1';

export async function newTabInGroup({ spaces, shared, setShared, run, create }) {
  const space = spaces().find(s => s.active);
  if (!space) return run('space.new');
  const source = space.tabs.find(t => t.active)?.id;
  const origin = source && shared('gitview.own')?.[space.id] === source
    ? shared('gitview.origins')?.[space.id] : source;
  const group = shared(GROUPS)?.[space.id]?.tabs?.[origin];
  if (!group || !shared(GROUPS)?.[space.id]?.groups.some(g => g.id === group)) return run('tab.new');

  // Get the ID returned by this creation, not the newest or the currently selected tab.
  const result = await create({ space: space.id, focus: false });
  if (result.space !== space.id || typeof result.tab !== 'string' || !result.tab) throw new Error('Herdr did not return the new tab ID.');
  const all = shared(GROUPS) ?? {}, state = all[space.id];
  if (state?.groups.some(g => g.id === group)) {
    setShared(GROUPS, { ...all, [space.id]: { ...state, tabs: { ...state.tabs, [result.tab]: group } } });
  }
  if (spaces().some(s => s.active && s.id === space.id && s.tabs.some(t => t.active && t.id === source))) {
    run('tab.select', { id: result.tab });
  }
}
