import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Line, Polyline } from 'react-native-svg';
import { useTheme } from '../../context/ThemeContext';
import { MobileCard } from '../ui/MobileCard';
import { WsReadingPayload } from '@smartmeter/shared';

interface MobileHistoryChartProps {
  reading: WsReadingPayload | null;
  width?: number;
}

const MAX_POINTS = 60; // 1 minute mobile rolling window

export function MobileHistoryChart({ reading, width = 340 }: MobileHistoryChartProps) {
  const { colors } = useTheme();
  const powerHistoryRef = useRef<number[]>([]);
  const voltageHistoryRef = useRef<number[]>([]);

  useEffect(() => {
    if (!reading) return;
    powerHistoryRef.current.push(reading.activePowerW);
    voltageHistoryRef.current.push(reading.vRms);

    if (powerHistoryRef.current.length > MAX_POINTS) {
      powerHistoryRef.current.shift();
      voltageHistoryRef.current.shift();
    }
  }, [reading]);

  const pData = powerHistoryRef.current;
  const n = pData.length;
  const chartWidth = Math.max(width - 32, 280);
  const chartHeight = 120;

  // Max power scale
  const maxP = Math.max(1500, ...pData, 100);
  let polylinePoints = '';

  for (let i = 0; i < n; i++) {
    const x = n > 1 ? (i / (n - 1)) * chartWidth : 0;
    const y = chartHeight - (pData[i] / maxP) * (chartHeight - 15) - 8;
    polylinePoints += `${x.toFixed(1)},${y.toFixed(1)} `;
  }

  return (
    <MobileCard style={styles.card}>
      <View style={styles.header}>
        <Text style={[styles.badge, { color: colors.primary, backgroundColor: 'rgba(255, 102, 0, 0.12)' }]}>
          ROLLING TREND
        </Text>
        <Text style={[styles.title, { color: colors.text }]}>Active Power (60 s Window)</Text>
      </View>

      <View style={[styles.chartWrapper, { backgroundColor: '#070A0F', borderColor: colors.border }]}>
        <Svg width={chartWidth} height={chartHeight}>
          {/* Horizontal Grid */}
          <Line x1="0" y1={chartHeight / 2} x2={chartWidth} y2={chartHeight / 2} stroke="#1E293B" strokeWidth="1" strokeDasharray="3 3" />
          <Line x1="0" y1={chartHeight - 1} x2={chartWidth} y2={chartHeight - 1} stroke="#1E293B" strokeWidth="1" />

          {/* Power Polyline */}
          {polylinePoints.length > 0 && (
            <Polyline
              points={polylinePoints.trim()}
              fill="none"
              stroke="#FF6600"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          )}
        </Svg>
      </View>

      <View style={styles.footer}>
        <Text style={[styles.footerText, { color: colors.primary }]}>
          Current: {reading?.activePowerW.toFixed(1) || '0.0'} W
        </Text>
        <Text style={[styles.footerText, { color: colors.textMuted }]}>
          Scale: 0 – {maxP.toFixed(0)} W
        </Text>
      </View>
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
    marginBottom: 8,
  },
  badge: {
    fontSize: 9,
    fontWeight: '800',
    fontFamily: 'monospace',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    marginRight: 6,
  },
  title: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  chartWrapper: {
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 4,
    alignItems: 'center',
    overflow: 'hidden',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  footerText: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
});
