import { create } from 'zustand';

interface SidebarStore {
  isAdminSidebarOpen: boolean;
  isMemberSidebarOpen: boolean;
  setAdminSidebarOpen: (open: boolean) => void;
  setMemberSidebarOpen: (open: boolean) => void;
  openAdminSidebar: () => void;
  closeAdminSidebar: () => void;
  openMemberSidebar: () => void;
  closeMemberSidebar: () => void;
}

export const useSidebarStore = create<SidebarStore>((set) => ({
  isAdminSidebarOpen: false,
  isMemberSidebarOpen: false,
  setAdminSidebarOpen: (open: boolean) => set({ isAdminSidebarOpen: open }),
  setMemberSidebarOpen: (open: boolean) => set({ isMemberSidebarOpen: open }),
  openAdminSidebar: () => set({ isAdminSidebarOpen: true }),
  closeAdminSidebar: () => set({ isAdminSidebarOpen: false }),
  openMemberSidebar: () => set({ isMemberSidebarOpen: true }),
  closeMemberSidebar: () => set({ isMemberSidebarOpen: false }),
}));
