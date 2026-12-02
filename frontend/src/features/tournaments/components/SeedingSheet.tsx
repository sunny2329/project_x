import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '@/shared/theme';
import { Button, Chip, D, DragList, Icon, Label, Notice, Row, Sheet, T } from '@/shared/ui';
import { shortName } from '@/shared/utils/format';
import { byRating, initialOrder, suggestedSeeds } from '../seeding';
import type { EntryView } from '../types';

const nameOf = (e: EntryView) => e.name || e.players.map((p) => shortName(p.displayName)).join(' / ');

/**
 * Manual seeding before the draw. Tap a player to make them the next seed, drag seeds into order,
 * tap a seed's × to unseed. Mounted only while open, so it starts from the saved seeds each time.
 */
export function SeedingSheet({
  entries,
  onClose,
  onSave,
  saving,
  error,
}: {
  entries: EntryView[];
  onClose: () => void;
  onSave: (seeds: { entryId: string; seed: number }[]) => void;
  saving: boolean;
  error: string | null;
}) {
  const { colors } = useTheme();
  const [order, setOrder] = useState(() => initialOrder(entries));
  const byId = new Map(entries.map((e) => [e.id, e]));
  const seeded = order.map((id) => byId.get(id)!).filter(Boolean);
  const unseeded = entries.filter((e) => !order.includes(e.id)).sort((a, b) => b.rating - a.rating);
  const suggested = suggestedSeeds(entries.length);
  const counts = [2, 4, 8, 16].filter((n) => n <= entries.length);
  const unchanged = order.join() === initialOrder(entries).join();

  return (
    <Sheet visible onClose={onClose} height="88%" scroll>
      <Row between>
        <T size={20} w={700}>
          Seeding
        </T>
        <T size={13} color={colors.muted}>
          {seeded.length} of {entries.length} seeded
        </T>
      </Row>
      <T size={13} lh={19} color={colors.muted}>
        Tap players in the order you want them seeded. Drag to reorder. Seeds are kept apart in the draw; everyone else is shuffled.
      </T>

      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {counts.map((n) => (
          <Chip key={n} label={`Top ${n} by rating${n === suggested ? ' · usual' : ''}`} onPress={() => setOrder(byRating(entries, n))} />
        ))}
        <Chip label="Clear" onPress={() => setOrder([])} />
      </Row>

      {seeded.length ? (
        <View style={{ gap: 8 }}>
          <Label>SEEDS</Label>
          <DragList
            items={seeded}
            keyOf={(e) => e.id}
            onChange={(list) => setOrder(list.map((e) => e.id))}
            rowHeight={52}
            render={(e, i) => (
              <>
                <D size={18} color={colors.primary} style={{ width: 24 }}>
                  {i + 1}
                </D>
                <T size={15} w={600} flex numberOfLines={1}>
                  {nameOf(e)}
                </T>
                <T size={12} color={colors.muted}>
                  {e.rating}
                </T>
                <Pressable accessibilityRole="button" accessibilityLabel={`Unseed ${nameOf(e)}`} hitSlop={10} onPress={() => setOrder((o) => o.filter((x) => x !== e.id))}>
                  <Icon name="close" size={18} color={colors.muted} />
                </Pressable>
              </>
            )}
          />
        </View>
      ) : null}

      {unseeded.length ? (
        <View style={{ gap: 8 }}>
          <Label>UNSEEDED · TAP TO SEED</Label>
          <View style={{ borderRadius: 14, backgroundColor: colors.bg, overflow: 'hidden' }}>
            {unseeded.map((e, j) => (
              <Pressable
                key={e.id}
                accessibilityRole="button"
                accessibilityLabel={`Make ${nameOf(e)} seed ${order.length + 1}`}
                onPress={() => setOrder((o) => [...o, e.id])}
                style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
              >
                <Row gap={12} style={{ height: 48, paddingHorizontal: 14, borderBottomWidth: j === unseeded.length - 1 ? 0 : 1, borderBottomColor: colors.raised }}>
                  <Icon name="plus" size={16} color={colors.muted} />
                  <T size={15} flex numberOfLines={1}>
                    {nameOf(e)}
                  </T>
                  <T size={12} color={colors.muted}>
                    {e.rating}
                  </T>
                </Row>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {error ? <Notice tone="error" icon="alert" text={error} /> : null}
      <Button label={unchanged ? 'Done' : 'Save seeds'} height={54} weight={800} loading={saving} onPress={() => (unchanged ? onClose() : onSave(order.map((entryId, i) => ({ entryId, seed: i + 1 }))))} />
    </Sheet>
  );
}
