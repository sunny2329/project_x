import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useResource } from '@/shared/hooks/useResource';
import { useSubmit } from '@/shared/hooks/useSubmit';
import { useTheme, withAlpha } from '@/shared/theme';
import { D, EmptyState, Header, Icon, Label, Loading, Notice, Row, Screen, T, Tap, TextButton } from '@/shared/ui';
import { tournamentsApi } from '../api/tournaments.api';
import { fixtureSide } from '../components/TournamentBits';
import { InfoCallout } from '../components/TournamentV2';
import { bracketRounds, canSwapSlots, isOpen, lockedInGroups, type SlotPick } from '../pairings';
import type { EventDetail, FixtureView } from '../types';

type Pick = { kind: 'slot'; slot: SlotPick; name: string } | { kind: 'entry'; entryId: string; groupId: string; name: string };

const short = (name: string) => name.split(' & ').map((p) => p.split(' ')[0]).join(' / ');

/** One side of a fixture: tap to pick it, tap another side to swap the two. */
function SlotButton({ f, i, picked, target, onPress }: { f: FixtureView; i: 0 | 1; picked: boolean; target: boolean; onPress?: () => void }) {
  const { colors } = useTheme();
  const side = fixtureSide(f, i);
  return (
    <Tap
      label={`${side.name}${picked ? ', picked' : ''}`}
      onPress={onPress}
      style={{
        flex: 1,
        minWidth: 0,
        height: 40,
        paddingHorizontal: 10,
        borderRadius: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: picked ? colors.primary : target ? withAlpha(colors.primary, 0.12) : colors.bg,
        borderWidth: 1,
        borderColor: picked ? colors.primary : target ? colors.primary : colors.line,
        borderStyle: target && !picked ? 'dashed' : 'solid',
      }}
    >
      {side.seed ? (
        <T size={11} w={800} color={picked ? colors.ink : colors.muted}>
          {side.seed}
        </T>
      ) : null}
      <T size={13} w={side.placeholder ? 400 : 600} italic={side.placeholder} color={picked ? colors.ink : side.placeholder ? colors.faint : colors.fg} numberOfLines={1} flex>
        {short(side.name)}
      </T>
    </Tap>
  );
}

function FixtureRow({ f, pick, onSlot, fixtures }: { f: FixtureView; pick: Pick | null; onSlot: (f: FixtureView, slot: 1 | 2) => void; fixtures: FixtureView[] }) {
  const { colors } = useTheme();
  const open = isOpen(f);
  const pickedSlot = pick?.kind === 'slot' && pick.slot.fixtureId === f.id ? pick.slot.slot : null;
  const target = (slot: 1 | 2) => pick?.kind === 'slot' && pickedSlot !== slot && canSwapSlots(fixtures, pick.slot, { fixtureId: f.id, slot });
  return (
    <Row gap={8} style={{ paddingVertical: 8, paddingHorizontal: 12, opacity: open ? 1 : 0.55 }}>
      <T size={11} w={700} color={colors.muted} style={{ width: 22 }}>
        {f.position}
      </T>
      <SlotButton f={f} i={0} picked={pickedSlot === 1} target={target(1)} onPress={open ? () => onSlot(f, 1) : undefined} />
      <T size={12} color={colors.faint}>
        v
      </T>
      <SlotButton f={f} i={1} picked={pickedSlot === 2} target={target(2)} onPress={open ? () => onSlot(f, 2) : undefined} />
      <View style={{ width: 18, alignItems: 'center' }}>{open ? null : <Icon name="lock" size={14} color={colors.muted} />}</View>
    </Row>
  );
}

function GroupCard({ event, group, pick, locked, onEntry }: { event: EventDetail; group: EventDetail['stages'][number]['groups'][number]; pick: Pick | null; locked: Set<string>; onEntry: (entryId: string, groupId: string, name: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ borderRadius: 14, backgroundColor: colors.surface, overflow: 'hidden' }}>
      <View style={{ paddingVertical: 10, paddingHorizontal: 14, backgroundColor: withAlpha(event.sport.accentColor, 0.14) }}>
        <D size={20} upper>
          {group.name}
        </D>
      </View>
      <View style={{ padding: 10, gap: 6 }}>
        {(group.standings ?? []).map((r) => {
          const isLocked = locked.has(r.entryId) || r.withdrawn;
          const picked = pick?.kind === 'entry' && pick.entryId === r.entryId;
          const target = pick?.kind === 'entry' && pick.groupId !== group.id && !isLocked;
          return (
            <Tap
              key={r.entryId}
              label={`${r.name}${isLocked ? ', has played' : ''}`}
              onPress={isLocked ? undefined : () => onEntry(r.entryId, group.id, r.name)}
              style={{
                height: 40,
                paddingHorizontal: 12,
                borderRadius: 10,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                opacity: isLocked ? 0.55 : 1,
                backgroundColor: picked ? colors.primary : target ? withAlpha(colors.primary, 0.12) : colors.bg,
                borderWidth: 1,
                borderColor: picked || target ? colors.primary : colors.line,
                borderStyle: target && !picked ? 'dashed' : 'solid',
              }}
            >
              <T size={14} w={600} color={picked ? colors.ink : colors.fg} numberOfLines={1} flex>
                {short(r.name)}
              </T>
              {isLocked ? <Icon name="lock" size={14} color={colors.muted} /> : null}
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Organizer pairings: decide who plays whom at any point of the event. Tap a player (or a "Winner
 * of …" place), then the place to swap it with. Groups: move players between groups before they
 * play. Matches that have started or finished are locked.
 */
export default function PairingsScreen() {
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const event = useResource(() => tournamentsApi.event(id), [id]);
  const [pick, setPick] = useState<Pick | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const swap = useSubmit();

  const e = event.data?.event;
  if (event.loading) return <Loading />;
  if (!e) {
    return (
      <Screen>
        <Header display="Pairings" />
        <EmptyState title="Event not found" body={event.error ?? undefined} />
      </Screen>
    );
  }

  const groupStage = e.stages.find((s) => s.type === 'round_robin' && s.groups.length > 1);
  const rounds = bracketRounds(e);
  const locked = lockedInGroups(e);
  const finished = e.status === 'completed' || e.status === 'cancelled';

  const run = (body: Parameters<typeof tournamentsApi.swapPairing>[1], label: string) => {
    setDone(null);
    void swap.submit(async () => {
      const r = await tournamentsApi.swapPairing(id, body);
      event.setData(r);
      setPick(null);
      setDone(label);
    });
  };

  const onSlot = (f: FixtureView, slot: 1 | 2) => {
    const name = fixtureSide(f, slot - 1).name;
    if (pick?.kind !== 'slot') return setPick({ kind: 'slot', slot: { fixtureId: f.id, slot }, name });
    if (pick.slot.fixtureId === f.id && pick.slot.slot === slot) return setPick(null);
    run({ slots: [pick.slot, { fixtureId: f.id, slot }] }, `Swapped ${short(pick.name)} and ${short(name)}`);
  };
  const onEntry = (entryId: string, groupId: string, name: string) => {
    if (pick?.kind !== 'entry') return setPick({ kind: 'entry', entryId, groupId, name });
    if (pick.entryId === entryId) return setPick(null);
    if (pick.groupId === groupId) return setPick({ kind: 'entry', entryId, groupId, name });
    run({ entries: [pick.entryId, entryId] }, `${short(pick.name)} and ${short(name)} swapped groups`);
  };

  return (
    <Screen gap={14} refreshing={event.refreshing} onRefresh={event.refresh}>
      <Header kicker={e.name} display="Pairings" />

      {!e.stages.length ? (
        <EmptyState title="No draw yet" body="Make the draw first, then choose who plays whom here." />
      ) : finished ? (
        <InfoCallout text="This event has finished, so the pairings can’t change any more." />
      ) : (
        <InfoCallout text="Tap a player, then tap who they should swap with. You can do this any time; matches that have started or finished stay as they are." />
      )}

      {pick ? (
        <Row gap={10} style={{ paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.raised }}>
          <Icon name="swap" size={18} color={colors.primary} />
          <T size={13} color={colors.soft} flex>
            {pick.kind === 'entry' ? `Moving ${short(pick.name)}: tap a player in another group.` : `Moving ${short(pick.name)}: tap the place to swap with.`}
          </T>
          <TextButton label="Cancel" size={13} color={colors.accentText} onPress={() => setPick(null)} />
        </Row>
      ) : null}
      {swap.formError ? <Notice tone="error" icon="alert" text={swap.formError} /> : done ? <Notice tone="surface" icon="check" text={done} /> : null}
      {swap.submitting ? <Loading /> : null}

      {groupStage && !finished ? (
        <View style={{ gap: 10 }}>
          <Label>GROUPS · SWAP PLAYERS BETWEEN GROUPS</Label>
          {groupStage.groups.map((g) => (
            <GroupCard key={g.id} event={e} group={g} pick={pick} locked={locked} onEntry={onEntry} />
          ))}
        </View>
      ) : null}

      {!finished
        ? rounds.map((r) => (
            <View key={r.round} style={{ gap: 8 }}>
              <Label>{r.name.toUpperCase()}</Label>
              <View style={{ borderRadius: 14, backgroundColor: colors.surface, paddingVertical: 4 }}>
                {r.fixtures.map((f) => (
                  <FixtureRow key={f.id} f={f} pick={pick} onSlot={onSlot} fixtures={e.fixtures} />
                ))}
              </View>
            </View>
          ))
        : null}

      {e.stages.length && !groupStage && !rounds.length && !finished ? (
        <T size={13} color={colors.muted}>
          In a single round robin everyone plays everyone, so there are no pairings to change.
        </T>
      ) : null}
    </Screen>
  );
}
