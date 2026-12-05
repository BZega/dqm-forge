import { describe, expect, it } from 'vitest';
import { breedingPath, breedingSources, directUsedIn, dwm2Monsters, finalBreeding, getMonster } from './dwm2';

describe('local DWM2 data and breeding', () => {
  it('preserves seed records and supports case-insensitive lookup', () => {
    expect(dwm2Monsters).toHaveLength(312);
    expect(getMonster('slime')?.skills).toContain('Firebal');
    expect(directUsedIn('Slime')).toContainEqual({
      baseMonster: 'Slime', mateMonster: 'Slime', offspringMonster: 'KingSlime',
    });
  });

  it('finds direct paths and handles identical and unknown monsters', () => {
    expect(breedingPath('Slime', 'KingSlime', true)).toEqual([
      { baseMonster: 'Slime', mateMonster: 'Slime', offspringMonster: 'KingSlime' },
    ]);
    expect(breedingPath('slime', 'Slime', true)).toEqual([]);
    expect(() => breedingPath('unknown', 'Slime', true)).toThrow('Monster not found');
  });

  it('expands family sources and resolves family paths', () => {
    expect(breedingSources('Snaily')).toContainEqual({
      baseMonster: 'Slime', mateMonster: 'GiantMoth', offspringMonster: 'Snaily',
    });
    expect(breedingPath('Slime', 'Snaily', false)?.[0]).toEqual({
      baseMonster: 'Slime', mateMonster: 'BUG', offspringMonster: 'Snaily',
    });
  });

  it('returns a terminal monster when it is not used in recipes', () => {
    const terminal = dwm2Monsters.find(monster => !directUsedIn(monster.name).length);
    expect(terminal).toBeDefined();
    expect(finalBreeding(terminal!.name, true)).toEqual([terminal!.name]);
  });
});
