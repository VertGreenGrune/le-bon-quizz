import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import {
  SHAPES,
  type HostActionPayload,
  type QuestionRevealPayload,
  type QuestionShowPayload,
  type RankedPlayer,
} from '@lbq/shared';
import { Avatar } from '../components/Avatar';
import { ChainQuizDialog } from '../components/ChainQuizDialog';
import { ColorBoardView } from '../components/ColorBoard';
import { Drawing } from '../components/Drawing';
import { GainBadge } from '../components/GainBadge';
import { RevealImage } from '../components/RevealImage';
import { ShapeIcon, shapeBg } from '../components/shapes';
import { useQuestionClip } from '../host/clipPlayer';
import {
  currentQuestion,
  podiumIsNext,
  remainingMsAt,
  teamLobbyStatus,
  type HostGameState,
} from '../host/hostReducer';
import { joinOrigins, joinUrl } from '../host/joinUrl';
import { QuestionTypeBadge } from '../host/questionType';
import { useNow } from '../host/useHostGame';
import { chainActions } from '../lib/chain';
import { getSocket } from '../lib/socket';
import { loadHostPhone } from './hostPhone';
import type { PlayerScreen, PlayerState } from './playerState';
import { currentPin } from './playerStore';
import { useScreen } from './screenStore';
import { isEnglish, pickLang, tr } from '../lib/i18n';

/**
 * « 📱 Sans TV » (T69): each phone shows what the TV would — the question, the reveal, the
 * ranking — around the usual answer screens; the host's phone also gets the game controls.
 */

/** The current question as the TV would show it (`question:show`), « Sans TV » only. */
export function usePhoneQuestion(s: PlayerState): QuestionShowPayload | null {
  const screen = useScreen();
  if (!s.phones) return null;
  const q = currentQuestion(screen);
  if (!q || q.index !== s.questionIndex) return null;
  // T70: a phone in English reads the English texts the server sent beside the French ones.
  return q.en && isEnglish() ? { ...q, ...q.en } : q;
}

/** This phone created the game: its `hostToken` (null for the other players). */
export function useHostToken(s: PlayerState): { pin: string; hostToken: string } | null {
  if (!s.phones) return null;
  const pin = currentPin();
  const hostToken = loadHostPhone(pin);
  return pin && hostToken ? { pin, hostToken } : null;
}

/** Font size for a choice text on its button: the longer the text, the smaller. */
export function choiceTextClass(text: string): string {
  const n = text.length;
  if (n <= 14) return 'text-2xl';
  if (n <= 30) return 'text-xl';
  if (n <= 50) return 'text-lg';
  return 'text-base';
}

/** Inside an answer button: the shape, and (« Sans TV ») the choice text beside it. */
export function ChoiceFace({ index, label }: { index: number; label?: string }) {
  const shape = SHAPES[index]!;
  if (!label)
    return (
      <ShapeIcon
        shape={shape.shape}
        className="size-1/2 max-h-32 max-w-32 fill-white drop-shadow"
      />
    );
  return (
    <span className="flex size-full flex-col items-center justify-center gap-1 px-2 py-2 text-center">
      <ShapeIcon shape={shape.shape} className="size-8 shrink-0 fill-white drop-shadow" />
      <span
        className={`leading-tight font-black break-words hyphens-auto drop-shadow ${choiceTextClass(label)}`}
        lang="fr"
      >
        {label}
      </span>
    </span>
  );
}

/** Picture of the question, clearing up over the answering time like on the TV. */
function QuestionPicture({
  q,
  screen,
  className,
}: {
  q: QuestionShowPayload;
  screen: HostGameState;
  className: string;
}) {
  const answering = screen.phase === 'ANSWERING';
  const now = useNow(answering && !!q.imageEffect);
  if (!q.imageUrl) return null;
  const remainingMs = remainingMsAt(screen, now);
  const totalMs = q.timeLimitSec * 1000;
  const progress = !answering
    ? screen.phase === 'QUESTION_INTRO'
      ? 0
      : 1
    : remainingMs != null
      ? 1 - remainingMs / totalMs
      : 0;
  return (
    <RevealImage
      src={q.imageUrl}
      effect={q.imageEffect}
      progress={progress}
      seed={`${q.imageUrl}#${q.index}`}
      className={className}
    />
  );
}

/** QUESTION_INTRO: the question alone, big, with its picture. */
export function QuestionIntro({ q, children }: { q: QuestionShowPayload; children?: ReactNode }) {
  const screen = useScreen();
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-4 overflow-y-auto p-5 text-center">
      <QuestionTypeBadge question={q} className="text-sm" />
      <motion.h2
        data-testid="phone-question"
        initial={{ scale: 0.85, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className={`w-full rounded-2xl bg-white px-4 py-4 font-black text-gray-900 shadow-lg ${
          q.text.length > 120 ? 'text-xl' : 'text-2xl'
        }`}
      >
        {q.text}
      </motion.h2>
      {q.imageUrl && !q.missing && !q.colors && (
        <QuestionPicture q={q} screen={screen} className="max-h-[35dvh] rounded-xl shadow-lg" />
      )}
      {children}
    </div>
  );
}

/**
 * ANSWERING: the question in a strip above the answer screen (2 lines); a tap shows it whole,
 * with its picture.
 */
export function QuestionStrip({ q }: { q: QuestionShowPayload }) {
  const screen = useScreen();
  const [open, setOpen] = useState(false);
  // « Qu'est-ce qui a disparu ? » / « Couleurs perdues »: the answer screen has the picture.
  const picture = !!q.imageUrl && !q.missing && !q.colors;
  return (
    <>
      <button
        type="button"
        data-testid="question-strip"
        onClick={() => setOpen(true)}
        className="mx-3 mt-2 flex shrink-0 items-center gap-2 rounded-xl bg-white px-3 py-2 text-left text-gray-900 shadow"
      >
        {picture && (
          <QuestionPicture q={q} screen={screen} className="h-12 w-auto shrink-0 rounded-md" />
        )}
        <span className="line-clamp-2 min-w-0 flex-1 text-base leading-snug font-black">
          {q.text}
        </span>
        <span
          className="shrink-0 text-lg"
          aria-label={tr('Voir la question en entier', 'See the whole question')}
        >
          🔍
        </span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Question"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-gray-950/90 p-5 text-center"
          >
            <h2 className="w-full rounded-2xl bg-white px-4 py-4 text-2xl font-black text-gray-900">
              {q.text}
            </h2>
            {picture && (
              <QuestionPicture q={q} screen={screen} className="max-h-[55dvh] rounded-xl" />
            )}
            <p className="font-bold opacity-80">Touche pour revenir à ta réponse</p>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/**
 * « Couleurs perdues » / « Qu'est-ce qui a disparu ? » while memorizing: the picture the TV would
 * show (`question:show`), on the phone.
 */
export function MemoPicture({ q }: { q: QuestionShowPayload }) {
  const title = q.colors
    ? tr('Retiens les couleurs !', 'Remember the colors!')
    : tr('Regarde bien l’image…', 'Look closely at the picture…');
  const hint = q.colors
    ? tr(
        'Tout à l’heure, il faudra les remettre à leur place.',
        'Soon you will have to put them back.',
      )
    : tr(
        'Un élément va disparaître : il faudra toucher l’endroit où il était.',
        'Something will disappear: you will have to tap where it was.',
      );
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-3 p-4 text-center">
      <h2 className="text-2xl leading-tight font-black" data-testid="phone-memo">
        👀 {title}
      </h2>
      <p className="font-semibold opacity-85">{hint}</p>
      <div className="flex min-h-0 w-full flex-1 items-center justify-center">
        {q.colors ? (
          <ColorBoardView
            board={q.colors.board}
            colors={q.colors.colors}
            colored
            numbers={!!q.colors.board.imageUrl}
            fit
            className="size-full"
          />
        ) : (
          q.imageUrl && (
            <RevealImage
              src={q.imageUrl}
              progress={1}
              className="max-h-full max-w-full rounded-xl shadow-lg"
            />
          )
        )}
      </div>
    </div>
  );
}

/** « Dessine-moi »: the guessers watch the drawing on their phone (no TV). */
export function PhoneDrawing() {
  const screen = useScreen();
  const strokes = screen.drawing.index === screen.questionIndex ? screen.drawing.strokes : [];
  return (
    <div className="flex shrink-0 justify-center px-3 pt-2">
      <Drawing
        strokes={strokes}
        label={
          screen.draw?.drawer
            ? tr(
                `Dessin de ${screen.draw.drawer.nickname}`,
                `${screen.draw.drawer.nickname}’s drawing`,
              )
            : tr('Dessin', 'Drawing')
        }
        className="h-auto max-h-[38dvh] w-full max-w-md rounded-xl bg-white shadow-lg"
      />
    </div>
  );
}

/**
 * REVEAL, under the phone's own result: what the TV shows for the simple types — the choices
 * with their counts, the typed answers, the votes, the words.
 */
export function PhoneReveal({ s }: { s: PlayerState }) {
  const screen = useScreen();
  const q = usePhoneQuestion(s);
  const reveal: QuestionRevealPayload | null =
    s.phones && screen.reveal && screen.questionIndex === s.questionIndex ? screen.reveal : null;
  if (!q || !reveal) return null;
  const rows: ReactNode[] = [];
  if (q.choices.length > 0 && reveal.distribution.length > 0) {
    const max = Math.max(1, ...reveal.distribution);
    q.choices.forEach((text, i) => {
      const right = reveal.correctIndexes.includes(i);
      const count = reveal.distribution[i] ?? 0;
      rows.push(
        <li
          key={i}
          className={`relative flex items-center gap-2 overflow-hidden rounded-lg px-3 py-2 text-left font-bold ${
            right || reveal.correctIndexes.length === 0 ? '' : 'opacity-60'
          } bg-black/30`}
        >
          <span
            className={`absolute inset-y-0 left-0 ${shapeBg[SHAPES[i]!.color]}`}
            style={{ width: `${(count / max) * 100}%` }}
            aria-hidden="true"
          />
          <ShapeIcon shape={SHAPES[i]!.shape} className="relative size-5 shrink-0 fill-white" />
          <span className="relative min-w-0 flex-1 break-words">{text}</span>
          {right && <span className="relative">✅</span>}
          <span className="relative tabular-nums">{count}</span>
        </li>,
      );
    });
  }
  if (reveal.acceptedAnswers)
    rows.push(
      <li key="accepted" className="rounded-lg bg-white px-3 py-2 font-black text-answer-green">
        ✅ {pickLang(reveal.acceptedAnswers, reveal.en?.acceptedAnswers).join(' · ')}
      </li>,
    );
  for (const t of reveal.topAnswers ?? [])
    rows.push(
      <li
        key={`t-${t.text}`}
        className={`flex justify-between gap-2 rounded-lg px-3 py-1 font-bold ${
          t.correct ? 'bg-white/90 text-answer-green' : 'bg-black/30 line-through opacity-75'
        }`}
      >
        <span className="min-w-0 break-words">{t.text}</span>
        <span className="tabular-nums">{t.count}</span>
      </li>,
    );
  for (const v of reveal.votes ?? [])
    rows.push(
      <li
        key={`v-${v.nickname}`}
        className="flex items-center gap-2 rounded-lg bg-black/30 px-3 py-1"
      >
        <Avatar id={v.avatar} size="xs" />
        <span className="min-w-0 flex-1 truncate font-bold">{v.nickname}</span>
        <span className="font-black tabular-nums">{v.count}</span>
      </li>,
    );
  if (reveal.words?.length)
    rows.push(
      <li key="words" className="flex flex-wrap justify-center gap-2 rounded-lg bg-black/30 p-2">
        {reveal.words.slice(0, 15).map((w) => (
          <span
            key={w.text}
            className="font-black"
            style={{ fontSize: `${0.9 + w.count * 0.2}rem` }}
          >
            {w.text}
          </span>
        ))}
      </li>,
    );
  return (
    <div className="flex w-full max-w-sm flex-col gap-2" data-testid="phone-reveal">
      <p className="rounded-xl bg-white/90 px-3 py-2 text-left text-sm font-bold text-gray-900">
        {q.text}
      </p>
      {rows.length > 0 && <ul className="flex flex-col gap-1.5">{rows}</ul>}
    </div>
  );
}

/** LEADERBOARD: the whole ranking with what each player just earned. */
export function PhoneLeaderboard({ s }: { s: PlayerState }) {
  const screen = useScreen();
  if (!s.phones || screen.leaderboard.length === 0) return null;
  return (
    <ol className="flex w-full max-w-sm flex-col gap-1.5" data-testid="phone-leaderboard">
      {screen.leaderboardTeams.length > 0 &&
        screen.leaderboardTeams.map((t) => (
          <li
            key={`team-${t.id}`}
            className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 font-black ${shapeBg[SHAPES[t.id]!.color]}`}
          >
            <span className="truncate">{t.name}</span>
            <span className="flex items-center gap-2 tabular-nums">
              {t.gained !== undefined && <GainBadge gained={t.gained} instant={false} />}
              {t.score}
            </span>
          </li>
        ))}
      {screen.leaderboard.map((p: RankedPlayer, i) => (
        <motion.li
          key={p.nickname}
          initial={{ x: -30, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ delay: i * 0.05 }}
          className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-left font-bold ${
            p.nickname === s.nickname ? 'bg-white text-brand' : 'bg-black/25'
          }`}
        >
          <span className="w-6 text-right tabular-nums">{i + 1}</span>
          <Avatar id={p.avatar} size="xs" />
          <span className="min-w-0 flex-1 truncate">{p.nickname}</span>
          {p.gained !== undefined && <GainBadge gained={p.gained} instant={false} />}
          <span className="tabular-nums">{p.score}</span>
        </motion.li>
      ))}
    </ol>
  );
}

/** The QR code to `/join?pin=` and the PIN. */
function InviteCard({ pin }: { pin: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl bg-white p-4 text-gray-900 shadow-xl">
      <QRCodeSVG
        value={joinUrl(joinOrigins()[0]!, pin)}
        size={180}
        marginSize={1}
        title={tr('Scanner pour rejoindre', 'Scan to join')}
        data-testid="phone-qr"
      />
      <p className="text-sm font-bold text-gray-600">{tr('Code PIN', 'PIN')}</p>
      <p className="text-4xl font-black tracking-[0.15em] tabular-nums" data-testid="phone-pin">
        {pin}
      </p>
    </div>
  );
}

/** « 📤 Partager le lien »: the phone's share sheet, else the link copied. */
function ShareButton({ pin }: { pin: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const link = joinUrl(joinOrigins()[0]!, pin);
    try {
      if (navigator.share)
        await navigator.share({
          title: 'Le Bon Quizz',
          text: tr(
            `Rejoins ma partie de Le Bon Quizz : ${link}`,
            `Join my Le Bon Quizz game: ${link}`,
          ),
          url: link,
        });
      else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      }
    } catch {
      // cancelled
    }
  };
  return (
    <button
      type="button"
      onClick={() => void share()}
      className="rounded-xl border-2 border-white px-4 py-2 font-black"
    >
      {copied
        ? tr('✅ Lien copié', '✅ Link copied')
        : tr('📤 Partager le lien', '📤 Share the link')}
    </button>
  );
}

/**
 * « 📱 QR code » during the game (host): the QR code again, so a player whose phone died (or who
 * closed the page) can come back on any phone with the same nickname.
 */
function InviteDialog({ pin, onClose }: { pin: string; onClose: () => void }) {
  const screen = useScreen();
  const offline = screen.players.filter((p) => p.offline);
  return (
    <motion.div
      role="dialog"
      aria-label={tr('QR code de la partie', 'Game QR code')}
      data-testid="invite-dialog"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-4 overflow-y-auto bg-gray-950/95 p-5 text-center"
      onClick={onClose}
    >
      <div onClick={(e) => e.stopPropagation()} className="flex flex-col items-center gap-4">
        <InviteCard pin={pin} />
        <p className="max-w-xs font-semibold">
          {tr(
            'La partie a commencé : un joueur qui a perdu la connexion scanne ce code et entre le même pseudo pour reprendre sa place (score gardé).',
            'The game has started: a player who lost the connection scans this code and enters the same nickname to take their place back (score kept).',
          )}
        </p>
        {offline.length > 0 && (
          <div className="flex flex-col items-center gap-2">
            <p className="font-black">{tr('Hors ligne :', 'Offline:')}</p>
            <ul className="flex flex-wrap justify-center gap-2">
              {offline.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center gap-1.5 rounded-full bg-white/15 py-1 pr-3 pl-1 font-bold"
                >
                  <Avatar id={p.avatar} size="sm" />
                  {p.nickname}
                </li>
              ))}
            </ul>
          </div>
        )}
        <ShareButton pin={pin} />
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl bg-white px-6 py-3 text-lg font-black text-brand"
        >
          {tr('Fermer', 'Close')}
        </button>
      </div>
    </motion.div>
  );
}

/** Lobby: the QR code + PIN to invite the others, and who is there. */
export function PhoneLobby({ s, children }: { s: PlayerState; children?: ReactNode }) {
  const screen = useScreen();
  const pin = currentPin();
  const host = useHostToken(s);
  const [kicking, setKicking] = useState<string | null>(null);
  if (!pin) return null;
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-4 overflow-y-auto p-5 text-center">
      {s.quizTitle && (
        <h2 className="text-2xl leading-tight font-black" data-testid="phone-quiz-title">
          {pickLang(s.quizTitle, s.quizTitleEn)}
        </h2>
      )}
      <InviteCard pin={pin} />
      <p className="font-semibold opacity-90">
        {s.remote
          ? tr(
              'Envoie le lien à tes amis pour qu’ils rejoignent la partie.',
              'Send the link to your friends so they join the game.',
            )
          : tr(
              'Fais scanner ce QR code aux autres joueurs.',
              'Let the other players scan this QR code.',
            )}
      </p>
      <ShareButton pin={pin} />
      <p className="font-black">
        {screen.players.length} {tr('joueur', 'player')}
        {screen.players.length > 1 ? 's' : ''}
      </p>
      <ul className="flex flex-wrap justify-center gap-2">
        {screen.players.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              disabled={!host || p.nickname === s.nickname}
              onClick={() => setKicking(p.id)}
              className={`flex items-center gap-1.5 rounded-full bg-black/25 py-1 pr-3 pl-1 font-bold ${
                p.offline ? 'opacity-50' : ''
              }`}
            >
              <Avatar id={p.avatar} size="sm" />
              {p.nickname}
            </button>
          </li>
        ))}
      </ul>
      {host && kicking && (
        <ConfirmSheet
          text={`${tr('Exclure', 'Remove')} ${screen.players.find((p) => p.id === kicking)?.nickname ?? ''} ?`}
          confirm={tr('Exclure', 'Remove')}
          onConfirm={() => {
            hostEmit(host, 'host:kick', { playerId: kicking });
            setKicking(null);
          }}
          onCancel={() => setKicking(null)}
        />
      )}
      {children}
    </div>
  );
}

function ConfirmSheet({
  text,
  confirm,
  onConfirm,
  onCancel,
}: {
  text: string;
  confirm: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      role="dialog"
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 p-4"
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-sm flex-col gap-3 rounded-2xl bg-white p-5 text-gray-900"
      >
        <p className="text-xl font-black">{text}</p>
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-xl bg-answer-red py-3 text-lg font-black text-white"
        >
          {confirm}
        </button>
        <button type="button" onClick={onCancel} className="py-2 font-bold text-gray-600">
          {tr('Annuler', 'Cancel')}
        </button>
      </div>
    </div>
  );
}

type HostEvent =
  | 'host:start'
  | 'host:next'
  | 'host:end'
  | 'host:pause'
  | 'host:resume'
  | 'host:shuffle'
  | 'host:kick';

let reportError: (message: string) => void = () => {};

function hostEmit(
  auth: { pin: string; hostToken: string },
  event: HostEvent,
  extra: Record<string, unknown> = {},
) {
  const socket = getSocket();
  const emit = socket.emit as unknown as (
    e: string,
    p: unknown,
    ack: (r: { ok: boolean; error?: { message: string } }) => void,
  ) => void;
  emit.call(socket, event, { ...auth, ...extra }, (res) => {
    if (!res.ok && res.error) reportError(res.error.message);
  });
}

/**
 * The host's controls on their phone (« Sans TV »): one main button for the phase, the pause,
 * the end of the game, « 🔁 Enchaîner un quiz ».
 */
export function HostBar({ s, screen: phoneScreen }: { s: PlayerState; screen: PlayerScreen }) {
  const screen = useScreen();
  const host = useHostToken(s);
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const [chaining, setChaining] = useState(false);
  const [inviting, setInviting] = useState(false);
  useEffect(() => {
    reportError = setError;
    return () => {
      reportError = () => {};
    };
  }, []);
  useEffect(() => {
    if (!error) return;
    const id = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(id);
  }, [error]);
  if (!host || phoneScreen === 'kicked' || phoneScreen === 'lost') return null;
  const phase = screen.phase;
  const auth = (): HostActionPayload => host;
  const main =
    phase === 'LOBBY'
      ? {
          label: tr('▶ Commencer', '▶ Start'),
          event: 'host:start' as const,
          disabled:
            screen.mode === 'teams' ? !teamLobbyStatus(screen).ready : screen.players.length === 0,
        }
      : phase === 'QUESTION_INTRO' || phase === 'ANSWERING'
        ? { label: tr('⏭ Passer', '⏭ Skip'), event: 'host:next' as const }
        : phase === 'REVEAL' || phase === 'LEADERBOARD'
          ? {
              label: podiumIsNext(screen)
                ? tr('🏆 Voir le podium', '🏆 See the podium')
                : tr('Suivant ▶', 'Next ▶'),
              event: 'host:next' as const,
            }
          : null;
  const timed = phase === 'QUESTION_INTRO' || phase === 'ANSWERING';
  const over = phase === 'PODIUM' || phase === 'ENDED';
  return (
    <div
      data-testid="host-bar"
      className="flex shrink-0 flex-col gap-1 border-t-2 border-white/30 bg-gray-950/60 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      {error && (
        <p role="alert" className="text-center text-sm font-bold text-yellow-300">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <span className="text-xs font-black tracking-wide uppercase opacity-70">
          {tr('Animateur', 'Host')}
        </span>
        {phase === 'LOBBY' && screen.mode === 'teams' && (
          <button
            type="button"
            onClick={() => hostEmit(host, 'host:shuffle')}
            className="rounded-lg border-2 border-white/60 px-2 py-1.5 text-sm font-bold"
          >
            {tr('🔀 Mélanger', '🔀 Shuffle')}
          </button>
        )}
        {phase !== 'LOBBY' && phase !== 'ENDED' && phase !== null && (
          <button
            type="button"
            onClick={() => setInviting(true)}
            className="rounded-lg border-2 border-white/60 px-2 py-1.5 text-sm font-bold"
            aria-label={tr('Montrer le QR code', 'Show the QR code')}
          >
            📱 QR
          </button>
        )}
        {timed && !screen.paused && (
          <button
            type="button"
            onClick={() => hostEmit(host, 'host:pause')}
            className="rounded-lg border-2 border-white/60 px-2 py-1.5 text-sm font-bold"
            aria-label="Pause"
          >
            ⏸
          </button>
        )}
        {over && (
          <button
            type="button"
            onClick={() => setChaining(true)}
            className="rounded-lg border-2 border-white/60 px-2 py-1.5 text-sm font-bold"
          >
            {tr('🔁 Enchaîner', '🔁 Next quiz')}
          </button>
        )}
        {phase !== 'ENDED' && phase !== null && (
          <button
            type="button"
            onClick={() => setEnding(true)}
            className="rounded-lg px-2 py-1.5 text-sm font-bold underline opacity-80"
          >
            {tr('Terminer', 'End')}
          </button>
        )}
        {main && (
          <button
            type="button"
            data-testid="host-main"
            disabled={main.disabled}
            onClick={() => hostEmit(host, main.event)}
            className="ml-auto rounded-xl bg-answer-green px-4 py-2 text-lg font-black shadow-[inset_0_-4px_0_rgba(0,0,0,0.25)] disabled:opacity-50"
          >
            {main.label}
          </button>
        )}
      </div>
      {ending && (
        <ConfirmSheet
          text={tr('Terminer la partie pour tout le monde ?', 'End the game for everyone?')}
          confirm={tr('Terminer la partie', 'End the game')}
          onConfirm={() => {
            hostEmit(host, 'host:end');
            setEnding(false);
          }}
          onCancel={() => setEnding(false)}
        />
      )}
      {inviting && <InviteDialog pin={host.pin} onClose={() => setInviting(false)} />}
      {chaining && (
        <ChainQuizDialog actions={chainActions(auth)} onClose={() => setChaining(false)} />
      )}
    </div>
  );
}

/** Over the pause screen, for the host: resume, or go on without the missing players. */
export function HostPauseControls({ s }: { s: PlayerState }) {
  const host = useHostToken(s);
  const [inviting, setInviting] = useState(false);
  if (!host || !s.paused || s.resumeAt !== null) return null;
  const label = s.paused.byHost
    ? tr('▶ Reprendre', '▶ Resume')
    : `${tr('Continuer sans', 'Go on without')} ${s.paused.waitingFor.map((p) => p.nickname).join(', ')}`;
  return (
    <div className="flex flex-col items-center gap-3">
      {s.paused.waitingFor.length > 0 && (
        // A phone that died: it comes back on any phone, with the QR code and the same nickname.
        <button
          type="button"
          onClick={() => setInviting(true)}
          className="rounded-xl border-2 border-white px-5 py-2 font-black"
        >
          {tr('📱 Montrer le QR code', '📱 Show the QR code')}
        </button>
      )}
      <button
        type="button"
        data-testid="host-resume"
        onClick={() => hostEmit(host, 'host:resume')}
        className="rounded-xl bg-white px-5 py-3 text-lg font-black text-brand"
      >
        {label}
      </button>
      {inviting && <InviteDialog pin={host.pin} onClose={() => setInviting(false)} />}
    </div>
  );
}

/**
 * Sound clips (blind tests): in the same room on the host's phone only, remotely on every phone.
 * Returns what to tell the player.
 */
export function usePhoneClip(s: PlayerState): { playsHere: boolean; replay: () => void } | null {
  const screen = useScreen();
  const host = useHostToken(s);
  const playsHere = s.phones && (s.remote || !!host);
  const q = playsHere ? currentQuestion(screen) : null;
  const clip = useQuestionClip(q, playsHere ? screen.phase : null, !!screen.paused);
  if (!s.phones) return null;
  return { playsHere, replay: clip.replay };
}

const ClipContext = createContext<ReturnType<typeof usePhoneClip>>(null);

/** One clip player for the whole page: it keeps playing from one phone screen to the next. */
export function PhoneClipProvider({ s, children }: { s: PlayerState; children: ReactNode }) {
  const clip = usePhoneClip(s);
  return <ClipContext.Provider value={clip}>{children}</ClipContext.Provider>;
}

/** « 🎵 » line under the question when it has a sound clip. */
export function ClipLine({ q }: { q: QuestionShowPayload }) {
  const clip = useContext(ClipContext);
  if (!clip || !q.audio) return null;
  const atReveal = !!q.audioOnReveal;
  if (!clip.playsHere)
    return (
      <p className="rounded-xl bg-black/25 px-3 py-2 text-sm font-bold">
        🔊{' '}
        {atReveal
          ? tr('Un son à la révélation', 'A sound at the reveal')
          : tr('Écoute bien', 'Listen')}{' '}
        : {tr('il sort du téléphone de l’animateur', 'it plays on the host’s phone')}
      </p>
    );
  return (
    <button
      type="button"
      onClick={clip.replay}
      className="rounded-xl bg-black/25 px-3 py-2 text-sm font-bold"
    >
      🎵{' '}
      {atReveal
        ? tr('Le son se joue à la révélation', 'The sound plays at the reveal')
        : tr('Écoute bien !', 'Listen!')}{' '}
      · {tr('↻ Rejouer', '↻ Replay')}
    </button>
  );
}
