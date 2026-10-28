import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { useWebSocket } from '../../context/WebSocketContext';
import { useDevice } from '../../context/DeviceContext';
import { useOrientation } from '../../hooks/useOrientation';
import { Header } from '../../components/ui/Header';
import { MetricCard } from '../../components/ui/MetricCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { PowerTriangle } from '../../components/charts/PowerTriangle';
import {
  formatActiveEnergy,
  formatActivePower,
  formatApparentPower,
  formatCurrent,
  formatFrequency,
  formatPowerFactor,
  formatReactiveEnergy,
  formatReactivePower,
  formatVoltage,
  SRI_LANKA_GRID_LIMITS,
} from '@smartmeter/shared';

export default function LiveDashboardScreen() {
  const { colors } = useTheme();
  const { reading, lastAlert } = useWebSocket();
  const { activeDevice } = useDevice();
  const { isLandscape, width } = useOrientation();

  // 10 Core Measurements
  const vRms = reading?.vRms ?? 230.15;
  const iRms = reading?.iRms ?? 5.22;
  const freq = reading?.frequencyHz ?? 50.01;
  const pActive = reading?.activePowerW ?? 1200.18;
  const qReactive = reading?.reactivePowerVar ?? 18.25;
  const sApparent = reading?.apparentPowerVa ?? 1201.38;
  const pf = reading?.powerFactor ?? 0.999;
  const eActive = reading?.activeEnergyKwh ?? 15.421;
  const eReactive = reading?.reactiveEnergyKvarh ?? 0.2315;
  const gridStatus = reading?.gridStatus ?? 'NORMAL';

  // Abnormal checks
  const isVoltageAbnormal = vRms < 207.0 || vRms > 253.0;
  const isVoltageWarning = vRms < 216.2 || vRms > 243.8;
  const isFreqAbnormal = freq < 49.5 || freq > 50.5;
  const isPowerNearLimit = pActive >= 3600.0;
  const isPowerOverload = pActive >= 4000.0;

  const powerPercent = (pActive / SRI_LANKA_GRID_LIMITS.maxOutletContinuousPowerW) * 100;
  const currentPercent = (iRms / SRI_LANKA_GRID_LIMITS.maxOutletCurrentA) * 100;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <Header />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Status Pill & Location Bar */}
        <View style={styles.deviceMetaRow}>
          <StatusBadge type="grid" status={gridStatus} />
          <Text style={[styles.metaText, { color: colors.textMuted }]}>
            Grid: 230 V · 50 Hz · Cap: 4000 W
          </Text>
        </View>

        {/* Voltage Sag/Surge Alert Box if abnormal */}
        {isVoltageAbnormal && (
          <View style={[styles.alertBanner, { backgroundColor: 'rgba(255, 23, 68, 0.15)', borderColor: colors.crimson }]}>
            <Text style={[styles.alertTitle, { color: colors.crimson }]}>
              GRID VOLTAGE EXCURSION (&lt;207V or &gt;253V)
            </Text>
            <Text style={[styles.alertSub, { color: colors.crimson }]}>
              {lastAlert?.payload.message || `Instantaneous line voltage is ${vRms.toFixed(2)} V`}
            </Text>
          </View>
        )}

        {/* Orientation-Adaptive Layout */}
        <View style={isLandscape ? styles.landscapeContainer : styles.portraitContainer}>
          {/* Main 9 Scalar Measurements Grid */}
          <View style={isLandscape ? styles.landscapeLeftCol : styles.portraitGrid}>
            {/* 1. RMS Voltage */}
            <MetricCard
              title="RMS Voltage"
              symbol="Vrms"
              value={formatVoltage(vRms).replace(' V', '')}
              unit="V"
              subValue="Limits: 207 – 253 V"
              isAbnormal={isVoltageAbnormal}
              statusVariant={isVoltageAbnormal ? 'crimson' : isVoltageWarning ? 'amber' : 'cyan'}
              trend={vRms > 230 ? 'UP' : 'DOWN'}
              deltaText={`${vRms > 230 ? '+' : ''}${(vRms - 230).toFixed(1)}V`}
            />

            {/* 2. RMS Current */}
            <MetricCard
              title="RMS Current"
              symbol="Irms"
              value={formatCurrent(iRms).replace(' A', '')}
              unit="A"
              subValue="Socket Rating: 16.0 A"
              progressPercent={currentPercent}
              isAbnormal={iRms >= 16.0}
              statusVariant={iRms >= 16.0 ? 'crimson' : iRms >= 13.0 ? 'amber' : 'emerald'}
              trend={iRms > 5 ? 'UP' : 'DOWN'}
            />

            {/* 3. Grid Frequency */}
            <MetricCard
              title="Grid Frequency"
              symbol="f"
              value={formatFrequency(freq).replace(' Hz', '')}
              unit="Hz"
              subValue="Nominal Sri Lanka: 50.00 Hz"
              isAbnormal={isFreqAbnormal}
              statusVariant={isFreqAbnormal ? 'crimson' : 'emerald'}
            />

            {/* 4. Active Power */}
            <MetricCard
              title="Active Power"
              symbol="P"
              value={formatActivePower(pActive).replace(' W', '')}
              unit="W"
              subValue="Outlet Max: 4000 W"
              progressPercent={powerPercent}
              isAbnormal={isPowerOverload}
              statusVariant={isPowerOverload ? 'crimson' : isPowerNearLimit ? 'amber' : 'primary'}
            />

            {/* 5. Reactive Power */}
            <MetricCard
              title="Reactive Power"
              symbol="Q"
              value={formatReactivePower(qReactive).replace(' var', '')}
              unit="var"
              subValue={qReactive >= 0 ? '+Q Inductive' : '-Q Capacitive'}
              statusVariant="default"
            />

            {/* 6. Apparent Power */}
            <MetricCard
              title="Apparent Power"
              symbol="S"
              value={formatApparentPower(sApparent).replace(' VA', '')}
              unit="VA"
              subValue="Vector √(P² + Q²)"
              statusVariant="default"
            />

            {/* 7. Power Factor */}
            <MetricCard
              title="Power Factor"
              symbol="PF"
              value={formatPowerFactor(pf, false)}
              unit={pf >= 0 ? 'LAG' : 'LEAD'}
              subValue={Math.abs(pf) >= 0.85 ? 'Optimal Efficiency' : 'Low PF Penalty'}
              isAbnormal={Math.abs(pf) < 0.85}
              statusVariant={Math.abs(pf) < 0.85 ? 'amber' : 'emerald'}
            />

            {/* 8. Active Energy */}
            <MetricCard
              title="Active Energy"
              symbol="Eactive"
              value={formatActiveEnergy(eActive).replace(' kWh', '')}
              unit="kWh"
              subValue="Riemann Sum ∫ P(t)dt"
              statusVariant="primary"
            />

            {/* 9. Reactive Energy */}
            <MetricCard
              title="Reactive Energy"
              symbol="Ereactive"
              value={formatReactiveEnergy(eReactive).replace(' kVArh', '')}
              unit="kVArh"
              subValue="Cumulative Quadrature"
              statusVariant="default"
            />
          </View>

          {/* Right Column / Bottom in Portrait: Power Triangle Visual */}
          <View style={isLandscape ? styles.landscapeRightCol : styles.portraitFullWidth}>
            <PowerTriangle
              pActive={pActive}
              qReactive={qReactive}
              sApparent={sApparent}
              powerFactor={pf}
              width={isLandscape ? width * 0.45 : width}
            />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 14,
    paddingBottom: 24,
  },
  deviceMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  metaText: {
    fontSize: 10,
    fontFamily: 'monospace',
  },
  alertBanner: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 10,
  },
  alertTitle: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  alertSub: {
    fontSize: 10,
    fontFamily: 'monospace',
    marginTop: 2,
  },
  portraitContainer: {
    flexDirection: 'column',
  },
  portraitGrid: {
    flexDirection: 'column',
  },
  portraitFullWidth: {
    marginTop: 8,
  },
  landscapeContainer: {
    flexDirection: 'row',
    gap: 12,
  },
  landscapeLeftCol: {
    flex: 1,
  },
  landscapeRightCol: {
    flex: 1,
  },
});
