"""Recover the Markdown corresponding to a Mark's copied Codex text."""

import json
import os
import re
import sys
from pathlib import Path

FENCE = re.compile(r"^ {0,3}(`{3,}|~{3,})([^\n]*)$")
PREFIX = re.compile(r"^\s*(?:(?:[-+*•]|\d+[.)]|#{1,6}|>)\s+)+")
INLINE = re.compile(
    r"\`+[^\`]+\`+|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|"
    r"(?<!\w)\*[^*]+\*(?!\w)|(?<!\w)_[^_]+_(?!\w)"
)
LINK = re.compile(r"!?\[([^\]]+)\]\([^\n)]*\)")


def inline_content(match):
    token = match[0]
    if token.startswith("`"):
        return token.strip("`")
    delimiter = token[:2] if token[:2] in ("**", "__", "~~") else token[:1]
    return token[len(delimiter):-len(delimiter)]


def visible(line):
    """Compare displayed text, allowing for terminal wrapping and list markers."""
    line = PREFIX.sub("", line)
    line = LINK.sub(r"\1", line)
    line = INLINE.sub(inline_content, line)
    return "".join(line.split())


def rendered_lines(text):
    opening = None
    result = []
    for index, line in enumerate(text.splitlines()):
        fence = FENCE.match(line)
        if opening:
            if fence and fence[1][0] == opening[0] and len(fence[1]) >= opening[1] and not fence[2].strip():
                opening = None
            else:
                result.append(("".join(line.split()), index, opening))
        elif fence:
            opening = (fence[1][0], len(fence[1]), line)
        else:
            result.append((visible(line), index, None))
    return result


def selections(text, targets):
    rows = [(line, index, fence) for line, index, fence in rendered_lines(text) if line]
    full = "".join(line for line, _, _ in rows)
    wanted = {target for target in targets if target in full}
    if not wanted:
        return
    source = text.splitlines()
    for target in wanted:
        if target == full:
            yield target, text
            continue
        # Prefer complete source lines. Rewrapping in the terminal does not
        # change their concatenated visible text.
        offset = 0
        starts = {}
        ends = {}
        for line, index, fence in rows:
            starts[offset] = (index, fence)
            offset += len(line)
            ends[offset] = (index, fence)
        matches = set()
        start = full.find(target)
        while start != -1:
            end = start + len(target)
            if start in starts and end in ends:
                first, first_fence = starts[start]
                last, last_fence = ends[end]
                snippet = source[first:last + 1]
                if first_fence:
                    snippet.insert(0, first_fence[2])
                if last_fence:
                    snippet.append(last_fence[0] * last_fence[1])
                matches.add("\n".join(snippet))
            start = full.find(target, start + 1)
        if not matches:
            # A short inline selection can be an entire formatted phrase
            # even when it does not include the rest of the source line.
            for _, index, fence in rows:
                if not fence:
                    matches.update(match[0] for match in INLINE.finditer(source[index])
                                   if visible(match[0]) == target)
        for match in matches:
            yield target, match


def replies(path):
    try:
        with path.open(encoding="utf-8") as stream:
            for line in stream:
                try:
                    event = json.loads(line)
                except ValueError:
                    continue
                payload = event.get("payload") or {}
                if event.get("type") == "response_item" and payload.get("role") == "assistant":
                    text = "".join(part.get("text", "") for part in payload.get("content", [])
                                   if part.get("type") == "output_text")
                    if text:
                        yield text
    except (OSError, UnicodeError):
        return


def recover(root, items):
    requested = {}
    for item in items:
        target = "".join(line for line, _, _ in rendered_lines(item["text"]))
        if len(target) >= 6:
            requested[item["id"]] = target
    if not requested:
        return {}

    candidates = {}
    for directory in ("sessions", "archived_sessions"):
        for path in (root / directory).rglob("rollout-*.jsonl"):
            try:
                candidates[path] = path.stat()
            except OSError:
                continue
    targets = set(requested.values())
    matches = {target: set() for target in targets}
    budget = 48 * 1024 * 1024
    for path in sorted(candidates, key=lambda path: candidates[path].st_mtime, reverse=True)[:30]:
        size = candidates[path].st_size
        if size > budget:
            continue
        budget -= size
        for text in replies(path):
            for target, source in selections(text, targets):
                matches[target].add(source)

    return {item_id: next(iter(matches[target])) for item_id, target in requested.items()
            if len(matches[target]) == 1}


def main():
    app_home, space, *ids = sys.argv[1:]
    state = json.loads((Path(app_home) / "shared.json").read_text(encoding="utf-8"))
    items = (state.get(f"mark.workspace.{space}") or {}).get("items", [])
    selected = [item for item in items if item["id"] in ids]
    root = Path(os.environ.get("CODEX_HOME") or (Path.home() / ".codex"))
    print(json.dumps({"checked": [item["id"] for item in selected], "markdown": recover(root, selected)},
                     ensure_ascii=False))


if __name__ == "__main__":
    main()
