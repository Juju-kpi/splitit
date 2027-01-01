'use client'
// src/app/group/members/page.tsx
//
// Deux usages :
//   1. Ajouter des membres "placeholder" (sans compte) pour pouvoir répartir
//      les dépenses avant que les gens rejoignent le groupe.
//   2. Quitter le groupe (zone sensible en bas de page).
import { useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { groupsApi } from '@/lib/api'
import { Alert } from '@/components/AlertHost'
import { Avatar, Button, Card, FullScreenSpinner, Input, Notice, SectionLabel } from '@/components/ui'
import { useFormatMoney, useT } from '@/store/langStore'

function MembersInner() {
  const router = useRouter()
  const t = useT()
  const params = useSearchParams()
  const groupId = params.get('groupId') || ''
  const qc = useQueryClient()
  const fmt = useFormatMoney()
  const isIdentify = params.get('mode') === 'identify'
  const [name, setName] = useState('')
  const [leaving, setLeaving] = useState(false)
  const [renewing, setRenewing] = useState(false)
  const [adding, setAdding] = useState(false)

  const { data: group, isLoading } = useQuery({
    queryKey: ['group', groupId],
    queryFn: () => groupsApi.get(groupId),
    enabled: !!groupId,
  })

  const addMutation = useMutation({
    mutationFn: (displayName: string) => groupsApi.addMember(groupId, displayName),
    onSuccess: (_, displayName) => {
      qc.invalidateQueries({ queryKey: ['group', groupId] })
      qc.invalidateQueries({ queryKey: ['groups'] })
      setName(''); setAdding(false)
      if (!isIdentify) Alert.alert(t('groups.member_added_title'), t('groups.member_added_msg', { name: displayName }))
    },
    onError: (e: any) => Alert.alert(t('common.error'), e?.response?.data?.error || t('groups.add_member_error')),
  })

  function handleAdd() {
    if (!name.trim()) { Alert.alert(t('groups.name_missing_title')); return }
    addMutation.mutate(name.trim())
  }

  // ── Quitter le groupe ──────────────────────────────────────────────────
  // Le backend renvoie 409 UNSETTLED_BALANCE si un solde est encore ouvert :
  // on affiche alors le détail et on redemande confirmation avant de forcer.
  async function runLeave(force: boolean) {
    setLeaving(true)
    try {
      await groupsApi.leave(groupId, force)
      qc.invalidateQueries({ queryKey: ['groups'] })
      router.replace('/groups')
      qc.removeQueries({ queryKey: ['group', groupId] })
      Alert.alert(t('groups.left_title'), t('groups.left_msg'))
    } catch (e: any) {
      const res = e?.response?.data
      if (e?.response?.status === 409 && res?.error === 'UNSETTLED_BALANCE') {
        const lines: string[] = []
        if (res.data?.owes > 0) lines.push(t('groups.leave_unsettled_owes', { amount: fmt(res.data.owes) }))
        if (res.data?.owed > 0) lines.push(t('groups.leave_unsettled_owed', { amount: fmt(res.data.owed) }))
        lines.push(t('groups.leave_unsettled_confirm'))
        Alert.alert(t('groups.leave'), lines.join('\n'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('groups.leave'), style: 'destructive', onPress: () => runLeave(true) },
        ])
      } else {
        Alert.alert(t('common.error'), res?.error || t('groups.leave_error'))
      }
    } finally {
      setLeaving(false)
    }
  }

  function handleLeave() {
    Alert.alert(t('groups.leave'), t('groups.leave_confirm', { name: group?.name || '' }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('groups.leave'), style: 'destructive', onPress: () => runLeave(false) },
    ])
  }

  // ── Changer le code d'invitation ─────────────────────────────────────────
  async function runRenew() {
    setRenewing(true)
    try {
      await groupsApi.renewInviteCode(groupId)
      await qc.invalidateQueries({ queryKey: ['group', groupId] })
      Alert.alert(t('groups.renew_section'), t('groups.renew_done'))
    } catch {
      Alert.alert(t('common.error'), t('groups.renew_error'))
    } finally {
      setRenewing(false)
    }
  }

  function handleRenew() {
    Alert.alert(t('groups.renew_code'), t('groups.renew_confirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('groups.renew_code'), style: 'destructive', onPress: runRenew },
    ])
  }

  if (isLoading || !group) return <FullScreenSpinner />
  const members: any[] = group.members || []

  return (
    <div className="min-h-screen pb-[max(env(safe-area-inset-bottom),48px)]">
      <div className="px-5 pt-[max(env(safe-area-inset-top),28px)] pb-4 sticky top-0 z-20 glass flex items-center gap-3">
        <button onClick={() => router.back()} className="bg-surface2 px-3.5 min-h-[40px] rounded-full text-xs font-medium text-text2 hover:bg-surface3 transition-colors">
          {t('common.back')}
        </button>
        <h1 className="flex-1 truncate text-center text-base font-semibold text-text pr-16">
          {isIdentify ? t('groups.who_are_you') : t('groups.group_members')}
        </h1>
      </div>

      <div className="px-5 py-4">
        <Notice text={isIdentify ? t('groups.identify_notice') : t('groups.manage_notice')} />
        <SectionLabel label={isIdentify ? t('groups.existing_members') : t('groups.current_members', { n: members.length })} />
        <div className="space-y-2">
          {members.map(m => (
            <div key={m.id} onClick={isIdentify ? () => Alert.alert(t('groups.are_you', { name: m.displayName }), t('groups.linking_soon'), [{ text: t('common.ok') }]) : undefined}
              className={`bg-surface rounded-2xl p-3.5 flex items-center gap-3 ${isIdentify ? 'cursor-pointer hover:bg-surface2 transition-colors' : ''}`}>
              <Avatar initials={m.avatarInitials} color={m.avatarColor} size={36} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-text truncate">{m.displayName}</p>
                {m.userId
                  ? <p className="text-[11px] text-text3">{t('groups.account_linked')}</p>
                  : !isIdentify && <p className="text-[11px] text-amber">{t('groups.no_account_short')}</p>}
              </div>
              {isIdentify && <span className="text-text3">→</span>}
            </div>
          ))}
        </div>

        {isIdentify ? (
          <>
            <SectionLabel label={t('groups.name_not_in_list')} />
            <Card>
              <Input label={t('groups.your_first_name')} placeholder={t('groups.your_first_name_ph')} value={name} onChange={setName} autoCapitalize="words" />
              <Button label={`${t('groups.add_and_join')} →`} onClick={handleAdd} loading={addMutation.isPending} />
            </Card>
          </>
        ) : (
          <>
            <SectionLabel label={t('groups.add_member_section')} />
            {!adding ? (
              <button onClick={() => setAdding(true)} className="w-full min-h-[48px] mb-3 rounded-2xl border border-dashed border-border2 text-sm font-semibold text-accent2 hover:bg-surface transition-colors">
                {t('groups.add_person')}
              </button>
            ) : (
              <Card>
                <Input label={t('groups.first_name')} placeholder={t('groups.add_member_ph')} value={name} onChange={setName} autoCapitalize="words" autoFocus />
                <div className="flex gap-2">
                  <Button label={t('common.cancel')} variant="ghost" onClick={() => { setAdding(false); setName('') }} />
                  <Button label={`${t('groups.add')} →`} onClick={handleAdd} loading={addMutation.isPending} />
                </div>
              </Card>
            )}
            <Notice variant="amber" text={t('groups.invite_notice')} />
            <SectionLabel label={t('groups.renew_section')} />
            <p className="text-xs text-text3 mb-3 leading-relaxed">{t('groups.renew_hint')}</p>
            <Button label={t('groups.renew_code')} variant="ghost" onClick={handleRenew} loading={renewing} />
            <SectionLabel label={t('groups.leave_section')} />
            <p className="text-xs text-text3 mb-3 leading-relaxed">{t('groups.leave_hint')}</p>
            <Button label={t('groups.leave')} variant="danger" onClick={handleLeave} loading={leaving} />
          </>
        )}
      </div>
    </div>
  )
}

export default function MembersPage() {
  return <Suspense><MembersInner /></Suspense>
}
