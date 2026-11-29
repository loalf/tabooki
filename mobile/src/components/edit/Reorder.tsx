import { GripVertical } from 'lucide-react-native';
import { createContext, useContext, useLayoutEffect } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { colors } from '@/theme';

type Drag = {
  heights: SharedValue<number[]>;
  /** How many rows there are now (heights may still hold a deleted one's). */
  count: SharedValue<number>;
  /** The row being dragged, -1 when none. */
  from: SharedValue<number>;
  dy: SharedValue<number>;
  onDrop: (from: number, to: number) => void;
};

const DragContext = createContext<Drag | null>(null);

/** Where a row dragged `dy` points from `from` would land, past half of each row it crosses. */
function landing(heights: number[], count: number, from: number, dy: number): number {
  'worklet';
  let to = from;
  let crossed = 0;
  if (dy > 0) {
    for (let i = from + 1; i < count; i++) {
      const h = heights[i] ?? 0;
      if (dy <= crossed + h / 2) break;
      crossed += h;
      to = i;
    }
  } else {
    for (let i = from - 1; i >= 0; i--) {
      const h = heights[i] ?? 0;
      if (-dy <= crossed + h / 2) break;
      crossed += h;
      to = i;
    }
  }
  return to;
}

/**
 * A list whose rows move by dragging their grip ("⠿"): the row follows the finger and the others
 * make room. `onMove` gets the old and new places once it's let go; `version` should change with
 * the order (e.g. the rows' ids joined), so the offsets are cleared once the new order is drawn.
 */
export function ReorderList({
  onMove,
  version,
  count: rows,
  children,
}: {
  onMove: (from: number, to: number) => void;
  version: string;
  count: number;
  children: React.ReactNode;
}) {
  const heights = useSharedValue<number[]>([]);
  const count = useSharedValue(rows);
  const from = useSharedValue(-1);
  const dy = useSharedValue(0);
  useLayoutEffect(() => {
    from.value = -1;
    dy.value = 0;
    count.value = rows;
  }, [version, rows, from, dy, count]);
  const onDrop = (a: number, b: number) => {
    if (a === b) {
      from.value = -1;
      dy.value = 0;
    } else onMove(a, b);
  };
  return <DragContext.Provider value={{ heights, count, from, dy, onDrop }}>{children}</DragContext.Provider>;
}

/** One row of a ReorderList: measures itself and moves while it or another row is dragged. */
export function ReorderRow({ index, children }: { index: number; children: React.ReactNode }) {
  const drag = useContext(DragContext)!;
  const { heights, count, from, dy } = drag;
  const style = useAnimatedStyle(() => {
    const f = from.value;
    if (f < 0) return { transform: [{ translateY: 0 }], zIndex: 0, opacity: 1 };
    if (f === index) return { transform: [{ translateY: dy.value }], zIndex: 10, opacity: 0.92 };
    const to = landing(heights.value, count.value, f, dy.value);
    const h = heights.value[f] ?? 0;
    const shift = f < to && index > f && index <= to ? -h : to < f && index >= to && index < f ? h : 0;
    return { transform: [{ translateY: withTiming(shift, { duration: 140 }) }], zIndex: 0, opacity: 1 };
  });
  return (
    <Animated.View
      style={style}
      onLayout={(e) => {
        // On the UI thread, one after another: rows measured in the same frame don't undo each other.
        const h = e.nativeEvent.layout.height;
        heights.modify((list) => {
          'worklet';
          list[index] = h;
          return list;
        });
      }}>
      {children}
    </Animated.View>
  );
}

/** The grip a row is dragged by. */
export function Grip({ index, label }: { index: number; label: string }) {
  const { heights, count, from, dy, onDrop } = useContext(DragContext)!;
  const pan = usePanGesture({
    minDistance: 2,
    onActivate: () => {
      'worklet';
      from.value = index;
      dy.value = 0;
    },
    onUpdate: (e) => {
      'worklet';
      dy.value = e.translationY;
    },
    onDeactivate: () => {
      'worklet';
      const f = from.value;
      if (f < 0) return;
      scheduleOnRN(onDrop, f, landing(heights.value, count.value, f, dy.value));
    },
  });
  return (
    <GestureDetector gesture={pan}>
      <View hitSlop={10} accessibilityLabel={label} style={{ paddingVertical: 4 }}>
        <GripVertical size={16} color={colors.line} strokeWidth={2.5} />
      </View>
    </GestureDetector>
  );
}

/** Moves one item of a list from one place to another. */
export function move<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
