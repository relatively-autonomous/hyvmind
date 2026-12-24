import { useQueries, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type {
  PublishedSourceGraphMeta as BackendPublishedSourceGraphMeta,
  GraphData,
} from "../backend.d";
import { useSharedActor } from "../providers/ActorProvider";
import { fetchPublishedGraphData } from "../utils/publishedGraphData";

// ---------------------------------------------------------------------------
// Types — re-exported for consumers
// ---------------------------------------------------------------------------

// Re-export the generated type so pages can import from this hook file
export type PublishedSourceGraphMeta = BackendPublishedSourceGraphMeta;

// The backend type uses Principal for creator; the generated bindings handle
// the Principal↔string conversion, so ExtensionEntry fields are bigints.
export type { ExtensionEntry } from "../backend.d";

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

/**
 * Fetches all published source graph metadata.
 * (Renamed from usePublishedSourceGraphs)
 */
export function usePublishedGraphMetas() {
  const { actor, isFetching } = useBackendActor();

  return useQuery<PublishedSourceGraphMeta[]>({
    queryKey: ["publishedGraphMetas"],
    queryFn: async () => {
      if (!actor) return [];
      return actor.getAllPublishedSourceGraphs();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useBackendActor() {
  return useSharedActor();
}

/**
 * Fetches the full GraphData for a single published source graph.
 * Returns null when the id is null or when the backend returns an empty optional.
 * (Renamed from usePublishedSourceGraph)
 */
export function usePublishedGraphData(id: string | null, enabled = true) {
  const { actor, isFetching } = useBackendActor();
  const [progress, setProgress] = useState(0);
  const requestIdRef = useRef(0);

  // Reset progress when switching to a different graph.
  // biome-ignore lint/correctness/useExhaustiveDependencies: id is intentionally the trigger
  useEffect(() => {
    requestIdRef.current += 1;
    setProgress(0);
  }, [id]);

  const query = useQuery<GraphData | null>({
    queryKey: ["publishedGraphData", id],
    queryFn: async (): Promise<GraphData | null> => {
      if (!actor || !id) return null;
      const requestId = ++requestIdRef.current;
      setProgress(0);
      return fetchPublishedGraphData(actor, id, (percent) => {
        if (requestIdRef.current === requestId) setProgress(percent);
      });
    },
    enabled: enabled && !!actor && !isFetching && !!id,
  });

  return { ...query, progress };
}

/**
 * Fetches full GraphData for ALL published graphs in parallel.
 * Returns the raw useQueries result array alongside the metadata list
 * so callers can track per-graph loading status.
 */
export function useAllPublishedGraphDatas(enabled = true) {
  const { actor, isFetching } = useBackendActor();
  const { data: metas } = usePublishedGraphMetas();

  const queries = useQueries({
    queries: (metas ?? []).map((meta) => ({
      queryKey: ["publishedGraphData", meta.id] as const,
      queryFn: async (): Promise<GraphData | null> => {
        if (!actor) return null;
        return fetchPublishedGraphData(actor, meta.id);
      },
      enabled: enabled && !!actor && !isFetching && metas !== undefined,
    })),
  });

  return { queries, metas };
}
