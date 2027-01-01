'use client'
// src/components/OcrScan.tsx
// Port de app/src/screens/expenses/OcrScanScreen.tsx :
// photo → analyse → on choisit une personne et on coche ce qu'elle a pris.
import { useState } from 'react'
import { Check, Pencil, Trash2, Camera } from 'lucide-react'
import { ocrApi } from '@/lib/api'
import { Alert } from '@/components/AlertHost'
import { Avatar, Button, Chip, Divider, Notice, Spinner } from '@/components/ui'
import { useFormatMoney, useT } from '@/store/langStore'

export interface OcrItemLocal {
  id: string; name: string; price: number
  ocrRaw?: string; ocrPriceRaw?: string; confidence?: number
  corrected: boolean; assignedTo: string[]
  editName: string; editPrice: string; editing: boolean
}

export function OcrScan({ members, initialItems = [], initialImageUrl, onComplete }: {
  members: any[]
  initialItems?: OcrItemLocal[]
  initialImageUrl?: string
  onComplete: (items: OcrItemLocal[], imageUrl?: string) => void
}) {
  const fmt = useFormatMoney()
  const t = useT()
  const [phase, setPhase] = useState<'pick' | 'scanning' | 'review'>(initialItems.length > 0 ? 'review' : 'pick')
  const [scanStatus, setScanStatus] = useState(t('expense_flow.initializing'))
  const [items, setItems] = useState<OcrItemLocal[]>(initialItems)
  const [imageUrl, setImageUrl] = useState<string | undefined>(initialImageUrl)
  const [activeMember, setActiveMember] = useState<string>(members[0]?.id || '')

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPhase('scanning')
    const steps = ['step_crop', 'step_load', 'step_text', 'step_items', 'step_fix']
    let stepIdx = 0
    const interval = setInterval(() => {
      if (stepIdx < steps.length) setScanStatus(t(`expense_flow.${steps[stepIdx++]}`))
    }, 600)
    try {
      const result = await ocrApi.scan(file)
      setItems((result.items || []).map((item: any, i: number) => ({
        ...item, id: `item_${i}`, editing: false, corrected: false, assignedTo: [],
        editName: item.name, editPrice: item.price.toFixed(2),
      })))
      setImageUrl(result.imageUrl)
      setPhase('review')
    } catch {
      Alert.alert(t('expense_flow.ocr_error'), t('expense_flow.ocr_error_msg'))
      setPhase('pick')
    } finally {
      clearInterval(interval)
    }
  }

  const patch = (id: string, change: Partial<OcrItemLocal>) =>
    setItems(prev => prev.map(i => i.id === id ? { ...i, ...change } : i))

  function removeItem(item: OcrItemLocal) {
    Alert.alert(t('expense_flow.remove_item_q'), `« ${item.name} » — ${item.price.toFixed(2)}`, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('expense_flow.remove'), style: 'destructive', onPress: () => setItems(prev => prev.filter(i => i.id !== item.id)) },
    ])
  }

  function toggleAssign(item: OcrItemLocal) {
    const has = item.assignedTo.includes(activeMember)
    patch(item.id, { assignedTo: has ? item.assignedTo.filter(m => m !== activeMember) : [...item.assignedTo, activeMember] })
  }

  function saveEdit(item: OcrItemLocal) {
    const name = item.editName.trim() || item.name
    const price = parseFloat(item.editPrice.replace(',', '.')) || item.price
    const changed = name !== item.name || price !== item.price
    if (changed) {
      ocrApi.saveCorrection({
        ocrRaw: item.ocrRaw, ocrPriceRaw: item.ocrPriceRaw,
        correctedName: name, correctedPrice: price, confidence: item.confidence,
      } as any).catch(() => {})
    }
    patch(item.id, { name, price, editing: false, corrected: changed || item.corrected })
  }

  if (phase === 'pick') {
    return (
      <div className="px-5 py-4">
        <Notice text={t('expense_flow.pick_notice')} />
        <label className="block relative mt-4 rounded-2xl border border-dashed border-border2 bg-surface p-10 text-center cursor-pointer hover:bg-surface2 transition-colors">
          <Camera size={34} strokeWidth={1.5} className="mx-auto text-text2 mb-3" />
          <span className="block text-base font-semibold text-text">{t('expense_flow.take_photo')}</span>
          <span className="block text-[13px] text-text3 mt-1">{t('expense_flow.photo_sub')}</span>
          {/* capture : ouvre directement l'appareil photo sur telephone */}
          <input type="file" accept="image/*" capture="environment" onChange={handleFile}
            aria-label={t('expense_flow.take_photo')} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
        </label>
        <label className="block relative mt-3 rounded-2xl bg-surface2 min-h-[52px] flex items-center justify-center text-[15px] font-semibold text-text2 cursor-pointer hover:bg-surface3 transition-colors">
          {t('expense_flow.from_gallery')}
          <input type="file" accept="image/*" onChange={handleFile}
            aria-label={t('expense_flow.from_gallery')} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
        </label>
      </div>
    )
  }

  if (phase === 'scanning') {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-32">
        <Spinner className="w-8 h-8" />
        <p className="text-sm text-text2">{scanStatus}</p>
      </div>
    )
  }

  const totalChecked = items.reduce((s, i) => s + (i.assignedTo.length > 0 ? i.price : 0), 0)
  const totalAll = items.reduce((s, i) => s + i.price, 0)

  return (
    <div className="px-5 py-4 pb-10">
      <p className="text-[13px] font-medium text-text3 mb-2">{t('expense_flow.tick_for')}</p>
      <div className="flex overflow-x-auto mb-3">
        {members.map(m => {
          // Ce que cette personne a deja pris : on suit l'avancement de chacun
          // sans avoir a changer d'onglet.
          const taken = items.reduce((sum, it) => sum + (it.assignedTo.includes(m.id) ? it.price / it.assignedTo.length : 0), 0)
          return (
            <div key={m.id} className="shrink-0">
              <Chip label={taken > 0 ? `${m.displayName} · ${fmt(taken)}` : m.displayName}
                selected={activeMember === m.id} onClick={() => setActiveMember(m.id)}
                avatar={{ initials: m.avatarInitials, color: m.avatarColor }} />
            </div>
          )
        })}
      </div>

      <Notice variant="amber" text={t('expense_flow.fix_notice')} />
      <div className="bg-surface rounded-2xl p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-semibold text-text">{t('expense_flow.scanned_receipt')}</span>
          <span className="text-xs text-text3">{t('expense_flow.confidence', { pct: Math.round((items[0]?.confidence || 0.85) * 100) })}</span>
        </div>
        {items.map((item, idx) => {
          const checked = item.assignedTo.includes(activeMember)
          const others = item.assignedTo.filter(id => id !== activeMember).map(id => members.find(m => m.id === id)).filter(Boolean)
          return (
            <div key={item.id}>
              <div className={`flex items-center gap-3 py-2 rounded-xl ${checked ? 'bg-accent/5' : ''}`}>
                <button onClick={() => toggleAssign(item)} role="checkbox" aria-checked={checked} aria-label={item.name}
                  className={`w-7 h-7 shrink-0 rounded-lg border flex items-center justify-center ${checked ? 'bg-primary border-primary text-onPrimary' : 'border-border2'}`}>
                  {checked && <Check size={14} strokeWidth={3} />}
                </button>
                {item.editing ? (
                  <form className="flex-1 min-w-0 flex items-center gap-2" onSubmit={e => { e.preventDefault(); saveEdit(item) }}>
                    <input autoFocus value={item.editName} onChange={e => patch(item.id, { editName: e.target.value })}
                      aria-label={t('expense_flow.item_name_ph')}
                      className="flex-1 min-w-0 bg-surface2 rounded-lg px-2 min-h-[40px] text-sm text-text outline-none" />
                    <input value={item.editPrice} inputMode="decimal" onChange={e => patch(item.id, { editPrice: e.target.value })}
                      aria-label={t('expense_flow.amount_paid')}
                      className="w-[72px] bg-surface2 rounded-lg px-2 min-h-[40px] text-sm font-mono text-text text-right outline-none" />
                    <button type="submit" className="bg-primary text-onPrimary rounded-lg px-3 min-h-[40px] text-xs font-semibold">OK</button>
                  </form>
                ) : (
                  <>
                    <div className="flex-1 min-w-0 cursor-pointer" onClick={() => toggleAssign(item)}>
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-text truncate">{item.name}</span>
                        {others.length > 0 && (
                          <span className="flex items-center -space-x-1.5 shrink-0">
                            {others.slice(0, 4).map((m: any) => <Avatar key={m.id} initials={m.avatarInitials} color={m.avatarColor} size={18} />)}
                            {others.length > 4 && <span className="text-[10px] text-text3 pl-2">+{others.length - 4}</span>}
                          </span>
                        )}
                        {item.corrected && <span className="text-[10px] text-green bg-green/10 rounded-full px-2 py-0.5 shrink-0">{t('expense_flow.corrected')}</span>}
                      </div>
                      <p className="text-[11px] text-text3 truncate">
                        {t('expense_flow.raw')}<span className="font-mono">{item.ocrRaw}</span>{'  '}{Math.round((item.confidence ?? 0) * 100)}%
                      </p>
                    </div>
                    <span className="font-mono text-sm text-text shrink-0">{fmt(item.price)}</span>
                    <button onClick={() => setItems(prev => prev.map(i => ({ ...i, editing: i.id === item.id })))}
                      aria-label={t('common.edit')} className="p-2 text-text2 shrink-0"><Pencil size={14} /></button>
                    <button onClick={() => removeItem(item)} aria-label={t('expense_flow.remove')} className="p-2 text-red shrink-0"><Trash2 size={14} /></button>
                  </>
                )}
              </div>
              {idx < items.length - 1 && <Divider />}
            </div>
          )
        })}
      </div>

      <div className="flex items-center justify-between mt-4 mb-4">
        <span className="text-[13px] text-text3">{t('expense_flow.items_ticked')}</span>
        <span className="font-mono text-sm text-text">{fmt(totalChecked)} / {fmt(totalAll)}</span>
      </div>
      <Button label={t('expense_flow.compute')} onClick={() => onComplete(items, imageUrl)} />
    </div>
  )
}
