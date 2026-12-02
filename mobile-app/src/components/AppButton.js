import React from 'react';
import { Pressable, Text, StyleSheet } from 'react-native';
import { colors } from './Colors';

// Ролі кнопок:
//   success (за замовчуванням) — головна дія, одна на екран;
//   secondary — другорядна дія, зелений контур;
//   text — скасувати / закрити, без фону;
//   dangerOutline — небезпечна дія поза діалогом, червоний контур;
//   danger — заповнена червона, лише для підтвердження небезпечної дії;
//   warning — застарілий помаранчевий варіант.
const FILLED = {
  success: colors.green,
  danger: colors.red,
  warning: colors.orange,
};

const OUTLINED = {
  secondary: { border: colors.green, text: colors.green },
  dangerOutline: { border: colors.danger, text: colors.danger },
  text: { border: 'transparent', text: colors.gray600 },
};

export default function AppButton({
  title,
  variant = 'success',
  size = 'large',
  color,
  style,
  textStyle,
  disabled,
  fullWidth = true,
  ...props
}) {
  const outlined = !color && OUTLINED[variant];
  const bgColor = outlined ? (variant === 'text' ? 'transparent' : '#fff') : color || FILLED[variant] || colors.green;

  const getStyle = ({ pressed }) => [
    styles.button,
    size === 'small' && styles.small,
    { backgroundColor: bgColor, opacity: disabled ? 0.4 : 1 },
    outlined && { borderWidth: 1.5, borderColor: outlined.border },
    fullWidth && { width: '100%' },
    pressed && { transform: [{ scale: 0.96 }] },
    style,
  ];

  return (
    <Pressable style={getStyle} disabled={disabled} accessibilityRole="button" {...props}>
      <Text
        style={[
          styles.text,
          size === 'small' && styles.smallText,
          outlined && { color: outlined.text },
          textStyle,
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 56,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginVertical: 4,
  },
  small: { height: 44, borderRadius: 10, paddingHorizontal: 14 },
  text: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  smallText: { fontSize: 15 },
});
