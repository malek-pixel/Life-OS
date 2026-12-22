/**
 * Quest requirements against a real IndexedDB: manual ticks, tracking from real
 * workouts and habits, and no XP until a quest is claimed.
 */

import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';

import { resetDbHandle } from '../src/data/db';
import { store } from '../src/data/store';
import {
  completeQuest,
  createHabit,
  createQuest,
  linkQuestRequirementHabit,
  logWorkout,
  toggleQuestRequirement,
} from '../src/data/actions';
import { selectQuests } from '../src/domain/selectors';
import { dayKeyToMs, toDayKey } from '../src/domain/dates';

async function freshDb(): Promise<void> {
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('life-os');
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
  resetDbHandle();
  store._resetForTests();
  await store.hydrate();
}

beforeEach(freshDb);

const questView = (title: string) => selectQuests().find((q) => q.quest.title === title)!;

const addQuest = (title: string, kind: 'MANUAL' | 'WORKOUT_COUNT' | 'HABIT_STREAK', target: number) =>
  createQuest({
    title,
    type: 'MAIN',
    area: 'Fitness',
    xpReward: 500,
    startDate: dayKeyToMs(toDayKey()),
    requirements: [{ label: title, kind, target, refId: null }],
  });

describe('quest requirements', () => {
  it('manual requirements tick off, and XP is paid only when claimed', async () => {
    await addQuest('Manual quest', 'MANUAL', 1);
    const view = questView('Manual quest');
    await toggleQuestRequirement(view.requirements[0]!.requirement.id);
    expect(questView('Manual quest').percent).toBe(100);
    expect(store.live('xpEvents')).toHaveLength(0);
    expect(store.character.totalXp).toBe(0);
    const result = await completeQuest(view.quest.id);
    expect(result.xpAwarded).toBeGreaterThanOrEqual(500);
  });

  it('tracked requirements follow real data', async () => {
    await addQuest('Workout quest', 'WORKOUT_COUNT', 12);
    await addQuest('Habit quest', 'HABIT_STREAK', 30);
    await logWorkout({ title: 'Push day', discipline: 'Gym', date: dayKeyToMs(toDayKey()), durationMinutes: 45 });
    expect(questView('Workout quest').requirements[0]!.progress).toBe(1);

    const req = questView('Habit quest').requirements[0]!.requirement;
    expect(req.refId).toBeNull();
    await createHabit({ title: 'Core routine', area: 'Mind', startDate: Date.now() - 86_400_000 });
    const habit = store.live('habits')[0]!;
    await linkQuestRequirementHabit(req.id, habit.id);
    expect(questView('Habit quest').requirements[0]!.requirement.refId).toBe(habit.id);
  });
});
