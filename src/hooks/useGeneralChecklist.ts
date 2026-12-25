import { useEffect, useState } from 'react'
import { generalChecklistStorageKey } from '../data/supportContent'

export function readGeneralChecklist(storage: Pick<Storage, 'getItem'> | undefined = typeof sessionStorage !== 'undefined' ? sessionStorage : undefined) {
  try {
    const stored = storage?.getItem(generalChecklistStorageKey)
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
  useEffect(() => { try { sessionStorage.setItem(generalChecklistStorageKey, JSON.stringify(completed)) } catch { /* Session persistence is optional. */ } }, [completed])
  const toggle = (item: string) => setCompleted((current) => toggleChecklistEntry(current, item))
  const reset = () => setCompleted([])
  return { completed, toggle, reset }
}
