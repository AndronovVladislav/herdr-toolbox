// The diff pane's rows as drawn (diffview.js displayRows): where notes and
// the composer go.
import { world, reset } from "./stub.mjs";
const { TextareaState } = await import("gpui-base");
import { test } from "node:test";
import assert from "node:assert/strict";
const { displayRows, displayColumns, widestColumns, containsIndex, wrapLine, wrapDisplay } = await import("../mods/gitview-diff/diffview.js");
const { default: GitDiff } = await import("../mods/gitview-diff/main.js");

test("fold clicks default to the last ten; either edge can reveal more without affecting other folds", () => {
  const view = new GitDiff();
  view.view = view.diffView = { root: "/repo", path: "fold.txt" };
  view.diff = { rows: [{ k: "fold", fold: [1, 21] }, { k: "ctx", n: 22 }, { k: "fold", fold: [26, 65] }] };
  view.expanded = [];
  view.cursor = 2;
  view.focusHere = () => {};
  view.flash = { clear() {} };
  const requests = [];
  view.loadDiff = (_cx, { foldLine }) => requests.push([foldLine, ...view.expanded]);
  view.down(2, {}, {});
  view.enterKey({}); // Ignore a second click on an obsolete fold while loading.
  assert.deepEqual(requests, [[56, [56, 65]]]);
  view.down(0, {}, {}, null, "first");
  assert.deepEqual(requests[1], [1, [56, 65], [1, 10]]);
  view.diff.rows[2] = { k: "fold", fold: [26, 55] };
  view.cursor = 2;
  view.enterKey({}); // Show the next ten from the bottom.
  assert.deepEqual(requests[2], [46, [1, 10], [46, 65]]);
  view.diff.rows[2] = { k: "fold", fold: [36, 45] };
  view.expanded.push([26, 35]);
  view.down(2, {}, {}, null, "first");
  assert.deepEqual(requests[3], [36, [1, 10], [26, 65]]);
});

test("o opens the project and shown file without handing off the diff pane", async () => {
  reset();
  world.files["/tmp/gv-test-home/mods/gitview/config.json"] = '{"bin":"gitview"}';
  const view = new GitDiff();
  view.view = { root: "/repo", path: "with spaces.txt", on: null };
  view.diffView = view.view;
  view.diff = { rows: [{ k: "ctx", n: 40 }, { k: "add", n: 41 }] };
  view.cursor = 1;
  const calls = [];
  world.exec = (cmd, args) => {
    calls.push([cmd, args]);
    return cmd === "/usr/bin/env"
      ? { code: 0, stdout: '{"argv":["/bin/editor","--reuse","/repo","/repo/with spaces.txt"]}' }
      : { code: 0 };
  };
  const pending = [];
  assert.equal(view.key({ key: "o", modifiers: {} }, { spawn: (task) => pending.push(task()) }), true);
  await Promise.all(pending);
  assert.deepEqual(calls[0][1].slice(-8), ["json", "visual", "--repo", "/repo", "--path", "with spaces.txt", "--line", "41"]);
  assert.deepEqual(calls[1], ["/bin/editor", ["--reuse", "/repo", "/repo/with spaces.txt"]]);
  assert.equal(calls.length, 2);
});

test("Enter saves without the native newline at the caret; Shift+Enter keeps editing", (t) => {
  const view = new GitDiff();
  const before = "first\n\nПривет 👋", after = " world\nlast";
  let submit;
  const ready = new Error("composer initialized");
  t.mock.method(TextareaState, "new", () => ({
    value: () => before + "\n" + after,
    selected_range: () => ({ start: before.length + 1, end: before.length + 1 }),
    on(event, fn) { if (event === "submit") { submit = fn; throw ready; } },
  }));
  assert.throws(() => view.init({}, { timer: { every() {} }, focus_handle() {} }), ready);
  const calls = [];
  view.saveNote = text => calls.push(text);
  submit({ shift: false }, {});
  assert.deepEqual(calls, [before + after]);
  submit({ shift: true }, {});
  assert.equal(calls.length, 1);
});

const rows = [{ k: "ctx", o: 1, n: 1 }, { k: "del", o: 2, n: null }, { k: "ins", o: null, n: 2 }, { k: "ctx", o: 3, n: 3 }];
test("split maps the second removed line to its paired worktree line", () => {
  const v = new GitDiff();
  v.split = true;
  v.diff = { rows: [{ k: "del", o: 10 }, { k: "del", o: 11 }, { k: "add", n: 30 }, { k: "add", n: 31 }] };
  assert.equal(v.lineAt(1), 31);
});

const shape = (out) => out.map((x) => (x.note ? `note:${x.note.text}` : x.composer ? "composer" : `row:${x.index}`));

const { addNote, notesOf, removeNotes } = await import("../mods/gitview/shared.js");

function noteEditor() {
  reset();
  const view = new GitDiff();
  let value;
  Object.assign(view, {
    view: { root: "/repo", path: "a.rs", section: "changes" },
    diff: { rows: [{ n: 1, m: " first" }, { n: 2, m: "+second" }, { n: 3, m: "+third" }] },
    anchor: null, cursor: 0,
    composer: { set_value: (text) => { value = text; }, focus() {} },
    flash: { clear() {} }, focusHere() {}, publishCursor() {},
  });
  const key = view.notesKey();
  addNote(key, { file: "a.rs", section: "changes", cached: false, start: 1, end: 1, snippet: " first\n", text: "Before" });
  return { view, key, note: notesOf(key)[0], draft: () => value, cx: { notify() {} } };
}

/** Ожидание: редактирование обновляет текст, диапазон и фрагмент кода без смены ID. */
test("edit note with selected lines updates the same note", () => {
  const { view, key, note, draft, cx } = noteEditor();
  view.anchor = 1;
  view.cursor = 2;
  view.editNote(note, cx);
  assert.equal(draft(), "Before");
  view.saveNote("After!", cx);
  assert.deepEqual(notesOf(key), [{ ...note, start: 2, end: 3, snippet: "+second\n+third\n", text: "After!" }]);
});

/** Ожидание: щелчок в открытом редакторе привязывает заметку к одной строке, не сбрасывая черновик. */
test("edit note then click a line updates the anchor without resetting the draft", () => {
  const { view, key, note, draft, cx } = noteEditor();
  view.editNote(note, cx);
  view.composer.set_value("Draft");
  view.down(2, { modifiers: {} }, cx);
  view.up(cx);
  assert.equal(draft(), "Draft");
  assert.deepEqual(notesOf(key), [note]);
  view.saveNote(draft(), cx);
  assert.deepEqual(notesOf(key), [{ ...note, start: 3, end: 3, snippet: "+third\n", text: "Draft" }]);
});

/** Ожидание: без выделения правится только текст; отмена не меняет заметку. */
test("edit note without selected lines preserves the range and can be cancelled", () => {
  const { view, key, note, cx } = noteEditor();
  view.cursor = 2;
  view.editNote(note, cx);
  assert.equal(view.key({ key: "escape" }, cx), true);
  view.saveNote("Discarded", cx);
  assert.deepEqual(notesOf(key), [note]);
  view.editNote(note, cx);
  view.saveNote("After!", cx);
  assert.deepEqual(notesOf(key), [{ ...note, text: "After!" }]);
});

/** Ожидание: сохранение черновика не восстанавливает удалённую заметку. */
test("editing a note that is removed before save does not recreate it", () => {
  const { view, key, note, cx } = noteEditor();
  view.editNote(note, cx);
  removeNotes(key, [note.id]);
  view.saveNote("After!", cx);
  assert.deepEqual(notesOf(key), []);
});

/** Ожидание: двойной щелчок по строке ставит курсор, но не открывает редактор. */
test("diff__double_click_on_line__moves_cursor_without_opening_editor", () => {
  const view = new GitDiff();
  Object.assign(view, {
    diff: { rows }, cursor: 0, flash: { clear() {} }, focusHere() {}, publishCursor() {},
    edit: () => assert.fail("A double click must not open the editor"),
  });
  const cx = { notify() {} };

  view.down(2, { click_count: 2, modifiers: {} }, cx);
  view.up(cx);

  assert.equal(view.cursor, 2);
  assert.equal(view.anchor, null);
});

test("a file's notes come first; a line's note right under its last line (by the new side)", () => {
  const notes = [{ end: 2, text: "on 2" }, { end: 0, text: "file" }];
  assert.deepEqual(shape(displayRows({ rows }, notes, null)), ["note:file", "row:0", "row:1", "row:2", "note:on 2", "row:3"]);
});

test("a note outside the visible diff and its editor remain accessible", () => {
  assert.deepEqual(shape(displayRows({ rows }, [{ end: 9, text: "folded" }], -1)),
    ["note:folded", "composer", "row:0", "row:1", "row:2", "row:3"]);
});

test("a deleted line (no new number) gets no note; the composer goes under the row it's for", () => {
  assert.deepEqual(shape(displayRows({ rows }, [], 1)), ["row:0", "row:1", "composer", "row:2", "row:3"]);
});

// #26: the sideways range comes from the data, not from measuring drawn
// rows. A column count drives it, so a wide glyph (CJK, full-width, emoji)
// has to count as the two columns it draws, or the tail of a line of them
// would be cut. This is the one piece of pure logic the range leans on.
test("display columns: ASCII is one per code point, CJK / full-width / emoji are two", () => {
  assert.equal(displayColumns("hello"), 5);
  assert.equal(displayColumns(""), 0);
  assert.equal(displayColumns("\u4e16\u754c"), 4); // 世界: two wide
  assert.equal(displayColumns("a\u4e16b"), 4); // 1 + 2 + 1
  assert.equal(displayColumns("\uff21\uff22"), 4); // ＡＢ full-width
  assert.equal(displayColumns("\u{1f600}"), 2); // 😀 one code point, two columns
  assert.equal(displayColumns("a\u{1f600}b"), 4);
});

test("one very long span yields before finishing; a replaced diff stops measuring", async () => {
  const text = "a".repeat(4093) + "😀界𝄞".repeat(30000);
  const rows = [{ s: [[text]] }];
  let turns = 0;
  const pause = async () => { turns++; };
  assert.equal(await widestColumns(rows, pause, () => true), 4093 + 5 * 30000);
  assert.ok(turns > 1, "the whole span must not run in one JS turn");
  turns = 0;
  assert.equal(await widestColumns(rows, pause, () => !turns), null);
  assert.equal(turns, 1);
});

test("widest row: the row with the most display columns, summed across its spans", async () => {
  const rows = [
    { s: [["short", null, null]] }, // 5
    { s: [["a", null, null], ["\u4e16\u754c", null, null]] }, // 1 + 4 = 5
    { s: [["0123456789", null, null]] }, // 10: the winner
    { k: "fold", s: [] }, // no text
  ];
  assert.equal(await widestColumns(rows), 10);
  assert.equal(await widestColumns([]), 0);
});

// Round 10 (U1): the engine stops at 5 000 rows and said so; the pane just
// ended, as if the file did.
test("a diff the engine cut ends with a row saying so", () => {
  const out = displayRows({ rows, truncated: true }, [], null);
  assert.deepEqual(out.at(-1), { cut: 4 });
  assert.equal(displayRows({ rows }, [], null).some((x) => x.cut), false);
});


test("soft wrap repeats gutter spacing, not numbers, and keeps Unicode and span colors", () => {
  const row = { k: "ctx", o: 7, n: 42, s: [["   42 ", "@gutter"], ["a🙂b", "red", "@del_emph"], ["é中 ", "green"]] };
  const parts = [...wrapLine(row, 9, "left")];
  assert.deepEqual(parts, [
    [["    7 ", "@gutter", undefined], ["a🙂", "red", "@del_emph"]],
    [["      ", null, null], ["b", "red", "@del_emph"], ["é", "green", undefined]],
    [["      ", null, null], ["中 ", "green", undefined]],
  ]);
});


test("split wrap aligns paired rows without duplicating notes or changing their anchors", () => {
  const rows = ["abcdef", "ok"].map((text, i) => ({ k: "ctx", o: i+1, s: [["    1 ", "@gutter"], [text, "red"]] }));
  const pair = { pair: true, left: 0, right: 1 }, card = { note: { text: "review" } }, composer = { composer: true };
  const out = [...wrapDisplay([pair, card, composer], rows, 8)];
  assert.equal(out.length, 5);
  assert.deepEqual(out.slice(0, 3).map(p => p.leftSpans.at(-1)[0]), ["ab", "cd", "ef"]);
  assert.deepEqual(out[1].rightSpans, []);
  assert.ok(out.slice(0, 3).every(item => containsIndex(item, 0) && containsIndex(item, 1)));
  assert.deepEqual(out.slice(3), [card, composer]);
});


test("wrapping a long line yields and a resize discards the superseded result", async () => {
  const view = new GitDiff();
  const row = { k: "ctx", s: [["    1 ", "@gutter"], ["a".repeat(2400), "red"]] };
  Object.assign(view, { softWrap: true, scroll: { vw: 64 }, col: 7, diff: { rows: [row] }, baseDisplay: [{ row, index: 0 }] });
  const jobs = [];
  const cx = { spawn(job) { jobs.push(job); } };
  let release;
  view.requestWrap(cx);
  const stale = view.wrapRequest;
  const paused = jobs.shift()({ sleep: () => new Promise(resolve => { release = resolve; }), notify: () => assert.fail("stale layout") });
  assert.equal(typeof release, "function");
  view.scroll.vw = 800;
  view.requestWrap(cx);
  release();
  await paused;
  assert.equal(stale.display, undefined);
  await jobs.shift()({ sleep: async () => {}, notify() {} });
  assert.ok(view.wrapRequest.display.length < 100);
});


test("a page can scroll within one wrapped source line", async () => {
  const { Scroller } = await import("../mods/gitview-diff/scroller.js");
  const view = new GitDiff();
  view.softWrap = true;
  view.scroll = new Scroller("test");
  view.scroll.height = 90;
  view.display = Array.from({ length: 20 }, (_, part) => ({ index: 2, part })).concat([{ index: 3 }]);
  view.scroll.measure(view.display.map(() => 18));
  view.publishCursor = () => {};
  view.movePage(1);
  assert.equal(view.scroll.top, 54);
  assert.equal(view.cursor, 2);
  view.movePage(-1);
  assert.equal(view.scroll.top, 0);
});


function selectionView(rows, { split = false, cursor = 1, side = 'right' } = {}) {
  const view = new GitDiff();
  view.view = view.diffView = { root: '/repo', path: 'demo.txt' };
  Object.assign(view, { diff: {rows}, split, cursor, side, anchor: null, publishCursor() {} });
  return view;
}
const shiftArrow = key => ({ key, modifiers: { shift: true } });

test('Shift+arrows extend and shrink the selection around the initial line', () => {
  const view = selectionView(Array.from({length: 5}, (_, n) => ({ k: 'ctx', n: n + 1 })));
  assert.equal(view.key(shiftArrow('down'), {}), true);
  assert.deepEqual(view.selection(), [1, 2]);
  view.key(shiftArrow('down'), {});
  assert.deepEqual(view.selection(), [1, 3]);
  view.key(shiftArrow('up'), {});
  assert.deepEqual(view.selection(), [1, 2]);
  view.key({ key: 'escape' }, {});
  assert.equal(view.selection(), null);
});


test('the first unshifted key clears Shift selection without swallowing the key', () => {
  const view = selectionView(Array.from({length: 5}, () => ({k:'ctx'})));
  view.key(shiftArrow('down'), {});
  view.key({ key: 'down' }, {});
  assert.equal(view.cursor, 3);
  assert.equal(view.selection(), null);
  view.key(shiftArrow('up'), {});
  assert.deepEqual(view.selection(), [2, 3]);
  let redraws = 0;
  assert.equal(view.key({ key: 'q' }, { notify() { redraws++; } }), false);
  assert.equal(view.selection(), null);
  assert.equal(redraws, 1);
});


test('a uses the Shift selection before clearing it; v still supports unshifted movement', () => {
  const view = selectionView(Array.from({length: 5}, () => ({k:'ctx'})));
  let range;
  view.annotate = () => { range = view.selection(); };
  view.key(shiftArrow('down'), {});
  view.key({ key: 'a' }, {});
  assert.deepEqual(range, [1, 2]);
  assert.equal(view.selection(), null);
  view.key({ key: 'v' }, {});
  view.key({ key: 'down' }, {});
  assert.deepEqual(view.selection(), [2, 3]);
});


test('Shift+arrows select only the starting side of a split diff and do not capture composer input', () => {
  const view = selectionView([{k:'ctx'}, {k:'del'}, {k:'add'}, {k:'ctx'}], {split: true, side: 'left'});
  view.key(shiftArrow('down'), {});
  assert.deepEqual([...view.splitSelection()], [1, 3]);
  view.pendingNote = {};
  assert.equal(view.key(shiftArrow('up'), {}), false);
  assert.equal(view.cursor, 3);
});
