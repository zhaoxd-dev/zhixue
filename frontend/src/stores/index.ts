import { create } from 'zustand';
import type { User, Child } from '../types';
import { authService, childrenService } from '../services';

interface AuthState {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string, email?: string) => Promise<void>;
  logout: () => void;
  fetchUser: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: localStorage.getItem('token'),
  isLoading: false,

  login: async (username, password) => {
    const res = await authService.login({ username, password });
    localStorage.setItem('token', res.access_token);
    set({ token: res.access_token });
    const user = await authService.getMe();
    set({ user });
  },

  register: async (username, password, email) => {
    await authService.register({ username, password, email });
  },

  logout: () => {
    localStorage.removeItem('token');
    set({ user: null, token: null });
  },

  fetchUser: async () => {
    try {
      set({ isLoading: true });
      const user = await authService.getMe();
      set({ user, isLoading: false });
    } catch {
      localStorage.removeItem('token');
      set({ user: null, token: null, isLoading: false });
    }
  },
}));

interface ChildState {
  children: Child[];
  activeChild: Child | null;
  isLoading: boolean;
  fetchChildren: () => Promise<void>;
  setActiveChild: (child: Child) => void;
  createChild: (name: string, grade: number, subjects: string[]) => Promise<void>;
  updateChild: (id: number, data: Partial<Child>) => Promise<void>;
  deleteChild: (id: number) => Promise<void>;
}

export const useChildStore = create<ChildState>((set, get) => ({
  children: [],
  activeChild: null,
  isLoading: false,

  fetchChildren: async () => {
    set({ isLoading: true });
    const children = await childrenService.list();
    const activeChild = get().activeChild;
    set({
      children,
      activeChild: activeChild || children[0] || null,
      isLoading: false,
    });
  },

  setActiveChild: (child) => {
    set({ activeChild: child });
  },

  createChild: async (name, grade, subjects) => {
    await childrenService.create({ name, grade, subjects });
    await get().fetchChildren();
  },

  updateChild: async (id, data) => {
    await childrenService.update(id, data);
    await get().fetchChildren();
  },

  deleteChild: async (id) => {
    await childrenService.remove(id);
    const { activeChild } = get();
    if (activeChild?.id === id) {
      set({ activeChild: null });
    }
    await get().fetchChildren();
  },
}));
