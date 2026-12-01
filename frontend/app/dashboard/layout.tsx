"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/backend-auth-context";
import { upworkGetAuthStatus } from "@/lib/backend-client-wrapper";
import {
  AlertCircle,
  FileBracesCorner,
  Files,
  LayoutDashboard,
  LogOut,
  Menu,
  NotebookText,
  Play,
  Settings,
  Terminal,
  Users,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

const GITHUB_REPO_URL = "https://github.com/MusaChowdhury/DraftUp";

function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const pathname = usePathname();

  const isAdmin = user?.role === "admin";
  const [authStatus, setAuthStatus] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    if (!isAdmin) return;

    const checkAuth = async () => {
      const { data } = await upworkGetAuthStatus();
      if (data) {
        setAuthStatus(data.is_authenticated);
      }
    };

    void checkAuth();

    const intervalId = setInterval(() => {
      void checkAuth();
    }, 3000);

    return () => clearInterval(intervalId);
  }, [isAdmin]);

  const navItems = [
    {
      label: "Metrics",
      href: "/dashboard",
      icon: LayoutDashboard,
      show: isAdmin,
    },
    {
      label: "System Logs",
      href: "/dashboard/logs",
      icon: Terminal,
      show: isAdmin,
    },
    {
      label: "My Profiles",
      href: "/dashboard/profiles/self",
      icon: NotebookText,
      show: true,
    },
    {
      label: "Profile Management",
      href: "/dashboard/profiles/internal",
      icon: Files,
      show: isAdmin,
    },
    {
      label: "User Management",
      href: "/dashboard/users",
      icon: Users,
      show: isAdmin,
    },
    {
      label: "Upwork Integration",
      href: "/dashboard/upwork",
      icon: FileBracesCorner,
      show: isAdmin,
    },
    {
      label: "Playground",
      href: "/dashboard/playground",
      icon: Play,
      show: true,
    },
    {
      label: "Settings",
      href: "/dashboard/settings",
      icon: Settings,
      show: true,
    },
  ];

  return (
    <div className="flex h-screen bg-gray-100 dark:bg-gray-900">
      <aside className="w-64 bg-white dark:bg-gray-800 border-r border-gray-200 dark:border-gray-700 hidden md:flex flex-col">
        {isAdmin && authStatus === false && (
          <Link
            href="/dashboard/upwork"
            className="flex items-center gap-2 px-4 py-2 text-xs bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>Please authenticate with Upwork</span>
          </Link>
        )}
        <div className="p-6">
          <h1 className="text-2xl font-bold bg-linear-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
            DraftUp
          </h1>
        </div>

        <nav className="flex-1 px-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            if (!item.show) return null;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center px-4 py-3 text-sm font-medium rounded-lg transition-colors ${
                  isActive
                    ? "bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400"
                    : "text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
                }`}
              >
                <item.icon className="w-5 h-5 mr-3" />
                {item.label}
              </Link>
            );
          })}

          <div className="pt-2 mt-2 border-t border-gray-100 dark:border-gray-700/60">
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="flex items-center px-4 py-3 text-sm font-medium rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
            >
              <GitHubIcon className="w-5 h-5 mr-3 shrink-0" />
              <span>Star on GitHub</span>
            </a>
          </div>
        </nav>

        <div className="p-4 border-t border-gray-200 dark:border-gray-700">
          <div className="flex items-center mb-4 px-4">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                {user?.username}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                {user?.role}
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            className="w-full justify-start text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20"
            onClick={logout}
          >
            <LogOut className="w-4 h-4 mr-2" />
            Sign Out
          </Button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="md:hidden flex items-center justify-between p-4 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
          <div className="font-bold text-lg bg-linear-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
            DraftUp
          </div>
          <Sheet>
            <SheetTrigger
              id="mobile-nav-trigger"
              className={buttonVariants({ variant: "ghost", size: "icon" })}
            >
              <Menu className="w-6 h-6" />
            </SheetTrigger>
            <SheetContent side="left" className="w-75 sm:w-100 p-0">
              <SheetHeader className="p-6 text-left border-b border-gray-200 dark:border-gray-700">
                <SheetTitle className="text-2xl font-bold bg-linear-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
                  DraftUp
                </SheetTitle>
                <SheetDescription className="text-sm text-muted-foreground">
                  Mobile Navigation
                </SheetDescription>
              </SheetHeader>
              <div className="flex flex-col h-[calc(100vh-80px)]">
                {isAdmin && authStatus === false && (
                  <Link
                    href="/dashboard/upwork"
                    className="flex items-center gap-2 mx-4 mt-4 px-3 py-2 text-xs bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors rounded-lg"
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Please authenticate with Upwork</span>
                  </Link>
                )}
                <nav className="flex-1 px-4 py-4 space-y-1 overflow-y-auto">
                  {navItems.map((item) => {
                    if (!item.show) return null;
                    const isActive = pathname === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`flex items-center px-4 py-3 text-sm font-medium rounded-lg transition-colors ${
                          isActive
                            ? "bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400"
                            : "text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
                        }`}
                      >
                        <item.icon className="w-5 h-5 mr-3" />
                        {item.label}
                      </Link>
                    );
                  })}

                  <div className="pt-2 mt-2 border-t border-gray-100 dark:border-gray-700/60">
                    <a
                      href={GITHUB_REPO_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center px-4 py-3 text-sm font-medium rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                    >
                      <GitHubIcon className="w-5 h-5 mr-3 shrink-0" />
                      <span>Star on GitHub</span>
                    </a>
                  </div>
                </nav>
                <div className="p-4 border-t border-gray-200 dark:border-gray-700">
                  <div className="flex items-center mb-4 px-4">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                        {user?.username}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                        {user?.role}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    className="w-full justify-start text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20"
                    onClick={logout}
                  >
                    <LogOut className="w-4 h-4 mr-2" />
                    Sign Out
                  </Button>
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>

        <main className="flex-1 overflow-y-auto px-4 pb-8 pt-4 md:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
