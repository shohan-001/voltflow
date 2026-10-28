import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Svg, { Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../../context/ThemeContext';
import { MobileCard } from '../ui/MobileCard';
import { WsWaveformPayload } from '@smartmeter/shared';
import { Ionicons } from '@expo/vector-icons';

interface MobileWaveformProps {
  waveform: WsWaveformPayload | null;
  onRequestWaveform: () => void;
  width?: number;
}

export function MobileWaveform({
  waveform,
  onRequestWaveform,
  width = 340,
}: MobileWaveformProps) {
  const { colors } = useTheme();
  const [isPaused, setIsPaused] = useState(false);
  const [viewMode, setViewMode] = useState<'overlay' | 'stacked'>('overlay');
  const [frozenWaveform, setFrozenWaveform] = useState<WsWaveformPayload | null>(null);

  const activeWaveform = isPaused ? (frozenWaveform || waveform) : waveform;

  const togglePause = () => {
    if (!isPaused && waveform) {
      setFrozenWaveform(waveform);
    }
    setIsPaused((prev) => !prev);
  };

  const vSamples = activeWaveform?.voltage || [];
  const iSamples = activeWaveform?.current || [];
  const n = vSamples.length || 128;

  // Chart dimensions
  const chartWidth = Math.max(width - 32, 280);
  const overlayHeight = 180;
  const stackedSubHeight = 95;

  // Scales: V ±400V, I ±25A
  const getOverlayPoints = () => {
    const centerY = overlayHeight / 2;
    const vScale = (overlayHeight / 2) * 0.8 / 380;
    const iScale = (overlayHeight / 2) * 0.8 / 22;

    let vPoints = '';
    let iPoints = '';

    for (let idx = 0; idx < n; idx++) {
      const x = (idx / (n - 1)) * chartWidth;
      const vY = centerY - (vSamples[idx] || 0) * vScale;
      const iY = centerY - (iSamples[idx] || 0) * iScale;

      vPoints += `${x.toFixed(1)},${vY.toFixed(1)} `;
      iPoints += `${x.toFixed(1)},${iY.toFixed(1)} `;
    }

    return { vPoints: vPoints.trim(), iPoints: iPoints.trim() };
  };

  const getStackedPoints = () => {
    const centerY = stackedSubHeight / 2;
    const vScale = (stackedSubHeight / 2) * 0.75 / 380;
    const iScale = (stackedSubHeight / 2) * 0.75 / 22;

    let vPoints = '';
    let iPoints = '';

    for (let idx = 0; idx < n; idx++) {
      const x = (idx / (n - 1)) * chartWidth;
      const vY = centerY - (vSamples[idx] || 0) * vScale;
      const iY = centerY - (iSamples[idx] || 0) * iScale;

      vPoints += `${x.toFixed(1)},${vY.toFixed(1)} `;
      iPoints += `${x.toFixed(1)},${iY.toFixed(1)} `;
    }

    return { vPoints: vPoints.trim(), iPoints: iPoints.trim() };
  };

  const { vPoints, iPoints } = viewMode === 'overlay' ? getOverlayPoints() : getStackedPoints();

  return (
    <MobileCard glow="cyan" style={styles.card}>
      {/* Header controls */}
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={[styles.badge, { color: colors.cyan, backgroundColor: 'rgba(0, 229, 255, 0.12)' }]}>
            10. WAVEFORM
          </Text>
          <Text style={[styles.title, { color: colors.text }]}>2 Mains Cycles (40 ms)</Text>
        </View>

        <View style={styles.controls}>
          {/* Overlay / Stacked */}
          <TouchableOpacity
            style={[styles.smallBtn, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
            onPress={() => setViewMode(viewMode === 'overlay' ? 'stacked' : 'overlay')}
          >
            <Ionicons name={viewMode === 'overlay' ? 'layers-outline' : 'reorder-two-outline'} size={14} color={colors.primary} />
            <Text style={[styles.btnText, { color: colors.text }]}>
              {viewMode === 'overlay' ? 'Overlay' : 'Split'}
            </Text>
          </TouchableOpacity>

          {/* Pause / Resume */}
          <TouchableOpacity
            style={[
              styles.smallBtn,
              {
                backgroundColor: isPaused ? colors.crimson : colors.surfaceElevated,
                borderColor: isPaused ? colors.crimson : colors.border,
              },
            ]}
            onPress={togglePause}
          >
            <Ionicons name={isPaused ? 'play' : 'pause'} size={13} color={isPaused ? '#FFFFFF' : colors.text} />
            <Text style={[styles.btnText, { color: isPaused ? '#FFFFFF' : colors.text }]}>
              {isPaused ? 'Resume' : 'Freeze'}
            </Text>
          </TouchableOpacity>

          {/* Single Shot Request */}
          <TouchableOpacity
            style={[styles.smallBtn, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
            onPress={onRequestWaveform}
          >
            <Ionicons name="camera-outline" size={14} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>

      {/* SVG Canvas Scope */}
      <View style={[styles.canvasWrapper, { backgroundColor: '#070A0F', borderColor: colors.border }]}>
        {viewMode === 'overlay' ? (
          <Svg width={chartWidth} height={overlayHeight}>
            {/* Grid */}
            <Line x1="0" y1={overlayHeight / 2} x2={chartWidth} y2={overlayHeight / 2} stroke="#1E293B" strokeWidth="1.5" />
            <Line x1="0" y1={overlayHeight / 4} x2={chartWidth} y2={overlayHeight / 4} stroke="#1E293B" strokeWidth="0.5" strokeDasharray="3 3" />
            <Line x1="0" y1={(overlayHeight * 3) / 4} x2={chartWidth} y2={(overlayHeight * 3) / 4} stroke="#1E293B" strokeWidth="0.5" strokeDasharray="3 3" />
            <Line x1={chartWidth / 2} y1="0" x2={chartWidth / 2} y2={overlayHeight} stroke="#1E293B" strokeWidth="0.5" strokeDasharray="3 3" />

            {/* Voltage Trace (Cyan) */}
            {vPoints.length > 0 && (
              <Polyline points={vPoints} fill="none" stroke="#00E5FF" strokeWidth="2.5" strokeLinecap="round" />
            )}

            {/* Current Trace (Electric Orange) */}
            {iPoints.length > 0 && (
              <Polyline points={iPoints} fill="none" stroke="#FF6600" strokeWidth="2.5" strokeLinecap="round" />
            )}
          </Svg>
        ) : (
          <View style={{ gap: 8 }}>
            {/* Voltage Sub-Chart */}
            <View>
              <Text style={[styles.subChartLabel, { color: '#00E5FF' }]}>V(t) ±400 V</Text>
              <Svg width={chartWidth} height={stackedSubHeight}>
                <Line x1="0" y1={stackedSubHeight / 2} x2={chartWidth} y2={stackedSubHeight / 2} stroke="#1E293B" strokeWidth="1" />
                {vPoints.length > 0 && (
                  <Polyline points={vPoints} fill="none" stroke="#00E5FF" strokeWidth="2" strokeLinecap="round" />
                )}
              </Svg>
            </View>

            {/* Current Sub-Chart */}
            <View>
              <Text style={[styles.subChartLabel, { color: '#FF6600' }]}>I(t) ±25 A</Text>
              <Svg width={chartWidth} height={stackedSubHeight}>
                <Line x1="0" y1={stackedSubHeight / 2} x2={chartWidth} y2={stackedSubHeight / 2} stroke="#1E293B" strokeWidth="1" />
                {iPoints.length > 0 && (
                  <Polyline points={iPoints} fill="none" stroke="#FF6600" strokeWidth="2" strokeLinecap="round" />
                )}
              </Svg>
            </View>
          </View>
        )}
      </View>

      {/* Footer Info */}
      <View style={styles.footer}>
        <View style={styles.legendRow}>
          <Text style={[styles.legendText, { color: '#00E5FF' }]}>● Voltage (V)</Text>
          <Text style={[styles.legendText, { color: '#FF6600', marginLeft: 10 }]}>● Current (A)</Text>
        </View>
        <Text style={[styles.footerStatus, { color: isPaused ? colors.crimson : colors.emerald }]}>
          {isPaused ? 'FREEZE' : 'LIVE 50Hz (3.2kHz)'}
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
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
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
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    marginLeft: 5,
  },
  btnText: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'monospace',
    marginLeft: 3,
  },
  canvasWrapper: {
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 6,
    alignItems: 'center',
    overflow: 'hidden',
  },
  subChartLabel: {
    fontSize: 9,
    fontWeight: '700',
    fontFamily: 'monospace',
    marginBottom: 2,
    paddingLeft: 4,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 0.5,
    borderTopColor: '#263044',
  },
  legendRow: {
    flexDirection: 'row',
  },
  legendText: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  footerStatus: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
});
