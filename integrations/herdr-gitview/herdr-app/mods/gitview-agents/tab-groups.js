// Shared state contains membership only. Opening a tab or reporting attention never changes it.
export const STASH = "spaces-agents.stashed-tabs.v1";
export function tabGroups(space, read) {
  const tabs = space?.tabs || [], spaceId = space?.id;
  const saved = read(STASH) || {}, review = read("gitview.own")?.[spaceId], origin = read("gitview.origins")?.[spaceId];
  const hidden = id => Boolean(spaceId && id && saved[id === review ? origin : id] === spaceId);
  const current = tabs.find(t => t.active)?.id;
  const state = read("spaces-agents.groups.v1")?.[spaceId];
  const groups = new Set(state?.groups?.map(g => g.id));
  const groupOf = id => {
    const group = state?.tabs?.[id === review ? origin : id];
    return groups.has(group) ? group : hidden(id) ? true : null;
  };
  const activeGroup = groupOf(current), visible = tabs.filter(t => groupOf(t.id) === activeGroup);
  return { hidden, away: hidden(current), split: visible.length !== tabs.length, legacySplit: tabs.some(t => hidden(t.id)), visible, current, review };
}

// Keep focus in the current group when native close would jump out of it.
export function closeNeighbor(space, read, id) {
  const tabs = space?.tabs ?? [];
  const at = tabs.findIndex(t => t.id === id && t.active);
  if (at < 0) return null;
  const native = tabs[at + 1] ?? tabs[at - 1];
  const visible = new Set(tabGroups(space, read).visible.map(t => t.id));
  if (!native || visible.has(native.id)) return null;
  const sameGroup = t => !t.settled && visible.has(t.id);
  return (tabs.slice(0, at).findLast(sameGroup) ?? tabs.slice(at + 1).find(sameGroup))?.id ?? null;
}

export function navigateTabs(space, read, command) {
  const {split,visible,current} = tabGroups(space,read);
  const n = Number(command);
  if (!split) return n ? ["tab.select",{index:n}] : ["tab."+command,{}];
  const tabs = visible.filter(t => !t.settled || t.id === current);
  const i = tabs.findIndex(t => t.id === current);
  const target = tabs[n ? n-1 : (i + (command === "next" ? 1 : -1) + tabs.length) % tabs.length];
  return target ? ["tab.select",{id:target.id}] : null;
}
