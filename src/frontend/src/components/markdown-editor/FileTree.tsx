import type { EditorNode } from "@/types/markdownEditor";
import { createKindFor } from "@/utils/editorNodeTree";
import { ChevronDown, ChevronRight, File, Folder } from "lucide-react";
import { useEffect, useRef, useState } from "react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PendingCreateState {
  parentId: string | null;
  type: "folder" | "file";
}

interface FileTreeProps {
  nodes: Map<string, EditorNode>;
  rootIds: string[];
  activeFileId: string | null;
  selectedId: string | null;
  selectedIds: Set<string>;
  selectionAnchorId: string | null;
  cutIds: Set<string>;
  expandedIds: Set<string>;
  renameTarget: { id: string; currentName: string } | null;
  pendingCreate: PendingCreateState | null;
  onToggleExpand: (id: string) => void;
  onSelect: (id: string) => void;
  onSelectRange: (ids: string[], primaryId: string) => void;
  onSelectFile: (id: string) => void;
  onRequestCreate: (parentId: string | null, type: "folder" | "file") => void;
  onRequestRename: (id: string) => void;
  onRequestDelete: (id: string) => void;
  onRenameNode: (id: string, newName: string) => void;
  onRenameEnd: () => void;
  onCommitCreate: (name: string) => void;
  onCancelCreate: () => void;
  onAddSources: (folderId: string) => void;
  onAddAttributes: (folderId: string) => void;
  onContextMenu: (e: React.MouseEvent, nodeId: string) => void;
  onDropFiles: (targetFolderId: string, fileIds: string[]) => void;
}

const DRAG_MIME = "application/x-hyvmind-editor-files";

type TreeRow =
  | { kind: "node"; id: string; depth: number }
  | { kind: "draft"; parentId: string | null; depth: number }
  | { kind: "actions"; parentId: string; depth: number; isEmpty: boolean };

// ---------------------------------------------------------------------------
// Labels + badges
// ---------------------------------------------------------------------------

const NODE_TYPE_LABELS: Record<string, string> = {
  curation: "Curation",
  swarm: "Swarm",
  location: "Location",
  lawEntity: "Law entity",
  interpEntity: "Markdown file",
};

const NODE_TYPE_BADGES: Record<string, string> = {
  curation: "CUR",
  swarm: "SWM",
  location: "LOC",
  lawEntity: "LAW",
  interpEntity: "MD",
};

const ROW_BASE_PADDING = 8;
const ROW_INDENT = 12;

function rowIndent(depth: number): React.CSSProperties {
  return { paddingLeft: ROW_BASE_PADDING + depth * ROW_INDENT };
}

// ---------------------------------------------------------------------------
// Row building
// ---------------------------------------------------------------------------

function buildRows(
  nodes: Map<string, EditorNode>,
  rootIds: string[],
  expandedIds: Set<string>,
  pendingCreate: PendingCreateState | null,
): TreeRow[] {
  const rows: TreeRow[] = [];

  const walk = (ids: string[], depth: number) => {
    for (const id of ids) {
      const node = nodes.get(id);
      if (!node) continue;
      rows.push({ kind: "node", id, depth });
      if (node.type !== "folder" || !expandedIds.has(id)) continue;
      const isEmpty = node.children.length === 0;
      if (!isEmpty) walk(node.children, depth + 1);
      rows.push({ kind: "actions", parentId: id, depth: depth + 1, isEmpty });
    }
  };
  walk(rootIds, 0);

  if (pendingCreate) {
    const { parentId } = pendingCreate;
    if (parentId === null) {
      rows.push({ kind: "draft", parentId: null, depth: 0 });
    } else {
      const parentIndex = rows.findIndex(
        (row) => row.kind === "node" && row.id === parentId,
      );
      if (parentIndex >= 0) {
        const parentDepth = rows[parentIndex].depth;
        let insertAt = parentIndex + 1;
        while (insertAt < rows.length && rows[insertAt].depth > parentDepth) {
          const next = rows[insertAt];
          if (next.kind === "actions" && next.parentId === parentId) break;
          insertAt += 1;
        }
        rows.splice(insertAt, 0, {
          kind: "draft",
          parentId,
          depth: parentDepth + 1,
        });
      }
    }
  }

  return rows;
}

/** Stable focus key for a rendered row. Draft rows are not keyboard-navigable. */
function rowKeyOf(row: TreeRow): string | null {
  if (row.kind === "node") return row.id;
  if (row.kind === "actions") return `__add__${row.parentId}`;
  return null;
}

// ---------------------------------------------------------------------------
// Rename input
// ---------------------------------------------------------------------------

function RenameInput({
  defaultValue,
  onCommit,
  onCancel,
}: {
  defaultValue: string;
  onCommit: (name: string) => void;
  onCancel: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
    inputRef.current?.scrollIntoView({ block: "nearest" });
  }, []);

  return (
    <input
      ref={inputRef}
      type="text"
      defaultValue={defaultValue}
      className="min-w-0 flex-1 bg-background border border-border text-foreground text-xs px-1 py-0 focus:outline-none focus:ring-1 focus:ring-ring"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter" && e.currentTarget.value.trim()) {
          onCommit(e.currentTarget.value.trim());
        } else if (e.key === "Escape") {
          onCancel();
        }
      }}
      onBlur={(e) => {
        if (e.currentTarget.value.trim()) {
          onCommit(e.currentTarget.value.trim());
        }
        onCancel();
      }}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

// ---------------------------------------------------------------------------
// Draft row (inline create)
// ---------------------------------------------------------------------------

function DraftRow({
  depth,
  type,
  onCommit,
  onCancel,
}: {
  depth: number;
  type: "folder" | "file";
  onCommit: (name: string) => void;
  onCancel: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.scrollIntoView({ block: "nearest" });
  }, []);

  return (
    <div
      className="flex w-full items-center gap-1 py-1 pr-2 text-xs font-mono"
      style={rowIndent(depth)}
      data-ocid="file_tree.draft_row"
    >
      <span className="-ml-1 w-5 flex-shrink-0" aria-hidden="true" />
      <span className="flex-shrink-0 text-muted-foreground">
        {type === "folder" ? <Folder size={10} /> : <File size={10} />}
      </span>
      <input
        ref={inputRef}
        type="text"
        placeholder={type === "folder" ? "folder name" : "file name"}
        aria-label={type === "folder" ? "New folder name" : "New file name"}
        data-ocid="file_tree.draft_input"
        className="min-w-0 flex-1 bg-background border border-border text-foreground text-xs px-1 py-0 placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-ring"
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter" && e.currentTarget.value.trim()) {
            onCommit(e.currentTarget.value.trim());
          } else if (e.key === "Escape") {
            onCancel();
          }
        }}
        onClick={(e) => e.stopPropagation()}
      />
      <span className="flex-shrink-0 text-[9px] uppercase tracking-wider text-muted-foreground/60">
        enter
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Single tree row
// ---------------------------------------------------------------------------

function TreeRowView({
  node,
  depth,
  isActive,
  isSelected,
  isCut,
  isDragOver,
  isExpanded,
  isTabbable,
  inRename,
  rowRef,
  onClickRow,
  onSelectFile,
  onToggleExpand,
  onRenameNode,
  onRenameEnd,
  onContextMenu,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
}: {
  node: EditorNode;
  depth: number;
  isActive: boolean;
  isSelected: boolean;
  isCut: boolean;
  isDragOver: boolean;
  isExpanded: boolean;
  isTabbable: boolean;
  inRename: boolean;
  rowRef: (el: HTMLDivElement | null) => void;
  onClickRow: (e: React.MouseEvent) => void;
  onSelectFile: (id: string) => void;
  onToggleExpand: (id: string) => void;
  onRenameNode: (id: string, newName: string) => void;
  onRenameEnd: () => void;
  onContextMenu: (e: React.MouseEvent, nodeId: string) => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
}) {
  const localRef = useRef<HTMLDivElement>(null);
  const isFolder = node.type === "folder";
  const label = NODE_TYPE_LABELS[node.nodeType] ?? node.nodeType;
  const badge = NODE_TYPE_BADGES[node.nodeType] ?? node.nodeType;

  const handleClick = (e: React.MouseEvent) => {
    onClickRow(e);
    if (!isFolder) onSelectFile(node.id);
    localRef.current?.focus();
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handled by the tree container
    <div
      ref={(el) => {
        localRef.current = el;
        rowRef(el);
      }}
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={isFolder ? isExpanded : undefined}
      aria-level={depth + 1}
      tabIndex={isTabbable ? 0 : -1}
      draggable={!isFolder}
      data-ocid={`file_tree.item.${node.id}`}
      className={[
        "group flex w-full items-center gap-1 py-1.5 pr-2 text-left text-xs font-mono",
        "transition-colors duration-150 cursor-default select-none",
        "focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
        isActive
          ? "bg-accent text-accent-foreground"
          : isSelected
            ? "bg-muted text-foreground"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
        isCut ? "opacity-50" : "",
        isDragOver ? "ring-1 ring-inset ring-ring bg-accent/60" : "",
      ].join(" ")}
      style={rowIndent(depth)}
      onClick={handleClick}
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu(e, node.id);
      }}
      onDragStart={isFolder ? undefined : onDragStart}
      onDragEnd={isFolder ? undefined : onDragEnd}
      onDragOver={isFolder ? onDragOver : undefined}
      onDragLeave={isFolder ? onDragLeave : undefined}
      onDrop={isFolder ? onDrop : undefined}
    >
      <span className="-ml-1 w-5 flex-shrink-0 flex items-center justify-center">
        {isFolder && (
          <button
            type="button"
            aria-label={isExpanded ? "Collapse folder" : "Expand folder"}
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpand(node.id);
              localRef.current?.focus();
            }}
            className="flex h-5 w-5 items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted-foreground/15 transition-colors"
          >
            {isExpanded ? (
              <ChevronDown size={14} strokeWidth={2.5} />
            ) : (
              <ChevronRight size={14} strokeWidth={2.5} />
            )}
          </button>
        )}
      </span>

      <span className="flex-shrink-0">
        {isFolder ? <Folder size={10} /> : <File size={10} />}
      </span>

      {inRename ? (
        <RenameInput
          defaultValue={node.name}
          onCommit={(newName) => onRenameNode(node.id, newName)}
          onCancel={onRenameEnd}
        />
      ) : (
        <span className="min-w-0 flex-1 truncate" title={label}>
          {node.name}
        </span>
      )}

      <span
        className={[
          "ml-1 flex-shrink-0 border border-dashed border-border px-1 text-[8px] uppercase tracking-wider",
          isSelected || isActive
            ? "text-muted-foreground opacity-100"
            : "text-muted-foreground opacity-0 group-hover:opacity-60",
        ].join(" ")}
      >
        {badge}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// FileTree
// ---------------------------------------------------------------------------

export function FileTree({
  nodes,
  rootIds,
  activeFileId,
  selectedId,
  selectedIds,
  selectionAnchorId,
  cutIds,
  expandedIds,
  renameTarget,
  pendingCreate,
  onToggleExpand,
  onSelect,
  onSelectRange,
  onSelectFile,
  onRequestCreate,
  onRequestRename,
  onRequestDelete,
  onRenameNode,
  onRenameEnd,
  onCommitCreate,
  onCancelCreate,
  onAddSources,
  onAddAttributes,
  onContextMenu,
  onDropFiles,
}: FileTreeProps) {
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [cursorKey, setCursorKey] = useState<string | null>(null);
  const [actionFocusIndex, setActionFocusIndex] = useState(0);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const pointerDownRef = useRef(false);

  const rows = buildRows(nodes, rootIds, expandedIds, pendingCreate);
  // Keyboard order: node rows plus the inline "+ add" rows of empty folders.
  // The draft row is excluded — its input takes focus directly when created.
  const navRows = rows.filter((row) => row.kind !== "draft");
  const navKeySet = new Set(
    navRows.map(rowKeyOf).filter((key): key is string => key !== null),
  );
  const cursorRowKey =
    cursorKey && navKeySet.has(cursorKey)
      ? cursorKey
      : selectedId && navKeySet.has(selectedId)
        ? selectedId
        : navRows.length > 0
          ? rowKeyOf(navRows[0])
          : null;

  const focusRow = (key: string) => {
    setCursorKey(key);
    setActionFocusIndex(0);
    rowRefs.current.get(key)?.focus();
  };

  // Focus fires before click on pointer interactions; remember pointer-downs so
  // focus does not collapse a shift-click range selection. Clear on the next
  // tick so the click handler's own focus() call is also covered.
  useEffect(() => {
    const clear = () => {
      window.setTimeout(() => {
        pointerDownRef.current = false;
      }, 0);
    };
    window.addEventListener("pointerup", clear);
    window.addEventListener("pointercancel", clear);
    return () => {
      window.removeEventListener("pointerup", clear);
      window.removeEventListener("pointercancel", clear);
    };
  }, []);

  // Restore focus to the tree after the inline draft closes (commit or cancel)
  const wasCreatingRef = useRef(false);
  useEffect(() => {
    if (pendingCreate) {
      wasCreatingRef.current = true;
      return;
    }
    if (!wasCreatingRef.current) return;
    wasCreatingRef.current = false;
    if (selectedId) {
      setCursorKey(selectedId);
      rowRefs.current.get(selectedId)?.focus();
    }
  }, [pendingCreate, selectedId]);

  // Restore focus after an inline rename ends
  const wasRenamingRef = useRef(false);
  useEffect(() => {
    if (renameTarget) {
      wasRenamingRef.current = true;
      return;
    }
    if (!wasRenamingRef.current) return;
    wasRenamingRef.current = false;
    if (selectedId) {
      setCursorKey(selectedId);
      rowRefs.current.get(selectedId)?.focus();
    }
  }, [renameTarget, selectedId]);

  // Keep the keyboard cursor in sync with focus (clicks, tabbing, buttons).
  // Keyboard focus selects the row; pointer focus leaves selection to clicks.
  const handleFocus = (e: React.FocusEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    for (const [key, el] of rowRefs.current) {
      if (el === target || el.contains(target)) {
        setCursorKey((prev) => (prev === key ? prev : key));
        setActionFocusIndex(0);
        if (!pointerDownRef.current) {
          const row = navRows.find((r) => rowKeyOf(r) === key);
          if (row?.kind === "node") onSelect(row.id);
          else if (row?.kind === "actions") onSelect(row.parentId);
        }
        return;
      }
    }
  };

  const handleNodeClick = (nodeId: string, e: React.MouseEvent) => {
    const node = nodes.get(nodeId);
    if (
      e.shiftKey &&
      node?.type === "file" &&
      selectionAnchorId &&
      nodes.has(selectionAnchorId)
    ) {
      const nodeRows = rows.filter(
        (row): row is Extract<TreeRow, { kind: "node" }> => row.kind === "node",
      );
      const anchorIndex = nodeRows.findIndex(
        (row) => row.id === selectionAnchorId,
      );
      const targetIndex = nodeRows.findIndex((row) => row.id === nodeId);
      if (anchorIndex >= 0 && targetIndex >= 0) {
        const start = Math.min(anchorIndex, targetIndex);
        const end = Math.max(anchorIndex, targetIndex);
        const rangeIds: string[] = [];
        for (let i = start; i <= end; i++) {
          const id = nodeRows[i].id;
          if (nodes.get(id)?.type === "file") rangeIds.push(id);
        }
        if (rangeIds.length > 0) {
          onSelectRange(rangeIds, nodeId);
          return;
        }
      }
    }
    onSelect(nodeId);
  };

  const handleDragStart = (e: React.DragEvent, nodeId: string) => {
    const node = nodes.get(nodeId);
    if (!node || node.type !== "file") {
      e.preventDefault();
      return;
    }
    const draggedIds = selectedIds.has(nodeId)
      ? [...selectedIds].filter((id) => nodes.get(id)?.type === "file")
      : [nodeId];
    if (draggedIds.length === 0) draggedIds.push(nodeId);
    e.dataTransfer.setData(DRAG_MIME, JSON.stringify(draggedIds));
    e.dataTransfer.effectAllowed = "copy";
  };

  const hasFilesDrag = (e: React.DragEvent) =>
    Array.from(e.dataTransfer.types).includes(DRAG_MIME);

  const handleDragOver = (e: React.DragEvent, folderId: string) => {
    if (!hasFilesDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setDragOverId((prev) => (prev === folderId ? prev : folderId));
  };

  const handleDragLeave = (e: React.DragEvent, folderId: string) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setDragOverId((prev) => (prev === folderId ? null : prev));
    }
  };

  const handleDrop = (e: React.DragEvent, folderId: string) => {
    if (!hasFilesDrag(e)) return;
    e.preventDefault();
    setDragOverId(null);
    let ids: string[] = [];
    try {
      const parsed: unknown = JSON.parse(e.dataTransfer.getData(DRAG_MIME));
      if (Array.isArray(parsed)) {
        ids = parsed.filter((id): id is string => typeof id === "string");
      }
    } catch {
      ids = [];
    }
    if (ids.length > 0) onDropFiles(folderId, ids);
  };

  const handleDragEnd = () => {
    setDragOverId(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Buttons inside rows (chevrons, "+ add") handle Enter/Space natively
    const target = e.target as HTMLElement;
    if ((e.key === "Enter" || e.key === " ") && target.tagName === "BUTTON") {
      return;
    }

    if (!cursorRowKey) return;
    const index = navRows.findIndex((row) => rowKeyOf(row) === cursorRowKey);
    if (index === -1) return;
    const row = navRows[index];

    const moveTo = (targetRow: TreeRow) => {
      if (targetRow.kind === "draft") return;
      const targetKey = rowKeyOf(targetRow);
      if (!targetKey) return;
      onSelect(targetRow.kind === "node" ? targetRow.id : targetRow.parentId);
      focusRow(targetKey);
    };

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const next = navRows[index + (e.key === "ArrowDown" ? 1 : -1)];
      if (!next) return;
      e.preventDefault();
      moveTo(next);
      return;
    }

    if (row.kind === "actions") {
      const parent = nodes.get(row.parentId);
      const kind = parent ? createKindFor(parent.nodeType) : null;
      const hasSources =
        parent?.children.some(
          (childId) => nodes.get(childId)?.name === "_sources.md",
        ) ?? false;
      const hasAttributes =
        parent?.children.some(
          (childId) => nodes.get(childId)?.name === "_attributes.md",
        ) ?? false;
      const options = [
        {
          enabled: kind !== null,
          run: () => {
            if (kind) onRequestCreate(row.parentId, kind);
          },
        },
        {
          enabled: !hasSources,
          run: () => onAddSources(row.parentId),
        },
        {
          enabled: !hasAttributes,
          run: () => onAddAttributes(row.parentId),
        },
      ];
      const enabledIndexes = options
        .map((option, optionIndex) => (option.enabled ? optionIndex : -1))
        .filter((optionIndex) => optionIndex >= 0);

      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        if (enabledIndexes.length === 0) return;
        const delta = e.key === "ArrowRight" ? 1 : -1;
        const position = enabledIndexes.indexOf(actionFocusIndex);
        const nextPosition =
          position === -1
            ? delta === 1
              ? 0
              : enabledIndexes.length - 1
            : (position + delta + enabledIndexes.length) %
              enabledIndexes.length;
        setActionFocusIndex(enabledIndexes[nextPosition]);
        return;
      }

      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        const activeIndex = enabledIndexes.includes(actionFocusIndex)
          ? actionFocusIndex
          : (enabledIndexes[0] ?? -1);
        const option = activeIndex >= 0 ? options[activeIndex] : undefined;
        if (option) {
          option.run();
          setActionFocusIndex(0);
        }
        return;
      }
      return;
    }

    const node = nodes.get(row.id);
    if (!node) return;

    switch (e.key) {
      case "ArrowRight": {
        if (node.type !== "folder" || expandedIds.has(node.id)) return;
        e.preventDefault();
        onToggleExpand(node.id);
        break;
      }
      case "ArrowLeft": {
        if (node.type !== "folder" || !expandedIds.has(node.id)) return;
        e.preventDefault();
        onToggleExpand(node.id);
        break;
      }
      case "Enter": {
        e.preventDefault();
        onRequestRename(node.id);
        break;
      }
      case " ": {
        e.preventDefault();
        if (node.type === "folder") onToggleExpand(node.id);
        else onSelectFile(node.id);
        break;
      }
      case "F2": {
        e.preventDefault();
        onRequestRename(node.id);
        break;
      }
      case "Delete": {
        e.preventDefault();
        onRequestDelete(node.id);
        break;
      }
      default:
        break;
    }
  };

  if (rows.length === 0) {
    return (
      <div
        className="px-3 py-4 text-center text-xs text-muted-foreground font-mono"
        data-ocid="file_tree.empty_state"
      >
        <p>no curations yet</p>
        <button
          type="button"
          onClick={() => onRequestCreate(null, "folder")}
          className="mt-2 border border-dashed border-border px-2 py-1 text-xs text-foreground hover:border-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
          data-ocid="file_tree.new_curation_button"
        >
          + new curation
        </button>
      </div>
    );
  }

  return (
    <div
      role="tree"
      aria-label="File tree"
      className="w-full py-1"
      data-ocid="file_tree.panel"
      onKeyDown={handleKeyDown}
      onFocus={handleFocus}
      onPointerDownCapture={() => {
        pointerDownRef.current = true;
      }}
    >
      {rows.map((row) => {
        if (row.kind === "draft") {
          return (
            <DraftRow
              key="__draft__"
              depth={row.depth}
              type={pendingCreate?.type ?? "folder"}
              onCommit={onCommitCreate}
              onCancel={onCancelCreate}
            />
          );
        }

        if (row.kind === "actions") {
          const parent = nodes.get(row.parentId);
          const kind = parent ? createKindFor(parent.nodeType) : null;
          const actionKey = `__add__${row.parentId}`;
          const hasSources =
            parent?.children.some(
              (childId) => nodes.get(childId)?.name === "_sources.md",
            ) ?? false;
          const hasAttributes =
            parent?.children.some(
              (childId) => nodes.get(childId)?.name === "_attributes.md",
            ) ?? false;
          const enabledOptionIndexes = [
            kind ? 0 : -1,
            hasSources ? -1 : 1,
            hasAttributes ? -1 : 2,
          ].filter((index) => index >= 0);
          const highlightedIndex =
            cursorRowKey === actionKey
              ? enabledOptionIndexes.includes(actionFocusIndex)
                ? actionFocusIndex
                : (enabledOptionIndexes[0] ?? -1)
              : -1;
          const optionClass = (index: number) =>
            [
              "border border-dashed px-1.5 py-0.5 transition-colors",
              "enabled:hover:text-foreground enabled:hover:border-foreground",
              "disabled:opacity-30 disabled:cursor-not-allowed",
              highlightedIndex === index
                ? "border-foreground bg-accent text-accent-foreground"
                : "border-border",
            ].join(" ");
          return (
            // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard handled by the tree container
            <div
              key={actionKey}
              ref={(el) => {
                if (el) rowRefs.current.set(actionKey, el);
                else rowRefs.current.delete(actionKey);
              }}
              role="treeitem"
              aria-level={row.depth + 1}
              aria-label={`Add to ${parent?.name ?? "folder"}`}
              tabIndex={cursorRowKey === actionKey ? 0 : -1}
              onClick={(e) => {
                if ((e.target as HTMLElement).tagName === "BUTTON") return;
                (e.currentTarget as HTMLDivElement).focus();
              }}
              onFocus={() => onSelect(row.parentId)}
              className="flex flex-wrap items-center gap-1.5 pr-2 py-1 text-[10px] font-mono text-muted-foreground focus:outline-none focus:ring-1 focus:ring-inset focus:ring-ring focus:bg-muted/60"
              style={rowIndent(row.depth)}
              data-ocid="file_tree.add_row"
            >
              {row.isEmpty && (
                <span className="italic opacity-70 mr-1">empty</span>
              )}
              {kind && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => {
                    setActionFocusIndex(0);
                    onRequestCreate(row.parentId, kind);
                    rowRefs.current.get(actionKey)?.focus();
                  }}
                  className={optionClass(0)}
                  data-ocid="file_tree.add_here_button"
                >
                  + add {kind}
                </button>
              )}
              <button
                type="button"
                tabIndex={-1}
                disabled={hasSources}
                title={
                  hasSources ? "_sources.md already exists" : "Add _sources.md"
                }
                onClick={() => {
                  setActionFocusIndex(1);
                  onAddSources(row.parentId);
                  rowRefs.current.get(actionKey)?.focus();
                }}
                className={optionClass(1)}
                data-ocid="file_tree.add_sources_button"
              >
                + sources
              </button>
              <button
                type="button"
                tabIndex={-1}
                disabled={hasAttributes}
                title={
                  hasAttributes
                    ? "_attributes.md already exists"
                    : "Add _attributes.md"
                }
                onClick={() => {
                  setActionFocusIndex(2);
                  onAddAttributes(row.parentId);
                  rowRefs.current.get(actionKey)?.focus();
                }}
                className={optionClass(2)}
                data-ocid="file_tree.add_attributes_button"
              >
                + attributes
              </button>
            </div>
          );
        }

        const node = nodes.get(row.id);
        if (!node) return null;
        const isSelected = selectedIds.has(row.id);

        return (
          <TreeRowView
            key={row.id}
            node={node}
            depth={row.depth}
            isActive={row.id === activeFileId}
            isSelected={isSelected}
            isCut={cutIds.has(row.id)}
            isDragOver={dragOverId === row.id}
            isExpanded={expandedIds.has(row.id)}
            isTabbable={row.id === cursorRowKey}
            inRename={renameTarget?.id === row.id}
            rowRef={(el) => {
              if (el) rowRefs.current.set(row.id, el);
              else rowRefs.current.delete(row.id);
            }}
            onClickRow={(e) => handleNodeClick(row.id, e)}
            onSelectFile={onSelectFile}
            onToggleExpand={onToggleExpand}
            onRenameNode={onRenameNode}
            onRenameEnd={onRenameEnd}
            onContextMenu={onContextMenu}
            onDragStart={(e) => handleDragStart(e, row.id)}
            onDragEnd={handleDragEnd}
            onDragOver={(e) => handleDragOver(e, row.id)}
            onDragLeave={(e) => handleDragLeave(e, row.id)}
            onDrop={(e) => handleDrop(e, row.id)}
          />
        );
      })}
    </div>
  );
}
