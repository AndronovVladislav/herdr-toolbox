export function agentLabel(agent, panes) {
  const pane = panes.find(p => p.pane === agent.pane);
  const folder = pane?.cwd?.split(/[\\/]/).filter(Boolean).at(-1);
  // Pi advertises named sessions as `π - <name> - <session directory>`.
  const title = agent.title ?? '', prefix = 'π - ', suffix = ` - ${folder}`;
  if ((agent.app ?? agent.program?.key) === 'pi' && folder && title.startsWith(prefix) && title.endsWith(suffix)) {
    const name = title.slice(prefix.length, -suffix.length);
    if (name) return name;
  }
  return agent.pane_name || agent.program?.name || agent.app || agent.address;
}
