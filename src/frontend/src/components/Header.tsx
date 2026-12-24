import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { useQueryClient } from "@tanstack/react-query";
import { Menu, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { clearTreeCache } from "../hooks/useQueries";
import { DEFAULT_THEME, getVariant, toggleVariant } from "../lib/themes";

interface HeaderProps {
  onOpenTutorial: () => void;
  onOpenBlog: () => void;
}

export default function Header({ onOpenTutorial, onOpenBlog }: HeaderProps) {
  const { login, clear, loginStatus, identity } = useInternetIdentity();
  const queryClient = useQueryClient();
  const { theme, setTheme } = useTheme();

  const isAuthenticated = !!identity;

  const handleLogout = async () => {
    await clear();
    clearTreeCache();
    queryClient.clear();
  };

  const handleLogin = async () => {
    try {
      await login();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "";
      console.error("Login error:", error);
      if (msg === "User is already authenticated") {
        await clear();
        setTimeout(() => login(), 300);
      }
    }
  };

  const currentTheme = theme || DEFAULT_THEME;
  const isDark = getVariant(currentTheme) === "dark";
  const logoSrc = isDark
    ? "/assets/hyvmind_logo_dark.png"
    : "/assets/hyvmind_logo_light.png";

  const handleThemeToggle = () => {
    setTheme(toggleVariant(currentTheme));
  };

  return (
    <header className="border-b border-dashed border-border bg-background font-mono flex-shrink-0">
      <div className="pl-[12px] pr-2 py-3">
        <div className="flex items-center justify-between">
          {/* Image Logo */}
          <div className="flex items-center">
            <img
              src={logoSrc}
              alt="hyvmind"
              className="h-5 object-contain"
              style={!isDark ? { mixBlendMode: "multiply" } : undefined}
            />
          </div>

          {/* Right Side Controls */}
          <div className="flex items-center gap-0.5">
            {/* Theme toggle button */}
            <Button
              variant="ghost"
              size="sm"
              onClick={handleThemeToggle}
              className="font-mono text-xs hover:bg-accent hover:text-accent-foreground border border-dashed border-transparent hover:border-border"
              aria-label="Toggle theme"
              data-ocid="header.toggle"
              style={{ transform: "scale(1.1)" }}
            >
              {isDark ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>

            {/* Hamburger Menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="font-mono text-xs hover:bg-accent hover:text-accent-foreground border border-dashed border-transparent hover:border-border"
                  data-ocid="header.open_modal_button"
                  style={{ transform: "scale(1.1)" }}
                >
                  <Menu className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="bg-popover text-popover-foreground border border-dashed border-border font-mono min-w-[180px] rounded-none"
                data-ocid="header.dropdown_menu"
              >
                {!isAuthenticated ? (
                  <DropdownMenuItem
                    onClick={handleLogin}
                    disabled={loginStatus === "logging-in"}
                    className="font-mono text-xs cursor-pointer text-muted-foreground hover:text-foreground"
                    data-ocid="header.login.button"
                  >
                    {loginStatus === "logging-in" ? "Logging in..." : "Login"}
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    onClick={handleLogout}
                    className="font-mono text-xs cursor-pointer text-muted-foreground hover:text-foreground"
                    data-ocid="header.logout.button"
                  >
                    Logout
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  onClick={onOpenTutorial}
                  className="font-mono text-xs cursor-pointer text-muted-foreground hover:text-foreground"
                  data-ocid="header.tutorial.button"
                >
                  Tutorial
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    window.open(
                      "https://ipfs.desci.com/ipfs/bafybeih6hvxjamndbc74qu4uhpco5nuixvyikzyboa5pmfnaxxfhaarqci",
                      "_blank",
                    )
                  }
                  className="font-mono text-xs cursor-pointer text-muted-foreground hover:text-foreground"
                >
                  Whitepaper
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    window.open(
                      "https://www.youtube.com/@species-being",
                      "_blank",
                    )
                  }
                  className="font-mono text-xs cursor-pointer text-muted-foreground hover:text-foreground"
                  data-ocid="header.videos.button"
                >
                  Videos
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    window.open(
                      "https://github.com/anshuman-ecc-eth/hyvmind",
                      "_blank",
                    )
                  }
                  className="font-mono text-xs cursor-pointer text-muted-foreground hover:text-foreground"
                >
                  Code
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={onOpenBlog}
                  className="font-mono text-xs cursor-pointer text-muted-foreground hover:text-foreground"
                  data-ocid="header.blog.button"
                >
                  Blog
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
    </header>
  );
}
