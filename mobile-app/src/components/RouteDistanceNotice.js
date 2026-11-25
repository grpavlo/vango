import React from 'react';
import { View } from 'react-native';
import AppText from './AppText';
import AppButton from './AppButton';
export default function RouteDistanceNotice({ error, loading, onRetry }) {
  if (!error && !loading) return null;
  return <View style={{ marginVertical: 8 }}>
    <AppText accessibilityLiveRegion="polite">{loading ? 'Розраховуємо маршрут…' : error}</AppText>
    {error && <AppButton title="Повторити розрахунок" onPress={onRetry} />}
  </View>;
}
