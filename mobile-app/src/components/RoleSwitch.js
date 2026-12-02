import React from 'react';
import { View, Pressable, Text, StyleSheet } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from './Colors';

export default function RoleSwitch({ value, onChange, style }) {
  return (
    <View style={[styles.container, style]}>
      <Pressable
        style={[styles.option, value === 'CUSTOMER' && styles.activeLeft]}
        onPress={() => onChange('CUSTOMER')}
        accessibilityRole="radio"
        accessibilityState={{ selected: value === 'CUSTOMER' }}
      >
        <Ionicons name="person" size={20} color={value === 'CUSTOMER' ? colors.primary : colors.text} />
        <Text style={[styles.text, value === 'CUSTOMER' && styles.activeText]}> Замовник</Text>
      </Pressable>
      <Pressable
        style={[styles.option, value === 'DRIVER' && styles.activeRight]}
        onPress={() => onChange('DRIVER')}
        accessibilityRole="radio"
        accessibilityState={{ selected: value === 'DRIVER' }}
      >
        <MaterialCommunityIcons name="truck" size={20} color={value === 'DRIVER' ? colors.primary : colors.text} />
        <Text style={[styles.text, value === 'DRIVER' && styles.activeText]}> Водій</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    overflow: 'hidden',
  },
  option: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: '#fff',
    flexDirection: 'row',
    justifyContent: 'center',
  },
  // Active role: soft green, so the switch doesn't outweigh the screen's main action.
  activeLeft: {
    backgroundColor: colors.primary100,
    borderTopLeftRadius: 20,
    borderBottomLeftRadius: 20,
  },
  activeRight: {
    backgroundColor: colors.primary100,
    borderTopRightRadius: 20,
    borderBottomRightRadius: 20,
  },
  activeText: {
    color: colors.primary,
  },
  text: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
});
