'use client'
// src/app/expense/[id]/page.tsx — port de app/app/expense/[id].tsx
import { Fragment, useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { expensesApi, groupsApi } from '@/lib/api'
import { useAuthStore } from '@/store/authStore'
import { Alert } from '@/components/AlertHost'
import { Avatar, Button, Card, Divider, FullScreenSpinner, SectionLabel } from '@/components/ui'
import { useFormatMoney, useLangStore, useT } from '@/store/langStore'
import { dateLocaleFor } from '@/i18n/dateLocale'

export default function ExpenseDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const qc = useQueryClient()
  const user = useAuthStore(s => s.user)
  const t = useT()
  const fmt = useFormatMoney()
  const dateLocale = dateLocaleFor(useLangStore(s => s.locale))
  const [showPhoto, setShowPhoto] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [editingNote, setEditingNote] = useState(false)

  const { data: expense, isLoading } = useQuery<any>({
    queryKey: ['expense', id],
    queryFn: () => expensesApi.get(id),
    enabled: !!id,
  })
  const { data: group } = useQuery<any>({
    queryKey: ['group', expense?.groupId],
    queryFn: () => groupsApi.get(expense!.groupId),
    enabled: !!expense?.groupId,
  })

  useEffect(() => {
    if (expense?.note !== undefined) setNoteText(expense.note || '')
  }, [expense?.note])

  const editUrl = (expenseId: string) => `/expense/add?groupId=${expense?.groupId}&expenseId=${expenseId}&edit=true`

  // Toucher à une dépense change les soldes du groupe et le compteur de la liste.
  const refreshGroup = () => {
    qc.invalidateQueries({ queryKey: ['group'] })
    qc.invalidateQueries({ queryKey: ['groups'] })
  }

  const deleteMutation = useMutation({
    mutationFn: () => expensesApi.delete(id),
    onSuccess: () => {
      refreshGroup()
      router.replace(`/group/${expense?.groupId}`)
      qc.removeQueries({ queryKey: ['expense', id] })
    },
    onError: (e: any) => Alert.alert(t('common.error'), e?.response?.data?.error),
  })
  const noteMutation = useMutation({
    mutationFn: (note: string) => expensesApi.update(id, { note } as any),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['expense', id] }); setEditingNote(false) },
    onError: () => Alert.alert(t('common.error'), t('expense_flow.note_error')),
  })
  const duplicateMutation = useMutation({
    mutationFn: () => expensesApi.duplicate(id),
    onSuccess: (copy: any) => {
      refreshGroup()
      Alert.alert(t('expenses.duplicated'), t('expense_flow.duplicated_msg'), [
        { text: t('expense_flow.later'), style: 'cancel' },
        { text: t('expense_flow.edit_copy'), onPress: () => router.replace(editUrl(copy.id)) },
      ])
    },
    onError: () => Alert.alert(t('common.error'), t('expense_flow.duplicate_error')),
  })

  if (isLoading || !expense) return <FullScreenSpinner />

  const items: any[] = expense.items || []
  const splits: any[] = expense.splits || []
  const payments: any[] = expense.payments || []
  const myMember = (group?.members || []).find((m: any) => m.userId === user?.id)
  const mySplit = splits.find(s => s.memberId === myMember?.id)
  const startEditing = () => router.push(editUrl(expense.id))

  const confirmDelete = () => Alert.alert(t('expense_flow.delete_q'), t('expenses.delete_confirm'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('common.delete'), style: 'destructive', onPress: () => deleteMutation.mutate() },
  ])
  const confirmDuplicate = () => Alert.alert(t('expense_flow.duplicate_q'), t('expenses.duplicate_confirm', { name: expense.description }), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('expense_flow.duplicate_btn'), onPress: () => duplicateMutation.mutate() },
  ])

  const pill = 'bg-surface2 px-3.5 min-h-[40px] rounded-full text-xs font-medium text-text2 shrink-0 hover:bg-surface3 transition-colors'

  return (
    <div className="min-h-screen pb-[max(env(safe-area-inset-bottom),40px)]">
      <div className="px-5 pt-[max(env(safe-area-inset-top),28px)] pb-4 sticky top-0 z-20 glass flex items-center gap-3">
        <button onClick={() => router.back()} className={pill}>{t('common.back')}</button>
        <h1 className="flex-1 min-w-0 truncate text-center text-base font-semibold text-text">{expense.description}</h1>
        <button onClick={startEditing} className={pill}>{t('common.edit')}</button>
      </div>

      <div className="px-5 py-4">
        {expense.isComplete === false && (
          <div className="bg-amber/5 border border-amber/20 rounded-2xl p-4 mb-3">
            <p className="text-sm font-semibold text-amber mb-1">{t('expense_flow.todo_title')}</p>
            <p className="text-[13px] text-text2 mb-3">{items.length > 0 ? t('expense_flow.todo_items') : t('expense_flow.todo_split')}</p>
            <button onClick={startEditing} className={pill}>
              {items.length > 0 ? t('expense_flow.assign_items') : t('expense_flow.choose_people')}
            </button>
          </div>
        )}

        {expense.receiptImageUrl && (
          <div className="mb-3">
            <button onClick={() => setShowPhoto(v => !v)} className="w-full bg-surface rounded-xl min-h-[44px] text-sm font-medium text-accent2 hover:bg-surface2 transition-colors">
              {showPhoto ? `🙈 ${t('expense_flow.hide_receipt')}` : `🧾 ${t('expense_flow.show_receipt')}`}
            </button>
            {showPhoto && <img src={expense.receiptImageUrl} alt={t('expense_flow.scanned_receipt')} className="w-full rounded-xl mt-2 object-contain max-h-[480px]" />}
          </div>
        )}

        <Card>
          <div className="flex justify-between gap-4 text-sm">
            <span className="text-text3">{t('expense_flow.date')}</span>
            <span className="text-text">{format(new Date(expense.createdAt), 'dd MMM yyyy', { locale: dateLocale })}</span>
          </div>
          <Divider />
          <div className="flex justify-between gap-4 text-sm">
            <span className="text-text3">{t('expenses.paid_by')}</span>
            <div className="space-y-1">
              {payments.map(p => (
                <div key={p.id} className="flex items-center gap-1.5">
                  <Avatar initials={p.member?.avatarInitials || '?'} color={p.member?.avatarColor || '#666'} size={22} />
                  <span className="text-text">{p.member?.displayName}</span>
                  {payments.length > 1 && <span className="text-[11px] font-mono text-text3">({fmt(p.amount)})</span>}
                </div>
              ))}
            </div>
          </div>
          <Divider />
          <div className="flex justify-between items-center gap-4 text-sm">
            <span className="text-text3">{t('expenses.total')}</span>
            <span className="font-mono text-xl text-text">{fmt(expense.totalAmount)}</span>
          </div>
          {mySplit && (
            <>
              <Divider />
              <div className="flex justify-between items-center gap-4 text-sm">
                <span className="text-text3">{t('expenses.my_share')}</span>
                <span className="font-mono text-base text-accent2">{fmt(mySplit.amount)}{mySplit.settled ? `  ${t('expenses.settled')}` : ''}</span>
              </div>
            </>
          )}
        </Card>

        <SectionLabel label={t('expenses.note')} />
        <Card>
          {editingNote ? (
            <>
              <textarea autoFocus rows={4} value={noteText} onChange={e => setNoteText(e.target.value)}
                placeholder={t('expense_flow.note_ph')} aria-label={t('expenses.note')}
                className="w-full bg-surface2 rounded-xl p-3 text-sm text-text placeholder-text3 outline-none resize-none" />
              <div className="flex justify-end gap-2 mt-2">
                <button onClick={() => setEditingNote(false)} className={pill}>{t('common.cancel')}</button>
                <button onClick={() => noteMutation.mutate(noteText)} disabled={noteMutation.isPending}
                  className="bg-primary text-onPrimary px-4 min-h-[40px] rounded-full text-xs font-semibold hover:bg-white transition-colors">
                  {noteMutation.isPending ? '…' : t('expense_flow.save_short')}
                </button>
              </div>
            </>
          ) : (
            <button onClick={() => setEditingNote(true)} className={`w-full text-left text-sm whitespace-pre-line ${expense.note ? 'text-text' : 'text-text3'}`}>
              {expense.note || t('expenses.note_placeholder')}
            </button>
          )}
        </Card>

        {items.length > 0 && (
          <>
            <SectionLabel label={t('expenses.items')} />
            <Card>
              {items.map((item, i) => (
                <Fragment key={item.id}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm text-text truncate">{item.name}</p>
                      {item.assignedTo?.length > 0 && (
                        <p className="text-[11px] text-text3">{item.assignedTo.map((a: any) => a.member?.displayName).join(', ')}</p>
                      )}
                    </div>
                    <span className="font-mono text-sm text-text shrink-0">{fmt(item.price)}</span>
                  </div>
                  {i < items.length - 1 && <Divider />}
                </Fragment>
              ))}
            </Card>
          </>
        )}

        <SectionLabel label={t('expenses.distribution')} />
        <Card>
          {splits.map((split, i) => (
            <Fragment key={split.id}>
              <div className="flex items-center gap-3">
                <Avatar initials={split.member?.avatarInitials || '?'} color={split.member?.avatarColor || '#666'} size={28} />
                <span className="flex-1 min-w-0 truncate text-sm text-text">{split.member?.displayName}</span>
                <span className="text-right">
                  <span className={`block font-mono text-sm ${split.settled ? 'text-green' : 'text-text'}`}>{fmt(split.amount)}</span>
                  {split.settled && <span className="block text-[11px] text-green">{t('expenses.settled')}</span>}
                </span>
              </div>
              {i < splits.length - 1 && <Divider />}
            </Fragment>
          ))}
        </Card>

        <div className="space-y-2 mt-3">
          <Button label={t('expenses.duplicate')} variant="ghost" onClick={confirmDuplicate} loading={duplicateMutation.isPending} />
          <Button label={t('expense_flow.delete_btn')} variant="danger" onClick={confirmDelete} loading={deleteMutation.isPending} />
        </div>
      </div>
    </div>
  )
}
