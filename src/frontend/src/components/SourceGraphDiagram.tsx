// @ts-ignore – force-graph ships as a class; the .d.ts types it correctly
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
} from "d3-force-3d";
import ForceGraph from "force-graph";
import type { LinkObject, NodeObject } from "force-graph";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getVariant } from "../lib/themes";
import type { SourceRef } from "../types/sourceGraph";
import type { SourceGraph, SourceNode } from "../types/sourceGraph";
import { computeVisibleNodeIds, isAllVisible } from "../utils/graphVisibility";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface FGNode extends NodeObject {
  id: string;
  name: string;
  nodeType: string;
  content?: string;
  parentName?: string;
  attributes?: Record<string, unknown>;
  sources?: SourceRef[];
}

interface FGLink extends LinkObject<FGNode> {
  label?: string;
  edgeType?: string;
}

// Use the class constructor signature directly — no unsafe cast needed
type FGInstance = InstanceType<typeof ForceGraph<FGNode, FGLink>>;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const NODE_COLORS: Record<string, string> = {
  curation: "#4a9eff",
  swarm: "#ff7f50",
  location: "#90EE90",
  lawEntity: "#FFD700",
  interpEntity: "#DA70D6",
};

const BG_DARK = "#0a0a0a";
const BG_LIGHT = "#f5f5f5";

// Touch long-press: hold on a node to open its details (touch equivalent of
// desktop right-click). Movement beyond the tolerance cancels it (pan/scroll).
const LONG_PRESS_MS = 500;
const LONG_PRESS_MOVE_TOLERANCE = 10;
const NODE_HIT_RADIUS_PX = 14;
const LINK_HIT_RADIUS_PX = 6;
const CLICK_MOVE_TOLERANCE = 5;

// Visual-only expand/collapse easing (does not touch node positions/forces).
const EXPAND_TWEEN_MS = 700;
const EXPAND_STAGGER_MS = 0;
const COLLAPSE_TWEEN_MS = 700;
const COLLAPSE_STAGGER_MS = 0;

const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

function neighborIdsForNode(nodeId: string, links: FGLink[]): Set<string> {
  const neighborIds = new Set<string>();
  neighborIds.add(nodeId);
  for (const link of links) {
    const srcId = String(
      typeof link.source === "object" ? link.source.id : link.source,
    );
    const tgtId = String(
      typeof link.target === "object" ? link.target.id : link.target,
    );
    if (srcId === nodeId) neighborIds.add(tgtId);
    if (tgtId === nodeId) neighborIds.add(srcId);
  }
  return neighborIds;
}

interface NodeVisual {
  scale: number;
  alpha: number;
}

interface VisualTween {
  ids: Set<string>;
  cancel: () => void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

interface SourceGraphDiagramProps {
  graph: SourceGraph;
  width?: number;
  height?: number;
  onNodeClick?: (node: SourceNode) => void;
  graphId?: string;
  searchText?: string;
  visibleNodeTypes?: Set<string>;
  attributeFilterText?: string;
  onFitToVisible?: (fitFn: () => void) => void;
  /** Open collapsed to the top-level root(s) and expand/collapse children by
   * clicking nodes. Only the visible subtree is fed to the force simulation. */
  collapsible?: boolean;
  /** Called when the user expands/collapses a node while a search filter is
   * active: the search filter should be cleared (expansion starts from the
   * filtered view's current state). */
  onClearSearch?: () => void;
  /** Reports whether any nodes are currently expanded (used to enable reset). */
  onExpandedStateChange?: (hasExpanded: boolean) => void;
  /** Increment to collapse the tree back to the root and reset transitions. */
  resetToken?: number;
  /** Called whenever the number of currently displayed (expanded + filtered)
   * nodes changes. */
  onVisibleNodeCountChange?: (count: number) => void;
}

export function SourceGraphDiagram({
  graph,
  width,
  height,
  onNodeClick,
  graphId,
  searchText,
  visibleNodeTypes,
  attributeFilterText,
  onFitToVisible,
  collapsible = true,
  onClearSearch,
  onExpandedStateChange,
  resetToken = 0,
  onVisibleNodeCountChange,
}: SourceGraphDiagramProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<FGInstance | null>(null);
  const { resolvedTheme } = useTheme();
  // Long-press (touch) gesture state
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{
    x: number;
    y: number;
    pointerId: number;
  } | null>(null);
  const longPressHandledRef = useRef(false);
  const nodeVisualRef = useRef<Map<string, NodeVisual>>(new Map());
  const activeTweensRef = useRef<Set<VisualTween>>(new Set());
  const activePositionTweensRef = useRef<Set<VisualTween>>(new Set());
  const transitionAnimatingRef = useRef(false);
  const pauseNextPushRef = useRef(false);
  const pendingResetCenterRef = useRef(false);
  const pendingExpandTransitionRef = useRef<{
    nodeId: string;
    childIds: string[];
    targets: Map<string, { x: number; y: number }>;
    durationMs: number;
  } | null>(null);
  const collapsibleRef = useRef(collapsible);
  collapsibleRef.current = collapsible;

  const graphKey = graphId ?? graph.id;

  // Collapsible tree state: which nodes currently have their direct children
  // revealed. Starts empty, so only the root(s) are visible on open.
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const expandedIdsRef = useRef(expandedIds);
  expandedIdsRef.current = expandedIds;

  const prevGraphKeyRef = useRef(graphKey);
  useEffect(() => {
    if (prevGraphKeyRef.current !== graphKey) {
      prevGraphKeyRef.current = graphKey;
      for (const tween of activeTweensRef.current) tween.cancel();
      activeTweensRef.current.clear();
      for (const tween of activePositionTweensRef.current) tween.cancel();
      activePositionTweensRef.current.clear();
      nodeVisualRef.current.clear();
      transitionAnimatingRef.current = false;
      pendingExpandTransitionRef.current = null;
      pauseNextPushRef.current = false;
      pendingResetCenterRef.current = false;
      setExpandedIds(new Set());
    }
  }, [graphKey]);

  const prevResetTokenRef = useRef(resetToken);
  useEffect(() => {
    if (prevResetTokenRef.current === resetToken) return;
    prevResetTokenRef.current = resetToken;
    for (const tween of activeTweensRef.current) tween.cancel();
    activeTweensRef.current.clear();
    for (const tween of activePositionTweensRef.current) tween.cancel();
    activePositionTweensRef.current.clear();
    nodeVisualRef.current.clear();
    transitionAnimatingRef.current = false;
    pendingExpandTransitionRef.current = null;
    pauseNextPushRef.current = false;
    pendingResetCenterRef.current = true;
    setExpandedIds(new Set());
  }, [resetToken]);

  useEffect(() => {
    onExpandedStateChange?.(expandedIds.size > 0);
  }, [expandedIds, onExpandedStateChange]);

  const childrenByParentRef = useRef<Map<string, string[]>>(new Map());
  const parentByChildRef = useRef<Map<string, string>>(new Map());
  const rootIdsRef = useRef<string[]>([]);
  const graphRef = useRef(graph);
  const skipInitialDataEffectRef = useRef(false);

  // Per-instance position cache — persists across re-renders, resets on unmount
  const positionCacheRef = useRef<
    Map<string, Map<string, { x: number; y: number }>>
  >(new Map());
  const renderedGraphIdRef = useRef<string>("");
  const graphKeyRef = useRef(graphKey);
  graphKeyRef.current = graphKey;

  // Snapshot the currently rendered node positions into the cache for the
  // graph that is on screen. Called before any data push or expand/collapse so
  // existing nodes keep their places.
  const captureCurrentPositions = useCallback(() => {
    const fg = fgRef.current;
    const renderedId = renderedGraphIdRef.current;
    if (!fg || !renderedId) return;
    const currentNodes = (
      fg.graphData() as {
        nodes?: Array<{ id: string; x?: number; y?: number }>;
      }
    ).nodes;
    if (!currentNodes || currentNodes.length === 0) return;
    let cache = positionCacheRef.current.get(renderedId);
    if (!cache) {
      cache = new Map();
      positionCacheRef.current.set(renderedId, cache);
    }
    for (const n of currentNodes) {
      if (n.id && n.x !== undefined && n.y !== undefined) {
        cache.set(n.id, { x: n.x, y: n.y });
      }
    }
  }, []);

  // Visual-only rAF tween for node scale/alpha (does not touch x/y/forces).
  const startVisualTween = useCallback(
    (
      ids: string[],
      from: NodeVisual,
      to: NodeVisual,
      duration: number,
      staggerMs: number,
      ease: (t: number) => number,
      onComplete?: () => void,
    ) => {
      if (ids.length === 0) {
        onComplete?.();
        return;
      }
      const idSet = new Set(ids);
      for (const tween of [...activeTweensRef.current]) {
        for (const id of tween.ids) {
          if (idSet.has(id)) {
            tween.cancel();
            break;
          }
        }
      }
      const items = ids.map((id, index) => {
        let v = nodeVisualRef.current.get(id);
        if (!v) {
          v = { scale: from.scale, alpha: from.alpha };
          nodeVisualRef.current.set(id, v);
        } else {
          v.scale = from.scale;
          v.alpha = from.alpha;
        }
        return { id, v, delay: index * staggerMs };
      });
      const startTime = performance.now();
      let rafId = 0;
      let cancelled = false;
      const handle: VisualTween = {
        ids: idSet,
        cancel: () => {
          cancelled = true;
          cancelAnimationFrame(rafId);
          activeTweensRef.current.delete(handle);
        },
      };
      const step = (now: number) => {
        if (cancelled) return;
        const elapsed = now - startTime;
        let allDone = true;
        for (const item of items) {
          const local = elapsed - item.delay;
          const p = local <= 0 ? 0 : Math.min(1, local / duration);
          const eased = ease(p);
          item.v.scale = from.scale + (to.scale - from.scale) * eased;
          item.v.alpha = from.alpha + (to.alpha - from.alpha) * eased;
          if (p < 1) allDone = false;
        }
        if (allDone) {
          for (const item of items) {
            item.v.scale = to.scale;
            item.v.alpha = to.alpha;
            if (to.scale === 1 && to.alpha === 1) {
              nodeVisualRef.current.delete(item.id);
            }
          }
          activeTweensRef.current.delete(handle);
          onComplete?.();
        } else {
          rafId = requestAnimationFrame(step);
        }
      };
      activeTweensRef.current.add(handle);
      rafId = requestAnimationFrame(step);
    },
    [],
  );

  // rAF tween for node positions (only used while the live engine is paused
  // during coordinated expand/collapse transitions).
  const startPositionTween = useCallback(
    (
      items: Array<{
        node: FGNode;
        from: { x: number; y: number };
        to: { x: number; y: number };
      }>,
      duration: number,
      ease: (t: number) => number,
      onComplete?: () => void,
    ) => {
      if (items.length === 0) {
        onComplete?.();
        return;
      }
      for (const tween of [...activePositionTweensRef.current]) tween.cancel();
      const idSet = new Set(items.map((item) => item.node.id));
      const startTime = performance.now();
      let rafId = 0;
      let cancelled = false;
      const handle: VisualTween = {
        ids: idSet,
        cancel: () => {
          cancelled = true;
          cancelAnimationFrame(rafId);
          activePositionTweensRef.current.delete(handle);
        },
      };
      const step = (now: number) => {
        if (cancelled) return;
        const elapsed = now - startTime;
        const p = Math.min(1, elapsed / duration);
        const eased = ease(p);
        for (const item of items) {
          item.node.x = item.from.x + (item.to.x - item.from.x) * eased;
          item.node.y = item.from.y + (item.to.y - item.from.y) * eased;
        }
        if (p >= 1) {
          for (const item of items) {
            item.node.x = item.to.x;
            item.node.y = item.to.y;
          }
          activePositionTweensRef.current.delete(handle);
          onComplete?.();
        } else {
          rafId = requestAnimationFrame(step);
        }
      };
      activePositionTweensRef.current.add(handle);
      rafId = requestAnimationFrame(step);
    },
    [],
  );

  const writePositionsToCache = useCallback(
    (positions: Map<string, { x: number; y: number }>) => {
      const id = graphKeyRef.current;
      let cache = positionCacheRef.current.get(id);
      if (!cache) {
        cache = new Map();
        positionCacheRef.current.set(id, cache);
      }
      for (const [nodeId, pos] of positions) {
        cache.set(nodeId, { x: pos.x, y: pos.y });
      }
    },
    [],
  );

  // Visible node set for a given expanded set (+ optional auto-expanded set).
  const computeVisibleIdsForExpanded = useCallback(
    (expanded: Set<string>, auto: Set<string> | null): Set<string> => {
      const visible = new Set<string>();
      const stack = [...rootIdsRef.current];
      while (stack.length > 0) {
        const cur = stack.pop()!;
        if (visible.has(cur)) continue;
        visible.add(cur);
        if (expanded.has(cur) || (auto?.has(cur) ?? false)) {
          for (const child of childrenByParentRef.current.get(cur) ?? []) {
            stack.push(child);
          }
        }
      }
      return visible;
    },
    [],
  );

  // Compute equilibrium positions for a target visible set using a headless
  // d3-force-3d simulation with the same forces as the live graph.
  const computeTransitionTargets = useCallback(
    (
      finalVisibleIds: Set<string>,
      seedChildIds: string[],
      parentId: string | null,
    ): Map<string, { x: number; y: number }> => {
      const result = new Map<string, { x: number; y: number }>();
      const graph = graphRef.current;
      const cache = positionCacheRef.current.get(graphKeyRef.current);
      const currentById = new Map(
        graphDataRef.current.nodes.map((n) => [n.id, n]),
      );
      const seedSet = new Set(seedChildIds);
      const nodesData: Array<{ id: string; x: number; y: number }> = [];
      for (const n of graph.nodes) {
        const id = n.id ?? n.name;
        if (!finalVisibleIds.has(id)) continue;
        const cached = cache?.get(id);
        const cur = currentById.get(id);
        let pos = cached;
        if (!pos && cur && cur.x !== undefined && cur.y !== undefined) {
          pos = { x: cur.x, y: cur.y };
        }
        nodesData.push({
          id,
          x: pos?.x ?? 0,
          y: pos?.y ?? 0,
        });
      }
      const byId = new Map(nodesData.map((n) => [n.id, n]));
      if (seedChildIds.length > 0 && parentId) {
        const parentPos = byId.get(parentId);
        if (parentPos) {
          let seedIndex = 0;
          for (const n of graph.nodes) {
            const id = n.id ?? n.name;
            if (!seedSet.has(id)) continue;
            const nd = byId.get(id);
            if (!nd) continue;
            const angle = seedIndex * 2.399963229728653;
            const radius = 44 + (seedIndex % 4) * 10;
            seedIndex += 1;
            nd.x = parentPos.x + Math.cos(angle) * radius;
            nd.y = parentPos.y + Math.sin(angle) * radius;
          }
        }
      }
      const linksData = graph.edges
        .filter(
          (e) => finalVisibleIds.has(e.source) && finalVisibleIds.has(e.target),
        )
        .map((e) => ({ source: e.source, target: e.target }));
      const sim = forceSimulation(nodesData)
        .velocityDecay(0.6)
        .force(
          "link",
          forceLink(linksData)
            .id((d: { id: string }) => d.id)
            .distance(75),
        )
        .force("charge", forceManyBody().strength(-400))
        .force("center", forceCenter())
        .force("collide", forceCollide(24).iterations(2))
        .stop();
      const ticks =
        nodesData.length > 1500 ? 15 : nodesData.length > 400 ? 30 : 45;
      for (let i = 0; i < ticks; i++) sim.tick();
      for (const nd of nodesData) result.set(nd.id, { x: nd.x, y: nd.y });
      return result;
    },
    [],
  );

  // Center/zoom the viewport on the clicked node, its parent and (optionally)
  // its children so the local neighborhood stays within the screen.
  const focusOnNode = useCallback(
    (
      fg: FGInstance,
      nodeId: string,
      includeChildren: boolean,
      positions: Map<string, { x: number; y: number }>,
      durationMs: number,
    ) => {
      const parentId = parentByChildRef.current.get(nodeId);
      const childIds = includeChildren
        ? (childrenByParentRef.current.get(nodeId) ?? [])
        : [];
      const focusIds = new Set<string>([nodeId]);
      if (parentId) focusIds.add(parentId);
      for (const childId of childIds) focusIds.add(childId);
      const currentById = new Map(
        graphDataRef.current.nodes.map((n) => [n.id, n]),
      );
      let minX = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (const id of focusIds) {
        const p = positions.get(id);
        const cur = currentById.get(id);
        const x = p?.x ?? cur?.x;
        const y = p?.y ?? cur?.y;
        if (x === undefined || y === undefined) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      if (!Number.isFinite(minX) || !Number.isFinite(minY)) return;
      const el = containerRef.current;
      const w = el?.clientWidth ?? fg.width();
      const h = el?.clientHeight ?? fg.height();
      const pad = 110;
      const spanX = Math.max(maxX - minX, 120);
      const spanY = Math.max(maxY - minY, 120);
      const fitZoom = Math.min(
        Math.max(w - pad * 2, 100) / spanX,
        Math.max(h - pad * 2, 100) / spanY,
      );
      const targetZoom = Math.min(1, Math.max(0.15, fitZoom));
      fg.centerAt((minX + maxX) / 2, (minY + maxY) / 2, durationMs);
      fg.zoom(targetZoom, durationMs);
    },
    [],
  );

  const startExpandTransitionAnimation = useCallback(
    (
      fg: FGInstance,
      transition: {
        nodeId: string;
        childIds: string[];
        targets: Map<string, { x: number; y: number }>;
        durationMs: number;
      },
      data: { nodes: FGNode[]; links: FGLink[] },
    ) => {
      const { nodeId, childIds, targets, durationMs } = transition;
      let remaining = 2;
      const onPartDone = () => {
        remaining -= 1;
        if (remaining > 0) return;
        writePositionsToCache(targets);
        transitionAnimatingRef.current = false;
      };
      startVisualTween(
        childIds,
        { scale: 0.5, alpha: 0 },
        { scale: 1, alpha: 1 },
        durationMs,
        EXPAND_STAGGER_MS,
        easeInOutCubic,
        onPartDone,
      );
      const positionItems = data.nodes
        .filter(
          (n) => targets.has(n.id) && n.x !== undefined && n.y !== undefined,
        )
        .map((n) => ({
          node: n,
          from: { x: n.x ?? 0, y: n.y ?? 0 },
          to: targets.get(n.id)!,
        }));
      startPositionTween(positionItems, durationMs, easeInOutCubic, onPartDone);
      focusOnNode(fg, nodeId, true, targets, durationMs);
    },
    [startVisualTween, startPositionTween, writePositionsToCache, focusOnNode],
  );

  const pushGraphData = useCallback(
    (fg: FGInstance, data: { nodes: FGNode[]; links: FGLink[] }) => {
      captureCurrentPositions();
      renderedGraphIdRef.current = graphKeyRef.current;
      const pendingExpand = pendingExpandTransitionRef.current;
      const transitionPush = Boolean(
        pendingExpand ||
          pauseNextPushRef.current ||
          transitionAnimatingRef.current,
      );
      if (transitionPush) {
        // Pause live force during coordinated transitions; positions are
        // driven by the transition tween instead.
        fg.cooldownTicks(0);
      } else {
        fg.cooldownTicks(Number.POSITIVE_INFINITY);
      }
      // Warmup ticks would pre-move nodes instantly during a transition and
      // skip the coordinated tween, so disable them for transition pushes.
      fg.warmupTicks(transitionPush ? 0 : 30);
      pauseNextPushRef.current = false;
      fg.graphData(data);
      if (pendingExpand) {
        pendingExpandTransitionRef.current = null;
        startExpandTransitionAnimation(fg, pendingExpand, data);
      }
      if (pendingResetCenterRef.current) {
        pendingResetCenterRef.current = false;
        const rootId = rootIdsRef.current[0];
        if (rootId) focusOnNode(fg, rootId, false, new Map(), 500);
      }
    },
    [captureCurrentPositions, startExpandTransitionAnimation, focusOnNode],
  );

  // Hover highlight state
  const hoveredNodeIdRef = useRef<string | null>(null);
  const neighborIdsRef = useRef<Set<string>>(new Set());

  const isDark = getVariant(resolvedTheme || "minimalist-dark") === "dark";

  // Stable refs — carry updates without recreating the graph instance
  const onNodeClickRef = useRef(onNodeClick);
  useEffect(() => {
    onNodeClickRef.current = onNodeClick;
  }, [onNodeClick]);

  // Shared node-details trigger (desktop right-click + touch long-press)
  const emitNodeDetails = useCallback((node: FGNode) => {
    if (!onNodeClickRef.current) return;
    const sourceNode: SourceNode = {
      id: node.id,
      name: node.name,
      nodeType: node.nodeType as SourceNode["nodeType"],
      content: node.content,
      parentName: node.parentName,
      attributes: node.attributes,
      sources: node.sources,
    };
    onNodeClickRef.current(sourceNode);
  }, []);

  const isDarkRef = useRef(isDark);
  useEffect(() => {
    isDarkRef.current = isDark;
    // Push background color update to existing instance on theme change
    if (fgRef.current) {
      fgRef.current.backgroundColor(isDark ? BG_DARK : BG_LIGHT);
    }
  }, [isDark]);

  // Current visible node id set + whether everything is visible — read by the
  // zoomToFit callbacks without recreating the graph instance.
  const visibleIdsRef = useRef<Set<string>>(new Set());
  const allVisibleRef = useRef(true);

  // Keep the graph prop available to the visibility effect
  useEffect(() => {
    graphRef.current = graph;
  }, [graph]);

  // Hierarchy tree derived from hierarchy edges (source = parent, target = child)
  const { childrenByParent, parentByChild, rootIds, nodeIds } = useMemo(() => {
    const childrenByParent = new Map<string, string[]>();
    const parentByChild = new Map<string, string>();
    const nodeIds = new Set<string>();
    for (const node of graph.nodes) nodeIds.add(node.id ?? node.name);
    for (const edge of graph.edges) {
      if (edge.edgeType !== "hierarchy") continue;
      if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) continue;
      if (parentByChild.has(edge.target) || edge.source === edge.target) {
        continue;
      }
      parentByChild.set(edge.target, edge.source);
      const kids = childrenByParent.get(edge.source);
      if (kids) kids.push(edge.target);
      else childrenByParent.set(edge.source, [edge.target]);
    }
    const rootIds: string[] = [];
    for (const id of nodeIds) {
      if (!parentByChild.has(id)) rootIds.push(id);
    }
    return { childrenByParent, parentByChild, rootIds, nodeIds };
  }, [graph]);

  childrenByParentRef.current = childrenByParent;
  parentByChildRef.current = parentByChild;
  rootIdsRef.current = rootIds;

  // While a text/attribute search is active, automatically expand the ancestor
  // paths of matching nodes so hidden matches become reachable.
  const autoExpandedIds = useMemo(() => {
    if (!collapsible) return null;
    const hasSearch =
      (searchText ?? "").trim().length > 0 ||
      (attributeFilterText ?? "").trim().length > 0;
    if (!hasSearch) return null;
    const matched = computeVisibleNodeIds(graph, {
      searchText,
      visibleNodeTypes,
      attributeFilterText,
    });
    const expanded = new Set<string>();
    for (const id of matched) {
      let cur = parentByChild.get(id);
      while (cur && !expanded.has(cur)) {
        expanded.add(cur);
        cur = parentByChild.get(cur);
      }
    }
    return expanded;
  }, [
    collapsible,
    graph,
    searchText,
    visibleNodeTypes,
    attributeFilterText,
    parentByChild,
  ]);

  const autoExpandedIdsRef = useRef(autoExpandedIds);
  autoExpandedIdsRef.current = autoExpandedIds;
  const searchTextRef = useRef(searchText);
  searchTextRef.current = searchText;
  const onClearSearchRef = useRef(onClearSearch);
  onClearSearchRef.current = onClearSearch;

  // Nodes in the currently expanded tree (roots + children of expanded nodes).
  // When not collapsible, every node is visible.
  const visibleTreeIds = useMemo(() => {
    if (!collapsible) return nodeIds;
    const visible = new Set<string>();
    const stack = [...rootIds];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (visible.has(id)) continue;
      visible.add(id);
      if (expandedIds.has(id) || autoExpandedIds?.has(id)) {
        for (const child of childrenByParent.get(id) ?? []) stack.push(child);
      }
    }
    return visible;
  }, [
    collapsible,
    nodeIds,
    rootIds,
    expandedIds,
    autoExpandedIds,
    childrenByParent,
  ]);

  const visibleTreeIdsRef = useRef(visibleTreeIds);
  visibleTreeIdsRef.current = visibleTreeIds;

  const collectVisibleDescendants = useCallback((id: string): string[] => {
    const out: string[] = [];
    const seen = new Set<string>([id]);
    const stack = [...(childrenByParentRef.current.get(id) ?? [])];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (seen.has(cur)) continue;
      seen.add(cur);
      out.push(cur);
      const isExpanded =
        expandedIdsRef.current.has(cur) ||
        (autoExpandedIdsRef.current?.has(cur) ?? false);
      if (isExpanded) {
        for (const child of childrenByParentRef.current.get(cur) ?? []) {
          stack.push(child);
        }
      }
    }
    return out;
  }, []);

  // Expand/collapse a node. Collapsing also drops any expanded descendants.
  // When a search filter is active, the auto-expanded ancestor path is baked
  // into the manual expansion state and the search filter is cleared, so the
  // filtered view becomes the starting state for normal tree navigation.
  // Expansion fades/scales children in; collapse fades descendants out before
  // committing the pruned tree; camera easing runs in sync.
  const toggleExpanded = useCallback(
    (id: string) => {
      if (transitionAnimatingRef.current) return;
      captureCurrentPositions();
      const searchActive = (searchTextRef.current ?? "").trim().length > 0;
      let base = expandedIdsRef.current;
      if (searchActive) {
        const auto = autoExpandedIdsRef.current;
        if (auto && auto.size > 0) {
          const merged = new Set(base);
          for (const aid of auto) merged.add(aid);
          base = merged;
        }
      }
      const next = new Set(base);
      const collapsing = next.has(id);

      if (collapsing) {
        // Only descendants fade out; the clicked node itself always stays.
        const descendants = collectVisibleDescendants(id).filter(
          (descId) => descId !== id,
        );
        const stack = [id];
        while (stack.length > 0) {
          const cur = stack.pop()!;
          next.delete(cur);
          for (const child of childrenByParentRef.current.get(cur) ?? []) {
            stack.push(child);
          }
        }
        // Make sure the clicked node's parent stays expanded so the clicked
        // node itself remains visible after collapsing its children.
        const parentId = parentByChildRef.current.get(id);
        if (parentId && !next.has(parentId)) {
          next.add(parentId);
        }
        nodeVisualRef.current.delete(id);
        if (descendants.length === 0) {
          setExpandedIds(next);
          if (searchActive) onClearSearchRef.current?.();
          return;
        }
        const fg = fgRef.current;
        if (!fg) {
          setExpandedIds(next);
          if (searchActive) onClearSearchRef.current?.();
          return;
        }
        // Compute final equilibrium positions for the remaining nodes so the
        // clicked node glides to its new sibling distance in the same timeline.
        const finalVisibleIds = computeVisibleIdsForExpanded(
          next,
          searchActive ? null : autoExpandedIdsRef.current,
        );
        const targets = computeTransitionTargets(finalVisibleIds, [], null);
        // Freeze live force while positions are driven by our tween.
        fg.cooldownTicks(0);
        transitionAnimatingRef.current = true;
        let remaining = 2;
        const onPartDone = () => {
          remaining -= 1;
          if (remaining > 0) return;
          writePositionsToCache(targets);
          for (const descId of descendants) {
            nodeVisualRef.current.delete(descId);
          }
          transitionAnimatingRef.current = false;
          pauseNextPushRef.current = true;
          setExpandedIds(next);
          if (searchActive) onClearSearchRef.current?.();
        };
        startVisualTween(
          descendants,
          { scale: 1, alpha: 1 },
          { scale: 0.35, alpha: 0 },
          COLLAPSE_TWEEN_MS,
          COLLAPSE_STAGGER_MS,
          easeInOutCubic,
          onPartDone,
        );
        const currentNodes = graphDataRef.current.nodes;
        const positionItems = currentNodes
          .filter(
            (n) =>
              finalVisibleIds.has(n.id) &&
              targets.has(n.id) &&
              n.x !== undefined &&
              n.y !== undefined,
          )
          .map((n) => ({
            node: n,
            from: { x: n.x ?? 0, y: n.y ?? 0 },
            to: targets.get(n.id)!,
          }));
        startPositionTween(
          positionItems,
          COLLAPSE_TWEEN_MS,
          easeInOutCubic,
          onPartDone,
        );
        focusOnNode(fg, id, false, targets, COLLAPSE_TWEEN_MS);
        return;
      }

      // Expanding: compute equilibrium targets for the post-expand view and
      // animate positions + child fade-in + camera together after data push.
      next.add(id);
      const kids = childrenByParentRef.current.get(id) ?? [];
      const newKids = kids.filter((kid) => !visibleTreeIdsRef.current.has(kid));
      const finalVisibleIds = computeVisibleIdsForExpanded(
        next,
        searchActive ? null : autoExpandedIdsRef.current,
      );
      const targets = computeTransitionTargets(finalVisibleIds, newKids, id);
      for (const kid of newKids) {
        nodeVisualRef.current.set(kid, { scale: 0.5, alpha: 0 });
      }
      pendingExpandTransitionRef.current = {
        nodeId: id,
        childIds: newKids,
        targets,
        durationMs: EXPAND_TWEEN_MS,
      };
      transitionAnimatingRef.current = true;
      if (searchActive) onClearSearchRef.current?.();
      setExpandedIds(next);
    },
    [
      captureCurrentPositions,
      collectVisibleDescendants,
      computeVisibleIdsForExpanded,
      computeTransitionTargets,
      writePositionsToCache,
      startVisualTween,
      startPositionTween,
      focusOnNode,
    ],
  );

  // Zoom to the currently visible nodes (all nodes, or just the filtered set)
  const fitVisible = useCallback(() => {
    const fg = fgRef.current;
    if (!fg) return;
    if (allVisibleRef.current) {
      fg.zoomToFit(400);
    } else {
      fg.zoomToFit(400, undefined, (node) =>
        visibleIdsRef.current.has((node as FGNode).id),
      );
    }
  }, []);

  // Ref to expose the fit-to-visible function to the parent
  const onFitToVisibleRef = useRef(onFitToVisible);
  useEffect(() => {
    onFitToVisibleRef.current = onFitToVisible;
  }, [onFitToVisible]);

  // Transform SourceGraph → force-graph data (only the currently visible tree
  // subset is handed to the force simulation).
  const graphData = useMemo(() => {
    const nodes: FGNode[] = [];
    for (const n of graph.nodes) {
      const id = n.id ?? n.name;
      if (!visibleTreeIds.has(id)) continue;
      nodes.push({
        id,
        name: n.name,
        nodeType: n.nodeType,
        content: n.content,
        parentName: n.parentName,
        attributes: n.attributes,
        sources: n.sources,
      });
    }

    // Restore cached positions so the force simulation starts from the last
    // known layout instead of randomising on every remount
    const cachedPositions = positionCacheRef.current.get(graphKey);
    if (cachedPositions) {
      for (const node of nodes) {
        const pos = cachedPositions.get(node.id);
        if (pos) {
          (node as NodeObject).x = pos.x;
          (node as NodeObject).y = pos.y;
        }
      }
    }
    // Seed newly revealed children next to their parent so expansion grows
    // locally instead of jumping in from the origin.
    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    let seedIndex = 0;
    for (const node of nodes) {
      if (node.x !== undefined && node.y !== undefined) continue;
      const parentId = parentByChild.get(node.id);
      const parent = parentId ? nodeById.get(parentId) : undefined;
      if (parent && parent.x !== undefined && parent.y !== undefined) {
        const angle = seedIndex * 2.399963229728653;
        const radius = 44 + (seedIndex % 4) * 10;
        seedIndex += 1;
        (node as NodeObject).x = parent.x + Math.cos(angle) * radius;
        (node as NodeObject).y = parent.y + Math.sin(angle) * radius;
      }
    }

    const visiblePaths = new Set(nodes.map((n) => n.id));

    const links: FGLink[] = graph.edges
      .filter((e) => {
        const exists = nodeIds.has(e.source) && nodeIds.has(e.target);
        if (!exists) {
          console.warn(
            `[SourceGraph] Dropping edge: source="${e.source}" target="${e.target}" — one or both not found in nodes.`,
          );
          return false;
        }
        // Hidden by collapse: skip silently.
        return visiblePaths.has(e.source) && visiblePaths.has(e.target);
      })
      .map((e) => ({
        source: e.source,
        target: e.target,
        label: e.label,
        edgeType: e.edgeType,
      }));

    if (graph.nodes.length === 0) {
      console.error(
        "[SourceGraph] Graph has zero nodes — check parser output.",
        graph,
      );
    }

    return { nodes, links };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph, graphKey, visibleTreeIds, parentByChild, nodeIds]);

  const graphDataRef = useRef(graphData);
  useEffect(() => {
    graphDataRef.current = graphData;
    // Keep hover dimming in sync when expansion/collapse changes the visible
    // node/link subset under a stationary pointer.
    const hoveredId = hoveredNodeIdRef.current;
    if (!hoveredId) return;
    if (!graphData.nodes.some((n) => n.id === hoveredId)) {
      hoveredNodeIdRef.current = null;
      neighborIdsRef.current = new Set();
      return;
    }
    neighborIdsRef.current = neighborIdsForNode(hoveredId, graphData.links);
  }, [graphData]);

  // ------------------------------------------------------------------
  // Mount: create force-graph instance with correct `new` constructor
  // ------------------------------------------------------------------
  // biome-ignore lint/correctness/useExhaustiveDependencies: mount once — refs carry all updates
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    // force-graph is a class — instantiate with `new`
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const fg: FGInstance = new (ForceGraph as any)(el);
    fgRef.current = fg;

    // Set background immediately so the canvas isn't transparent
    fg.backgroundColor(isDarkRef.current ? BG_DARK : BG_LIGHT);

    // Spread siblings out more than force-graph's defaults so expanded children
    // stay readable instead of clustering tightly around their parent.
    const chargeForce = fg.d3Force("charge") as unknown as
      | { strength: (s: number) => unknown }
      | undefined;
    chargeForce?.strength(-400);
    const linkForce = fg.d3Force("link") as unknown as
      | { distance: (d: number) => unknown }
      | undefined;
    linkForce?.distance(75);
    // Prevent node overlaps during/after expansion (forceCollide from the
    // force-graph expandable-tree / collision-detection examples).
    fg.d3Force(
      "collide",
      forceCollide(24).iterations(2) as unknown as Parameters<
        FGInstance["d3Force"]
      >[1],
    );

    fg.autoPauseRedraw(false)
      .warmupTicks(30)
      .d3VelocityDecay(0.6)
      .enablePointerInteraction(false)
      .enableNodeDrag(false)
      .nodeId("id")
      .linkDirectionalArrowLength(6)
      .linkDirectionalArrowRelPos(1)
      .linkLineDash((link) =>
        (link as unknown as FGLink).edgeType === "cross-ref" ? [5, 4] : null,
      )
      .linkColor((link) => {
        const sourceId = String(
          typeof link.source === "object" ? link.source.id : link.source,
        );
        const targetId = String(
          typeof link.target === "object" ? link.target.id : link.target,
        );
        const srcAlpha = nodeVisualRef.current.get(sourceId)?.alpha ?? 1;
        const tgtAlpha = nodeVisualRef.current.get(targetId)?.alpha ?? 1;
        const linkAlpha = Math.max(
          0,
          Math.min(1, Math.min(srcAlpha, tgtAlpha)),
        );
        const neighborIds = neighborIdsRef.current;
        if (neighborIds.size === 0) {
          return `rgba(136,136,136,${linkAlpha})`;
        }
        if (
          sourceId &&
          targetId &&
          neighborIds.has(sourceId) &&
          neighborIds.has(targetId)
        ) {
          return `rgba(136,136,136,${linkAlpha})`;
        }
        return `rgba(136,136,136,${0.08 * linkAlpha})`;
      })
      .linkDirectionalArrowColor((link) => {
        const sourceId = String(
          typeof link.source === "object" ? link.source.id : link.source,
        );
        const targetId = String(
          typeof link.target === "object" ? link.target.id : link.target,
        );
        const srcAlpha = nodeVisualRef.current.get(sourceId)?.alpha ?? 1;
        const tgtAlpha = nodeVisualRef.current.get(targetId)?.alpha ?? 1;
        const linkAlpha = Math.max(
          0,
          Math.min(1, Math.min(srcAlpha, tgtAlpha)),
        );
        const neighborIds = neighborIdsRef.current;
        if (neighborIds.size === 0) {
          return `rgba(136,136,136,${linkAlpha})`;
        }
        if (
          sourceId &&
          targetId &&
          neighborIds.has(sourceId) &&
          neighborIds.has(targetId)
        ) {
          return `rgba(136,136,136,${linkAlpha})`;
        }
        return `rgba(136,136,136,${0.08 * linkAlpha})`;
      })
      .nodeColor((node) => NODE_COLORS[node.nodeType] ?? "#888888")
      .nodeCanvasObject((node, ctx, globalScale) => {
        const vis = nodeVisualRef.current.get(node.id);
        const scale = vis ? Math.max(0, vis.scale) : 1;
        const alpha = vis ? Math.max(0, Math.min(1, vis.alpha)) : 1;
        if (scale <= 0.001 || alpha <= 0.001) {
          ctx.globalAlpha = 1.0;
          return;
        }
        const hasChildren =
          (childrenByParentRef.current.get(node.id)?.length ?? 0) > 0;
        const expandable = collapsibleRef.current && hasChildren;
        const isExpanded =
          expandedIdsRef.current.has(node.id) ||
          (autoExpandedIdsRef.current?.has(node.id) ?? false);
        const label = `${node.name ?? ""}${expandable ? (isExpanded ? " ▾" : " ▸") : ""}`;
        const r = 6 * scale;
        const x = node.x ?? 0;
        const y = node.y ?? 0;
        const neighborIds = neighborIdsRef.current;
        const isDimmed = neighborIds.size > 0 && !neighborIds.has(node.id);
        const baseAlpha = (isDimmed ? 0.15 : 1.0) * alpha;
        ctx.globalAlpha = baseAlpha;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, 2 * Math.PI);
        ctx.fillStyle = NODE_COLORS[node.nodeType] ?? "#888888";
        ctx.fill();
        if (expandable) {
          ctx.beginPath();
          ctx.arc(x, y, r + 3 * scale, 0, 2 * Math.PI);
          ctx.strokeStyle = isDarkRef.current
            ? "rgba(255,255,255,0.55)"
            : "rgba(0,0,0,0.55)";
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
        if (globalScale >= 0.6 && scale > 0.25) {
          const fontSize = Math.max(10 / globalScale, 2);
          ctx.font = `${fontSize}px monospace`;
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.fillStyle = isDarkRef.current
            ? "rgba(255,255,255,0.8)"
            : "rgba(0,0,0,0.8)";
          ctx.fillText(label, x, y + r + 2);
        }
        ctx.globalAlpha = 1.0;
      })
      .nodeCanvasObjectMode(() => "replace");
    // Merge node positions into the cache when the simulation settles.
    // Merge (not replace): with collapsible navigation only the visible subset
    // is in the simulation, and hidden nodes must keep their cached positions.
    fg.onEngineStop(() => {
      const effectiveId = graphKeyRef.current;
      const nodesData = (
        fg.graphData() as {
          nodes: Array<{ id: string; x?: number; y?: number }>;
        }
      ).nodes;
      let posMap = positionCacheRef.current.get(effectiveId);
      if (!posMap) {
        posMap = new Map();
        positionCacheRef.current.set(effectiveId, posMap);
      }
      for (const n of nodesData) {
        if (n.id && n.x !== undefined && n.y !== undefined) {
          posMap.set(n.id, { x: n.x, y: n.y });
        }
      }

      // Expose the fit function to the parent after first layout
      if (onFitToVisibleRef.current) {
        onFitToVisibleRef.current(fitVisible);
      }
    });

    // Set initial size before pushing data so the canvas has dimensions
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (w > 0 && h > 0) {
      fg.width(w).height(h);
    }

    // Push the current graph data. Mark the initial data effect below to skip
    // its duplicate mount push.
    skipInitialDataEffectRef.current = true;
    pushGraphData(fg, graphDataRef.current);

    return () => {
      for (const tween of activeTweensRef.current) tween.cancel();
      activeTweensRef.current.clear();
      for (const tween of activePositionTweensRef.current) tween.cancel();
      activePositionTweensRef.current.clear();
      nodeVisualRef.current.clear();
      transitionAnimatingRef.current = false;
      pendingExpandTransitionRef.current = null;
      pauseNextPushRef.current = false;
      fg._destructor();
      fgRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // mount once — refs carry all updates

  // ------------------------------------------------------------------
  // Push graph data changes after mount
  // ------------------------------------------------------------------
  useEffect(() => {
    if (skipInitialDataEffectRef.current) {
      skipInitialDataEffectRef.current = false;
      return;
    }
    if (!fgRef.current) return;
    pushGraphData(fgRef.current, graphData);
  }, [graphData, pushGraphData]);

  // ------------------------------------------------------------------
  // Pointer interactions: hover highlight/cursor/tooltip, left-click
  // expand/collapse, right-click details, and touch long-press details.
  // Hit-testing uses node coordinates instead of force-graph's shadow-canvas
  // pixel lookup, which breaks under Brave's canvas fingerprinting protection.
  // ------------------------------------------------------------------
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const clearTimer = () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    };

    let canvasEl: HTMLCanvasElement | null = null;
    const getCanvas = (): HTMLCanvasElement | null => {
      if (!canvasEl) {
        canvasEl = el.querySelector("canvas");
      }
      return canvasEl;
    };

    // Simple hover tooltip (replaces force-graph's built-in tooltip, which is
    // disabled along with its shadow-canvas pointer interaction).
    const tooltip = document.createElement("div");
    tooltip.setAttribute("aria-hidden", "true");
    tooltip.style.cssText = [
      "position:absolute",
      "display:none",
      "pointer-events:none",
      "z-index:20",
      "max-width:260px",
      "padding:4px 8px",
      "border-radius:3px",
      "background:rgba(0,0,0,0.82)",
      "color:#fff",
      "font-family:monospace",
      "font-size:11px",
      "line-height:1.35",
      "white-space:nowrap",
      "overflow:hidden",
      "text-overflow:ellipsis",
    ].join(";");
    el.appendChild(tooltip);
    let tooltipText = "";

    const hideTooltip = () => {
      tooltip.style.display = "none";
    };

    const showTooltip = (
      text: string | undefined,
      clientX: number,
      clientY: number,
    ) => {
      if (!text) {
        hideTooltip();
        return;
      }
      if (text !== tooltipText) {
        tooltip.textContent = text;
        tooltipText = text;
      }
      tooltip.style.display = "block";
      const rect = el.getBoundingClientRect();
      const maxLeft = Math.max(4, rect.width - tooltip.offsetWidth - 4);
      const maxTop = Math.max(4, rect.height - tooltip.offsetHeight - 4);
      const left = Math.min(Math.max(4, clientX - rect.left + 12), maxLeft);
      const top = Math.min(Math.max(4, clientY - rect.top + 12), maxTop);
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
    };

    const setCursor = (node: FGNode | null) => {
      const canvas = getCanvas();
      if (!canvas) return;
      const next = node ? "pointer" : "";
      if (canvas.style.cursor !== next) canvas.style.cursor = next;
    };

    let hoveredNodeObject: FGNode | null = null;
    const applyHoverNode = (node: FGNode | null) => {
      if (node === hoveredNodeObject) return;
      hoveredNodeObject = node;
      if (node) {
        neighborIdsRef.current = neighborIdsForNode(
          node.id,
          graphDataRef.current.links,
        );
        hoveredNodeIdRef.current = node.id;
      } else {
        neighborIdsRef.current = new Set();
        hoveredNodeIdRef.current = null;
      }
    };

    const clearHover = () => {
      applyHoverNode(null);
      setCursor(null);
      hideTooltip();
    };

    const findNodeAt = (clientX: number, clientY: number): FGNode | null => {
      const fg = fgRef.current;
      if (!fg) return null;
      const canvas = getCanvas();
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const p = fg.screen2GraphCoords(px, py);
      const p2 = fg.screen2GraphCoords(px + NODE_HIT_RADIUS_PX, py);
      const threshold = Math.max(1e-6, Math.abs(p2.x - p.x));
      const thresholdSq = threshold * threshold;
      let best: FGNode | null = null;
      let bestDistSq = thresholdSq;
      for (const node of graphDataRef.current.nodes) {
        if (node.x === undefined || node.y === undefined) continue;
        if (!allVisibleRef.current && !visibleIdsRef.current.has(node.id)) {
          continue;
        }
        const dx = node.x - p.x;
        const dy = node.y - p.y;
        const distSq = dx * dx + dy * dy;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          best = node;
        }
      }
      return best;
    };

    const resolveLinkEndpoint = (endpoint: unknown): FGNode | null => {
      if (!endpoint || typeof endpoint !== "object") return null;
      const node = endpoint as FGNode;
      if (typeof node.x !== "number" || typeof node.y !== "number") {
        return null;
      }
      return node;
    };

    const findLinkAt = (clientX: number, clientY: number): FGLink | null => {
      const fg = fgRef.current;
      if (!fg) return null;
      const canvas = getCanvas();
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const p = fg.screen2GraphCoords(px, py);
      const p2 = fg.screen2GraphCoords(px + LINK_HIT_RADIUS_PX, py);
      const threshold = Math.max(1e-6, Math.abs(p2.x - p.x));
      const thresholdSq = threshold * threshold;
      let best: FGLink | null = null;
      let bestDistSq = thresholdSq;
      for (const link of graphDataRef.current.links) {
        if (!link.label) continue;
        const src = resolveLinkEndpoint(link.source);
        const tgt = resolveLinkEndpoint(link.target);
        if (!src || !tgt) continue;
        if (
          !allVisibleRef.current &&
          (!visibleIdsRef.current.has(src.id) ||
            !visibleIdsRef.current.has(tgt.id))
        ) {
          continue;
        }
        const sx = src.x ?? 0;
        const sy = src.y ?? 0;
        const dx = (tgt.x ?? 0) - sx;
        const dy = (tgt.y ?? 0) - sy;
        const lenSq = dx * dx + dy * dy;
        let t = 0;
        if (lenSq > 0) {
          t = ((p.x - sx) * dx + (p.y - sy) * dy) / lenSq;
          t = Math.max(0, Math.min(1, t));
        }
        const closestX = sx + dx * t;
        const closestY = sy + dy * t;
        const ddx = p.x - closestX;
        const ddy = p.y - closestY;
        const distSq = ddx * ddx + ddy * ddy;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          best = link;
        }
      }
      return best;
    };

    const updateHoverAt = (clientX: number, clientY: number) => {
      const node = findNodeAt(clientX, clientY);
      applyHoverNode(node);
      setCursor(node);
      if (node) {
        showTooltip(node.name, clientX, clientY);
        return;
      }
      const link = findLinkAt(clientX, clientY);
      if (link) {
        showTooltip(link.label, clientX, clientY);
      } else {
        hideTooltip();
      }
    };

    let activePointer: {
      x: number;
      y: number;
      pointerId: number;
      pointerType: string;
      moved: boolean;
    } | null = null;

    const handlePointerDown = (ev: PointerEvent) => {
      if (ev.button === 0 && ev.isPrimary) {
        activePointer = {
          x: ev.clientX,
          y: ev.clientY,
          pointerId: ev.pointerId,
          pointerType: ev.pointerType,
          moved: false,
        };
      }
      if (ev.pointerType === "mouse") return;
      clearHover();
      longPressHandledRef.current = false;
      clearTimer();
      longPressStartRef.current = {
        x: ev.clientX,
        y: ev.clientY,
        pointerId: ev.pointerId,
      };
      const pointerId = ev.pointerId;
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTimerRef.current = null;
        if (transitionAnimatingRef.current) return;
        const start = longPressStartRef.current;
        if (!start || start.pointerId !== pointerId) return;
        const node = findNodeAt(start.x, start.y);
        if (!node) return;
        longPressHandledRef.current = true;
        emitNodeDetails(node);
      }, LONG_PRESS_MS);
    };

    const handlePointerMove = (ev: PointerEvent) => {
      if (
        activePointer &&
        activePointer.pointerId === ev.pointerId &&
        ev.pointerType === "mouse" &&
        ev.buttons === 0
      ) {
        activePointer = null;
      }
      if (activePointer && activePointer.pointerId === ev.pointerId) {
        const dx = ev.clientX - activePointer.x;
        const dy = ev.clientY - activePointer.y;
        if (
          !activePointer.moved &&
          dx * dx + dy * dy > CLICK_MOVE_TOLERANCE * CLICK_MOVE_TOLERANCE
        ) {
          activePointer.moved = true;
          if (ev.pointerType === "mouse") clearHover();
        }
      }

      const start = longPressStartRef.current;
      if (start && start.pointerId === ev.pointerId) {
        const dx = ev.clientX - start.x;
        const dy = ev.clientY - start.y;
        if (
          dx * dx + dy * dy >
          LONG_PRESS_MOVE_TOLERANCE * LONG_PRESS_MOVE_TOLERANCE
        ) {
          clearTimer();
          longPressStartRef.current = null;
        } else {
          start.x = ev.clientX;
          start.y = ev.clientY;
        }
      }

      if (ev.pointerType === "touch") return;
      if (
        activePointer &&
        activePointer.pointerId === ev.pointerId &&
        activePointer.moved
      ) {
        return;
      }
      updateHoverAt(ev.clientX, ev.clientY);
    };

    const finishPointer = (ev: PointerEvent, allowClick: boolean): void => {
      const tracked =
        activePointer && activePointer.pointerId === ev.pointerId
          ? activePointer
          : null;
      if (tracked) activePointer = null;

      const start = longPressStartRef.current;
      if (start && start.pointerId === ev.pointerId) {
        clearTimer();
        longPressStartRef.current = null;
      }
      const longPressed = longPressHandledRef.current;
      longPressHandledRef.current = false;

      if (
        allowClick &&
        tracked &&
        ev.button === 0 &&
        !tracked.moved &&
        !longPressed &&
        !transitionAnimatingRef.current
      ) {
        const node = findNodeAt(ev.clientX, ev.clientY);
        if (node) {
          const kids = childrenByParentRef.current.get(node.id);
          if (collapsibleRef.current && kids && kids.length > 0) {
            toggleExpanded(node.id);
          }
        }
      }

      if (
        allowClick &&
        (ev.pointerType === "mouse" || ev.pointerType === "pen")
      ) {
        updateHoverAt(ev.clientX, ev.clientY);
      }
    };

    const handlePointerUp = (ev: PointerEvent) => {
      finishPointer(ev, true);
    };

    const handlePointerCancel = (ev: PointerEvent) => {
      finishPointer(ev, false);
      clearHover();
    };

    const handlePointerLeave = () => {
      clearHover();
    };

    const handleContextMenu = (ev: MouseEvent) => {
      ev.preventDefault();
      const node = findNodeAt(ev.clientX, ev.clientY);
      if (node) emitNodeDetails(node);
    };

    el.addEventListener("pointerdown", handlePointerDown, { passive: true });
    el.addEventListener("pointermove", handlePointerMove, { passive: true });
    el.addEventListener("pointerup", handlePointerUp, { passive: true });
    el.addEventListener("pointercancel", handlePointerCancel, {
      passive: true,
    });
    el.addEventListener("pointerleave", handlePointerLeave, {
      passive: true,
    });
    el.addEventListener("contextmenu", handleContextMenu);

    return () => {
      clearTimer();
      activePointer = null;
      longPressStartRef.current = null;
      longPressHandledRef.current = false;
      clearHover();
      tooltip.remove();
      el.removeEventListener("pointerdown", handlePointerDown);
      el.removeEventListener("pointermove", handlePointerMove);
      el.removeEventListener("pointerup", handlePointerUp);
      el.removeEventListener("pointercancel", handlePointerCancel);
      el.removeEventListener("pointerleave", handlePointerLeave);
      el.removeEventListener("contextmenu", handleContextMenu);
    };
  }, [emitNodeDetails, toggleExpanded]);

  // ------------------------------------------------------------------
  // Apply visibility filter when searchText / node types / attributes change.
  // Matched nodes keep their immediate (one undirected hop) neighbours visible.
  // ------------------------------------------------------------------
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;

    const filters = { searchText, visibleNodeTypes, attributeFilterText };
    const allVisible = isAllVisible(filters);
    const filterVisibleIds = computeVisibleNodeIds(graphRef.current, filters);
    // Restrict filter visibility to the currently expanded tree subset.
    const visibleIds = new Set<string>();
    for (const id of filterVisibleIds) {
      if (visibleTreeIds.has(id)) visibleIds.add(id);
    }

    allVisibleRef.current = allVisible;
    visibleIdsRef.current = visibleIds;

    if (allVisible) {
      fg.nodeVisibility(true);
      fg.linkVisibility(true);
    } else {
      const isNodeVisible = (node: FGNode) => visibleIds.has(node.id);
      fg.nodeVisibility(isNodeVisible);
      fg.linkVisibility((link) => {
        const src = link.source;
        const tgt = link.target;
        if (typeof src === "object" && typeof tgt === "object") {
          return (
            isNodeVisible(src as unknown as FGNode) &&
            isNodeVisible(tgt as unknown as FGNode)
          );
        }
        return true;
      });
    }
  }, [searchText, visibleNodeTypes, attributeFilterText, visibleTreeIds]);

  // ------------------------------------------------------------------
  // Re-expose fit function whenever onFitToVisible prop changes
  // ------------------------------------------------------------------
  useEffect(() => {
    if (!fgRef.current || !onFitToVisible) return;
    onFitToVisible(fitVisible);
  }, [onFitToVisible, fitVisible]);

  // ------------------------------------------------------------------
  // Sync dimensions
  // ------------------------------------------------------------------
  const updateSize = useCallback(() => {
    const el = containerRef.current;
    if (!el || !fgRef.current) return;
    const w = width ?? el.clientWidth;
    const h = height ?? el.clientHeight;
    if (w > 0 && h > 0) {
      fgRef.current.width(w).height(h);
    }
  }, [width, height]);

  useEffect(() => {
    updateSize();
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateSize]);

  // Compute visible node count for the status bar
  const visibleNodeCount = useMemo(() => {
    const filters = { searchText, visibleNodeTypes, attributeFilterText };
    if (isAllVisible(filters)) return visibleTreeIds.size;
    const filtered = computeVisibleNodeIds(graph, filters);
    let count = 0;
    for (const id of filtered) {
      if (visibleTreeIds.has(id)) count += 1;
    }
    return count;
  }, [
    graph,
    searchText,
    visibleNodeTypes,
    attributeFilterText,
    visibleTreeIds,
  ]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-notify on graph change even if the count is unchanged
  useEffect(() => {
    onVisibleNodeCountChange?.(visibleNodeCount);
  }, [visibleNodeCount, onVisibleNodeCountChange, graphKey]);

  return (
    <div
      className="relative w-full h-full flex flex-col border border-dashed border-border font-mono"
      style={{ minHeight: 0 }}
    >
      <div className="relative flex-1 w-full" style={{ minHeight: 0 }}>
        <div
          ref={containerRef}
          className="absolute inset-0"
          style={{ overflow: "hidden" }}
          aria-label="Source graph visualization"
        />
      </div>
      <div className="flex items-center justify-between px-3 py-1 border-t border-dashed border-border bg-background shrink-0">
        <span className="font-mono text-xs text-muted-foreground">
          {visibleNodeCount !== graph.nodes.length ? (
            <>
              <span className="text-foreground">{visibleNodeCount}</span>
              {" / "}
              {graph.nodes.length} nodes
            </>
          ) : (
            <>{graph.nodes.length} nodes</>
          )}
          {" · "}
          {(() => {
            const hierarchyCount = graph.nodes.length - 1;
            const crossRefCount = graph.edges.length - hierarchyCount;
            return `${crossRefCount} cross-ref, ${hierarchyCount} hierarchy`;
          })()}
        </span>
        <span className="font-mono text-xs text-muted-foreground">
          {graph.name}
        </span>
      </div>
    </div>
  );
}

export default SourceGraphDiagram;
