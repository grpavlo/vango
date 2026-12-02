import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './Colors';

// Діалог підтвердження в стилі застосунку.
//   confirmDialog({ title, message, confirmLabel, cancelLabel, destructive }) → Promise<boolean>
// title — питання з назвою дії й номером замовлення, message — наслідок одним реченням,
// confirmLabel — дієслово дії («Видалити», «Підтвердити»), а не «OK».
// destructive: червона кнопка підтвердження для незворотних дій.
//
//   chooseDialog({ title, message, options: [{ label, value, icon }], cancelLabel }) → Promise<value | null>
// Нижня панель вибору (наприклад, камера чи галерея) замість системного вікна з кількома кнопками.
//
//   infoDialog({ title, message, buttonLabel, tone }) → Promise<void>
// Повідомлення з однією кнопкою замість системного Alert. tone: 'info' | 'success' | 'error'.

// iOS не показує камеру чи галерею, поки модальне вікно ще закривається,
// тому результат повертаємо після анімації закриття.
const IOS_DISMISS_DELAY_MS = 350;

let showHandler = null;

export function confirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = 'Скасувати',
  destructive = false,
}) {
  return new Promise((resolve) => {
    if (showHandler) {
      showHandler({ kind: 'confirm', title, message, confirmLabel, cancelLabel, destructive, cancelValue: false, resolve });
      return;
    }
    // Хост ще не змонтований (наприклад, у тестах) — системне вікно з тими самими текстами.
    Alert.alert(title, message, [
      { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
      {
        text: confirmLabel,
        style: destructive ? 'destructive' : 'default',
        onPress: () => resolve(true),
      },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

export function chooseDialog({ title, message, options = [], cancelLabel = 'Скасувати' }) {
  return new Promise((resolve) => {
    if (showHandler) {
      showHandler({ kind: 'choice', title, message, options, cancelLabel, cancelValue: null, resolve });
      return;
    }
    Alert.alert(title, message, [
      ...options.map((option) => ({ text: option.label, onPress: () => resolve(option.value) })),
      { text: cancelLabel, style: 'cancel', onPress: () => resolve(null) },
    ], { cancelable: true, onDismiss: () => resolve(null) });
  });
}

export function infoDialog({ title, message, buttonLabel = 'Зрозуміло', tone = 'info' }) {
  return new Promise((resolve) => {
    if (showHandler) {
      showHandler({ kind: 'info', title, message, buttonLabel, tone, cancelValue: undefined, resolve });
      return;
    }
    Alert.alert(title, message, [{ text: buttonLabel, onPress: () => resolve() }], {
      cancelable: true,
      onDismiss: () => resolve(),
    });
  });
}

const INFO_TONES = {
  info: { icon: 'information-circle-outline', color: colors.green, bg: '#E2F4E8' },
  success: { icon: 'checkmark-circle-outline', color: colors.green, bg: '#E2F4E8' },
  error: { icon: 'alert-circle-outline', color: colors.danger, bg: '#FDE8E6' },
};

export function ConfirmDialogHost() {
  const insets = useSafeAreaInsets();
  const [dialog, setDialog] = useState(null);
  const currentRef = useRef(null);
  const queueRef = useRef([]);

  useEffect(() => {
    showHandler = (next) => {
      if (currentRef.current) {
        queueRef.current.push(next);
        return;
      }
      currentRef.current = next;
      setDialog(next);
    };
    return () => {
      showHandler = null;
    };
  }, []);

  const close = useCallback((result) => {
    const current = currentRef.current;
    if (!current) return;
    const next = queueRef.current.shift() || null;
    currentRef.current = next;
    setDialog(next);
    if (Platform.OS === 'ios' && result !== current.cancelValue) {
      setTimeout(() => current.resolve(result), IOS_DISMISS_DELAY_MS);
    } else {
      current.resolve(result);
    }
  }, []);

  const cancel = () => close(dialog?.cancelValue ?? false);

  if (!dialog) return null;
  if (dialog.kind === 'info') {
    const tone = INFO_TONES[dialog.tone] || INFO_TONES.info;
    return (
      <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={cancel}>
        <Pressable style={styles.backdrop} onPress={cancel}>
          <Pressable style={[styles.card, styles.infoCard]} onPress={() => {}} accessibilityViewIsModal>
            <View style={[styles.infoIcon, { backgroundColor: tone.bg }]}>
              <Ionicons name={tone.icon} size={30} color={tone.color} />
            </View>
            <Text style={[styles.title, styles.infoTitle]} accessibilityRole="header">
              {dialog.title}
            </Text>
            {dialog.message ? <Text style={[styles.message, styles.infoMessage]}>{dialog.message}</Text> : null}
            <Pressable
              style={({ pressed }) => [styles.button, styles.infoButton, pressed && styles.pressed]}
              onPress={cancel}
              accessibilityRole="button"
            >
              <Text style={styles.confirmText}>{dialog.buttonLabel}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    );
  }
  if (dialog.kind === 'choice') {
    return (
      <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={cancel}>
        <Pressable style={styles.sheetBackdrop} onPress={cancel}>
          <Pressable
            style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}
            onPress={() => {}}
            accessibilityViewIsModal
          >
            <View style={styles.sheetHandle} />
            {dialog.title ? (
              <Text style={styles.title} accessibilityRole="header">
                {dialog.title}
              </Text>
            ) : null}
            {dialog.message ? <Text style={styles.message}>{dialog.message}</Text> : null}
            <View style={styles.options}>
              {dialog.options.map((option) => (
                <Pressable
                  key={String(option.value)}
                  style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
                  onPress={() => close(option.value)}
                  accessibilityRole="button"
                >
                  {option.icon ? (
                    <View style={styles.optionIcon}>
                      <Ionicons name={option.icon} size={22} color={colors.green} />
                    </View>
                  ) : null}
                  <Text style={styles.optionText}>{option.label}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              style={({ pressed }) => [styles.button, styles.cancel, styles.sheetCancel, pressed && styles.pressed]}
              onPress={cancel}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>{dialog.cancelLabel}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    );
  }
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={cancel}
    >
      <Pressable style={styles.backdrop} onPress={cancel}>
        <Pressable style={styles.card} onPress={() => {}} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">
            {dialog.title}
          </Text>
          {dialog.message ? <Text style={styles.message}>{dialog.message}</Text> : null}
          <View style={styles.actions}>
            <Pressable
              style={({ pressed }) => [styles.button, styles.cancel, pressed && styles.pressed]}
              onPress={cancel}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>{dialog.cancelLabel}</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.button,
                { backgroundColor: dialog.destructive ? colors.danger : colors.green },
                pressed && styles.pressed,
              ]}
              onPress={() => close(true)}
              accessibilityRole="button"
            >
              <Text style={styles.confirmText}>{dialog.confirmLabel}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
  },
  title: { fontSize: 18, lineHeight: 24, fontWeight: '800', color: '#111827' },
  message: { fontSize: 15, lineHeight: 21, color: '#4B5563', marginTop: 8 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  button: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  cancel: { backgroundColor: '#F3F4F6' },
  pressed: { opacity: 0.8 },
  cancelText: { fontSize: 16, fontWeight: '600', color: '#374151', textAlign: 'center' },
  confirmText: { fontSize: 16, fontWeight: '700', color: '#fff', textAlign: 'center' },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(17, 24, 39, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E5E7EB',
    marginBottom: 14,
  },
  options: { marginTop: 12 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: 4,
    borderRadius: 12,
  },
  optionPressed: { backgroundColor: '#F3F4F6' },
  optionIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F0FDF4',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  optionText: { fontSize: 16, fontWeight: '600', color: '#111827' },
  sheetCancel: { flex: 0, marginTop: 8 },
  infoCard: { alignItems: 'center' },
  infoIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  infoTitle: { textAlign: 'center' },
  infoMessage: { textAlign: 'center' },
  infoButton: { flex: 0, alignSelf: 'stretch', marginTop: 20, backgroundColor: colors.green },
});
