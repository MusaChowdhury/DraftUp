"use client";

import React, { useEffect, useRef, useState } from "react";
import { getBackendBaseUrl, getLogToken } from "@/lib/backend-client-wrapper";
import { AlertCircle, Terminal, Wifi, WifiOff } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";

export function LogViewer() {
  const [logs, setLogs] = useState<string[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs]);

  useEffect(() => {
    let isMounted = true;

    const connect = async () => {
      if (wsRef.current) return;

      try {
        const { data, error: tokenError } = await getLogToken();

        if (!isMounted) return;

        if (tokenError || !data) {
          setError(tokenError || "Failed to get log token");
          return;
        }

        const baseUrl = getBackendBaseUrl();
        const wsUrl =
          baseUrl.replace(/^http/, "ws") + `/logs/realtime?token=${data.token}`;

        if (wsRef.current) return; // Double check in case of race

        const ws = new WebSocket(wsUrl);

        ws.onopen = () => {
          if (isMounted) {
            setIsConnected(true);
            setError(null);
          } else {
            ws.close();
          }
        };

        ws.onmessage = (event) => {
          if (!isMounted) return;
          const message = event.data;
          setLogs((prevLogs) => {
            const newLogs = [...prevLogs, message];
            if (newLogs.length > 5000) {
              return newLogs.slice(newLogs.length - 5000);
            }
            return newLogs;
          });
        };

        ws.onclose = (event) => {
          if (isMounted) {
            setIsConnected(false);
            if (event.code === 1008) {
              setError("Authentication failed.");
            } else if (!event.wasClean) {
              setError("Connection lost. Reconnecting...");
            }
          }
          wsRef.current = null;
        };

        ws.onerror = () => {
          if (isMounted) {
            setError("WebSocket error occurred");
          }
        };

        wsRef.current = ws;
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : "Unknown error");
        }
      }
    };

    void connect();

    return () => {
      isMounted = false;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  return (
    <Card className="w-full h-[calc(100vh-120px)] flex flex-col">
      <CardHeader className="flex flex-row items-center justify-between py-4 border-b">
        <div className="flex items-center gap-2">
          <Terminal className="w-5 h-5" />
          <CardTitle>System Logs</CardTitle>
        </div>
        <div className="flex items-center gap-2">
          {isConnected ? (
            <span className="flex items-center text-sm text-green-600 dark:text-green-400">
              <Wifi className="w-4 h-4 mr-1" />
              Connected
            </span>
          ) : (
            <span className="flex items-center text-sm text-red-600 dark:text-red-400">
              <WifiOff className="w-4 h-4 mr-1" />
              Disconnected
            </span>
          )}
          <span className="text-xs text-muted-foreground ml-2">
            buffer: {logs.length}/5000
          </span>
        </div>
      </CardHeader>
      <CardContent className="flex-1 p-0 overflow-hidden relative bg-black font-mono text-sm">
        {error && (
          <div className="absolute top-0 left-0 right-0 z-10 p-2">
            <Alert
              variant="destructive"
              className="bg-red-900/90 border-red-900 text-white"
            >
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Error</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          </div>
        )}
        <ScrollArea className="h-full p-4">
          <div className="flex flex-col gap-0.5">
            {logs.map((log, index) => (
              <div
                key={index}
                className="break-all whitespace-pre-wrap text-green-400 font-mono text-xs"
              >
                {log}
              </div>
            ))}
            <div ref={scrollRef} />
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
