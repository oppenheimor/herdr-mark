import { agents, appHome, exec, focused, openOverlay, panes, run, spaces, window } from "herdr";
import { agentTask, isCodex } from "./agent-name.js";

function sameFocus(start, current) {
  return start?.terminal === current?.terminal && start?.space === current?.space
    && start?.tab === current?.tab && start?.pane === current?.pane;
}

function agentSource(context) {
  if (!context?.terminal || !context.space || !context.tab) return null;
  const pane = panes().find(({ pane }) => pane === context.pane);
  const isAgentPane = pane?.terminal === context.terminal && (pane.program?.agent || pane.program?.key === "codex");
  const agent = agents().find(({ address }) => address === context.terminal)
    ?? (isAgentPane ? { ...pane, address: pane.terminal, pane_name: pane.name } : null);
  if (!agent) return null;
  const space = agent.space ?? context.space;
  const tabId = agent.tab ?? context.tab;
  const tab = spaces().find(({ id }) => id === space)?.tabs.find(({ id }) => id === tabId);
  if (!tab) return null;
  const title = agent.pane_name || agentTask(agent, pane?.cwd)
    || (tab.named ? tab.name : "") || agent.program?.name || "Agent";
  const codex = isCodex(agent);
  return {
    codex,
    source: { space, tab: tabId, terminal: context.terminal, title, codex,
      selection: context.selection ? JSON.stringify(context.selection) : null },
  };
}

function pasteboardRevision() {
  if (window()?.platform !== "macos") return Promise.resolve(null);
  // The host clipboard API exposes text only. macOS also reports a revision
  // when Codex copies the same text again.
  return exec(`${appHome()}/mods/mark/pasteboard-revision`, [], { timeout: 600 })
    .then(({ code, stdout }) => code === 0 && /^\d+$/.test(stdout.trim()) ? Number(stdout) : null, () => null);
}

function show(source, text, at) {
  openOverlay({ mod: "mark", kind: "popup", width: 100, height: 34, at,
    props: { mode: "actions", space: source.space, source, text, at } });
}

export class MarkSelection {
  move(event, cx) {
    if (event.pressed_button !== "left") {
      this.drag = null;
      return;
    }
    if (this.drag) return;
    this.releaseToken = null;
    const start = focused();
    const agent = agentSource(start);
    const codex = agent?.codex && !event.modifiers.shift;
    this.drag = {
      start,
      clipboard: codex ? cx.read_from_clipboard() : undefined,
      revision: codex ? pasteboardRevision() : null,
    };
  }

  release(event, cx) {
    const drag = this.drag;
    this.drag = null;
    const release = {};
    this.releaseToken = release;
    if (!drag && event.click_count < 2) {
      if (!focused()?.selection) this.lastNativeSelection = null;
      return;
    }

    const start = drag?.start ?? focused();
    const at = { x: event.position.x + 4, y: event.position.y + 9 };
    const current = () => {
      if (this.releaseToken !== release || window()?.active === false) return null;
      const context = focused();
      return sameFocus(start, context) ? agentSource(context) : null;
    };
    // The window observer can run before the terminal settles its selection.
    cx.timer.after(35, (cx) => {
      const agent = current();
      if (!agent) return;
      const { source } = agent;
      if (source.selection) {
        this.showNative(source, at, current, cx);
      } else if (agent.codex && drag?.revision && !event.modifiers.shift) {
        this.showCodex(source, at, current, drag, cx);
      }
    });
  }

  showNative(source, at, current, cx) {
    const key = JSON.stringify([source.terminal, source.selection]);
    if (key === this.lastNativeSelection) return;
    // Native selections are available as coordinates. Ghostty handles Unicode
    // and soft wrapping when it copies the range.
    run("terminal.copy");
    cx.timer.after(30, (cx) => {
      const agent = current();
      if (agent?.source.selection !== source.selection) return;
      const text = cx.read_from_clipboard();
      if (!text?.trim()) return;
      this.lastNativeSelection = key;
      show(source, text, at);
    });
  }

  showCodex(source, at, current, drag, cx) {
    // Codex owns this range and copies it to the host on mouse-up. It has no
    // Ghostty selection, and sending terminal.copy here would send a key to it.
    this.lastNativeSelection = null;
    cx.spawn(async (cx) => {
      for (const delay of [0, 45, 75, 120, 180]) {
        if (delay) await cx.sleep(delay);
        const agent = current();
        if (!agent?.codex || agent.source.selection) return;
        const text = cx.read_from_clipboard();
        if (!text?.trim()) continue;
        if (text === drag.clipboard) {
          const before = await drag.revision;
          if (before === null) continue;
          const after = await pasteboardRevision();
          if (after === null || after === before || cx.read_from_clipboard() !== text) continue;
        }
        const settled = current();
        if (!settled?.codex || settled.source.selection) return;
        show(source, text, at);
        return;
      }
    });
  }
}
