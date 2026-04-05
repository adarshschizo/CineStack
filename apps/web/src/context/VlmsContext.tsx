import {
  createContext,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from 'react'
import { api, clearStoredAuthToken, setStoredAuthToken, setStoredRefreshToken } from '../services/api'
import type {
  AuthUser,
  LoginInput,
  ToastMessage,
  UploadInput,
  VideoRecord,
  VideoStatus,
} from '../types/vlms'

type VlmsContextValue = {
  revision: number
  selectedVideoId?: string
  currentUser?: AuthUser
  authLoading: boolean
  isAuthenticated: boolean
  notifications: ToastMessage[]
  setSelectedVideoId: (videoId?: string) => void
  login: (input: LoginInput) => Promise<void>
  logout: () => Promise<void>
  uploadVideo: (input: UploadInput, file?: File | null) => Promise<VideoRecord>
  updateVideoStatus: (videoId: string, status: VideoStatus) => Promise<VideoRecord>
  resetDemoData: () => Promise<void>
  dismissNotification: (notificationId: string) => void
}

const VlmsContext = createContext<VlmsContextValue | null>(null)

export function VlmsProvider({ children }: PropsWithChildren) {
  const [revision, setRevision] = useState(0)
  const [selectedVideoId, setSelectedVideoId] = useState<string>()
  const [currentUser, setCurrentUser] = useState<AuthUser>()
  const [authLoading, setAuthLoading] = useState(true)
  const [notifications, setNotifications] = useState<ToastMessage[]>([])

  function pushNotification(text: string, tone: ToastMessage['tone']) {
    const notification = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      tone,
      text,
    }

    setNotifications((current) => [notification, ...current].slice(0, 4))
  }

  function dismissNotification(notificationId: string) {
    setNotifications((current) => current.filter((item) => item.id !== notificationId))
  }

  useEffect(() => {
    let active = true

    async function loadSession() {
      try {
        const session = await api.getSession()

        if (!active) {
          return
        }

        setCurrentUser(session.user)
      } catch {
        clearStoredAuthToken()

        if (!active) {
          return
        }

        setCurrentUser(undefined)
      } finally {
        if (active) {
          setAuthLoading(false)
        }
      }
    }

    void loadSession()

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (notifications.length === 0) {
      return undefined
    }

    const timer = window.setTimeout(() => {
      setNotifications((current) => current.slice(0, -1))
    }, 3200)

    return () => {
      window.clearTimeout(timer)
    }
  }, [notifications])

  const value: VlmsContextValue = {
    revision,
    selectedVideoId,
    currentUser,
    authLoading,
    isAuthenticated: Boolean(currentUser),
    notifications,
    setSelectedVideoId,
    dismissNotification,
    login: async (input) => {
      const session = await api.login(input)
      setStoredAuthToken(session.token)
      if (session.refreshToken) {
        setStoredRefreshToken(session.refreshToken)
      }
      setCurrentUser(session.user)
      setSelectedVideoId(undefined)
      setAuthLoading(false)
      pushNotification(`Signed in as ${session.user.username}.`, 'success')
    },
    logout: async () => {
      try {
        await api.logout()
      } finally {
        clearStoredAuthToken()
        setCurrentUser(undefined)
        setSelectedVideoId(undefined)
        pushNotification('Signed out.', 'info')
      }
    },
    uploadVideo: async (input, file) => {
      const created = await api.uploadVideo(input, file)
      setSelectedVideoId(created.id)
      setRevision((current) => current + 1)
      pushNotification(`${created.title} was saved through the API.`, 'success')
      return created
    },
    updateVideoStatus: async (videoId, status) => {
      const updated = await api.updateVideoStatus(videoId, status)
      setRevision((current) => current + 1)
      pushNotification(`${updated.title} moved to ${status}.`, 'info')
      return updated
    },
    resetDemoData: async () => {
      await api.resetDemoData()
      setSelectedVideoId(undefined)
      setRevision((current) => current + 1)
      pushNotification('Demo catalog reset on the API.', 'info')
    },
  }

  return <VlmsContext.Provider value={value}>{children}</VlmsContext.Provider>
}

export function useVlms() {
  const context = useContext(VlmsContext)

  if (!context) {
    throw new Error('useVlms must be used within a VlmsProvider')
  }

  return context
}