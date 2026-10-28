import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { GridStatus } from '@smartmeter/shared';

interface StatusBadgeProps {
  type: 'grid' | 'online' | 'relay';
  status: string;
}

export function StatusBadge({ type, status }: StatusBadgeProps) {
  const { colors } = useTheme();

  let label = status;
  let bg = colors.surfaceElevated;
  let textCol = colors.textMuted;
  let dotCol = colors.textMuted;

  if (type === 'grid') {
    switch (status as GridStatus) {
      case 'NORMAL':
        label = 'GRID NORMAL';
        bg = 'rgba(0, 230, 118, 0.12)';
        textCol = colors.emerald;
        dotCol = colors.emerald;
        break;
      case 'VOLTAGE_SAG':
        label = 'VOLTAGE SAG (<216V)';
        bg = 'rgba(255, 23, 68, 0.15)';
        textCol = colors.crimson;
        dotCol = colors.crimson;
        break;
      case 'VOLTAGE_SURGE':
        label = 'VOLTAGE SURGE (>244V)';
        bg = 'rgba(255, 23, 68, 0.15)';
        textCol = colors.crimson;
        dotCol = colors.crimson;
        break;
      default:
        label = status;
        break;
    }
  } else if (type === 'online') {
    if (status === 'ONLINE' || status === 'true') {
      label = 'ONLINE';
      bg = 'rgba(0, 230, 118, 0.12)';
      textCol = colors.emerald;
      dotCol = colors.emerald;
    } else {
      label = 'OFFLINE';
      bg = colors.surfaceElevated;
      textCol = colors.textMuted;
      dotCol = colors.textMuted;
    }
  } else if (type === 'relay') {
    if (status === 'ON') {
      label = 'RELAY: ON';
      bg = 'rgba(255, 102, 0, 0.15)';
      textCol = colors.primary;
      dotCol = colors.primary;
    } else {
      label = 'RELAY: OFF';
      bg = colors.surfaceElevated;
      textCol = colors.textMuted;
      dotCol = colors.textMuted;
    }
  }

  return (
    <View style={[styles.badge, { backgroundColor: bg, borderColor: textCol + '33' }]}>
      <View style={[styles.dot, { backgroundColor: dotCol }]} />
      <Text style={[styles.text, { color: textCol }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  text: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'monospace',
    letterSpacing: 0.5,
  },
});
