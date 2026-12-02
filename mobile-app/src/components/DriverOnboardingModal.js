import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppButton from './AppButton';
import { colors } from './Colors';

export default function DriverOnboardingModal({ visible, onConfigureFilter, onLater }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      // Android hardware back acts as «Пізніше».
      onRequestClose={onLater}
    >
      <View
        style={[styles.overlay, {
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 16,
          paddingLeft: insets.left + 16,
          paddingRight: insets.right + 16,
        }]}
      >
        <View style={styles.card} accessibilityViewIsModal>
          {/* Text scrolls on small screens; the actions stay pinned below it. */}
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            <View style={styles.brandRow}>
              <Text style={styles.logo} accessibilityLabel="VanGo">
                <Text style={styles.logoVan}>Van</Text>
                <Text style={styles.logoGo}>Go</Text>
              </Text>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>СТАРТУЄМО</Text>
              </View>
            </View>
            <Text style={styles.title} accessibilityRole="header">Ми тільки починаємо!</Text>
            <Text style={styles.lead}>Дякуємо, що приєдналися до VanGo!</Text>
            <Text style={styles.body}>
              Зараз ми активно залучаємо замовників на платформу, тому на старті замовлення можуть з’являтися не одразу.
            </Text>
            <Text style={styles.lead}>Збережіть пошук і не пропустіть замовлення</Text>
            <Text style={styles.body}>
              Налаштуйте фільтр під свої напрямки й збережіть пошук. Щойно з’явиться відповідне замовлення, ми надішлемо сповіщення, і ви зможете відгукнутися.
            </Text>
            <Text style={[styles.lead, styles.closing]}>Разом розвиваємо VanGo!</Text>
          </ScrollView>
          <View style={styles.actions}>
            <AppButton
              title="Налаштувати фільтр"
              onPress={onConfigureFilter}
              accessibilityRole="button"
              accessibilityLabel="Налаштувати фільтр замовлень"
              accessibilityHint="Відкриває мапу з фільтром замовлень"
            />
            <Pressable
              onPress={onLater}
              style={({ pressed }) => [styles.later, pressed && styles.laterPressed]}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Пізніше"
              accessibilityHint="Закриває вікно і відкриває мапу замовлень"
            >
              <Text style={styles.laterText}>Пізніше</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '100%',
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderRadius: 20,
    overflow: 'hidden',
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  content: {
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  logo: {
    fontSize: 28,
    fontWeight: '800',
  },
  logoVan: { color: colors.green },
  logoGo: { color: colors.red },
  badge: {
    backgroundColor: colors.primary100,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  badgeText: {
    color: colors.primary500,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    color: colors.gray900,
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 16,
  },
  lead: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
  },
  body: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 16,
  },
  closing: {
    color: colors.primary500,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 8,
  },
  actions: {
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  later: {
    minHeight: 48,
    minWidth: 44,
    alignSelf: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginTop: 4,
    borderRadius: 12,
  },
  laterPressed: { backgroundColor: colors.press },
  laterText: {
    color: colors.textSecondary,
    fontSize: 16,
    fontWeight: '600',
  },
});
