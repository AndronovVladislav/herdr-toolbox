import { div } from 'gpui-kit';
import { h_flex, v_flex, Input, InputState } from 'gpui-base';
import { checking, closeOverlay, openOverlay, setShared, shared, spaces, theme } from 'herdr';
import { AGENT_GROUPS, groupId, groupRows, groupState, groupTree, removeEmptyStash } from './agent-groups.js';

export class GroupMenu {
  constructor(options, overlay, cx) {
    this.options = options;
    this.overlay = overlay;
    this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: 'Название группы' });
    this.input.on('submit', (_e, event) => this.save(event));
    if (!checking()) {
      this.handle.focus();
      cx.bind_keys([{ keystroke: 'escape', action: 'agent_groups_close', context: 'AgentGroups' }]);
    }
  }

  live() {
    const o = this.options, space = spaces().find(s => s.id === o.space);
    if (!space) return null;
    const all = shared(AGENT_GROUPS) ?? {}, state = groupState(all, o.space);
    const group = state.groups.find(g => g.id === o.group);
    const review = shared("gitview.own")?.[o.space];
    if (o.group && !group) return null;
    if (o.tab && (review === o.tab || !space.tabs.some(t => t.id === o.tab))) return null;
    return { all, state, group, space };
  }

  save(cx, destination) {
    const live = this.live(), o = this.options;
    if (!live) { this.error = 'Группа или вкладка больше недоступна.'; cx.notify(); return; }
    const { all, state, group, space } = live;
    if (o.tab) {
      const target = state.groups.find(g => g.id === destination);
      if (destination && !target) { this.error = 'Выбери группу заново.'; cx.notify(); return; }
      state.tabs = { ...state.tabs };
      if (target) state.tabs[o.tab] = target.id;
      else delete state.tabs[o.tab];
      removeEmptyStash(state, space.tabs);
    } else {
      if (!this.mode) return;
      const name = this.input.value().trim();
      if (!name) return;
      state.groups = this.mode === 'rename' ? state.groups.map(g => g.id === group.id ? { ...g, name } : g)
        : [...state.groups, { id: groupId(), parent: group?.id ?? null,
          name, folded: false }];
    }
    setShared(AGENT_GROUPS, { ...all, [o.space]: state });
    closeOverlay(this.overlay);
  }

  naming(mode, name, cx) {
    this.mode = mode;
    this.input.set_value(name);
    cx.timer.after(0, timer => { this.input.focus(); timer.notify(); });
    cx.notify();
  }

  draw() {
    const t = theme(), o = this.options, live = this.live();
    const button = (id, title, action, indent = 0) => div().id(id).h(28).flex_none().pl(8 + indent).pr(8)
      .flex().items_center().rounded(5).overflow_hidden().cursor_pointer().hover(s => s.bg(t.hover))
      .on_click((_e, cx) => action(cx)).child(div().truncate().child(title));
    const root = v_flex().id('agent-groups-menu').key_context('AgentGroups').track_focus(this.handle)
      .size_full().min_h(0).p(12).gap(5).bg(t.popover).text_color(t.foreground).text_size(13)
      .on_action('agent_groups_close', (_e, cx) => { cx.stop_propagation(); closeOverlay(this.overlay); });
    if (!live) return root.child('Группа или вкладка больше недоступна.');
    if (this.mode) return root.child(div().font_semibold().child(this.mode === 'rename' ? 'Переименовать группу' : 'Новая группа'))
      .child(Input.new(this.input).px(8).h(30).border_1().border_color(t.border))
      .child(button('save-agent-group', 'Сохранить', cx => this.save(cx)));
    if (o.tab) {
      const rows = [...groupRows(groupTree(live.state, []), 0, false)];
      root.child(div().font_semibold().child('Переместить вкладку в…'))
        .child(v_flex().id('agent-group-destinations').flex_1().min_h(0).overflow_y_scrollbar()
          .child(button('group-root', 'Без группы', cx => this.save(cx, null)))
          .children(rows.map(({ group, depth }) => button(`destination-${group.id}`, group.name,
            cx => this.save(cx, group.id), Math.min(depth, 12) * 12))));
    } else {
      root.child(button('new-agent-group', o.group ? 'Новая подгруппа…' : 'Новая группа…', cx => this.naming('new', '', cx)));
      if (o.group) root.child(button('rename-agent-group', 'Переименовать…', cx => this.naming('rename', live.group.name, cx)));
    }
    if (o.native) root.child(button('agent-group-native-menu', 'Другие действия…', () => {
      closeOverlay(this.overlay);
      openOverlay({ mod: 'menu', kind: 'popup', width: 200, height: 260, props: o.native });
    }));
    if (this.error) root.child(div().text_color(t.blocked).child(this.error));
    return root;
  }
}
