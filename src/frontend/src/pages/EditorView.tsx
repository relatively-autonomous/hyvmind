import {
  CheckAvailableDialog,
  type ReleaseCheckOption,
} from "@/components/markdown-editor/CheckAvailableDialog";
import { DeleteConfirmDialog } from "@/components/markdown-editor/DeleteConfirmDialog";
import {
  FileTree,
  type PendingCreateState,
} from "@/components/markdown-editor/FileTree";
import { FrontmatterEditor } from "@/components/markdown-editor/FrontmatterEditor";
import { GettingStarted } from "@/components/markdown-editor/GettingStarted";
import {
  ImportConflictDialog,
  type ImportConflictInfo,
} from "@/components/markdown-editor/ImportConflictDialog";
import { MarkdownEditor } from "@/components/markdown-editor/MarkdownEditor";
import { MarkdownPreview } from "@/components/markdown-editor/MarkdownPreview";
import { RELEASE_REPOS } from "@/config/releaseRepos";
import { useMarkdownEditor } from "@/hooks/useMarkdownEditor";
import type { EditorNode } from "@/types/markdownEditor";
import { collectSubtreeNodes } from "@/utils/editorImportMerge";
import { parseEditorZip } from "@/utils/editorZipImport";
import {
  type LatestRelease,
  downloadReleaseZip,
  fetchLatestRelease,
} from "@/utils/githubReleases";
import { useActor } from "@caffeineai/core-infrastructure";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { createActor } from "../backend";
import type { backendInterface } from "../backend";
import {
  canCreate,
  createKindFor,
  creationTarget,
  nodeIdFor,
  remapNodeId,
} from "../utils/editorNodeTree";
import { parseFrontmatter, stripFrontmatter } from "../utils/sourceGraphParser";

// ---------------------------------------------------------------------------
// Context menu state
// ---------------------------------------------------------------------------

interface ContextMenu {
  x: number;
  y: number;
  nodeId: string;
}

type ContextOption =
  | "new-child"
  | "add-attributes"
  | "add-sources"
  | "cut"
  | "copy"
  | "paste"
  | "rename"
  | "delete"
  | "convert-to-source-graph"
  | "download"
  | "push-to-obsidian";

const CONTEXT_OPTIONS: Record<string, ContextOption[]> = {
  curation: [
    "new-child",
    "paste",
    "convert-to-source-graph",
    "download",
    "push-to-obsidian",
    "add-attributes",
    "add-sources",
    "rename",
    "delete",
  ],
  swarm: [
    "new-child",
    "paste",
    "add-attributes",
    "add-sources",
    "rename",
    "delete",
  ],
  location: [
    "new-child",
    "paste",
    "add-attributes",
    "add-sources",
    "rename",
    "delete",
  ],
  lawEntity: [
    "new-child",
    "paste",
    "add-attributes",
    "add-sources",
    "rename",
    "delete",
  ],
  interpEntity: ["cut", "copy", "paste", "rename", "delete"],
};

const OPTION_LABELS: Record<ContextOption, string> = {
  "new-child": "New",
  "add-attributes": "Add Attributes",
  "add-sources": "Add Sources",
  cut: "Cut",
  copy: "Copy",
  paste: "Paste",
  rename: "Rename",
  delete: "Delete",
  "convert-to-source-graph": "Convert",
  download: "Download ZIP",
  "push-to-obsidian": "Push to Obsidian",
};

// ---------------------------------------------------------------------------
// Expanded-folders persistence
// ---------------------------------------------------------------------------

const EXPANDED_STORAGE_KEY = "hyvmind-editor-expanded";

function loadExpandedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(EXPANDED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === "string"));
  } catch {
    return new Set();
  }
}

// ---------------------------------------------------------------------------
// Obsidian import conversion
// ---------------------------------------------------------------------------

interface ObsidianFolder {
  name: string;
  content?: string;
  folders?: ObsidianFolder[];
}

function convertObsidianData(data: { folders: ObsidianFolder[] }): {
  nodes: Map<string, EditorNode>;
  rootIds: string[];
} {
  const nodes = new Map<string, EditorNode>();
  const rootIds: string[] = [];

  function processFolder(
    folder: ObsidianFolder,
    parentId: string | null,
    pathPrefix: string,
    depth = 0,
  ): void {
    const id = parentId ? `${pathPrefix}@${folder.name}` : folder.name;
    let nodeType: EditorNode["nodeType"];
    if (folder.content != null) {
      nodeType = "interpEntity";
    } else {
      switch (depth) {
        case 0:
          nodeType = "curation";
          break;
        case 1:
          nodeType = "swarm";
          break;
        case 2:
          nodeType = "location";
          break;
        case 3:
          nodeType = "lawEntity";
          break;
        default:
          nodeType = "lawEntity";
          break;
      }
    }
    const children: string[] = [];
    if (folder.folders) {
      for (const child of folder.folders) {
        const childId = `${id}@${child.name}`;
        children.push(childId);
        processFolder(child, id, id, depth + 1);
      }
    }
    const node: EditorNode = {
      id,
      name: folder.name,
      type: nodeType === "interpEntity" ? "file" : "folder",
      nodeType,
      content: folder.content ? stripFrontmatter(folder.content) : "",
      parentId,
      children,
      frontmatter: folder.content ? parseFrontmatter(folder.content) : {},
      inheritedAttributes: {},
      inheritedSources: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    nodes.set(id, node);
    if (parentId === null) rootIds.push(id);
  }

  for (const folder of data.folders) {
    processFolder(folder, null, folder.name, 0);
  }
  return { nodes, rootIds };
}

// ---------------------------------------------------------------------------
// EditorNode → ObsidianFolder conversion (reverse of convertObsidianData)
// ---------------------------------------------------------------------------

interface FolderItem {
  name: string;
  content?: string;
  folders?: FolderItem[];
}

// Obsidian hides files whose extension it does not recognise, and vault
// filenames cannot contain path separators or Windows-reserved characters.
const OBSIDIAN_INVALID_NAME_CHARS = /[\\/:*?"<>|]/g;

function toObsidianFileName(name: string): string {
  const base =
    name.replace(OBSIDIAN_INVALID_NAME_CHARS, "-").trim() || "untitled";
  return base.toLowerCase().endsWith(".md") ? base : `${base}.md`;
}

function countVaultItems(item: FolderItem): { files: number; folders: number } {
  let files = 0;
  let folders = 0;
  if (item.content !== undefined) files += 1;
  else folders += 1;
  for (const child of item.folders ?? []) {
    const nested = countVaultItems(child);
    files += nested.files;
    folders += nested.folders;
  }
  return { files, folders };
}

function editorNodeToObsidianFolder(
  nodeId: string,
  nodes: Map<string, EditorNode>,
): FolderItem {
  const node = nodes.get(nodeId);
  if (!node) return { name: "unknown" };

  const children: FolderItem[] = [];
  for (const childId of node.children) {
    const child = nodes.get(childId);
    if (!child) continue;
    if (child.type === "folder") {
      children.push(editorNodeToObsidianFolder(childId, nodes));
    } else {
      const fm = child.frontmatter;
      const fmEntries = Object.entries(fm);
      const fmBlock =
        fmEntries.length > 0
          ? `---\n${fmEntries
              .map(([k, v]) =>
                typeof v === "string"
                  ? `${k}: ${v}`
                  : `${k}: ${JSON.stringify(v)}`,
              )
              .join("\n")}\n---\n`
          : "";
      children.push({
        name: toObsidianFileName(child.name),
        content: `${fmBlock}${child.content ?? ""}`,
      });
    }
  }
  return {
    name: node.name,
    folders: children,
  };
}

// ---------------------------------------------------------------------------
// Release import types
// ---------------------------------------------------------------------------

interface ImportedRoot {
  repo: string;
  releaseLabel: string;
  rootName: string;
  rootId: string;
  nodes: Map<string, EditorNode>;
}

interface PendingConflict extends ImportConflictInfo {
  root: ImportedRoot;
  existingRootId: string;
}

function findRootIdByName(
  rootIds: string[],
  nodes: Map<string, EditorNode>,
  name: string,
): string | undefined {
  const key = name.trim().toLowerCase();
  for (const id of rootIds) {
    const node = nodes.get(id);
    if (node && node.name.trim().toLowerCase() === key) return id;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// EditorView
// ---------------------------------------------------------------------------

export default function EditorView() {
  const {
    session,
    createCuration,
    createNode,
    updateFile,
    renameNode,
    deleteNode,
    setActiveFile,
    setViewMode,
    convertToSourceGraph,
    importRawNodes,
    mergeImportedRoot,
    replaceImportedRoot,
    copyFilesToFolder,
    moveFilesToFolder,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useMarkdownEditor();

  const rawActor = useActor(createActor as Parameters<typeof useActor>[0]);
  const backendActor = rawActor.actor as backendInterface | null;

  // Saving indicator
  const [isSaving, setIsSaving] = useState(false);
  const savingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Context menu
  const [contextMenu, setContextMenu] = useState<ContextMenu | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  // Rename node
  const [renameTarget, setRenameTarget] = useState<{
    id: string;
    currentName: string;
  } | null>(null);
  const [fileTreeCollapsed, setFileTreeCollapsed] = useState(false);

  // Tree navigation state
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(
    null,
  );
  const [clipboard, setClipboard] = useState<{
    mode: "copy" | "cut";
    ids: string[];
  } | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(loadExpandedIds);
  const [pendingCreate, setPendingCreate] = useState<PendingCreateState | null>(
    null,
  );

  // File input
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Check available (GitHub release import)
  const [releaseDialogOpen, setReleaseDialogOpen] = useState(false);
  const [releaseOptions, setReleaseOptions] = useState<ReleaseCheckOption[]>(
    [],
  );
  const [selectedReleaseRepos, setSelectedReleaseRepos] = useState<Set<string>>(
    new Set(),
  );
  const [releaseProgress, setReleaseProgress] = useState<{
    percent: number;
  } | null>(null);
  const [conflictQueue, setConflictQueue] = useState<PendingConflict[]>([]);
  const releaseCheckRequestRef = useRef(0);
  const importSummaryRef = useRef<string[]>([]);
  const importErrorsRef = useRef<string[]>([]);
  const sessionRef = useRef(session);
  sessionRef.current = session;

  // Persist expanded folders
  useEffect(() => {
    localStorage.setItem(
      EXPANDED_STORAGE_KEY,
      JSON.stringify([...expandedIds]),
    );
  }, [expandedIds]);

  // Drop tree state that points at nodes which no longer exist (delete, undo,
  // redo, graph imports). Selection clears; expansion just prunes.
  useEffect(() => {
    const nodes = session?.nodes;
    if (!nodes) return;
    setSelectedId((prev) => (prev && !nodes.has(prev) ? null : prev));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (nodes.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
    setSelectionAnchorId((prev) => (prev && !nodes.has(prev) ? null : prev));
    setExpandedIds((prev) => {
      const next = new Set<string>();
      for (const id of prev) {
        if (nodes.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [session?.nodes]);

  // Reveal the open file by expanding its ancestor chain. Runs only when the
  // open file changes, so collapsing a folder is not undone on the next render.
  const lastRevealedFileRef = useRef<string | null>(null);
  useEffect(() => {
    const activeId = session.activeFileId;
    if (!activeId) {
      lastRevealedFileRef.current = null;
      return;
    }
    if (lastRevealedFileRef.current === activeId) return;
    lastRevealedFileRef.current = activeId;

    const ancestors: string[] = [];
    let current = session.nodes.get(activeId);
    while (current?.parentId) {
      ancestors.push(current.parentId);
      current = session.nodes.get(current.parentId);
    }
    if (ancestors.length === 0) return;
    setExpandedIds((prev) => {
      const next = new Set(prev);
      for (const id of ancestors) next.add(id);
      return next;
    });
  }, [session.activeFileId, session.nodes]);

  // Keyboard shortcuts: Ctrl+E toggles edit/preview
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      if (e.key === "e") {
        e.preventDefault();
        setViewMode(
          (session?.viewMode ?? "edit") === "edit" ? "preview" : "edit",
        );
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [setViewMode, session?.viewMode]);

  // Close context menu on outside click
  useEffect(() => {
    if (!contextMenu) return;
    const handler = (e: MouseEvent) => {
      if (
        contextMenuRef.current &&
        !contextMenuRef.current.contains(e.target as Node)
      ) {
        setContextMenu(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [contextMenu]);

  // Cleanup saving timer
  useEffect(() => {
    return () => {
      if (savingTimerRef.current) clearTimeout(savingTimerRef.current);
    };
  }, []);

  // Auto-import Obsidian folder data from backend on mount
  useEffect(() => {
    if (!backendActor) return;
    void (async () => {
      try {
        const result = await backendActor.getNotesData();
        if (!result) return;
        const data = JSON.parse(result) as { folders: ObsidianFolder[] };
        if (!data.folders || data.folders.length === 0) return;
        const { nodes: nodeMap, rootIds } = convertObsidianData(data);
        importRawNodes(nodeMap, rootIds);
        await backendActor.storeNotesData("");
      } catch (err) {
        console.warn("Obsidian import failed:", err);
      }
    })();
  }, [backendActor, importRawNodes]);

  // Import nodes from hyvmind:import-nodes custom event (dispatched by SaveGraphDialog)
  useEffect(() => {
    const handler = (e: Event) => {
      const customEvent = e as CustomEvent<{
        nodes: Map<string, EditorNode>;
        rootIds: string[];
      }>;
      importRawNodes(customEvent.detail.nodes, customEvent.detail.rootIds);
    };
    window.addEventListener("hyvmind:import-nodes", handler);
    return () => window.removeEventListener("hyvmind:import-nodes", handler);
  }, [importRawNodes]);

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------

  const handleContextMenu = useCallback(
    (e: React.MouseEvent, nodeId: string) => {
      e.preventDefault();
      if (!selectedIds.has(nodeId)) {
        setSelectedIds(new Set([nodeId]));
        setSelectionAnchorId(nodeId);
      }
      setSelectedId(nodeId);
      setContextMenu({ x: e.clientX, y: e.clientY, nodeId });
    },
    [selectedIds],
  );

  const handleSelect = useCallback((id: string) => {
    setSelectedId(id);
    setSelectedIds(new Set([id]));
    setSelectionAnchorId(id);
  }, []);

  const handleSelectRange = useCallback((ids: string[], primaryId: string) => {
    setSelectedIds(new Set(ids));
    setSelectedId(primaryId);
    setSelectionAnchorId((prev) => prev ?? primaryId);
  }, []);

  const handleToggleExpand = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleRequestCreate = useCallback(
    (parentId: string | null, type: "folder" | "file") => {
      if (parentId) {
        setExpandedIds((prev) => {
          if (prev.has(parentId)) return prev;
          const next = new Set(prev);
          next.add(parentId);
          return next;
        });
        setSelectedId(parentId);
        setSelectedIds(new Set([parentId]));
        setSelectionAnchorId(parentId);
      } else {
        setSelectedId(null);
        setSelectedIds(new Set());
        setSelectionAnchorId(null);
      }
      setPendingCreate({ parentId, type });
      setFileTreeCollapsed(false);
    },
    [],
  );

  const handleCommitCreate = useCallback(
    (name: string) => {
      if (!pendingCreate) return;
      const { parentId, type } = pendingCreate;
      const siblingIds = parentId
        ? (session?.nodes.get(parentId)?.children ?? [])
        : (session?.rootIds ?? []);
      const clash = siblingIds.some(
        (id) =>
          session?.nodes.get(id)?.name.toLowerCase() === name.toLowerCase(),
      );
      if (clash) {
        toast.error(`"${name}" already exists here`);
        return;
      }

      const newId =
        parentId === null
          ? createCuration(name)
          : createNode(parentId, name, type);

      setPendingCreate(null);
      setSelectedId(newId);
      setSelectedIds(new Set([newId]));
      setSelectionAnchorId(newId);
      setExpandedIds((prev) => {
        const next = new Set(prev);
        if (parentId) next.add(parentId);
        if (type === "folder") next.add(newId);
        return next;
      });
      if (type === "file") setActiveFile(newId);
    },
    [pendingCreate, session, createCuration, createNode, setActiveFile],
  );

  const handleRenameNode = useCallback(
    (id: string, newName: string) => {
      const node = session?.nodes.get(id);
      if (!node) return;
      const siblingIds = node.parentId
        ? (session.nodes.get(node.parentId)?.children ?? [])
        : session.rootIds;
      const clash = siblingIds.some(
        (siblingId) =>
          siblingId !== id &&
          session.nodes.get(siblingId)?.name.toLowerCase() ===
            newName.toLowerCase(),
      );
      if (clash) {
        toast.error(`"${newName}" already exists here`);
        return;
      }
      const newId = nodeIdFor(node.parentId, newName);
      renameNode(id, newName);
      setRenameTarget(null);
      if (newId === id) return;
      setExpandedIds((prev) => {
        const next = new Set<string>();
        for (const expandedId of prev) {
          next.add(remapNodeId(expandedId, id, newId));
        }
        return next;
      });
      setSelectedId((prev) => (prev ? remapNodeId(prev, id, newId) : prev));
      setSelectedIds((prev) => {
        if (prev.size === 0) return prev;
        const next = new Set<string>();
        for (const selected of prev) {
          next.add(remapNodeId(selected, id, newId));
        }
        return next;
      });
      setSelectionAnchorId((prev) =>
        prev ? remapNodeId(prev, id, newId) : prev,
      );
    },
    [session, renameNode],
  );

  const handleRequestRename = useCallback(
    (id: string) => {
      const node = session?.nodes.get(id);
      if (node) setRenameTarget({ id, currentName: node.name });
    },
    [session?.nodes],
  );

  const handleRequestDelete = useCallback((id: string) => {
    setDeleteTarget(id);
  }, []);

  const handleAddSources = useCallback(
    (folderId: string) => {
      const folder = session.nodes.get(folderId);
      if (!folder) return;
      const exists = folder.children.some(
        (childId) => session.nodes.get(childId)?.name === "_sources.md",
      );
      if (exists) return;
      createNode(folderId, "_sources.md", "file", {
        nodeType: "interpEntity",
        content: "- ",
      });
    },
    [session.nodes, createNode],
  );

  const handleAddAttributes = useCallback(
    (folderId: string) => {
      const folder = session.nodes.get(folderId);
      if (!folder) return;
      const exists = folder.children.some(
        (childId) => session.nodes.get(childId)?.name === "_attributes.md",
      );
      if (exists) return;
      createNode(folderId, "_attributes.md", "file", {
        nodeType: "interpEntity",
      });
    },
    [session.nodes, createNode],
  );

  const pasteTargetFolderIdFor = useCallback(
    (nodeId: string): string | null => {
      const nodes = session?.nodes;
      const node = nodes?.get(nodeId);
      if (!nodes || !node) return null;
      if (node.type === "folder") return node.id;
      if (!node.parentId) return null;
      const parent = nodes.get(node.parentId);
      return parent?.type === "folder" ? parent.id : null;
    },
    [session?.nodes],
  );

  const handleCopySelection = useCallback(() => {
    const nodes = session?.nodes;
    if (!nodes) return;
    const ids = [...selectedIds].filter((id) => nodes.get(id)?.type === "file");
    if (ids.length === 0) return;
    setClipboard({ mode: "copy", ids });
  }, [selectedIds, session?.nodes]);

  const handleCutSelection = useCallback(() => {
    const nodes = session?.nodes;
    if (!nodes) return;
    const ids = [...selectedIds].filter((id) => nodes.get(id)?.type === "file");
    if (ids.length === 0) return;
    setClipboard({ mode: "cut", ids });
  }, [selectedIds, session?.nodes]);

  const expandFolder = useCallback((folderId: string) => {
    setExpandedIds((prev) => {
      if (prev.has(folderId)) return prev;
      const next = new Set(prev);
      next.add(folderId);
      return next;
    });
  }, []);

  const pasteIntoFolder = useCallback(
    (targetFolderId: string) => {
      if (!clipboard) return;
      const nodes = session?.nodes;
      const target = nodes?.get(targetFolderId);
      if (!nodes || !target || target.type !== "folder") return;
      const ids = clipboard.ids.filter((id) => nodes.get(id)?.type === "file");
      if (ids.length === 0) {
        setClipboard(null);
        return;
      }

      if (clipboard.mode === "copy") {
        const newIds = copyFilesToFolder(ids, targetFolderId);
        if (newIds.length === 0) return;
        expandFolder(targetFolderId);
        setSelectedIds(new Set(newIds));
        setSelectedId(newIds[newIds.length - 1]);
        setSelectionAnchorId(newIds[0]);
      } else {
        const movedIds = moveFilesToFolder(ids, targetFolderId);
        setClipboard(null);
        if (movedIds.length === 0) return;
        expandFolder(targetFolderId);
        setSelectedIds(new Set(movedIds));
        setSelectedId(movedIds[movedIds.length - 1]);
        setSelectionAnchorId(movedIds[0]);
      }
    },
    [
      clipboard,
      session?.nodes,
      copyFilesToFolder,
      moveFilesToFolder,
      expandFolder,
    ],
  );

  const handleDropFiles = useCallback(
    (targetFolderId: string, fileIds: string[]) => {
      const nodes = session?.nodes;
      const target = nodes?.get(targetFolderId);
      if (!nodes || !target || target.type !== "folder") return;
      const ids = fileIds.filter((id) => {
        const node = nodes.get(id);
        return node?.type === "file" && node.parentId !== targetFolderId;
      });
      if (ids.length === 0) return;
      const newIds = copyFilesToFolder(ids, targetFolderId);
      if (newIds.length === 0) return;
      expandFolder(targetFolderId);
      setSelectedIds(new Set(newIds));
      setSelectedId(newIds[newIds.length - 1]);
      setSelectionAnchorId(newIds[0]);
    },
    [session?.nodes, copyFilesToFolder, expandFolder],
  );

  const handleContextOption = useCallback(
    (option: ContextOption) => {
      if (!contextMenu) return;
      const { nodeId } = contextMenu;
      setContextMenu(null);

      switch (option) {
        case "cut":
          handleCutSelection();
          break;
        case "copy":
          handleCopySelection();
          break;
        case "paste": {
          const targetFolderId = pasteTargetFolderIdFor(nodeId);
          if (targetFolderId) pasteIntoFolder(targetFolderId);
          break;
        }
        case "new-child": {
          const node = session?.nodes.get(nodeId);
          const kind = node ? createKindFor(node.nodeType) : null;
          if (kind) handleRequestCreate(nodeId, kind);
          break;
        }
        case "rename": {
          const node = session?.nodes.get(nodeId);
          if (node) setRenameTarget({ id: nodeId, currentName: node.name });
          break;
        }
        case "delete":
          setDeleteTarget(nodeId);
          break;
        case "convert-to-source-graph": {
          void (async () => {
            const result = await convertToSourceGraph(nodeId);
            if (result.success) {
              toast.success(`Converted to source graph: ${result.graphName}`);
            } else {
              toast.error(`Conversion failed: ${result.error}`);
            }
          })();
          break;
        }
        case "push-to-obsidian": {
          void (async () => {
            if (!session || !backendActor) return;
            const curationNode = session.nodes.get(nodeId);
            if (!curationNode || curationNode.nodeType !== "curation") return;
            try {
              const rootFolder = editorNodeToObsidianFolder(
                nodeId,
                session.nodes,
              );
              const payload = JSON.stringify({ folders: [rootFolder] });
              await backendActor.pushToVault(payload);
              const counts = countVaultItems(rootFolder);
              toast.success(
                `Pushed "${curationNode.name}" to Obsidian — ${counts.files} files, ${counts.folders} folders`,
              );
            } catch (err) {
              console.error("Push to vault failed:", err);
              toast.error(
                `Push failed: ${err instanceof Error ? err.message : String(err)}`,
              );
            }
          })();
          break;
        }
        case "download": {
          void (async () => {
            if (!session) return;
            const curationNode = session.nodes.get(nodeId);
            if (!curationNode || curationNode.nodeType !== "curation") return;
            const { default: JSZip } = await import("jszip");
            const zip = new JSZip();
            // DFS to collect all descendants
            const allNodes: import("@/types/markdownEditor").EditorNode[] = [];
            const stack = [nodeId];
            while (stack.length > 0) {
              const id = stack.pop()!;
              const n = session.nodes.get(id);
              if (!n) continue;
              allNodes.push(n);
              for (const cid of n.children) stack.push(cid);
            }
            // Populate ZIP — build paths from parent chain, not from IDs
            for (const n of allNodes) {
              const parts: string[] = [];
              let cur: typeof n | undefined = n;
              while (cur) {
                parts.unshift(cur.name);
                cur = cur.parentId
                  ? session.nodes.get(cur.parentId)
                  : undefined;
              }
              const path = parts.join("/");
              if (n.type === "folder") {
                zip.folder(path);
              } else {
                const fm = n.frontmatter;
                const fmEntries = Object.entries(fm);
                const fmBlock =
                  fmEntries.length > 0
                    ? `---\n${fmEntries
                        .map(([k, v]) =>
                          typeof v === "string"
                            ? `${k}: ${v}`
                            : `${k}: ${JSON.stringify(v)}`,
                        )
                        .join("\n")}\n---\n`
                    : "";
                const fullContent = `${fmBlock}${n.content ?? ""}`;
                zip.file(path, fullContent);
              }
            }
            const blob = await zip.generateAsync({ type: "blob" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `${curationNode.name}.zip`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
          })();
          break;
        }
        case "add-attributes": {
          handleAddAttributes(nodeId);
          break;
        }
        case "add-sources": {
          handleAddSources(nodeId);
          break;
        }
      }
    },
    [
      contextMenu,
      session,
      backendActor,
      convertToSourceGraph,
      handleRequestCreate,
      handleAddAttributes,
      handleAddSources,
      handleCutSelection,
      handleCopySelection,
      pasteTargetFolderIdFor,
      pasteIntoFolder,
    ],
  );

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = "";
      try {
        const { nodes, rootIds } = await parseEditorZip(file);
        importRawNodes(nodes, rootIds);
      } catch (err) {
        console.error("[EditorView] ZIP import failed:", err);
        toast.error(
          `Import failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    [importRawNodes],
  );

  const finishReleaseImport = useCallback(() => {
    setReleaseProgress(null);
    setConflictQueue([]);
    const errors = importErrorsRef.current;
    const summary = importSummaryRef.current;
    importErrorsRef.current = [];
    importSummaryRef.current = [];
    if (errors.length > 0) toast.error(errors.join("\n"));
    if (summary.length > 0) toast.success(summary.join(" · "));
  }, []);

  const handleOpenCheckAvailable = useCallback(() => {
    if (releaseProgress) return;
    const requestId = ++releaseCheckRequestRef.current;
    const initial: ReleaseCheckOption[] = RELEASE_REPOS.map((repo) => ({
      repo,
      status: "loading",
    }));
    setReleaseOptions(initial);
    setSelectedReleaseRepos(new Set());
    setReleaseDialogOpen(true);

    void (async () => {
      const results = await Promise.all(
        RELEASE_REPOS.map(async (repo): Promise<ReleaseCheckOption> => {
          try {
            const release = await fetchLatestRelease(repo);
            return { repo, status: "ready", release };
          } catch (err) {
            return {
              repo,
              status: "error",
              error: err instanceof Error ? err.message : String(err),
            };
          }
        }),
      );
      if (requestId !== releaseCheckRequestRef.current) return;
      setReleaseOptions(results);
      setSelectedReleaseRepos(
        new Set(
          results
            .filter((option) => option.status === "ready" && option.release)
            .map((option) => option.repo),
        ),
      );
    })();
  }, [releaseProgress]);

  const handleCancelCheckAvailable = useCallback(() => {
    releaseCheckRequestRef.current += 1;
    setReleaseDialogOpen(false);
  }, []);

  const handleToggleReleaseRepo = useCallback(
    (repo: string, checked: boolean) => {
      setSelectedReleaseRepos((prev) => {
        const next = new Set(prev);
        if (checked) next.add(repo);
        else next.delete(repo);
        return next;
      });
    },
    [],
  );

  const handleConfirmCheckAvailable = useCallback(() => {
    const releases = releaseOptions
      .filter(
        (option) =>
          option.status === "ready" &&
          option.release &&
          selectedReleaseRepos.has(option.repo),
      )
      .map((option) => option.release as LatestRelease);
    if (releases.length === 0) return;

    releaseCheckRequestRef.current += 1;
    setReleaseDialogOpen(false);
    importSummaryRef.current = [];
    importErrorsRef.current = [];
    setReleaseProgress({ percent: 0 });

    void (async () => {
      const total = releases.length;
      let lastPercent = -1;
      const updatePercent = (value: number) => {
        const percent = Math.max(0, Math.min(100, Math.floor(value)));
        if (percent === lastPercent) return;
        lastPercent = percent;
        setReleaseProgress({ percent });
      };

      const parsedRoots: ImportedRoot[] = [];
      for (let i = 0; i < total; i++) {
        const release = releases[i];
        updatePercent((i / total) * 100);
        try {
          const buffer = await downloadReleaseZip(release, (fraction) => {
            updatePercent(((i + fraction * 0.8) / total) * 100);
          });
          const { nodes, rootIds } = await parseEditorZip(
            buffer,
            (fraction) => {
              updatePercent(((i + 0.8 + fraction * 0.2) / total) * 100);
            },
          );
          for (const rootId of rootIds) {
            const rootNode = nodes.get(rootId);
            if (!rootNode) continue;
            parsedRoots.push({
              repo: release.repo,
              releaseLabel: release.releaseName || release.tag,
              rootName: rootNode.name,
              rootId,
              nodes,
            });
          }
        } catch (err) {
          importErrorsRef.current.push(
            `${release.repo}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      updatePercent(100);

      if (parsedRoots.length === 0) {
        finishReleaseImport();
        return;
      }

      const current = sessionRef.current;
      const existingByName = new Map<string, string>();
      for (const rootId of current.rootIds) {
        const node = current.nodes.get(rootId);
        if (node) existingByName.set(node.name.trim().toLowerCase(), rootId);
      }

      const conflicts: PendingConflict[] = [];
      for (const root of parsedRoots) {
        const key = root.rootName.trim().toLowerCase();
        const existingRootId = existingByName.get(key);
        if (existingRootId) {
          conflicts.push({
            root,
            existingRootId,
            folderName: root.rootName,
            sourceLabel: root.releaseLabel,
          });
          continue;
        }
        importRawNodes(collectSubtreeNodes(root.rootId, root.nodes), [
          root.rootId,
        ]);
        setExpandedIds((prev) => {
          if (prev.has(root.rootId)) return prev;
          const next = new Set(prev);
          next.add(root.rootId);
          return next;
        });
        existingByName.set(key, root.rootId);
        importSummaryRef.current.push(`Added "${root.rootName}"`);
      }

      if (conflicts.length > 0) {
        setConflictQueue(conflicts);
      } else {
        finishReleaseImport();
      }
    })();
  }, [
    releaseOptions,
    selectedReleaseRepos,
    importRawNodes,
    finishReleaseImport,
  ]);

  const handleConflictChoice = useCallback(
    (choice: "merge" | "replace" | "skip") => {
      const current = conflictQueue[0];
      if (!current) return;
      const { root } = current;
      const latest = sessionRef.current;

      if (choice === "merge") {
        const existingRootId =
          findRootIdByName(latest.rootIds, latest.nodes, root.rootName) ??
          current.existingRootId;
        mergeImportedRoot(existingRootId, root.nodes, root.rootId);
        setExpandedIds((prev) => {
          if (prev.has(existingRootId)) return prev;
          const next = new Set(prev);
          next.add(existingRootId);
          return next;
        });
        importSummaryRef.current.push(`Merged "${root.rootName}"`);
      } else if (choice === "replace") {
        const existingRootId =
          findRootIdByName(latest.rootIds, latest.nodes, root.rootName) ??
          current.existingRootId;
        replaceImportedRoot(existingRootId, root.nodes, root.rootId);
        setExpandedIds((prev) => {
          if (prev.has(root.rootId)) return prev;
          const next = new Set(prev);
          next.add(root.rootId);
          return next;
        });
        importSummaryRef.current.push(`Replaced "${root.rootName}"`);
      } else {
        importSummaryRef.current.push(`Skipped "${root.rootName}"`);
      }

      const remaining = conflictQueue.slice(1);
      setConflictQueue(remaining);
      if (remaining.length === 0) {
        finishReleaseImport();
      }
    },
    [
      conflictQueue,
      mergeImportedRoot,
      replaceImportedRoot,
      finishReleaseImport,
    ],
  );

  const handleContentChange = useCallback(
    (content: string) => {
      if (!session?.activeFileId) return;
      setIsSaving(true);
      if (savingTimerRef.current) clearTimeout(savingTimerRef.current);
      savingTimerRef.current = setTimeout(() => setIsSaving(false), 900);
      updateFile(session.activeFileId, { content });
    },
    [session, updateFile],
  );

  const handleFrontmatterChange = useCallback(
    (frontmatter: Record<string, unknown>) => {
      if (!session?.activeFileId) return;
      updateFile(session.activeFileId, { frontmatter });
    },
    [session, updateFile],
  );

  // ---------------------------------------------------------------------------
  // Derived values
  // ---------------------------------------------------------------------------

  const activeNode = session?.activeFileId
    ? (session.nodes.get(session.activeFileId) ?? null)
    : null;

  const allNodes = useMemo(() => {
    return [...(session?.nodes.values() ?? [])];
  }, [session?.nodes]);

  const validClipboardIds = useMemo(() => {
    if (!clipboard || !session) return [];
    return clipboard.ids.filter((id) => session.nodes.get(id)?.type === "file");
  }, [clipboard, session]);
  const hasClipboard = validClipboardIds.length > 0;
  const cutIds = useMemo(
    () => new Set(clipboard?.mode === "cut" ? validClipboardIds : []),
    [clipboard?.mode, validClipboardIds],
  );

  const viewMode = session?.viewMode ?? "edit";
  const isEmpty = !session || session.rootIds.length === 0;

  // Where new nodes land for the current selection, and what the level allows
  const creation = creationTarget(session.nodes, selectedId);
  const canCreateFolder = canCreate(creation.parentNodeType, "folder");
  const canCreateFile = canCreate(creation.parentNodeType, "file");
  const createTargetName = creation.parentId
    ? (session.nodes.get(creation.parentId)?.name ?? "selection")
    : "root";

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div
      className="flex flex-col h-full bg-background font-mono"
      data-ocid="notes.page"
    >
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".zip"
        className="hidden"
        onChange={handleFileChange}
        aria-label="Import ZIP file"
        data-ocid="editor.file_input"
      />

      {/* Header bar */}
      <div className="flex items-center gap-2 px-4 py-2 h-11 border-b border-dashed border-border bg-card shrink-0">
        <span className="text-sm font-semibold text-foreground mr-auto">
          Editor
        </span>

        {/* View mode tabs */}
        {!isEmpty && (
          <div className="flex items-center gap-0.5 mr-2">
            {(["edit", "preview"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={[
                  "text-xs px-2 py-1 transition-colors border",
                  viewMode === mode
                    ? "border-border bg-accent text-accent-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:border-border",
                ].join(" ")}
                data-ocid={`editor.view_mode.${mode}`}
              >
                {mode}
              </button>
            ))}
          </div>
        )}

        {/* Undo / Redo */}
        <button
          type="button"
          onClick={undo}
          disabled={!canUndo}
          aria-label="Undo"
          className="text-xs px-2 py-1 border border-dashed border-border text-muted-foreground hover:text-foreground hover:border-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          data-ocid="editor.undo_button"
        >
          ↩
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={!canRedo}
          aria-label="Redo"
          className="text-xs px-2 py-1 border border-dashed border-border text-muted-foreground hover:text-foreground hover:border-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          data-ocid="editor.redo_button"
        >
          ↪
        </button>

        {/* Create curation */}
        <button
          type="button"
          onClick={() => handleRequestCreate(null, "folder")}
          className="text-xs border border-dashed border-border px-3 py-1 text-foreground hover:text-accent-foreground hover:border-foreground hover:bg-accent transition-colors"
          data-ocid="editor.create_button"
        >
          + create
        </button>

        {/* Import ZIP */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="text-xs border border-dashed border-border px-3 py-1 text-foreground hover:text-accent-foreground hover:border-foreground hover:bg-accent transition-colors"
          data-ocid="editor.import_button"
        >
          import zip
        </button>

        {/* Check available releases */}
        {releaseProgress ? (
          <div
            role="progressbar"
            aria-label="Importing release"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={releaseProgress.percent}
            tabIndex={0}
            className="relative overflow-hidden text-xs border border-dashed border-border px-3 py-1 min-w-[128px] text-center text-foreground"
            data-ocid="editor.check_available_progress"
          >
            <div
              className="absolute inset-y-0 left-0 bg-foreground/20 transition-[width] duration-150"
              style={{ width: `${releaseProgress.percent}%` }}
            />
            <span className="relative z-10 tabular-nums">
              {releaseProgress.percent}%
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleOpenCheckAvailable}
            className="text-xs border border-dashed border-border px-3 py-1 text-foreground hover:text-accent-foreground hover:border-foreground hover:bg-accent transition-colors"
            data-ocid="editor.check_available_button"
          >
            check available
          </button>
        )}
      </div>

      {/* Body */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Center content area */}
        <div className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden">
          {isEmpty ? (
            <GettingStarted
              onCreate={() => handleRequestCreate(null, "folder")}
              onImport={() => fileInputRef.current?.click()}
            />
          ) : (
            <>
              {viewMode === "edit" && (
                <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
                  {activeNode?.type === "file" && (
                    <FrontmatterEditor
                      frontmatter={activeNode.frontmatter}
                      onChange={handleFrontmatterChange}
                    />
                  )}
                  {activeNode?.type === "file" ? (
                    <MarkdownEditor
                      content={activeNode.content ?? ""}
                      onChange={handleContentChange}
                      isSaving={isSaving}
                      nodes={allNodes}
                    />
                  ) : (
                    <div
                      className="flex-1 flex items-center justify-center text-muted-foreground text-xs"
                      data-ocid="editor.no_file_state"
                    >
                      Select a file from the tree to edit
                    </div>
                  )}
                </div>
              )}

              {viewMode === "preview" && (
                <MarkdownPreview
                  content={
                    activeNode?.type === "file"
                      ? (activeNode.content ?? "")
                      : ""
                  }
                />
              )}
            </>
          )}
        </div>

        {/* Right sidebar: file tree */}
        <div
          className={`${fileTreeCollapsed ? "w-[40px]" : "w-[400px]"} shrink-0 border-l border-dashed border-border bg-card flex flex-col overflow-hidden cursor-default transition-all duration-200`}
          data-ocid="editor.sidebar"
        >
          {fileTreeCollapsed ? (
            <div className="flex-1" />
          ) : (
            <>
              <div className="px-2 py-1.5 border-b border-dashed border-border shrink-0 flex items-center gap-1.5">
                <span className="mr-auto text-xs uppercase tracking-widest text-muted-foreground font-medium">
                  files
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleRequestCreate(creation.parentId, "folder")
                  }
                  disabled={!canCreateFolder}
                  title={
                    canCreateFolder
                      ? `New folder in ${createTargetName}`
                      : "Folders can't be added at this level"
                  }
                  className="text-[10px] border border-dashed border-border px-1.5 py-0.5 text-muted-foreground hover:text-foreground hover:border-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                  data-ocid="editor.new_folder_button"
                >
                  + folder
                </button>
                <button
                  type="button"
                  onClick={() => handleRequestCreate(creation.parentId, "file")}
                  disabled={!canCreateFile}
                  title={
                    canCreateFile
                      ? `New file in ${createTargetName}`
                      : "Files can't be added at this level"
                  }
                  className="text-[10px] border border-dashed border-border px-1.5 py-0.5 text-muted-foreground hover:text-foreground hover:border-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                  data-ocid="editor.new_file_button"
                >
                  + file
                </button>
              </div>
              <div className="flex-1 overflow-y-auto min-h-0">
                <FileTree
                  nodes={session.nodes}
                  rootIds={session.rootIds}
                  activeFileId={session.activeFileId}
                  selectedId={selectedId}
                  selectedIds={selectedIds}
                  selectionAnchorId={selectionAnchorId}
                  cutIds={cutIds}
                  expandedIds={expandedIds}
                  renameTarget={renameTarget}
                  pendingCreate={pendingCreate}
                  onToggleExpand={handleToggleExpand}
                  onSelect={handleSelect}
                  onSelectRange={handleSelectRange}
                  onSelectFile={setActiveFile}
                  onRequestCreate={handleRequestCreate}
                  onRequestRename={handleRequestRename}
                  onRequestDelete={handleRequestDelete}
                  onRenameNode={handleRenameNode}
                  onRenameEnd={() => setRenameTarget(null)}
                  onCommitCreate={handleCommitCreate}
                  onCancelCreate={() => setPendingCreate(null)}
                  onAddSources={handleAddSources}
                  onAddAttributes={handleAddAttributes}
                  onContextMenu={handleContextMenu}
                  onDropFiles={handleDropFiles}
                />
              </div>
            </>
          )}
          <button
            type="button"
            onClick={() => setFileTreeCollapsed(!fileTreeCollapsed)}
            className="p-2 w-full flex items-center justify-center text-muted-foreground hover:text-foreground border-t border-dashed border-border shrink-0"
          >
            {fileTreeCollapsed ? "\u00AB" : "\u00BB"}
          </button>
        </div>
      </div>

      {/* Floating context menu */}
      {contextMenu &&
        (() => {
          const node = session?.nodes.get(contextMenu.nodeId);
          const rawOptions = CONTEXT_OPTIONS[node?.nodeType ?? ""] ?? [];
          const options = rawOptions.filter((opt) => {
            if (opt !== "paste") return true;
            return (
              hasClipboard &&
              pasteTargetFolderIdFor(contextMenu.nodeId) !== null
            );
          });
          if (options.length === 0) return null;
          return (
            <div
              ref={contextMenuRef}
              role="menu"
              aria-label="Node context menu"
              data-ocid="editor.context_menu"
              className="fixed z-50 bg-card border border-border shadow-lg py-0.5 min-w-[150px]"
              style={{ left: contextMenu.x, top: contextMenu.y }}
            >
              {options.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  role="menuitem"
                  onClick={() => handleContextOption(opt)}
                  className={[
                    "w-full text-left px-3 py-1.5 text-xs transition-colors",
                    opt === "delete"
                      ? "text-destructive hover:bg-destructive hover:text-destructive-foreground"
                      : "text-foreground hover:bg-accent hover:text-accent-foreground",
                  ].join(" ")}
                  data-ocid={`editor.context_menu.${opt}`}
                >
                  {opt === "new-child"
                    ? createKindFor(node?.nodeType ?? "interpEntity") === "file"
                      ? "New file"
                      : "New folder"
                    : OPTION_LABELS[opt]}
                </button>
              ))}
            </div>
          );
        })()}

      {/* Delete confirm dialog */}
      <DeleteConfirmDialog
        isOpen={!!deleteTarget}
        nodeName={
          deleteTarget ? (session?.nodes.get(deleteTarget)?.name ?? "") : ""
        }
        onConfirm={() => {
          if (deleteTarget) deleteNode(deleteTarget);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Check available releases dialog */}
      <CheckAvailableDialog
        open={releaseDialogOpen}
        options={releaseOptions}
        selected={selectedReleaseRepos}
        onToggle={handleToggleReleaseRepo}
        onConfirm={handleConfirmCheckAvailable}
        onCancel={handleCancelCheckAvailable}
      />

      {/* Merge / replace conflict dialog */}
      <ImportConflictDialog
        conflict={
          conflictQueue[0]
            ? {
                folderName: conflictQueue[0].folderName,
                sourceLabel: conflictQueue[0].sourceLabel,
              }
            : null
        }
        onMerge={() => handleConflictChoice("merge")}
        onReplace={() => handleConflictChoice("replace")}
        onSkip={() => handleConflictChoice("skip")}
      />
    </div>
  );
}
