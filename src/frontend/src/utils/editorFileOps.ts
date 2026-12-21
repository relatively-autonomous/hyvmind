import type { EditorNode } from "../types/markdownEditor";
import { nodeIdFor } from "./editorNodeTree";

// ---------------------------------------------------------------------------
// File-tree copy / move operations
//
// Only markdown files (leaf nodes with type "file") are moved or copied.
// Node ids are preserved when moving; copies receive fresh unique ids.
// ---------------------------------------------------------------------------

export interface FileMoveRecord {
  nodeId: string;
  oldParentId: string | null;
  newParentId: string | null;
  oldName: string;
  newName: string;
}

export interface CopyFilesResult {
  nodes: Map<string, EditorNode>;
  newIds: string[];
  createdNodes: EditorNode[];
}

export interface MoveFilesResult {
  nodes: Map<string, EditorNode>;
  movedIds: string[];
  moves: FileMoveRecord[];
}

function splitExtension(name: string): { base: string; ext: string } {
  const dot = name.lastIndexOf(".");
  if (dot > 0) return { base: name.slice(0, dot), ext: name.slice(dot) };
  return { base: name, ext: "" };
}

function uniqueName(usedNames: Set<string>, desiredName: string): string {
  const normalized = desiredName.trim().toLowerCase();
  if (!usedNames.has(normalized)) return desiredName;
  const { base, ext } = splitExtension(desiredName);
  let counter = 2;
  while (true) {
    const candidate = `${base} (${counter})${ext}`;
    if (!usedNames.has(candidate.trim().toLowerCase())) return candidate;
    counter += 1;
  }
}

function uniqueNodeId(
  nodes: Map<string, EditorNode>,
  reserved: Set<string>,
  parentId: string,
  name: string,
): string {
  const preferred = nodeIdFor(parentId, name);
  if (!nodes.has(preferred) && !reserved.has(preferred)) {
    reserved.add(preferred);
    return preferred;
  }
  let id = `copy-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  while (nodes.has(id) || reserved.has(id)) {
    id = `copy-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
  reserved.add(id);
  return id;
}

function siblingNameSet(
  nodes: Map<string, EditorNode>,
  folder: EditorNode,
): Set<string> {
  const names = new Set<string>();
  for (const childId of folder.children) {
    const child = nodes.get(childId);
    if (child) names.add(child.name.trim().toLowerCase());
  }
  return names;
}

function dedupeFileIds(
  nodes: Map<string, EditorNode>,
  fileIds: string[],
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of fileIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const node = nodes.get(id);
    if (node?.type === "file") result.push(id);
  }
  return result;
}

export function copyFilesToFolderNodes(
  nodes: Map<string, EditorNode>,
  fileIds: string[],
  targetFolderId: string,
  now = Date.now(),
): CopyFilesResult {
  const target = nodes.get(targetFolderId);
  if (!target || target.type !== "folder") {
    return { nodes, newIds: [], createdNodes: [] };
  }

  const ids = dedupeFileIds(nodes, fileIds);
  if (ids.length === 0) {
    return { nodes, newIds: [], createdNodes: [] };
  }

  const next = new Map(nodes);
  const targetChildren = [...target.children];
  const usedNames = siblingNameSet(nodes, target);
  const reserved = new Set(next.keys());
  const newIds: string[] = [];
  const createdNodes: EditorNode[] = [];

  for (const fileId of ids) {
    const source = nodes.get(fileId);
    if (!source) continue;
    const name = uniqueName(usedNames, source.name);
    usedNames.add(name.trim().toLowerCase());
    const id = uniqueNodeId(next, reserved, targetFolderId, name);
    const copy: EditorNode = {
      ...source,
      id,
      name,
      parentId: targetFolderId,
      children: [],
      frontmatter: { ...source.frontmatter },
      inheritedAttributes: { ...source.inheritedAttributes },
      inheritedSources: source.inheritedSources.map((sourceRef) => ({
        ...sourceRef,
      })),
      createdAt: now,
      updatedAt: now,
    };
    next.set(id, copy);
    targetChildren.push(id);
    newIds.push(id);
    createdNodes.push(copy);
  }

  if (newIds.length > 0) {
    next.set(targetFolderId, {
      ...target,
      children: targetChildren,
      updatedAt: now,
    });
  }

  return { nodes: next, newIds, createdNodes };
}

export function moveFilesToFolderNodes(
  nodes: Map<string, EditorNode>,
  fileIds: string[],
  targetFolderId: string,
  now = Date.now(),
): MoveFilesResult {
  const target = nodes.get(targetFolderId);
  if (!target || target.type !== "folder") {
    return { nodes, movedIds: [], moves: [] };
  }

  const ids = dedupeFileIds(nodes, fileIds);
  if (ids.length === 0) {
    return { nodes, movedIds: [], moves: [] };
  }

  const next = new Map(nodes);
  const targetChildren = [...target.children];
  const usedNames = siblingNameSet(nodes, target);
  const movedIds: string[] = [];
  const moves: FileMoveRecord[] = [];
  const affectedOldParents = new Set<string>();

  for (const fileId of ids) {
    const source = next.get(fileId);
    if (!source) continue;
    if (source.parentId === targetFolderId) continue;
    const newName = uniqueName(usedNames, source.name);
    usedNames.add(newName.trim().toLowerCase());
    const oldParentId = source.parentId;
    if (oldParentId) affectedOldParents.add(oldParentId);
    next.set(fileId, {
      ...source,
      parentId: targetFolderId,
      name: newName,
      updatedAt: now,
    });
    targetChildren.push(fileId);
    movedIds.push(fileId);
    moves.push({
      nodeId: fileId,
      oldParentId,
      newParentId: targetFolderId,
      oldName: source.name,
      newName,
    });
  }

  if (movedIds.length === 0) {
    return { nodes, movedIds: [], moves: [] };
  }

  for (const oldParentId of affectedOldParents) {
    const parent = next.get(oldParentId);
    if (!parent) continue;
    const movedFromParent = new Set(
      moves
        .filter((move) => move.oldParentId === oldParentId)
        .map((move) => move.nodeId),
    );
    next.set(oldParentId, {
      ...parent,
      children: parent.children.filter(
        (childId) => !movedFromParent.has(childId),
      ),
      updatedAt: now,
    });
  }

  const currentTarget = next.get(targetFolderId);
  if (currentTarget) {
    next.set(targetFolderId, {
      ...currentTarget,
      children: targetChildren,
      updatedAt: now,
    });
  }

  return { nodes: next, movedIds, moves };
}
