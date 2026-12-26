import { Checkbox } from "@/components/ui/checkbox";
import { GitBranch } from "lucide-react";
import { useMemo } from "react";
import type { PublishedSourceGraphMeta } from "../hooks/usePublicGraphs";

interface VersionGitGraphProps {
  meta: PublishedSourceGraphMeta;
  checkedExtensions: Set<number>;
  onToggleExtension: (index: number) => void;
}

interface LaneColor {
  line: string;
  text: string;
}

const MAIN_COLOR: LaneColor = { line: "#3b82f6", text: "#ffffff" };
const EXTENSION_COLORS: LaneColor[] = [
  { line: "#eab308", text: "#111827" },
  { line: "#22c55e", text: "#111827" },
  { line: "#a855f7", text: "#ffffff" },
  { line: "#ef4444", text: "#ffffff" },
  { line: "#14b8a6", text: "#ffffff" },
  { line: "#f97316", text: "#111827" },
  { line: "#ec4899", text: "#ffffff" },
];

const ROW_HEIGHT = 68;
const DOT_OFFSET_Y = 24;
const LANE_START_X = 16;
const LANE_GAP = 16;

function rowDotY(row: number): number {
  return row * ROW_HEIGHT + DOT_OFFSET_Y;
}

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatStatLabel(
  nodeCount: bigint | number,
  edgeCount: bigint | number,
  attrCount: bigint | number,
): string {
  const n = Number(nodeCount);
  const e = Number(edgeCount);
  const a = Number(attrCount);
  return `${n} node${n !== 1 ? "s" : ""} · ${e} edge${e !== 1 ? "s" : ""} · ${a} attr${a !== 1 ? "s" : ""}`;
}

interface VersionItem {
  key: string;
  kind: "core" | "extension";
  index?: number;
  row: number;
  lane: number;
  parentRow: number;
  title: string;
  creator: string;
  date: string;
  comment: string;
  stats: string;
}

interface LineageExtensionEntry {
  baseExtensionIndex?: number | bigint | null;
}

function laneColor(lane: number): LaneColor {
  return EXTENSION_COLORS[(lane - 1) % EXTENSION_COLORS.length];
}

function readBaseExtensionIndex(
  entry: PublishedSourceGraphMeta["extensionLog"][number],
  extensionIndex: number,
): number | null {
  const raw = (entry as typeof entry & LineageExtensionEntry)
    .baseExtensionIndex;
  if (raw === null || raw === undefined) return null;
  const numeric = typeof raw === "bigint" ? Number(raw) : raw;
  if (
    typeof numeric !== "number" ||
    !Number.isSafeInteger(numeric) ||
    numeric < 0 ||
    numeric >= extensionIndex
  ) {
    return null;
  }
  return numeric;
}

export default function VersionGitGraph({
  meta,
  checkedExtensions,
  onToggleExtension,
}: VersionGitGraphProps) {
  const items = useMemo<VersionItem[]>(() => {
    const coreItem: VersionItem = {
      key: "core",
      kind: "core",
      row: 0,
      lane: 0,
      parentRow: 0,
      title: "Core",
      creator: meta.creatorName,
      date: formatDate(Number(meta.publishedAt) / 1_000_000),
      comment: meta.comment,
      stats: formatStatLabel(
        meta.nodeCount,
        meta.edgeCount,
        meta.attributeCount,
      ),
    };

    const laneByRow = new Map<number, number>([[0, 0]]);
    const childCountByRow = new Map<number, number>();
    let nextLane = 1;

    const extensionItems: VersionItem[] = meta.extensionLog.map(
      (entry, index) => {
        const addedNodes = Number(entry.addedNodes);
        const addedEdges = Number(entry.addedEdges);
        const addedAttributes = Number(entry.addedAttributes);
        const statsParts = [
          `+${addedNodes} node${addedNodes !== 1 ? "s" : ""}`,
          `+${addedEdges} edge${addedEdges !== 1 ? "s" : ""}`,
          `+${addedAttributes} attr${addedAttributes !== 1 ? "s" : ""}`,
        ];
        if (entry.addedSources != null) {
          const addedSources = Number(entry.addedSources);
          statsParts.push(
            `+${addedSources} source${addedSources !== 1 ? "s" : ""}`,
          );
        }

        const row = index + 1;
        const baseIndex = readBaseExtensionIndex(entry, index);
        const parentRow = baseIndex === null ? 0 : baseIndex + 1;
        const parentLane = laneByRow.get(parentRow) ?? 0;
        const existingChildren = childCountByRow.get(parentRow) ?? 0;

        // Core's children always start a new lane. For extensions, the first
        // child continues its parent's vertical line; later children fork off
        // into a new lane.
        const lane =
          parentRow === 0 || existingChildren > 0 ? nextLane++ : parentLane;
        childCountByRow.set(parentRow, existingChildren + 1);
        laneByRow.set(row, lane);

        return {
          key: `extension-${index}`,
          kind: "extension",
          index,
          row,
          lane,
          parentRow,
          title: `Extension #${index + 1}`,
          creator: entry.extendedByName,
          date: formatDate(Number(entry.extendedAt) / 1_000_000),
          comment: entry.comment,
          stats: statsParts.join(" · "),
        };
      },
    );

    return [coreItem, ...extensionItems];
  }, [meta]);

  const maxLane = items.reduce((max, item) => Math.max(max, item.lane), 0);
  const graphWidth = LANE_START_X + maxLane * LANE_GAP + 14;
  const totalHeight = items.length * ROW_HEIGHT;

  return (
    <div
      className="relative overflow-hidden rounded-sm border border-border"
      data-ocid="version_gitgraph.container"
    >
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0"
        width={graphWidth}
        height={totalHeight}
        viewBox={`0 0 ${graphWidth} ${totalHeight}`}
        fill="none"
      >
        <line
          x1={LANE_START_X}
          y1={rowDotY(0)}
          x2={LANE_START_X}
          y2={rowDotY(items.length - 1)}
          stroke={MAIN_COLOR.line}
          strokeWidth={2.5}
          strokeLinecap="round"
        />

        {items
          .filter((item) => item.kind === "extension")
          .map((item) => {
            const parent = items[item.parentRow];
            const parentX = LANE_START_X + parent.lane * LANE_GAP;
            const parentY = rowDotY(parent.row);
            const x = LANE_START_X + item.lane * LANE_GAP;
            const y = rowDotY(item.row);
            const color = laneColor(item.lane);
            if (item.parentRow === 0) {
              // Fork from Core starts on the Core trunk at the extension's row.
              return (
                <line
                  key={`edge-${item.key}`}
                  x1={parentX}
                  y1={y}
                  x2={x}
                  y2={y}
                  stroke={color.line}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                />
              );
            }
            if (parentX === x) {
              return (
                <line
                  key={`edge-${item.key}`}
                  x1={x}
                  y1={parentY}
                  x2={x}
                  y2={y}
                  stroke={color.line}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                />
              );
            }
            const curve = Math.min(28, (y - parentY) * 0.5);
            const d = [
              `M ${parentX} ${parentY}`,
              `C ${parentX} ${parentY + curve / 2}, ${x} ${parentY + curve / 2}, ${x} ${parentY + curve}`,
              `L ${x} ${y}`,
            ].join(" ");
            return (
              <path
                key={`edge-${item.key}`}
                d={d}
                stroke={color.line}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}

        <circle
          cx={LANE_START_X}
          cy={rowDotY(0)}
          r={5.5}
          fill={MAIN_COLOR.line}
        />

        {items
          .filter((item) => item.kind === "extension")
          .map((item) => (
            <circle
              key={`dot-${item.key}`}
              cx={LANE_START_X + item.lane * LANE_GAP}
              cy={rowDotY(item.row)}
              r={5}
              fill={laneColor(item.lane).line}
            />
          ))}
      </svg>

      <div>
        {items.map((item) => {
          const isExtension = item.kind === "extension";
          const color = isExtension ? laneColor(item.lane) : MAIN_COLOR;
          const comment = item.comment.trim();
          return (
            <div
              key={item.key}
              className="flex items-stretch"
              style={{ height: ROW_HEIGHT }}
              data-ocid={`version_gitgraph.${item.key}`}
            >
              <div
                aria-hidden="true"
                className="shrink-0"
                style={{ width: graphWidth }}
              />
              <div className="flex min-w-0 flex-1 items-start gap-2 px-2 pt-4">
                <div className="min-w-0 flex-1">
                  <div className="flex h-4 min-w-0 items-center gap-2">
                    <span
                      className="inline-flex shrink-0 items-center gap-1 rounded-sm px-2 py-0.5 text-xs font-semibold leading-none"
                      style={{ backgroundColor: color.line, color: color.text }}
                    >
                      <GitBranch
                        aria-hidden="true"
                        className="h-3 w-3 shrink-0"
                      />
                      {item.title}
                    </span>
                    <span
                      className={`truncate text-xs leading-4 ${
                        comment ? "text-foreground" : "text-muted-foreground/70"
                      }`}
                      title={comment || "No message"}
                    >
                      {comment || "No message"}
                    </span>
                  </div>
                  <div className="mt-1.5 truncate text-[10px] leading-4 text-muted-foreground">
                    by{" "}
                    <span className="text-foreground/80">{item.creator}</span> ·{" "}
                    {item.date} · {item.stats}
                    {!isExtension && " · auto-imported"}
                  </div>
                </div>
                {isExtension && (
                  <Checkbox
                    checked={checkedExtensions.has(item.index ?? 0)}
                    onCheckedChange={() => onToggleExtension(item.index ?? 0)}
                    aria-label={`Import ${item.title}`}
                    className="mt-px h-3.5 w-3.5 shrink-0"
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
