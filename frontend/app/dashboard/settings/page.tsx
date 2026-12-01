"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Copy, Key, Loader2, RefreshCw } from "lucide-react";
import {
  userSelfApiKeyGenerate,
  userSelfApiKeyGet,
  userSelfApiKeyRevoke,
  userSelfUpdate,
} from "@/lib/backend-client-wrapper";
import { useAuth } from "@/lib/backend-auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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

export default function SettingsPage() {
  const { user, logout } = useAuth();

  const [apiKey, setApiKey] = useState<string | null>(null);
  const [isLoadingKey, setIsLoadingKey] = useState(false);

  const [formUsername, setFormUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogConfig, setDialogConfig] = useState<{
    title: string;
    description: string;
    actionLabel?: string;
    cancelLabel?: string;
    onAction?: () => void;
    isConfirm?: boolean;
  }>({ title: "", description: "" });

  const showDialog = (
    title: string,
    description: string,
    onAction?: () => void,
    isConfirm = false,
    actionLabel = "Continue",
  ) => {
    setDialogConfig({
      title,
      description,
      onAction,
      isConfirm,
      actionLabel,
      cancelLabel: "Cancel",
    });
    setDialogOpen(true);
  };

  const fetchApiKey = useCallback(async () => {
    setIsLoadingKey(true);

    const { data, error } = await userSelfApiKeyGet();
    if (error) {
      return;
    }
    setApiKey(data?.api_key ?? null);
    setIsLoadingKey(false);
  }, []);

  useEffect(() => {
    const run = async () => {
      await fetchApiKey();
    };

    run().then(() => {});
  }, [fetchApiKey]);

  const handleGenerateKey = async () => {
    const generate = async () => {
      setIsLoadingKey(true);

      if (apiKey) {
        const { error: revokeError } = await userSelfApiKeyRevoke();
        if (revokeError) {
          showDialog("Error", revokeError);
          return;
        }
      }
      const { data, error } = await userSelfApiKeyGenerate();
      if (error) {
        showDialog("Error", error);
      } else {
        setApiKey(data?.api_key ?? null);
      }

      setIsLoadingKey(false);
    };

    if (apiKey) {
      showDialog(
        "Generate New Key",
        "This will revoke your current API key. Existing integrations will break. Continue?",
        generate,
        true,
        "Generate",
      );
    } else {
      await generate();
    }
  };

  const handleRevokeKey = async () => {
    showDialog(
      "Revoke API Key",
      "Are you sure you want to revoke your API key? This action cannot be undone.",
      async () => {
        setIsLoadingKey(true);
        const { error } = await userSelfApiKeyRevoke();

        if (error) {
          showDialog("Error", error);
        } else {
          setApiKey(null);
        }

        setIsLoadingKey(false);
      },
      true,
      "Revoke",
    );
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsUpdatingProfile(true);

    const hasUsernameChange = formUsername && formUsername !== user?.username;

    if (!password && !hasUsernameChange) {
      setIsUpdatingProfile(false);
      return;
    }

    const { error } = await userSelfUpdate(
      password || null,
      hasUsernameChange ? formUsername : null,
    );
    if (error) {
      showDialog("Error", error);
    } else {
      showDialog("Success", "Profile updated successfully");
      setPassword("");
      logout();
    }
    setIsUpdatingProfile(false);
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Settings</h2>
        <p className="text-muted-foreground">
          Manage your account settings and API access.
        </p>
      </div>

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Profile Settings</CardTitle>
            <CardDescription>
              Update your username and password.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleUpdateProfile}
              className="space-y-4"
              autoComplete="off"
            >
              <div className="space-y-2">
                <Label>Username</Label>
                <Input
                  value={formUsername}
                  onChange={(e) => setFormUsername(e.target.value)}
                  placeholder="(Unchanged)"
                  autoComplete="off"
                  data-lpignore="true"
                />
              </div>
              <div className="space-y-2">
                <Label>New Password</Label>
                <Input
                  type="text"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="(Unchanged)"
                  minLength={5}
                  autoComplete="off"
                  data-lpignore="true"
                />
              </div>
              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  disabled={isUpdatingProfile || (!password && !formUsername)}
                >
                  {isUpdatingProfile && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  Save Changes
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Key className="w-5 h-5" /> API Key
            </CardTitle>
            <CardDescription>
              Use this key to authenticate with the API programmatically
              (Header: <code>API-KEY: key</code>).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
              <div className="flex-1 relative">
                <Input
                  value={apiKey || "No API key generated"}
                  readOnly
                  className="pr-10 font-mono"
                />
              </div>
              <Button
                variant="outline"
                size="icon"
                onClick={() => {
                  if (apiKey) {
                    navigator.clipboard.writeText(apiKey).then(() => {});
                  }
                }}
                disabled={!apiKey}
                title="Copy Key"
              >
                <Copy className="w-4 h-4" />
              </Button>
            </div>
          </CardContent>
          <CardFooter className="flex justify-end gap-2">
            {apiKey && (
              <Button
                variant="destructive"
                onClick={handleRevokeKey}
                disabled={isLoadingKey}
              >
                Revoke Key
              </Button>
            )}
            <Button onClick={handleGenerateKey} disabled={isLoadingKey}>
              {isLoadingKey ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="mr-2 h-4 w-4" />
              )}
              {apiKey ? "Regenerate Key" : "Generate Key"}
            </Button>
          </CardFooter>
        </Card>
      </div>

      <AlertDialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{dialogConfig.title}</AlertDialogTitle>
            <AlertDialogDescription>
              {dialogConfig.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {dialogConfig.isConfirm ? (
              <>
                <AlertDialogCancel>
                  {dialogConfig.cancelLabel}
                </AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    dialogConfig.onAction?.();
                    setDialogOpen(false);
                  }}
                >
                  {dialogConfig.actionLabel}
                </AlertDialogAction>
              </>
            ) : (
              <AlertDialogAction onClick={() => setDialogOpen(false)}>
                OK
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
