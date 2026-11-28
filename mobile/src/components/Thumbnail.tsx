import { Image } from 'expo-image';
import { ChefHat } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { type ImageStyle, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { getToken } from '@/api/auth';
import { API_URL } from '@/api/client-config';
import { colors } from '@/theme';

/**
 * A recipe or link image, or a calm placeholder when there's none (or it fails to load). Our own
 * copies (/api/media/…) need the app token; remote ones (a site's own image) don't get it.
 */
export function Thumbnail({ src, style }: { src?: string | null; style?: StyleProp<ViewStyle> }) {
  const [failed, setFailed] = useState(false);
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const ours = !!src && src.startsWith('/');

  useEffect(() => {
    if (ours) getToken().then(setToken);
  }, [ours]);

  if (!src || failed || (ours && token === undefined)) {
    return (
      <View style={[styles.placeholder, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {!src || failed ? <ChefHat size={28} color={colors.muted} strokeWidth={1.5} opacity={0.6} /> : null}
      </View>
    );
  }

  return (
    <Image
      source={ours ? { uri: `${API_URL}${src}`, headers: token ? { Authorization: `Bearer ${token}` } : undefined } : { uri: src }}
      style={[styles.image, style] as StyleProp<ImageStyle>}
      contentFit="cover"
      transition={150}
      onError={() => setFailed(true)}
      accessible={false}
    />
  );
}

const styles = StyleSheet.create({
  placeholder: { backgroundColor: colors.sunk, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  image: { backgroundColor: colors.sunk },
});
