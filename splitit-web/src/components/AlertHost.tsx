'use client'
// src/components/AlertHost.tsx
// Equivalent web de Alert.alert (React Native) : meme signature, memes titres,
// memes boutons traduits, pour que les ecrans se comportent comme sur mobile.
import { useEffect } from 'react'
import { create } from 'zustand'

export interface AlertButton { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }
interface AlertItem { id: number; title: string; message?: string; buttons: AlertButton[] }

const useAlerts = create<{ queue: AlertItem[] }>(() => ({ queue: [] }))
let nextId = 1

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    const item = { id: nextId++, title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] }
    useAlerts.setState(s => ({ queue: [...s.queue, item] }))
  },
}

export function AlertHost() {
  const current = useAlerts(s => s.queue[0])

  function close(button?: AlertButton) {
    useAlerts.setState(s => ({ queue: s.queue.slice(1) }))
    button?.onPress?.()
  }

  useEffect(() => {
    if (!current) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(current.buttons.find(b => b.style === 'cancel'))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [current])

  if (!current) return null
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center px-8" role="alertdialog" aria-modal="true" aria-label={current.title}>
      <div className="absolute inset-0 bg-black/70" onClick={() => close(current.buttons.find(b => b.style === 'cancel'))} />
      <div className="relative w-full max-w-sm bg-surface2 rounded-3xl p-6">
        <p className="text-[17px] font-semibold text-text">{current.title}</p>
        {!!current.message && <p className="text-sm text-text2 mt-2 leading-relaxed whitespace-pre-line">{current.message}</p>}
        <div className="flex flex-wrap justify-end gap-2 mt-6">
          {current.buttons.map((b, i) => (
            <button key={i} autoFocus={i === current.buttons.length - 1} onClick={() => close(b)}
              className={`px-4 min-h-[44px] rounded-full text-sm font-semibold transition-colors ${
                b.style === 'destructive' ? 'bg-red/10 text-red hover:bg-red/20'
                  : b.style === 'cancel' ? 'text-text2 hover:bg-surface3'
                    : 'bg-primary text-onPrimary hover:bg-white'}`}>
              {b.text}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
