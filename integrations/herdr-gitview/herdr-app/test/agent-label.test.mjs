import test from 'node:test';
import assert from 'node:assert/strict';
import { agentLabel } from '../mods/gitview-agents/agent-label.js';

const pi = { app: 'pi', program: { name: 'Pi' }, address: 't1' };

test('shows the exact name from the selected Pi pane, not a title wrapper or an adjacent pane', () => {
  const name = '[DEMO-42] - @ Review 🚀';
  assert.equal(agentLabel({ ...pi, pane: 'p1', title: `π - ${name} - project - copy` }, [
    { pane: 'p2', cwd: '/work/other' }, { pane: 'p1', cwd: '/work/project - copy' },
  ]), name);
});

test('unnamed and non-Pi agents keep useful fallback labels', () => {
  const panes = [{ pane: 'p1', cwd: '/work/project - copy' }];
  assert.equal(agentLabel({ ...pi, pane: 'p1', title: 'π - project - copy', pane_name: 'Local name' }, panes), 'Local name');
  assert.equal(agentLabel({ ...pi, pane: 'p1', title: 'π - project - copy' }, panes), 'Pi');
  assert.equal(agentLabel({ app: 'codex', pane: 'p1', title: 'π - Named - project - copy' }, panes), 'codex');
});
