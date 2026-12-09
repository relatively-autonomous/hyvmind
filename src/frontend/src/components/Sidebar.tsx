interface SidebarProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  isAdmin: boolean;
}

const TABS = [
  { id: "notes", label: "Editor", ocid: "sidebar.tab.notes" },
  { id: "graphs", label: "Graphs", ocid: "sidebar.tab.graphs" },
  { id: "public", label: "Public", ocid: "sidebar.tab.public" },
  { id: "forum", label: "Forum", ocid: "sidebar.tab.forum" },
  { id: "settings", label: "Settings", ocid: "sidebar.tab.settings" },
  { id: "terminal", label: "Terminal", ocid: "sidebar.tab.terminal" },
] as const;

export function Sidebar({
  activeTab,
  onTabChange,
  collapsed,
  onToggleCollapse,
  isAdmin,
}: SidebarProps) {
  const visibleTabs = TABS.filter((t) => t.id !== "terminal" || isAdmin);
  return (
    <div
      className={`flex flex-col h-full border-r border-border bg-background transition-all duration-200 ${
        collapsed ? "w-[40px]" : "w-[200px]"
      }`}
    >
      {collapsed ? (
        <div className="flex-1" />
      ) : (
        <div className="flex flex-col flex-1 pt-2">
          {visibleTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                type="button"
                key={tab.id}
                data-ocid={tab.ocid}
                onClick={() => onTabChange(tab.id)}
                className={`w-full py-3 px-2 flex items-center justify-center transition-colors duration-150 ${
                  isActive
                    ? "bg-accent text-accent-foreground border-l-2 border-primary"
                    : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                }`}
              >
                <span className="text-xs font-medium select-none">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <button
        type="button"
        data-ocid="sidebar.toggle-collapse"
        onClick={onToggleCollapse}
        className="p-2 w-full flex items-center justify-center text-muted-foreground hover:text-foreground border-t border-border transition-colors duration-150"
      >
        {collapsed ? "»" : "«"}
      </button>
    </div>
  );
}
