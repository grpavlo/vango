import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from './Colors';

export const ORDER_STAGES = ['Водія обрано', 'В дорозі', 'Вантаж у водія', 'Доставлено'];

// Скільки етапів пройдено (включно з поточним) для статусу замовлення.
export function getOrderStageIndex(status) {
  switch (status) {
    case 'ACCEPTED':
      return 2;
    case 'IN_PROGRESS':
      return 3;
    case 'DELIVERED':
    case 'COMPLETED':
      return 4;
    default:
      return 0;
  }
}

export default function OrderStageProgress({ status, style }) {
  const reached = getOrderStageIndex(status);
  if (!reached) return null;
  return (
    <View style={[styles.row, style]} accessibilityLabel={`Етап ${reached} з ${ORDER_STAGES.length}: ${ORDER_STAGES[reached - 1]}`}>
      {ORDER_STAGES.map((label, index) => {
        const done = index < reached;
        const current = index === reached - 1;
        return (
          <View key={label} style={styles.step}>
            <View style={[styles.bar, done && styles.barDone]} />
            <Text style={[styles.label, done && styles.labelDone, current && styles.labelCurrent]} numberOfLines={2}>
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 4 },
  step: { flex: 1 },
  bar: { height: 4, borderRadius: 2, backgroundColor: '#E5E7EB', marginBottom: 6 },
  barDone: { backgroundColor: colors.green },
  label: { fontSize: 12, lineHeight: 15, color: '#6B7280', textAlign: 'center' },
  labelDone: { color: '#374151' },
  labelCurrent: { color: '#111827', fontWeight: '700' },
});
