#!/usr/bin/env python3
"""Install Mark into an existing Herdr Over9k layout."""

import argparse
import json
import os
import platform
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent

TOOLBAR_EDITS = (
    ('import { agentTask } from "./agent-name.js";\n',
     'import { MarkSelection } from "./mark-selection.js";\n'),
    ('    this.pressed = null;\n',
     '    this.markSelection = new MarkSelection();\n'),
    ('      .on_mouse_up("left", () => { this.pressed = null; })\n',
     '      .when(hasMark, (el) => el.on_window_mouse_move((e, cx) => this.markSelection.move(e, cx))\n'
     '        .on_window_mouse_up("left", (e, cx) => this.markSelection.release(e, cx)))\n'),
    ('      .when(todosOn, el => el.child(panelButton("todos", "To-do", "mods/workspace-chrome/circle-check.svg")))\n',
     '      .when(hasMark, el => el.child(panelButton("mark", "Mark", "mods/mark/bookmark.svg")))\n'),
)
TOOLBAR_RENDER = '    return h_flex().size_full().min_w(0).px(10).pl(lightsPadding)'
MARK_VISIBILITY = '    const hasMark = Boolean(find(body, "mark"));\n'
MARK_PANEL = {"id": "mark", "type": "block", "content": {"mod": "mark"}}


def toolbar_source(source):
    for anchor, addition in TOOLBAR_EDITS:
        if addition not in source:
            if source.count(anchor) != 1:
                raise ValueError("Unsupported Over9k toolbar. Expected to find " + anchor.strip())
            source = source.replace(anchor, anchor + addition, 1)
    if MARK_VISIBILITY not in source:
        if source.count(TOOLBAR_RENDER) != 1:
            raise ValueError("Unsupported Over9k toolbar. The toolbar render anchor was not found.")
        source = source.replace(TOOLBAR_RENDER, MARK_VISIBILITY + TOOLBAR_RENDER, 1)
    return source


def layout_node(node, identifier):
    if node.get("id") == identifier:
        return node
    for child in node.get("children", []):
        found = layout_node(child, identifier)
        if found is not None:
            return found
    return None


def layout_source(source):
    layout = json.loads(source)
    panel = layout_node(layout, "panel-body")
    tabs = layout_node(layout, "tabs")
    if not panel or panel.get("type") != "stack" or (tabs or {}).get("content", {}).get("mod") != "over9k-tabs":
        raise ValueError("Expected an Over9k layout with its tab bar and right panel.")
    children = panel["children"]
    existing = next((child for child in children if child.get("id") == "mark"), None)
    if existing is not None:
        if existing.get("content", {}).get("mod") != "mark":
            raise ValueError("The Over9k panel already uses 'mark' for another mod.")
        return source
    index = next((i for i, child in enumerate(children) if child.get("id") == "todos"), None)
    if index is None:
        raise ValueError("The Over9k panel is missing its To-do tab.")
    children.insert(index + 1, MARK_PANEL)
    return json.dumps(layout, ensure_ascii=False, indent=2) + "\n"


def replace_file(path, data, mode):
    if path.is_file() and path.read_bytes() == data:
        return
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".mark-", delete=False) as temp:
        staged = Path(temp.name)
        try:
            temp.write(data)
            temp.close()
            staged.chmod(mode & 0o777)
            staged.replace(path)
        finally:
            staged.unlink(missing_ok=True)


def compile_pasteboard_helper(destination):
    if platform.system() != "Darwin":
        return
    clang = shutil.which("clang")
    with tempfile.TemporaryDirectory(prefix="herdr-mark-") as staging:
        binary = Path(staging) / "pasteboard-revision"
        if clang:
            result = subprocess.run([clang, "-O2", "-framework", "AppKit",
                                     str(destination / "pasteboard-revision.m"), "-o", str(binary)],
                                    capture_output=True, text=True)
            if result.returncode == 0:
                replace_file(destination / binary.name, binary.read_bytes(), 0o755)
                return
        print("macOS clipboard revision helper unavailable. Exact repeated selections may be missed.")


def install(app_home):
    tabs = app_home / "mods" / "over9k-tabs"
    toolbar = tabs / "main.js"
    layout = app_home / "layouts" / "over9k.json"
    if not toolbar.is_file() or not layout.is_file() or not (tabs / "agent-name.js").is_file():
        raise ValueError("Install the Herdr Over9k layout before installing Mark.")

    updated_toolbar = toolbar_source(toolbar.read_text(encoding="utf-8"))
    updated_layout = layout_source(layout.read_text(encoding="utf-8"))

    destination = app_home / "mods" / "mark"
    destination.mkdir(parents=True, exist_ok=True)
    for source in (ROOT / "mods" / "mark").iterdir():
        replace_file(destination / source.name, source.read_bytes(), source.stat().st_mode)
    compile_pasteboard_helper(destination)

    selector = ROOT / "integration" / "mark-selection.js"
    replace_file(tabs / selector.name, selector.read_bytes(), 0o644)
    replace_file(toolbar, updated_toolbar.encode(), toolbar.stat().st_mode)
    replace_file(layout, updated_layout.encode(), layout.stat().st_mode)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    default_home = os.environ.get("HERDR_APP_HOME") or (Path.home() / ".config" / "herdr-app")
    parser.add_argument("--app-home", type=Path, default=default_home)
    args = parser.parse_args()
    app_home = args.app_home.expanduser().resolve()
    try:
        install(app_home)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")
    print(f"Installed Mark into {app_home}. Open the Over9k layout to use it.")


if __name__ == "__main__":
    main()
