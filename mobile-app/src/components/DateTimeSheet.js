import React, { useRef, useState } from 'react';
import { Modal, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './Colors';
import {
  MONTHS,
  WEEKDAYS,
  buildMonthGrid,
  formatDayTitle,
  isOutOfRange,
  isSameDay,
  pad2,
  shiftMonth,
  withDate,
  withTime,
  angleToHour,
  angleToMinute,
  clockPoint,
  hourHandDegrees,
  isInnerHour,
  minuteHandDegrees,
  pointAngle,
} from '../calendar';

// Нижня панель вибору дати або часу у стилі застосунку замість системних вікон
// (на Android вони темні й бірюзові, на iOS — інші за виглядом).
//   mode: 'date' | 'time'; value: Date; onConfirm(Date); onCancel()
//   minDate / maxDate — межі для дати (дні поза ними неактивні).
export default function DateTimeSheet({ visible, mode = 'date', value, title, minDate, maxDate, onConfirm, onCancel }) {
  if (!visible) return null;
  return (
    <SheetBody
      mode={mode}
      value={value || new Date()}
      title={title}
      minDate={minDate}
      maxDate={maxDate}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

function SheetBody({ mode, value, title, minDate, maxDate, onConfirm, onCancel }) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(new Date(value));
  const [view, setView] = useState({ year: draft.getFullYear(), month: draft.getMonth() });
  const [clockUnit, setClockUnit] = useState('hour');
  const today = new Date();

  const header = title || (mode === 'time' ? 'Оберіть час' : 'Оберіть дату');
  const summary = mode === 'time'
    ? `${pad2(draft.getHours())}:${pad2(draft.getMinutes())}`
    : formatDayTitle(draft);

  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable
          style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}
          onPress={() => {}}
          accessibilityViewIsModal
        >
          <View style={styles.handle} />
          <Text style={styles.title} accessibilityRole="header">{header}</Text>
          {mode === 'time' ? (
            <View style={styles.timeDigits}>
              <Pressable
                onPress={() => setClockUnit('hour')}
                style={[styles.digitBox, clockUnit === 'hour' && styles.digitBoxActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: clockUnit === 'hour' }}
                accessibilityLabel={`Години: ${draft.getHours()}`}
              >
                <Text style={[styles.digit, clockUnit === 'hour' && styles.digitActive]}>{pad2(draft.getHours())}</Text>
              </Pressable>
              <Text style={styles.digitColon}>:</Text>
              <Pressable
                onPress={() => setClockUnit('minute')}
                style={[styles.digitBox, clockUnit === 'minute' && styles.digitBoxActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: clockUnit === 'minute' }}
                accessibilityLabel={`Хвилини: ${draft.getMinutes()}`}
              >
                <Text style={[styles.digit, clockUnit === 'minute' && styles.digitActive]}>{pad2(draft.getMinutes())}</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.summary} accessibilityLiveRegion="polite">{summary}</Text>
          )}

          {mode === 'time' ? (
            <ClockFace
              draft={draft}
              unit={clockUnit}
              onChange={setDraft}
              onHourPicked={() => setClockUnit('minute')}
            />
          ) : (
            <View>
              <View style={styles.monthRow}>
                <Pressable
                  onPress={() => setView((v) => shiftMonth(v.year, v.month, -1))}
                  style={styles.monthNav}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Попередній місяць"
                >
                  <Ionicons name="chevron-back" size={22} color={colors.text} />
                </Pressable>
                <Text style={styles.monthLabel}>{MONTHS[view.month]} {view.year}</Text>
                <Pressable
                  onPress={() => setView((v) => shiftMonth(v.year, v.month, 1))}
                  style={styles.monthNav}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Наступний місяць"
                >
                  <Ionicons name="chevron-forward" size={22} color={colors.text} />
                </Pressable>
              </View>
              <View style={styles.weekRow}>
                {WEEKDAYS.map((d) => (
                  <Text key={d} style={styles.weekday}>{d}</Text>
                ))}
              </View>
              {buildMonthGrid(view.year, view.month).map((week, wi) => (
                <View key={wi} style={styles.weekRow}>
                  {week.map((day, di) => {
                    if (!day) return <View key={di} style={styles.dayCell} />;
                    const selected = isSameDay(day, draft);
                    const disabled = isOutOfRange(day, minDate, maxDate);
                    const isToday = isSameDay(day, today);
                    return (
                      <Pressable
                        key={di}
                        style={styles.dayCell}
                        disabled={disabled}
                        onPress={() => setDraft((prev) => withDate(prev, day))}
                        accessibilityRole="button"
                        accessibilityState={{ selected, disabled }}
                        accessibilityLabel={formatDayTitle(day)}
                      >
                        <View style={[styles.day, isToday && styles.dayToday, selected && styles.daySelected]}>
                          <Text
                            style={[
                              styles.dayText,
                              disabled && styles.dayTextDisabled,
                              selected && styles.dayTextSelected,
                            ]}
                          >
                            {day.getDate()}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          )}

          <View style={styles.actions}>
            <Pressable
              style={({ pressed }) => [styles.button, styles.cancel, pressed && styles.pressed]}
              onPress={onCancel}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>Скасувати</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.button, styles.confirm, pressed && styles.pressed]}
              onPress={() => onConfirm(draft)}
              accessibilityRole="button"
            >
              <Text style={styles.confirmText}>Готово</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const FACE = 264;
const CENTER = FACE / 2;
const OUTER_R = 106;
const INNER_R = 68;
const BUBBLE = 38;
const OUTER_HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const INNER_HOURS = [0, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];
const MINUTE_MARKS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

// Round 24-hour dial like Android's: tap or drag. Picking an hour switches to minutes.
function ClockFace({ draft, unit, onChange, onHourPicked }) {
  // PanResponder is created once, so it reads the latest values through a ref.
  const latest = useRef({ draft, unit, onChange, onHourPicked });
  latest.current = { draft, unit, onChange, onHourPicked };

  const pick = (evt, final) => {
    const { locationX, locationY } = evt.nativeEvent;
    const dx = locationX - CENTER;
    const dy = locationY - CENTER;
    const angle = pointAngle(dx, dy);
    const { draft: current, unit: currentUnit, onChange: change, onHourPicked: hourPicked } = latest.current;
    if (currentUnit === 'hour') {
      const inner = Math.hypot(dx, dy) < (OUTER_R + INNER_R) / 2;
      change(withTime(current, angleToHour(angle, inner), current.getMinutes()));
      if (final) hourPicked();
    } else {
      change(withTime(current, current.getHours(), angleToMinute(angle)));
    }
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => pick(evt, false),
      onPanResponderMove: (evt) => pick(evt, false),
      onPanResponderRelease: (evt) => pick(evt, true),
    })
  ).current;

  const hours = draft.getHours();
  const minutes = draft.getMinutes();
  const isHour = unit === 'hour';
  const handLength = isHour && isInnerHour(hours) ? INNER_R : OUTER_R;
  const handDegrees = isHour ? hourHandDegrees(hours) : minuteHandDegrees(minutes);
  const selectedHourInner = isInnerHour(hours);

  const labels = isHour
    ? [
        ...OUTER_HOURS.map((h, i) => ({ key: `o${h}`, text: String(h), value: h, r: OUTER_R, pos: i, inner: false })),
        ...INNER_HOURS.map((h, i) => ({ key: `i${h}`, text: pad2(h), value: h, r: INNER_R, pos: i, inner: true })),
      ]
    : MINUTE_MARKS.map((m, i) => ({ key: `m${m}`, text: pad2(m), value: m, r: OUTER_R, pos: i, inner: false }));

  return (
    <View
      style={styles.face}
      {...responder.panHandlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={isHour ? `Година ${hours}` : `Хвилина ${minutes}`}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => {
        const delta = event.nativeEvent.actionName === 'increment' ? 1 : -1;
        if (isHour) onChange(withTime(draft, (hours + delta + 24) % 24, minutes));
        else onChange(withTime(draft, hours, (minutes + delta * 5 + 60) % 60));
      }}
    >
      <View
        pointerEvents="none"
        style={[
          styles.handPivot,
          {
            left: CENTER - handLength,
            top: CENTER - handLength,
            width: handLength * 2,
            height: handLength * 2,
            transform: [{ rotate: `${handDegrees}deg` }],
          },
        ]}
      >
        <View style={[styles.hand, { left: handLength - 1, height: handLength }]} />
        <View style={[styles.handBubble, { left: handLength - BUBBLE / 2, top: -BUBBLE / 2 }]} />
      </View>
      <View pointerEvents="none" style={[styles.centerDot, { left: CENTER - 4, top: CENTER - 4 }]} />
      {labels.map((label) => {
        const point = clockPoint(label.pos, label.r, CENTER);
        const selected = isHour
          ? label.value === hours && label.inner === selectedHourInner
          : label.value === minutes;
        return (
          <View
            key={label.key}
            pointerEvents="none"
            style={[styles.clockLabel, { left: point.x - BUBBLE / 2, top: point.y - BUBBLE / 2 }]}
          >
            <Text
              style={[
                styles.clockText,
                label.inner && styles.clockTextInner,
                selected && styles.clockTextSelected,
              ]}
            >
              {label.text}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(17, 24, 39, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E5E7EB',
    marginBottom: 14,
  },
  title: { fontSize: 15, fontWeight: '600', color: colors.textSecondary },
  summary: { fontSize: 24, fontWeight: '800', color: colors.text, marginTop: 2, marginBottom: 12 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  monthNav: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  monthLabel: { fontSize: 16, fontWeight: '700', color: colors.text },
  weekRow: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 13, fontWeight: '600', color: colors.gray600, paddingVertical: 6 },
  dayCell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dayToday: { borderWidth: 1.5, borderColor: colors.green },
  daySelected: { backgroundColor: colors.green, borderWidth: 0 },
  dayText: { fontSize: 16, color: colors.text },
  dayTextDisabled: { color: '#CBD5E1' },
  dayTextSelected: { color: '#fff', fontWeight: '700' },
  timeDigits: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 4, marginBottom: 16 },
  digitBox: { paddingHorizontal: 12, paddingVertical: 2, borderRadius: 12 },
  digitBoxActive: { backgroundColor: colors.primary100 },
  digit: { fontSize: 44, fontWeight: '700', color: colors.gray600, fontVariant: ['tabular-nums'] },
  digitActive: { color: colors.green },
  digitColon: { fontSize: 40, fontWeight: '700', color: colors.gray600, marginHorizontal: 2 },
  face: {
    alignSelf: 'center',
    width: FACE,
    height: FACE,
    borderRadius: FACE / 2,
    backgroundColor: colors.gray100,
  },
  handPivot: { position: 'absolute' },
  hand: { position: 'absolute', top: 0, width: 2, backgroundColor: colors.green },
  handBubble: {
    position: 'absolute',
    width: BUBBLE,
    height: BUBBLE,
    borderRadius: BUBBLE / 2,
    backgroundColor: colors.green,
  },
  centerDot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green },
  clockLabel: {
    position: 'absolute',
    width: BUBBLE,
    height: BUBBLE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clockText: { fontSize: 16, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  clockTextInner: { fontSize: 13, fontWeight: '500', color: colors.gray600 },
  clockTextSelected: { color: '#fff', fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  button: { flex: 1, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cancel: { backgroundColor: '#F3F4F6' },
  confirm: { backgroundColor: colors.green },
  cancelText: { fontSize: 16, fontWeight: '600', color: '#374151' },
  confirmText: { fontSize: 16, fontWeight: '700', color: '#fff' },
  pressed: { opacity: 0.8 },
});
