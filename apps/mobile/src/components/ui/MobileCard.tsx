import React from 'react';
import { View, StyleSheet, ViewProps } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

interface MobileCardProps extends ViewProps {
  glow?: 'orange' | 'cyan' | 'crimson' | 'none';
  children: React.ReactNode;
}

export function MobileCard({ glow = 'none', style, children, ...props }: MobileCardProps) {
  const { colors } = useTheme();

  const glowBorder =
    glow === 'orange'
      ? colors.primary
      : glow === 'cyan'
      ? colors.cyan
      : glow === 'crimson'
      ? colors.crimson
      : colors.border;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: glowBorder,
        },
        style,
      ]}
      {...props}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginVertical: 5,
  },
});
