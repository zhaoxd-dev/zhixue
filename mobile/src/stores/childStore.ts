import { create } from 'zustand'
import { childrenService } from '../services/children'
import type { Child } from '../types'
import type { ChildCreate, ChildUpdate } from '../services/children'

interface ChildState {
  children: Child[]
  activeChild: Child | null
  isLoading: boolean
  fetchChildren: () => Promise<void>
  setActiveChild: (child: Child) => void
  addChild: (data: ChildCreate) => Promise<void>
  updateChild: (childId: number, data: ChildUpdate) => Promise<void>
  removeChild: (childId: number) => Promise<void>
}

export const useChildStore = create<ChildState>((set, get) => ({
  children: [],
  activeChild: null,
  isLoading: false,

  fetchChildren: async () => {
    set({ isLoading: true })
    try {
      const children = await childrenService.list()
      const current = get().activeChild
      const active = current
        ? children.find((c) => c.id === current.id) || children[0] || null
        : children[0] || null
      set({ children, activeChild: active })
    } finally {
      set({ isLoading: false })
    }
  },

  setActiveChild: (child: Child) => {
    set({ activeChild: child })
  },

  addChild: async (data) => {
    const child = await childrenService.create(data)
    const children = [...get().children, child]
    set({ children, activeChild: get().activeChild || child })
  },

  updateChild: async (childId, data) => {
    const updated = await childrenService.update(childId, data)
    const children = get().children.map((c) => (c.id === childId ? updated : c))
    const activeChild = get().activeChild?.id === childId ? updated : get().activeChild
    set({ children, activeChild })
  },

  removeChild: async (childId) => {
    await childrenService.remove(childId)
    const children = get().children.filter((c) => c.id !== childId)
    const activeChild = get().activeChild?.id === childId
      ? children[0] || null
      : get().activeChild
    set({ children, activeChild })
  },
}))
