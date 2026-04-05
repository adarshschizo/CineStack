import type {
  AuthSession,
  LoginInput,
  AdminData,
  CatalogFilters,
  HomeData,
  PlayerData,
  UploadInput,
  UploadOverview,
  VideoRecord,
  VideoStatus,
} from '../types/vlms'

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')
const authStorageKey = 'vlms.auth.token'
const refreshStorageKey = 'vlms.auth.refresh'

export function getStoredAuthToken() {
  try {
    return window.localStorage.getItem(authStorageKey) ?? ''
  } catch {
    return ''
  }
}

export function setStoredAuthToken(token: string) {
  window.localStorage.setItem(authStorageKey, token)
}

export function getStoredRefreshToken() {
  try {
    return window.localStorage.getItem(refreshStorageKey) ?? ''
  } catch {
    return ''
  }
}

export function setStoredRefreshToken(token: string) {
  window.localStorage.setItem(refreshStorageKey, token)
}

export function clearStoredAuthToken() {
  window.localStorage.removeItem(authStorageKey)
  window.localStorage.removeItem(refreshStorageKey)
}

function buildUrl(path: string, query?: Record<string, string | number | undefined>) {
  const target = new URL(`${apiBaseUrl}${path}`, window.location.origin)

  if (query) {
    Object.entries(query).forEach(([key, value]) => {
      if (typeof value === 'number' && Number.isFinite(value)) {
        target.searchParams.set(key, String(value))
      }

      if (typeof value === 'string' && value.trim()) {
        target.searchParams.set(key, value)
      }
    })
  }

  return target.toString()
}

export function resolveMediaUrl(streamPath: string) {
  return buildUrl(streamPath)
}

async function request<T>(path: string, init?: RequestInit, query?: Record<string, string | number | undefined>) {
  return requestInternal<T>(path, init, query, true)
}

async function requestInternal<T>(
  path: string,
  init?: RequestInit,
  query?: Record<string, string | number | undefined>,
  allowRefresh = false,
) {
  const headers = new Headers(init?.headers)

  if (!(init?.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const authToken = getStoredAuthToken()

  if (authToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${authToken}`)
  }

  const response = await fetch(buildUrl(path, query), {
    ...init,
    headers,
  })

  if (response.status === 401 && allowRefresh && path !== '/api/auth/login' && path !== '/api/auth/refresh') {
    const refreshToken = getStoredRefreshToken()

    if (refreshToken) {
      try {
        const refreshed = await requestInternal<AuthSession>(
          '/api/auth/refresh',
          {
            method: 'POST',
            body: JSON.stringify({ refreshToken }),
          },
          undefined,
          false,
        )

        setStoredAuthToken(refreshed.token)
        if (refreshed.refreshToken) {
          setStoredRefreshToken(refreshed.refreshToken)
        }

        return requestInternal<T>(path, init, query, false)
      } catch {
        clearStoredAuthToken()
      }
    }
  }

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`

    try {
      const data = (await response.json()) as { message?: string }
      if (data.message) {
        message = data.message
      }
    } catch {
      // Ignore non-JSON error bodies.
    }

    throw new Error(message)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

export const api = {
  login(input: LoginInput) {
    return request<AuthSession>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  refresh(refreshToken: string) {
    return request<AuthSession>('/api/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    })
  },

  getSession() {
    return request<AuthSession>('/api/auth/me')
  },

  logout() {
    return request<void>('/api/auth/logout', { method: 'POST' })
  },

  getHomeData(filters?: CatalogFilters) {
    return request<HomeData>('/api/home', undefined, filters)
  },

  getUploadOverview() {
    return request<UploadOverview>('/api/upload-overview')
  },

  getPlayerData(videoId?: string) {
    return request<PlayerData>(videoId ? `/api/player/${encodeURIComponent(videoId)}` : '/api/player')
  },

  getAdminData() {
    return request<AdminData>('/api/admin')
  },

  uploadVideo(input: UploadInput, file?: File | null) {
    if (file) {
      const formData = new FormData()
      formData.set('title', input.title)
      formData.set('description', input.description)
      formData.set('category', input.category)
      formData.set('visibility', input.visibility)
      formData.set('duration', input.duration)
      formData.set('language', input.language)
      formData.set('uploadedBy', input.uploadedBy)
      input.tags.forEach((tag) => formData.append('tags', tag))
      formData.set('file', file)

      return request<VideoRecord>('/api/videos', {
        method: 'POST',
        body: formData,
      })
    }

    return request<VideoRecord>('/api/videos', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  updateVideoStatus(videoId: string, status: VideoStatus) {
    return request<VideoRecord>(`/api/videos/${encodeURIComponent(videoId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    })
  },

  resetDemoData() {
    return request<void>('/api/demo/reset', { method: 'POST' })
  },
}