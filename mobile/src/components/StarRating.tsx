import { Star } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors } from '@/theme';

/** Five outline stars to tap a rating (1–5); the chosen ones fill in yolk. */
export function StarRating({ label, onRate, disabled }: { label: string; onRate: (rating: number) => void; disabled?: boolean }) {
  const [value, setValue] = useState(0);
  return (
    <View style={styles.row} accessibilityRole="adjustable" accessibilityLabel={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable
          key={n}
          disabled={disabled}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${n}/5`}
          onPress={() => {
            setValue(n);
            onRate(n);
          }}>
          <Star
            size={22}
            strokeWidth={2}
            color={n <= value ? colors.ink : colors.muted}
            fill={n <= value ? colors.yolk : 'transparent'}
          />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', gap: 6 } });
