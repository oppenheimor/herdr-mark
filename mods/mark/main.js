import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, Textarea, TextareaState } from "gpui-base";
import { appHome, closeOverlay, exec, openOverlay, panes, props, run, settings, spaces, terminals, theme } from "herdr";
import { markdownView } from "./markdown-view.js";
import { addGroup, groupNamed, id, insert, move, read, remove, removeGroup, saveMarkdown } from "./store.js";

const icon = "mods/mark/bookmark.svg";
const all = "all";
const ungrouped = "ungrouped";
const excerptHeight = 148;
const preview = (text, length) => {
  if (text.length <= length) return text;
  const points = Array.from(text);
  return points.length <= length ? text : points.slice(0, length).join("") + "…";
};
const whenSaved = (timestamp) => {
  const date = new Date(timestamp);
  const pad = (part) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

function button(key, label, action, kind = "plain") {
  const t = theme();
  return h_flex().id(key).h(29).min_w(0).px(8).gap(5).items_center().rounded(6)
    .cursor_pointer().text_size(12)
    .bg(kind === "primary" ? t.solid : kind === "selected" ? t.selected : "#00000000")
    .text_color(kind === "primary" ? t.solid_foreground : kind === "danger" ? t.ansi1 : t.foreground)
    .hover((style) => kind === "primary" ? style.opacity(0.88) : style.bg(t.hover))
    .on_click(action).child(div().min_w(0).truncate().child(label));
}

function overlay(mode, data, width, height, at) {
  return openOverlay({ mod: "mark", kind: at ? "popup" : "dialog", width, height, at, props: { ...data, mode } });
}

function visit(item, space) {
  const tab = spaces().find(({ id }) => id === space)?.tabs.find(({ id }) => id === item.tab);
  if (!tab) return;
  run("tab.select", { id: tab.id });
  const pane = panes().find(({ terminal, tab }) => terminal === item.terminal && tab === item.tab);
  if (!pane) return;
  run("pane.focus", { pane: pane.pane });

  // A row is meaningful only while the original selection still exists.
  const selection = terminals().find(({ address }) => address === item.terminal)?.selection;
  if (!selection || JSON.stringify(selection) !== item.selection) return;
  const scroll = panes().find(({ pane: paneId }) => paneId === pane.pane)?.scroll;
  if (!scroll) return;
  const row = Math.min(selection.start.row, selection.end.row);
  if (row < scroll.offset || row >= scroll.offset + scroll.len) {
    run("terminal.scroll", { terminal: item.terminal, lines: row - scroll.offset });
  }
}

export default class Mark extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.filters = new Map();
    this.expanded = new Set();
    this.longExcerpts = new Set();
    this.markdownChecked = new Set();
    this.markdownQueue = new Map();
    this.recentDeletion = null;
    this.itemMenu = null;
    this.error = "";
    if (p?.mode === "note") {
      this.input = TextareaState.new({ placeholder: "写下备注…", rows: 3 });
    } else if (p?.mode === "create") {
      this.input = InputState.new({ placeholder: "分组名称" });
      this.input.on("submit", (_event, cx) => this.create(p, cx));
    } else if (p?.mode === "saved") {
      cx.timer.after(4800, () => this.dismiss(p));
    }
    if (this.input) {
      this.input.focus();
      cx.timer.after(100, () => this.input.focus());
    }
  }

  close() {
    this.input?.release();
  }

  dismiss(p) {
    closeOverlay(p.overlay);
  }

  save(p, note = "") {
    const item = { ...p.source, id: id(), savedAt: Date.now(), text: p.text, note, group: null };
    insert(p.space, item);
    this.dismiss(p);
    overlay("saved", { space: p.space, itemId: item.id, at: p.at }, 182, 34, p.at);
  }

  openNote(p) {
    this.dismiss(p);
    overlay("note", { space: p.space, source: p.source, text: p.text, at: p.at }, 330, 228, p.at);
  }

  create(p, cx) {
    const name = this.input.value().trim();
    if (!name || name === "全部" || name === "未分组" || groupNamed(read(p.space), name)) {
      this.error = !name ? "请输入分组名称" : "这个分组名称已存在";
      cx.notify();
      return;
    }
    addGroup(p.space, { id: id(), name }, p.itemId);
    this.dismiss(p);
  }

  deleteItem(space, item, cx) {
    remove(space, item.id);
    this.expanded.delete(item.id);
    this.longExcerpts.delete(item.id);
    const deletion = { space, item };
    this.recentDeletion = deletion;
    cx.notify();
    cx.timer.after(5500, (cx) => {
      if (this.recentDeletion === deletion) {
        this.recentDeletion = null;
        cx.notify();
      }
    });
  }

  undoDeletion(cx) {
    const { space, item } = this.recentDeletion;
    insert(space, item);
    this.recentDeletion = null;
    cx.notify();
  }

  renderOverlay(p) {
    const t = theme();
    const close = () => this.dismiss(p);
    const chooseGroup = (group) => { move(p.space, p.itemId, group); close(); };
    const frame = v_flex().size_full().min_h(0).bg(t.popover).text_color(t.foreground);
    if (p.mode === "actions" || p.mode === "saved") {
      const bar = h_flex().size_full().px(4).gap(2).items_center().bg(t.popover);
      if (p.mode === "actions") {
        const action = (id, label, click) => button(id, label, click)
          .h(26).flex_1().px(0).justify_center().rounded(4);
        return bar
          .child(action("save", "保存", () => this.save(p)))
          .child(div().w(1).h(13).flex_none().bg(t.border))
          .child(action("note", "备注", () => this.openNote(p)));
      }
      return bar.child(div().pl(5).pr(3).text_size(12).text_color(t.done).child("已保存"))
        .child(button("move", "移到…", () => {
          close();
          this.openMove(p.space, p.itemId, p.at);
        }).h(26))
        .child(button("undo", "撤销", () => { remove(p.space, p.itemId); close(); }).h(26));
    }
    if (p.mode === "move") {
      const board = read(p.space);
      const current = board.items.find((item) => item.id === p.itemId)?.group ?? null;
      const groups = [...board.groups].sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0));
      return frame.p(6).gap(2)
        .child(v_flex().id("group-destinations").flex_1().min_h(0).overflow_y_scrollbar()
          .child(button("move-ungrouped", "未分组", () => chooseGroup(null), current === null ? "selected" : "plain"))
          .children(groups.map((group) => button(group.id, group.name, () => chooseGroup(group.id), current === group.id ? "selected" : "plain"))))
        .child(button("new-group", "新建分组…", () => {
          close();
          overlay("create", { space: p.space, itemId: p.itemId }, 330, 160);
        }));
    }
    const title = (label) => div().font_semibold().text_size(15).child(label);
    const footer = (label, action, kind = "primary") => h_flex().justify_end().gap(6)
      .child(button("cancel", "取消", close)).child(button("confirm", label, action, kind));

    if (p.mode === "note") {
      return frame.p(12).gap(9)
        .child(title("收藏并备注"))
        .child(div().w_full().truncate().text_size(12).text_color(t.muted).child(preview(p.text.replace(/\s+/g, " "), 90)))
        .child(Textarea.new(this.input).h(100).w_full().px(8).py(6).rounded(6).border_1().border_color(t.input)
          .bg(t.background).text_size(13).text_color(t.foreground))
        .child(footer("保存", () => this.save(p, this.input.value().trim())));
    }
    if (p.mode === "create") {
      return frame.p(14).gap(7)
        .child(title("新建分组"))
        .child(Input.new(this.input).h(33).px(8).rounded(6).border_1().border_color(t.input)
          .bg(t.background).text_size(13).text_color(t.foreground))
        .child(div().h(16).text_size(11).text_color(t.ansi1).child(this.error))
        .child(footer("创建", (_event, cx) => this.create(p, cx)));
    }
    const board = read(p.space);
    const group = board.groups.find(({ id }) => id === p.group);
    const count = board.items.filter((item) => item.group === p.group).length;
    return frame.p(14).gap(12).child(title("删除分组"))
      .child(div().w_full().text_size(13).text_color(t.muted)
        .child(count ? `「${group?.name}」中的 ${count} 条 Mark 将移到「未分组」。` : `删除「${group?.name}」？`))
      .child(footer("删除分组", () => { removeGroup(p.space, p.group); close(); }, "danger"));
  }

  openMove(space, itemId, at) {
    overlay("move", { space, itemId }, 205, Math.min(270, 76 + read(space).groups.length * 29), at);
  }

  queueMarkdown(space, item, cx) {
    if (item.markdown || this.markdownChecked.has(item.id) || !item.terminal || item.terminal.includes("/")) return;
    const codex = item.codex ?? (item.title === "Codex" || panes().some((pane) => pane.terminal === item.terminal && pane.program?.key === "codex"));
    if (!codex) return;
    this.markdownChecked.add(item.id);
    const queued = this.markdownQueue.get(space) ?? [];
    queued.push(item.id);
    this.markdownQueue.set(space, queued);
    if (this.markdownPending) return;
    this.markdownPending = true;
    cx.timer.after(400, (cx) => this.recoverMarkdown(cx));
  }

  recoverMarkdown(cx) {
    cx.spawn(async (cx) => {
      try {
        for (const [space, ids] of this.markdownQueue) {
          this.markdownQueue.delete(space);
          let pending = ids;
          for (let attempt = 0; attempt < 2 && pending.length; attempt++) {
            const result = await exec("python3", ["-I", `${appHome()}/mods/mark/codex-markdown.py`, appHome(), space, ...pending], { timeout: 8000 }).catch(() => null);
            if (result?.code !== 0) break;
            const { checked, markdown } = JSON.parse(result.stdout);
            saveMarkdown(space, markdown);
            pending = pending.filter((id) => !checked.includes(id));
            if (pending.length && attempt === 0) await cx.sleep(350);
          }
        }
      } finally {
        this.markdownPending = false;
      }
    });
  }

  card(space, item, t) {
    const expanded = this.expanded.has(item.id);
    const isLong = this.longExcerpts.has(item.id);
    const excerpt = v_flex().id(`${item.id}-excerpt-size`).w_full().min_w(0).flex_none()
      .on_size_change(({ height }, cx) => {
        this.queueMarkdown(space.id, item, cx);
        const needsExpansion = height > excerptHeight * (settings().zoom || 1) + 1;
        if (needsExpansion === this.longExcerpts.has(item.id)) return;
        if (needsExpansion) this.longExcerpts.add(item.id);
        else this.longExcerpts.delete(item.id);
        cx.notify();
      })
      .child(markdownView(`${item.id}-markdown`, item.markdown ?? item.text, t));
    const tabExists = space.tabs.some(({ id }) => id === item.tab);
    return v_flex().id(item.id).w_full().min_w(0).flex_none().p(10).gap(7).rounded(8).bg(t.background).border_1().border_color(t.border)
      .child(h_flex().w_full().min_w(0).items_start().gap(4)
        .child(v_flex().flex_1().min_w(0)
          .when(!expanded, (el) => el.max_h(excerptHeight).overflow_hidden())
          .child(excerpt))
        .child(button(`${item.id}-menu`, "⋯", (_e, cx) => {
          this.itemMenu = this.itemMenu === item.id ? null : item.id;
          cx.notify();
        }).flex_none().tooltip("更多操作")))
      .when(this.itemMenu === item.id, (el) => el.child(h_flex().justify_end().gap(4)
        .child(button(`${item.id}-copy`, "复制原文", (_e, cx) => {
          cx.write_to_clipboard(item.markdown ?? item.text);
          this.itemMenu = null;
          cx.notify();
        }))
        .child(button(`${item.id}-move`, "移到…", (_e, cx) => {
          this.itemMenu = null;
          cx.notify();
          this.openMove(space.id, item.id, "pointer");
        }))
        .child(button(`${item.id}-delete`, "删除", (_e, cx) => {
          this.itemMenu = null;
          this.deleteItem(space.id, item, cx);
        }, "danger"))))
      .when(isLong, (el) => el.child(h_flex().child(button(`${item.id}-expand`, expanded ? "收起" : "展开", (_e, cx) => {
        if (expanded) this.expanded.delete(item.id);
        else this.expanded.add(item.id);
        cx.notify();
      }))))
      .when(item.note, (el) => el.child(div().w_full().pl(8).border_l(2).border_color(t.accent).whitespace_normal()
        .text_size(12).text_color(t.muted).child(item.note)))
      .child(h_flex().w_full().min_w(0).gap(7).items_center()
        .child(div().flex_none().text_size(10.5).text_color(t.dim).child(whenSaved(item.savedAt)))
        .child(div().id(`${item.id}-source`).flex_1().min_w(0).truncate().text_size(11)
          .text_color(tabExists ? t.accent : t.dim).tooltip(tabExists ? item.title : `${item.title}（来源会话已关闭）`)
          .when(tabExists, (el) => el.cursor_pointer().on_click(() => visit(item, space.id))).child(item.title)));
  }

  renderPanel() {
    const t = theme();
    const space = spaces().find((space) => space.active);
    const root = v_flex().size_full().min_h(0).min_w(0).rounded(10).overflow_hidden()
      .bg(t.surface).border_1().border_color(t.border).text_color(t.foreground);
    if (!space) return root.child(div().p(14).child("打开 workspace 后查看收藏"));
    const board = read(space.id);
    const chosen = this.filters.get(space.id);
    const group = board.groups.find(({ id }) => id === chosen);
    const filter = group?.id ?? (chosen === ungrouped ? ungrouped : all);
    const items = board.items.filter((item) => filter === all || item.group === (filter === ungrouped ? null : filter))
      .sort((a, b) => b.savedAt - a.savedAt);
    const ungroupedCount = board.items.filter((item) => item.group === null).length;
    const deletion = this.recentDeletion?.space === space.id ? this.recentDeletion : null;
    const chip = (key, label, count) => button(`filter-${key}`, `${label} ${count}`, (_e, cx) => {
      this.filters.set(space.id, key);
      cx.notify();
    }, key === filter ? "selected" : "plain").max_w(170).flex_none().tooltip(label);

    return root
      .child(h_flex().h(42).flex_none().px(11).gap(7).items_center().border_b(1).border_color(t.border)
        .child(svg(icon).size(15).text_color(t.accent))
        .child(div().font_semibold().text_size(14).child("Mark"))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(space.name))
        .when(group, (el) => el.child(button("delete-group", "删除分组", () => overlay("delete-group", { space: space.id, group: group.id }, 340, 160))))
        .child(button("create-group", "＋ 分组", () => overlay("create", { space: space.id }, 330, 160))))
      .child(h_flex().id("mark-filters").w_full().h(41).min_w(0).flex_none().overflow_x_scrollbar().px(8).py(5).gap(3)
        .child(chip(all, "全部", board.items.length)).child(chip(ungrouped, "未分组", ungroupedCount))
        .children(board.groups.map((group) => chip(group.id, group.name, board.items.filter((item) => item.group === group.id).length))))
      .when(deletion, (el) => el.child(h_flex().px(10).py(3).gap(6).items_center().bg(t.raised)
        .child(div().flex_1().text_size(12).child("已删除"))
        .child(button("undo-deletion", "撤销", (_e, cx) => this.undoDeletion(cx)))))
      .child(v_flex().id(`mark-list-${space.id}-${filter}`).flex_1().min_h(0).min_w(0).px(8).pb(8).gap(7).overflow_y_scrollbar()
        .when(!items.length, (el) => el.child(div().px(5).py(11).text_size(12).text_color(t.muted)
          .child(filter === all ? "在 Agent 会话中选中文字即可收藏。" : "这个分组还没有收藏。")))
        .children(items.map((item) => this.card(space, item, t))));
  }

  render() {
    const p = props() ?? {};
    return p.mode ? this.renderOverlay(p) : this.renderPanel();
  }
}
