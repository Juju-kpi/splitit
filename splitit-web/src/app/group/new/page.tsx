'use client'
// src/app/group/new/page.tsx — port de app/app/group/new.tsx
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { groupsApi } from '@/lib/api'
import { Alert } from '@/components/AlertHost'
import { Button, Card, Input } from '@/components/ui'
import { useT } from '@/store/langStore'

const EMOJIS = ['💰', '🍽️', '🏔️', '🏠', '✈️', '🎉', '🏖️', '🚗', '🎮', '🛒']

export default function NewGroupPage() {
  const router = useRouter()
  const qc = useQueryClient()
  const t = useT()
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState('💰')
  const [displayName, setDisplayName] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [tab, setTab] = useState<'create' | 'join'>('create')

  const openGroup = (groupId: string) => {
    qc.invalidateQueries({ queryKey: ['groups'] })
    router.replace(`/group/${groupId}`)
  }
  const createMutation = useMutation({
    mutationFn: () => groupsApi.create(name.trim(), emoji, displayName.trim()),
    onSuccess: (group: any) => openGroup(group.id),
    onError: (e: any) => Alert.alert(t('common.error'), e?.response?.data?.error || t('groups.create_error')),
  })
  const joinMutation = useMutation({
    mutationFn: () => groupsApi.join(joinCode.trim(), displayName.trim()),
    onSuccess: (data: any) => openGroup(data.group.id),
    onError: (e: any) => Alert.alert(t('common.error'), e?.response?.data?.error || t('groups.invalid_code_title')),
  })

  return (
    <div className="min-h-screen pb-[max(env(safe-area-inset-bottom),48px)]">
      <div className="px-5 pt-[max(env(safe-area-inset-top),28px)] pb-4 flex items-center">
        <button onClick={() => router.back()} aria-label={t('common.close')} className="w-10 h-10 rounded-full bg-surface2 text-text2 hover:bg-surface3 transition-colors">✕</button>
        <h1 className="flex-1 text-center text-base font-semibold text-text pr-10">{t('groups.new_title')}</h1>
      </div>

      <div className="px-5">
        <div className="flex bg-surface rounded-2xl p-1 mb-5">
          {(['create', 'join'] as const).map(key => (
            <button key={key} onClick={() => setTab(key)}
              className={`flex-1 min-h-[44px] rounded-xl text-sm font-semibold transition-colors ${tab === key ? 'bg-primary text-onPrimary' : 'text-text2'}`}>
              {key === 'create' ? t('groups.create_tab') : t('common.join')}
            </button>
          ))}
        </div>

        <Input label={t('groups.your_name_in_group')} placeholder={t('groups.your_name_ph')} value={displayName} onChange={setDisplayName} />

        {tab === 'create' ? (
          <Card>
            <Input label={t('groups.group_name')} placeholder={t('groups.group_name_ph')} value={name} onChange={setName} />
            <p className="text-[13px] font-medium text-text3 mb-2">{t('groups.emoji_label')}</p>
            <div className="flex flex-wrap gap-2 mb-5">
              {EMOJIS.map(e => (
                <button key={e} type="button" onClick={() => setEmoji(e)} aria-pressed={emoji === e}
                  className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl border ${emoji === e ? 'border-accent bg-accent/10' : 'border-transparent bg-surface2'}`}>
                  {e}
                </button>
              ))}
            </div>
            <Button label={`${t('groups.create_group_btn')} →`} onClick={() => createMutation.mutate()} loading={createMutation.isPending} />
          </Card>
        ) : (
          <Card>
            <Input label={t('groups.invite_code')} placeholder={t('groups.code_ph')} value={joinCode} onChange={setJoinCode} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            <Button label={`${t('common.join')} →`} onClick={() => joinMutation.mutate()} loading={joinMutation.isPending} />
          </Card>
        )}
      </div>
    </div>
  )
}
