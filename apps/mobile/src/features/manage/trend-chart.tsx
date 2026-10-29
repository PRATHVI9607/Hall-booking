import { tz } from '@date-fns/tz';
import { getDateLocale } from '@mantapa/shared';
import { format } from 'date-fns';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useColors } from '@/theme/hooks';
import { fontFamily } from '@/theme/tokens';

import type { MonthBucket } from './trend';

const HEIGHT = 132;
const TOP = 18;
const BOTTOM = 20;

const monthLabel = (month: string) =>
  format(new Date(`${month}-01T00:00:00Z`), 'MMM', { in: tz('UTC'), locale: getDateLocale() });

/**
 * Tiny monthly average-rating bar chart (PRD §4.3 Feedback). Bars scale 0–5★; empty months
 * show a dash. The whole chart is one accessible summary.
 */
export function TrendChart({ data }: { data: MonthBucket[] }) {
  const { t } = useTranslation();
  const c = useColors();
  const [width, setWidth] = useState(0);
  const slot = width / Math.max(1, data.length);
  const barW = Math.min(28, slot * 0.5);
  const plot = HEIGHT - TOP - BOTTOM;

  const summary = data
    .map((b) =>
      b.avg === null
        ? t('feedback.chartNone', { month: monthLabel(b.month) })
        : t('feedback.chartMonth', { month: monthLabel(b.month), avg: b.avg, count: b.count }),
    )
    .join('. ');

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${t('feedback.chartTitle')}. ${summary}`}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ height: HEIGHT }}
    >
      {width > 0 ? (
        <Svg width={width} height={HEIGHT}>
          <Line x1={0} x2={width} y1={TOP + plot} y2={TOP + plot} stroke={c.line} strokeWidth={1} />
          {data.map((b, i) => {
            const cx = slot * i + slot / 2;
            const h = b.avg === null ? 0 : (b.avg / 5) * plot;
            return (
              <G key={b.month}>
                {b.avg === null ? (
                  <SvgText
                    x={cx}
                    y={TOP + plot - 4}
                    fontSize={12}
                    fontFamily={fontFamily}
                    fill={c['ink-muted']}
                    textAnchor="middle"
                  >
                    –
                  </SvgText>
                ) : (
                  <>
                    <Rect
                      x={cx - barW / 2}
                      y={TOP + plot - h}
                      width={barW}
                      height={h}
                      rx={4}
                      fill={b.avg >= 4 ? c.accent : b.avg >= 3 ? c.warn : c.danger}
                    />
                    <SvgText
                      x={cx}
                      y={TOP + plot - h - 4}
                      fontSize={12}
                      fontFamily={fontFamily}
                      fill={c.ink}
                      textAnchor="middle"
                    >
                      {b.avg.toFixed(1)}
                    </SvgText>
                  </>
                )}
                <SvgText
                  x={cx}
                  y={HEIGHT - 4}
                  fontSize={12}
                  fontFamily={fontFamily}
                  fill={c['ink-muted']}
                  textAnchor="middle"
                >
                  {monthLabel(b.month)}
                </SvgText>
              </G>
            );
          })}
        </Svg>
      ) : null}
    </View>
  );
}
