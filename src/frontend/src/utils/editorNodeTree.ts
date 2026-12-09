import type { EditorNode } from "../types/markdownEditor";

// ---------------------------------------------------------------------------
// Editor tree helpers
//
// Shared between the markdown editor hook (which mutates the session) and the
// editor view / file tree (which need the same id + hierarchy rules for
// creation, selection and rename bookkeeping).
// ---------------------------------------------------------------------------

export type CreateKind = "folder" | "file";

/** Slugify a name into a safe id segment (no @ or whitespace) */
export function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-_]/g, "");
}

/**
 * Path-based id for a node created under `parentId`.
 * Root nodes (null parent) are curations and use the slug alone.
 */
export function nodeIdFor(parentId: string | null, name: string): string {
  return parentId ? `${parentId}@${name}` : slugify(name);
}

/** Determine the expected nodeType for a direct child of a given parent nodeType */
export function childNodeType(
  parentNodeType: EditorNode["nodeType"],
  childType: CreateKind,
): EditorNode["nodeType"] | null {
  switch (parentNodeType) {
    case "curation":
      return childType === "folder" ? "swarm" : null;
    case "swarm":
      return childType === "folder" ? "location" : null;
    case "location":
      return childType === "folder" ? "lawEntity" : null;
    case "lawEntity":
      return childType === "file" ? "interpEntity" : null;
    default:
      return null;
  }
}

/**
 * Whether a direct child of the given type can exist under `parentNodeType`.
 * A null parent means the tree root, which only accepts curations.
 */
export function canCreate(
  parentNodeType: EditorNode["nodeType"] | null,
  kind: CreateKind,
): boolean {
  if (parentNodeType === null) return kind === "folder";
  return childNodeType(parentNodeType, kind) !== null;
}

/** The only child kind a node accepts, or null when it is a leaf. */
export function createKindFor(
  parentNodeType: EditorNode["nodeType"] | null,
): CreateKind | null {
  if (parentNodeType === null) return "folder";
  if (childNodeType(parentNodeType, "folder")) return "folder";
  if (childNodeType(parentNodeType, "file")) return "file";
  return null;
}

export interface CreationTarget {
  parentId: string | null;
  parentNodeType: EditorNode["nodeType"] | null;
}

/**
 * Resolve where a new node lands for the current tree selection: inside the
 * selected folder, as a sibling of the selected file, or at the root.
 */
export function creationTarget(
  nodes: Map<string, EditorNode>,
  selectedId: string | null,
): CreationTarget {
  const selected = selectedId ? nodes.get(selectedId) : undefined;
  if (!selected) return { parentId: null, parentNodeType: null };
  if (selected.type === "folder") {
    return { parentId: selected.id, parentNodeType: selected.nodeType };
  }
  const parent = selected.parentId ? nodes.get(selected.parentId) : undefined;
  return {
    parentId: parent?.id ?? null,
    parentNodeType: parent?.nodeType ?? null,
  };
}

/** Remap an id when its own or an ancestor's path-based id changes. */
export function remapNodeId(id: string, oldId: string, newId: string): string {
  if (id === oldId) return newId;
  if (id.startsWith(`${oldId}@`)) return `${newId}${id.slice(oldId.length)}`;
  return id;
}
