import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { useOrientation } from '../../hooks/useOrientation';
import { Header } from '../../components/ui/Header';
import { MobileWaveform } from '../../components/charts/MobileWaveform';
import { MobileCard } from '../../components/ui/MobileCard';

export default function WaveformScreen() {
  const { colors } = useTheme();
  const { waveform, requestWaveform, reading } = useWebSocket();
  const { width } = useOrientation();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <Header />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.titleSection}>
          <Text style={[styles.heading, { color: colors.text }]}>Dual-Trace Oscilloscope</Text>
          <Text style={[styles.subheading, { color: colors.textMuted }]}>
            High-speed instantaneous mains capture · 128 points · fs = 3200 Hz
          </Text>
        </View>

        <MobileWaveform
          waveform={waveform}
          onRequestWaveform={requestWaveform}
          width={width}
        />

        {/* Oscilloscope Parametric Readout Card */}
        <MobileCard style={styles.infoCard}>
          <Text style={[styles.cardTitle, { color: colors.textMuted }]}>WAVEFORM PARAMETERS</Text>
          <View style={styles.gridRow}>
            <View style={styles.gridCol}>
              <Text style={[styles.colLabel, { color: colors.textMuted }]}>Grid Period</Text>
              <Text style={[styles.colVal, { color: colors.text }]}>20.0 ms (50 Hz)</Text>
            </View>
            <View style={styles.gridCol}>
              <Text style={[styles.colLabel, { color: colors.textMuted }]}>Window Length</Text>
              <Text style={[styles.colVal, { color: colors.text }]}>40.0 ms (2 Cycles)</Text>
            </View>
          </View>

          <View style={[styles.gridRow, { marginTop: 8 }]}>
            <View style={styles.gridCol}>
              <Text style={[styles.colLabel, { color: colors.textMuted }]}>Peak Voltage (Vpeak)</Text>
              <Text style={[styles.colVal, { color: colors.cyan }]}>
                {((reading?.vRms ?? 230) * Math.SQRT2).toFixed(1)} V
              </Text>
            </View>
            <View style={styles.gridCol}>
              <Text style={[styles.colLabel, { color: colors.textMuted }]}>Peak Current (Ipeak)</Text>
              <Text style={[styles.colVal, { color: colors.primary }]}>
                {((reading?.iRms ?? 5.2) * Math.SQRT2).toFixed(2)} A
              </Text>
            </View>
          </View>
        </MobileCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 14,
  },
  titleSection: {
    marginBottom: 10,
  },
  heading: {
    fontSize: 18,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  subheading: {
    fontSize: 11,
    fontFamily: 'monospace',
    marginTop: 2,
  },
  infoCard: {
    padding: 14,
    marginTop: 10,
  },
  cardTitle: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: 'monospace',
    marginBottom: 8,
  },
  gridRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  gridCol: {
    flex: 1,
  },
  colLabel: {
    fontSize: 10,
    fontFamily: 'monospace',
  },
  colVal: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'monospace',
    marginTop: 2,
  },
});
