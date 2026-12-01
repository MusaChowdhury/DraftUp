"use client";

import React from "react";
import { LogViewer } from "@/components/log-viewer";
import { useAuth } from "@/lib/backend-auth-context";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

export default function LogsPage() {
  const { user } = useAuth();
  const router = useRouter();

  React.useEffect(() => {
    if (user && user.role !== "admin") {
      router.push("/dashboard");
    }
  }, [user, router]);

  if (!user || user.role !== "admin") {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <LogViewer />
    </div>
  );
}
