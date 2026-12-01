"use client";

import React, { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eraser, Eye, Loader2, Pause, Play, Plus, Trash2 } from "lucide-react";
import {
  drafterProfileDelete,
  drafterProfileDeleteCheckedJobCache,
  drafterProfileDisable,
  drafterProfileEnable,
  drafterProfileInternalList,
  drafterProfileSelfList,
  SearchProfileListItem,
} from "@/lib/backend-client-wrapper";
import { useAuth } from "@/lib/backend-auth-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export default function ProfilesPage({
  params,
}: {
  params: Promise<{ view: string }>;
}) {
  const { view } = use(params);
  const router = useRouter();

  const isInternal = view === "internal";
  const { user } = useAuth();

  const getDisabledByLabel = (
    disabledBy: string | null | undefined,
  ): string => {
    switch (disabledBy) {
      case "SYSTEM_ERROR":
        return "Disabled By System";
      case "BY_ADMIN":
        return "Disabled By Admin";
      case "BY_USER":
      default:
        return "Disabled";
    }
  };

  const [profiles, setProfiles] = useState<SearchProfileListItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [offset, setOffset] = useState(0);
  const [limit] = useState(10);

  const [isLoading, setIsLoading] = useState(true);

  const [confirmationDialogOpen, setConfirmationDialogOpen] = useState(false);
  const [profileInAction, setProfileInAction] =
    useState<SearchProfileListItem | null>(null);
  const [actionType, setActionType] = useState<
    "enable" | "disable" | "delete" | "clear_cache" | null
  >(null);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [actionResult, setActionResult] = useState<"success" | "error" | null>(
    null,
  );
  const [actionMessage, setActionMessage] = useState<string>("");

  const fetchProfiles = useCallback(
    async (background = false) => {
      const { data } = isInternal
        ? await drafterProfileInternalList(offset, limit)
        : await drafterProfileSelfList(offset, limit);

      if (data) {
        setProfiles(data.data);
        setTotalCount(data.count);
      }

      if (!background) setIsLoading(false);
    },
    [offset, limit, isInternal],
  );

  useEffect(() => {
    const run = async () => {
      await fetchProfiles();
    };

    run().then(() => {});

    return () => {};
  }, [fetchProfiles]);

  useEffect(() => {
    const intervalId = setInterval(() => {
      fetchProfiles(true).then(() => {});
    }, 5000);

    return () => clearInterval(intervalId);
  }, [fetchProfiles]);

  const openConfirmation = (
    profile: SearchProfileListItem,
    type: "enable" | "disable" | "delete" | "clear_cache",
  ) => {
    setProfileInAction(profile);
    setActionType(type);
    setActionResult(null);
    setActionMessage("");
    setConfirmationDialogOpen(true);
  };

  const confirmAction = async () => {
    if (!profileInAction || !actionType) return;

    setIsActionLoading(true);
    setActionResult(null);
    setActionMessage("");

    let error: string | null = null;
    let successMsg = "";

    try {
      switch (actionType) {
        case "enable":
          ({ error } = await drafterProfileEnable(profileInAction.id));
          successMsg = "Profile enabled successfully.";
          break;
        case "disable":
          ({ error } = await drafterProfileDisable(profileInAction.id));
          successMsg = "Profile disabled successfully.";
          break;
        case "delete":
          ({ error } = await drafterProfileDelete(profileInAction.id));
          successMsg = "Profile deleted successfully.";
          break;
        case "clear_cache":
          ({ error } = await drafterProfileDeleteCheckedJobCache(
            profileInAction.id,
          ));
          successMsg = "Cache cleared successfully.";
          break;
      }

      if (error) {
        setActionResult("error");
        setActionMessage(error);
      } else {
        await fetchProfiles();
        setActionResult("success");
        setActionMessage(successMsg);
      }
    } catch {
      setActionResult("error");
      setActionMessage("An unexpected error occurred.");
    } finally {
      setIsActionLoading(false);
    }
  };

  if (isInternal && user?.role !== "admin") {
    return <div className="p-8 text-center text-red-500">Access Denied</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 md:gap-0">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">
            {isInternal ? "Profile Management" : "My Profiles"}
          </h2>
          <p className="text-muted-foreground">
            {isInternal
              ? "Manage search profiles in the system."
              : "Manage your Upwork search profiles and automations."}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto">
          {!isInternal && (
            <Button onClick={() => router.push("/dashboard/profile/create")}>
              <Plus className="mr-2 h-4 w-4" /> Create Profile
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-md border bg-white dark:bg-gray-800 shadow">
        <div className="relative w-full overflow-auto">
          {/* Mobile View */}
          <div className="block md:hidden">
            {isLoading ? (
              <div className="p-4 text-center">
                <Loader2 className="h-6 w-6 animate-spin mx-auto" />
              </div>
            ) : profiles.length === 0 ? (
              <div className="p-4 text-center text-muted-foreground">
                No profiles found.
              </div>
            ) : (
              <div className="space-y-4 p-2 md:p-4">
                {profiles.map((profile) => (
                  <div
                    key={profile.id}
                    className="flex flex-col space-y-3 rounded-lg border p-4 shadow-sm bg-card"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className="font-medium line-clamp-2"
                        title={profile.query}
                      >
                        {profile.query}
                      </div>
                      <Badge
                        variant={profile.disabled ? "destructive" : "secondary"}
                        className={`shrink-0 ${
                          !profile.disabled
                            ? "bg-green-100 text-green-800 hover:bg-green-100"
                            : ""
                        }`}
                      >
                        {profile.disabled ? "Disabled" : "Active"}
                      </Badge>
                    </div>

                    {profile.disabled && profile.disabled_by && (
                      <div className="text-xs text-muted-foreground">
                        {getDisabledByLabel(profile.disabled_by)}
                      </div>
                    )}

                    {isInternal && (
                      <div className="text-sm text-muted-foreground">
                        Created by: {profile.created_by}
                      </div>
                    )}

                    <div className="text-sm text-muted-foreground">
                      Created:{" "}
                      {new Date(profile.created_at).toLocaleDateString()}
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2 border-t mt-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          router.push(`/dashboard/profile/${profile.id}`)
                        }
                      >
                        <Eye className="h-4 w-4 mr-1" /> View
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openConfirmation(profile, "clear_cache")}
                      >
                        <Eraser className="h-4 w-4 mr-1" /> Cache
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          openConfirmation(
                            profile,
                            profile.disabled ? "enable" : "disable",
                          )
                        }
                        className={
                          profile.disabled
                            ? "text-green-600"
                            : "text-yellow-600"
                        }
                      >
                        {profile.disabled ? (
                          <Play className="h-4 w-4 mr-1" />
                        ) : (
                          <Pause className="h-4 w-4 mr-1" />
                        )}
                        {profile.disabled ? "Enable" : "Disable"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openConfirmation(profile, "delete")}
                        className="text-red-600"
                      >
                        <Trash2 className="h-4 w-4 mr-1" /> Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <table className="hidden md:table w-full caption-bottom text-sm text-left">
            <thead className="[&_tr]:border-b">
              <tr className="border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted">
                <th className="h-12 px-4 align-middle font-medium text-muted-foreground">
                  Query
                </th>
                <th className="h-12 px-4 align-middle font-medium text-muted-foreground">
                  Status
                </th>
                {isInternal && (
                  <th className="h-12 px-4 align-middle font-medium text-muted-foreground">
                    Created By
                  </th>
                )}
                <th className="h-12 px-4 align-middle font-medium text-muted-foreground">
                  Created At
                </th>
                <th className="h-12 px-4 align-middle font-medium text-muted-foreground text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="[&_tr:last-child]:border-0">
              {isLoading ? (
                <tr>
                  <td colSpan={isInternal ? 5 : 4} className="h-24 text-center">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto" />
                  </td>
                </tr>
              ) : profiles.length === 0 ? (
                <tr>
                  <td
                    colSpan={isInternal ? 5 : 4}
                    className="h-24 text-center text-muted-foreground"
                  >
                    No profiles found.
                  </td>
                </tr>
              ) : (
                profiles.map((profile) => (
                  <tr
                    key={profile.id}
                    className="border-b transition-colors hover:bg-muted/50"
                  >
                    <td
                      className="p-4 align-middle font-medium max-w-50 truncate"
                      title={profile.query}
                    >
                      {profile.query}
                    </td>
                    <td className="p-4 align-middle">
                      <Badge
                        variant={profile.disabled ? "destructive" : "secondary"}
                        className={
                          !profile.disabled
                            ? "bg-green-100 text-green-800 hover:bg-green-100"
                            : ""
                        }
                      >
                        {profile.disabled ? "Disabled" : "Active"}
                      </Badge>
                      {profile.disabled && profile.disabled_by && (
                        <span className="text-xs text-muted-foreground ml-2">
                          ({getDisabledByLabel(profile.disabled_by)})
                        </span>
                      )}
                    </td>
                    {isInternal && (
                      <td className="p-4 align-middle text-muted-foreground">
                        {profile.created_by}
                      </td>
                    )}
                    <td className="p-4 align-middle text-muted-foreground">
                      {new Date(profile.created_at).toLocaleDateString()}
                    </td>
                    <td className="p-4 align-middle text-right flex justify-end space-x-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          router.push(`/dashboard/profile/${profile.id}`)
                        }
                        title="View Profile"
                      >
                        <Eye className="h-4 w-4 mr-1" /> View
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openConfirmation(profile, "clear_cache")}
                        title="Clear Cache"
                      >
                        <Eraser className="h-4 w-4 mr-1" /> Cache
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          openConfirmation(
                            profile,
                            profile.disabled ? "enable" : "disable",
                          )
                        }
                        title={profile.disabled ? "Enable" : "Disable"}
                        className={
                          profile.disabled
                            ? "text-green-600"
                            : "text-yellow-600"
                        }
                      >
                        {profile.disabled ? (
                          <>
                            <Play className="h-4 w-4 mr-1" /> Enable
                          </>
                        ) : (
                          <>
                            <Pause className="h-4 w-4 mr-1" /> Disable
                          </>
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openConfirmation(profile, "delete")}
                        className="text-red-600"
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4 mr-1" /> Delete
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      <div className="flex items-center justify-end space-x-2 py-4">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setIsLoading(true);
            setOffset(Math.max(0, offset - limit));
          }}
          disabled={offset === 0 || isLoading}
        >
          Previous
        </Button>
        <span className="text-sm text-muted-foreground">
          Page {Math.floor(offset / limit) + 1} of{" "}
          {Math.ceil(totalCount / limit) || 1}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setIsLoading(true);
            setOffset(offset + limit);
          }}
          disabled={offset + limit >= totalCount || isLoading}
        >
          Next
        </Button>
      </div>

      <AlertDialog
        open={confirmationDialogOpen}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmationDialogOpen(false);
            setProfileInAction(null);
            setActionType(null);
            setActionResult(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {actionResult === "success"
                ? "Success"
                : actionResult === "error"
                  ? "Error"
                  : actionType === "enable"
                    ? "Enable Profile"
                    : actionType === "disable"
                      ? "Disable Profile"
                      : actionType === "delete"
                        ? "Delete Profile"
                        : "Clear Job Cache"}
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-4">
              {actionResult === null && (
                <>
                  <span className="block">
                    Are you sure you want to{" "}
                    {actionType === "clear_cache"
                      ? "clear the job cache for"
                      : actionType}{" "}
                    the profile <strong>{profileInAction?.query}</strong>?
                  </span>
                  {actionType === "delete" && (
                    <span className="block text-destructive font-medium">
                      This action cannot be undone.
                    </span>
                  )}
                  {actionType === "clear_cache" && (
                    <span className="block text-muted-foreground text-sm">
                      If you clear the job cache, the system will re-process all
                      previous jobs which will get duplicated. This is only
                      meant for testing out new profile prompts.
                    </span>
                  )}
                </>
              )}
              {actionResult === "success" && (
                <span className="text-green-600 font-medium">
                  {actionMessage}
                </span>
              )}
              {actionResult === "error" && (
                <span className="text-destructive font-medium block">
                  {actionMessage}
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {actionResult === "success" ? (
              <AlertDialogAction
                onClick={() => setConfirmationDialogOpen(false)}
              >
                Close
              </AlertDialogAction>
            ) : (
              <>
                <AlertDialogCancel disabled={isActionLoading}>
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  onClick={(e) => {
                    e.preventDefault();
                    confirmAction().then(() => {});
                  }}
                  disabled={isActionLoading}
                  className={
                    actionResult === "error"
                      ? ""
                      : actionType === "enable"
                        ? "bg-green-600 hover:bg-green-700"
                        : actionType === "delete"
                          ? "bg-destructive hover:bg-destructive/90"
                          : ""
                  }
                >
                  {isActionLoading && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  {actionResult === "error" ? "Try Again" : "Confirm"}
                </AlertDialogAction>
              </>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
