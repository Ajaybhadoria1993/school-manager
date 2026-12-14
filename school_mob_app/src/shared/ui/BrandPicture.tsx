import React from 'react';
import Svg, { Path } from 'react-native-svg';
import { MARK_BOX, MARK_PATHS } from '@/shared/ui/brandMark';

/** The EduCentrex mark, `width` wide, on whatever is behind it (use a light tile: parts of it are dark blue). */
export function BrandPicture({ width }: { width: number }) {
  return (
    <Svg
      width={width}
      height={(width * MARK_BOX.height) / MARK_BOX.width}
      viewBox={`0 0 ${MARK_BOX.width} ${MARK_BOX.height}`}
    >
      {MARK_PATHS.map(path => (
        <Path key={path.fill} d={path.d} fill={path.fill} fillRule="evenodd" />
      ))}
    </Svg>
  );
}
