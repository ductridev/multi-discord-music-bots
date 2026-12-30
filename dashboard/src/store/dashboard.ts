import { create } from "zustand";
import type { DashboardUser } from "@/types/api";

interface DashboardStore {
  user: DashboardUser | null;
  setUser: (user: DashboardUser | null) => void;

  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;

  socketConnected: boolean;
  setSocketConnected: (connected: boolean) => void;
}

export const useDashboardStore = create<DashboardStore>((set) => ({
  user: null,
  setUser: (user) => set({ user }),

  sidebarOpen: true,
  setSidebarOpen: (open) => set({ sidebarOpen: open }),

  socketConnected: false,
  setSocketConnected: (connected) => set({ socketConnected: connected }),
}));
