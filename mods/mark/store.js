import { shared, setShared } from "herdr";

const key = (space) => `mark.workspace.${space}`;

export function read(space) {
  return shared(key(space)) ?? { items: [], groups: [] };
}

function update(space, change) {
  const current = read(space);
  const next = change(current);
  if (next !== current) setShared(key(space), next);
}

export function insert(space, item) {
  update(space, (board) => {
    if (board.items.some(({ id }) => id === item.id)) return board;
    const group = board.groups.some(({ id }) => id === item.group) ? item.group : null;
    return { ...board, items: [...board.items, { ...item, group }] };
  });
}

export function saveMarkdown(space, recovered) {
  update(space, (board) => {
    let changed = false;
    const items = board.items.map((item) => {
      const markdown = recovered[item.id];
      if (item.markdown || !markdown || markdown === item.text) return item;
      changed = true;
      return { ...item, markdown };
    });
    return changed ? { ...board, items } : board;
  });
}

export function remove(space, id) {
  update(space, (board) => ({ ...board, items: board.items.filter((item) => item.id !== id) }));
}

export function move(space, itemId, groupId) {
  update(space, (board) => {
    if (groupId !== null && !board.groups.some(({ id }) => id === groupId)) return board;
    return {
      groups: board.groups.map((group) => group.id === groupId ? { ...group, lastUsedAt: Date.now() } : group),
      items: board.items.map((item) => item.id === itemId ? { ...item, group: groupId } : item),
    };
  });
}

export function groupNamed(board, name) {
  return board.groups.find((group) => group.name.toLowerCase() === name.toLowerCase());
}

export function addGroup(space, group, itemId) {
  update(space, (board) => {
    if (groupNamed(board, group.name)) return board;
    return {
      groups: [...board.groups, itemId ? { ...group, lastUsedAt: Date.now() } : group],
      items: board.items.map((item) => item.id === itemId ? { ...item, group: group.id } : item),
    };
  });
}

export function removeGroup(space, groupId) {
  update(space, (board) => ({
    groups: board.groups.filter(({ id }) => id !== groupId),
    items: board.items.map((item) => item.group === groupId ? { ...item, group: null } : item),
  }));
}

export function id() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
