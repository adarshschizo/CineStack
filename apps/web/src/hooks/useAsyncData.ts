import { useEffect, useState } from 'react'

type AsyncState<T> = {
  data: T | null
  loading: boolean
  error: string | null
}

export function useAsyncData<T>(load: () => Promise<T>, dependencies: unknown[]) {
  const [state, setState] = useState<AsyncState<T>>({
    data: null,
    loading: true,
    error: null,
  })

  useEffect(() => {
    let cancelled = false

    setState((current) => ({ ...current, loading: true, error: null }))

    load()
      .then((data) => {
        if (!cancelled) {
          setState({ data, loading: false, error: null })
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({
            data: null,
            loading: false,
            error: error instanceof Error ? error.message : 'Unexpected error',
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, dependencies)

  return state
}