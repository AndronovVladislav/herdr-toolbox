// Pi emits `π - <session name> - <session directory>` for named sessions.
export function piSessionName(pane) {
  if ((pane?.app ?? pane?.program?.key) !== 'pi') return null;
  const folder = pane.cwd?.split(/[\\/]/).filter(Boolean).at(-1);
  const prefix = 'π - ', suffix = ` - ${folder}`;
  const title = pane.title ?? '';
  if (!folder || !title.startsWith(prefix) || !title.endsWith(suffix)) return null;
  return title.slice(prefix.length, -suffix.length) || null;
}
