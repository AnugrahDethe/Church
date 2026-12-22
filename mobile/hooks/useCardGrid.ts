import { useCallback, useState } from 'react';
import { type LayoutChangeEvent, useWindowDimensions } from 'react-native';

// Measure the grid itself so parent padding, tablet limits and split-screen are respected.
export function gridItemWidth(width: number, fontScale: number, maxColumns: 2 | 3 | 4) {
  const gap = 12;
  const minWidth = (maxColumns === 2 ? 164 : 136) * Math.max(1, fontScale);
  const fits = Math.floor((width + gap) / (minWidth + gap));
  const columns = fits >= maxColumns ? maxColumns : fits >= 2 ? 2 : 1;
  return Math.floor((width - gap * (columns - 1)) / columns);
}

export function useCardGrid(maxColumns: 2 | 3 | 4) {
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setWidth(event.nativeEvent.layout.width);
  }, []);
  return { onLayout, itemWidth: width ? gridItemWidth(width, fontScale, maxColumns) : '100%' as const };
}
