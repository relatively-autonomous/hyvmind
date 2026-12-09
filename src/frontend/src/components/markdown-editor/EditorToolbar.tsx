import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  type InsertTransform,
  generateTable,
  generateTaskItem,
  insertAtCursor,
  wrapSelection,
} from "@/utils/markdownInsertions";
import {
  Bold,
  Check,
  ChevronDown,
  Code,
  Highlighter,
  Italic,
  List,
  ListChecks,
  ListOrdered,
  Loader2,
  Strikethrough,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface EditorToolbarProps {
  onInsert: (transform: InsertTransform) => void;
  isSaving: boolean;
}

const TABLE_SIZES = [2, 3, 4, 5];

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------

function ToolbarButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="flex h-6 w-6 items-center justify-center border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-accent hover:text-foreground"
    >
      {children}
    </button>
  );
}

function Separator() {
  return <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />;
}

// ---------------------------------------------------------------------------
// EditorToolbar
// ---------------------------------------------------------------------------

export function EditorToolbar({ onInsert, isSaving }: EditorToolbarProps) {
  return (
    <div
      className="flex flex-wrap items-center gap-0.5 border-b border-dashed border-border bg-card px-2 py-1 shrink-0"
      data-ocid="editor_toolbar.panel"
    >
      <ToolbarButton
        label="Bold"
        onClick={() =>
          onInsert((c, s, e) => wrapSelection(c, s, e, "**", "**"))
        }
      >
        <Bold size={11} />
      </ToolbarButton>
      <ToolbarButton
        label="Italic"
        onClick={() => onInsert((c, s, e) => wrapSelection(c, s, e, "_", "_"))}
      >
        <Italic size={11} />
      </ToolbarButton>
      <ToolbarButton
        label="Strikethrough"
        onClick={() =>
          onInsert((c, s, e) => wrapSelection(c, s, e, "~~", "~~"))
        }
      >
        <Strikethrough size={11} />
      </ToolbarButton>
      <ToolbarButton
        label="Highlight"
        onClick={() =>
          onInsert((c, s, e) => wrapSelection(c, s, e, "==", "=="))
        }
      >
        <Highlighter size={11} />
      </ToolbarButton>
      <ToolbarButton
        label="Inline code"
        onClick={() => onInsert((c, s, e) => wrapSelection(c, s, e, "`", "`"))}
      >
        <Code size={11} />
      </ToolbarButton>

      <Separator />

      <ToolbarButton
        label="Bullet list"
        onClick={() => onInsert((c, s) => insertAtCursor(c, s, "- ", "\n", ""))}
      >
        <List size={11} />
      </ToolbarButton>
      <ToolbarButton
        label="Numbered list"
        onClick={() =>
          onInsert((c, s) => insertAtCursor(c, s, "1. ", "\n", ""))
        }
      >
        <ListOrdered size={11} />
      </ToolbarButton>
      <ToolbarButton
        label="Task item"
        onClick={() =>
          onInsert((c, s) =>
            insertAtCursor(c, s, generateTaskItem(false), "\n", ""),
          )
        }
      >
        <ListChecks size={11} />
      </ToolbarButton>

      <Separator />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex h-6 items-center gap-1 border border-dashed border-border px-2 text-[10px] uppercase tracking-wider text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
            data-ocid="editor_toolbar.insert_trigger"
          >
            Insert
            <ChevronDown size={10} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="min-w-44 rounded-none border-border bg-card font-mono text-xs"
          onCloseAutoFocus={(e) => e.preventDefault()}
          data-ocid="editor_toolbar.insert_menu"
        >
          {[1, 2, 3].map((level) => (
            <DropdownMenuItem
              key={level}
              className="rounded-none px-2 py-1.5 text-xs"
              onSelect={() =>
                onInsert((c, s) =>
                  insertAtCursor(c, s, `${"#".repeat(level)} `, "\n", ""),
                )
              }
            >
              Heading {level}
            </DropdownMenuItem>
          ))}

          <DropdownMenuSeparator />

          {TABLE_SIZES.map((size) => (
            <DropdownMenuItem
              key={size}
              className="rounded-none px-2 py-1.5 text-xs"
              onSelect={() =>
                onInsert((c, s) =>
                  insertAtCursor(
                    c,
                    s,
                    generateTable(size, size),
                    "\n\n",
                    "\n\n",
                  ),
                )
              }
            >
              Table {size}×{size}
            </DropdownMenuItem>
          ))}

          <DropdownMenuSeparator />

          <DropdownMenuItem
            className="rounded-none px-2 py-1.5 text-xs"
            onSelect={() =>
              onInsert((c, s) => insertAtCursor(c, s, "---", "\n", "\n"))
            }
          >
            Horizontal rule
          </DropdownMenuItem>
          <DropdownMenuItem
            className="rounded-none px-2 py-1.5 text-xs"
            onSelect={() =>
              onInsert((c, s, e) => wrapSelection(c, s, e, "[", "](url)"))
            }
          >
            Link
          </DropdownMenuItem>
          <DropdownMenuItem
            className="rounded-none px-2 py-1.5 text-xs"
            onSelect={() =>
              onInsert((c, s) => insertAtCursor(c, s, "![alt](url)", "", ""))
            }
          >
            Image
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <div
        className="ml-auto flex items-center gap-1 text-[10px] text-muted-foreground"
        aria-live="polite"
        aria-label={isSaving ? "Saving…" : "Saved"}
        data-ocid="markdown_editor.loading_state"
      >
        {isSaving ? (
          <>
            <Loader2 size={10} className="animate-spin" />
            <span>Saving…</span>
          </>
        ) : (
          <>
            <Check size={10} />
            <span>Saved</span>
          </>
        )}
      </div>
    </div>
  );
}
