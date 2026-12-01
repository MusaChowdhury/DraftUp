"use client";

import React from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import {
  drafterProfileCreate,
  SearchProfilePayload,
} from "@/lib/backend-client-wrapper";
import { Button } from "@/components/ui/button";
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

const ProfileForm = dynamic(
  () =>
    import("@/components/profiles/profile-form").then((mod) => mod.ProfileForm),
  { ssr: false },
);

export default function ProfileCreatePage() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [showResultDialog, setShowResultDialog] = React.useState(false);
  const [creationStatus, setCreationStatus] = React.useState<
    "idle" | "loading" | "success" | "error"
  >("idle");
  const [resultMessage, setResultMessage] = React.useState("");

  const handleCreate = async (data: Partial<ProfileData>) => {
    setIsSubmitting(true);
    setCreationStatus("loading");
    setResultMessage("Creating profile...");
    setShowResultDialog(true);

    const { error } = await drafterProfileCreate(data as SearchProfilePayload);

    if (error) {
      setCreationStatus("error");
      setResultMessage(error);
      setIsSubmitting(false);
    } else {
      setCreationStatus("success");
      setResultMessage("Profile created successfully.");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-10 px-4">
      <div className="flex items-center space-x-4 pt-6">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => router.back()}
          disabled={isSubmitting}
        >
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div>
          <h2 className="text-3xl font-bold tracking-tight">
            Create Job Profile
          </h2>
          <p className="text-muted-foreground">
            Configure a new profile for draft generation.
          </p>
        </div>
      </div>

      <div className="bg-card rounded-lg border shadow-sm p-6">
        <ProfileForm
          onSubmit={handleCreate}
          onCancel={() => router.back()}
          isSubmitting={isSubmitting}
          error={null}
          readonly={isSubmitting}
        />
      </div>

      <AlertDialog open={showResultDialog} onOpenChange={setShowResultDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              {creationStatus === "loading" && (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Creating Profile...
                </>
              )}
              {creationStatus === "success" && (
                <>
                  <CheckCircle2 className="h-5 w-5 text-green-500" />
                  Success
                </>
              )}
              {creationStatus === "error" && (
                <>
                  <AlertCircle className="h-5 w-5 text-red-500" />
                  Error
                </>
              )}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {creationStatus === "loading" ? (
                <span className="flex flex-col items-center gap-4 py-4">
                  <span>Please wait while we create your profile.</span>
                </span>
              ) : (
                resultMessage
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction
              disabled={creationStatus === "loading"}
              onClick={() => {
                if (creationStatus === "success") {
                  router.push("/dashboard/profiles/self");
                } else {
                  setShowResultDialog(false);
                }
              }}
            >
              {creationStatus === "loading" ? "Processing..." : "OK"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
