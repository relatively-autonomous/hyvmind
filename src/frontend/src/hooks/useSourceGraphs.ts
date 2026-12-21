import { useCallback, useEffect, useState } from "react";
import type {
  SourceGraph,
  SourceGraphsStore,
  SourceNode,
} from "../types/sourceGraph";
import {
  getActiveSourceGraphId,
  getAllSourceGraphs,
  putSourceGraph,
  removeSourceGraph,
  setActiveSourceGraphId,
} from "../utils/hyvmindStorage";

const LEGACY_STORAGE_KEY = "source_graphs";

function readLegacyStore(): SourceGraphsStore {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return { graphs: [], activeGraphId: null };
    const parsed = JSON.parse(raw) as SourceGraphsStore;
    return {
      graphs: Array.isArray(parsed?.graphs) ? parsed.graphs : [],
      activeGraphId: parsed?.activeGraphId ?? null,
    };
  } catch {
    return { graphs: [], activeGraphId: null };
  }
}

// ---------------------------------------------------------------------------
// Singleton store — shared across all hook instances in the same tab.
// Seeded synchronously from legacy localStorage for instant first paint, then
// hydrated from IndexedDB (the authoritative store) asynchronously.
// ---------------------------------------------------------------------------

let globalStore: SourceGraphsStore = readLegacyStore();
const listeners = new Set<() => void>();
function notify() {
  for (const fn of listeners) fn();
}

let hydratePromise: Promise<void> | null = null;

async function hydrateStore(): Promise<void> {
  try {
    const idbGraphs = await getAllSourceGraphs();
    let activeId = await getActiveSourceGraphId();
    const legacy = readLegacyStore();
    const graphsById = new Map(idbGraphs.map((g) => [g.id, g]));

    // One-time migration of legacy localStorage graphs into IndexedDB.
    for (const graph of legacy.graphs) {
      if (!graphsById.has(graph.id)) {
        await putSourceGraph(graph);
        graphsById.set(graph.id, graph);
      }
    }
    if (activeId === null && legacy.activeGraphId) {
      activeId = legacy.activeGraphId;
      await setActiveSourceGraphId(activeId);
    }
    if (localStorage.getItem(LEGACY_STORAGE_KEY) !== null) {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    }

    const graphs = Array.from(graphsById.values());
    if (graphs.length > 0 || activeId !== null) {
      globalStore = {
        graphs,
        activeGraphId: activeId ?? globalStore.activeGraphId,
      };
      notify();
    }
  } catch (e) {
    console.warn(
      "[sourceGraphs] IndexedDB unavailable; using in-memory state only.",
      e,
    );
  }
}

function ensureHydrated(): Promise<void> {
  if (!hydratePromise) hydratePromise = hydrateStore();
  return hydratePromise;
}

// Start hydration immediately on module load.
void ensureHydrated();

export function getSourceGraphsSnapshot(): SourceGraph[] {
  return globalStore.graphs;
}

export function getActiveSourceGraphIdSnapshot(): string | null {
  return globalStore.activeGraphId;
}

export default function useSourceGraphs() {
  const [, forceUpdate] = useState(0);

  // Subscribe / unsubscribe on mount / unmount
  useEffect(() => {
    const fn = () => forceUpdate((n) => n + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);

  const saveGraph = useCallback(async (graph: SourceGraph) => {
    await ensureHydrated();
    const existingIndex = globalStore.graphs.findIndex(
      (g) => g.id === graph.id,
    );
    const newGraphs =
      existingIndex >= 0
        ? globalStore.graphs.map((g, i) => (i === existingIndex ? graph : g))
        : [...globalStore.graphs, graph];
    try {
      await putSourceGraph(graph);
    } catch (e) {
      throw new Error(
        `Failed to save graph to browser storage: ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
    globalStore = {
      graphs: newGraphs,
      activeGraphId: globalStore.activeGraphId,
    };
    notify();
  }, []);

  const deleteGraph = useCallback(async (id: string) => {
    await ensureHydrated();
    await removeSourceGraph(id);
    globalStore = {
      graphs: globalStore.graphs.filter((g) => g.id !== id),
      activeGraphId:
        globalStore.activeGraphId === id ? null : globalStore.activeGraphId,
    };
    notify();
  }, []);

  const setActiveGraph = useCallback(async (id: string | null) => {
    await ensureHydrated();
    await setActiveSourceGraphId(id);
    globalStore = { ...globalStore, activeGraphId: id };
    notify();
  }, []);

  const updateNode = useCallback(
    async (
      graphId: string,
      nodeName: string,
      updates: Partial<SourceNode>,
      nodeId?: string,
    ) => {
      await ensureHydrated();
      let updatedGraph: SourceGraph | null = null;
      const graphs = globalStore.graphs.map((g) => {
        if (g.id !== graphId) return g;
        updatedGraph = {
          ...g,
          nodes: g.nodes.map((n) =>
            (nodeId && n.id === nodeId) || n.name === nodeName
              ? { ...n, ...updates }
              : n,
          ),
        };
        return updatedGraph;
      });
      if (updatedGraph) {
        await putSourceGraph(updatedGraph);
      }
      globalStore = { ...globalStore, graphs };
      notify();
    },
    [],
  );

  const loadGraphs = useCallback((): SourceGraph[] => {
    void ensureHydrated();
    return globalStore.graphs;
  }, []);

  return {
    graphs: globalStore.graphs,
    activeGraphId: globalStore.activeGraphId,
    loadGraphs,
    saveGraph,
    deleteGraph,
    setActiveGraph,
    updateNode,
  };
}
