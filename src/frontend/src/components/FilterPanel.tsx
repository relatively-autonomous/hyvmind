import Fuse, { type FuseResult } from "fuse.js";
import { useEffect, useMemo, useRef, useState } from "react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FilterPanelProps {
  searchText: string;
  onSearchChange: (text: string) => void;
  /** Candidate node names shown in the search dropdown. */
  searchOptions: string[];
  visibleNodeTypes: Set<string>;
  onNodeTypesChange: (types: Set<string>) => void;
  attributeFilterText: string;
  onAttributeFilterChange: (text: string) => void;
  totalNodes: number;
  visibleNodes: number;
  onReset: () => void;
  onFitToVisible: () => void;
  isCollapsed: boolean;
  onToggleCollapsed: () => void;
  /** Whether the graph tree currently has expanded nodes. */
  hasExpandedNodes?: boolean;
  onOntology?: () => void;
}

const ALL_NODE_TYPES: { key: string; label: string; color: string }[] = [
  { key: "curation", label: "curation", color: "#4a9eff" },
  { key: "swarm", label: "swarm", color: "#ff7f50" },
  { key: "location", label: "location", color: "#90EE90" },
  { key: "lawEntity", label: "law token", color: "#FFD700" },
  { key: "interpEntity", label: "interp token", color: "#DA70D6" },
];

// ---------------------------------------------------------------------------
// NodeTypeCheckbox sub-component
// ---------------------------------------------------------------------------

interface NodeTypeCheckboxProps {
  nodeKey: string;
  label: string;
  color: string;
  checked: boolean;
  onChange: (key: string) => void;
}

function NodeTypeCheckbox({
  nodeKey,
  label,
  color,
  checked,
  onChange,
}: NodeTypeCheckboxProps) {
  const inputId = `filter-type-${nodeKey}`;
  return (
    <div className="flex items-center gap-2 cursor-pointer group">
      <div
        className="relative flex items-center justify-center w-3 h-3 border border-dashed shrink-0 transition-colors"
        style={{
          borderColor: checked ? color : "oklch(var(--border))",
          background: checked ? `${color}22` : "transparent",
        }}
      >
        {checked && (
          <span className="w-1.5 h-1.5 block" style={{ background: color }} />
        )}
        <input
          id={inputId}
          type="checkbox"
          checked={checked}
          onChange={() => onChange(nodeKey)}
          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
          aria-label={`Show ${label} nodes`}
          data-ocid={`filter_panel.type_checkbox.${nodeKey}`}
        />
      </div>
      <label
        htmlFor={inputId}
        className="text-xs text-muted-foreground group-hover:text-foreground transition-colors cursor-pointer"
      >
        {label}
      </label>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Highlighted match label (mirrors GraphFuzzyFinder)
// ---------------------------------------------------------------------------

function HighlightedName({
  text,
  result,
}: {
  text: string;
  result: FuseResult<string>;
}) {
  const ranges = result.matches?.[0]?.indices ?? null;
  if (!ranges || ranges.length === 0) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(
      <span
        key={start}
        className="font-bold text-current underline decoration-dotted underline-offset-2"
      >
        {text.slice(start, end + 1)}
      </span>,
    );
    cursor = end + 1;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}

// ---------------------------------------------------------------------------
// FilterPanel component
// ---------------------------------------------------------------------------

export default function FilterPanel({
  searchText,
  onSearchChange,
  searchOptions,
  visibleNodeTypes,
  onNodeTypesChange,
  attributeFilterText,
  onAttributeFilterChange,
  totalNodes,
  visibleNodes,
  onReset,
  onFitToVisible,
  isCollapsed,
  onToggleCollapsed,
  hasExpandedNodes = false,
  onOntology,
}: FilterPanelProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const attributeInputRef = useRef<HTMLInputElement>(null);

  // Search dropdown state — the input holds a draft query; the graph filter
  // (`searchText`) only updates when an option is selected from the dropdown.
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState(searchText);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<FuseResult<string>[]>([]);
  const [selectedSearchIndex, setSelectedSearchIndex] = useState(0);
  const searchDebounceRef = useRef<number | null>(null);

  const SEARCH_LIMIT = 12;
  const SEARCH_DEBOUNCE_MS = 120;

  const searchFuse = useMemo(
    () =>
      new Fuse(searchOptions, {
        threshold: 0.4,
        ignoreLocation: true,
        includeMatches: true,
      }),
    [searchOptions],
  );

  // Keep the input in sync with external changes (reset, fuzzy-finder select).
  useEffect(() => {
    setQuery(searchText);
    if (searchText === "") {
      setSearchResults([]);
      setIsSearchOpen(false);
    }
  }, [searchText]);

  // Close dropdown when clicking outside.
  useEffect(() => {
    function handleMouseDown(e: MouseEvent) {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        if (searchDebounceRef.current !== null) {
          window.clearTimeout(searchDebounceRef.current);
        }
        setIsSearchOpen(false);
        // Revert only uncommitted draft text; keep an explicitly cleared box.
        setQuery((prev) => (prev.trim().length > 0 ? searchText : prev));
      }
    }
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [searchText]);

  useEffect(
    () => () => {
      if (searchDebounceRef.current !== null) {
        window.clearTimeout(searchDebounceRef.current);
      }
    },
    [],
  );

  const runNameSearch = (val: string) => {
    const trimmed = val.trim();
    if (trimmed.length === 0) {
      setSearchResults([]);
      setIsSearchOpen(false);
      return;
    }
    setSearchResults(searchFuse.search(trimmed).slice(0, SEARCH_LIMIT));
    setSelectedSearchIndex(0);
    setIsSearchOpen(true);
  };

  const handleSearchInputChange = (val: string) => {
    setQuery(val);
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
    }
    if (val.trim().length === 0) {
      setSearchResults([]);
      setIsSearchOpen(false);
      return;
    }
    searchDebounceRef.current = window.setTimeout(() => {
      runNameSearch(val);
    }, SEARCH_DEBOUNCE_MS);
  };

  const selectSearchOption = (name: string) => {
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
    }
    setQuery(name);
    setSearchResults([]);
    setIsSearchOpen(false);
    onSearchChange(name);
  };

  // Clear only the input/dropdown; keep the graph on the current filtered
  // view (use "reset filters" to remove the filter).
  const clearSearch = () => {
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
    }
    setQuery("");
    setSearchResults([]);
    setIsSearchOpen(false);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isSearchOpen || searchResults.length === 0) {
      if (e.key === "Escape") {
        setQuery((prev) => (prev.trim().length > 0 ? searchText : prev));
        setIsSearchOpen(false);
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedSearchIndex((i) => (i + 1) % searchResults.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedSearchIndex(
        (i) => (i - 1 + searchResults.length) % searchResults.length,
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const chosen = searchResults[selectedSearchIndex]?.item;
      if (chosen) selectSearchOption(chosen);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setIsSearchOpen(false);
      setQuery((prev) => (prev.trim().length > 0 ? searchText : prev));
    }
  };

  // Focus search input when panel expands
  useEffect(() => {
    if (!isCollapsed) {
      const t = setTimeout(() => searchInputRef.current?.focus(), 150);
      return () => clearTimeout(t);
    }
  }, [isCollapsed]);

  const toggleNodeType = (key: string) => {
    const next = new Set(visibleNodeTypes);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    onNodeTypesChange(next);
  };

  const isFiltered =
    searchText.trim().length > 0 ||
    visibleNodeTypes.size < ALL_NODE_TYPES.length ||
    attributeFilterText.trim().length > 0;
  const canReset = isFiltered || hasExpandedNodes;

  return (
    <div
      className="flex shrink-0 font-mono"
      style={{ zIndex: 10 }}
      data-ocid="filter_panel.panel"
    >
      {/* Collapsed tab — vertical label */}
      <button
        type="button"
        onClick={onToggleCollapsed}
        className="flex flex-col items-center justify-start pt-3 px-1.5 bg-background border-l border-t border-b border-dashed border-border text-muted-foreground hover:text-foreground hover:border-foreground transition-colors shrink-0"
        style={{ writingMode: "vertical-rl", gap: "6px" }}
        aria-label={
          isCollapsed ? "Expand filter panel" : "Collapse filter panel"
        }
        data-ocid="filter_panel.toggle"
      >
        <span className="text-xs tracking-widest uppercase select-none">
          {isCollapsed ? "▶ filter" : "◀ filter"}
        </span>
        {isFiltered && (
          <span className="w-1.5 h-1.5 rounded-full bg-foreground shrink-0 mt-1" />
        )}
      </button>

      {/* Expanded panel — slides in/out via width transition */}
      <div
        className="transition-all duration-200 ease-in-out"
        style={{
          width: isCollapsed ? 0 : 200,
          opacity: isCollapsed ? 0 : 1,
          overflow: isCollapsed ? "hidden" : "visible",
        }}
      >
        <div
          className="w-[200px] h-full flex flex-col border-l border-t border-b border-dashed border-border bg-background"
          data-ocid="filter_panel.content"
        >
          {/* Search */}
          <div className="px-3 pt-3 pb-2 border-b border-dashed border-border shrink-0">
            <span className="block text-xs uppercase tracking-widest text-muted-foreground mb-1.5">
              search
            </span>
            <div ref={searchBoxRef} className="relative">
              <div className="relative">
                <input
                  ref={searchInputRef}
                  id="filter-panel-search"
                  type="text"
                  value={query}
                  onChange={(e) => handleSearchInputChange(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  onFocus={() => {
                    if (query.trim().length > 0) runNameSearch(query);
                  }}
                  placeholder="filter by name..."
                  className="w-full bg-transparent border border-dashed border-input text-xs text-foreground placeholder:text-muted-foreground/50 px-2 py-1 pr-6 outline-none focus:border-foreground transition-colors"
                  data-ocid="filter_panel.search_input"
                  aria-label="Filter nodes by name"
                  aria-autocomplete="list"
                />
                {query.length > 0 && (
                  <button
                    type="button"
                    onClick={clearSearch}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground transition-colors"
                    aria-label="Clear search"
                    data-ocid="filter_panel.search_clear_button"
                  >
                    ×
                  </button>
                )}
              </div>

              {/* Dropdown */}
              {isSearchOpen && query.trim().length > 0 && (
                <div
                  className="absolute right-0 top-full z-50 mt-0.5 w-[260px] border border-border bg-background shadow-md overflow-hidden max-h-72 overflow-y-auto"
                  data-ocid="filter_panel.search_dropdown"
                >
                  {searchResults.length > 0 ? (
                    searchResults.map((r, idx) => (
                      <button
                        key={r.item}
                        type="button"
                        tabIndex={-1}
                        className={`w-full text-left px-3 py-1.5 font-mono text-xs truncate transition-colors ${
                          idx === selectedSearchIndex
                            ? "bg-accent text-accent-foreground"
                            : "hover:bg-muted/40"
                        }`}
                        onClick={() => selectSearchOption(r.item)}
                        onMouseEnter={() => setSelectedSearchIndex(idx)}
                        data-ocid={`filter_panel.search_result.${idx + 1}`}
                      >
                        <HighlightedName text={r.item} result={r} />
                      </button>
                    ))
                  ) : (
                    <div
                      className="px-3 py-2 font-mono text-xs text-muted-foreground"
                      data-ocid="filter_panel.search_empty_state"
                    >
                      No nodes for "{query}"
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Attribute filter */}
          <div className="px-3 pt-2 pb-2 border-b border-dashed border-border shrink-0">
            <span className="block text-xs uppercase tracking-widest text-muted-foreground mb-1.5">
              attributes
            </span>
            <input
              ref={attributeInputRef}
              id="filter-panel-attr"
              type="text"
              value={attributeFilterText}
              onChange={(e) => onAttributeFilterChange(e.target.value)}
              placeholder="key: value"
              className="w-full bg-transparent border border-dashed border-input text-xs text-foreground placeholder:text-muted-foreground/50 px-2 py-1 outline-none focus:border-foreground transition-colors"
              data-ocid="filter_panel.attr_input"
              aria-label="Filter nodes by attribute key or key:value"
            />
          </div>

          {/* Node type checkboxes */}
          <div className="px-3 pt-2 pb-2 border-b border-dashed border-border shrink-0">
            <span className="block text-xs uppercase tracking-widest text-muted-foreground mb-2">
              node types
            </span>
            <div className="flex flex-col gap-1.5">
              {ALL_NODE_TYPES.map((nt) => (
                <NodeTypeCheckbox
                  key={nt.key}
                  nodeKey={nt.key}
                  label={nt.label}
                  color={nt.color}
                  checked={visibleNodeTypes.has(nt.key)}
                  onChange={toggleNodeType}
                />
              ))}
            </div>
          </div>

          {/* Node count */}
          <div className="px-3 py-2 border-b border-dashed border-border shrink-0">
            <span
              className="text-xs text-muted-foreground"
              data-ocid="filter_panel.node_count"
            >
              showing{" "}
              <span className="text-foreground font-semibold">
                {visibleNodes}
              </span>{" "}
              of{" "}
              <span className="text-foreground font-semibold">
                {totalNodes}
              </span>{" "}
              nodes
            </span>
          </div>

          {/* Actions */}
          <div className="px-3 py-2 flex flex-col gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onFitToVisible}
              className="w-full text-xs border border-dashed border-border px-2 py-1 text-foreground hover:text-accent-foreground hover:border-foreground hover:bg-accent transition-colors text-left"
              data-ocid="filter_panel.fit_to_visible"
              aria-label="Zoom to fit visible nodes"
            >
              fit to visible
            </button>
            <button
              type="button"
              onClick={onReset}
              disabled={!canReset}
              className="w-full text-xs border border-dashed border-border px-2 py-1 text-foreground hover:text-accent-foreground hover:border-foreground hover:bg-accent transition-colors text-left disabled:text-muted-foreground disabled:opacity-30 disabled:cursor-not-allowed"
              data-ocid="filter_panel.reset_button"
              aria-label="Reset all filters"
            >
              reset filters
            </button>
            {onOntology && (
              <button
                type="button"
                onClick={onOntology}
                className="w-full text-xs border border-dashed border-border px-2 py-1 text-foreground hover:text-accent-foreground hover:border-foreground hover:bg-accent transition-colors text-left"
                data-ocid="filter_panel.ontology_button"
                aria-label="Generate full turtle ontology"
              >
                ontology
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
