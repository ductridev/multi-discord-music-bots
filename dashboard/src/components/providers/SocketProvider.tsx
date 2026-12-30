"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { io } from "socket.io-client";
import { useDashboardStore } from "@/store/dashboard";

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const userId = useDashboardStore((state) => state.user?.id);
  const setSocketConnected = useDashboardStore((state) => state.setSocketConnected);

  useEffect(() => {
    if (!userId) return;

    const socket = io(process.env.NEXT_PUBLIC_WS_URL || window.location.origin, {
      withCredentials: true,
    });

    // Without cancelRefetch a burst of events would keep restarting the same request. Polling catches the rest.
    const refresh = (...keys: string[]) => {
      for (const key of keys) {
        void queryClient.invalidateQueries({ queryKey: [key] }, { cancelRefetch: false });
      }
    };

    socket.on("connect", () => setSocketConnected(true));
    socket.on("disconnect", () => setSocketConnected(false));
    socket.on("connect_error", (error) => {
      setSocketConnected(false);
      // The status of a refused HTTP handshake is in `description`.
      const status = "description" in error ? error.description : undefined;
      // Trying again with the same cookie cannot help. A new login makes a new socket.
      if (status === 401 || status === 403) socket.disconnect();
    });
    socket.on("players:changed", () => refresh("players", "overview"));
    socket.on("bots:changed", () => refresh("bots", "bot", "overview"));

    return () => {
      socket.disconnect();
      setSocketConnected(false);
    };
  }, [userId, queryClient, setSocketConnected]);

  return children;
}
