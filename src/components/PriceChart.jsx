import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Path, Line, Circle, Defs, LinearGradient, Stop } from 'react-native-svg';

export default function PriceChart({ points = [], color = '#22C55E', gridColor = 'rgba(128,128,128,0.18)', height = 160 }) {
  const [width, setWidth] = useState(0);

  const values = points
    .map((point) => Number(point?.p))
    .filter((value) => Number.isFinite(value));
  const hasData = values.length > 1;

  let chart = null;
  if (hasData && width > 0) {
    const pad = 8;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || Math.max(max * 0.001, 0.01);

    const coords = values.map((value, index) => ({
      x: pad + (index / (values.length - 1)) * (width - pad * 2),
      y: height - pad - ((value - min) / span) * (height - pad * 2),
    }));

    const line = coords
      .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(2)},${point.y.toFixed(2)}`)
      .join(' ');
    const area = `${line} L ${(width - pad).toFixed(2)},${height} L ${pad},${height} Z`;
    const last = coords[coords.length - 1];

    chart = (
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="priceChartFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity="0.35" />
            <Stop offset="1" stopColor={color} stopOpacity="0.02" />
          </LinearGradient>
        </Defs>
        {[0.25, 0.5, 0.75].map((fraction) => (
          <Line
            key={fraction}
            x1="0"
            y1={height * fraction}
            x2={width}
            y2={height * fraction}
            stroke={gridColor}
            strokeWidth="1"
            strokeDasharray="3 5"
          />
        ))}
        <Path d={area} fill="url(#priceChartFill)" />
        <Path
          d={line}
          stroke={color}
          strokeWidth="2.2"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Circle cx={last.x} cy={last.y} r="3.6" fill={color} />
      </Svg>
    );
  }

  return (
    <View
      style={[styles.wrap, { height }]}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {chart}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', justifyContent: 'center' },
});
