import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Line, Path, Polygon, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../../context/ThemeContext';
import { MobileCard } from '../ui/MobileCard';

interface PowerTriangleProps {
  pActive: number;
  qReactive: number;
  sApparent: number;
  powerFactor: number;
  width?: number;
}

export function PowerTriangle({
  pActive,
  qReactive,
  sApparent,
  powerFactor,
  width = 340,
}: PowerTriangleProps) {
  const { colors } = useTheme();

  const clampedPf = Math.min(Math.max(Math.abs(powerFactor), 0), 1);
  const thetaRad = Math.acos(clampedPf);
  const thetaDeg = (thetaRad * 180) / Math.PI;

  const isInductive = qReactive >= 0;
  const isPureResistive = Math.abs(qReactive) < 5 || clampedPf >= 0.998;

  const chartWidth = Math.max(width - 32, 280);
  const chartHeight = 140;

  const x0 = 35;
  const y0 = isInductive ? chartHeight - 25 : 25;

  const maxVectorWidth = chartWidth - 85;
  const maxVectorHeight = chartHeight - 50;

  const visualP = Math.max(50, Math.min(maxVectorWidth, maxVectorWidth * Math.cos(thetaRad)));
  const visualQ = Math.max(isPureResistive ? 0 : 20, Math.min(maxVectorHeight, visualP * Math.tan(thetaRad)));

  const cornerX = x0 + visualP;
  const cornerY = y0;
  const tipX = cornerX;
  const tipY = isInductive ? y0 - visualQ : y0 + visualQ;

  // Arc path for theta
  const arcRadius = 24;
  const arcEndX = x0 + arcRadius * Math.cos(thetaRad);
  const arcEndY = isInductive
    ? y0 - arcRadius * Math.sin(thetaRad)
    : y0 + arcRadius * Math.sin(thetaRad);

  const arcSweep = isInductive ? 0 : 1;
  const arcPath = !isPureResistive
    ? `M ${x0 + arcRadius} ${y0} A ${arcRadius} ${arcRadius} 0 0 ${arcSweep} ${arcEndX} ${arcEndY}`
    : '';

  return (
    <MobileCard glow="orange" style={styles.card}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={[styles.badge, { color: colors.primary, backgroundColor: 'rgba(255, 102, 0, 0.12)' }]}>
            P · Q · S
          </Text>
          <Text style={[styles.title, { color: colors.text }]}>Power Triangle (PF: {clampedPf.toFixed(3)})</Text>
        </View>
        <Text
          style={[
            styles.quadrantTag,
            {
              color: isPureResistive ? colors.emerald : isInductive ? colors.primary : colors.cyan,
            },
          ]}
        >
          {isPureResistive ? 'Unity' : isInductive ? '+Q Lag' : '-Q Lead'}
        </Text>
      </View>

      <View style={[styles.svgWrapper, { backgroundColor: '#070A0F', borderColor: colors.border }]}>
        <Svg width={chartWidth} height={chartHeight}>
          {/* Axis Guide */}
          <Line x1={x0 - 10} y1={y0} x2={chartWidth - 10} y2={y0} stroke="#1E293B" strokeWidth="1" strokeDasharray="3 3" />

          {/* Theta Arc */}
          {!isPureResistive && arcPath && (
            <>
              <Path d={arcPath} fill="none" stroke="#FFB300" strokeWidth="1.5" />
              <SvgText
                x={x0 + arcRadius + 4}
                y={isInductive ? y0 - 6 : y0 + 14}
                fill="#FFB300"
                fontSize="9"
                fontFamily="monospace"
                fontWeight="bold"
              >
                {thetaDeg.toFixed(1)}°
              </SvgText>
            </>
          )}

          {/* Active Power P (Horizontal - Orange) */}
          <Line x1={x0} y1={y0} x2={cornerX} y2={cornerY} stroke="#FF6600" strokeWidth="3" strokeLinecap="round" />
          <Polygon
            points={`${cornerX},${cornerY} ${cornerX - 5},${cornerY - 3} ${cornerX - 5},${cornerY + 3}`}
            fill="#FF6600"
          />

          {/* Reactive Power Q (Vertical - Cyan) */}
          {!isPureResistive && (
            <>
              <Line x1={cornerX} y1={cornerY} x2={tipX} y2={tipY} stroke="#00E5FF" strokeWidth="3" strokeLinecap="round" />
              <Polygon
                points={
                  isInductive
                    ? `${tipX},${tipY} ${tipX - 3},${tipY + 5} ${tipX + 3},${tipY + 5}`
                    : `${tipX},${tipY} ${tipX - 3},${tipY - 5} ${tipX + 3},${tipY - 5}`
                }
                fill="#00E5FF"
              />
            </>
          )}

          {/* Apparent Power S (Hypotenuse - Emerald) */}
          <Line x1={x0} y1={y0} x2={tipX} y2={tipY} stroke="#00E676" strokeWidth="2" strokeDasharray="4 2" strokeLinecap="round" />

          {/* Vector labels */}
          <SvgText
            x={x0 + visualP / 2}
            y={isInductive ? y0 + 13 : y0 - 6}
            textAnchor="middle"
            fill="#FF6600"
            fontSize="9"
            fontFamily="monospace"
            fontWeight="bold"
          >
            P: {pActive.toFixed(0)}W
          </SvgText>

          {!isPureResistive && (
            <SvgText
              x={cornerX + 6}
              y={(cornerY + tipY) / 2 + 3}
              fill="#00E5FF"
              fontSize="9"
              fontFamily="monospace"
              fontWeight="bold"
            >
              Q: {qReactive.toFixed(0)}var
            </SvgText>
          )}
        </Svg>
      </View>

      <View style={styles.footerRow}>
        <Text style={[styles.footerMetric, { color: '#FF6600' }]}>P: {pActive.toFixed(1)} W</Text>
        <Text style={[styles.footerMetric, { color: '#00E5FF' }]}>Q: {qReactive.toFixed(1)} var</Text>
        <Text style={[styles.footerMetric, { color: '#00E676' }]}>S: {sApparent.toFixed(1)} VA</Text>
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
  quadrantTag: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  svgWrapper: {
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 6,
    alignItems: 'center',
    overflow: 'hidden',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  footerMetric: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
});
