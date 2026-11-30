import { BellRing, Square, Timer as TimerIcon, X } from 'lucide-react-native';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { formatClock, formatDuration, type StepTimer } from '@/lib/cook';
import type { Timer } from '@/lib/cookSession';
import { colors, fonts } from '@/theme';

/** "⏱ 10 min · Empezar" under a step: a timer the step mentions, not started yet. */
export function TimerChip({ timer, onStart }: { timer: StepTimer; onStart: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable
      onPress={onStart}
      style={({ pressed }) => [styles.chip, pressed && { opacity: 0.7 }]}
      accessibilityRole="button"
      accessibilityLabel={t('cook.startTimer', { time: formatDuration(timer.seconds) })}>
      <TimerIcon size={18} color={colors.ink} strokeWidth={2.25} />
      <Text style={styles.chipTime}>{formatDuration(timer.seconds)}</Text>
      <Text style={styles.chipDot}>·</Text>
      <Text style={styles.chipStart}>{t('cook.start')}</Text>
    </Pressable>
  );
}

/** A timer in the dock; `dish` names the other dish of a two-dish meal when it's that one's. */
export type DockTimer = Timer & { dish?: string };

/**
 * The timers going, in the corner over the step buttons, the same on every step: the countdown
 * (■ stops it) or, once it's up, "¡Tiempo!" in paprika (× clears it). Each says which step it's from.
 * Bottom-up, so the first one stays in the corner. Cooking two dishes, both dishes' are here.
 */
export function TimerDock({ timers, now, onStop, bottom }: { timers: DockTimer[]; now: number; onStop: (id: number) => void; bottom: number }) {
  if (!timers.length) return null;
  return (
    <View style={[styles.dock, { bottom }]} pointerEvents="box-none">
      {timers.map((timer) => (
        <TimerPill key={timer.id} timer={timer} now={now} onStop={() => onStop(timer.id)} />
      ))}
    </View>
  );
}

function TimerPill({ timer, now, onStop }: { timer: DockTimer; now: number; onStop: () => void }) {
  const { t } = useTranslation();
  const up = timer.endsAt <= now;
  const time = formatDuration(timer.seconds);
  const from = [timer.dish, t('cook.timerFrom', { time, n: timer.step })].filter(Boolean).join(' · ');
  // Once it's up it pulses until cleared, so it's seen from across the kitchen.
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!up) return;
    pulse.value = withRepeat(withSequence(withTiming(1.06, { duration: 350 }), withTiming(1, { duration: 350 })), -1);
    return () => cancelAnimation(pulse);
  }, [up, pulse]);
  const pulsing = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  return (
    <Animated.View style={up ? pulsing : null}>
      <Pressable
        onPress={onStop}
        style={[styles.pill, up ? styles.pillUp : styles.pillRunning]}
        accessibilityRole="button"
        accessibilityLabel={up ? t('cook.dismissTimer', { time }) : t('cook.stopTimer', { time })}
        accessibilityLiveRegion={up ? 'assertive' : 'none'}>
        {up ? <BellRing size={24} color={colors.onAction} strokeWidth={2.25} /> : <TimerIcon size={22} color={colors.onAction} strokeWidth={2.25} />}
        <View>
          <Text style={styles.pillTitle}>{up ? t('cook.timeUp') : formatClock((timer.endsAt - now) / 1000)}</Text>
          <Text style={styles.pillSub}>{from}</Text>
        </View>
        <View style={styles.pillEnd}>
          {up ? <X size={20} color={colors.onAction} strokeWidth={2.5} /> : <Square size={16} color={colors.onAction} strokeWidth={2.5} />}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.sunk },
  chipTime: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink, fontVariant: ['tabular-nums'] },
  chipDot: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.muted },
  chipStart: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.action },
  dock: { position: 'absolute', right: 16, flexDirection: 'column-reverse', alignItems: 'stretch', gap: 10 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 168, height: 52, paddingLeft: 18, paddingRight: 14, borderRadius: 26 },
  pillRunning: { backgroundColor: colors.ink },
  pillUp: { backgroundColor: colors.action },
  pillTitle: { fontFamily: fonts.uiBold, fontSize: 18, lineHeight: 22, color: colors.onAction, fontVariant: ['tabular-nums'] },
  pillSub: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 15, color: colors.onAction, opacity: 0.85 },
  pillEnd: { marginLeft: 'auto', paddingLeft: 10 },
});
