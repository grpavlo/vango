import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { statusTones } from './Colors';

export default function StatusChip({ label, tone = 'neutral', style }) {
  const palette = statusTones[tone] || statusTones.neutral;
  return (
    <View style={[styles.chip, { backgroundColor: palette.bg }, style]}>
      <View style={[styles.dot, { backgroundColor: palette.fg }]} />
      <Text style={[styles.text, { color: palette.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexShrink: 1,
  },
  dot: { width: 7, height: 7, borderRadius: 4, marginRight: 6 },
  text: { fontSize: 13, fontWeight: '600' },
});
