import { useEffect, useState } from 'react'
import { generalChecklistStorageKey } from '../data/supportContent'

function defaultChecklistStorage(): Pick<Storage, 'getItem'> | undefined {
  if (typeof localStorage !== 'undefined') return localStorage
  if (typeof sessionStorage !== 'undefined') return sessionStorage
  return undefined
}

export function readGeneralChecklist(storage: Pick<Storage, 'getItem'> | undefined = defaultChecklistStorage()) {
  try {
    const stored = storage?.getItem(generalChecklistStorageKey)
      ?? (storage === defaultChecklistStorage() && typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(generalChecklistStorageKey) : null)
    if (!stored) return []
    const parsed: unknown = JSON.parse(stored)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function toggleChecklistEntry(current: string[], item: string) {
  return current.includes(item) ? current.filter((entry) => entry !== item) : [...current, item]
}

export function useGeneralChecklist() {
  const [completed, setCompleted] = useState<string[]>(() => readGeneralChecklist())
  useEffect(() => {
    try {
      localStorage.setItem(generalChecklistStorageKey, JSON.stringify(completed))
    } catch {
      // Browser storage is optional; checklist still works in memory.
    }
  }, [completed])
  const toggle = (item: string) => setCompleted((current) => toggleChecklistEntry(current, item))
  const reset = () => setCompleted([])
  return { completed, toggle, reset }
}
