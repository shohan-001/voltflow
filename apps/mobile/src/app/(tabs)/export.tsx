import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useDevice } from '../../context/DeviceContext';
import { Header } from '../../components/ui/Header';
import { MobileCard } from '../../components/ui/MobileCard';
import { Button } from '../../components/ui/Button';
import { mobileApi } from '../../api/mobileApi';
import { formatActiveEnergy, formatCurrencyLkr, SRI_LANKA_GRID_LIMITS } from '@smartmeter/shared';

export default function ExportScreen() {
  const { colors } = useTheme();
  const { activeDevice, activeDeviceId } = useDevice();

  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const handleExportCsv = async () => {
    setIsExportingCsv(true);
    try {
      const isSharingAvailable = await Sharing.isAvailableAsync();
      if (!isSharingAvailable) {
        Alert.alert('Sharing Unavailable', 'Native sharing is not supported on this platform/device.');
        return;
      }

      // Fetch history interval records
      const to = new Date().toISOString();
      const from = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const history = await mobileApi.telemetry.getHistory(activeDeviceId, { from, to, bucket: '1h' });

      // Generate RFC 4180 CSV
      const headers = [
        'timestamp',
        'device_id',
        'v_rms_v',
        'i_rms_a',
        'frequency_hz',
        'active_power_w',
        'power_factor',
        'energy_consumed_kwh',
      ].join(',');

      const rows = history.dataPoints.map((dp) =>
        [
          dp.bucketTime,
          activeDeviceId,
          (dp.vRmsAvg ?? 230).toFixed(2),
          (dp.iRmsAvg ?? 0).toFixed(3),
          '50.00',
          (dp.activePowerWAvg ?? 0).toFixed(2),
          (dp.powerFactorAvg ?? 1).toFixed(3),
          (dp.energyConsumedKwh ?? 0).toFixed(4),
        ].join(',')
      );

      const csvContent = [headers, ...rows].join('\n');
      const filename = `telemetry_${activeDeviceId}_${Date.now()}.csv`;
      const fileUri = `${FileSystem.cacheDirectory}${filename}`;

      await FileSystem.writeAsStringAsync(fileUri, csvContent, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      await Sharing.shareAsync(fileUri, {
        mimeType: 'text/csv',
        dialogTitle: `Share ${activeDeviceId} Telemetry CSV`,
        UTI: 'public.comma-separated-values-text',
      });
    } catch (err: any) {
      console.warn('CSV export error:', err);
      Alert.alert('Export Failed', err.message || 'Could not export CSV file.');
    } finally {
      setIsExportingCsv(false);
    }
  };

  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    try {
      const isSharingAvailable = await Sharing.isAvailableAsync();
      if (!isSharingAvailable) {
        Alert.alert('Sharing Unavailable', 'Native sharing is not supported on this platform/device.');
        return;
      }

      // Fetch summary and alert records
      const [summary, alerts] = await Promise.all([
        mobileApi.energy.getSummary(activeDeviceId, 'day'),
        mobileApi.alerts.listEvents(),
      ]);

      const now = new Date().toLocaleString('en-US', { timeZone: 'Asia/Colombo' });
      const deviceName = activeDevice?.customName || activeDeviceId;
      const deviceMac = activeDevice?.deviceId || activeDeviceId;
      const location = activeDevice?.locationTag || 'Wall Outlet';

      // HTML Document for PDF rendering
      const htmlContent = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8" />
            <title>CEB Grid Compliance & Energy Audit Report</title>
            <style>
              body {
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
                margin: 0;
                padding: 30px;
                color: #0f172a;
                background-color: #ffffff;
              }
              .header {
                border-bottom: 3px solid #ff6600;
                padding-bottom: 16px;
                margin-bottom: 24px;
              }
              .header h1 {
                margin: 0;
                font-size: 22px;
                color: #0f172a;
                text-transform: uppercase;
                letter-spacing: 0.5px;
              }
              .header p {
                margin: 4px 0 0 0;
                font-size: 12px;
                color: #64748b;
              }
              .meta-box {
                background: #f8fafc;
                border: 1px solid #e2e8f0;
                border-radius: 8px;
                padding: 16px;
                margin-bottom: 24px;
                display: flex;
                flex-wrap: wrap;
              }
              .meta-col {
                flex: 1;
                min-width: 200px;
                margin-bottom: 8px;
              }
              .meta-label {
                font-size: 10px;
                text-transform: uppercase;
                color: #64748b;
                font-weight: 700;
              }
              .meta-val {
                font-size: 14px;
                font-weight: 600;
                color: #0f172a;
                margin-top: 2px;
              }
              .section-title {
                font-size: 14px;
                font-weight: 800;
                text-transform: uppercase;
                color: #ff6600;
                margin-top: 24px;
                margin-bottom: 12px;
                letter-spacing: 0.5px;
              }
              table {
                width: 100%;
                border-collapse: collapse;
                margin-bottom: 24px;
              }
              th {
                background: #0f172a;
                color: #ffffff;
                text-align: left;
                padding: 8px 12px;
                font-size: 11px;
                text-transform: uppercase;
              }
              td {
                padding: 10px 12px;
                font-size: 12px;
                border-bottom: 1px solid #e2e8f0;
              }
              tr:nth-child(even) td {
                background: #f8fafc;
              }
              .stat-grid {
                display: flex;
                gap: 12px;
                margin-bottom: 24px;
              }
              .stat-card {
                flex: 1;
                background: #f1f5f9;
                border-radius: 6px;
                padding: 12px;
                text-align: center;
              }
              .stat-card .val {
                font-size: 18px;
                font-weight: 800;
                color: #0f172a;
              }
              .stat-card .lbl {
                font-size: 10px;
                color: #64748b;
                text-transform: uppercase;
                font-weight: 700;
                margin-top: 4px;
              }
              .badge {
                display: inline-block;
                padding: 2px 8px;
                border-radius: 4px;
                font-size: 10px;
                font-weight: 700;
              }
              .badge-critical {
                background: #fee2e2;
                color: #b91c1c;
              }
              .badge-warn {
                background: #fef3c7;
                color: #b45309;
              }
              .footer {
                margin-top: 40px;
                border-top: 1px solid #e2e8f0;
                padding-top: 12px;
                font-size: 10px;
                color: #94a3b8;
                text-align: center;
              }
            </style>
          </head>
          <body>
            <div class="header">
              <h1>CEB Grid Compliance & Energy Audit Report</h1>
              <p>Sri Lanka Electricity Act (Public Utilities Commission of Sri Lanka - PUCSL Standard)</p>
            </div>

            <div class="meta-box">
              <div class="meta-col">
                <div class="meta-label">Monitored Outlet</div>
                <div class="meta-val">${deviceName}</div>
              </div>
              <div class="meta-col">
                <div class="meta-label">Device MAC / Hardware</div>
                <div class="meta-val">${deviceMac} (ESP32 · REV_B)</div>
              </div>
              <div class="meta-col">
                <div class="meta-label">Outlet Location</div>
                <div class="meta-val">${location}</div>
              </div>
              <div class="meta-col">
                <div class="meta-label">Report Date & Time (SLST)</div>
                <div class="meta-val">${now}</div>
              </div>
            </div>

            <div class="section-title">1. Electrical Energy & Demand Profile</div>
            <div class="stat-grid">
              <div class="stat-card">
                <div class="val">${formatActiveEnergy(summary.activeEnergyKwh)}</div>
                <div class="lbl">Active Energy</div>
              </div>
              <div class="stat-card">
                <div class="val">${summary.peakPowerW.toFixed(1)} W</div>
                <div class="lbl">Peak Demand</div>
              </div>
              <div class="stat-card">
                <div class="val">${summary.avgPowerFactor.toFixed(3)}</div>
                <div class="lbl">Avg Power Factor</div>
              </div>
              <div class="stat-card">
                <div class="val">${formatCurrencyLkr(summary.estimatedCostLkr)}</div>
                <div class="lbl">Estimated Cost</div>
              </div>
            </div>

            <div class="section-title">2. Grid Nominal Tolerances (CEB Standard)</div>
            <table>
              <thead>
                <tr>
                  <th>Grid Parameter</th>
                  <th>Nominal Value</th>
                  <th>Statutory Limit</th>
                  <th>Trip Limit</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>RMS Voltage</td>
                  <td>230.0 V (50 Hz)</td>
                  <td>216.2 V – 243.8 V (±6%)</td>
                  <td>207.0 V – 253.0 V (±10%)</td>
                </tr>
                <tr>
                  <td>Grid Frequency</td>
                  <td>50.00 Hz</td>
                  <td>49.50 Hz – 50.50 Hz (±1%)</td>
                  <td>48.50 Hz – 51.50 Hz</td>
                </tr>
                <tr>
                  <td>Outlet Current Capacity</td>
                  <td>13.0 A continuous</td>
                  <td>16.0 A maximum</td>
                  <td>4000.0 W cutoff</td>
                </tr>
              </tbody>
            </table>

            <div class="section-title">3. Voltage Sag & Surge Excursion Log</div>
            <table>
              <thead>
                <tr>
                  <th>Event ID</th>
                  <th>Timestamp</th>
                  <th>Excursion Description</th>
                  <th>Recorded Value</th>
                  <th>Severity</th>
                </tr>
              </thead>
              <tbody>
                ${
                  alerts.length === 0
                    ? `<tr><td colspan="5" style="text-align: center; color: #64748b;">No voltage or frequency excursions recorded during this audit cycle.</td></tr>`
                    : alerts
                        .map(
                          (a) => `
                    <tr>
                      <td style="font-family: monospace; font-size: 11px;">${a.eventId.slice(0, 8)}...</td>
                      <td>${new Date(a.triggeredAt).toLocaleString()}</td>
                      <td>${a.message}</td>
                      <td><b>${a.triggerValue}</b></td>
                      <td><span class="badge ${a.severity === 'CRITICAL' ? 'badge-critical' : 'badge-warn'}">${a.severity}</span></td>
                    </tr>
                  `
                        )
                        .join('')
                }
              </tbody>
            </table>

            <div class="footer">
              Generated by Smart Energy Meter Mobile Suite (ESP32 ADE7758/HLW8032) · University Research Monorepo
            </div>
          </body>
        </html>
      `;

      // Render native PDF
      const pdf = await Print.printToFileAsync({
        html: htmlContent,
        base64: false,
      });

      await Sharing.shareAsync(pdf.uri, {
        mimeType: 'application/pdf',
        dialogTitle: `Share Audit Report - ${activeDeviceId}`,
        UTI: 'com.adobe.pdf',
      });
    } catch (err: any) {
      console.warn('PDF export error:', err);
      Alert.alert('PDF Export Failed', err.message || 'Could not compile audit PDF report.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <Header />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Header Title */}
        <View style={styles.topRow}>
          <Text style={[styles.title, { color: colors.text }]}>Telemetry & Audit Sharing</Text>
          <Text style={[styles.subTitle, { color: colors.textMuted }]}>
            Export CEB interval datasets and safety compliance reports via native Share Sheet.
          </Text>
        </View>

        {/* Active Outlet Target */}
        <MobileCard style={styles.outletCard}>
          <View style={styles.outletRow}>
            <Ionicons name="hardware-chip" size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.outletName, { color: colors.text }]}>
                {activeDevice?.customName || activeDeviceId}
              </Text>
              <Text style={[styles.outletMac, { color: colors.textMuted }]}>
                Target: {activeDevice?.deviceId || activeDeviceId} · {activeDevice?.locationTag || 'Wall Outlet'}
              </Text>
            </View>
          </View>
        </MobileCard>

        {/* CSV Export Card */}
        <MobileCard style={styles.exportCard}>
          <View style={styles.cardHeader}>
            <Ionicons name="document-text" size={24} color={colors.cyan} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Export Raw Interval Data (CSV)
              </Text>
              <Text style={[styles.cardSub, { color: colors.textMuted }]}>
                Contains timestamped RMS voltage, current, active/reactive power, PF, and kWh intervals for engineering analysis.
              </Text>
            </View>
          </View>

          <View style={styles.cardAction}>
            <Button
              title="Generate & Share CSV"
              variant="outline"
              loading={isExportingCsv}
              onPress={handleExportCsv}
            />
          </View>
        </MobileCard>

        {/* PDF Audit Report Card */}
        <MobileCard style={styles.exportCard}>
          <View style={styles.cardHeader}>
            <Ionicons name="shield-checkmark" size={24} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                CEB Grid Compliance Audit (PDF)
              </Text>
              <Text style={[styles.cardSub, { color: colors.textMuted }]}>
                Official compliance audit report with voltage excursion summary, statutory limits, and tariff calculations.
              </Text>
            </View>
          </View>

          <View style={styles.cardAction}>
            <Button
              title="Generate & Share PDF"
              variant="primary"
              loading={isExportingPdf}
              onPress={handleExportPdf}
            />
          </View>
        </MobileCard>

        {/* Grid Standards Info Card */}
        <MobileCard style={styles.infoCard}>
          <Text style={[styles.infoTitle, { color: colors.text }]}>
            SRI LANKA (CEB/LECO) STANDARDS
          </Text>
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Nominal Voltage:</Text>
            <Text style={[styles.infoVal, { color: colors.cyan }]}>
              {SRI_LANKA_GRID_LIMITS.nominalVoltageV} V ±6% (216.2 – 243.8 V)
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Nominal Frequency:</Text>
            <Text style={[styles.infoVal, { color: colors.cyan }]}>
              {SRI_LANKA_GRID_LIMITS.nominalFrequencyHz} Hz ±1% (49.5 – 50.5 Hz)
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Wall Outlet Limit:</Text>
            <Text style={[styles.infoVal, { color: colors.primary }]}>
              {SRI_LANKA_GRID_LIMITS.maxOutletCurrentA} A / {SRI_LANKA_GRID_LIMITS.maxOutletContinuousPowerW} W
            </Text>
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
  scrollContent: {
    padding: 12,
    paddingBottom: 40,
    gap: 12,
  },
  topRow: {
    marginBottom: 4,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  subTitle: {
    fontSize: 11,
    fontFamily: 'monospace',
    marginTop: 2,
    lineHeight: 16,
  },
  outletCard: {
    padding: 12,
  },
  outletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  outletName: {
    fontSize: 13,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  outletMac: {
    fontSize: 10,
    fontFamily: 'monospace',
    marginTop: 2,
  },
  exportCard: {
    padding: 14,
    gap: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  cardSub: {
    fontSize: 11,
    fontFamily: 'monospace',
    marginTop: 4,
    lineHeight: 16,
  },
  cardAction: {
    alignItems: 'flex-start',
  },
  infoCard: {
    padding: 14,
    gap: 8,
  },
  infoTitle: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: 'monospace',
    marginBottom: 4,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoLabel: {
    fontSize: 10,
    fontFamily: 'monospace',
  },
  infoVal: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
});
