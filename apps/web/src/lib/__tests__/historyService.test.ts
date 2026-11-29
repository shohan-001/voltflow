import { describe, expect, it, vi } from 'vitest';
import {
  selectBucketForRange,
  getSafeBucket,
  calculateEnergyMetrics,
  insertGapsIntoHistory,
  sanitizeCsvCell,
  generateHistoryCsv,
  buildCsvFilename,
  mapHistoryError,
  calculateGridQuality,
  fetchHistoryRpc,
  downsampleHistory,
  HistoryRow,
  BUCKET_LIMITS_MS,
} from '../historyService';

describe('historyService: Bucket Selection & Safety Limits', () => {
  it('selects 1m for ranges up to 3 hours', () => {
    const from = new Date('2026-11-15T12:00:00Z');
    const to = new Date('2026-11-15T14:30:00Z'); // 2.5 hours
    expect(selectBucketForRange(from, to)).toBe('1m');
  });

  it('selects 5m for ranges between 3 hours and 7 days (e.g. 24h, 7d)', () => {
    const from = new Date('2026-11-15T00:00:00Z');
    const to24h = new Date('2026-11-16T00:00:00Z'); // 24 hours
    const to7d = new Date('2026-11-22T00:00:00Z'); // 7 days
    expect(selectBucketForRange(from, to24h)).toBe('5m');
    expect(selectBucketForRange(from, to7d)).toBe('5m');
  });

  it('selects 1h for ranges between 7 days and 90 days (e.g. 30d, 90d)', () => {
    const from = new Date('2026-11-01T00:00:00Z');
    const to30d = new Date('2026-12-01T00:00:00Z'); // 30 days
    const to90d = new Date('2027-01-30T00:00:00Z'); // 90 days
    expect(selectBucketForRange(from, to30d)).toBe('1h');
    expect(selectBucketForRange(from, to90d)).toBe('1h');
  });

  it('selects 1d for ranges greater than 90 days', () => {
    const from = new Date('2026-01-01T00:00:00Z');
    const to180d = new Date('2026-07-01T00:00:00Z'); // ~181 days
    expect(selectBucketForRange(from, to180d)).toBe('1d');
  });

  it('ensures getSafeBucket never exceeds PostgreSQL server limits', () => {
    const from = new Date('2026-11-01T00:00:00Z');
    // 5 days: exceeds 1m limit (3 days), must downgrade to 5m
    const to5d = new Date('2026-11-06T00:00:00Z');
    expect(getSafeBucket('1m', from, to5d)).toBe('5m');

    // 20 days: exceeds 5m limit (14 days), must downgrade to 1h
    const to20d = new Date('2026-11-21T00:00:00Z');
    expect(getSafeBucket('5m', from, to20d)).toBe('1h');
    expect(getSafeBucket('1m', from, to20d)).toBe('1h');

    // 120 days: exceeds 1h limit (90 days), must downgrade to 1d
    const to120d = new Date('2027-03-01T00:00:00Z');
    expect(getSafeBucket('1h', from, to120d)).toBe('1d');
    expect(getSafeBucket('1m', from, to120d)).toBe('1d');
  });
});

describe('historyService: Energy Deltas & Counter Reset Handling', () => {
  it('correctly calculates energy differences from consecutive cumulative counters', () => {
    const mockRows: HistoryRow[] = [
      {
        bucket: '2026-11-15T10:00:00Z',
        active_energy_last: 100.5,
        reactive_energy_last: 20.0,
        voltage_avg: 230,
        voltage_min: 228,
        voltage_max: 232,
        current_avg: 4.5,
        current_min: 4.0,
        current_max: 5.0,
        active_power_avg: 1000,
        active_power_min: 900,
        active_power_max: 1100,
        apparent_power_avg: 1035,
        reactive_power_avg: 250,
        power_factor_avg: 0.965,
        frequency_avg: 50.01,
        sample_count: 60,
      },
      {
        bucket: '2026-11-15T11:00:00Z',
        active_energy_last: 102.0, // delta = 1.5 kWh
        reactive_energy_last: 20.4, // delta = 0.4 kVArh
        voltage_avg: 230,
        voltage_min: 228,
        voltage_max: 232,
        current_avg: 5.0,
        current_min: 4.5,
        current_max: 5.5,
        active_power_avg: 1200,
        active_power_min: 1000,
        active_power_max: 1500, // Peak power
        apparent_power_avg: 1250,
        reactive_power_avg: 300,
        power_factor_avg: 0.96,
        frequency_avg: 49.98,
        sample_count: 60,
      },
      {
        bucket: '2026-11-15T12:00:00Z',
        active_energy_last: 103.8, // delta = 1.8 kWh
        reactive_energy_last: 20.9, // delta = 0.5 kVArh
        voltage_avg: 231,
        voltage_min: 229,
        voltage_max: 233,
        current_avg: 4.0,
        current_min: 3.5,
        current_max: 4.5,
        active_power_avg: 900,
        active_power_min: 800,
        active_power_max: 1000,
        apparent_power_avg: 940,
        reactive_power_avg: 200,
        power_factor_avg: 0.957,
        frequency_avg: 50.02,
        sample_count: 60,
      },
    ];

    const result = calculateEnergyMetrics(mockRows, 50.0);
    expect(result.intervals).toHaveLength(2);
    expect(result.intervals[0].activeEnergyDeltaKwh).toBeCloseTo(1.5, 4);
    expect(result.intervals[1].activeEnergyDeltaKwh).toBeCloseTo(1.8, 4);
    expect(result.totalActiveEnergyKwh).toBeCloseTo(3.3, 4);
    expect(result.totalReactiveEnergyKvarh).toBeCloseTo(0.9, 4);
    expect(result.peakActivePowerW).toBe(1500);
    expect(result.peakActivePowerTime).toBe('2026-11-15T11:00:00Z');
    expect(result.hasCounterReset).toBe(false);
    expect(result.counterResetCount).toBe(0);
    // Cost estimate at flat rate: 3.3 kWh * 50 = 165 LKR
    expect(result.estimatedCostLkr).toBeCloseTo(165.0, 2);
  });

  it('handles energy counter reset by treating negative delta as 0 and setting flag', () => {
    const mockRowsWithReset: HistoryRow[] = [
      {
        bucket: '2026-11-15T10:00:00Z',
        active_energy_last: 500.0,
        reactive_energy_last: 100.0,
        voltage_avg: 230,
        voltage_min: 230,
        voltage_max: 230,
        current_avg: 5,
        current_min: 5,
        current_max: 5,
        active_power_avg: 1000,
        active_power_min: 1000,
        active_power_max: 1000,
        apparent_power_avg: 1000,
        reactive_power_avg: 0,
        power_factor_avg: 1.0,
        frequency_avg: 50.0,
        sample_count: 60,
      },
      {
        bucket: '2026-11-15T11:00:00Z',
        // Energy counter reset occurred here (e.g. wiped to 0.5 kWh after bench restart)
        active_energy_last: 0.5,
        reactive_energy_last: 0.1,
        voltage_avg: 230,
        voltage_min: 230,
        voltage_max: 230,
        current_avg: 5,
        current_min: 5,
        current_max: 5,
        active_power_avg: 1000,
        active_power_min: 1000,
        active_power_max: 1000,
        apparent_power_avg: 1000,
        reactive_power_avg: 0,
        power_factor_avg: 1.0,
        frequency_avg: 50.0,
        sample_count: 60,
      },
      {
        bucket: '2026-11-15T12:00:00Z',
        active_energy_last: 2.5, // delta = 2.0 kWh
        reactive_energy_last: 0.4, // delta = 0.3 kVArh
        voltage_avg: 230,
        voltage_min: 230,
        voltage_max: 230,
        current_avg: 5,
        current_min: 5,
        current_max: 5,
        active_power_avg: 1000,
        active_power_min: 1000,
        active_power_max: 1000,
        apparent_power_avg: 1000,
        reactive_power_avg: 0,
        power_factor_avg: 1.0,
        frequency_avg: 50.0,
        sample_count: 60,
      },
    ];

    const result = calculateEnergyMetrics(mockRowsWithReset, 40.0);
    expect(result.hasCounterReset).toBe(true);
    expect(result.counterResetCount).toBe(1);
    expect(result.intervals[0].wasReset).toBe(true);
    expect(result.intervals[0].activeEnergyDeltaKwh).toBe(0);
    expect(result.intervals[1].wasReset).toBe(false);
    expect(result.intervals[1].activeEnergyDeltaKwh).toBeCloseTo(2.0, 4);
    expect(result.totalActiveEnergyKwh).toBeCloseTo(2.0, 4);
    // 2.0 kWh * 40 = 80 LKR
    expect(result.estimatedCostLkr).toBeCloseTo(80.0, 2);
  });
});

describe('historyService: Gap Handling in Time Series', () => {
  it('detects missing periods and inserts null rows without interpolating across gaps', () => {
    const rows: HistoryRow[] = [
      {
        bucket: '2026-11-15T10:00:00Z',
        voltage_avg: 230,
        voltage_min: 228,
        voltage_max: 232,
        current_avg: 5,
        current_min: 5,
        current_max: 5,
        active_power_avg: 1000,
        active_power_min: 1000,
        active_power_max: 1000,
        apparent_power_avg: 1000,
        reactive_power_avg: 0,
        power_factor_avg: 1,
        frequency_avg: 50,
        active_energy_last: 10,
        reactive_energy_last: 2,
        sample_count: 60,
      },
      // Missing 10:01:00Z to 10:04:00Z (a 5-minute gap in 1m bucket)
      {
        bucket: '2026-11-15T10:05:00Z',
        voltage_avg: 231,
        voltage_min: 229,
        voltage_max: 233,
        current_avg: 5,
        current_min: 5,
        current_max: 5,
        active_power_avg: 1000,
        active_power_min: 1000,
        active_power_max: 1000,
        apparent_power_avg: 1000,
        reactive_power_avg: 0,
        power_factor_avg: 1,
        frequency_avg: 50,
        active_energy_last: 10.2,
        reactive_energy_last: 2.1,
        sample_count: 60,
      },
    ];

    const withGaps = insertGapsIntoHistory(rows, '1m');
    // Original rows + 1 inserted null gap row
    expect(withGaps).toHaveLength(3);
    expect(withGaps[1].voltage_avg).toBeNull();
    expect(withGaps[1].active_power_avg).toBeNull();
    expect(withGaps[1].bucket).toBe('2026-11-15T10:01:00.000Z');
  });

  it('does not insert gaps when timestamps are continuous within bucket interval', () => {
    const rows: HistoryRow[] = [
      {
        bucket: '2026-11-15T10:00:00Z',
        voltage_avg: 230,
        voltage_min: 228,
        voltage_max: 232,
        current_avg: 5,
        current_min: 5,
        current_max: 5,
        active_power_avg: 1000,
        active_power_min: 1000,
        active_power_max: 1000,
        apparent_power_avg: 1000,
        reactive_power_avg: 0,
        power_factor_avg: 1,
        frequency_avg: 50,
        active_energy_last: 10,
        reactive_energy_last: 2,
        sample_count: 60,
      },
      {
        bucket: '2026-11-15T10:01:00Z', // exactly 60 seconds later
        voltage_avg: 230,
        voltage_min: 228,
        voltage_max: 232,
        current_avg: 5,
        current_min: 5,
        current_max: 5,
        active_power_avg: 1000,
        active_power_min: 1000,
        active_power_max: 1000,
        apparent_power_avg: 1000,
        reactive_power_avg: 0,
        power_factor_avg: 1,
        frequency_avg: 50,
        active_energy_last: 10.02,
        reactive_energy_last: 2.01,
        sample_count: 60,
      },
    ];

    const withGaps = insertGapsIntoHistory(rows, '1m');
    expect(withGaps).toHaveLength(2);
  });
});

describe('historyService: CSV Export & Formula Injection Protection', () => {
  it('neutralizes CSV formula injection prefixes (=, +, -, @) with a single quote', () => {
    expect(sanitizeCsvCell('=SUM(A1:A10)')).toBe("'=SUM(A1:A10)");
    expect(sanitizeCsvCell('+12345')).toBe("'+12345");
    expect(sanitizeCsvCell('-54321')).toBe("'-54321");
    expect(sanitizeCsvCell('@admin')).toBe("'@admin");
    expect(sanitizeCsvCell('  =SUM(A1:A10)')).toBe("'  =SUM(A1:A10)");
    expect(sanitizeCsvCell('\tcell')).toBe("'\tcell");
    // When formula also contains double quotes, it is both prefixed with ' and RFC 4180 quoted
    expect(sanitizeCsvCell('=cmd|"/C calc"!A0')).toBe('"\'=cmd|""/C calc""!A0"');
  });

  it('escapes cells containing commas, double quotes, and newlines', () => {
    expect(sanitizeCsvCell('Living Room, Outlet 1')).toBe('"Living Room, Outlet 1"');
    expect(sanitizeCsvCell('Model "A" Bench')).toBe('"Model ""A"" Bench"');
    expect(sanitizeCsvCell('Line1\nLine2')).toBe('"Line1\nLine2"');
  });

  it('enforces row limit of 50,000 and throws a clear error if exceeded', () => {
    const fakeRows = new Array(50001).fill({
      bucket: '2026-11-15T10:00:00Z',
      voltage_avg: 230,
      voltage_min: 230,
      voltage_max: 230,
      current_avg: 1,
      current_min: 1,
      current_max: 1,
      active_power_avg: 230,
      active_power_min: 230,
      active_power_max: 230,
      apparent_power_avg: 230,
      reactive_power_avg: 0,
      power_factor_avg: 1,
      frequency_avg: 50,
      active_energy_last: 1,
      reactive_energy_last: 0,
      sample_count: 60,
    });

    expect(() => generateHistoryCsv(fakeRows, 50000)).toThrow(
      /CSV export limit exceeded: loaded dataset contains 50,001 rows/
    );
  });

  it('generates headers with electrical units and UTC + Local timestamps', () => {
    const sampleRows: HistoryRow[] = [
      {
        bucket: '2026-11-15T12:00:00Z',
        voltage_avg: 230.12,
        voltage_min: 228.5,
        voltage_max: 231.8,
        current_avg: 4.123,
        current_min: 3.9,
        current_max: 4.5,
        active_power_avg: 948.5,
        active_power_min: 890.0,
        active_power_max: 1040.0,
        apparent_power_avg: 950.0,
        reactive_power_avg: 50.0,
        power_factor_avg: 0.998,
        frequency_avg: 50.01,
        active_energy_last: 12.3456,
        reactive_energy_last: 1.2345,
        sample_count: 60,
      },
    ];

    const csv = generateHistoryCsv(sampleRows);
    const lines = csv.split('\r\n');
    expect(lines[0]).toContain('Timestamp (UTC),Timestamp (Local),Voltage Avg (V)');
    expect(lines[0]).toContain('Active Power Avg (W)');
    expect(lines[0]).toContain('Active Energy Last (kWh)');
    expect(lines[1]).toContain('2026-11-15T12:00:00Z');
    expect(lines[1]).toContain('230.12');
  });

  it('builds standard filename voltflow_<deviceId>_<from>_<to>.csv', () => {
    const from = new Date('2026-11-15T00:00:00Z');
    const to = new Date('2026-11-15T23:59:59Z');
    const filename = buildCsvFilename('e83dc1941aa4', from, to);
    expect(filename).toMatch(/^voltflow_e83dc1941aa4_2026-11-15T00-00-00-000Z_2026-11-15T23-59-59-000Z\.csv$/);
  });
});

describe('historyService: Error Mapping', () => {
  it('maps PostgreSQL range guard errors to clear guidance', () => {
    const err = {
      message: 'Range too large for 1m bucket: requested 4 days exceeds max allowed 3 days.',
    };
    expect(mapHistoryError(err)).toContain(
      'The requested time range is too large for the selected resolution.'
    );
  });

  it('maps invalid time range errors', () => {
    const err = {
      message: 'Invalid time range: p_from (2026-11-15) must be strictly before p_to (2026-11-14).',
    };
    expect(mapHistoryError(err)).toBe('Start time must be strictly before end time.');
  });

  it('maps RLS permission denied and unapproved membership', () => {
    const err = { message: 'permission denied for table readings_1m' };
    expect(mapHistoryError(err)).toContain('You are not an approved member of this device.');
    expect(mapHistoryError(null, 'pending')).toBe(
      'Your device membership is pending approval from the owner.'
    );
    expect(mapHistoryError(null, 'rejected')).toBe(
      'You are not an approved member of this device. Please request access or contact the device owner.'
    );
  });
});

describe('historyService: Grid Quality Analysis (1-minute rollups)', () => {
  it('accurately counts statutory voltage & frequency violations and safety excursions', () => {
    const rows: HistoryRow[] = [
      // Normal reading
      {
        bucket: '2026-11-15T10:00:00Z',
        voltage_avg: 230,
        voltage_min: 228,
        voltage_max: 232,
        current_avg: 5,
        current_min: 5,
        current_max: 5,
        active_power_avg: 1000,
        active_power_min: 1000,
        active_power_max: 1000,
        apparent_power_avg: 1000,
        reactive_power_avg: 0,
        power_factor_avg: 1,
        frequency_avg: 50.0,
        active_energy_last: 10,
        reactive_energy_last: 0,
        sample_count: 60,
      },
      // Voltage below statutory limit 216.2 V (e.g. 215 V) but above 207 V sag
      {
        bucket: '2026-11-15T10:01:00Z',
        voltage_avg: 215,
        voltage_min: 214,
        voltage_max: 216,
        current_avg: 5,
        current_min: 5,
        current_max: 5,
        active_power_avg: 1000,
        active_power_min: 1000,
        active_power_max: 1000,
        apparent_power_avg: 1000,
        reactive_power_avg: 0,
        power_factor_avg: 1,
        frequency_avg: 50.0,
        active_energy_last: 10.1,
        reactive_energy_last: 0,
        sample_count: 60,
      },
      // Severe voltage sag below 207 V
      {
        bucket: '2026-11-15T10:02:00Z',
        voltage_avg: 204,
        voltage_min: 202,
        voltage_max: 206,
        current_avg: 5,
        current_min: 5,
        current_max: 5,
        active_power_avg: 1000,
        active_power_min: 1000,
        active_power_max: 1000,
        apparent_power_avg: 1000,
        reactive_power_avg: 0,
        power_factor_avg: 1,
        frequency_avg: 50.0,
        active_energy_last: 10.2,
        reactive_energy_last: 0,
        sample_count: 60,
      },
      // Voltage surge above 253 V
      {
        bucket: '2026-11-15T10:03:00Z',
        voltage_avg: 254,
        voltage_min: 252,
        voltage_max: 256,
        current_avg: 5,
        current_min: 5,
        current_max: 5,
        active_power_avg: 1000,
        active_power_min: 1000,
        active_power_max: 1000,
        apparent_power_avg: 1000,
        reactive_power_avg: 0,
        power_factor_avg: 1,
        frequency_avg: 50.0,
        active_energy_last: 10.3,
        reactive_energy_last: 0,
        sample_count: 60,
      },
      // Frequency violation outside 49.50 - 50.50 Hz
      {
        bucket: '2026-11-15T10:04:00Z',
        voltage_avg: 230,
        voltage_min: 228,
        voltage_max: 232,
        current_avg: 5,
        current_min: 5,
        current_max: 5,
        active_power_avg: 1000,
        active_power_min: 1000,
        active_power_max: 1000,
        apparent_power_avg: 1000,
        reactive_power_avg: 0,
        power_factor_avg: 1,
        frequency_avg: 49.35, // below 49.50 Hz
        active_energy_last: 10.4,
        reactive_energy_last: 0,
        sample_count: 60,
      },
    ];

    const quality = calculateGridQuality(rows);
    expect(quality.totalRollups).toBe(5);
    // Rows 1, 2, 3 left the 216.2 - 243.8 V band (3 minutes)
    expect(quality.voltageOutOfBandMinutes).toBe(3);
    // Row 2 min < 207 V (1 minute)
    expect(quality.voltageSagMinutes).toBe(1);
    // Row 3 max > 253 V (1 minute)
    expect(quality.voltageSurgeMinutes).toBe(1);
    // Row 4 frequency < 49.50 Hz (1 minute)
    expect(quality.frequencyOutOfBandMinutes).toBe(1);
  });
});

describe('historyService: Downsampling', () => {
  it('preserves min and max extremes when downsampling large datasets', () => {
    const manyRows: HistoryRow[] = [];
    for (let i = 0; i < 3000; i++) {
      manyRows.push({
        bucket: new Date(1700000000000 + i * 60000).toISOString(),
        voltage_avg: 230,
        voltage_min: i === 1500 ? 190 : 225, // Extreme sag at index 1500
        voltage_max: i === 2000 ? 260 : 235, // Extreme surge at index 2000
        current_avg: 2,
        current_min: 1,
        current_max: 3,
        active_power_avg: 460,
        active_power_min: 400,
        active_power_max: 500,
        apparent_power_avg: 460,
        reactive_power_avg: 0,
        power_factor_avg: 1,
        frequency_avg: 50,
        active_energy_last: i * 0.01,
        reactive_energy_last: 0,
        sample_count: 60,
      });
    }

    const downsampled = downsampleHistory(manyRows, 1500);
    expect(downsampled.length).toBeLessThanOrEqual(1500);

    const minVoltage = Math.min(...downsampled.map((r) => r.voltage_min!).filter(Boolean));
    const maxVoltage = Math.max(...downsampled.map((r) => r.voltage_max!).filter(Boolean));

    // The extreme sag (190V) and surge (260V) are preserved
    expect(minVoltage).toBe(190);
    expect(maxVoltage).toBe(260);
  });
});

describe('historyService: Supabase RPC Calling', () => {
  it('calls get_history RPC with exact parameter names p_device, p_from, p_to, p_bucket', async () => {
    const mockRpc = vi.fn().mockResolvedValue({
      data: [
        {
          bucket: '2026-11-15T12:00:00Z',
          voltage_avg: '230.50',
          voltage_min: '228.00',
          voltage_max: '232.00',
          current_avg: '4.500',
          current_min: '4.000',
          current_max: '5.000',
          active_power_avg: '1000.00',
          active_power_min: '900.00',
          active_power_max: '1100.00',
          apparent_power_avg: '1035.00',
          reactive_power_avg: '-250.00', // verify magnitude conversion
          power_factor_avg: '0.965',
          frequency_avg: '50.01',
          active_energy_last: '100.5000',
          reactive_energy_last: '20.0000',
          sample_count: '60',
        },
      ],
      error: null,
    });

    const mockSupabase = { rpc: mockRpc };
    const from = new Date('2026-11-15T10:00:00Z');
    const to = new Date('2026-11-15T12:00:00Z');

    const result = await fetchHistoryRpc(mockSupabase, {
      deviceId: 'e83dc1941aa4',
      from,
      to,
      bucket: '1m',
    });

    expect(mockRpc).toHaveBeenCalledWith('get_history', {
      p_device: 'e83dc1941aa4',
      p_from: from.toISOString(),
      p_to: to.toISOString(),
      p_bucket: '1m',
    });

    expect(result).toHaveLength(1);
    expect(result[0].voltage_avg).toBe(230.5);
    // PZEM reactive power magnitude only (never signed)
    expect(result[0].reactive_power_avg).toBe(250.0);
    expect(result[0].sample_count).toBe(60);
  });
});
