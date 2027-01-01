'use client'
// src/app/expense/add/page.tsx
// Port complet de AddExpenseScreen (app) vers le web :
//   - Step 1 : select (Scanner OCR / Manuel)
//   - Step 2 : ocr — scan + assignation item par item
//   - Step 3 : manual — description + montant + répartition égale/custom
//   - Step 4 : who_paid — multi-payeurs
//   - Step 5 : summary — résumé + confirmation
//   - Edit mode : si ?expenseId=&edit=true, pré-remplit depuis l'API
import { useState, useEffect, useMemo, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { groupsApi, expensesApi } from '@/lib/api'
import { useAuthStore } from '@/store/authStore'
import { Camera, PenLine, Pencil, Trash2 } from 'lucide-react'
import { Alert } from '@/components/AlertHost'
import { OcrScan, OcrItemLocal } from '@/components/OcrScan'
import { useT, useFormatMoney, useCurrency } from '@/store/langStore'
import { Avatar, Button, Input, Chip, FullScreenSpinner, Notice, SectionLabel } from '@/components/ui'

// ── Types ─────────────────────────────────────────────────────────────────────
type Step = 'select' | 'ocr' | 'manual' | 'who_paid' | 'summary'
type SplitMode = 'equal' | 'custom'

interface PayerEntry { memberId: string; amount: string }

// ── Step header ───────────────────────────────────────────────────────────────
function StepHeader({ title, onBack }: { title: string; onBack: () => void }) {
  const t = useT()
  return (
    <div className="px-5 pt-[max(env(safe-area-inset-top),28px)] pb-4 sticky top-0 z-20 glass border-b border-white/5 mb-1">
      <div className="flex items-center gap-3">
        <button onClick={onBack} className="bg-surface2 px-3 py-1.5 rounded-full text-xs font-medium text-text2 shrink-0 hover:bg-surface3 transition-colors">
          {t('common.back')}
        </button>
        <h1 className="text-base font-semibold text-text truncate">{title}</h1>
      </div>
    </div>
  )
}

// ── Balance bar ───────────────────────────────────────────────────────────────
function BalanceBar({ current, target }: { current: number; target: number }) {
  const t = useT()
  const fmt = useFormatMoney()
  const ok = target > 0 && Math.abs(current - target) < 0.02
  return (
    <div className={`rounded-xl p-3 mb-3 text-center text-sm font-mono font-semibold ${ok ? 'bg-green/10 text-green' : 'bg-amber/10 text-amber'}`}>
      {ok ? t('expense_flow.balanced', { amount: fmt(current) }) : `${fmt(current)} / ${fmt(target)}`}
    </div>
  )
}

// ── Main inner component ──────────────────────────────────────────────────────
function AddExpenseInner() {
  const router = useRouter()
  const params = useSearchParams()
  const groupId = params.get('groupId') || ''
  const expenseId = params.get('expenseId') || ''
  const editMode = params.get('edit') === 'true' && !!expenseId
  const qc = useQueryClient()
  const user = useAuthStore(s => s.user)
  const t = useT()
  const fmt = useFormatMoney()
  const cur = useCurrency()

  const [step, setStep] = useState<Step>(editMode ? 'ocr' : 'select')
  const [initialized, setInitialized] = useState(false)

  // Manuel
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [splitMode, setSplitMode] = useState<SplitMode>('equal')
  const [splitMemberIds, setSplitMemberIds] = useState<string[]>([])
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({})

  // OCR
  const [ocrItems, setOcrItems] = useState<OcrItemLocal[]>([])
  // Total imprimé sur le ticket. Vide = somme des articles.
  // Les lignes sont souvent HT : sans ce champ, les taxes ne sont payées par personne.
  const [receiptTotal, setReceiptTotal] = useState('')
  // Répartition d'un ticket : par articles (défaut), équitable ou personnalisée
  const [ocrSplitMode, setOcrSplitMode] = useState<'items' | 'equal' | 'custom'>('items')
  const [ocrImageUrl, setOcrImageUrl] = useState<string>('')
  const [showReceipt, setShowReceipt] = useState(false)

  // Payeurs
  const [payers, setPayers] = useState<PayerEntry[]>([{ memberId: '', amount: '' }])

  const { data: group, isLoading } = useQuery({
    queryKey: ['group', groupId],
    queryFn: () => groupsApi.get(groupId),
    enabled: !!groupId,
  })

  const { data: existingExpense } = useQuery({
    queryKey: ['expense', expenseId],
    queryFn: () => expensesApi.get(expenseId),
    enabled: editMode && !!expenseId,
  })

  const members: any[] = group?.members || []
  const myMember = members.find((m: any) => m.userId === user?.id)

  // Pré-remplir en mode edit
  useEffect(() => {
    if (!editMode || !existingExpense || !members.length || initialized) return
    const exp = existingExpense as any
    setDescription(exp.description || '')
    setOcrImageUrl(exp.receiptImageUrl || '')
    if (exp.items?.length > 0) {
      // Sinon le total retomberait sur la somme des articles, taxes perdues
      setReceiptTotal(exp.totalAmount?.toFixed(2) || '')
      // On restaure le mode de répartition réellement enregistré
      if (exp.splitType === 'EQUAL' || exp.splitType === 'CUSTOM') {
        setOcrSplitMode(exp.splitType === 'EQUAL' ? 'equal' : 'custom')
        if (exp.splits?.length > 0) {
          setSplitMemberIds(exp.splits.map((sp: any) => sp.memberId))
          setCustomAmounts(Object.fromEntries(
            exp.splits.map((sp: any) => [sp.memberId, sp.amount.toFixed(2)])
          ))
        }
      }
      setOcrItems(exp.items.map((item: any, i: number) => ({
        id: `existing_${i}`, name: item.name, price: item.price,
        ocrRaw: item.ocrRaw, confidence: item.ocrConfidence, corrected: item.corrected,
        assignedTo: (item.assignedTo || []).map((a: any) => a.memberId),
        editName: item.name, editPrice: item.price.toFixed(2), editing: false,
      })))
      setStep('ocr')
    } else {
      setAmount(exp.totalAmount?.toFixed(2) || '')
      setStep('manual')
      // Sans ça, une dépense partagée entre 3 repartirait sur tout le groupe
      if (exp.splits?.length > 0) {
        setSplitMemberIds(exp.splits.map((sp: any) => sp.memberId))
        // Amorce toujours la saisie manuelle avec les parts reelles
        setCustomAmounts(Object.fromEntries(
          exp.splits.map((sp: any) => [sp.memberId, sp.amount.toFixed(2)])
        ))
        if (exp.splitType === 'CUSTOM') setSplitMode('custom')
      }
    }
    if (exp.payments?.length > 0) {
      setPayers(exp.payments.map((p: any) => ({ memberId: p.memberId, amount: p.amount.toFixed(2) })))
    }
    setInitialized(true)
  }, [existingExpense, members, editMode, initialized])

  const updated = () => Alert.alert(t('expense_flow.updated'), '', [{ text: 'OK', onPress: () => router.back() }])

  // Mutations
  const createMutation = useMutation({
    mutationFn: expensesApi.create,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['group', groupId] })
      // Le nombre de dépenses affiché dans la liste des groupes change aussi.
      qc.invalidateQueries({ queryKey: ['groups'] })
      router.replace(`/group/${groupId}`)
    },
    onError: (e: any) => Alert.alert(t('common.error'), e?.response?.data?.error || t('expense_flow.add_error')),
  })
  // Dépense sans articles : PUT /:id (montant, participants, payeurs).
  // La route /items avec items: [] viderait la répartition.
  const editExpenseMutation = useMutation({
    mutationFn: (payload: any) => expensesApi.update(expenseId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['group', groupId] })
      qc.invalidateQueries({ queryKey: ['expense', expenseId] })
      updated()
    },
    onError: (e: any) => Alert.alert(t('common.error'), e?.response?.data?.error || t('expense_flow.update_error')),
  })
  const updateMutation = useMutation({
    // totalAmount : le total suit les prix corrigés, sinon les parts sont
    // recalculées sur l'ancien montant et la dépense passe "à compléter"
    mutationFn: ({ items, payments, desc, total, split }: any) =>
      expensesApi.updateItems(expenseId, { items, payments, description: desc, totalAmount: total, ...split }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['group', groupId] }); qc.invalidateQueries({ queryKey: ['expense', expenseId] }); updated() },
    onError: (e: any) => Alert.alert(t('common.error'), e?.response?.data?.error || t('expense_flow.update_error')),
  })

  // Calculs
  const itemsTotal = useMemo(() => ocrItems.reduce((s, i) => s + i.price, 0), [ocrItems])

  // Le total saisi depuis le ticket prime sur la somme des articles.
  function totalOf(items: OcrItemLocal[]) {
    if (items.length === 0) return parseFloat(amount.replace(',', '.')) || 0
    const override = parseFloat(receiptTotal.replace(',', '.'))
    return override > 0 ? override : items.reduce((s, i) => s + i.price, 0)
  }

  const totalAmount = useMemo(() => totalOf(ocrItems), [ocrItems, receiptTotal, amount])

  // Écart entre le total du ticket et la somme des articles = taxes, service,
  // arrondi de caisse. Il est réparti au prorata de ce que chacun a pris.
  const taxAmount = useMemo(
    () => Math.round(Math.max(0, totalAmount - itemsTotal) * 100) / 100,
    [totalAmount, itemsTotal],
  )

  const activeMemberIds = splitMemberIds.length > 0 ? splitMemberIds : members.map((m: any) => m.id)

  const manualSplits = useMemo(() => {
    if (splitMode === 'equal') {
      const share = activeMemberIds.length > 0 ? totalAmount / activeMemberIds.length : 0
      return activeMemberIds.map(id => ({ memberId: id, amount: share }))
    }
    return activeMemberIds.map(id => ({
      memberId: id, amount: parseFloat((customAmounts[id] || '0').replace(',', '.')) || 0,
    }))
  }, [splitMode, activeMemberIds, totalAmount, customAmounts])

  const customTotal = useMemo(() => manualSplits.reduce((s, r) => s + r.amount, 0), [manualSplits])
  const isCustomBalanced = splitMode === 'equal' || Math.abs(customTotal - totalAmount) < 0.02

  const ocrSplitByMember = useMemo(() => {
    const result: Record<string, number> = {}
    ocrItems.forEach(item => {
      if (!item.assignedTo.length) return
      const share = item.price / item.assignedTo.length
      item.assignedTo.forEach(mid => { result[mid] = (result[mid] || 0) + share })
    })
    return result
  }, [ocrItems])

  // Même méthode que le serveur, pour que l'aperçu corresponde au centime
  function distributeCents(totalCents: number, weights: number[]): number[] {
    const n = weights.length
    if (n === 0) return []
    const sum = weights.reduce((s, w) => s + w, 0)
    const eff = sum > 0 ? weights : weights.map(() => 1)
    const effSum = sum > 0 ? sum : n
    const exact = eff.map(w => (totalCents * w) / effSum)
    const out = exact.map(v => Math.floor(v))
    const rest = totalCents - out.reduce((s, v) => s + v, 0)
    const order = exact
      .map((v, i) => ({ i, frac: v - Math.floor(v) }))
      .sort((a, b) => (b.frac - a.frac) || (a.i - b.i))
    for (let k = 0; k < rest; k++) out[order[k % n].i] += 1
    return out
  }

  // Parts egales exactes au centime — sert d'amorce a la saisie manuelle
  const equalShares = useMemo(() => {
    const cents = distributeCents(Math.round(totalAmount * 100), activeMemberIds.map(() => 1))
    return activeMemberIds.map((memberId, i) => ({ memberId, amount: cents[i] / 100 }))
  }, [totalAmount, activeMemberIds])

  // Ce que chacun paiera réellement, taxes comprises
  const ocrShares = useMemo(() => {
    if (ocrItems.length === 0) return []
    const totalCents = Math.round(totalAmount * 100)

    if (ocrSplitMode === 'equal') {
      const ids = activeMemberIds
      const cents = distributeCents(totalCents, ids.map(() => 1))
      return ids.map((memberId, i) => ({ memberId, amount: cents[i] / 100 }))
    }
    if (ocrSplitMode === 'custom') {
      return manualSplits
    }
    // Par articles : chaque article réparti entre ceux qui l'ont pris, puis
    // mise à l'échelle sur le total du ticket (taxes, service).
    const centsByMember: Record<string, number> = {}
    ocrItems.forEach(item => {
      if (item.assignedTo.length === 0) return
      const parts = distributeCents(Math.round(item.price * 100), item.assignedTo.map(() => 1))
      item.assignedTo.forEach((id, i) => { centsByMember[id] = (centsByMember[id] || 0) + parts[i] })
    })
    const ids = Object.keys(centsByMember)
    if (ids.length === 0) return []
    let cents = ids.map(id => centsByMember[id])
    const assigned = cents.reduce((s, c) => s + c, 0)
    const hasUnassigned = ocrItems.some(i => i.assignedTo.length === 0)
    if (!hasUnassigned && assigned !== totalCents) cents = distributeCents(totalCents, cents)
    return ids.map((memberId, i) => ({ memberId, amount: cents[i] / 100 }))
  }, [ocrItems, ocrSplitMode, totalAmount, activeMemberIds, manualSplits])

  const resolvedPayments = useMemo(() =>
    payers.filter(p => p.memberId && parseFloat(p.amount.replace(',', '.')) > 0)
      .map(p => ({ memberId: p.memberId, amount: parseFloat(p.amount.replace(',', '.')) })),
    [payers])

  const payerTotal = useMemo(() => resolvedPayments.reduce((s, p) => s + p.amount, 0), [resolvedPayments])
  const isPayerBalanced = totalAmount > 0 && Math.abs(payerTotal - totalAmount) < 0.02
  const unassignedItems = ocrItems.filter(i => i.assignedTo.length === 0)

  function memberById(id: string) { return members.find((m: any) => m.id === id) }

  function toggleSplitMember(id: string) {
    setSplitMemberIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  function availableMembers(currentIdx: number): any[] {
    const usedIds = payers.filter((_, i) => i !== currentIdx).map(p => p.memberId).filter(Boolean)
    return members.filter((m: any) => !usedIds.includes(m.id))
  }

  function setPayerMember(idx: number, memberId: string) {
    setPayers(prev => {
      const next = prev.map((p, i) => i === idx ? { ...p, memberId } : p)
      if (next.length === 1 && totalAmount > 0) next[0].amount = totalAmount.toFixed(2)
      return next
    })
  }

  function assignRemainingToMe() {
    if (!myMember) return
    setOcrItems(prev => prev.map(item => item.assignedTo.length === 0 ? { ...item, assignedTo: [myMember.id] } : item))
  }

  // Le scan passe ses articles en argument : juste après setOcrItems, l'état lu
  // ici est encore l'ancien.
  function splitWrong() {
    Alert.alert(t('expense_flow.split_wrong'), t('expense_flow.split_wrong_msg', { sum: customTotal.toFixed(2), total: fmt(totalAmount) }))
  }

  /** Payeurs choisis et total équilibré, sinon on explique pourquoi. */
  function payersOk() {
    if (resolvedPayments.length === 0) { Alert.alert(t('expense_flow.who_paid_q'), t('expense_flow.who_paid_msg')); return false }
    if (!isPayerBalanced) {
      Alert.alert(t('expense_flow.amount_wrong'), t('expense_flow.amount_wrong_msg', { sum: payerTotal.toFixed(2), total: fmt(totalAmount) }))
      return false
    }
    return true
  }

  function goToWhoPaid(items: OcrItemLocal[] = ocrItems) {
    const total = totalOf(items)
    if (items.length > 0) {
      const assigned = items.some(i => i.assignedTo.length > 0)
      if (!assigned && !editMode) { Alert.alert(t('expense_flow.unassigned_title'), t('expense_flow.unassigned_msg')); return }
    } else {
      // La description est vérifiée au résumé, comme sur mobile.
      if (total <= 0) { Alert.alert(t('expense_flow.invalid_amount')); return }
      if (!isCustomBalanced) { splitWrong(); return }
    }
    setPayers(prev => {
      if (prev.length === 1 && (!prev[0].amount || prev[0].amount === '0') && total > 0) {
        return [{ ...prev[0], amount: total.toFixed(2) }]
      }
      return prev
    })
    setStep('who_paid')
  }

  // Supprimer un article (doublon OCR, ligne parasite…). Le total d'une
  // dépense scannée est la somme des articles : il suit automatiquement, et
  // on réaligne le payeur unique pour ne pas bloquer sur "payeurs ≠ total".
  function removeOcrItem(idx: number) {
    const item = ocrItems[idx]
    Alert.alert(t('expense_flow.remove_item_q'), `« ${item.name} » — ${item.price.toFixed(2)}`, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('expense_flow.remove'), style: 'destructive', onPress: () => {
          const next = ocrItems.filter((_, i) => i !== idx)
          setOcrItems(next)
          // Un total saisi fait foi ; sinon le payeur unique suit les articles
          if (receiptTotal.trim() === '') {
            const newTotal = next.reduce((sum, it) => sum + it.price, 0)
            setPayers(prev => prev.length === 1 ? [{ ...prev[0], amount: newTotal.toFixed(2) }] : prev)
          }
        },
      },
    ])
  }

  // Ajouter une ligne oubliée par l'OCR (ou absente du ticket)
  function addOcrItem() {
    setOcrItems(prev => [...prev, {
      id: `manual_${Date.now()}`, name: t('expense_flow.new_item'), price: 0,
      ocrRaw: '', confidence: 1, corrected: true, assignedTo: [],
      editName: '', editPrice: '', editing: true,
    } as OcrItemLocal])
  }

  function saveEditOcrItem(idx: number) {
    setOcrItems(prev => prev.map((it, i) => {
      if (i !== idx) return it
      const newPrice = parseFloat((it.editPrice || '').replace(',', '.'))
      const price = isNaN(newPrice) || newPrice < 0 ? it.price : newPrice
      const name = (it.editName || '').trim() || it.name
      return { ...it, name, price, editing: false, corrected: it.corrected || name !== it.name || price !== it.price }
    }))
  }

  // Bascule vers la saisie manuelle : on part de la repartition affichee,
  // pas de zero.
  function switchSplitMode(mode: SplitMode, shares: { memberId: string; amount: number }[]) {
    if (mode === 'custom') {
      setCustomAmounts(prev => {
        const next = { ...prev }
        shares.forEach(({ memberId, amount }) => {
          if (!next[memberId] || next[memberId] === '0' || next[memberId] === '') {
            next[memberId] = amount.toFixed(2)
          }
        })
        return next
      })
    }
    setSplitMode(mode)
  }

  function handleSubmit() {
    if (!payersOk()) return
    if (ocrItems.length === 0 && !description.trim()) {
      Alert.alert(t('expense_flow.desc_missing'), t('expense_flow.desc_missing_msg')); return
    }

    if (editMode && ocrItems.length === 0) {
      if (!isCustomBalanced) { splitWrong(); return }
      editExpenseMutation.mutate({
        description: description.trim() || undefined,
        totalAmount,
        payments: resolvedPayments,
        splitType: splitMode === 'custom' ? 'CUSTOM' : 'EQUAL',
        ...(splitMode === 'custom'
          ? { customSplits: manualSplits }
          : { splitMemberIds: activeMemberIds }),
      })
      return
    }

    if (editMode) {
      updateMutation.mutate({
        items: ocrItems.map(item => ({
          name: item.name, price: item.price, ocrRaw: item.ocrRaw,
          ocrConfidence: item.confidence, corrected: item.corrected, assignedToMemberIds: item.assignedTo,
        })),
        payments: resolvedPayments,
        desc: description.trim() || (existingExpense as any)?.description || t('expense_flow.scanned_receipt'),
        total: totalAmount,
        split: ocrSplitMode === 'equal'
          ? { splitType: 'EQUAL', splitMemberIds: activeMemberIds }
          : ocrSplitMode === 'custom'
            ? { splitType: 'CUSTOM', customSplits: manualSplits }
            : { splitType: 'ITEMIZED' },
      })
      return
    }

    if (ocrItems.length > 0) {
      const itemsPayload = ocrItems.map(item => ({
        name: item.name, price: item.price, ocrRaw: item.ocrRaw,
        ocrConfidence: item.confidence, corrected: item.corrected, assignedToMemberIds: item.assignedTo,
      }))
      // Un ticket scanné peut être réparti autrement que par articles
      const splitPayload = ocrSplitMode === 'equal'
        ? { splitType: 'EQUAL' as const, splitMemberIds: activeMemberIds }
        : ocrSplitMode === 'custom'
          ? { splitType: 'CUSTOM' as const, customSplits: manualSplits }
          : { splitType: 'ITEMIZED' as const }
      if (ocrSplitMode === 'custom' && !isCustomBalanced) { splitWrong(); return }
      createMutation.mutate({
        groupId, description: description.trim() || t('expense_flow.scanned_receipt'),
        totalAmount, payments: resolvedPayments, ...splitPayload,
        receiptImageUrl: ocrImageUrl || undefined,
        items: itemsPayload,
      })
    } else if (splitMode === 'custom') {
      createMutation.mutate({ groupId, description: description.trim(), totalAmount, payments: resolvedPayments, splitType: 'CUSTOM', customSplits: manualSplits, items: [] })
    } else {
      createMutation.mutate({ groupId, description: description.trim(), totalAmount, payments: resolvedPayments, splitType: 'EQUAL', splitMemberIds: activeMemberIds, items: [] })
    }
  }

  if (isLoading || !group) return <FullScreenSpinner />

  // ══════════════════════════════════════════════════════════════════════
  // STEP: select
  // ══════════════════════════════════════════════════════════════════════
  if (step === 'select') {
    return (
      <div className="min-h-screen bg-bg">
        <StepHeader title={t('expenses.add')} onBack={() => router.back()} />
        <div className="px-5 py-4">
          <Notice text={t('expense_flow.scan_notice')} />
          <div className="grid grid-cols-2 gap-3 mt-5">
            <button onClick={() => setStep('ocr')} className="bg-primary text-onPrimary rounded-2xl p-6 text-left hover:bg-white transition-colors">
              <Camera size={26} strokeWidth={1.75} />
              <p className="text-[15px] font-semibold mt-4">{t('expense_flow.scan_btn')}</p>
              <p className="text-xs opacity-60 mt-1">{t('expense_flow.free_ocr')}</p>
            </button>
            <button onClick={() => setStep('manual')} className="bg-surface rounded-2xl p-6 text-left hover:bg-surface2 transition-colors">
              <PenLine size={26} strokeWidth={1.75} className="text-text2" />
              <p className="text-[15px] font-semibold text-text mt-4">{t('expense_flow.manual_btn')}</p>
              <p className="text-xs text-text3 mt-1">{t('expense_flow.global_amount')}</p>
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ══════════════════════════════════════════════════════════════════════
  // STEP: ocr — assignation item par item
  // ══════════════════════════════════════════════════════════════════════
  if (step === 'ocr') {
    if (editMode && !initialized) return <FullScreenSpinner />
    if (!editMode) {
      return (
        <div className="min-h-screen bg-bg">
          <StepHeader title={t('expenses.scan')} onBack={() => setStep('select')} />
          <OcrScan members={members} initialItems={ocrItems} initialImageUrl={ocrImageUrl || undefined}
            onComplete={(items, imageUrl) => { setOcrItems(items); setOcrImageUrl(imageUrl || ''); goToWhoPaid(items) }} />
        </div>
      )
    }

    return (
      <div className="min-h-screen bg-bg pb-28">
        <StepHeader title={t('expense_flow.complete_title')} onBack={() => router.back()} />
        <div className="px-5 py-4">
          {ocrImageUrl && (
            <div className="mb-4">
              <button onClick={() => setShowReceipt(v => !v)} className="w-full glass-card rounded-xl py-2.5 text-sm text-accent2 font-medium text-center">
                {showReceipt ? t('expense_flow.hide_receipt') : t('expense_flow.show_receipt')}
              </button>
              {showReceipt && <img src={ocrImageUrl} alt="Ticket" className="w-full rounded-xl mt-2 object-contain max-h-80" />}
            </div>
          )}

          {unassignedItems.length > 0 && (
            <>
              <Notice variant="amber" text={t('expense_flow.unassigned_notice', { n: unassignedItems.length })} />
              {myMember && (
                <button onClick={assignRemainingToMe} className="w-full mb-3 py-2.5 px-4 rounded-xl bg-white/[0.06] text-accent2 text-sm hover:bg-white/[0.10] transition-colors font-semibold">
                  {t('expense_flow.assign_rest_me', { n: unassignedItems.length })}
                </button>
              )}
            </>
          )}

          {/* Total réellement payé (TTC). Les lignes d'un ticket sont souvent
              HT : l'écart couvre les taxes, le service, l'arrondi de caisse. */}
          <p className="text-[13px] font-medium text-text3 mb-2">{t('expense_flow.receipt_total')}</p>
          <div className="relative mb-2">
            <input
              type="text" inputMode="decimal"
              placeholder={itemsTotal.toFixed(2)}
              value={receiptTotal}
              onChange={e => setReceiptTotal(e.target.value)}
              className="w-full bg-surface2 border border-border rounded-xl px-4 py-3 text-text text-lg font-mono outline-none focus:border-accent pr-14"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-text3 text-sm font-mono">{cur}</span>
          </div>

          <div className="bg-surface rounded-2xl p-3.5 mb-4 space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-text3">{t('expense_flow.items_sum')}</span>
              <span className="font-mono text-text2">{fmt(itemsTotal)}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className={taxAmount > 0 ? 'text-amber' : 'text-text3'}>{t('expense_flow.taxes')}</span>
              <span className={`font-mono ${taxAmount > 0 ? 'text-amber' : 'text-text3'}`}>
                {taxAmount > 0 ? `+${taxAmount.toFixed(2)}` : '0.00'}
              </span>
            </div>
            <div className="flex justify-between text-sm pt-1 border-t border-white/5">
              <span className="font-semibold text-text">{t('expense_flow.total_split')}</span>
              <span className="font-mono font-semibold text-accent2">{fmt(totalAmount)}</span>
            </div>
            {taxAmount > 0 && (
              <p className="text-[11px] text-text3 pt-1 leading-relaxed">
                {t('expense_flow.taxes_hint', { amount: fmt(taxAmount) })}
              </p>
            )}
            {totalAmount < itemsTotal - 0.01 && (
              <p className="text-[11px] text-amber pt-1 leading-relaxed">
                {t('expense_flow.total_low')}
              </p>
            )}
          </div>

          <SectionLabel label={t('expense_flow.split_label')} />
          <div className="flex gap-2 mb-3">
            {([
              ['items', t('expense_flow.mode_items')],
              ['equal', t('expense_flow.mode_equal')],
              ['custom', t('expense_flow.mode_custom_short')],
            ] as const).map(([mode, label]) => (
              <button key={mode} onClick={() => {
                  // ocrShares tient encore la repartition du mode courant
                  if (mode === 'custom') switchSplitMode('custom', ocrShares)
                  setOcrSplitMode(mode)
                }}
                className={`flex-1 py-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                  ocrSplitMode === mode ? 'border-accent bg-accent/10 text-accent2' : 'border-border bg-surface2 text-text2'
                }`}>
                {label}
              </button>
            ))}
          </div>

          {ocrSplitMode === 'equal' && (
            <>
              <p className="text-xs text-text3 mb-2">{t('expense_flow.none_is_all')}</p>
              <div className="flex flex-wrap mb-3">
                {members.map((m: any) => (
                  <Chip key={m.id} label={m.displayName}
                    selected={splitMemberIds.includes(m.id) || splitMemberIds.length === 0}
                    avatar={{ initials: m.avatarInitials, color: m.avatarColor }}
                    onClick={() => toggleSplitMember(m.id)} />
                ))}
              </div>
            </>
          )}

          {ocrSplitMode === 'custom' && (
            <div className="glass-card rounded-xl p-4 mb-3 space-y-2">
              <p className="text-xs text-text3 font-semibold mb-1">{t('expense_flow.enter_each')}</p>
              {activeMemberIds.map(id => {
                const m = memberById(id); if (!m) return null
                return (
                  <div key={id} className="flex items-center gap-3">
                    <Avatar initials={m.avatarInitials} color={m.avatarColor} size={28} />
                    <span className="flex-1 text-sm text-text">{m.displayName}</span>
                    <input type="text" inputMode="decimal" placeholder="0.00"
                      value={customAmounts[id] || ''}
                      onChange={e => setCustomAmounts(prev => ({ ...prev, [id]: e.target.value }))}
                      className="w-24 bg-surface2 border border-border rounded-lg px-2 py-1.5 text-right text-sm font-mono text-text outline-none focus:border-accent" />
                  </div>
                )
              })}
              <p className={`text-xs text-right font-mono pt-1 border-t border-white/5 ${isCustomBalanced && totalAmount > 0 ? 'text-green' : 'text-amber'}`}>
                {customTotal.toFixed(2)} / {totalAmount.toFixed(2)}{isCustomBalanced && totalAmount > 0 ? ' ✓' : ''}
              </p>
            </div>
          )}

          {/* Ce que chacun paiera réellement — taxes comprises */}
          {ocrShares.length > 0 && (
            <div className="glass-card rounded-xl p-4 mb-4 space-y-2">
              <p className="text-xs text-text3 font-semibold mb-1">{t('expense_flow.each_pays')}</p>
              {ocrShares.map(({ memberId, amount: amt }) => {
                const m = memberById(memberId); if (!m) return null
                return (
                  <div key={memberId} className="flex items-center gap-3">
                    <Avatar initials={m.avatarInitials} color={m.avatarColor} size={28} />
                    <span className="flex-1 text-sm text-text">{m.displayName}</span>
                    <span className="font-mono text-sm text-accent2">{fmt(amt)}</span>
                  </div>
                )
              })}
              {ocrSplitMode === 'items' && unassignedItems.length > 0 && (
                <p className="text-[11px] text-amber pt-1">
                  {t('expense_flow.unassigned_amounts', { n: unassignedItems.length })}
                </p>
              )}
            </div>
          )}

          <SectionLabel label={t('expense_flow.items_label')} />
          <div className="space-y-3">
            {ocrItems.map((item, idx) => (
              <div key={item.id} className="glass-card rounded-xl p-4">
                <div className="flex items-start justify-between mb-3">
                  {item.editing ? (
                    <div className="flex-1 flex gap-2 mr-2">
                      <input
                        className="flex-1 bg-surface2 border border-accent/40 rounded-lg px-2 py-1 text-sm text-text outline-none"
                        value={item.editName}
                        onChange={e => setOcrItems(prev => prev.map((it, i) => i === idx ? { ...it, editName: e.target.value } : it))}
                      />
                      <input
                        className="w-20 bg-surface2 border border-accent/40 rounded-lg px-2 py-1 text-sm text-text text-right outline-none font-mono"
                        value={item.editPrice}
                        onChange={e => setOcrItems(prev => prev.map((it, i) => i === idx ? { ...it, editPrice: e.target.value } : it))}
                      />
                    </div>
                  ) : (
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-text">{item.name}</p>
                    </div>
                  )}
                  <div className="flex items-center gap-2 shrink-0">
                    {/* Qui a coché cet article — visible d'un coup d'œil */}
                    {!item.editing && item.assignedTo.length > 0 && (
                      <div className="flex -space-x-1.5">
                        {item.assignedTo.slice(0, 4).map(id => {
                          const m = memberById(id)
                          return m ? (
                            <div key={id} title={m.displayName} className="ring-2 ring-surface rounded-full">
                              <Avatar initials={m.avatarInitials} color={m.avatarColor} size={20} />
                            </div>
                          ) : null
                        })}
                        {item.assignedTo.length > 4 && (
                          <div className="ring-2 ring-surface rounded-full bg-surface3 w-5 h-5 flex items-center justify-center text-[9px] font-semibold text-text2">
                            +{item.assignedTo.length - 4}
                          </div>
                        )}
                      </div>
                    )}
                    {!item.editing && <span className="font-mono text-sm font-semibold text-accent2">{fmt(item.price)}</span>}
                    <button
                      onClick={() => item.editing ? saveEditOcrItem(idx)
                        : setOcrItems(prev => prev.map((it, i) => i === idx ? { ...it, editing: true, editName: it.name, editPrice: it.price.toFixed(2) } : it))}
                      aria-label={item.editing ? 'OK' : t('common.edit')}
                      className="text-xs bg-surface2 border border-border px-2 py-1 rounded-lg text-text2"
                    >
                      {item.editing ? 'OK' : <Pencil size={14} />}
                    </button>
                    {!item.editing && (
                      <button
                        onClick={() => removeOcrItem(idx)}
                        aria-label={t('expense_flow.remove')}
                        className="text-xs bg-red/10 border border-red/25 px-2 py-1 rounded-lg text-red"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[10px] uppercase tracking-widest text-text3 font-semibold mb-2">{t('expense_flow.who_took')}</p>
                <div className="flex flex-wrap">
                  {members.map((m: any) => (
                    <Chip
                      key={m.id} label={m.displayName} selected={item.assignedTo.includes(m.id)}
                      avatar={{ initials: m.avatarInitials, color: m.avatarColor }}
                      onClick={() => setOcrItems(prev => prev.map((it, i) => {
                        if (i !== idx) return it
                        const already = it.assignedTo.includes(m.id)
                        return { ...it, assignedTo: already ? it.assignedTo.filter(id => id !== m.id) : [...it.assignedTo, m.id] }
                      }))}
                    />
                  ))}
                </div>
                <p className={`text-xs mt-1.5 ${item.assignedTo.length === 0 ? 'text-amber' : 'text-green'}`}>
                  {item.assignedTo.length === 0 ? t('expense_flow.not_assigned') : `✓ ${item.assignedTo.map(id => memberById(id)?.displayName).filter(Boolean).join(', ')}`}
                </p>
              </div>
            ))}
          </div>

          <button
            onClick={addOcrItem}
            className="w-full mt-3 py-3 rounded-xl border border-dashed border-border2 text-sm font-semibold text-accent2 hover:border-accent/40 transition-colors"
          >
            {t('expense_flow.add_item')}
          </button>

        </div>
        <div className="fixed bottom-0 left-0 right-0 px-5 pb-[max(env(safe-area-inset-bottom),16px)] pt-3 glass border-t border-white/5">
          <Button label={t('expense_flow.next_who_paid')} onClick={() => goToWhoPaid()} />
        </div>
      </div>
    )
  }

  // ══════════════════════════════════════════════════════════════════════
  // STEP: manual
  // ══════════════════════════════════════════════════════════════════════
  if (step === 'manual') {
    return (
      <div className="min-h-screen bg-bg pb-28">
        <StepHeader title={t('expenses.manual')} onBack={() => editMode ? router.back() : setStep('select')} />
        <div className="px-5 py-4">
          <Input label={t('expenses.description')} placeholder={t('expense_flow.desc_ph')} value={description} onChange={setDescription} autoFocus />
          <p className="text-[13px] font-medium text-text3 mb-2">{t('expense_flow.total_label')}</p>
          <div className="relative mb-4">
            <input
              type="text" inputMode="decimal" placeholder="0.00" value={amount}
              onChange={e => setAmount(e.target.value)}
              className="w-full bg-surface2 border border-border rounded-xl px-4 py-4 text-text text-2xl font-mono outline-none focus:border-accent pr-14"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-text3 text-sm font-mono">{cur}</span>
          </div>

          <SectionLabel label={t('expense_flow.who_shares')} />
          <p className="text-xs text-text3 mb-2">{t('expense_flow.none_is_all')}</p>
          <div className="flex flex-wrap mb-4">
            {members.map((m: any) => (
              <Chip key={m.id} label={m.displayName}
                selected={splitMemberIds.includes(m.id) || splitMemberIds.length === 0}
                avatar={{ initials: m.avatarInitials, color: m.avatarColor }}
                onClick={() => toggleSplitMember(m.id)} />
            ))}
          </div>

          <SectionLabel label={t('expense_flow.split_label')} />
          <div className="flex gap-2 mb-4">
            {(['equal', 'custom'] as SplitMode[]).map(mode => (
              <button key={mode} onClick={() => switchSplitMode(mode, equalShares)}
                className={`flex-1 py-2.5 rounded-xl text-sm font-semibold border transition-colors ${splitMode === mode ? 'border-accent bg-accent/10 text-accent2' : 'border-border bg-surface2 text-text2'}`}>
                {mode === 'equal' ? t('expense_flow.mode_equal') : t('expense_flow.mode_custom')}
              </button>
            ))}
          </div>

          {splitMode === 'equal' && totalAmount > 0 && (
            <div className="glass-card rounded-xl p-4 mb-4 space-y-2">
              <p className="text-xs text-text3 font-semibold mb-1">{t('expense_flow.each_pays')}</p>
              {manualSplits.map(({ memberId, amount: amt }) => {
                const m = memberById(memberId); if (!m) return null
                return (
                  <div key={memberId} className="flex items-center gap-3">
                    <Avatar initials={m.avatarInitials} color={m.avatarColor} size={28} />
                    <span className="flex-1 text-sm text-text">{m.displayName}</span>
                    <span className="font-mono text-sm text-amber">{fmt(amt)}</span>
                  </div>
                )
              })}
            </div>
          )}

          {splitMode === 'custom' && (
            <div className="glass-card rounded-xl p-4 mb-4 space-y-2">
              <p className="text-xs text-text3 font-semibold mb-1">{t('expense_flow.enter_each')}</p>
              {activeMemberIds.map(mid => {
                const m = memberById(mid); if (!m) return null
                return (
                  <div key={mid} className="flex items-center gap-3">
                    <Avatar initials={m.avatarInitials} color={m.avatarColor} size={28} />
                    <span className="flex-1 text-sm text-text">{m.displayName}</span>
                    <input
                      type="text" inputMode="decimal" placeholder="0.00"
                      value={customAmounts[mid] || ''}
                      onChange={e => setCustomAmounts(prev => ({ ...prev, [mid]: e.target.value }))}
                      className="w-24 bg-surface3 border border-border rounded-lg px-2 py-1.5 text-sm text-text text-right outline-none focus:border-accent font-mono"
                    />
                  </div>
                )
              })}
              <div className="flex items-center justify-between pt-2 border-t border-white/5">
                <span className="text-xs text-text3">{t('expense_flow.total_entered')}</span>
                <span className={`text-[13px] font-mono ${totalAmount > 0 && !isCustomBalanced ? 'text-red' : 'text-green'}`}>
                  {fmt(customTotal)} / {fmt(totalAmount)}{isCustomBalanced && totalAmount > 0 ? ' ✓' : ''}
                </span>
              </div>
            </div>
          )}

        </div>
        <div className="fixed bottom-0 left-0 right-0 px-5 pb-[max(env(safe-area-inset-bottom),16px)] pt-3 glass border-t border-white/5">
          <Button label={t('expense_flow.next_who_paid')} onClick={() => goToWhoPaid()} />
        </div>
      </div>
    )
  }

  // ══════════════════════════════════════════════════════════════════════
  // STEP: who_paid
  // ══════════════════════════════════════════════════════════════════════
  if (step === 'who_paid') {
    const sourceStep: Step = ocrItems.length > 0 ? 'ocr' : 'manual'
    return (
      <div className="min-h-screen bg-bg pb-28">
        <StepHeader title={t('expenses.who_paid')} onBack={() => setStep(sourceStep)} />
        <div className="px-5 py-4">
          <div className="glass-card rounded-xl p-4 mb-4">
            <p className="text-sm font-semibold text-text">{ocrItems.length > 0 ? t('expense_flow.scanned_receipt') : description}</p>
            <p className="text-2xl font-mono font-light text-accent2 mt-1">{t('expense_flow.total_value', { amount: fmt(totalAmount) })}</p>
            {ocrItems.length === 0 && splitMode === 'custom' && <p className="text-xs text-text3 mt-1">{t('expense_flow.custom_split')}</p>}
            {ocrItems.length > 0 && <p className="text-xs text-text3 mt-1">{t('expense_flow.items_people', { items: ocrItems.length, people: Object.keys(ocrSplitByMember).length })}</p>}
          </div>
          <Notice text={t('expense_flow.payer_notice')} />

          <div className="flex items-center justify-between mb-3 mt-4">
            <p className="text-[13px] font-medium text-text3">{t('expense_flow.payers')}</p>
            {payers.length < members.length && (
              <button onClick={() => setPayers(prev => [...prev, { memberId: '', amount: '' }])}
                className="text-xs font-semibold text-text bg-surface3 ring-1 ring-white/[0.08] hover:bg-surface2 transition-colors px-3 py-1 rounded-full">
                {t('expense_flow.add_payer')}
              </button>
            )}
          </div>

          {payers.map((payer, idx) => {
            const selected = memberById(payer.memberId)
            const otherTotal = resolvedPayments.filter(p => p.memberId !== payer.memberId).reduce((s, p) => s + p.amount, 0)
            const reste = Math.max(0, totalAmount - otherTotal)
            return (
              <div key={idx} className="glass-card rounded-xl p-4 mb-3">
                <p className="text-[10px] uppercase tracking-widest text-text3 font-semibold mb-2">{t('expense_flow.member')}</p>
                <div className="flex flex-wrap mb-3">
                  {availableMembers(idx).concat(selected ? [selected] : [])
                    .filter((m, i, arr) => arr.findIndex((x: any) => x.id === m.id) === i)
                    .map((m: any) => (
                      <Chip key={m.id} label={m.displayName} selected={payer.memberId === m.id}
                        avatar={{ initials: m.avatarInitials, color: m.avatarColor }}
                        onClick={() => setPayerMember(idx, m.id)} />
                    ))}
                </div>
                <p className="text-[10px] uppercase tracking-widest text-text3 font-semibold mb-2">{t('expense_flow.amount_paid')}</p>
                <div className="flex items-center gap-2">
                  <input type="text" inputMode="decimal" placeholder={totalAmount > 0 ? totalAmount.toFixed(2) : '0.00'}
                    value={payer.amount} onChange={e => setPayers(prev => prev.map((p, i) => i === idx ? { ...p, amount: e.target.value } : p))}
                    className="flex-1 bg-surface2 border border-border rounded-xl px-3 py-3 text-xl font-mono text-text outline-none focus:border-accent"
                  />
                  <span className="text-text3 text-sm">{cur}</span>
                  {payers.length > 1 && (
                    <button onClick={() => setPayers(prev => prev.filter((_, i) => i !== idx))}
                      className="text-xs text-text3 bg-surface2 border border-border px-2 py-1 rounded-lg">{t('expense_flow.remove')}</button>
                  )}
                </div>
                {payers.length > 1 && reste > 0.01 && (
                  <button onClick={() => setPayers(prev => prev.map((p, i) => i === idx ? { ...p, amount: reste.toFixed(2) } : p))}
                    className="mt-2 text-xs text-accent2 bg-accent/10 px-3 py-1.5 rounded-lg">
                    {t('expense_flow.pay_rest', { amount: fmt(reste) })}
                  </button>
                )}
              </div>
            )
          })}

          <BalanceBar current={payerTotal} target={totalAmount} />
        </div>
        <div className="fixed bottom-0 left-0 right-0 px-5 pb-[max(env(safe-area-inset-bottom),16px)] pt-3 glass border-t border-white/5">
          <Button label={t('expense_flow.see_summary')} onClick={() => { if (payersOk()) setStep('summary') }} />
        </div>
      </div>
    )
  }

  // ══════════════════════════════════════════════════════════════════════
  // STEP: summary
  // ══════════════════════════════════════════════════════════════════════
  const correctionCount = ocrItems.filter(i => i.corrected).length
  const isPending = createMutation.isPending || updateMutation.isPending || editExpenseMutation.isPending

  return (
    <div className="min-h-screen bg-bg pb-36">
      <StepHeader title={t('expenses.summary')} onBack={() => setStep('who_paid')} />
      <div className="px-5 py-4">
        <Input
          label={ocrItems.length > 0 ? t('expense_flow.desc_optional') : t('expenses.description')}
          placeholder={t('expense_flow.desc_ph2')}
          value={description} onChange={setDescription}
        />

        {/* Payé en caisse */}
        <div className="glass-card rounded-xl p-4 mb-3">
          <p className="text-xs text-text3 font-semibold mb-2">{t('expense_flow.paid_till')}</p>
          {resolvedPayments.map(p => {
            const m = memberById(p.memberId); if (!m) return null
            return (
              <div key={p.memberId} className="flex items-center gap-3 py-2 border-b border-white/5 last:border-0">
                <Avatar initials={m.avatarInitials} color={m.avatarColor} size={28} />
                <span className="flex-1 text-sm text-text">{m.displayName}</span>
                <span className="font-mono text-sm font-semibold text-accent2">{fmt(p.amount)}</span>
              </div>
            )
          })}
        </div>

        {/* OCR : ce que chacun a pris */}
        {ocrItems.length > 0 && (
          <div className="glass-card rounded-xl p-4 mb-3">
            <p className="text-xs text-text3 font-semibold mb-2">{t('expense_flow.what_each_had')}</p>
            {Object.entries(ocrSplitByMember).map(([mid, amt]) => {
              const m = memberById(mid); if (!m) return null
              return (
                <div key={mid} className="flex items-center gap-3 py-2 border-b border-white/5 last:border-0">
                  <Avatar initials={m.avatarInitials} color={m.avatarColor} size={28} />
                  <span className="flex-1 text-sm text-text">{m.displayName}</span>
                  <span className="font-mono text-sm text-amber">{fmt(amt as number)}</span>
                </div>
              )
            })}
            {unassignedItems.length > 0 && (
              <p className="text-xs text-amber mt-2">{t('expense_flow.unassigned_todo', { n: unassignedItems.length })}</p>
            )}
            <div className="flex justify-between border-t border-white/5 mt-2 pt-2">
              <span className="text-xs text-text3">{t('expense_flow.total_scanned')}</span>
              <span className="font-mono text-sm text-text">{fmt(totalAmount)}</span>
            </div>
          </div>
        )}

        {/* Manuel : répartition */}
        {ocrItems.length === 0 && (
          <div className="glass-card rounded-xl p-4 mb-3">
            <p className="text-xs text-text3 font-semibold mb-2">{splitMode === 'equal' ? t('expense_flow.equal_shares') : t('expense_flow.custom_split')}</p>
            {manualSplits.map(({ memberId, amount: amt }) => {
              const m = memberById(memberId); if (!m) return null
              return (
                <div key={memberId} className="flex items-center gap-3 py-2 border-b border-white/5 last:border-0">
                  <Avatar initials={m.avatarInitials} color={m.avatarColor} size={28} />
                  <span className="flex-1 text-sm text-text">{m.displayName}</span>
                  <span className="font-mono text-sm text-amber">{fmt(amt)}</span>
                </div>
              )
            })}
            <div className="flex justify-between border-t border-white/5 mt-2 pt-2">
              <span className="text-xs text-text3">{t('expenses.total')}</span>
              <span className="font-mono text-sm text-text">{fmt(totalAmount)}</span>
            </div>
          </div>
        )}

        {ocrImageUrl && (
          <div className="mb-3">
            <button onClick={() => setShowReceipt(v => !v)} className="w-full glass-card rounded-xl py-2.5 text-sm text-accent2 font-medium text-center">
              {showReceipt ? t('expense_flow.hide_receipt') : t('expense_flow.show_receipt')}
            </button>
            {showReceipt && <img src={ocrImageUrl} alt="Ticket" className="w-full rounded-xl mt-2 object-contain max-h-80" />}
          </div>
        )}

        {correctionCount > 0 && <Notice variant="amber" text={t('expense_flow.corrections_saved', { n: correctionCount })} />}
      </div>
      <div className="fixed bottom-0 left-0 right-0 px-5 pb-[max(env(safe-area-inset-bottom),16px)] pt-3 glass border-t border-white/5 space-y-2">
        <Button label={editMode ? t('expense_flow.update_btn') : t('expense_flow.confirm_btn')} onClick={handleSubmit} loading={isPending} />
        <Button label={t('expense_flow.edit_payers')} onClick={() => setStep('who_paid')} variant="ghost" />
      </div>
    </div>
  )
}

export default function AddExpensePage() {
  return <Suspense fallback={<FullScreenSpinner />}><AddExpenseInner /></Suspense>
}
