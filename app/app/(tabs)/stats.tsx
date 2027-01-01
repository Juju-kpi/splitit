// app/app/(tabs)/stats.tsx
// Ajouts vs original :
//   - Section "Mes dépenses perso" : top mois, dépense moyenne, plus grand payeur
//   - Section "Par groupe" enrichie : dépenses incomplètes, taux de complétion
//   - Section "Activité" : timeline des 5 dernières dépenses tous groupes
//   - Section "Qui me doit / à qui je dois" : vue globale consolidée

import React, { useMemo } from 'react';
import { useQuery, useQueries } from '@tanstack/react-query';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { groupsApi, ocrApi } from '../../src/services/api';
import { useAuthStore } from '../../src/store/authStore';
import { Card, GlassCard, SectionLabel, ScreenHeader } from '../../src/components/ui';
import { colors, spacing, radius, fonts, money } from '../../src/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFormatMoney, useCurrency, useT } from '../../src/store/langStore';

function MiniBar({ value, max, color = colors.accent }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.min(value / max, 1) : 0;
  return (
    <View style={styles.barTrack}>
      <View style={[styles.barFill, { width: `${pct * 100}%` as any, backgroundColor: color }]} />
    </View>
  );
}

function StatBox({ value, label, color = colors.accent2, sub }: {
  value: string | number; label: string; color?: string; sub?: string;
}) {
  return (
    <View style={styles.statBox}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      {sub && <Text style={styles.statSub}>{sub}</Text>}
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function isExpenseIncomplete(exp: any): boolean {
  if (typeof exp.isComplete === 'boolean') return !exp.isComplete;
  const items: any[] = exp.items || [];
  if (items.length > 0 && items.some((i: any) => !i.assignedTo || i.assignedTo.length === 0)) return true;
  const splits: any[] = exp.splits || [];
  const splitTotal = splits.reduce((s: number, sp: any) => s + sp.amount, 0);
  if (splits.length > 0 && Math.abs(splitTotal - exp.totalAmount) > 0.02) return true;
  return false;
}

export default function StatsScreen() {
  const router = useRouter();
  const user = useAuthStore(s => s.user);
  const insets = useSafeAreaInsets();
  const fmt = useFormatMoney();
  const cur = useCurrency();
  const t = useT();

  const { data: groups, isLoading, refetch } = useQuery({ queryKey: ['groups'], queryFn: groupsApi.list });
  const groupIds: string[] = (groups || []).map((g: any) => g.id);
  const groupQueries = useQueries({
    queries: groupIds.map(id => ({
      queryKey: ['group', id],
      queryFn: () => groupsApi.get(id),
      enabled: groupIds.length > 0,
      staleTime: 60_000,
    })),
  });
  const { data: ocrStats } = useQuery({ queryKey: ['ocrStats'], queryFn: ocrApi.getStats, staleTime: 60_000 });

  const totalGroups = (groups || []).length;
  const totalExpenses = (groups || []).reduce((s: number, g: any) => s + (g.expenseCount || 0), 0);

  const groupStats = (groups || []).map((g: any, i: number) => {
    const full = groupQueries[i]?.data;
    if (!full) return { group: g, myShare: null, total: null, memberCount: g.members?.length || 0, paid: null, incomplete: 0, completionRate: null };
    const myMember = full.members?.find((m: any) => m.userId === user?.id);
    const myShare = full.expenses?.reduce((s: number, exp: any) => {
      const split = exp.splits?.find((sp: any) => sp.memberId === myMember?.id);
      return s + (split?.amount || 0);
    }, 0) ?? 0;
    const myPaid = full.expenses?.reduce((s: number, exp: any) => {
      if (exp.payments && exp.payments.length > 0) {
        const myPayment = exp.payments.find((p: any) => p.memberId === myMember?.id);
        return s + (myPayment?.amount || 0);
      }
      return s + (exp.paidByMemberId === myMember?.id ? exp.totalAmount : 0);
    }, 0) ?? 0;
    const total = full.expenses?.reduce((s: number, exp: any) => s + exp.totalAmount, 0) ?? 0;
    const memberCount = full.members?.length || 0;
    // Position reelle, calculee par le serveur : elle tient compte des
    // remboursements. `myPaid - myShare` restait fige sur l'etat d'avant
    // remboursement — d'ou un grand chiffre en desaccord avec les soldes
    // affiches juste en dessous. Le repli ne sert qu'aux reponses d'un
    // backend anterieur a ce champ.
    const myBalance = full.netByMember?.[myMember?.id] ?? (myPaid - myShare);
    const incompleteExps = (full.expenses || []).filter(isExpenseIncomplete);
    const incomplete = incompleteExps.length;
    const expCount = full.expenses?.length || 0;
    const completionRate = expCount > 0 ? ((expCount - incomplete) / expCount) * 100 : 100;
    return { group: g, myShare, myPaid, myBalance, total, memberCount, full, incomplete, completionRate };
  });

  const myTotalShare = groupStats.reduce((s, gs) => s + (gs.myShare || 0), 0);
  const myTotalPaid = groupStats.reduce((s, gs) => s + (gs.myPaid || 0), 0);
  // Somme des positions reelles : ce qu'on te doit encore, moins ce que tu
  // dois encore, une fois les remboursements deduits.
  const netBalance = groupStats.reduce((s, gs) => s + (gs.myBalance || 0), 0);

  // ── Toutes les dépenses, chronologiques ──────────────────────────────
  const allExpenses = useMemo(() => {
    const exps: any[] = [];
    groupStats.forEach(gs => {
      if (!gs.full) return;
      (gs.full.expenses || []).forEach((exp: any) => {
        exps.push({ ...exp, groupName: gs.group.name, groupEmoji: gs.group.emoji, groupId: gs.group.id });
      });
    });
    return exps.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [groupStats]);

  // ── Dépenses du mois en cours ────────────────────────────────────────
  const now = new Date();
  const thisMonthExps = allExpenses.filter(exp => {
    const d = new Date(exp.createdAt);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });
  const thisMonthTotal = thisMonthExps.reduce((s, exp) => {
    const myMemberInGroup = groupStats.find(gs => gs.group.id === exp.groupId)?.full?.members?.find((m: any) => m.userId === user?.id);
    const mySplit = exp.splits?.find((sp: any) => sp.memberId === myMemberInGroup?.id);
    return s + (mySplit?.amount || 0);
  }, 0);

  // ── Dépense moyenne ──────────────────────────────────────────────────
  const avgExpense = allExpenses.length > 0
    ? allExpenses.reduce((s, e) => s + e.totalAmount, 0) / allExpenses.length
    : 0;

  // ── Membre qui a le plus payé dans mes groupes ───────────────────────
  const topPayerMap: Record<string, { name: string; total: number }> = {};
  groupStats.forEach(gs => {
    if (!gs.full) return;
    (gs.full.expenses || []).forEach((exp: any) => {
      (exp.payments || []).forEach((p: any) => {
        const name = p.member?.displayName || '?';
        if (!topPayerMap[name]) topPayerMap[name] = { name, total: 0 };
        topPayerMap[name].total += p.amount;
      });
    });
  });
  const topPayers = Object.values(topPayerMap).sort((a, b) => b.total - a.total).slice(0, 3);

  // ── Soldes globaux consolidés ────────────────────────────────────────
  const globalDebts: Record<string, { name: string; amount: number; type: 'owe' | 'owed' }> = {};
  groupStats.forEach(gs => {
    if (!gs.full) return;
    const myMember = gs.full.members?.find((m: any) => m.userId === user?.id);
    if (!myMember) return;
    (gs.full.balances || []).forEach((b: any) => {
      if (b.fromMemberId === myMember.id) {
        const key = `owe_${b.toMember?.displayName}`;
        if (!globalDebts[key]) globalDebts[key] = { name: b.toMember?.displayName, amount: 0, type: 'owe' };
        globalDebts[key].amount += b.amount;
      } else if (b.toMemberId === myMember.id) {
        const key = `owed_${b.fromMember?.displayName}`;
        if (!globalDebts[key]) globalDebts[key] = { name: b.fromMember?.displayName, amount: 0, type: 'owed' };
        globalDebts[key].amount += b.amount;
      }
    });
  });
  const oweList = Object.values(globalDebts).filter(d => d.type === 'owe').sort((a, b) => b.amount - a.amount);
  const owedList = Object.values(globalDebts).filter(d => d.type === 'owed').sort((a, b) => b.amount - a.amount);

  const totalIncomplete = groupStats.reduce((s, gs) => s + (gs.incomplete || 0), 0);

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('stats.title')} subtitle={t('stats.subtitle')} />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: 100 + insets.bottom }]}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={() => { refetch(); }} tintColor={colors.accent} />}
      >
        {/* Le chiffre qui compte, en premier */}
        {(myTotalPaid > 0 || Math.abs(netBalance) > 0.01) && (
          <View style={styles.heroCard}>
            <Text style={styles.heroLabel}>
              {Math.abs(netBalance) < 0.01
                ? t('stats.net_balance')
                : netBalance > 0 ? t('stats.owed_you_money') : t('stats.you_owe_money')}
            </Text>
            <Text style={[styles.heroAmount, {
              color: Math.abs(netBalance) < 0.01 ? colors.text
                : netBalance > 0 ? colors.green : colors.amber,
            }]}>
              {netBalance > 0 ? '+' : ''}{fmt(netBalance)}
            </Text>
            <View style={styles.heroSplit}>
              <View style={styles.heroSplitItem}>
                <Text style={styles.heroSplitLabel}>{t('stats.total_expenses')}</Text>
                <Text style={styles.heroSplitValue}>{totalExpenses}</Text>
              </View>
              <View style={styles.heroSplitDivider} />
              <View style={styles.heroSplitItem}>
                <Text style={styles.heroSplitLabel}>{t('stats.my_share')}</Text>
                <Text style={styles.heroSplitValue}>{fmt(myTotalShare)}</Text>
              </View>
              <View style={styles.heroSplitDivider} />
              <View style={styles.heroSplitItem}>
                <Text style={styles.heroSplitLabel}>{t('stats.total_groups')}</Text>
                <Text style={styles.heroSplitValue}>{totalGroups}</Text>
              </View>
            </View>
          </View>
        )}

        {/* Global summary */}
        <SectionLabel label={t('stats.global_summary')} />
        <Card>
          <View style={styles.statRow}>
            <StatBox value={totalGroups} label={t('stats.total_groups')} color={colors.accent2} />
            <View style={styles.statDivider} />
            <StatBox value={totalExpenses} label={t('stats.total_expenses')} color={colors.green} />
            <View style={styles.statDivider} />
            <StatBox value={`${myTotalShare.toFixed(0)}`} label={t('stats.my_share')} sub={cur} color={colors.amber} />
          </View>
          {myTotalPaid > 0 && (
            <>
              <View style={styles.globalSeparator} />
              <View style={styles.statRow}>
                <StatBox value={`${myTotalPaid.toFixed(0)}`} label={t('stats.i_advanced')} sub={cur} color={colors.text2} />
                <View style={styles.statDivider} />
                <StatBox
                  value={`${netBalance.toFixed(0)}`}
                  label={netBalance >= 0 ? t('stats.owed_to_me') : t('stats.i_owe')}
                  sub={cur}
                  color={netBalance >= 0 ? colors.green : colors.red}
                />
                <View style={styles.statDivider} />
                <StatBox value={ocrStats?.totalReceipts ?? 0} label={t('stats.ocr_receipts')} color={colors.text2} />
              </View>
            </>
          )}
          {totalIncomplete > 0 && (
            <View style={styles.incompleteAlert}>
              <Text style={styles.incompleteAlertText}>
                {t(totalIncomplete > 1 ? 'stats.incomplete_alert_other' : 'stats.incomplete_alert_one', { n: totalIncomplete })}
              </Text>
            </View>
          )}
        </Card>

        {/* Ce mois-ci */}
        {allExpenses.length > 0 && (
          <>
            <SectionLabel label={t('stats.this_month')} />
            <Card>
              <View style={styles.statRow}>
                <StatBox
                  value={thisMonthExps.length}
                  label={t('stats.total_expenses')}
                  color={colors.accent2}
                />
                <View style={styles.statDivider} />
                <StatBox
                  value={thisMonthTotal.toFixed(0)}
                  label={`${t('stats.my_share_short')} ${cur}`}
                  sub={cur}
                  color={colors.amber}
                />
                <View style={styles.statDivider} />
                <StatBox
                  value={avgExpense.toFixed(0)}
                  label={t('stats.avg_expense')}
                  sub={cur}
                  color={colors.text2}
                />
              </View>
            </Card>
          </>
        )}

        {/* Soldes globaux */}
        {(oweList.length > 0 || owedList.length > 0) && (
          <>
            <SectionLabel label={t('stats.balances')} />
            <Card>
              {owedList.length > 0 && (
                <>
                  <Text style={styles.debtHeader}>✓ {t('stats.owed_to_me')}</Text>
                  {owedList.map((d, i) => (
                    <View key={i} style={styles.debtRow}>
                      <Text style={styles.debtName}>{d.name}</Text>
                      <Text style={[styles.debtAmt, { color: colors.green }]}>+{fmt(d.amount)}</Text>
                    </View>
                  ))}
                </>
              )}
              {owedList.length > 0 && oweList.length > 0 && <View style={styles.debtSeparator} />}
              {oweList.length > 0 && (
                <>
                  <Text style={styles.debtHeader}>⚡ {t('stats.i_owe')}</Text>
                  {oweList.map((d, i) => (
                    <View key={i} style={styles.debtRow}>
                      <Text style={styles.debtName}>{d.name}</Text>
                      <Text style={[styles.debtAmt, { color: colors.red }]}>−{fmt(d.amount)}</Text>
                    </View>
                  ))}
                </>
              )}
            </Card>
          </>
        )}

        {/* Top payeurs */}
        {topPayers.length > 0 && (
          <>
            <SectionLabel label={t('stats.top_payers_all')} />
            <Card>
              {topPayers.map((p, i) => (
                <View key={i} style={styles.topPayerRow}>
                  <Text style={styles.topPayerRank}>{['🥇', '🥈', '🥉'][i]}</Text>
                  <Text style={styles.topPayerName}>{p.name}</Text>
                  <Text style={styles.topPayerAmt}>{fmt(p.total)}</Text>
                </View>
              ))}
              <MiniBar value={topPayers[0]?.total || 0} max={topPayers[0]?.total || 1} color={colors.amber} />
            </Card>
          </>
        )}

        {/* Activité récente */}
        {allExpenses.length > 0 && (
          <>
            <SectionLabel label={t('stats.recent')} />
            <Card style={{ padding: 0, overflow: 'hidden' }}>
              {allExpenses.slice(0, 6).map((exp, i) => (
                <TouchableOpacity
                  key={exp.id}
                  style={[styles.activityRow, i > 0 && styles.activityRowBorder]}
                  onPress={() => router.push(`/group/${exp.groupId}`)}
                  activeOpacity={0.7}
                >
                  <View style={styles.activityIcon}>
                    <Text style={{ fontFamily: fonts.regular, fontSize: 16 }}>
                      {isExpenseIncomplete(exp) ? '⏳' : exp.receiptImageUrl ? '🧾' : '✏️'}
                    </Text>
                  </View>
                  <View style={styles.activityInfo}>
                    <Text style={styles.activityDesc} numberOfLines={1}>{exp.description}</Text>
                    <Text style={styles.activityGroup}>{exp.groupEmoji} {exp.groupName}</Text>
                  </View>
                  <Text style={styles.activityAmt}>{fmt(exp.totalAmount)}</Text>
                </TouchableOpacity>
              ))}
            </Card>
          </>
        )}

        {/* Per-group breakdown */}
        {totalGroups > 0 && (
          <>
            <SectionLabel label={t('stats.per_group')} />
            {groupStats.map(({ group: g, myShare, myPaid, myBalance, total, memberCount, incomplete, completionRate }) => (
              <TouchableOpacity key={g.id} activeOpacity={0.78} onPress={() => router.push(`/group/${g.id}`)}>
                <View style={styles.groupCard}>
                  <View style={styles.groupCardInner}>
                    {/* Ta position dans ce groupe, en tete : c'est ce qu'on
                        vient chercher en ouvrant l'ecran. */}
                    <View style={styles.groupHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.groupName}>{g.emoji} {g.name}</Text>
                        <Text style={styles.groupMeta}>
                          {t('stats.members_count', { n: memberCount })} · {t('stats.expenses_count', { n: g.expenseCount })}
                        </Text>
                      </View>
                      {myBalance !== null && myBalance !== undefined && (
                        <Text style={[styles.groupNet, {
                          color: Math.abs(myBalance) < 0.01 ? colors.text3
                            : myBalance > 0 ? colors.green : colors.amber,
                        }]}>
                          {myBalance > 0 ? '+' : ''}{fmt(myBalance)}
                        </Text>
                      )}
                    </View>
                    <View style={styles.groupStatRow}>
                      <View style={styles.groupStat}>
                        <Text style={[styles.groupStatNum, { color: colors.text2 }]}>
                          {total !== null ? `${total.toFixed(0)}` : '—'}
                        </Text>
                        <Text style={styles.groupStatLabel}>{t('stats.total_cur', { cur })}</Text>
                      </View>
                      <View style={styles.groupStatDivider} />
                      <View style={styles.groupStat}>
                        <Text style={[styles.groupStatNum, { color: colors.accent2 }]}>
                          {myShare !== null ? `${myShare.toFixed(0)}` : '—'}
                        </Text>
                        <Text style={styles.groupStatLabel}>{t('stats.my_share_cur', { cur })}</Text>
                      </View>
                    </View>

                    {total !== null && total > 0 && myShare !== null && (
                      <View style={{ marginTop: 10 }}>
                        <MiniBar value={myShare} max={total} color={colors.accent} />
                        <Text style={styles.barLabel}>
                          {t('stats.my_share_pct', { pct: ((myShare / total) * 100).toFixed(0) })}
                        </Text>
                      </View>
                    )}

                    {/* Taux de complétion des dépenses */}
                    {g.expenseCount > 0 && (
                      <View style={{ marginTop: 8 }}>
                        <MiniBar
                          value={completionRate ?? 100}
                          max={100}
                          color={completionRate === 100 ? colors.green : colors.amber}
                        />
                        <Text style={styles.barLabel}>
                          {completionRate === 100
                            ? t('stats.all_complete')
                            : t('stats.pct_complete', { pct: (completionRate ?? 0).toFixed(0), n: incomplete })}
                        </Text>
                      </View>
                    )}

                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </>
        )}

        {/* OCR */}
        {ocrStats && (
          <>
            <SectionLabel label={t('stats.ocr_model_section')} />
            <Card>
              <View style={styles.ocrHeader}>
                <Text style={styles.ocrTitle}>🧠 {t('stats.ocr_training')}</Text>
                <Text style={styles.ocrVersion}>{ocrStats.modelVersion ?? 'v1.0'}</Text>
              </View>
              <View style={styles.statRow}>
                <StatBox value={ocrStats.totalCorrections ?? 0} label={t('settings.ocr_corrections')} />
                <View style={styles.statDivider} />
                <StatBox value={ocrStats.totalReceipts ?? 0} label={t('stats.receipts')} color={colors.green} />
                <View style={styles.statDivider} />
                <StatBox value={`${Math.round((ocrStats.progressToNextRun ?? 0) * 100)}%`} label={t('stats.next_run')} color={colors.amber} />
              </View>
              <MiniBar value={ocrStats.progressToNextRun ?? 0} max={1} color={colors.amber} />
              <Text style={styles.barLabel}>{t('stats.before_next_100', { n: ocrStats.untrainedCount ?? 0 })}</Text>
            </Card>
          </>
        )}

        {totalGroups === 0 && !isLoading && (
          <View style={styles.empty}>
            <Text style={styles.emptyEmoji}>📊</Text>
            <Text style={styles.emptyTitle}>{t('stats.no_data')}</Text>
            <Text style={styles.emptyText}>{t('stats.no_data_sub')}</Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: spacing.xl },

  heroCard: {
    marginTop: 16, marginBottom: 12,
    backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.xxl,
  },
  heroLabel: { fontFamily: fonts.medium, fontSize: 13, color: colors.text3 },
  heroAmount: { ...money.hero, marginTop: 6 },
  heroSplit: { flexDirection: 'row', alignItems: 'center', marginTop: 22, gap: 20 },
  heroSplitItem: { flex: 1 },
  heroSplitDivider: { width: 1, height: 30, backgroundColor: 'rgba(255,255,255,0.06)' },
  heroSplitLabel: { fontFamily: fonts.regular, fontSize: 12, color: colors.text3 },
  heroSplitValue: { ...money.row, color: colors.text, marginTop: 4 },

  statRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingVertical: 8 },
  statBox: { alignItems: 'center', flex: 1 },
  statValue: { fontSize: 26, fontWeight: '300', fontFamily: fonts.mono },
  statSub: { fontFamily: fonts.regular, fontSize: 10, color: colors.text3, marginTop: -2 },
  statLabel: { fontFamily: fonts.semibold, fontSize: 10, color: colors.text3, marginTop: 4, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8, textAlign: 'center' },
  statDivider: { width: 0.5, height: 44, backgroundColor: colors.glassBorder },
  globalSeparator: { height: 0.5, backgroundColor: colors.glassBorder, marginVertical: 8 },

  // Incomplete alert
  incompleteAlert: { marginTop: 12, backgroundColor: 'rgba(232,163,61,0.08)', borderRadius: radius.sm, padding: 10, borderWidth: 1, borderColor: 'rgba(232,163,61,0.2)' },
  incompleteAlertText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.amber, fontWeight: '600', textAlign: 'center' },

  // Debts
  debtHeader: { fontFamily: fonts.semibold, fontSize: 12, fontWeight: '700', color: colors.text3, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 10 },
  debtRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, borderBottomWidth: 0.5, borderBottomColor: colors.glassBorder },
  debtName: { fontFamily: fonts.regular, fontSize: 14, color: colors.text },
  debtAmt: { fontSize: 14, fontFamily: fonts.mono, fontWeight: '600' },
  debtSeparator: { height: 0.5, backgroundColor: colors.glassBorder, marginVertical: 12 },

  // Top payers
  topPayerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 0.5, borderBottomColor: colors.glassBorder },
  topPayerRank: { fontFamily: fonts.regular, fontSize: 20 },
  topPayerName: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.text, fontWeight: '500' },
  topPayerAmt: { fontSize: 14, fontFamily: fonts.mono, color: colors.amber, fontWeight: '500' },

  // Activity feed
  activityRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.lg, paddingVertical: 12 },
  activityRowBorder: { borderTopWidth: 0.5, borderTopColor: colors.glassBorder },
  activityIcon: { width: 34, height: 34, borderRadius: 8, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  activityInfo: { flex: 1 },
  activityDesc: { fontFamily: fonts.medium, fontSize: 13, fontWeight: '500', color: colors.text },
  activityGroup: { fontFamily: fonts.regular, fontSize: 11, color: colors.text3, marginTop: 2 },
  activityAmt: { fontSize: 13, fontFamily: fonts.mono, color: colors.text2 },

  groupCard: {
    flexDirection: 'row', marginBottom: 10, borderRadius: radius.lg, overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  groupCardInner: { flex: 1, padding: spacing.xl },
  groupHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 14 },
  groupName: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text, letterSpacing: -0.2 },
  groupMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.text3, marginTop: 3 },
  groupNet: { ...money.large },
  groupStatRow: { flexDirection: 'row', alignItems: 'center' },
  groupStat: { flex: 1, alignItems: 'center' },
  groupStatNum: { fontSize: 16, fontWeight: '500', fontFamily: fonts.mono, color: colors.text },
  groupStatLabel: { fontFamily: fonts.regular, fontSize: 10, color: colors.text3, marginTop: 2, textAlign: 'center' },
  groupStatDivider: { width: 0.5, height: 32, backgroundColor: colors.glassBorder },


  barTrack: { height: 4, backgroundColor: colors.surface2, borderRadius: 2, overflow: 'hidden', marginTop: 8 },
  barFill: { height: '100%', borderRadius: 2 },
  barLabel: { fontFamily: fonts.regular, fontSize: 10, color: colors.text3, marginTop: 5 },

  ocrHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  ocrTitle: { fontFamily: fonts.semibold, fontSize: 14, fontWeight: '600', color: colors.text },
  ocrVersion: { fontSize: 12, color: colors.accent2, fontFamily: fonts.mono },

  empty: { alignItems: 'center', paddingTop: 80 },
  emptyEmoji: { fontFamily: fonts.regular, fontSize: 48, marginBottom: 16 },
  emptyTitle: { fontFamily: fonts.semibold, fontSize: 18, fontWeight: '700', color: colors.text, marginBottom: 8 },
  emptyText: { fontFamily: fonts.regular, fontSize: 13, color: colors.text3, textAlign: 'center', maxWidth: 260, lineHeight: 20 },
});
