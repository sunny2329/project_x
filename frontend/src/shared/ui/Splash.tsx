/**
 * The animated Tento splash. It takes over from the native splash on its first frame (same black
 * screen, same 120 pt icon in the middle), so the handoff can't be seen. Then the ball hops off the T
 * and bounces back, the icon lifts, TENTO slides in and the orange tagline band sweeps in from the
 * right, like the brand sheet. The finished logo then holds for a moment, and once the app is
 * ready the splash slowly fades and zooms away to show it.
 *
 * About 3.4 s on a cold start (2 s of animation, 0.8 s hold, 0.6 s fade). With Reduce Motion on, it
 * skips the animation and just fades out.
 */
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';
import { BRAND_FONT, TENTO_INK, TENTO_ORANGE } from '@/shared/theme';
import { AppIcon, Loader, MARK_BALL, Wordmark } from './Brand';

/** Must match `imageWidth` of the expo-splash-screen plugin in app.config.ts. */
export const SPLASH_ICON = 120;

// Where the mark's ball sits inside the icon (the mark is 80% of the tile, centred, drawn skewed by 12°).
const TAN12 = Math.tan((12 * Math.PI) / 180);
const BALL_D = (MARK_BALL.r * 2 * 0.8 * SPLASH_ICON) / 200;
const BALL_X = SPLASH_ICON * 0.1 + ((MARK_BALL.cx - TAN12 * MARK_BALL.cy + 17) * 0.8 * SPLASH_ICON) / 200 - BALL_D / 2;
const BALL_Y = SPLASH_ICON * 0.1 + (MARK_BALL.cy * 0.8 * SPLASH_ICON) / 200 - BALL_D / 2;

const ease = Easing.out(Easing.cubic);
/** How long the finished logo stays up before the splash may leave. */
const HOLD_MS = 800;
const EXIT_MS = 600;
const run = (v: Animated.Value, toValue: number, duration: number, easing = ease, delay = 0) => Animated.timing(v, { toValue, duration, easing, delay, useNativeDriver: true });

export function BrandSplash({ fontsReady, appReady, onDone }: { fontsReady: boolean; appReady: boolean; onDone: () => void }) {
  const [ball] = useState(() => new Animated.Value(0));
  const [lift] = useState(() => new Animated.Value(0));
  const [word] = useState(() => new Animated.Value(0));
  const [tag] = useState(() => new Animated.Value(0));
  const [exit] = useState(() => new Animated.Value(0));
  const [introDone, setIntroDone] = useState(false);
  const [slow, setSlow] = useState(false);

  // Fonts are bundled, so they're in within a frame or two; the wordmark waits for them.
  useEffect(() => {
    if (!fontsReady) return;
    let cancelled = false;
    let intro: Animated.CompositeAnimation | undefined;
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          setIntroDone(true);
          return;
        }
        intro = Animated.sequence([
          Animated.parallel([
            Animated.sequence([run(ball, 1, 380, Easing.out(Easing.quad), 150), run(ball, 0, 760, Easing.bounce)]),
            run(lift, 1, 800, ease, 700),
            run(word, 1, 650, ease, 1000),
            run(tag, 1, 650, ease, 1350),
          ]),
          Animated.delay(HOLD_MS),
        ]);
        intro.start(({ finished }) => finished && setIntroDone(true));
      });
    return () => {
      cancelled = true;
      intro?.stop();
    };
  }, [fontsReady, ball, lift, word, tag]);

  // A slow start (session restore on a weak connection): show the loader under the wordmark.
  useEffect(() => {
    if (!introDone || appReady) return;
    const t = setTimeout(() => setSlow(true), 250);
    return () => clearTimeout(t);
  }, [introDone, appReady]);

  useEffect(() => {
    if (!introDone || !appReady) return;
    const out = run(exit, 1, EXIT_MS, Easing.inOut(Easing.quad));
    out.start(({ finished }) => finished && onDone());
    return () => out.stop();
  }, [introDone, appReady, exit, onDone]);

  return (
    <Animated.View
      pointerEvents={appReady && introDone ? 'none' : 'auto'}
      accessibilityLabel="Tento is starting"
      // Hand over from the native splash as soon as this first frame is on screen.
      onLayout={() => SplashScreen.hide()}
      style={[StyleSheet.absoluteFill, { backgroundColor: TENTO_INK, opacity: exit.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}
    >
      <StatusBar style="light" />
      {/* The brand sheet's dotted court texture, faded in behind the logo. */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: lift }]}>
        <Svg width="100%" height="100%">
          <Defs>
            <Pattern id="dots" width={7} height={7} patternUnits="userSpaceOnUse">
              <Circle cx={3.5} cy={3.5} r={1.1} fill="#1E1E20" />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#dots)" />
        </Svg>
      </Animated.View>

      <Animated.View style={[StyleSheet.absoluteFill, styles.center, { transform: [{ scale: exit.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }] }]}>
        <Animated.View
          style={{
            transform: [{ translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [0, -52] }) }, { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 0.78] }) }],
          }}
        >
          <AppIcon size={SPLASH_ICON} ball={false} />
          <Animated.View
            style={{
              position: 'absolute',
              left: BALL_X,
              top: BALL_Y,
              width: BALL_D,
              height: BALL_D,
              borderRadius: BALL_D / 2,
              backgroundColor: TENTO_INK,
              transform: [{ translateY: ball.interpolate({ inputRange: [0, 1], outputRange: [0, -SPLASH_ICON * 0.62] }) }, { skewX: '-12deg' }],
            }}
          />
        </Animated.View>
      </Animated.View>

      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.center,
          {
            opacity: word,
            transform: [{ translateY: 56 }, { translateX: word.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }],
          },
        ]}
      >
        {fontsReady ? <Wordmark size={44} color="#FFFFFF" /> : null}
        <View style={{ height: 28, marginTop: 14, justifyContent: 'center' }}>{slow && !appReady ? <Loader size="sm" color={TENTO_ORANGE} /> : null}</View>
      </Animated.View>

      <Animated.View
        style={[
          styles.band,
          {
            opacity: tag,
            transform: [{ translateX: tag.interpolate({ inputRange: [0, 1], outputRange: [320, 0] }) }, { skewX: '-14deg' }],
          },
        ]}
      >
        {fontsReady ? (
          <Text allowFontScaling={false} style={styles.tagline}>
            PLAY · COMPETE · CONNECT
          </Text>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  band: { position: 'absolute', right: -24, bottom: 64, backgroundColor: TENTO_ORANGE, paddingVertical: 11, paddingLeft: 26, paddingRight: 48 },
  tagline: { fontFamily: BRAND_FONT.tagline, fontSize: 13, letterSpacing: 4, color: TENTO_INK, transform: [{ skewX: '14deg' }] },
});
