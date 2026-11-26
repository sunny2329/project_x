/**
 * Tento brand pieces from "Tento Brand Kit.html": the slanted T mark (a T with the ball at its foot),
 * the rounded app icon, the TENTO wordmark and the light three-bar loader every screen uses.
 */
import { useEffect, useState } from 'react';
import { Animated, Easing, Text, View, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Polygon } from 'react-native-svg';
import { BRAND_FONT, TENTO_INK, TENTO_ORANGE, useTheme } from '@/shared/theme';

/** The mark's geometry in its 200x200 box (brand kit). The ball's centre is exported for the splash. */
const T_POINTS = '38,48 150,48 150,80 112,80 112,152 76,152 76,80 38,80';
const SKEW = 'translate(17 0) skewX(-12)';
export const MARK_BALL = { cx: 132, cy: 136, r: 15 };

/** The T mark. `ball` false draws the T alone (the splash animates its own ball). */
export function TentoMark({ size = 48, color = TENTO_ORANGE, dot = TENTO_INK, ball = true }: { size?: number; color?: string; dot?: string; ball?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 200 200" accessibilityLabel="Tento">
      <G transform={SKEW}>
        <Polygon points={T_POINTS} fill={color} />
        {ball ? <Circle cx={MARK_BALL.cx} cy={MARK_BALL.cy} r={MARK_BALL.r} fill={dot} /> : null}
      </G>
    </Svg>
  );
}

/** The app icon: white T and black ball on an orange rounded square (corner radius 24% of the side). */
export function AppIcon({ size = 60, ball = true, style }: { size?: number; ball?: boolean; style?: ViewStyle }) {
  return (
    <View style={[{ width: size, height: size, borderRadius: size * 0.24, backgroundColor: TENTO_ORANGE, alignItems: 'center', justifyContent: 'center' }, style]}>
      <TentoMark size={size * 0.8} color="#FFFFFF" dot={TENTO_INK} ball={ball} />
    </View>
  );
}

/** TENTO in Kanit 800 italic with the O in brand orange. `onBrand` is for orange backgrounds (white type, black O). */
export function Wordmark({ size = 24, color, onBrand = false }: { size?: number; color?: string; onBrand?: boolean }) {
  const { colors } = useTheme();
  const fg = color ?? (onBrand ? '#FFFFFF' : colors.fg);
  return (
    <Text
      accessibilityRole="header"
      accessibilityLabel="Tento"
      allowFontScaling={false}
      style={{ fontFamily: BRAND_FONT.wordmark, fontSize: size, lineHeight: size * 1.25, letterSpacing: -size / 84, color: fg, includeFontPadding: false }}
    >
      TENT<Text style={{ color: onBrand ? TENTO_INK : TENTO_ORANGE }}>O</Text>
    </Text>
  );
}

const LOADER_SIZES = { sm: 14, md: 22, lg: 32 } as const;
const LOW = 0.35;
// One shared 0→1 clock; each bar peaks a third of a cycle after the one before (a wave left to right).
const PHASES: number[][] = [
  [1, LOW, LOW, 1],
  [LOW, 1, LOW, LOW],
  [LOW, LOW, 1, LOW],
];

/**
 * Tento's loader: three slanted bars (the mark's 12° italic) rising in a wave. One looping
 * native-driver animation, no images, so it costs next to nothing on any screen.
 */
export function Loader({ size = 'md', color, style, label = 'Loading' }: { size?: keyof typeof LOADER_SIZES; color?: string; style?: ViewStyle; label?: string }) {
  const { colors } = useTheme();
  const [clock] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(clock, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [clock]);

  const h = LOADER_SIZES[size];
  const w = Math.max(3, Math.round(h * 0.22));
  const fill = color ?? colors.primary;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', gap: w * 0.8, height: h, transform: [{ skewX: '-12deg' }] }, style]}
    >
      {PHASES.map((out, i) => (
        <Animated.View
          key={i}
          style={{
            width: w,
            height: h,
            borderRadius: w / 3,
            backgroundColor: fill,
            opacity: clock.interpolate({ inputRange: [0, 1 / 3, 2 / 3, 1], outputRange: out }),
            transform: [{ scaleY: clock.interpolate({ inputRange: [0, 1 / 3, 2 / 3, 1], outputRange: out.map((v) => 0.45 + v * 0.55) }) }],
          }}
        />
      ))}
    </View>
  );
}
