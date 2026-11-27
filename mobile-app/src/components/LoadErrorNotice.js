import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AppText from './AppText';
import AppButton from './AppButton';
import { colors } from './Colors';

// variant="banner": compact full-width strip above a list.
// variant="card": full empty state (icon, title, text, primary retry button).
export default function LoadErrorNotice({ message, title, onRetry, retrying = false, variant = 'banner', style }) {
  if (!message) return null;

  if (variant === 'card') {
    return (
      <View style={[styles.card, style]} accessibilityRole="alert">
        <View style={styles.cardIcon}>
          <Ionicons name="cloud-offline-outline" size={30} color={colors.red} />
        </View>
        {title ? <AppText style={styles.cardTitle}>{title}</AppText> : null}
        <AppText style={styles.cardText} accessibilityLiveRegion="polite">{message}</AppText>
        {onRetry ? (
          <AppButton
            title={retrying ? 'Завантажуємо…' : 'Спробувати ще раз'}
            onPress={onRetry}
            disabled={retrying}
            style={styles.cardButton}
          />
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.banner, style]} accessibilityRole="alert">
      <Ionicons name="cloud-offline-outline" size={20} color={colors.red} style={styles.bannerIcon} />
      <AppText style={styles.bannerText} accessibilityLiveRegion="polite">{message}</AppText>
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          disabled={retrying}
          hitSlop={8}
          style={({ pressed }) => [styles.bannerButton, (pressed || retrying) && { opacity: 0.6 }]}
        >
          <AppText style={styles.bannerButtonText}>{retrying ? '…' : 'Повторити'}</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginVertical: 8,
  },
  bannerIcon: { marginRight: 10 },
  bannerText: { flex: 1, color: '#7F1D1D', fontSize: 14, lineHeight: 19 },
  bannerButton: {
    marginLeft: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  bannerButtonText: { color: '#B91C1C', fontSize: 14, fontWeight: '600' },

  card: {
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingVertical: 8,
  },
  cardIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.gray900,
    textAlign: 'center',
    marginBottom: 6,
  },
  cardText: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.gray600,
    textAlign: 'center',
    marginBottom: 18,
    paddingHorizontal: 8,
  },
  cardButton: { height: 48, marginVertical: 0 },
});
