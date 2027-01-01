// app/src/screens/groups/GroupsListScreen.tsx
import React, { useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, TouchableOpacity, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { groupsApi } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { AvatarRow, Pill, SectionLabel, Card, ScreenHeader, ActionPill } from '../../components/ui';
import { colors, spacing, radius, shadows, fonts } from '../../theme';
import { formatDistanceToNow } from 'date-fns';
import { dateLocaleFor } from '../../i18n/dateLocale';
import { Group } from '../../../../shared/types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT, useLangStore } from '../../store/langStore';

export default function GroupsListScreen() {
  const router = useRouter();
  const user = useAuthStore(s => s.user);
  const insets = useSafeAreaInsets();
  const t = useT();
  const dateLocale = dateLocaleFor(useLangStore(s => s.locale));

  const { data: groups, isLoading, refetch } = useQuery({
    queryKey: ['groups'],
    queryFn: groupsApi.list,
  });

  const renderGroup = useCallback(({ item }: { item: Group & { expenseCount: number } }) => (
    <TouchableOpacity activeOpacity={0.72} onPress={() => router.push(`/group/${item.id}`)}>
      <View style={styles.groupCard}>
        {/* Left accent bar */}
        <View style={styles.accentBar} />
        {/* Glass inner */}
        <View style={styles.groupCardInner}>
          <View style={styles.groupCardTop}>
            <Text style={styles.groupName}>{item.emoji} {item.name}</Text>
            <Pill
              label={t(item.expenseCount !== 1 ? 'groups.expense_count_other' : 'groups.expense_count_one', { n: item.expenseCount })}
              variant={item.expenseCount > 5 ? 'green' : 'accent'}
            />
          </View>
          <AvatarRow members={item.members} />
          <View style={styles.groupCardFooter}>
            <Text style={styles.groupDate}>
              {formatDistanceToNow(new Date(item.createdAt), { addSuffix: true, locale: dateLocale })}
            </Text>
            <Text style={styles.groupArrow}>›</Text>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  ), [router, t, dateLocale]);

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="Scan2Split"
        subtitle={user?.username ? t('home.greeting', { name: user.username }) : ' '}
        rightContent={
          <>
            <ActionPill label={t('common.join')} icon="🔗" onPress={() => router.push('/group/join')} />
            <ActionPill label={t('common.new')} primary onPress={() => router.push('/group/new')} />
          </>
        }
      />

      <FlatList
        data={groups || []}
        keyExtractor={g => g.id}
        renderItem={renderGroup}
        contentContainerStyle={[styles.list, { paddingBottom: 100 + insets.bottom }]}
        refreshControl={
          <RefreshControl refreshing={isLoading} onRefresh={() => { refetch(); }} tintColor={colors.accent} />
        }
        ListHeaderComponent={<SectionLabel label={t('groups.active')} />}
        ListEmptyComponent={
          !isLoading ? (
            <View style={styles.empty}>
              <View style={styles.emptyIconWrap}>
                <Text style={styles.emptyEmoji}>💸</Text>
              </View>
              <Text style={styles.emptyTitle}>{t('groups.no_groups')}</Text>
              <Text style={styles.emptySubtitle}>{t('groups.no_groups_sub')}</Text>
              <View style={styles.emptyActions}>
                <TouchableOpacity style={styles.emptyBtn} onPress={() => router.push('/group/new')} activeOpacity={0.8}>
                  <Text style={styles.emptyBtnText}>✦ {t('groups.create')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.emptyBtnGhost} onPress={() => router.push('/group/join')} activeOpacity={0.8}>
                  <Text style={styles.emptyBtnGhostText}>{t('groups.join_with_code')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: spacing.xl },

  // Group card
  groupCard: {
    flexDirection: 'row',
    marginBottom: 10,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    ...shadows.card,
  },
  accentBar: {
    width: 3,
    backgroundColor: colors.primary,
    opacity: 0.7,
  },
  groupCardInner: { flex: 1, padding: spacing.lg },
  groupCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  groupName: { fontFamily: fonts.semibold, fontSize: 16, fontWeight: '600', color: colors.text, flex: 1, marginRight: 8 },
  groupCardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  groupDate: { fontFamily: fonts.regular, fontSize: 11, color: colors.text3 },
  groupArrow: { fontFamily: fonts.regular, fontSize: 20, color: colors.text3, fontWeight: '200' },

  // Empty state
  empty: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 20 },
  emptyIconWrap: {
    width: 80, height: 80, borderRadius: 24,
    backgroundColor: colors.accentBg,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 20,
  },
  emptyEmoji: { fontFamily: fonts.regular, fontSize: 36 },
  emptyTitle: { fontFamily: fonts.semibold, fontSize: 20, fontWeight: '700', color: colors.text, marginBottom: 8, letterSpacing: -0.3 },
  emptySubtitle: { fontFamily: fonts.regular, fontSize: 13, color: colors.text3, textAlign: 'center', lineHeight: 19, marginBottom: 32 },
  emptyActions: { gap: 10, width: '100%' },
  emptyBtn: {
    backgroundColor: colors.primary, paddingVertical: 15,
    borderRadius: radius.md, alignItems: 'center', minHeight: 52, ...shadows.accent,
  },
  emptyBtnText: { color: colors.onPrimary, fontFamily: fonts.semibold, fontSize: 15, letterSpacing: 0.2 },
  emptyBtnGhost: {
    backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.glassBorder,
    paddingVertical: 15, borderRadius: radius.md, alignItems: 'center', minHeight: 52,
  },
  emptyBtnGhostText: { color: colors.text2, fontFamily: fonts.semibold, fontSize: 15, fontWeight: '600' },
});