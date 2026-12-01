"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Key,
  Loader2,
  Search,
  Trash2,
  User,
} from "lucide-react";
import {
  AuthenticatedUserProfile,
  Job,
  UpworkApiCredentialRepresent,
  upworkCredentialDelete,
  upworkCredentialGet,
  upworkCredentialSet,
  upworkGetAuthenticatedUser,
  upworkGetAuthStatus,
  upworkGetAuthUrl,
  upworkQueryJobsByRecency,
  upworkValidateAuthCode,
} from "@/lib/backend-client-wrapper";
import { useAuth } from "@/lib/backend-auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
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

function UpworkPageContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();

  const [authStatus, setAuthStatus] = useState<boolean | null>(null);
  const [credentials, setCredentials] =
    useState<UpworkApiCredentialRepresent | null>(null);
  const [authenticatedUser, setAuthenticatedUser] =
    useState<AuthenticatedUserProfile | null>(null);
  const [showProfileUrl, setShowProfileUrl] = useState(false);

  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [callbackUrl, setCallbackUrl] = useState("");
  const [isSettingCredentials, setIsSettingCredentials] = useState(false);

  const [showSecrets, setShowSecrets] = useState(false);

  const [authCode, setAuthCode] = useState("");
  const [isExchanging, setIsExchanging] = useState(false);

  const [query, setQuery] = useState("");
  const [queryResults, setQueryResults] = useState<Job[]>([]);
  const [isQuerying, setIsQuerying] = useState(false);

  const [showUrlMismatchAlert, setShowUrlMismatchAlert] = useState(false);
  const [pendingAuthUrl, setPendingAuthUrl] = useState<string | null>(null);

  const [saveResultDialogOpen, setSaveResultDialogOpen] = useState(false);
  const [saveResultStatus, setSaveResultStatus] = useState<"success" | "error">(
    "success",
  );
  const [saveResultMessage, setSaveResultMessage] = useState("");

  const [autoAuthModalOpen, setAutoAuthModalOpen] = useState(false);
  const [autoAuthStatus, setAutoAuthStatus] = useState<
    "loading" | "success" | "error"
  >("loading");
  const [autoAuthError, setAutoAuthError] = useState("");

  const [showManualEntry, setShowManualEntry] = useState(false);
  const [manualAuthFailed, setManualAuthFailed] = useState(false);
  const [deleteConfirmDialogOpen, setDeleteConfirmDialogOpen] = useState(false);
  const hasValidatedCode = useRef(false);

  const dashboardBaseUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return window.location.origin + "/dashboard/upwork";
  }, []);

  const isDirty = useMemo(() => {
    if (!credentials) {
      return (
        clientId !== "" ||
        clientSecret !== "" ||
        (callbackUrl !== "" && callbackUrl !== dashboardBaseUrl)
      );
    }
    return (
      clientId !== credentials.client_id ||
      clientSecret !== credentials.client_secret ||
      callbackUrl !== credentials.callback_url
    );
  }, [credentials, clientId, clientSecret, callbackUrl, dashboardBaseUrl]);

  const fetchStatus = useCallback(async () => {
    const [statusResponse, credentialsResponse] = await Promise.all([
      upworkGetAuthStatus(),
      upworkCredentialGet(),
    ]);

    if (!statusResponse.error && statusResponse.data) {
      setAuthStatus(statusResponse.data.is_authenticated);
      if (statusResponse.data.is_authenticated) {
        const profileRes = await upworkGetAuthenticatedUser();
        if (profileRes.data) {
          setAuthenticatedUser(profileRes.data);
        }
      } else {
        setAuthenticatedUser(null);
      }
    }

    if (credentialsResponse.error) {
      setCredentials(null);
      setCallbackUrl(dashboardBaseUrl);
    } else if (credentialsResponse.data) {
      setCredentials(credentialsResponse.data);
      setClientId(credentialsResponse.data.client_id);
      setClientSecret(credentialsResponse.data.client_secret);
      setCallbackUrl(credentialsResponse.data.callback_url);
    }
  }, [dashboardBaseUrl]);

  useEffect(() => {
    const run = async () => {
      void (await fetchStatus());
    };
    run().then(() => {});
    return () => {};
  }, [fetchStatus]);

  useEffect(() => {
    const code = searchParams.get("code");
    if (code && !isExchanging && !hasValidatedCode.current) {
      const validate = async () => {
        hasValidatedCode.current = true;
        setIsExchanging(true);
        setAutoAuthModalOpen(true);
        setAutoAuthStatus("loading");

        const { error } = await upworkValidateAuthCode(code);
        if (error) {
          setAutoAuthStatus("error");
          setAutoAuthError(error);
        } else {
          setAutoAuthStatus("success");
          await fetchStatus();
        }
        window.history.replaceState({}, "", window.location.pathname);
        setIsExchanging(false);
      };
      void validate();
    }
  }, [fetchStatus, isExchanging, searchParams]);

  const handleSetCredentials = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSettingCredentials(true);

    const { error } = await upworkCredentialSet(
      clientId,
      clientSecret,
      callbackUrl,
    );

    setSaveResultDialogOpen(true);
    if (error) {
      setSaveResultStatus("error");
      setSaveResultMessage(error);
    } else {
      setSaveResultStatus("success");
      setSaveResultMessage("Credentials saved successfully.");
      await fetchStatus();
    }
    setIsSettingCredentials(false);
  };

  const handleDeleteCredentials = async () => {
    setDeleteConfirmDialogOpen(true);
  };

  const confirmDeleteCredentials = async () => {
    setDeleteConfirmDialogOpen(false);
    const { error } = await upworkCredentialDelete();
    if (error) {
      setSaveResultDialogOpen(true);
      setSaveResultStatus("error");
      setSaveResultMessage(error);
      return;
    }
    await fetchStatus();
    setCredentials(null);
    setAuthStatus(false);
    setAuthenticatedUser(null);
    setClientId("");
    setClientSecret("");
    setCallbackUrl(dashboardBaseUrl);
  };

  const startAuthFlow = (url: string, sameTab: boolean) => {
    if (sameTab) {
      window.location.href = url;
    } else {
      window.open(url, "_blank");
    }
  };

  const initiateUpworkAuthFlow = async () => {
    const { data, error } = await upworkGetAuthUrl();
    if (error) {
      setSaveResultDialogOpen(true);
      setSaveResultStatus("error");
      setSaveResultMessage(error);
      return;
    }

    if (!data) return;

    const isMatch = callbackUrl === dashboardBaseUrl;

    if (!isMatch) {
      setPendingAuthUrl(data.authorization_url);
      setShowUrlMismatchAlert(true);
    } else {
      startAuthFlow(data.authorization_url, true);
    }
  };

  const handleManualAuth = () => {
    if (pendingAuthUrl) {
      startAuthFlow(pendingAuthUrl, false);
      setShowUrlMismatchAlert(false);
      setShowManualEntry(true);
    }
  };

  const handleExchangeCode = async () => {
    if (!authCode) return;
    setIsExchanging(true);

    const { error } = await upworkValidateAuthCode(authCode);
    if (error) {
      setManualAuthFailed(true);
      setSaveResultDialogOpen(true);
      setSaveResultStatus("error");
      setSaveResultMessage(error);
    } else {
      setManualAuthFailed(false);
      setSaveResultDialogOpen(true);
      setSaveResultStatus("success");
      setSaveResultMessage("Manual authentication successful!");
      setAuthCode("");
      await fetchStatus();
    }
    setIsExchanging(false);
  };

  const handleQueryJobs = async () => {
    if (!query) return;
    setIsQuerying(true);
    setQueryResults([]);

    const { data, error } = await upworkQueryJobsByRecency(query);
    if (error) {
      setSaveResultDialogOpen(true);
      setSaveResultStatus("error");
      setSaveResultMessage(error);
    } else if (data) {
      setQueryResults(data.jobs);
      await fetchStatus();
    }
    setIsQuerying(false);
  };

  if (user?.role !== "admin") {
    return <div className="p-8 text-center text-red-500">Access Denied</div>;
  }

  return (
    <div className="space-y-8 pb-10">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">
          Upwork Integration
        </h2>
        <p className="text-muted-foreground">
          Manage API credentials and monitor connection status.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {authStatus && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                Connection Status
                <CheckCircle2 className="text-green-500" />
              </CardTitle>
              <CardDescription>
                Connected to Upwork GraphQL API.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {authenticatedUser && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50 border">
                    <div className="flex items-center gap-3">
                      <User className="w-5 h-5 text-muted-foreground" />
                      <div className="flex flex-col">
                        <span className="text-sm font-medium">
                          Authenticated Profile
                        </span>
                        <span className="text-xs text-muted-foreground break-all">
                          {showProfileUrl
                            ? authenticatedUser.profile_url
                            : "••••••••••••••••••••"}
                        </span>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setShowProfileUrl(!showProfileUrl)}
                    >
                      {showProfileUrl ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        <Card className={!authStatus ? "md:col-span-2" : ""}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Key className="w-5 h-5" /> API Credentials
            </CardTitle>
            <CardDescription>
              Set your Upwork Client ID and Secret.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSetCredentials} className="space-y-4">
              {authStatus && (
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-medium">API Credentials</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    onClick={() => setShowSecrets(!showSecrets)}
                  >
                    {showSecrets ? (
                      <>
                        <EyeOff className="h-4 w-4" />
                        Hide Secrets
                      </>
                    ) : (
                      <>
                        <Eye className="h-4 w-4" />
                        Show Secrets
                      </>
                    )}
                  </Button>
                </div>
              )}
              <div className="space-y-2">
                <Label>Client ID (Key)</Label>
                <Input
                  value={
                    !authStatus || showSecrets
                      ? clientId
                      : clientId
                        ? "••••••••••••••••"
                        : ""
                  }
                  onChange={(e) => setClientId(e.target.value)}
                  type="text"
                  autoComplete="off"
                  data-1p-ignore
                  data-lpignore="true"
                  data-form-type="other"
                  required
                  readOnly={!!authStatus}
                  placeholder="Enter Client ID"
                  className={
                    authStatus && !showSecrets && clientId ? "font-mono" : ""
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Client Secret</Label>
                <Input
                  value={
                    !authStatus || showSecrets
                      ? clientSecret
                      : clientSecret
                        ? "••••••••••••••••"
                        : ""
                  }
                  onChange={(e) => setClientSecret(e.target.value)}
                  type="text"
                  autoComplete="off"
                  data-1p-ignore
                  data-lpignore="true"
                  data-form-type="other"
                  required
                  readOnly={!!authStatus}
                  placeholder="Enter Client Secret"
                  className={
                    authStatus && !showSecrets && clientSecret
                      ? "font-mono"
                      : ""
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Callback URL</Label>
                <Input
                  value={callbackUrl}
                  onChange={(e) => setCallbackUrl(e.target.value)}
                  required
                />
                <div className="p-3 bg-muted/40 rounded-md border border-dashed text-[11px] text-muted-foreground space-y-1">
                  <p className="font-semibold text-primary/80">
                    API Config Tip:
                  </p>
                  <p>
                    Update your Upwork API settings with this callback URL to
                    enable the automatic authentication flow.
                  </p>
                  <code className="block bg-background p-1 rounded border mt-1 select-all truncate">
                    {dashboardBaseUrl}
                  </code>
                </div>
              </div>
              <div className="flex justify-between pt-2">
                {credentials && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={handleDeleteCredentials}
                  >
                    <Trash2 className="w-4 h-4 mr-2" /> Reset
                  </Button>
                )}
                <Button
                  type="submit"
                  disabled={isSettingCredentials}
                  className="ml-auto"
                  hidden={authStatus == true}
                >
                  {isSettingCredentials && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  Save Credentials
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {!authStatus && (
          <Card className="md:col-span-2">
            <CardHeader>
              <CardTitle>Authentication</CardTitle>
              <CardDescription>
                Perform OAuth2 handshake. 1. Start Auth &rarr; 2. (Auto)
                Returning from Upwork.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-4">
                {!showManualEntry && (
                  <Button
                    onClick={initiateUpworkAuthFlow}
                    disabled={!credentials || isDirty || isExchanging}
                    className="bg-primary hover:bg-primary/90 min-w-50"
                  >
                    {isExchanging ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Key className="mr-2 h-4 w-4" />
                    )}
                    Start Authentication
                  </Button>
                )}
                {showManualEntry && (
                  <div className="flex-1 flex gap-2">
                    <Input
                      placeholder="Paste manual code..."
                      value={authCode}
                      onChange={(e) => setAuthCode(e.target.value)}
                      className="flex-1"
                    />
                    <Button
                      onClick={handleExchangeCode}
                      disabled={!authCode || isExchanging}
                      variant="outline"
                    >
                      Validate
                    </Button>
                    {manualAuthFailed && (
                      <Button
                        onClick={() => {
                          setShowManualEntry(false);
                          setManualAuthFailed(false);
                          setAuthCode("");
                        }}
                        variant="ghost"
                        className="text-muted-foreground"
                      >
                        Try auth flow again...
                      </Button>
                    )}
                  </div>
                )}
              </div>
              {!credentials && (
                <p className="text-xs text-destructive flex items-center gap-1">
                  <AlertCircle className="h-3 w-3" />
                  Please save your API credentials first to start
                  authentication.
                </p>
              )}
              {credentials && isDirty && (
                <p className="text-xs text-yellow-600 flex items-center gap-1">
                  <AlertCircle className="h-3 w-3" />
                  You have unsaved changes. Save them to enable authentication.
                </p>
              )}
            </CardContent>
          </Card>
        )}

        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Search className="w-5 h-5" /> Job Query Debugger
            </CardTitle>
            <CardDescription>
              Test your search queries directly against Upwork&#39;s API.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2">
              <Input
                placeholder="example: fast api"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <Button
                onClick={handleQueryJobs}
                disabled={isQuerying || !authStatus}
              >
                {isQuerying && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Search
              </Button>
            </div>

            {queryResults.length > 0 && (
              <div className="border rounded-md p-4 bg-muted/20 max-h-100 overflow-auto">
                <pre className="text-xs">
                  {JSON.stringify(queryResults, null, 2)}
                </pre>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <AlertDialog
        open={showUrlMismatchAlert}
        onOpenChange={setShowUrlMismatchAlert}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Callback URL Mismatch</AlertDialogTitle>
            <AlertDialogDescription className="space-y-3">
              <span>
                Your saved callback URL does not match this page&#39;s current
                URL.
              </span>
              <span className="text-xs p-2 bg-muted rounded border space-y-1 block my-2">
                <span className="flex flex-col">
                  <span className="font-semibold">Saved:</span>
                  <span className="truncate text-red-500">{callbackUrl}</span>
                </span>
                <span className="flex flex-col">
                  <span className="font-semibold">Current:</span>
                  <span className="truncate text-green-600">
                    {dashboardBaseUrl}
                  </span>
                </span>
              </span>
              <span>
                To use <span className="font-semibold">Automatic Mode</span>,
                the URLs must match.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col sm:flex-row gap-2">
            <AlertDialogCancel onClick={() => setShowUrlMismatchAlert(false)}>
              Cancel
            </AlertDialogCancel>
            <Button variant="outline" onClick={handleManualAuth}>
              Use Manual Redirection
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={saveResultDialogOpen}
        onOpenChange={setSaveResultDialogOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {saveResultStatus === "success" ? "Success" : "Error"}
            </AlertDialogTitle>
            <AlertDialogDescription className="flex items-center gap-2">
              {saveResultStatus === "success" ? (
                <CheckCircle2 className="h-5 w-5 text-green-500" />
              ) : (
                <AlertCircle className="h-5 w-5 text-red-500" />
              )}
              {saveResultMessage}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setSaveResultDialogOpen(false)}>
              OK
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={deleteConfirmDialogOpen}
        onOpenChange={setDeleteConfirmDialogOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete all Upwork API credentials and
              authentication tokens from our system. You will need to re-enter
              them to use the integration.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDeleteCredentials}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete Everything
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={autoAuthModalOpen} onOpenChange={setAutoAuthModalOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {autoAuthStatus === "loading" && "Authenticating..."}
              {autoAuthStatus === "success" && "Authentication Successful"}
              {autoAuthStatus === "error" && "Authentication Failed"}
            </AlertDialogTitle>
            <AlertDialogDescription render={<span />}>
              {autoAuthStatus === "loading" && (
                <span className="flex flex-col items-center gap-4 py-4">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  <span>Exchanging authorization code with Upwork...</span>
                </span>
              )}
              {autoAuthStatus === "success" && (
                <span className="flex flex-col items-center gap-4 py-4">
                  <CheckCircle2 className="h-12 w-12 text-green-500" />
                  <span className="text-center">
                    You have successfully connected your Upwork account using
                    the automatic flow.
                  </span>
                </span>
              )}
              {autoAuthStatus === "error" && (
                <span className="flex flex-col items-center gap-4 py-4">
                  <span className="text-center font-medium text-red-600">
                    {autoAuthError}
                  </span>
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction
              disabled={autoAuthStatus === "loading"}
              onClick={() => {
                setAutoAuthModalOpen(false);
                if (autoAuthStatus === "success") {
                  window.history.replaceState({}, "", window.location.pathname);
                }
              }}
            >
              {autoAuthStatus === "loading" ? "Processing..." : "Close"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function UpworkPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <UpworkPageContent />
    </Suspense>
  );
}
