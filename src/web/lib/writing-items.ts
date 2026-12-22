// The writer's own favourites, recent history and custom names/prompts for the writing tools (/api/writing-items).
// Blank until the writer saves something; server data is the source of truth.
import { useEffect, useState } from 'react'
import { api } from './api'

export type ItemList = 'favorite' | 'history' | 'custom'
export type WritingItem<P> = { id: string; list: ItemList; tool: 'name' | 'prompt'; key: string; payload: P; createdAt: string }

export function useWritingItems<P extends { text: string }>(tool: 'name' | 'prompt') {
  const [items, setItems] = useState<WritingItem<P>[]>([])
  useEffect(() => {
    let active = true
    api<WritingItem<P>[]>(`/writing-items?tool=${tool}`).then(next => { if (active) setItems(next) }).catch(() => { /* signed out or offline: lists stay empty */ })
    return () => { active = false }
  }, [tool])
  const add = async (list: ItemList, payload: P, key?: string) => {
    const saved = await api<WritingItem<P>>('/writing-items', 'POST', { list, tool, key, payload })
    setItems(current => [saved, ...current.filter(item => item.id !== saved.id)])
    return saved
  }
  const remove = async (item: WritingItem<P>) => {
    setItems(current => current.filter(other => other.id !== item.id))
    try { await api(`/writing-items/${item.id}`, 'DELETE') } catch (problem) { setItems(current => [item, ...current]); throw problem }
  }
  const of = (list: ItemList) => items.filter(item => item.list === list)
  return { of, add, remove, favorite: (key: string) => items.find(item => item.list === 'favorite' && item.key === key) }
}
