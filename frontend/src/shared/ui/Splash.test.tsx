import { act } from 'react';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import { createRoot, type TestInstance } from 'test-renderer';
import { Loader, Wordmark } from './Brand';
import { BrandSplash } from './Splash';

jest.mock('expo-splash-screen', () => ({ hide: jest.fn(), hideAsync: jest.fn(), preventAutoHideAsync: jest.fn() }));
const SplashScreen = jest.requireMock('expo-splash-screen') as { hide: jest.Mock };

async function mount(el: React.ReactElement) {
  const root = createRoot();
  await act(async () => root.render(el));
  const byLabel = (label: string) => root.container.queryAll((n: TestInstance) => n.props.accessibilityLabel === label);
  const texts = () =>
    root.container
      .queryAll((n: TestInstance) => (n.type as unknown) === Text || (n.type as unknown) === 'Text')
      .map((n) => [n.props.children].flat().filter((c: unknown) => typeof c === 'string').join(''))
      .join(' ');
  return { root, byLabel, texts, rerender: (next: React.ReactElement) => act(async () => root.render(next)), unmount: () => act(async () => root.unmount()) };
}

/**
 * Runs the animation clock forward (Animated uses timers / requestAnimationFrame under jest), in
 * 50 ms slices so effects that a finished animation's state change schedules get their time too.
 */
async function advance(ms: number) {
  for (let t = 0; t < ms; t += 50) {
    await act(async () => {
      jest.advanceTimersByTime(Math.min(50, ms - t));
    });
  }
}

beforeEach(() => {
  jest.useFakeTimers();
  SplashScreen.hide.mockClear();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('Wordmark', () => {
  it('reads as "Tento" and draws TENTO with the O split out for the accent colour', async () => {
    const w = await mount(<Wordmark size={30} />);
    const node = w.byLabel('Tento')[0]!;
    expect(node.props.accessibilityRole).toBe('header');
    expect(w.texts()).toContain('TENT');
    expect(w.texts()).toContain('O');
    expect(StyleSheet.flatten(node.props.style)).toMatchObject({ fontFamily: 'Kanit_800ExtraBold_Italic', fontSize: 30 });
    await w.unmount();
  });

  it('on an orange background the type is white and the O turns black', async () => {
    const w = await mount(<Wordmark onBrand />);
    const outer = w.byLabel('Tento')[0]!;
    expect(StyleSheet.flatten(outer.props.style).color).toBe('#FFFFFF');
    const o = outer.queryAll((n: TestInstance) => n.props.children === 'O')[0]!;
    expect(StyleSheet.flatten(o.props.style).color).toBe('#0B0B0C');
    await w.unmount();
  });
});

describe('Loader', () => {
  it('is announced as a progress bar, three bars, sized by `size`', async () => {
    const l = await mount(<Loader size="lg" color="#123456" label="Loading feed" />);
    const node = l.byLabel('Loading feed')[0]!;
    expect(node.props.accessibilityRole).toBe('progressbar');
    expect(StyleSheet.flatten(node.props.style).height).toBe(32);
    const bars = node.queryAll((n: TestInstance) => StyleSheet.flatten(n.props.style)?.backgroundColor === '#123456');
    expect(bars.length).toBeGreaterThanOrEqual(3);
    await l.unmount();
  });

  it('keeps looping and stops cleanly on unmount (no animation timers left behind)', async () => {
    const l = await mount(<Loader />);
    await advance(5000);
    await l.unmount();
    await advance(1000);
    // Once React's own unmount work settles, nothing of the loop is left: the same single timer a
    // plain <View> leaves behind (the test renderer's scheduler).
    expect(jest.getTimerCount()).toBeLessThanOrEqual(1);
  });
});

describe('BrandSplash', () => {
  it('hands over from the native splash on its first layout', async () => {
    const s = await mount(<BrandSplash fontsReady={false} appReady={false} onDone={jest.fn()} />);
    const overlay = s.byLabel('Tento is starting')[0]!;
    await act(async () => overlay.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } } }));
    expect(SplashScreen.hide).toHaveBeenCalledTimes(1);
    await s.unmount();
  });

  it('waits for the fonts before drawing the wordmark and tagline', async () => {
    const onDone = jest.fn();
    const s = await mount(<BrandSplash fontsReady={false} appReady onDone={onDone} />);
    expect(s.texts()).not.toContain('TENT');
    await advance(4000);
    expect(onDone).not.toHaveBeenCalled();
    await s.rerender(<BrandSplash fontsReady appReady onDone={onDone} />);
    expect(s.texts()).toContain('TENT');
    expect(s.texts()).toContain('PLAY · COMPETE · CONNECT');
    await s.unmount();
  });

  it('plays the whole intro even when the app is ready at once, then fades out and calls onDone once', async () => {
    const onDone = jest.fn();
    const s = await mount(<BrandSplash fontsReady appReady onDone={onDone} />);
    // Under jest, native-driver animations finish at once and only delays take time: the staggered
    // starts end at 1.35 s, then the 0.8 s hold. Without the hold it would be gone by 1.4 s.
    await advance(2000);
    expect(onDone).not.toHaveBeenCalled();
    await advance(600);
    expect(onDone).toHaveBeenCalledTimes(1);
    await s.unmount();
  });

  it('holds on the logo (with a loader after a moment) until the app is ready', async () => {
    const onDone = jest.fn();
    const s = await mount(<BrandSplash fontsReady appReady={false} onDone={onDone} />);
    await advance(4000);
    expect(onDone).not.toHaveBeenCalled();
    expect(s.byLabel('Loading').length).toBe(1);
    await s.rerender(<BrandSplash fontsReady appReady onDone={onDone} />);
    expect(s.byLabel('Loading').length).toBe(0);
    await advance(1000);
    expect(onDone).toHaveBeenCalledTimes(1);
    await s.unmount();
  });

  it('with Reduce Motion on, skips the intro and only fades', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const onDone = jest.fn();
    const s = await mount(<BrandSplash fontsReady appReady onDone={onDone} />);
    await advance(800);
    expect(onDone).toHaveBeenCalledTimes(1);
    await s.unmount();
  });

  it('if Reduce Motion can’t be read, it still plays and finishes', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockRejectedValue(new Error('unavailable'));
    const onDone = jest.fn();
    const s = await mount(<BrandSplash fontsReady appReady onDone={onDone} />);
    await advance(4500);
    expect(onDone).toHaveBeenCalledTimes(1);
    await s.unmount();
  });

  it('unmounting mid-intro stops everything without calling onDone', async () => {
    const onDone = jest.fn();
    const s = await mount(<BrandSplash fontsReady appReady onDone={onDone} />);
    await advance(300);
    await s.unmount();
    await advance(5000);
    expect(onDone).not.toHaveBeenCalled();
  });
});
