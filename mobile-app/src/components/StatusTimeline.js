import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from './Colors';

function formatEventTime(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => (n < 10 ? `0${n}` : n);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function eventsWord(count) {
  const lastTwo = count % 100;
  const last = count % 10;
  if (last === 1 && lastTwo !== 11) return 'подія';
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return 'події';
  return 'подій';
}

// Повна хронологія замовлення. За замовчуванням згорнута: етап видно у смузі етапів угорі.
export default function StatusTimeline({ history, defaultExpanded = false }) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  if (!history || history.length === 0) return null;
  return (
    <View style={styles.card}>
      <TouchableOpacity
        style={styles.header}
        onPress={() => setExpanded((prev) => !prev)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
      >
        <Text style={styles.headerTitle}>
          Хронологія · {history.length} {eventsWord(history.length)}
        </Text>
        <View style={styles.headerAction}>
          <Text style={styles.headerActionText}>{expanded ? 'Сховати' : 'Показати'}</Text>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.green} />
        </View>
      </TouchableOpacity>
      {expanded && (
        <View style={styles.list}>
          {history.map((h, i) => {
            const isLast = i === history.length - 1;
            return (
              <View key={i} style={styles.row}>
                <View style={styles.timeline}>
                  <View style={[styles.dot, isLast && styles.dotCurrent]} />
                  {!isLast && <View style={styles.line} />}
                </View>
                <View style={styles.content}>
                  <Text style={[styles.label, isLast && styles.labelCurrent]}>{h.label || h.status}</Text>
                  <Text style={styles.time}>{formatEventTime(h.at)}</Text>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 4,
    marginBottom: 12,
    marginHorizontal: 10,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  headerTitle: { fontSize: 15, fontWeight: '600', color: '#374151' },
  headerAction: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  headerActionText: { fontSize: 14, fontWeight: '600', color: colors.green },
  list: { paddingTop: 4, paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  timeline: { width: 18, alignItems: 'center', paddingTop: 5 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#D1D5DB' },
  dotCurrent: { backgroundColor: colors.green },
  line: { flex: 1, width: 2, marginTop: 2, backgroundColor: '#E5E7EB' },
  content: { flex: 1, paddingLeft: 6, paddingBottom: 14 },
  label: { fontSize: 15, lineHeight: 20, color: '#374151' },
  labelCurrent: { fontWeight: '700', color: '#111827' },
  time: { color: '#6B7280', fontSize: 13, marginTop: 2 },
});
