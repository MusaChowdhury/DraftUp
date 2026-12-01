"use client";

import { useEffect, useState } from "react";
import { backendAliveCheck } from "@/lib/backend-client-wrapper";

export function BackendHealthCheck() {
  const [isBackendAlive, setIsBackendAlive] = useState(true);

  useEffect(() => {
    const checkHealth = async () => {
      const { error } = await backendAliveCheck();

      if (!error) {
        setIsBackendAlive(true);
      } else {
        setIsBackendAlive(false);
      }
    };

    void checkHealth();

    const interval = setInterval(checkHealth, 2000);

    return () => clearInterval(interval);
  }, []);

  if (isBackendAlive) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-9999 flex items-center justify-center bg-black">
      <div className="rounded-lg p-6 ">
        <h2 className="text-2xl font-bold text-white">
          Backend Is not Operational !
        </h2>
        <p className="mt-2 text-sm text-red-400 opacity-90">
          We are unable to connect to the server.
        </p>
      </div>
    </div>
  );
}
