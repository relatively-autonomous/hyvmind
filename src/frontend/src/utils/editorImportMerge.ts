import type { EditorNode } from "../types/markdownEditor";

// ---------------------------------------------------------------------------
// Merge / replace helpers for importing a ZIP release root into the editor.
// Imported nodes use random ids, so merging must match children by name and
// keep existing ids (and therefore selection/expansion state) intact.
// ---------------------------------------------------------------------------

export function collectSubtreeIds(
  nodeId: string,
  nodes: Map<string, EditorNode>,
): string[] {
  const ids: string[] = [];
  const stack = [nodeId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (!nodes.has(id) || ids.includes(id)) continue;
    ids.push(id);
    const node = nodes.get(id);
    if (node) {
      for (const childId of node.children) stack.push(childId);
    }
  }
  return ids;
}

export function collectSubtreeNodes(
  nodeId: string,
  nodes: Map<string, EditorNode>,
): Map<string, EditorNode> {
  const result = new Map<string, EditorNode>();
  for (const id of collectSubtreeIds(nodeId, nodes)) {
    const node = nodes.get(id);
    if (node) result.set(id, node);
  }
  return result;
}

function createUniqueId(
  next: Map<string, EditorNode>,
  reserved: Set<string>,
): string {
  let id = `import-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  while (next.has(id) || reserved.has(id)) {
    id = `import-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
  reserved.add(id);
  return id;
}

function cloneImportedSubtree(
  importedId: string,
  importedNodes: Map<string, EditorNode>,
  next: Map<string, EditorNode>,
  reserved: Set<string>,
  parentId: string | null,
  now: number,
  preferredId?: string,
): string {
  const imported = importedNodes.get(importedId);
  if (!imported) return "";
  let id: string;
  if (preferredId && !next.has(preferredId) && !reserved.has(preferredId)) {
    reserved.add(preferredId);
    id = preferredId;
  } else {
    id = createUniqueId(next, reserved);
  }
  const childIds: string[] = [];
  for (const childId of imported.children) {
    if (!importedNodes.has(childId)) continue;
    const clonedChildId = cloneImportedSubtree(
      childId,
      importedNodes,
      next,
      reserved,
      id,
      now,
    );
    if (clonedChildId) childIds.push(clonedChildId);
  }
  next.set(id, {
    ...imported,
    id,
    parentId,
    children: childIds,
    updatedAt: now,
  });
  return id;
}

function mergeNode(
  existingId: string,
  importedId: string,
  importedNodes: Map<string, EditorNode>,
  next: Map<string, EditorNode>,
  reserved: Set<string>,
  now: number,
): void {
  const existing = next.get(existingId);
  const imported = importedNodes.get(importedId);
  if (!existing || !imported) return;

  const childrenByName = new Map<string, string>();
  for (const childId of existing.children) {
    const child = next.get(childId);
    if (child) childrenByName.set(child.name.trim().toLowerCase(), childId);
  }

  const newChildren = [...existing.children];

  for (const importedChildId of imported.children) {
    const importedChild = importedNodes.get(importedChildId);
    if (!importedChild) continue;
    const key = importedChild.name.trim().toLowerCase();
    const existingChildId = childrenByName.get(key);

    if (!existingChildId) {
      const newChildId = cloneImportedSubtree(
        importedChildId,
        importedNodes,
        next,
        reserved,
        existingId,
        now,
      );
      if (!newChildId) continue;
      newChildren.push(newChildId);
      childrenByName.set(key, newChildId);
      continue;
    }

    const existingChild = next.get(existingChildId);
    if (!existingChild) {
      const newChildId = cloneImportedSubtree(
        importedChildId,
        importedNodes,
        next,
        reserved,
        existingId,
        now,
      );
      if (!newChildId) continue;
      const idx = newChildren.indexOf(existingChildId);
      if (idx >= 0) newChildren[idx] = newChildId;
      else newChildren.push(newChildId);
      childrenByName.set(key, newChildId);
      continue;
    }

    if (existingChild.type === importedChild.type) {
      if (existingChild.type === "file") {
        next.set(existingChildId, {
          ...existingChild,
          content: importedChild.content,
          frontmatter: importedChild.frontmatter,
          inheritedAttributes: importedChild.inheritedAttributes,
          inheritedSources: importedChild.inheritedSources,
          nodeType: importedChild.nodeType,
          updatedAt: now,
        });
      } else {
        mergeNode(
          existingChildId,
          importedChildId,
          importedNodes,
          next,
          reserved,
          now,
        );
      }
    } else {
      // Same name but different kind (file vs folder): swap in the imported one.
      for (const id of collectSubtreeIds(existingChildId, next)) {
        next.delete(id);
      }
      const newChildId = cloneImportedSubtree(
        importedChildId,
        importedNodes,
        next,
        reserved,
        existingId,
        now,
      );
      if (!newChildId) continue;
      const idx = newChildren.indexOf(existingChildId);
      if (idx >= 0) newChildren[idx] = newChildId;
      else newChildren.push(newChildId);
      childrenByName.set(key, newChildId);
    }
  }

  const current = next.get(existingId);
  if (current) {
    next.set(existingId, {
      ...current,
      children: newChildren,
      updatedAt: now,
    });
  }
}

export function mergeRootSubtree(
  nodes: Map<string, EditorNode>,
  existingRootId: string,
  importedNodes: Map<string, EditorNode>,
  importedRootId: string,
  now = Date.now(),
): Map<string, EditorNode> {
  const next = new Map(nodes);
  if (!next.has(existingRootId) || !importedNodes.has(importedRootId)) {
    return next;
  }
  const reserved = new Set<string>(next.keys());
  mergeNode(existingRootId, importedRootId, importedNodes, next, reserved, now);
  return next;
}

export function replaceRootSubtree(
  nodes: Map<string, EditorNode>,
  rootIds: string[],
  existingRootId: string,
  importedNodes: Map<string, EditorNode>,
  importedRootId: string,
  now = Date.now(),
): { nodes: Map<string, EditorNode>; rootIds: string[] } {
  const next = new Map(nodes);
  const oldIds = collectSubtreeIds(existingRootId, next);
  for (const id of oldIds) next.delete(id);

  const reserved = new Set<string>(next.keys());
  const newRootId = cloneImportedSubtree(
    importedRootId,
    importedNodes,
    next,
    reserved,
    null,
    now,
    importedRootId,
  );

  if (!newRootId) {
    return {
      nodes: next,
      rootIds: rootIds.filter((id) => id !== existingRootId),
    };
  }

  const replacedRootIds = rootIds.map((id) =>
    id === existingRootId ? newRootId : id,
  );

  return { nodes: next, rootIds: replacedRootIds };
}
