import React, { useState } from 'react';
import { View, StyleSheet, Alert, Pressable, Text, ScrollView } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuth } from '../AuthContext';
import AppButton from '../components/AppButton';
import { colors } from '../components/Colors';
import { loadErrorMessage } from "../loadError";

const ROLE_OPTIONS = [
  {
    value: 'CUSTOMER',
    title: 'Мені треба перевезти вантаж',
    text: 'Створюйте замовлення й обирайте водія за ціною та рейтингом.',
    icon: 'cube-outline',
  },
  {
    value: 'DRIVER',
    title: 'Я водій, шукаю замовлення',
    text: 'Знаходьте замовлення на мапі й пропонуйте свою ціну.',
    icon: 'truck-outline',
  },
];

// First screen after sign-in. Account deletion must stay reachable here
// (Apple: before completing a profile), but as a quiet link, not a red button.
export default function RoleScreen({ navigation }) {
  const { selectRole } = useAuth();
  const [selected, setSelected] = useState(null);
  const [saving, setSaving] = useState(false);

  async function confirm() {
    if (!selected || saving) return;
    setSaving(true);
    try {
      await selectRole(selected, true);
    } catch (error) {
      Alert.alert('Не вдалося змінити роль', loadErrorMessage(error, 'Спробуйте ще раз'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title} accessibilityRole="header">Як ви користуватиметесь VanGo?</Text>
      <View style={styles.options}>
        {ROLE_OPTIONS.map((option) => {
          const active = selected === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => setSelected(option.value)}
              style={[styles.option, active && styles.optionActive]}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
            >
              <View style={[styles.optionIcon, active && styles.optionIconActive]}>
                {option.value === 'DRIVER' ? (
                  <MaterialCommunityIcons name={option.icon} size={24} color={colors.primary} />
                ) : (
                  <Ionicons name={option.icon} size={24} color={colors.primary} />
                )}
              </View>
              <View style={styles.optionBody}>
                <Text style={styles.optionTitle}>{option.title}</Text>
                <Text style={styles.optionText}>{option.text}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.hint}>Роль можна змінити будь-коли в налаштуваннях</Text>
      <AppButton
        title={saving ? 'Зберігаємо…' : 'Продовжити'}
        onPress={confirm}
        disabled={!selected || saving}
      />
      <AppButton
        title="Видалити акаунт"
        variant="text"
        size="small"
        textStyle={styles.deleteText}
        style={styles.deleteButton}
        onPress={() => navigation.navigate('DeleteAccount')}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: 'center', padding: 24, backgroundColor: colors.background },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '800', color: colors.text, marginBottom: 20 },
  options: { gap: 12 },
  option: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  optionActive: { borderColor: colors.primary, backgroundColor: colors.primary100 },
  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.primary100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionIconActive: { backgroundColor: colors.surface },
  optionBody: { flex: 1 },
  optionTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  optionText: { fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginTop: 4 },
  hint: { fontSize: 14, color: colors.textSecondary, textAlign: 'center', marginVertical: 16 },
  deleteButton: { marginTop: 16 },
  deleteText: { color: colors.danger, fontSize: 15 },
});
