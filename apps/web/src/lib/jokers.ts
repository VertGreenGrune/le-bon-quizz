import {
  JOKERS,
  jokerAvailability,
  jokerRefusal,
  type JokerResult,
  type JokerType,
  type JokerUsedPayload,
  type LobbyMember,
  type PlayerJokersPayload,
} from '@lbq/shared';
import { tr } from './i18n';

/** T70: the jokers in English (the French ones are `JOKERS` in shared). */
const JOKERS_EN: Record<JokerType, { name: string; description: string }> = {
  fifty: {
    name: '50/50',
    description:
      'Hides half of the wrong answers (slider: narrower range; typed answer: first letter).',
  },
  copy: {
    name: 'Copycat',
    description: 'Automatically gives the chosen player’s answer (their time + 1 s).',
  },
  freeze: {
    name: 'Freeze',
    description:
      'Blocks the chosen player’s answers for 5 s on this question (if they haven’t answered).',
  },
  scramble: {
    name: 'Scramble',
    description:
      'Makes the chosen player’s buttons move all over the screen: hard to hit the right one! (multiple choice, if they haven’t answered)',
  },
  double: {
    name: 'Double or nothing',
    description: 'Right answer: points ×2. Wrong: −500 points.',
  },
  shield: {
    name: 'Shield',
    description: 'Blocks the next attack against you and keeps your streak if you are wrong.',
  },
  thief: {
    name: 'Thief',
    description:
      'At the answer, a wheel picks a random player: you steal the points they just won on this question. If it lands on you, you lose yours!',
  },
  hourglass: {
    name: 'Hourglass',
    description: 'Your speed points count as if you had answered twice as fast.',
  },
};

/** A joker's name in the phone's language. */
export function jokerName(joker: JokerType): string {
  return tr(JOKERS[joker].name, JOKERS_EN[joker].name);
}

/** A joker's description in the phone's language. */
export function jokerDescription(joker: JokerType): string {
  return tr(JOKERS[joker].description, JOKERS_EN[joker].description);
}

/** Why a joker can't be played, in the phone's language. */
const REFUSALS_EN: Record<string, string> = {
  'Pas de joker sur une question au buzzer': 'No joker on a buzzer question',
  'Pas de joker sur cette question': 'No joker on this question',
  'Le Brouilleur ne marche que sur les questions à choix multiple':
    'Scramble only works on multiple-choice questions',
  'Ce joker ne marche pas sur cette question': 'This joker doesn’t work on this question',
  'Seulement avant de répondre': 'Only before answering',
};

/** TV / phone announcement of a played joker: a big line + a smaller detail. */
export function announcement(p: JokerUsedPayload): { title: string; detail: string } {
  const by = p.by.nickname;
  const target = p.target?.nickname ?? '';
  const name = jokerName(p.joker);
  if (p.blocked)
    return {
      title: tr(
        `🛡️ ${target} bloque le ${name} de ${by} !`,
        `🛡️ ${target} blocks ${by}’s ${name}!`,
      ),
      detail: tr('Bouclier !', 'Shield!'),
    };
  if (p.haunt)
    return p.joker === 'freeze'
      ? {
          title: tr(`👻 ${by} hante ${target} : Gel !`, `👻 ${by} haunts ${target}: Freeze!`),
          detail: tr('Bloqué 5 s à sa prochaine question', 'Blocked 5 s on their next question'),
        }
      : {
          title: tr(
            `👻 ${by} hante ${target} : Brouilleur !`,
            `👻 ${by} haunts ${target}: Scramble!`,
          ),
          detail: tr(
            'Boutons mélangés à sa prochaine question',
            'Moving buttons on their next question',
          ),
        };
  switch (p.joker) {
    case 'fifty':
      return {
        title: tr(`🎯 ${by} joue le 50/50 !`, `🎯 ${by} plays the 50/50!`),
        detail: tr('La moitié des pièges disparaît', 'Half of the traps disappear'),
      };
    case 'copy':
      return {
        title: tr(`🦜 ${by} copie quelqu'un…`, `🦜 ${by} copies someone…`),
        detail: tr('Mais qui ?', 'But who?'),
      };
    case 'freeze':
      return {
        title: tr(`🥶 ${by} a gelé ${target} !`, `🥶 ${by} froze ${target}!`),
        detail: tr('Bloqué 5 s sur cette question', 'Blocked 5 s on this question'),
      };
    case 'scramble':
      return {
        title: tr(`🌀 ${by} brouille ${target} !`, `🌀 ${by} scrambles ${target}!`),
        detail: tr(
          'Ses boutons bougent dans tout l’écran !',
          'Their buttons move all over the screen!',
        ),
      };
    case 'double':
      return {
        title: tr(`✖️2 ${by} joue Double ou rien !`, `✖️2 ${by} plays Double or nothing!`),
        detail: tr('Points ×2… ou −500', 'Points ×2… or −500'),
      };
    case 'shield':
      return {
        title: tr(`🛡️ ${by} sort son Bouclier !`, `🛡️ ${by} raises a Shield!`),
        detail: tr('Attaques bloquées, série protégée', 'Attacks blocked, streak protected'),
      };
    case 'thief':
      return {
        title: tr(`🦹 ${by} lance la roue du Voleur !`, `🦹 ${by} spins the Thief’s wheel!`),
        detail: tr(
          'Réponse à la révélation : qui va perdre ses points ?',
          'Result at the reveal: who will lose their points?',
        ),
      };
    case 'hourglass':
      return {
        title: tr(`⏳ ${by} retourne le Sablier !`, `⏳ ${by} turns the Hourglass!`),
        detail: tr('Rapidité comptée ×2', 'Speed counted ×2'),
      };
  }
}

/** One line per joker effect on the phone's result screen. */
export function resultLine(r: JokerResult): string {
  switch (r.kind) {
    case 'double':
      return tr(
        `✖️2 Double ou rien : + ${r.points} pts en plus !`,
        `✖️2 Double or nothing: + ${r.points} extra pts!`,
      );
    case 'doubleLost':
      return tr(
        `✖️2 Double ou rien : − ${r.points} pts`,
        `✖️2 Double or nothing: − ${r.points} pts`,
      );
    case 'shieldSaved':
      return tr('🛡️ Bouclier : ta série est sauvée', '🛡️ Shield: your streak is saved');
    case 'stole':
      return tr(
        `🦹 Tu as volé ${r.points} pts à ${r.player.nickname} !`,
        `🦹 You stole ${r.points} pts from ${r.player.nickname}!`,
      );
    case 'stolen':
      return tr(
        `🦹 La roue de ${r.player.nickname} t'a désigné : − ${r.points} pts`,
        `🦹 ${r.player.nickname}’s wheel picked you: − ${r.points} pts`,
      );
    case 'selfRobbed':
      return tr(
        `🦹 Pas de chance, ta roue est tombée sur toi : − ${r.points} pts`,
        `🦹 Bad luck, your wheel landed on you: − ${r.points} pts`,
      );
    case 'stealBlocked':
      return tr(
        `🦹 Ta roue a désigné ${r.player.nickname}… protégé par son Bouclier !`,
        `🦹 Your wheel picked ${r.player.nickname}… protected by a Shield!`,
      );
    case 'wheelShielded':
      return tr(
        `🛡️ La roue de ${r.player.nickname} t'a désigné, ton Bouclier t'a protégé`,
        `🛡️ ${r.player.nickname}’s wheel picked you, your Shield protected you`,
      );
    case 'copied':
      return tr(
        `🦜 Réponse copiée sur ${r.player.nickname}`,
        `🦜 Answer copied from ${r.player.nickname}`,
      );
    case 'copyMissed':
      return tr(
        `🦜 ${r.player.nickname} n'a pas répondu : rien à copier`,
        `🦜 ${r.player.nickname} didn't answer: nothing to copy`,
      );
    case 'hourglass':
      return tr(
        `⏳ Sablier : + ${r.points} pts de rapidité`,
        `⏳ Hourglass: + ${r.points} speed pts`,
      );
    case 'earned':
      return `${tr('🎁 Nouveau joker', '🎁 New joker')} : ${JOKERS[r.joker].icon} ${jokerName(r.joker)}`;
  }
}

/** This player already answered the current question (`joker:state.answered`, T42). */
export function answeredNow(state: PlayerJokersPayload, playerId: string | null): boolean {
  return playerId !== null && !!state.answered?.includes(playerId);
}

/**
 * Why this joker can't be played now (greyed out with this reason), null when it can. Without a
 * question type: playable (the server decides).
 */
export function jokerBlocked(
  state: PlayerJokersPayload,
  joker: JokerType,
  answered = false,
): string | null {
  if (!state.questionType) return null;
  const reason = jokerRefusal(state.questionType, joker, { buzzer: !!state.buzzer, answered });
  return reason && tr(reason, REFUSALS_EN[reason] ?? reason);
}

/** Can this joker be played now (question type known)? Without a type: yes (server decides). */
export function jokerPlayable(
  state: PlayerJokersPayload,
  joker: JokerType,
  answered = false,
): boolean {
  return jokerBlocked(state, joker, answered) === null;
}

/** The question takes no joker at all (e.g. a poll, a « Buzzer » question): the bar is hidden. */
export function noJokersHere(state: PlayerJokersPayload): boolean {
  return !!state.questionType && !jokerAvailability(state.questionType, !!state.buzzer).jokers;
}

/**
 * Players this joker may target (same rules as the server): not yourself; team mode → attacks
 * on the other teams, Copieur in your own team (Voleur: no target, T51); one attack per target per question;
 * Gel / Brouilleur only on players who haven't answered yet (T42).
 */
export function eligibleTargets(
  state: PlayerJokersPayload,
  joker: JokerType,
  myTeamId: number | null,
): LobbyMember[] {
  const info = JOKERS[joker];
  if (!info.target) return [];
  return state.others
    .filter((p) => {
      if (myTeamId !== null && p.teamId !== undefined) {
        const same = p.teamId === myTeamId;
        if (joker === 'copy' && !same) return false;
        if (info.attack && same) return false;
      }
      if ((joker === 'freeze' || joker === 'scramble') && state.answered?.includes(p.id))
        return false;
      return !(info.attack && state.attacked.includes(p.id));
    })
    .map(({ id, nickname, avatar }) => ({ id, nickname, avatar }));
}

/** TV queue of announcements: one shown at a time, the next one when it is done (`null`). */
export function nextAnnouncements<T>(queue: T[], added: T | null): T[] {
  return added === null ? queue.slice(1) : [...queue, added];
}
