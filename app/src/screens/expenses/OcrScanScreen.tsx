// app/src/screens/expenses/OcrScanScreen.tsx
// Full OCR flow: pick image → upload → parse → review & correct items → assign to members

import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity, TextInput,
  ActivityIndicator, Alert, Animated,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { ocrApi } from '../../services/api';
import Feather from '@expo/vector-icons/Feather';
import { Button, Chip, Notice, Avatar, Divider } from '../../components/ui';
import { colors, spacing, radius, fonts } from '../../theme';
import { useFormatMoney, useT } from '../../store/langStore';
import { OcrItem, GroupMember } from '../../../../shared/types';

interface LocalItem extends OcrItem {
  id: string;
  editing: boolean;
  corrected: boolean;
  assignedTo: string[]; // member ids
  editName: string;
  editPrice: string;
}

interface Props {
  members: GroupMember[];
  /** Articles deja scannes : en revenant de « Qui a paye ? », rien n'est perdu. */
  initialItems?: LocalItem[];
  initialImageUrl?: string;
  onComplete: (items: LocalItem[], imageUrl?: string) => void;
}

export default function OcrScanScreen({ members, initialItems = [], initialImageUrl, onComplete }: Props) {
  const fmt = useFormatMoney();
  const t = useT();
  const [phase, setPhase] = useState<'pick' | 'scanning' | 'review'>(initialItems.length > 0 ? 'review' : 'pick');
  const [scanStatus, setScanStatus] = useState(t('expense_flow.initializing'));
  const [items, setItems] = useState<LocalItem[]>(initialItems);
  const [imageUrl, setImageUrl] = useState<string | undefined>(initialImageUrl);
  const [activeMember, setActiveMember] = useState<string>(members[0]?.id || '');
  const [corrections, setCorrections] = useState<LocalItem[]>([]);

  async function pickAndScan(source: 'camera' | 'gallery') {
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.85, allowsEditing: true };
    let result: ImagePicker.ImagePickerResult;
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) { Alert.alert(t('expense_flow.perm_title'), t('expense_flow.perm_msg')); return; }
        result = await ImagePicker.launchCameraAsync(options);
      } else {
        // Le selecteur de photos du systeme ne demande aucune autorisation.
        result = await ImagePicker.launchImageLibraryAsync(options);
      }
    } catch {
      Alert.alert(t('common.error'), t('expense_flow.perm_msg'));
      return;
    }

    if (result.canceled || !result.assets[0]) return;
    const uri = result.assets[0].uri;

    setPhase('scanning');
    const steps = [
      t('expense_flow.step_crop'),
      t('expense_flow.step_load'),
      t('expense_flow.step_text'),
      t('expense_flow.step_items'),
      t('expense_flow.step_fix'),
    ];
    let stepIdx = 0;
    const interval = setInterval(() => {
      if (stepIdx < steps.length) setScanStatus(steps[stepIdx++]);
    }, 600);

    try {
      const result = await ocrApi.scan(uri);
      clearInterval(interval);
      setScanStatus(t('expense_flow.done'));

      const localItems: LocalItem[] = result.items.map((item: OcrItem, i: number) => ({
        ...item,
        id: `item_${i}`,
        editing: false,
        corrected: false,
        assignedTo: [],
        editName: item.name,
        editPrice: item.price.toFixed(2),
      }));

      setItems(localItems);
      setImageUrl(result.imageUrl);
      setPhase('review');
    } catch (e) {
      clearInterval(interval);
      Alert.alert(t('expense_flow.ocr_error'), t('expense_flow.ocr_error_msg'));
      setPhase('pick');
    }
  }

  function removeItem(id: string) {
    const item = items.find(i => i.id === id);
    if (!item) return;
    Alert.alert(
      t('expense_flow.remove_item_q'),
      `« ${item.name} » — ${item.price.toFixed(2)}`,
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('expense_flow.remove'), style: 'destructive', onPress: () => setItems(prev => prev.filter(i => i.id !== id)) },
      ],
    );
  }

  function toggleAssign(itemId: string, memberId: string) {
    setItems(prev => prev.map(item => {
      if (item.id !== itemId) return item;
      const has = item.assignedTo.includes(memberId);
      return { ...item, assignedTo: has ? item.assignedTo.filter(m => m !== memberId) : [...item.assignedTo, memberId] };
    }));
  }

  function startEdit(itemId: string) {
    setItems(prev => prev.map(i => ({ ...i, editing: i.id === itemId })));
  }

  function saveEdit(itemId: string) {
    setItems(prev => prev.map(item => {
      if (item.id !== itemId) return item;
      const newName = item.editName.trim();
      const newPrice = parseFloat(item.editPrice.replace(',', '.')) || item.price;
      const changed = newName !== item.name || newPrice !== item.price;
      if (changed) {
        // Queue correction for training
        ocrApi.saveCorrection({
          ocrRaw: item.ocrRaw,
          ocrPriceRaw: item.ocrPriceRaw,
          correctedName: newName,
          correctedPrice: newPrice,
          confidence: item.confidence,
        }).catch(() => {}); // fire-and-forget
      }
      return { ...item, name: newName, price: newPrice, editing: false, corrected: changed };
    }));
  }

  function handleConfirm() {
    onComplete(items, imageUrl);
  }

  // ── Phase: pick image ──────────────────────────────────────────────────
  if (phase === 'pick') {
    return (
      <View style={styles.pickContainer}>
        <Notice text={t('expense_flow.pick_notice')} />
        <TouchableOpacity style={styles.uploadZone} onPress={() => pickAndScan('camera')} activeOpacity={0.8}>
          <Text style={styles.uploadIcon}>📷</Text>
          <Text style={styles.uploadTitle}>{t('expense_flow.take_photo')}</Text>
          <Text style={styles.uploadSub}>{t('expense_flow.photo_sub')}</Text>
        </TouchableOpacity>
        <Button
          label={t('expense_flow.from_gallery')}
          variant="ghost"
          onPress={() => pickAndScan('gallery')}
          style={{ marginTop: 12 }}
        />
      </View>
    );
  }

  // ── Phase: scanning ────────────────────────────────────────────────────
  if (phase === 'scanning') {
    return (
      <View style={styles.scanningContainer}>
        <ActivityIndicator color={colors.accent} size="large" />
        <Text style={styles.scanStatus}>{scanStatus}</Text>
      </View>
    );
  }

  // ── Phase: review items ────────────────────────────────────────────────
  const totalChecked = items.reduce((s, i) => s + (i.assignedTo.length > 0 ? i.price : 0), 0);
  const totalAll = items.reduce((s, i) => s + i.price, 0);

  return (
    <ScrollView style={styles.reviewContainer} contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingTop: 16, paddingBottom: 40 }}>
      {/* Member selector */}
      <Text style={styles.sectionLabel}>{t('expense_flow.tick_for')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
        <View style={styles.chipRow}>
          {members.map(m => {
            // Ce que cette personne a deja pris : on suit l'avancement de
            // chacun sans avoir a changer d'onglet.
            const taken = items.reduce(
              (sum, it) => sum + (it.assignedTo.includes(m.id) ? it.price / it.assignedTo.length : 0),
              0,
            );
            return (
              <Chip
                key={m.id}
                label={taken > 0 ? `${m.displayName} · ${fmt(taken)}` : m.displayName}
                selected={activeMember === m.id}
                onPress={() => setActiveMember(m.id)}
                avatar={{ initials: m.avatarInitials, color: m.avatarColor }}
              />
            );
          })}
        </View>
      </ScrollView>

      {/* Items */}
      <Notice variant="amber" text={t('expense_flow.fix_notice')} />
      <View style={styles.itemsCard}>
        <View style={styles.itemsHeader}>
          <Text style={styles.itemsTitle}>{t('expense_flow.scanned_receipt')}</Text>
          <Text style={styles.itemsConf}>{t('expense_flow.confidence', { pct: Math.round((items[0]?.confidence || 0.85) * 100) })}</Text>
        </View>
        {items.map((item, idx) => (
          <View key={item.id}>
            <ItemRow
              item={item}
              activeMemberId={activeMember}
              members={members}
              onRemove={() => removeItem(item.id)}
              onToggle={() => toggleAssign(item.id, activeMember)}
              onStartEdit={() => startEdit(item.id)}
              onSaveEdit={() => saveEdit(item.id)}
              onChangeName={v => setItems(prev => prev.map(i => i.id === item.id ? { ...i, editName: v } : i))}
              onChangePrice={v => setItems(prev => prev.map(i => i.id === item.id ? { ...i, editPrice: v } : i))}
            />
            {idx < items.length - 1 && <Divider />}
          </View>
        ))}
      </View>

      {/* Totals */}
      <View style={styles.totalRow}>
        <Text style={styles.totalLabel}>{t('expense_flow.items_ticked')}</Text>
        <Text style={styles.totalAmt}>{fmt(totalChecked)} / {fmt(totalAll)}</Text>
      </View>

      <Button label={t('expense_flow.compute')} onPress={handleConfirm} style={{ marginTop: 16 }} />
    </ScrollView>
  );
}

// ── ItemRow component ──────────────────────────────────────────────────────
function ItemRow({ item, activeMemberId, members, onToggle, onRemove, onStartEdit, onSaveEdit, onChangeName, onChangePrice }: {
  item: LocalItem;
  activeMemberId: string;
  members: any[];
  onToggle: () => void;
  onRemove: () => void;
  onStartEdit: () => void;
  onSaveEdit: () => void;
  onChangeName: (v: string) => void;
  onChangePrice: (v: string) => void;
}) {
  const t = useT();
  const checked = item.assignedTo.includes(activeMemberId);
  // Ce que les AUTRES ont deja coche. Sans ca, en passant de A a B on cochait
  // a l'aveugle : la case ne parle que du membre courant.
  const others = item.assignedTo
    .filter(id => id !== activeMemberId)
    .map(id => members.find(m => m.id === id))
    .filter(Boolean);

  return (
    <View style={[styles.itemRow, checked && styles.itemRowOn]}>
      <TouchableOpacity
        onPress={onToggle}
        style={[styles.checkbox, checked && styles.checkboxOn]}
      >
        {checked && <Feather name="check" size={14} color={colors.onPrimary} />}
      </TouchableOpacity>

      <View style={styles.itemInfo}>
        {item.editing ? (
          <View style={styles.editRow}>
            <TextInput
              style={[styles.editInput, { flex: 1 }]}
              value={item.editName}
              onChangeText={onChangeName}
              autoFocus
              selectionColor={colors.accent}
            />
            <TextInput
              style={[styles.editInput, { width: 72 }]}
              value={item.editPrice}
              onChangeText={onChangePrice}
              keyboardType="decimal-pad"
              selectionColor={colors.accent}
            />
            <TouchableOpacity onPress={onSaveEdit} style={styles.saveBtn}>
              <Text style={styles.saveBtnText}>OK</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={styles.itemNameRow}>
              <Text style={styles.itemName}>{item.name}</Text>
              {/* Qui d'autre a deja pris cet article. Sans ces avatars, en
                  passant d'un membre au suivant on cochait a l'aveugle. */}
              {others.length > 0 && (
                <View style={styles.otherAvatars}>
                  {others.slice(0, 4).map((m: any) => (
                    <View key={m.id} style={styles.otherAvatar}>
                      <Avatar initials={m.avatarInitials} color={m.avatarColor} size={18} />
                    </View>
                  ))}
                  {others.length > 4 && (
                    <Text style={styles.otherMore}>+{others.length - 4}</Text>
                  )}
                </View>
              )}
              {item.corrected && (
                <View style={styles.correctedBadge}>
                  <Text style={styles.correctedText}>{t('expense_flow.corrected')}</Text>
                </View>
              )}
            </View>
            <Text style={styles.ocrRaw}>
              {t('expense_flow.raw')}<Text style={{ fontFamily: fonts.mono }}>{item.ocrRaw}</Text>
              {'  '}{Math.round(item.confidence * 100)}%
            </Text>
          </>
        )}
      </View>

      {!item.editing && (
        <>
          <TouchableOpacity onPress={onStartEdit} style={styles.editBtn}>
            <Text style={styles.editBtnText}>✏️</Text>
          </TouchableOpacity>
          {/* Retirer une ligne parasite ou un doublon détecté par l'OCR */}
          <TouchableOpacity
            onPress={onRemove}
            style={styles.editBtn}
            hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
          >
            <Text style={styles.editBtnText}>🗑</Text>
          </TouchableOpacity>
          <Text style={styles.itemPrice}>{item.price.toFixed(2)}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pickContainer: { padding: spacing.xl },
  uploadZone: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border2,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    alignItems: 'center',
    padding: 40,
  },
  uploadIcon: { fontFamily: fonts.regular, fontSize: 40, marginBottom: 10 },
  uploadTitle: { fontFamily: fonts.medium, fontSize: 15, fontWeight: '500', color: colors.text, marginBottom: 4 },
  uploadSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.text3 },
  scanningContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  scanStatus: { color: colors.text2, fontFamily: fonts.regular, fontSize: 14, marginTop: 16, textAlign: 'center' },
  reviewContainer: { flex: 1 },
  sectionLabel: { fontFamily: fonts.medium, fontSize: 11, fontWeight: '500', color: colors.text3, letterSpacing: 0.8, marginBottom: 8 },
  chipRow: { flexDirection: 'row', paddingRight: spacing.xl },
  itemsCard: {
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: 12,
  },
  itemsHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  itemsTitle: { fontFamily: fonts.medium, fontSize: 14, fontWeight: '500', color: colors.text },
  itemsConf: { fontFamily: fonts.regular, fontSize: 11, color: colors.text3 },
  itemRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 10 },
  checkbox: {
    width: 22, height: 22, borderRadius: 6,
    borderWidth: 1.5, borderColor: colors.border2,
    alignItems: 'center', justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  // Une ligne cochee se distingue par son fond, pas seulement par sa case.
  itemRowOn: { backgroundColor: 'rgba(237,234,227,0.05)' },
  otherAvatars: { flexDirection: 'row', alignItems: 'center', gap: 3, marginLeft: 2 },
  otherAvatar: { opacity: 0.85 },
  otherMore: { fontFamily: fonts.medium, fontSize: 11, color: colors.text3, marginLeft: 2 },
  checkmark: { color: colors.white, fontFamily: fonts.semibold, fontSize: 13, fontWeight: '700' },
  itemInfo: { flex: 1 },
  itemNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  itemName: { fontFamily: fonts.medium, fontSize: 13, color: colors.text, fontWeight: '500' },
  correctedBadge: {
    backgroundColor: colors.greenBg, borderRadius: 4,
    paddingHorizontal: 5, paddingVertical: 1,
  },
  correctedText: { fontFamily: fonts.medium, fontSize: 9, color: colors.green, fontWeight: '500' },
  ocrRaw: { fontFamily: fonts.regular, fontSize: 10, color: colors.text3, marginTop: 2 },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  editInput: {
    backgroundColor: colors.surface2,
    borderWidth: 0.5, borderColor: colors.accent,
    borderRadius: 6, color: colors.text,
    fontFamily: fonts.mono, fontSize: 12,
    paddingHorizontal: 7, paddingVertical: 4,
  },
  saveBtn: {
    backgroundColor: colors.primary, borderRadius: 6,
    paddingHorizontal: 10, paddingVertical: 4,
  },
  saveBtnText: { color: colors.onPrimary, fontFamily: fonts.semibold, fontSize: 12 },
  editBtn: { padding: 4 },
  editBtnText: { fontFamily: fonts.regular, fontSize: 14 },
  itemPrice: { fontSize: 13, fontWeight: '500', fontFamily: fonts.mono, color: colors.text2, minWidth: 54, textAlign: 'right' },
  totalRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    backgroundColor: colors.surface2, borderRadius: radius.sm,
    padding: spacing.md, marginTop: 4,
  },
  totalLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.text3 },
  totalAmt: { fontSize: 13, fontFamily: fonts.mono, color: colors.text, fontWeight: '500' },
});
