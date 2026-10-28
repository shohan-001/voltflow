import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { MobileCard } from './MobileCard';

interface MetricCardProps {
  title: string;
  symbol: string;
  value: string;
  unit?: string;
  subValue?: string;
  progressPercent?: number;
  statusVariant?: 'default' | 'primary' | 'cyan' | 'crimson' | 'emerald' | 'amber';
  isAbnormal?: boolean;
  trend?: 'UP' | 'DOWN' | 'FLAT';
  deltaText?: string;
  style?: object;
}

export function MetricCard({
  title,
  symbol,
  value,
  unit,
  subValue,
  progressPercent,
  statusVariant = 'default',
  isAbnormal = false,
  trend,
  deltaText,
  style,
}: MetricCardProps) {
  const { colors } = useTheme();

  const variantColor =
    statusVariant === 'primary'
      ? colors.primary
      : statusVariant === 'cyan'
      ? colors.cyan
      : statusVariant === 'crimson'
      ? colors.crimson
      : statusVariant === 'emerald'
      ? colors.emerald
      : statusVariant === 'amber'
      ? colors.amber
      : colors.text;

  const glowType = isAbnormal ? 'crimson' : 'none';

  return (
    <MobileCard glow={glowType} style={[styles.card, style]}>
      {/* Top Header */}
      <View style={styles.header}>
        <View style={styles.symbolBadge}>
          <Text style={[styles.symbolText, { color: isAbnormal ? colors.crimson : colors.primary }]}>
            {symbol}
          </Text>
        </View>
        <Text style={[styles.title, { color: colors.textMuted }]} numberOfLines={1}>
          {title}
        </Text>
      </View>

      {/* Main Digits & Trend */}
      <View style={styles.body}>
        <View style={styles.valueRow}>
          <Text style={[styles.value, { color: variantColor }]}>{value}</Text>
          {unit && <Text style={[styles.unit, { color: colors.textMuted }]}>{unit}</Text>}
        </View>

        {trend && (
          <View
            style={[
              styles.trendBadge,
              {
                backgroundColor:
                  trend === 'UP'
                    ? 'rgba(255, 102, 0, 0.15)'
                    : trend === 'DOWN'
                    ? 'rgba(0, 229, 255, 0.15)'
                    : colors.surfaceElevated,
              },
            ]}
          >
            <Text
              style={[
                styles.trendText,
                {
                  color:
                    trend === 'UP'
                      ? colors.primary
                      : trend === 'DOWN'
                      ? colors.cyan
                      : colors.textMuted,
                },
              ]}
            >
              {trend === 'UP' ? '▲' : trend === 'DOWN' ? '▼' : '▶'} {deltaText || ''}
            </Text>
          </View>
        )}
      </View>

      {/* Subtitle / Limits */}
      {subValue && (
        <Text style={[styles.subValue, { color: colors.textMuted }]} numberOfLines={1}>
          {subValue}
        </Text>
      )}

      {/* Capacity Bar */}
      {progressPercent !== undefined && (
        <View style={styles.progressContainer}>
          <View style={styles.progressHeader}>
            <Text style={[styles.progressLabel, { color: colors.textMuted }]}>Load</Text>
            <Text style={[styles.progressLabel, { color: colors.textMuted }]}>
              {Math.min(Math.max(progressPercent, 0), 100).toFixed(0)}%
            </Text>
          </View>
          <View style={[styles.progressBarBg, { backgroundColor: colors.surfaceElevated }]}>
            <View
              style={[
                styles.progressBarFill,
                {
                  width: `${Math.min(Math.max(progressPercent, 0), 100)}%`,
                  backgroundColor: variantColor,
                },
              ]}
            />
          </View>
        </View>
      )}
    </MobileCard>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  symbolBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 102, 0, 0.1)',
    marginRight: 6,
  },
  symbolText: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  title: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    flex: 1,
  },
  body: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginVertical: 4,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  value: {
    fontSize: 22,
    fontWeight: '900',
    fontFamily: 'monospace',
  },
  unit: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
    marginLeft: 4,
  },
  trendBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  trendText: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  subValue: {
    fontSize: 10,
    fontFamily: 'monospace',
    marginTop: 2,
  },
  progressContainer: {
    marginTop: 8,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  progressLabel: {
    fontSize: 9,
    fontFamily: 'monospace',
  },
  progressBarBg: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: 4,
    borderRadius: 2,
  },
});
