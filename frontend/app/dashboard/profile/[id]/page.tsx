"use client";

import React from "react";
import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import {
  drafterProfileGet,
  drafterProfileUpdate,
  SearchProfilePayload,
  SearchProfileRepresent,
} from "@/lib/backend-client-wrapper";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { ProfileData } from "@/components/profiles/profile-form";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const Switch = dynamic(
  () => import("@/components/ui/switch").then((mod) => mod.Switch),
  { ssr: false },
);

const ProfileForm = dynamic(
  () =>
    import("@/components/profiles/profile-form").then((mod) => mod.ProfileForm),
  { ssr: false },
);

export default function ProfileViewPage() {
  const params = useParams();
  const router = useRouter();
  const profileId = params?.id as string;

  const [profile, setProfile] = React.useState<SearchProfileRepresent | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isEditing, setIsEditing] = React.useState(false);
  const [showResultDialog, setShowResultDialog] = React.useState(false);
  const [resultStatus, setResultStatus] = React.useState<"success" | "error">(
    "success",
  );
  const [resultMessage, setResultMessage] = React.useState("");

  React.useEffect(() => {
    if (!profileId) return;

    const fetchProfile = async () => {
      const { data, error } = await drafterProfileGet(profileId);
      if (error) {
        setError(error);
      } else if (data) {
        setProfile(data);
        setError(null);
      }
      setLoading(false);
    };

    fetchProfile().then(() => {});
  }, [profileId]);

  if (loading) {
    return (
      <div className="flex h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="p-8 space-y-4">
        <div className="text-red-500">{error || "Profile not found"}</div>
        <Button variant="outline" onClick={() => router.back()}>
          <ArrowLeft className="w-4 h-4 mr-2" />
          Go Back
        </Button>
      </div>
    );
  }

  const handleUpdate = async (data: Partial<ProfileData>) => {
    setIsSubmitting(true);
    const { error: updateError } = await drafterProfileUpdate(
      profile.id,
      data as SearchProfilePayload,
    );

    if (updateError) {
      setResultStatus("error");
      setResultMessage(updateError);
      setShowResultDialog(true);
      setIsSubmitting(false);
      return;
    }

    const { data: updatedProfile, error: fetchError } = await drafterProfileGet(
      profile.id,
    );

    setShowResultDialog(true);
    if (fetchError) {
      setResultStatus("error");
      setResultMessage(fetchError);
    } else if (updatedProfile) {
      setProfile(updatedProfile);
      setResultStatus("success");
      setResultMessage("Profile updated successfully.");
      setIsEditing(false);
    }
    setIsSubmitting(false);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10 px-4 md:px-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-6">
        <div className="flex items-center space-x-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              if (isEditing) {
                setIsEditing(false);
              } else {
                router.back();
              }
            }}
            disabled={isSubmitting}
          >
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div>
            <h2 className="text-3xl font-bold tracking-tight">
              {isEditing ? "Edit Profile" : "Profile Details"}
            </h2>
            <p className="text-sm text-muted-foreground">ID: {profile.id}</p>
          </div>
        </div>
        <div className="flex items-center space-x-3 bg-muted/30 px-3 py-1.5 rounded-full border border-muted-foreground/10">
          <Label
            htmlFor="edit-mode"
            className="text-xs font-semibold uppercase tracking-wider text-muted-foreground cursor-pointer select-none"
          >
            {isEditing ? "Editing" : "View mode"}
          </Label>
          <Switch
            id="edit-mode"
            checked={isEditing}
            onCheckedChange={setIsEditing}
            className="scale-90"
          />
        </div>
      </div>

      {profile.disabled_by === "SYSTEM_ERROR" &&
        profile.system_error_reason && (
          <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/30 dark:border-red-800 p-4 overflow-hidden">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400 mt-0.5 shrink-0" />
              <div className="space-y-1 min-w-0 overflow-hidden">
                <p className="font-semibold text-red-800 dark:text-red-300">
                  Profile Disabled by System
                </p>
                <p className="text-sm text-red-700 dark:text-red-400 wrap-break-word max-h-48 overflow-y-auto">
                  {profile.system_error_reason}
                </p>
              </div>
            </div>
          </div>
        )}

      <div
        className={`${isEditing ? "bg-card/70 backdrop-blur-md shadow-xl border-primary/20" : "bg-card shadow-sm border-border"} rounded-xl border p-6 md:p-8 transition-all duration-300`}
      >
        <div className="w-full">
          <ProfileForm
            initialData={profile as unknown as ProfileData}
            onSubmit={handleUpdate}
            onCancel={() => router.back()}
            isSubmitting={isSubmitting}
            error={null}
            readonly={!isEditing || isSubmitting}
            onEdit={() => setIsEditing(true)}
          />
        </div>
      </div>

      {isSubmitting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm transition-all animate-in fade-in duration-200 cursor-not-allowed">
          <div className="flex flex-col items-center gap-4 p-6 bg-card border rounded-xl shadow-2xl animate-in zoom-in-95 duration-200">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <div className="flex flex-col items-center gap-1">
              <p className="text-lg font-semibold tracking-tight">
                Saving Changes
              </p>
              <p className="text-sm text-muted-foreground">
                Please wait while we update your profile...
              </p>
            </div>
          </div>
        </div>
      )}

      <AlertDialog open={showResultDialog} onOpenChange={setShowResultDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              {resultStatus === "success" ? (
                <>
                  <CheckCircle2 className="h-5 w-5 text-green-500" />
                  Success
                </>
              ) : (
                <>
                  <AlertCircle className="h-5 w-5 text-red-500" />
                  Error
                </>
              )}
            </AlertDialogTitle>
            <AlertDialogDescription>{resultMessage}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setShowResultDialog(false)}>
              OK
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
