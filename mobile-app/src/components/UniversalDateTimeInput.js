import React, { useState } from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import DateTimeSheet from './DateTimeSheet';
import { Ionicons } from '@expo/vector-icons';
import AppInput from './AppInput';

export default function UniversalDateTimeInput({
  value,
  onChange,
  mode = 'date',
  placeholder,
  style,
}) {
  const [showDate, setShowDate] = useState(false);
  const [showTime, setShowTime] = useState(false);
  const [tempDate, setTempDate] = useState(value || new Date());

  return (
    <View>
      <TouchableOpacity
        onPress={() => {
          if (mode === 'time') setShowTime(true);
          else setShowDate(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${mode === 'time' ? 'Час' : 'Дата'}: ${format(value, mode) || placeholder || 'не обрано'}`}
      >
        <View>
          <AppInput
            value={format(value, mode)}
            placeholder={placeholder}
            editable={false}
            pointerEvents="none"
            style={[{ paddingRight: 36, marginVertical: 0 }, style]}
          />
          <Ionicons
            name={mode === 'time' ? 'time-outline' : 'calendar-outline'}
            size={16}
            color="#000"
            style={styles.icon}
          />
        </View>
      </TouchableOpacity>
      <DateTimeSheet
        visible={showDate}
        mode="date"
        value={value || new Date()}
        onCancel={() => setShowDate(false)}
        onConfirm={(selected) => {
          setShowDate(false);
          if (mode === 'datetime') {
            setTempDate(selected);
            setShowTime(true);
          } else {
            onChange(selected);
          }
        }}
      />
      <DateTimeSheet
        visible={showTime}
        mode="time"
        value={mode === 'datetime' ? tempDate : value || new Date()}
        onCancel={() => setShowTime(false)}
        onConfirm={(selected) => {
          setShowTime(false);
          const base = mode === 'datetime' ? tempDate : value || new Date();
          const newDate = new Date(base);
          newDate.setHours(selected.getHours());
          newDate.setMinutes(selected.getMinutes());
          onChange(newDate);
        }}
      />
    </View>
  );
}

function format(d, mode) {
  if (!d) return '';
  const pad = (n) => (n < 10 ? `0${n}` : n);
  const local = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(local.getTime())) return '';
  const dateStr = `${pad(local.getDate())}.${pad(local.getMonth() + 1)}.${local.getFullYear()}`;
  const timeStr = `${pad(local.getHours())}:${pad(local.getMinutes())}`;
  if (mode === 'date') return dateStr;
  if (mode === 'time') return timeStr;
  return `${dateStr} ${timeStr}`;
}

const styles = StyleSheet.create({
  icon: { position: 'absolute', right: 12, top: 20 },
});
