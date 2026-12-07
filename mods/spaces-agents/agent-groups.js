export const AGENT_GROUPS = 'spaces-agents.groups.v1';

export function groupState(saved, space) {
  const state = saved?.[space];
  return { groups: state?.groups ?? [], tabs: state?.tabs ?? {} };
}

const STASH_NAME = 'Припрятанные';
export const groupId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
export const stashGroup = state => state.groups.find(g => !g.parent && g.name === STASH_NAME);

export function inStashGroup(state, tab, group = stashGroup(state)) {
  if (!group) return false;
  const seen = new Set();
  for (let id = state.tabs[tab]; id && !seen.has(id); id = state.groups.find(g => g.id === id)?.parent) {
    if (id === group.id) return true;
    seen.add(id);
  }
  return false;
}

export function ensureStashGroup(state, folded = false) {
  const existing = stashGroup(state);
  if (existing) return existing;
  const group = { id: groupId(), parent: null, name: STASH_NAME, folded };
  state.groups = [...state.groups, group];
  return group;
}

export function removeEmptyStash(state, tabs) {
  const group = stashGroup(state);
  if (!group || !Array.isArray(tabs) || tabs.some(tab => inStashGroup(state, tab.id, group))) return false;
  state.groups = state.groups.filter(g => g.id !== group.id).map(g => g.parent === group.id ? { ...g, parent: null } : g);
  state.tabs = Object.fromEntries(Object.entries(state.tabs).filter(([, id]) => id !== group.id));
  return true;
}

export function migrateGroups(saved, legacy, folded) {
  if (!Object.keys(legacy).length && !Object.values(saved).some(s => s.groups?.some(g => g.lane))) return null;
  const all = { ...saved };
  for (const space of new Set([...Object.keys(saved), ...Object.values(legacy)])) {
    const old = groupState(saved, space), state = { groups: [], tabs: {} };
    const hidden = Object.keys(legacy).filter(id => legacy[id] === space);
    state.groups = old.groups.filter(g => g.lane !== 'stashed').map(({ lane, ...g }) => g);
    if (hidden.length || old.groups.some(g => g.lane === 'stashed')) {
      const root = ensureStashGroup(state, folded.has(space));
      state.groups.push(...old.groups.filter(g => g.lane === 'stashed').map(({ lane, ...g }) => ({ ...g, parent: g.parent ?? root.id })));
      for (const id of hidden) state.tabs[id] = old.tabs[`stashed:${id}`] ?? root.id;
    }
    for (const [key, group] of Object.entries(old.tabs)) {
      if (key.startsWith('stashed:')) continue;
      const id = key.startsWith('active:') ? key.slice(7) : key;
      state.tabs[id] ??= group;
    }
    all[space] = state;
  }
  return all;
}

export function groupTree(state, members) {
  const roots = [], nodes = new Map(), top = [];
  for (const group of state.groups) nodes.set(group.id, { ...group, groups: [], members: [] });
  for (const node of nodes.values()) {
    const parent = nodes.get(node.parent);
    (parent ? parent.groups : roots).push(node);
  }
  for (const member of members) {
    const node = nodes.get(state.tabs[member.tab]);
    (node ? node.members : top).push(member);
  }
  const stash = stashGroup(state);
  if (stash) {
    const index = roots.findIndex(node => node.id === stash.id);
    if (index >= 0 && index < roots.length - 1) roots.push(roots.splice(index, 1)[0]);
  }
  return { groups: roots, members: top };
}

// Preorder traversal with an explicit stack: nesting does not consume the JS call stack.
export function* groupRows(tree, depth = 0, visible = true) {
  const stack = [[tree, depth, true]], seen = new Set();
  while (stack.length) {
    const [node, at, root] = stack.pop();
    if (!root) {
      if (seen.has(node.id)) continue;
      seen.add(node.id);
      yield { group: node, depth: at };
      if (visible && node.folded) continue;
    }
    if (node.members.length) yield { members: node.members, depth: at + (root ? 0 : 1) };
    for (let i = node.groups.length - 1; i >= 0; i--) stack.push([node.groups[i], at + (root ? 0 : 1), false]);
  }
}
