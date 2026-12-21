import type { EditorNode } from "../types/markdownEditor";
import { parseFrontmatter, stripFrontmatter } from "./sourceGraphParser";

export interface ParsedEditorZip {
  nodes: Map<string, EditorNode>;
  rootIds: string[];
}

/**
 * Parse a ZIP of markdown files/folders into editor nodes.
 * Shared by the manual "import zip" flow and the "check available" release
 * import flow.
 */
export async function parseEditorZip(
  data: Blob | ArrayBuffer,
  onProgress?: (fraction: number) => void,
): Promise<ParsedEditorZip> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(data);
  const entries = Object.keys(zip.files);

  const newNodes = new Map<string, EditorNode>();
  const idMap = new Map<string, string>(); // normalized path -> nodeId
  const topLevelFolderIds: string[] = [];

  const sortedEntries = [...entries].sort();
  const totalEntries = sortedEntries.length;

  for (let i = 0; i < sortedEntries.length; i++) {
    const entryPath = sortedEntries[i];
    const zipEntry = zip.files[entryPath];
    if (!entryPath || entryPath === "/") continue;
    const normalizedPath = entryPath.replace(/\/$/, "");
    if (!normalizedPath) continue;
    const parts = normalizedPath.split("/");
    const name = parts[parts.length - 1];
    if (!name) continue;

    const parentPath = parts.slice(0, -1).join("/");
    const isDirectory = zipEntry.dir || entryPath.endsWith("/");
    const nodeId = `import-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    let content: string | undefined;
    let frontmatterData: Record<string, unknown> = {};
    if (!isDirectory && name.endsWith(".md")) {
      try {
        const rawContent = await zipEntry.async("string");
        frontmatterData = parseFrontmatter(rawContent);
        content = stripFrontmatter(rawContent);
      } catch {
        content = "";
      }
    }

    // Depth-based nodeType inference
    const depth = parts.length - 1;
    let nodeType: EditorNode["nodeType"];
    if (!isDirectory && name.endsWith(".md")) {
      nodeType = "interpEntity";
    } else if (isDirectory) {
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
          nodeType = "lawEntity"; // fallback
          break;
      }
    } else {
      nodeType = "interpEntity";
    }

    const parentId = parentPath === "" ? null : (idMap.get(parentPath) ?? null);

    const node: EditorNode = {
      id: nodeId,
      name,
      type: isDirectory ? "folder" : "file",
      parentId,
      nodeType,
      content,
      frontmatter: frontmatterData,
      inheritedAttributes: {},
      inheritedSources: [],
      children: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    newNodes.set(nodeId, node);
    idMap.set(normalizedPath, nodeId);

    if (parentId !== null) {
      const parent = newNodes.get(parentId);
      if (parent) {
        parent.children.push(nodeId);
      }
    }

    if (depth === 0 && isDirectory) {
      topLevelFolderIds.push(nodeId);
    }

    if (totalEntries > 0) {
      onProgress?.((i + 1) / totalEntries);
    }
  }

  // Use top-level folder IDs as roots; fall back to any root-level entries
  const rootIds =
    topLevelFolderIds.length > 0
      ? topLevelFolderIds
      : [...newNodes.keys()].filter(
          (id) => newNodes.get(id)?.parentId === null,
        );

  return { nodes: newNodes, rootIds };
}
