import { describe, expect, it } from 'vitest';
import type { GameStatePayload } from '@lbq/shared';
import { choiceTextClass } from './phoneScreen';
import { initialPlayerState, playerReducer } from './playerState';

describe('« 📱 Sans TV » (T69) on the phone', () => {
  it('the longer a choice text, the smaller its font', () => {
    expect(choiceTextClass('Paris')).toBe('text-2xl');
    expect(choiceTextClass('Le Magicien d’Oz')).toBe('text-xl');
    expect(choiceTextClass('x'.repeat(45))).toBe('text-lg');
    expect(choiceTextClass('x'.repeat(75))).toBe('text-base');
  });

  it('the phone knows the game has no TV, and whether the players are remote', () => {
    const state = (extra: Partial<GameStatePayload>) =>
      playerReducer(initialPlayerState, {
        type: 'state',
        now: 0,
        payload: { phase: 'LOBBY', mode: 'solo', questionIndex: -1, totalQuestions: 3, ...extra },
      });
    expect(state({})).toMatchObject({ phones: false, remote: false });
    expect(state({ screen: 'phones', where: 'room' })).toMatchObject({
      phones: true,
      remote: false,
    });
    expect(state({ screen: 'phones', where: 'remote' })).toMatchObject({
      phones: true,
      remote: true,
    });
  });
});
