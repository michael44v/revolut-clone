import React from 'react';
import Svg, { Path } from 'react-native-svg';

const STROKE = {
  fill: 'none',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

// The Revolut "R" mark: a straight stem, a rounded bowl and a diagonal leg.
export function RevolutMark({ size = 24, color = '#000', strokeWidth = 2 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M8.5 20.5V4h4.7a4.75 4.75 0 0 1 0 9.5H8.5"
        stroke={color}
        strokeWidth={strokeWidth}
        {...STROKE}
      />
      <Path
        d="M12.6 13.5l4.9 7"
        stroke={color}
        strokeWidth={strokeWidth}
        {...STROKE}
      />
    </Svg>
  );
}

const HEXAGON = 'M12 2 20.66 7v10L12 22 3.34 17V7z';
const HEXAGON_SECTION = 'M12 12 20.66 7 12 2z';

// The RevPoints mark: a shaded hexagon with one darker section cut into it.
export function RevPointsMark({ size = 24, color = '#000', strokeWidth = 2 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={HEXAGON} fill={color} fillOpacity={0.22} />
      <Path d={HEXAGON_SECTION} fill={color} fillOpacity={0.95} />
      <Path
        d={HEXAGON}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth * 0.85}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

// The Bitcoin "B" mark: a double-bowl B with the bars poking out top and bottom.
export function BitcoinMark({ size = 24, color = '#000', strokeWidth = 2 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M8.5 4h4.6a4 4 0 0 1 0 8H8.5M8.5 12h5.4a4 4 0 0 1 0 8H8.5V4"
        stroke={color}
        strokeWidth={strokeWidth}
        {...STROKE}
      />
      <Path
        d="M11.6 1.8V4M11.6 20v2.2"
        stroke={color}
        strokeWidth={strokeWidth}
        {...STROKE}
      />
    </Svg>
  );
}
