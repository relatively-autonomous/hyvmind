import { useEffect, useMemo, useRef, useState } from "react";
import type { GraphData } from "../backend.d";
import ArtworkModal from "../components/ArtworkModal";
import FilterPanel from "../components/FilterPanel";
import GraphFuzzyFinder, {
  type SearchableItem,
} from "../components/GraphFuzzyFinder";
import OntologyModal from "../components/OntologyModal";
import PublicNodeDetailsPanel from "../components/PublicNodeDetailsPanel";
import SaveGraphDialog from "../components/SaveGraphDialog";
import SourceGraphDiagram from "../components/SourceGraphDiagram";
import type { PublishedSourceGraphMeta as BasePublishedSourceGraphMeta } from "../hooks/usePublicGraphs";
import {
  usePublishedGraphData,
  usePublishedGraphMetas,
} from "../hooks/usePublicGraphs";
import type { SourceGraph, SourceNode } from "../types/sourceGraph";
import { graphDataToSourceGraph } from "../utils/graphDataConverter";
import { computeVisibleNodeIds, isAllVisible } from "../utils/graphVisibility";
import { generateFullSourceGraphTurtle } from "../utils/sourceGraphOntologyTurtle";

// artworkDataUrl is included in the generated bindings as string | undefined
type PublishedSourceGraphMeta = BasePublishedSourceGraphMeta;

// ---------------------------------------------------------------------------
// Filter state
// ---------------------------------------------------------------------------

const ALL_NODE_TYPES = new Set([
  "curation",
  "swarm",
  "location",
  "lawEntity",
  "interpEntity",
]);

interface FilterState {
  searchText: string;
  visibleNodeTypes: Set<string>;
  isCollapsed: boolean;
  attributeFilterText?: string;
}

const defaultFilterState = (): FilterState => ({
  searchText: "",
  visibleNodeTypes: new Set(ALL_NODE_TYPES),
  isCollapsed: false,
  attributeFilterText: undefined,
});

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function principalText(p: unknown): string {
  return typeof (p as { toText?: () => string }).toText === "function"
    ? (p as { toText: () => string }).toText()
    : String(p);
}

function fmtPrincipal(p: unknown): string {
  const text = principalText(p);
  if (text.length <= 22) return text;
  return `${text.slice(0, 10)}…${text.slice(-6)}`;
}

function authorLabel(
  name: string | null | undefined,
  principal: unknown,
): string {
  const principalStr = principalText(principal);
  const short = fmtPrincipal(principalStr);
  const trimmedName = (name ?? "").trim();
  if (!trimmedName || trimmedName === principalStr) return short;
  return `${trimmedName} (${short})`;
}

function Spinner() {
  return (
    <div className="flex flex-1 items-center justify-center min-h-0">
      <div
        className="w-6 h-6 border-2 border-border border-t-foreground rounded-full"
        style={{ animation: "spin 0.8s linear infinite" }}
        aria-label="Loading"
      />
    </div>
  );
}

interface GraphCardWithSaveProps {
  curationName: string;
  meta: PublishedSourceGraphMeta;
  onView: (id: string) => void;
  onSave?: (graphId: string) => void;
}

function GraphCardWithSave({ meta, onView, onSave }: GraphCardWithSaveProps) {
  const ms = Number(meta.publishedAt) / 1_000_000;
  const date = new Date(ms).toLocaleDateString();
  const [showArtworkModal, setShowArtworkModal] = useState(false);
  const artworkUrl = meta.artworkDataUrl;
  const crossRefEdges =
    Number(meta.edgeCount) - Number(meta.hierarchyEdgeCount ?? 0n);
  const hierarchyEdges = Number(meta.hierarchyEdgeCount ?? 0n);
  const authorsByPrincipal = new Map<
    string,
    { principal: unknown; name: string }
  >();
  const addAuthor = (principal: unknown, name: string) => {
    const key = principalText(principal);
    if (!authorsByPrincipal.has(key)) {
      authorsByPrincipal.set(key, { principal, name });
    }
  };
  addAuthor(meta.creator, meta.creatorName);
  for (const entry of meta.extensionLog) {
    addAuthor(entry.extendedBy, entry.extendedByName);
  }
  const authors = Array.from(authorsByPrincipal.values());

  return (
    <div
      className="border border-border bg-card p-4 rounded-sm mb-2"
      data-ocid="public_graph.card"
    >
      {/* Authors */}
      <div className="font-mono text-xs text-muted-foreground mb-0.5">
        Authors:{" "}
        {authors.map((author, i) => (
          <span
            key={principalText(author.principal)}
            title={principalText(author.principal)}
          >
            {i > 0 && ", "}
            {authorLabel(author.name, author.principal)}
          </span>
        ))}
      </div>

      {/* Core line */}
      <div className="font-mono text-xs text-muted-foreground mb-1 flex flex-wrap items-baseline gap-x-2">
        <span title={principalText(meta.creator)}>
          Core &mdash; {authorLabel(meta.creatorName, meta.creator)} &mdash;{" "}
          {date}
        </span>
        {meta.comment && (
          <span
            className="text-foreground font-semibold"
            data-ocid="public_graph.core_comment"
          >
            &ldquo;{meta.comment}&rdquo;
          </span>
        )}
      </div>

      {/* Stats */}
      <div className="font-mono text-xs text-muted-foreground mb-2">
        <span data-ocid="public_graph.stats">
          {Number(meta.nodeCount)} nodes, {Number(meta.edgeCount)} edges (
          {crossRefEdges} cross-ref, {hierarchyEdges} hierarchy)
        </span>
      </div>

      {/* Extensions */}
      {meta.extensionLog.length > 0 && (
        <ul className="mb-2 space-y-0.5 pl-2 border-l border-border">
          {meta.extensionLog.map((entry, i) => {
            const extMs = Number(entry.extendedAt) / 1_000_000;
            const extDate = new Date(extMs).toLocaleDateString();
            return (
              <li
                key={String(entry.extendedAt)}
                className="font-mono text-xs text-muted-foreground"
              >
                Extension #{i + 1} &mdash;{" "}
                <span title={principalText(entry.extendedBy)}>
                  {authorLabel(entry.extendedByName, entry.extendedBy)}
                </span>{" "}
                {entry.comment && (
                  <span
                    className="text-foreground font-semibold"
                    data-ocid={`public_graph.extension_comment.${i}`}
                  >
                    &ldquo;{entry.comment}&rdquo;{" "}
                  </span>
                )}
                &mdash; {extDate} &mdash; +{Number(entry.addedNodes)} nodes, +
                {Number(entry.addedEdges)} edges
              </li>
            );
          })}
        </ul>
      )}

      {/* Actions */}
      <div className="flex items-center gap-2 mt-2">
        <button
          type="button"
          onClick={() => setShowArtworkModal(true)}
          disabled={!artworkUrl}
          className="border border-border px-2 py-1 font-mono text-xs text-foreground hover:bg-secondary transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          data-ocid="public_graph.artwork_thumbnail"
          aria-label={
            artworkUrl ? `View terrain for ${meta.name}` : "Terrain generating"
          }
        >
          {artworkUrl ? "Terrain" : "Generating."}
        </button>
        <button
          type="button"
          onClick={() => onView(meta.id)}
          className="border border-border px-3 py-1 font-mono text-xs text-foreground hover:bg-secondary transition-colors"
          data-ocid="public_graph.view_button"
        >
          View Graph
        </button>
        {onSave && (
          <button
            type="button"
            onClick={() => onSave(meta.id)}
            className="border border-primary bg-primary/10 px-3 py-1 font-mono text-xs text-primary hover:bg-primary/20 transition-colors"
            data-ocid="public_graph.save_button"
          >
            Save
          </button>
        )}
      </div>

      {showArtworkModal && artworkUrl && (
        <ArtworkModal
          artworkUrl={artworkUrl}
          graphName={meta.name}
          onClose={() => setShowArtworkModal(false)}
        />
      )}
    </div>
  );
}

interface GraphCardGroupProps {
  curationName: string;
  graphs: PublishedSourceGraphMeta[];
  onView: (id: string) => void;
  onSave?: (graphId: string) => void;
}

function GraphCardGroup({
  curationName,
  graphs,
  onView,
  onSave,
}: GraphCardGroupProps) {
  return (
    <div data-ocid="graph_card_group.section">
      <h3 className="text-sm font-bold text-foreground mb-2 mt-4 font-mono">
        {curationName}
      </h3>
      {graphs.map((g) => (
        <GraphCardWithSave
          key={g.id}
          curationName={curationName}
          meta={g}
          onView={onView}
          onSave={onSave}
        />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Graph detail view (shown when a graph is selected)
// ---------------------------------------------------------------------------

interface GraphDetailProps {
  selectedId: string;
  graphs: PublishedSourceGraphMeta[];
  onBack: () => void;
  filterStatesRef: React.MutableRefObject<Map<string, FilterState>>;
}

function GraphDetail({
  selectedId,
  graphs,
  onBack,
  filterStatesRef,
}: GraphDetailProps) {
  const {
    data: graphData,
    isLoading,
    progress,
  } = usePublishedGraphData(selectedId);
  const meta = graphs.find((g) => g.id === selectedId);
  const graphName = meta?.name ?? "Graph";
  const [selectedNode, setSelectedNode] = useState<SourceNode | null>(null);
  const [ontologyTurtle, setOntologyTurtle] = useState<string | null>(null);
  const [copiedOntology, setCopiedOntology] = useState(false);
  const [diagramVisibleCount, setDiagramVisibleCount] = useState<number | null>(
    null,
  );
  const [hasExpandedNodes, setHasExpandedNodes] = useState(false);
  const [resetToken, setResetToken] = useState(0);

  const handleOntology = () => {
    if (!convertedGraph) return;
    const turtle = generateFullSourceGraphTurtle(convertedGraph);
    setOntologyTurtle(turtle);
    setCopiedOntology(false);
  };

  const handleCopyOntology = () => {
    if (!ontologyTurtle) return;
    navigator.clipboard.writeText(ontologyTurtle);
    setCopiedOntology(true);
    setTimeout(() => setCopiedOntology(false), 2000);
  };

  // Memoize converted graph to stabilize object reference
  const convertedGraph = useMemo(
    () =>
      graphData
        ? graphDataToSourceGraph(graphData as GraphData, graphName, selectedId)
        : null,
    // graphName changes when meta loads but selectedId is the real cache key
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [graphData, graphName, selectedId],
  );

  // Stabilize: public graph data never changes after initial load, so cache
  // the first successful convertedGraph per selectedId. This prevents the
  // duplicate fetch from useActor's refetchQueries from producing a different
  // object reference that would restart the force simulation unnecessarily.
  const stableGraphRef = useRef<SourceGraph | null>(null);
  const stableIdRef = useRef<string | null>(null);

  if (convertedGraph && stableIdRef.current !== selectedId) {
    stableIdRef.current = selectedId;
    stableGraphRef.current = convertedGraph;
  }

  const currentGraph =
    stableIdRef.current === selectedId ? stableGraphRef.current : null;

  const searchOptions = useMemo(
    () =>
      currentGraph
        ? Array.from(new Set(currentGraph.nodes.map((n) => n.name)))
        : [],
    [currentGraph],
  );

  // ---------------------------------------------------------------------------
  // Filter state — per-graph persistence
  // ---------------------------------------------------------------------------
  const [filterState, setFilterState] = useState<FilterState>(() => {
    return filterStatesRef.current.get(selectedId) ?? defaultFilterState();
  });

  // Keep ref always current for saving on unmount / id change
  const filterStateRef = useRef(filterState);
  useEffect(() => {
    filterStateRef.current = filterState;
  }, [filterState]);

  // Save state on unmount
  useEffect(() => {
    const ref = filterStatesRef;
    const id = selectedId;
    return () => {
      ref.current.set(id, filterStateRef.current);
    };
  }, [selectedId, filterStatesRef]);

  // ---------------------------------------------------------------------------
  // Fit-to-visible
  // ---------------------------------------------------------------------------
  const fitFnRef = useRef<(() => void) | null>(null);
  const handleFitToVisible = () => {
    fitFnRef.current?.();
  };
  const handleFitRegister = (fn: () => void) => {
    fitFnRef.current = fn;
  };

  // ---------------------------------------------------------------------------
  // Visible node count for FilterPanel
  // ---------------------------------------------------------------------------
  const visibleNodeCount = useMemo(() => {
    if (!convertedGraph) return 0;
    const filters = {
      searchText: filterState.searchText,
      visibleNodeTypes: filterState.visibleNodeTypes,
      attributeFilterText: filterState.attributeFilterText,
    };
    if (isAllVisible(filters)) return convertedGraph.nodes.length;
    return computeVisibleNodeIds(convertedGraph, filters).size;
  }, [
    convertedGraph,
    filterState.searchText,
    filterState.visibleNodeTypes,
    filterState.attributeFilterText,
  ]);

  return (
    <div className="flex flex-col h-full bg-background font-mono">
      <div className="flex items-center gap-2 px-4 py-2 h-11 border-b border-dashed border-border bg-card shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="font-mono text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
          data-ocid="public_graph.back_button"
        >
          ← Back to Graphs
        </button>
        <span className="font-mono text-sm text-foreground font-semibold">
          {graphName}
        </span>
      </div>

      {isLoading && (
        <div
          className="flex flex-1 items-center justify-center px-6"
          data-ocid="public_graph.loading_state"
        >
          <div className="w-full max-w-xs flex flex-col gap-2">
            <span className="font-mono text-xs text-muted-foreground">
              {progress > 0
                ? `Fetching graph… ${progress}%`
                : "Preparing graph… 0%"}
            </span>
            <div
              className="h-1.5 w-full overflow-hidden rounded-sm bg-secondary"
              role="progressbar"
              tabIndex={0}
              aria-label="Loading graph progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
            >
              <div
                className="h-full bg-primary transition-[width] duration-300 ease-out"
                style={{ width: `${Math.max(progress, 4)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {!isLoading && currentGraph && (
        <div className="flex flex-1 min-h-0">
          <div className="flex-1 min-w-0 min-h-0">
            <SourceGraphDiagram
              graph={currentGraph}
              graphId={selectedId}
              onNodeClick={setSelectedNode}
              searchText={filterState.searchText}
              visibleNodeTypes={filterState.visibleNodeTypes}
              attributeFilterText={filterState.attributeFilterText}
              onFitToVisible={handleFitRegister}
              onClearSearch={() =>
                setFilterState((prev) =>
                  prev.searchText ? { ...prev, searchText: "" } : prev,
                )
              }
              onVisibleNodeCountChange={setDiagramVisibleCount}
              onExpandedStateChange={setHasExpandedNodes}
              resetToken={resetToken}
            />
          </div>
          <FilterPanel
            searchText={filterState.searchText}
            onSearchChange={(text) =>
              setFilterState((prev) => ({ ...prev, searchText: text }))
            }
            searchOptions={searchOptions}
            visibleNodeTypes={filterState.visibleNodeTypes}
            onNodeTypesChange={(types) =>
              setFilterState((prev) => ({ ...prev, visibleNodeTypes: types }))
            }
            attributeFilterText={filterState.attributeFilterText ?? ""}
            onAttributeFilterChange={(text) =>
              setFilterState((prev) => ({
                ...prev,
                attributeFilterText: text || undefined,
              }))
            }
            totalNodes={currentGraph.nodes.length}
            visibleNodes={diagramVisibleCount ?? visibleNodeCount}
            hasExpandedNodes={hasExpandedNodes}
            onReset={() => {
              setFilterState(defaultFilterState());
              setResetToken((t) => t + 1);
            }}
            onFitToVisible={handleFitToVisible}
            isCollapsed={filterState.isCollapsed}
            onToggleCollapsed={() =>
              setFilterState((prev) => ({
                ...prev,
                isCollapsed: !prev.isCollapsed,
              }))
            }
            onOntology={handleOntology}
          />
        </div>
      )}

      {!isLoading && !convertedGraph && (
        <div className="flex flex-1 items-center justify-center">
          <span
            className="font-mono text-xs text-muted-foreground"
            data-ocid="public_graph.error_state"
          >
            Graph data unavailable.
          </span>
        </div>
      )}

      {selectedNode && (
        <PublicNodeDetailsPanel
          node={selectedNode}
          onClose={() => setSelectedNode(null)}
        />
      )}

      {ontologyTurtle && (
        <OntologyModal
          turtle={ontologyTurtle}
          onClose={() => setOntologyTurtle(null)}
          onCopy={handleCopyOntology}
          copied={copiedOntology}
          graphName={graphName}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function PublicGraphView({
  isLanding = false,
}: { isLanding?: boolean }) {
  const { data: graphs = [], isLoading, error } = usePublishedGraphMetas();
  const [selectedGraphId, setSelectedGraphId] = useState<string | null>(null);
  const [savingGraphId, setSavingGraphId] = useState<string | null>(null);
  const [searchSelectKey, setSearchSelectKey] = useState(0);

  // Per-graph filter state persistence — survives navigation between graphs
  const filterStatesRef = useRef<Map<string, FilterState>>(new Map());

  const handleFuzzySelect = (item: SearchableItem) => {
    let attributeFilterText: string | undefined;
    let searchText = "";

    if (item.type === "node" && item.node) {
      searchText = item.node.name;
    } else if (item.type === "edge" && item.sourceName) {
      // The target endpoint shows up as an immediate neighbour
      searchText = item.sourceName;
    } else if (item.type === "attribute" && item.nodeName) {
      searchText = item.nodeName;
      attributeFilterText = `${item.key}${item.value ? `:${item.value}` : ""}`;
    }

    filterStatesRef.current.set(item.graphId, {
      ...defaultFilterState(),
      ...(attributeFilterText && { attributeFilterText }),
      searchText,
    });

    setSelectedGraphId(item.graphId);
    setSearchSelectKey((k) => k + 1);
  };

  const handleViewGraph = (id: string) => {
    setSelectedGraphId(id);
  };

  const savingGraphData = usePublishedGraphData(savingGraphId);
  const savingMeta = graphs.find((g) => g.id === savingGraphId);

  // ------------------------------------------------------------------
  // Loading / error states
  // ------------------------------------------------------------------
  if (isLoading) {
    return (
      <div
        className="flex flex-col h-full bg-background font-mono"
        data-ocid="public_graphs.loading_state"
      >
        <Spinner />
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="flex flex-1 items-center justify-center"
        data-ocid="public_graphs.error_state"
      >
        <span className="font-mono text-xs text-destructive">
          Failed to load public graphs.
        </span>
      </div>
    );
  }

  // ------------------------------------------------------------------
  // Graph detail view
  // ------------------------------------------------------------------
  if (selectedGraphId) {
    return (
      <GraphDetail
        key={`${selectedGraphId}-${searchSelectKey}`}
        selectedId={selectedGraphId}
        graphs={graphs}
        onBack={() => setSelectedGraphId(null)}
        filterStatesRef={filterStatesRef}
      />
    );
  }

  // ------------------------------------------------------------------
  // List view — grouped by curation name
  // ------------------------------------------------------------------

  // Group graphs by curation name (graph.name)
  const byCreator = new Map<string, PublishedSourceGraphMeta[]>();
  for (const g of graphs) {
    const existing = byCreator.get(g.name) ?? [];
    existing.push(g);
    byCreator.set(g.name, existing);
  }

  // Sort curation names alphabetically
  const sortedCreators = [...byCreator.keys()].sort((a, b) =>
    a.localeCompare(b),
  );

  // Sort each curation's graphs by publishedAt descending (bigint)
  for (const [curationName, gs] of byCreator) {
    byCreator.set(
      curationName,
      [...gs].sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1)),
    );
  }

  const containerClass = "flex flex-col h-full bg-background font-mono";

  return (
    <div className={containerClass} data-ocid="public_graphs.page">
      {/* Header bar */}
      <div className="flex items-center gap-2 px-4 py-2 h-11 border-b border-dashed border-border bg-card shrink-0">
        <span className="text-sm font-semibold text-foreground mr-auto">
          Public Graphs
        </span>
        <GraphFuzzyFinder onSelect={handleFuzzySelect} />
      </div>

      {/* Save dialog */}
      {savingGraphId && savingGraphData.data && savingMeta && (
        <SaveGraphDialog
          isOpen={true}
          onClose={() => setSavingGraphId(null)}
          graphName={savingMeta.name}
          graphData={savingGraphData.data}
          graphId={savingGraphId}
          meta={savingMeta}
        />
      )}

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-auto px-4 py-4">
        {graphs.length === 0 ? (
          <div data-ocid="public_graphs.empty_state" />
        ) : (
          <div className="space-y-1" data-ocid="public_graphs.list">
            {sortedCreators.map((curationName) => {
              const gs = byCreator.get(curationName) ?? [];
              return (
                <GraphCardGroup
                  key={curationName}
                  curationName={curationName}
                  graphs={gs}
                  onView={handleViewGraph}
                  onSave={isLanding ? undefined : (id) => setSavingGraphId(id)}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
