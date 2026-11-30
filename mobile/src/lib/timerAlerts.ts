import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import { Platform } from 'react-native';

import i18n from '@/i18n';
import { formatDuration } from '@/lib/cook';

/**
 * Cook mode's timers also ring as a notification when they end, so they're heard with the screen
 * locked or the app in the background (UI-IMPROVEMENTS B2). Local notifications, scheduled on the
 * phone when a timer starts and cancelled when it's stopped: no server involved. Not on the web.
 */
const native = Platform.OS !== 'web';
const CHANNEL = 'timers';

if (native) {
  Notifications.setNotificationHandler({
    // In the app the dock already shows "¡Tiempo!" and the phone buzzes: add only the sound.
    handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

let channel: Promise<unknown> | null = null;

/** Whether timers may ring: asks the first time a timer starts, never again once answered. */
async function allowed(): Promise<boolean> {
  if (Platform.OS === 'android') {
    channel ??= Notifications.setNotificationChannelAsync(CHANNEL, {
      name: i18n.t('cook.timersChannel'),
      // No `sound`: the channel keeps the phone's notification sound ('default' would be a file name).
      importance: AndroidImportance.MAX,
      vibrationPattern: [0, 500, 250, 500, 250, 500, 250, 500],
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
    });
    await channel;
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Timer id → its notification's id (null when it couldn't be scheduled), while it may still ring. */
const scheduled = new Map<number, Promise<string | null>>();

/** "¡Tiempo!" · "Lentejas estofadas con chorizo · 40 min · paso 4", at the moment the timer ends. */
export function scheduleTimerAlert(timer: { id: number; seconds: number; step: number; endsAt: number }, dish: string | undefined) {
  if (!native) return;
  const time = formatDuration(timer.seconds);
  scheduled.set(
    timer.id,
    allowed()
      .then((ok) =>
        ok
          ? Notifications.scheduleNotificationAsync({
              content: {
                title: i18n.t('cook.timeUp'),
                body: [dish, i18n.t('cook.timerFrom', { time, n: timer.step })].filter(Boolean).join(' · '),
                sound: 'default',
                priority: Notifications.AndroidNotificationPriority.MAX,
              },
              // Android: an alarm clock alarm is never deferred to save battery (an exact alarm permission, else best effort).
              trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: timer.endsAt, channelId: CHANNEL, delivery: 'alarmClock' },
            })
          : null,
      )
      .catch(() => null),
  );
}

/** Stopped before it ended: it won't ring. Cleared after it rang: its notification goes too. */
export function cancelTimerAlert(timerId: number) {
  const pending = scheduled.get(timerId);
  if (!pending) return;
  scheduled.delete(timerId);
  void pending.then((id) => {
    if (!id) return;
    void Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
    void Notifications.dismissNotificationAsync(id).catch(() => {});
  });
}
