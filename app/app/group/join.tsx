// app/app/group/join.tsx
// Changements vs original :
//   - Après avoir entré le code, on appelle GET /join-preview/:code
//     pour récupérer les membres sans compte du groupe
//   - Si des membres sans compte existent → on affiche la liste
//     "Es-tu l'un de ces membres ?" avec possibilité de se réclamer
//   - Si l'utilisateur se réclame d'un membre → on passe claimMemberId au join
//   - Si aucun membre sans compte ou si l'utilisateur choisit "Rejoindre avec mon nom"
//     → comportement original

import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, KeyboardAvoidingView,
  Platform, ScrollView, Alert,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { groupsApi } from '../../src/services/api';
import { Button, Input, Avatar, Card } from '../../src/components/ui';
import { colors, spacing, radius, fonts } from '../../src/theme';
import { useT } from '../../src/store/langStore';

type GuestMember = {
  id: string;
  displayName: string;
  avatarColor: string;
  avatarInitials: string;
};

type Step = 'code' | 'claim' | 'name';

export default function JoinGroupScreen() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const [inviteCode, setInviteCode] = useState(code || '');
  const [displayName, setDisplayName] = useState('');
  // On démarre toujours sur l'étape "code" : si un code arrive par lien
  // d'invitation il est prérempli et vérifié automatiquement (voir useEffect
  // plus bas). Sauter directement à "claim" affichait une liste vide.
  const [step, setStep] = useState<Step>('code');
  const [groupPreview, setGroupPreview] = useState<{ groupName: string; groupEmoji: string } | null>(null);
  const [guestMembers, setGuestMembers] = useState<GuestMember[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const router = useRouter();
  const qc = useQueryClient();
  const t = useT();
  const insets = useSafeAreaInsets();

  // Marges d'écran : jamais collé au bord (encoche / barre de gestes)
  const screenPad = {
    paddingTop: Math.max(insets.top, 20) + 8,
    paddingBottom: Math.max(insets.bottom, 16) + 24,
  };

  // Étape 1 : récupère le preview du groupe après saisie du code
  async function handleCodeSubmit() {
    if (!inviteCode.trim()) {
      Alert.alert(t('groups.code_missing_title'), t('groups.code_missing_msg'));
      return;
    }
    setLoadingPreview(true);
    try {
      const data = await groupsApi.joinPreview(inviteCode.trim());
      setGroupPreview({ groupName: data.groupName, groupEmoji: data.groupEmoji });
      setGuestMembers(data.guestMembers || []);
      // S'il y a des membres sans compte → étape claim
      // Sinon → aller directement à l'étape name
      setStep(data.guestMembers?.length > 0 ? 'claim' : 'name');
    } catch (e: any) {
      const msg = e?.response?.data?.error;
      if (msg === 'Invalid invite code') {
        Alert.alert(t('groups.invalid_code_title'), t('groups.invalid_code_msg'));
      } else {
        Alert.alert(t('common.error'), msg || t('groups.fetch_group_error'));
      }
    } finally {
      setLoadingPreview(false);
    }
  }

  // Code reçu par lien d'invitation → on vérifie tout de suite
  useEffect(() => {
    if (code) handleCodeSubmit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Étape finale : rejoindre
  const joinMutation = useMutation({
    mutationFn: () => groupsApi.join(
      inviteCode.trim(),
      selectedMemberId
        ? (guestMembers.find(m => m.id === selectedMemberId)?.displayName || displayName.trim())
        : displayName.trim(),
      selectedMemberId || undefined,
    ),
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ['groups'] });
      router.replace(`/group/${data.group.id}`);
    },
    onError: (e: any) => {
      const msg = e?.response?.data?.error;
      if (msg === 'Already a member') {
        Alert.alert(t('groups.already_member_title'), t('groups.already_member_msg'));
      } else if (msg === 'Invalid invite code') {
        Alert.alert(t('groups.invalid_code_title'), t('groups.invalid_code_msg'));
      } else {
        Alert.alert(t('common.error'), msg || t('groups.join_error'));
      }
    },
  });

  function handleJoin() {
    if (selectedMemberId) {
      // Claim mode — pas besoin de displayName
      joinMutation.mutate();
      return;
    }
    if (!displayName.trim()) {
      Alert.alert(t('groups.name_missing_title'), t('groups.name_missing_msg'));
      return;
    }
    joinMutation.mutate();
  }

  // ── STEP: code ──────────────────────────────────────────────────────────
  if (step === 'code') {
    return (
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.container, screenPad]} keyboardShouldPersistTaps="handled">
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Text style={styles.backText}>{t('common.back')}</Text>
          </TouchableOpacity>
          <View style={styles.titleBlock}>
            <Text style={styles.title}>{t('groups.join')}</Text>
            <Text style={styles.sub}>{t('groups.join_sub')}</Text>
          </View>
          <Input
            label={t('groups.invite_code')}
            placeholder={t('groups.code_ph')}
            value={inviteCode}
            onChangeText={setInviteCode}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Button
            label={`${t('common.continue')} →`}
            onPress={handleCodeSubmit}
            loading={loadingPreview}
            style={{ marginTop: 8 }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  // ── STEP: claim ─────────────────────────────────────────────────────────
  if (step === 'claim') {
    return (
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.container, screenPad]} keyboardShouldPersistTaps="handled">
          <TouchableOpacity onPress={() => setStep('code')} style={styles.backBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Text style={styles.backText}>{t('common.back')}</Text>
          </TouchableOpacity>

          {groupPreview && (
            <View style={styles.groupBadge}>
              <Text style={styles.groupBadgeEmoji}>{groupPreview.groupEmoji}</Text>
              <Text style={styles.groupBadgeName}>{groupPreview.groupName}</Text>
            </View>
          )}

          <Text style={styles.title}>{t('groups.claim_title')}</Text>
          <Text style={styles.sub}>{t('groups.claim_sub_long')}</Text>

          <View style={styles.memberList}>
            {guestMembers.map(m => (
              <TouchableOpacity
                key={m.id}
                style={[styles.memberRow, selectedMemberId === m.id && styles.memberRowSelected]}
                onPress={() => setSelectedMemberId(prev => prev === m.id ? null : m.id)}
                activeOpacity={0.75}
              >
                <Avatar initials={m.avatarInitials} color={m.avatarColor} size={38} />
                <Text style={[styles.memberName, selectedMemberId === m.id && { color: colors.accent2 }]}>
                  {m.displayName}
                </Text>
                <View style={[styles.radio, selectedMemberId === m.id && styles.radioSelected]}>
                  {selectedMemberId === m.id && <View style={styles.radioDot} />}
                </View>
              </TouchableOpacity>
            ))}
          </View>

          {selectedMemberId && (
            <View style={styles.claimNotice}>
              <Text style={styles.claimNoticeText}>{t('groups.claim_link_notice')}</Text>
            </View>
          )}

          <Button
            label={selectedMemberId ? t('groups.claim_confirm', { name: guestMembers.find(m => m.id === selectedMemberId)?.displayName }) : t('common.confirm')}
            onPress={() => { if (selectedMemberId) handleJoin(); }}
            loading={joinMutation.isPending}
            style={{ marginTop: 16 }}
            disabled={!selectedMemberId}
          />

          <TouchableOpacity
            style={styles.skipBtn}
            onPress={() => { setSelectedMemberId(null); setStep('name'); }}
          >
            <Text style={styles.skipText}>{t('groups.none_of_these')}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  // ── STEP: name ──────────────────────────────────────────────────────────
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[styles.container, screenPad]} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={() => setStep(guestMembers.length > 0 ? 'claim' : 'code')} style={styles.backBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Text style={styles.backText}>{t('common.back')}</Text>
        </TouchableOpacity>

        {groupPreview && (
          <View style={styles.groupBadge}>
            <Text style={styles.groupBadgeEmoji}>{groupPreview.groupEmoji}</Text>
            <Text style={styles.groupBadgeName}>{groupPreview.groupName}</Text>
          </View>
        )}

        <Text style={styles.title}>{t('groups.your_name_in_group')}</Text>
        <Text style={styles.sub}>{t('groups.name_step_sub')}</Text>

        <Input
          label={t('groups.first_name')}
          placeholder={t('groups.first_name_ph')}
          value={displayName}
          onChangeText={setDisplayName}
          autoCapitalize="words"
          autoFocus
        />

        <View style={styles.notice}>
          <Text style={styles.noticeText}>{t('groups.name_hint')}</Text>
        </View>

        <Button
          label={t('groups.join_group_btn')}
          onPress={handleJoin}
          loading={joinMutation.isPending}
          style={{ marginTop: 8 }}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  container: { flexGrow: 1, padding: spacing.xl, paddingTop: 16 },
  backBtn: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface2,
    borderWidth: 0.5, borderColor: colors.border,
    paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 20, marginBottom: 24,
  },
  backText: { color: colors.text2, fontFamily: fonts.medium, fontSize: 12, fontWeight: '500' },
  groupBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: colors.accentBg,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)',
    borderRadius: radius.md, padding: 12, marginBottom: 20,
  },
  groupBadgeEmoji: { fontFamily: fonts.regular, fontSize: 24 },
  groupBadgeName: { fontFamily: fonts.semibold, fontSize: 15, fontWeight: '600', color: colors.text },
  titleBlock: { marginBottom: 24 },
  title: { fontFamily: fonts.semibold, fontSize: 22, fontWeight: '700', color: colors.text, marginBottom: 8 },
  sub: { fontFamily: fonts.regular, fontSize: 13, color: colors.text3, lineHeight: 19 },
  memberList: { gap: 8, marginTop: 16, marginBottom: 8 },
  memberRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, padding: 14,
  },
  memberRowSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.accentBg,
  },
  memberName: { flex: 1, fontFamily: fonts.medium, fontSize: 15, fontWeight: '500', color: colors.text },
  radio: {
    width: 22, height: 22, borderRadius: 11,
    borderWidth: 2, borderColor: colors.border2,
    alignItems: 'center', justifyContent: 'center',
  },
  radioSelected: { borderColor: colors.accent },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  claimNotice: {
    backgroundColor: 'rgba(62,207,142,0.08)',
    borderWidth: 1, borderColor: 'rgba(62,207,142,0.2)',
    borderRadius: radius.sm, padding: 12, marginTop: 12,
  },
  claimNoticeText: { fontFamily: fonts.regular, fontSize: 12, color: colors.green, lineHeight: 18 },
  skipBtn: { alignItems: 'center', paddingVertical: 16 },
  skipText: { fontFamily: fonts.medium, fontSize: 13, color: colors.accent2, fontWeight: '500', textAlign: 'center' },
  notice: {
    backgroundColor: colors.accentBg,
    borderWidth: 0.5, borderColor: 'rgba(255,255,255,0.2)',
    borderRadius: 10, padding: 12, marginVertical: 8,
  },
  noticeText: { fontFamily: fonts.regular, fontSize: 12, color: colors.accent2, lineHeight: 18 },
});
