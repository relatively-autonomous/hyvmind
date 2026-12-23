import { useEffect, useRef } from "react";
import type { PublishedSourceGraphMeta } from "../hooks/usePublicGraphs";

type ActiveVersion =
  | { kind: "core" }
  | { kind: "extension"; index: number }
  | null;

interface VersionTreeProps {
  meta: PublishedSourceGraphMeta;
  active: ActiveVersion;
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
  title: string;
  creator: string;
  date: string;
  comment: string;
  stats: string;
}

export default function VersionTree({ meta, active }: VersionTreeProps) {
  const coreItem: VersionItem = {
    key: "core",
    kind: "core",
    title: "Core",
    creator: meta.creatorName,
    date: formatDate(Number(meta.publishedAt) / 1_000_000),
    comment: meta.comment,
    stats: formatStatLabel(meta.nodeCount, meta.edgeCount, meta.attributeCount),
  };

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
      return {
        key: `extension-${index}`,
        kind: "extension",
        title: `Extension #${index + 1}`,
        creator: entry.extendedByName,
        date: formatDate(Number(entry.extendedAt) / 1_000_000),
        comment: entry.comment,
        stats: statsParts.join(" · "),
      };
    },
  );

  const items = [coreItem, ...extensionItems];
  const activeKey = active
    ? active.kind === "core"
      ? "core"
      : `extension-${active.index}`
    : null;
  const activeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!activeKey) return;
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeKey]);

  return (
    <div className="overflow-x-auto pb-1" data-ocid="version_tree.container">
      <div className="flex min-w-max items-stretch">
        {items.map((item) => {
          const isActive = item.key === activeKey;
          const comment = item.comment.trim();
          return (
            <div
              key={item.key}
              ref={isActive ? activeRef : undefined}
              className="flex w-60 shrink-0 flex-col items-center px-1.5"
              data-ocid={`version_tree.${item.key}`}
            >
              <div className="relative flex h-7 w-full items-center justify-center">
                <div className="absolute inset-x-0 top-1/2 h-px bg-border" />
                <span
                  className={`relative z-10 h-2.5 w-2.5 rounded-full border ${
                    isActive
                      ? "border-primary bg-primary"
                      : "border-foreground/50 bg-background"
                  }`}
                />
              </div>
              <div className="h-3 w-px bg-border" />
              <div
                className={`w-full flex-1 rounded-sm border p-2 font-mono text-xs transition-colors ${
                  isActive
                    ? "border-primary bg-primary/10"
                    : "border-border bg-card"
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    {item.title}
                  </span>
                  <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                    {item.date}
                  </span>
                </div>
                <div className="mt-0.5 text-muted-foreground">
                  by <span className="text-foreground">{item.creator}</span>
                </div>
                {comment ? (
                  <div className="mt-1 text-foreground">
                    &ldquo;{comment}&rdquo;
                  </div>
                ) : (
                  <div className="mt-1 text-muted-foreground/70">
                    No message
                  </div>
                )}
                <div className="mt-1.5 border-t border-dashed border-border pt-1 text-[10px] text-muted-foreground">
                  {item.stats}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
