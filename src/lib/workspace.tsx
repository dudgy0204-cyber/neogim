import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { BackendAdapter } from './adapter.ts'
import type { SessionUser, TeamInfo, WorkspaceMode } from '../types.ts'
import { AMPLIFY_ENV } from './env.ts'
import { localAdapter } from './localAdapter.ts'
import { amplifyAdapter, cloudAuth } from './amplifyAdapter.ts'

const WORKSPACE_KEY = 'neogim.workspace'

interface WorkspaceContextValue {
  mode: WorkspaceMode
  adapter: BackendAdapter
  amplifyAvailable: boolean
  setMode: (mode: WorkspaceMode) => void
  resetSandbox: () => Promise<void>
  /** Bump to make pages refetch after a write from another screen. */
  version: number
  bump: () => void
  cloudUser: SessionUser | null
  cloudTeam: TeamInfo | null
  cloudChecked: boolean
  refreshCloud: () => Promise<void>
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<WorkspaceMode>(() => {
    try {
      const saved = localStorage.getItem(WORKSPACE_KEY)
      if (saved === 'amplify' && AMPLIFY_ENV.configured) return 'amplify'
    } catch {
      // ignore storage errors
    }
    return 'sandbox'
  })
  const [version, setVersion] = useState(0)
  const [cloudUser, setCloudUser] = useState<SessionUser | null>(null)
  const [cloudTeam, setCloudTeam] = useState<TeamInfo | null>(null)
  const [cloudChecked, setCloudChecked] = useState(false)

  const bump = useCallback(() => setVersion((v) => v + 1), [])

  const refreshCloud = useCallback(async () => {
    if (!AMPLIFY_ENV.configured) {
      setCloudChecked(true)
      return
    }
    try {
      const user = await cloudAuth.getUser()
      setCloudUser(user)
      setCloudTeam(user ? await cloudAuth.getTeam() : null)
    } catch {
      setCloudUser(null)
      setCloudTeam(null)
    } finally {
      setCloudChecked(true)
    }
  }, [])

  useEffect(() => {
    void refreshCloud()
  }, [refreshCloud])

  const setMode = useCallback((next: WorkspaceMode) => {
    if (next === 'amplify' && !AMPLIFY_ENV.configured) return
    setModeState(next)
    try {
      localStorage.setItem(WORKSPACE_KEY, next)
    } catch {
      // ignore storage errors
    }
    setVersion((v) => v + 1)
  }, [])

  const resetSandbox = useCallback(async () => {
    await localAdapter.reset()
    setVersion((v) => v + 1)
  }, [])

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      mode,
      adapter: mode === 'amplify' ? amplifyAdapter : localAdapter,
      amplifyAvailable: AMPLIFY_ENV.configured,
      setMode,
      resetSandbox,
      version,
      bump,
      cloudUser,
      cloudTeam,
      cloudChecked,
      refreshCloud,
    }),
    [mode, setMode, resetSandbox, version, bump, cloudUser, cloudTeam, cloudChecked, refreshCloud],
  )

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider')
  return ctx
}
