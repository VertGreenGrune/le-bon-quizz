import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import {
  SHAPES,
  answerCancellable,
  type BuzzerStatus,
  type DrawStatus,
  type ListStatus,
  type WagerStatus,
  type PotatoStatus,
  type DrawStroke,
  type LobbyMember,
  type QuestionRevealPayload,
  type QuestionShowPayload,
  type RankedPlayer,
  type RankedTeam,
  type SurvivalStatePayload,
} from '@lbq/shared';
import { Avatar, type AvatarSize } from '../components/Avatar';
import { Confetti, CountUp } from '../components/motion';
import { useTheme } from '../themes';
import { ThemeLobbyTitle } from '../themes/ThemedMain';
import { RevealImage } from '../components/RevealImage';
import { ShapeIcon, shapeBg } from '../components/shapes';
import { formatValue } from '../lib/numbers';
import { joinOrigins, joinUrl } from './joinUrl';
import { MORE_TYPES, MoreTypeHint, MoreTypeReveal } from './moreTypeScreens';
import { BluffHint, BluffReveal } from './bluffScreens';
import { BuzzerPanel, BuzzerRevealView } from './buzzerScreens';
import { DrawIntroLine, DrawStage } from './drawScreens';
import { ListStage } from './listScreens';
import { WagerStage } from './wagerScreens';
import { WavelengthIntroLine, WavelengthStage } from './wavelengthScreens';
import { PotatoRevealView, PotatoStage } from './potatoScreens';
import { ColorsStage } from './colorsScreens';
import { MissingStage } from './missingScreens';
import { PointlessRevealView } from './pointlessScreens';
import { MatchStage } from './matchScreens';
import { TICK_FROM_SEC, useMuted, useSoundLevels } from './sounds';
import { TeamRanking } from './teamScreens';
import { JokerIcons } from './jokerScreens';
import { Hearts } from './survivalScreens';
import { heartsText, survivalLabel } from '../lib/survival';
import { GainBadge } from '../components/GainBadge';
import { nextSliderMargin, type AcceptInput } from './accept';
import { AcceptButton, AcceptedTag } from './acceptControls';
import { QuestionTypeBadge } from './questionType';
import { Bi, useBi, useBilingual } from '../lib/i18n';

// ---------- Lobby ----------

export function LobbyScreen({
  pin,
  quizTitle,
  quizTitleEn,
  players,
  onKick,
  teamLobby,
  hearts,
  evening,
  test = false,
}: {
  pin: string;
  /** Quiz being played (T47), shown above the PIN. */
  quizTitle?: string;
  /** T70: the title in English (bilingual game). */
  quizTitleEn?: string;
  players: LobbyMember[];
  onKick: (playerId: string) => void;
  /** Team mode: team columns, shown instead of the player list. */
  teamLobby?: ReactNode;
  /** « Survie »: hearts each player starts with. */
  hearts?: number;
  /** A chained quiz (T66): « 🌙 Classement de la soirée » so far. */
  evening?: ReactNode;
  /** « 🧪 Tester » (T66): a test game, with a button to open a phone in a small window. */
  test?: boolean;
}) {
  const origins = useMemo(() => joinOrigins(), []);
  const bi = useBi();
  const [originIndex, setOriginIndex] = useState(0);
  const origin = origins[originIndex] ?? origins[0]!;

  const theme = useTheme();

  return (
    <div className="flex flex-1 flex-col items-center gap-8 p-8">
      <ThemeLobbyTitle theme={theme} />
      {quizTitle && (
        <motion.h1
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          data-testid="lobby-quiz-title"
          className="line-clamp-3 max-w-5xl text-center font-display text-5xl leading-tight font-black text-balance drop-shadow"
        >
          <Bi fr={quizTitle} en={quizTitleEn} />
        </motion.h1>
      )}
      <motion.div
        initial={{ y: -40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 160, damping: 18 }}
        className="flex items-center gap-10 rounded-2xl bg-white px-10 py-6 text-brand shadow-xl"
      >
        <div className="flex flex-col items-center gap-2">
          <p className="text-2xl font-semibold">
            {bi('Rejoignez sur', 'Join at')}{' '}
            <span className="font-black">{origin.replace(/^https?:\/\//, '')}/join</span>
          </p>
          <p className="text-xl font-semibold">{bi('Code PIN du jeu', 'Game PIN')}</p>
          <p className="text-8xl font-black tracking-[0.15em] tabular-nums">{pin}</p>
          {origins.length > 1 && (
            // Several network cards on the PC: let the host pick the one the phones are on.
            <button
              type="button"
              onClick={() => setOriginIndex((i) => (i + 1) % origins.length)}
              className="text-sm font-semibold text-gray-500 underline underline-offset-4 hover:text-brand"
            >
              QR code injoignable ? Essayer une autre adresse ({originIndex + 1}/{origins.length})
            </button>
          )}
        </div>
        <QRCodeSVG
          value={joinUrl(origin, pin)}
          size={224}
          marginSize={2}
          title="Scanner pour rejoindre la partie"
        />
      </motion.div>

      <div className="flex items-center gap-3 text-3xl font-bold">
        <motion.span
          key={players.length}
          initial={players.length > 0 ? { scale: 1.4 } : false}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 500, damping: 14 }}
          className="rounded-lg bg-panel px-4 py-1 tabular-nums"
        >
          {players.length}
        </motion.span>
        {players.length > 1 ? 'joueurs' : 'joueur'}
      </div>

      {test && (
        <div
          className="flex items-center gap-4 rounded-2xl bg-panel px-6 py-3 text-xl font-bold"
          data-testid="test-lobby"
        >
          <span>🧪 Partie de test : rien n’est enregistré.</span>
          <button
            type="button"
            onClick={() => openTestPhone(pin)}
            className="rounded-xl bg-white px-5 py-2 font-black text-brand shadow"
          >
            📱 Ouvrir un téléphone
          </button>
        </div>
      )}
      {evening}
      {hearts !== undefined && (
        <p
          className="rounded-2xl bg-panel px-8 py-3 text-center text-2xl font-bold"
          data-testid="survival-rules"
        >
          💀 Survie : {heartsText(hearts, hearts)} chacun · une erreur = un cœur en moins · le
          dernier en vie gagne
        </p>
      )}

      {players.length === 0 && (
        <p className="animate-pulse text-2xl opacity-80">En attente des joueurs…</p>
      )}
      {teamLobby ??
        (players.length > 0 && (
          <ul className="flex max-w-6xl flex-wrap justify-center gap-3">
            <AnimatePresence>
              {players.map((p) => (
                <motion.li
                  key={p.id}
                  layout
                  initial={{ scale: 0, opacity: 0, rotate: -8 }}
                  animate={{ scale: 1, opacity: 1, rotate: 0 }}
                  exit={{ scale: 0, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 15 }}
                >
                  <button
                    type="button"
                    onClick={() => onKick(p.id)}
                    title="Cliquer pour exclure"
                    className="group flex items-center gap-4 rounded-full bg-panel py-3 pr-8 pl-3 text-3xl font-bold hover:bg-answer-red hover:line-through"
                  >
                    <motion.span
                      initial={{ scale: 0, rotate: -40 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 10, delay: 0.15 }}
                      className="flex"
                    >
                      <Avatar id={p.avatar} size="lg" />
                    </motion.span>
                    {p.nickname}
                    {hearts !== undefined && (
                      <Hearts hearts={hearts} max={hearts} className="text-xl" />
                    )}
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        ))}
    </div>
  );
}

/**
 * « 🧪 Tester » (T66): a phone-sized window on the join page (the phone session is kept per
 * browser, so one such window per browser; other phones scan the QR code).
 */
function openTestPhone(pin: string) {
  // Same PC: the page's own address (the QR code's LAN address may not be reachable from here).
  window.open(`/join?pin=${pin}`, `lbq-phone-${pin}`, 'popup,width=400,height=820');
}

// ---------- Question intro ----------

export function QuestionIntroScreen({
  index,
  total,
  question,
  progress,
  remainingMs = null,
  jokers = false,
}: {
  index: number;
  total: number;
  question: QuestionShowPayload | null;
  /** 0 → 1 over the intro duration, null if unknown. */
  progress: number | null;
  remainingMs?: number | null;
  /** Players can play jokers on this question (T42): « 🃏 Jouez vos jokers ! ». */
  jokers?: boolean;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-10 p-8">
      <motion.div
        initial={{ y: -30, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="flex flex-wrap items-center justify-center gap-4"
      >
        <p className="rounded-full bg-panel px-6 py-2 font-display text-2xl font-bold">
          Question {index + 1} / {total}
        </p>
        {question && <QuestionTypeBadge question={question} className="py-2 text-2xl" />}
      </motion.div>
      <motion.h2
        key={index}
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 16, delay: 0.1 }}
        className="max-w-5xl rounded-2xl bg-white px-10 py-8 text-center text-5xl font-black text-black shadow-xl"
      >
        {question ? <Bi fr={question.text} en={question.en?.text} /> : '…'}
      </motion.h2>
      <DrawIntroLine question={question} />
      <WavelengthIntroLine question={question} />
      {jokers && (
        <motion.p
          data-testid="intro-jokers"
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: [0.6, 1.1, 1], opacity: 1 }}
          transition={{ delay: 0.3, duration: 0.4 }}
          className="flex items-center gap-4 rounded-full bg-panel px-8 py-3 font-display text-4xl font-black text-white"
        >
          🃏 Jouez vos jokers !
          {remainingMs != null && (
            <span className="flex size-14 items-center justify-center rounded-full bg-white tabular-nums text-brand">
              {Math.max(0, Math.ceil(remainingMs / 1000))}
            </span>
          )}
        </motion.p>
      )}
      {progress != null && (
        <div className="h-3 w-full max-w-3xl overflow-hidden rounded-full bg-panel">
          <div
            data-testid="intro-progress"
            className="h-full bg-white transition-[width] duration-100 ease-linear"
            style={{ width: `${Math.min(100, progress * 100)}%` }}
          />
        </div>
      )}
    </div>
  );
}

// ---------- Answering + reveal (same layout) ----------

export function QuestionScreen({
  question,
  remainingMs,
  answered,
  answerTotal,
  reveal,
  instant,
  onReplay,
  buzzer = null,
  onJudge = () => {},
  draw = null,
  drawing = [],
  list = null,
  wager = null,
  potato = null,
  paused = false,
  onAccept,
}: {
  question: QuestionShowPayload | null;
  remainingMs: number | null;
  answered: number;
  answerTotal: number;
  reveal: QuestionRevealPayload | null;
  /** Screen restored by a reload (host:rejoin): don't replay entrance animations. */
  instant: boolean;
  /** « Rejouer » the question's sound clip. */
  onReplay: () => void;
  /** « Buzzer » question: who has the hand / answered wrong (`game:state.buzzer`). */
  buzzer?: BuzzerStatus | null;
  /** « Buzzer »: ✅ / ❌ on the answer said out loud. */
  onJudge?: (correct: boolean) => void;
  /** « Dessine-moi »: who draws / found it (`game:state.draw`) and the live drawing. */
  draw?: DrawStatus | null;
  drawing?: readonly DrawStroke[];
  /** « Liste chrono »: what was found so far (`game:state.list`). */
  list?: ListStatus | null;
  /** « Paris sur les réponses »: the stage and who guessed (`game:state.wager`). */
  wager?: WagerStatus | null;
  /** « Patate chaude »: the holder, the passes, the round's time (`game:state.potato`). */
  potato?: (PotatoStatus & { at: number }) | null;
  /** The game is paused (« Patate chaude »: the bomb stops ticking). */
  paused?: boolean;
  /** Reveal: « ✅ Accepter » a refused answer (T44; MCQ, vrai / faux, réponse libre, curseur). */
  onAccept?: (input: AcceptInput) => void;
}) {
  if (!question) {
    return <p className="m-auto animate-pulse text-3xl">Chargement de la question…</p>;
  }
  // « Patate chaude »: no clock (the fuse is secret), the bomb and the holder's sub-question.
  if (question.type === 'HOT_POTATO')
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-6">
        <div className="flex flex-col items-center gap-2">
          <QuestionTypeBadge question={question} className="text-xl" />
          <h2 className="w-full rounded-2xl bg-white px-8 py-3 text-center text-3xl font-black text-black shadow-lg">
            <Bi fr={question.text} en={question.en?.text} />
          </h2>
        </div>
        {reveal?.potato ? (
          <PotatoRevealView reveal={reveal.potato} instant={instant} />
        ) : (
          <PotatoStage show={question.potato} status={potato} paused={paused} instant={instant} />
        )}
        {reveal?.explanation && (
          <ExplanationCard
            text={reveal.explanation}
            en={reveal.en?.explanation}
            instant={instant}
          />
        )}
      </div>
    );
  const totalMs = question.timeLimitSec * 1000;
  // Picture effect: unrecognisable at the start of ANSWERING, clear at the end (frozen with the
  // clock while paused).
  const progress = reveal ? 1 : remainingMs != null ? 1 - remainingMs / totalMs : 0;
  const picture = question.imageUrl && (
    <RevealImage
      src={question.imageUrl}
      effect={question.imageEffect}
      progress={progress}
      seed={`${question.imageUrl}#${question.index}`}
      className="max-h-[40vh] min-h-0 rounded-xl shadow-lg"
    />
  );
  const listen = question.audio && !!question.audioOnReveal === (reveal != null) && (
    <ListenBadge
      compact={!!picture || reveal != null}
      atReveal={reveal != null}
      onReplay={onReplay}
    />
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 p-6">
      <div className="flex flex-col items-center gap-2">
        <QuestionTypeBadge question={question} className="text-xl" />
        <h2 className="w-full rounded-2xl bg-white px-8 py-5 text-center text-4xl font-black text-black shadow-lg">
          <Bi fr={question.text} en={question.en?.text} />
        </h2>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-between gap-6">
        <Countdown remainingMs={remainingMs} totalMs={totalMs} done={reveal != null} />

        {reveal && (question.imageEffect || listen) && (
          // The picture was hidden by its effect: show it clear next to the results.
          <div className="flex max-w-[35%] min-w-0 shrink-0 flex-col items-center gap-4">
            {question.imageEffect && picture}
            {listen}
          </div>
        )}

        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 self-stretch">
          {question.type === 'DRAW' ? (
            <DrawStage
              question={question}
              status={draw}
              strokes={drawing}
              reveal={reveal}
              instant={instant}
            />
          ) : question.type === 'LIST' ? (
            <ListStage question={question} status={list} reveal={reveal?.list} instant={instant} />
          ) : question.type === 'COLORS' ? (
            <ColorsStage question={question} reveal={reveal?.colors} instant={instant} />
          ) : question.type === 'WAGER' ? (
            <WagerStage
              question={question}
              status={wager}
              reveal={reveal?.wager}
              instant={instant}
              media={
                !reveal && (picture || listen) ? (
                  <>
                    {picture}
                    {listen}
                  </>
                ) : undefined
              }
            />
          ) : question.type === 'WAVELENGTH' ? (
            <WavelengthStage
              question={question}
              reveal={reveal?.wavelength}
              instant={instant}
              media={
                !reveal && (picture || listen) ? (
                  <>
                    {picture}
                    {listen}
                  </>
                ) : undefined
              }
            />
          ) : question.type === 'MATCH' ? (
            <MatchStage question={question} reveal={reveal?.match} instant={instant} />
          ) : question.type === 'MISSING' ? (
            <MissingStage question={question} reveal={reveal?.missing} instant={instant} />
          ) : reveal ? (
            reveal.buzzer ? (
              <BuzzerRevealView reveal={reveal.buzzer} instant={instant} />
            ) : reveal.bluff ? (
              <BluffReveal bluff={reveal.bluff} instant={instant} />
            ) : MORE_TYPES.includes(reveal.type) ? (
              <MoreTypeReveal reveal={reveal} instant={instant} questionIndex={question.index} />
            ) : reveal.pointless ? (
              <PointlessRevealView
                reveal={reveal.pointless}
                instant={instant}
                onAccept={onAccept}
              />
            ) : reveal.type === 'TYPE_ANSWER' ? (
              <TypedAnswersReveal reveal={reveal} instant={instant} onAccept={onAccept} />
            ) : reveal.type === 'SLIDER' ? (
              <SliderReveal reveal={reveal} instant={instant} onAccept={onAccept} />
            ) : (
              <>
                <DistributionChart
                  distribution={reveal.distribution}
                  correct={reveal.correctIndexes}
                  count={question.choices.length}
                  poll={reveal.type === 'POLL'}
                  instant={instant}
                  accepted={reveal.accepted?.choiceIndexes ?? []}
                  onAccept={reveal.type === 'POLL' ? undefined : onAccept}
                />
                {reveal.multiple && <AllFound count={reveal.multiple.allFound} instant={instant} />}
              </>
            )
          ) : (
            <>
              {picture && (
                <motion.div
                  initial={instant ? false : { scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="flex min-h-0 max-w-full justify-center"
                >
                  {picture}
                </motion.div>
              )}
              {listen}
              {question.buzzer ? (
                <>
                  {/* Au buzzer, an ORDER question still shows its items (to say the order). */}
                  <MoreTypeHint question={question} instant={instant} />
                  <BuzzerPanel
                    status={buzzer}
                    answer={question.buzzer.answer}
                    instant={instant}
                    onJudge={onJudge}
                  />
                </>
              ) : (
                <>
                  <AnswerHint question={question} />
                  <MoreTypeHint question={question} instant={instant} />
                  <BluffHint question={question} instant={instant} />
                </>
              )}
            </>
          )}
        </div>

        <div
          className={`flex w-32 shrink-0 flex-col items-center rounded-2xl bg-panel py-3 ${question.buzzer ? 'invisible' : ''}`}
        >
          <motion.span
            key={answered}
            initial={answered > 0 ? { scale: 1.5 } : false}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 500, damping: 15 }}
            className="text-5xl font-black tabular-nums"
          >
            {answered}
          </motion.span>
          <span className="text-lg font-semibold">
            {question.type === 'DRAW'
              ? 'trouvé'
              : question.type === 'LIST'
                ? 'complète'
                : question.wavelength?.stage === 'clue'
                  ? 'indice'
                  : 'réponse'}
            {answered > 1 ? 's' : ''}
            {answerTotal > 0 && <span className="opacity-70"> / {answerTotal}</span>}
          </span>
        </div>
      </div>

      {/* The last answers can still be cancelled for 2 s before the reveal (T43). */}
      {!reveal &&
        answerTotal > 0 &&
        answered >= answerTotal &&
        answerCancellable(question.type, !!question.buzzer) && (
          <motion.p
            initial={instant ? false : { scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="self-center rounded-full bg-panel px-8 py-3 text-3xl font-black"
          >
            ✅ Tout le monde a répondu !
          </motion.p>
        )}

      {question.choices.length > 0 && (
        <AnswerGrid
          choices={question.choices}
          choicesEn={question.en?.choices}
          // A poll has no right answer: nothing is dimmed at the reveal.
          correct={reveal && reveal.type !== 'POLL' ? reveal.correctIndexes : null}
          instant={instant}
        />
      )}
      {reveal?.explanation && (
        <ExplanationCard text={reveal.explanation} en={reveal.en?.explanation} instant={instant} />
      )}
    </div>
  );
}

/** « Select all » reveal: how many players ticked exactly the right choices. */
function AllFound({ count, instant }: { count: number; instant: boolean }) {
  return (
    <motion.p
      initial={instant ? false : { y: 20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay: instant ? 0 : 1.2 }}
      className="rounded-2xl bg-panel px-6 py-2 text-2xl font-black"
      data-testid="all-found"
    >
      {count === 0
        ? 'Personne n’a tout trouvé'
        : `${count} joueur${count > 1 ? 's ont' : ' a'} tout trouvé`}
    </motion.p>
  );
}

/** « 💡 Le saviez-vous ? »: the question's explanation, after the reveal animation. */
function ExplanationCard({
  text,
  en,
  instant,
}: {
  text: string;
  /** T70: the explanation in English (bilingual TV). */
  en?: string;
  instant: boolean;
}) {
  const bi = useBi();
  return (
    <motion.div
      initial={instant ? false : { y: 30, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay: instant ? 0 : 1.8, type: 'spring', stiffness: 200, damping: 20 }}
      className="flex items-start gap-4 rounded-2xl bg-white px-6 py-4 text-black shadow-lg"
      data-testid="explanation"
    >
      <span className="text-4xl" aria-hidden="true">
        💡
      </span>
      <div className="min-w-0">
        {/* Never themed (T40): the classic purple. */}
        <p className="text-xl font-black text-[#46178f]">
          {bi('Le saviez-vous ?', 'Did you know?')}
        </p>
        <p className="text-2xl leading-snug font-semibold whitespace-pre-line">
          <Bi
            fr={text}
            en={en}
            enClassName="mt-1 block text-xl font-semibold italic text-gray-600"
          />
        </p>
      </div>
    </motion.div>
  );
}

/** A sound clip plays on the TV: « Écoutez bien ! » + « Rejouer ». */
function ListenBadge({
  compact,
  atReveal,
  onReplay,
}: {
  /** Smaller, next to a picture / the reveal. */
  compact: boolean;
  atReveal: boolean;
  onReplay: () => void;
}) {
  const levels = useSoundLevels();
  const muted = useMuted() || levels.clips === 0;
  return (
    <motion.div
      initial={{ scale: 0.7, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      data-testid="listen-badge"
      className={`flex items-center rounded-2xl bg-panel font-black ${compact ? 'gap-3 px-5 py-3 text-2xl' : 'flex-col gap-3 px-10 py-6 text-4xl'}`}
    >
      <motion.span
        aria-hidden="true"
        animate={muted ? undefined : { rotate: [-10, 10, -10], scale: [1, 1.15, 1] }}
        transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
        className={compact ? 'text-4xl' : 'text-8xl'}
      >
        🎵
      </motion.span>
      <span>{atReveal ? 'Écoutez la réponse !' : 'Écoutez bien !'}</span>
      {muted && <span className="text-lg font-semibold opacity-80">(son coupé)</span>}
      <button
        type="button"
        onClick={onReplay}
        className="rounded-lg border-2 border-white/60 px-4 py-1 text-lg font-bold hover:bg-white/10"
      >
        ↻ Rejouer
      </button>
    </motion.div>
  );
}

/** Typed / slider questions: how to answer (on the phone), shown while answering. */
function AnswerHint({ question }: { question: QuestionShowPayload }) {
  const { slider } = question;
  const hint =
    question.type === 'TYPE_ANSWER'
      ? '✍️ Écris ta réponse sur ton téléphone'
      : question.type === 'POINTLESS'
        ? '💎 Une seule réponse : la plus rare possible !'
        : question.type === 'SLIDER' && slider
          ? `🎚️ Entre ${formatValue(slider.min, slider.unit)} et ${formatValue(slider.max, slider.unit)}`
          : question.type === 'POLL'
            ? '🗳️ Sondage : pas de bonne réponse !'
            : question.multiple
              ? '☑️ Plusieurs réponses possibles'
              : null;
  if (!hint) return null;
  return (
    <motion.p
      initial={{ y: 20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      className="rounded-2xl bg-panel px-8 py-4 text-center text-4xl font-black"
    >
      {hint}
    </motion.p>
  );
}

/** Réponse libre: the accepted answer(s), then the most typed answers (right ones in green). */
function TypedAnswersReveal({
  reveal,
  instant,
  onAccept,
}: {
  reveal: QuestionRevealPayload;
  instant: boolean;
  onAccept?: (input: AcceptInput) => void;
}) {
  const bilingual = useBilingual();
  const top = reveal.topAnswers ?? [];
  return (
    <div className="flex w-full max-w-5xl flex-col gap-5">
      <motion.p
        initial={instant ? false : { scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 16 }}
        className="rounded-2xl bg-answer-green px-8 py-4 text-center text-4xl font-black shadow-lg ring-4 ring-white"
      >
        ✓ {((bilingual && reveal.en?.acceptedAnswers) || reveal.acceptedAnswers || []).join(' · ')}
      </motion.p>
      {top.length === 0 ? (
        <p className="text-center text-2xl font-bold opacity-80">Aucune réponse</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3">
          {top.map((a, i) => (
            <motion.li
              key={`${a.text}-${i}`}
              initial={instant ? false : { x: -30, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: instant ? 0 : 0.3 + i * 0.12 }}
              className={`flex items-center gap-4 rounded-xl px-5 py-3 text-2xl font-bold shadow ${a.correct ? 'bg-answer-green' : 'bg-panel'}`}
            >
              <span className="flex-1 truncate">
                {a.correct && '✓ '}
                {a.text}
              </span>
              <span className="tabular-nums opacity-90">× {a.count}</span>
              {a.accepted ? (
                <AcceptedTag />
              ) : (
                !a.correct &&
                onAccept && <AcceptButton onClick={() => onAccept({ text: a.text })} />
              )}
            </motion.li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Curseur: an axis with each guess as a dot, the correct value and its margin band. */
function SliderReveal({
  reveal,
  instant,
  onAccept,
}: {
  reveal: QuestionRevealPayload;
  instant: boolean;
  onAccept?: (input: AcceptInput) => void;
}) {
  const slider = reveal.slider;
  if (!slider) return null;
  const wider = nextSliderMargin(reveal);
  const { min, max, correct, margin, unit } = slider;
  const pos = (v: number) => `${((Math.min(Math.max(v, min), max) - min) / (max - min)) * 100}%`;
  const low = Math.max(min, correct - margin);
  const high = Math.min(max, correct + margin);
  // Equal guesses pile up.
  const seen = new Map<number, number>();
  const dots = (reveal.guesses ?? []).map((value, i) => {
    const level = seen.get(value) ?? 0;
    seen.set(value, level + 1);
    return { value, level, who: reveal.guessers?.[i] };
  });
  // Who guessed what, closest first (the list under the axis).
  const named = dots
    .flatMap((d) => (d.who ? [{ ...d, who: d.who }] : []))
    .sort((a, b) => Math.abs(a.value - correct) - Math.abs(b.value - correct));
  return (
    <div className="flex w-full max-w-5xl flex-col gap-6 px-6">
      <div className="relative mt-[7.5rem] h-4 rounded-full bg-black/30">
        <motion.div
          className="absolute -inset-y-3 rounded-lg bg-answer-green/60"
          style={{ left: pos(low), width: `calc(${pos(high)} - ${pos(low)})`, minWidth: 6 }}
          initial={instant ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: instant ? 0 : 0.2 }}
        />
        <div
          className="absolute -inset-y-5 w-1.5 -translate-x-1/2 rounded bg-white"
          style={{ left: pos(correct) }}
        />
        {dots.map(({ value, level, who }, i) => (
          <motion.div
            key={i}
            className={`absolute -translate-x-1/2 shadow ${
              who
                ? 'rounded-lg ring-2 ring-white'
                : 'size-7 rounded-full border-2 border-white bg-answer-yellow'
            }`}
            style={{ left: pos(value), bottom: `${1.75 + level * (who ? 2.25 : 1.5)}rem` }}
            title={who ? `${who.nickname} : ${formatValue(value, unit)}` : undefined}
            initial={instant ? false : { scale: 0, y: -40 }}
            animate={{ scale: 1, y: 0 }}
            transition={{ delay: instant ? 0 : 0.4 + i * 0.08, type: 'spring', stiffness: 300 }}
          >
            {who && <Avatar id={who.avatar} size="sm" />}
          </motion.div>
        ))}
      </div>
      <div className="relative h-10 text-2xl font-bold tabular-nums">
        <span className="absolute left-0">{formatValue(min, unit)}</span>
        <span className="absolute right-0">{formatValue(max, unit)}</span>
        <span
          className="absolute -translate-x-1/2 whitespace-nowrap rounded-lg bg-white px-3 py-0.5 font-black text-brand"
          style={{ left: pos(correct) }}
        >
          ✓ {formatValue(correct, unit)}
          {margin > 0 && <span className="font-bold opacity-70"> ± {formatValue(margin)}</span>}
        </span>
      </div>
      {named.length > 0 && (
        <motion.ul
          data-testid="slider-guessers"
          initial={instant ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: instant ? 0 : 0.5 + dots.length * 0.08 }}
          className="flex flex-wrap justify-center gap-2"
        >
          {named.map(({ value, who }, i) => {
            const inside = Math.abs(value - correct) <= margin;
            return (
              <li
                key={i}
                className={`flex items-center gap-2 rounded-xl px-2 py-1 text-xl font-bold ${
                  inside ? 'bg-answer-green/80' : 'bg-black/30'
                }`}
              >
                <Avatar id={who.avatar} size="xs" />
                <span>{who.nickname}</span>
                <span className="tabular-nums opacity-90">{formatValue(value, unit)}</span>
              </li>
            );
          })}
        </motion.ul>
      )}
      {(reveal.accepted?.margin !== undefined || (onAccept && wider !== null)) && (
        <div className="flex items-center justify-center gap-3">
          {reveal.accepted?.margin !== undefined && <AcceptedTag />}
          {onAccept && wider !== null && (
            <AcceptButton
              label={`✅ Accepter les réponses à ± ${formatValue(wider, unit)}`}
              onClick={() => onAccept({ margin: wider })}
            />
          )}
        </div>
      )}
      {reveal.closest && (
        <motion.p
          initial={instant ? false : { scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: instant ? 0 : 0.6 + dots.length * 0.08 }}
          className="flex items-center justify-center gap-3 text-center text-4xl font-black"
        >
          {reveal.closest.avatar ? <Avatar id={reveal.closest.avatar} size="md" /> : '🎯'}
          <span>
            Le plus proche : {reveal.closest.nickname} ({formatValue(reveal.closest.value, unit)})
          </span>
        </motion.p>
      )}
    </div>
  );
}

const RING_R = 56;
const RING_C = 2 * Math.PI * RING_R;

/** Circular countdown: the ring empties with the time left, the number pops every second. */
function Countdown({
  remainingMs,
  totalMs,
  done,
}: {
  remainingMs: number | null;
  totalMs: number;
  done: boolean;
}) {
  const sec = remainingMs != null ? Math.ceil(remainingMs / 1000) : null;
  const fraction = done ? 0 : remainingMs != null && totalMs > 0 ? remainingMs / totalMs : 1;
  const urgent = !done && sec != null && sec <= TICK_FROM_SEC;
  return (
    <motion.div
      className="relative size-32 shrink-0 rounded-full bg-panel"
      animate={urgent ? { scale: [1, 1.08, 1] } : { scale: 1 }}
      transition={urgent ? { duration: 1, repeat: Infinity } : undefined}
    >
      <svg viewBox="0 0 128 128" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle
          cx="64"
          cy="64"
          r={RING_R}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          className={`transition-[stroke-dashoffset,stroke] duration-100 ease-linear ${urgent ? 'stroke-answer-red' : 'stroke-timer'}`}
          strokeDasharray={RING_C}
          strokeDashoffset={RING_C * (1 - Math.min(1, fraction))}
        />
      </svg>
      <motion.span
        key={done ? 'done' : sec}
        initial={{ scale: 1.6, opacity: 0.4 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 400, damping: 18 }}
        className="absolute inset-0 flex items-center justify-center text-6xl font-black tabular-nums"
      >
        {done ? '✓' : (sec ?? '')}
      </motion.span>
    </motion.div>
  );
}

function AnswerGrid({
  choices,
  choicesEn,
  correct,
  instant,
}: {
  choices: string[];
  /** T70: the choices in English (bilingual TV). */
  choicesEn?: string[];
  correct: number[] | null;
  instant: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-4">
      {choices.map((text, i) => {
        const s = SHAPES[i]!;
        const isCorrect = correct?.includes(i) ?? false;
        const dimmed = correct != null && !isCorrect;
        return (
          // Answers fly in one by one; at the reveal the wrong ones fade, the right ones pulse.
          <motion.div
            key={i}
            initial={instant ? false : { opacity: 0, y: 40, scale: 0.9 }}
            animate={{
              opacity: dimmed ? 0.3 : 1,
              y: 0,
              scale: isCorrect ? [1, 1.06, 1.02] : dimmed ? 0.97 : 1,
            }}
            transition={
              correct
                ? { duration: 0.5 }
                : {
                    delay: instant ? 0 : 0.1 + i * 0.15,
                    type: 'spring',
                    stiffness: 260,
                    damping: 20,
                  }
            }
            className={`flex items-center gap-5 rounded-xl px-6 py-5 text-3xl font-bold shadow-lg ${shapeBg[s.color]} ${isCorrect ? 'ring-4 ring-white' : ''}`}
          >
            <ShapeIcon shape={s.shape} className="size-12 shrink-0 fill-white" />
            <span className="flex-1">
              <Bi fr={text} en={choicesEn?.[i]} />
            </span>
            {isCorrect && (
              <motion.span
                initial={instant ? false : { scale: 0, rotate: -45 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 400, damping: 12, delay: 0.2 }}
                className="text-5xl"
              >
                ✓
              </motion.span>
            )}
          </motion.div>
        );
      })}
    </div>
  );
}

function DistributionChart({
  distribution,
  correct,
  count,
  poll,
  instant,
  accepted = [],
  onAccept,
}: {
  distribution: number[];
  correct: number[];
  count: number;
  /** Poll: no right answer (no bar dimmed), percentages shown. */
  poll: boolean;
  instant: boolean;
  /** Choices the host accepted (T44). */
  accepted?: number[];
  onAccept?: (input: AcceptInput) => void;
}) {
  const max = Math.max(1, ...distribution);
  const votes = distribution.reduce((sum, n) => sum + n, 0);
  return (
    <div className="flex h-full max-h-[40vh] min-h-48 items-end gap-6">
      {Array.from({ length: count }, (_, i) => {
        const s = SHAPES[i]!;
        const n = distribution[i] ?? 0;
        const delay = instant ? 0 : i * 0.12;
        return (
          <div key={i} className="flex h-full w-24 flex-col items-center justify-end gap-2">
            <span className="text-3xl font-black tabular-nums">
              {instant ? n : <CountUp value={n} from={0} duration={800} delay={delay * 1000} />}
            </span>
            {poll && (
              <span className="-mt-2 text-xl font-bold tabular-nums opacity-90">
                {votes > 0 ? Math.round((n / votes) * 100) : 0} %
              </span>
            )}
            <motion.div
              className={`w-full rounded-t-lg ${shapeBg[s.color]} ${poll || correct.includes(i) ? '' : 'opacity-40'}`}
              initial={instant ? false : { height: 0 }}
              animate={{ height: `${(n / max) * 100}%` }}
              transition={{ duration: 0.8, ease: 'easeOut', delay }}
              style={{ minHeight: 6 }}
            />
            <div className={`flex w-full justify-center rounded-b-lg py-2 ${shapeBg[s.color]}`}>
              <ShapeIcon shape={s.shape} className="size-7 fill-white" />
              {correct.includes(i) && <span className="ml-1 text-xl font-black">✓</span>}
            </div>
            {onAccept && (
              <div className="flex h-7 items-center">
                {accepted.includes(i) ? (
                  <AcceptedTag label="✅ Acceptée" />
                ) : (
                  !correct.includes(i) && (
                    <AcceptButton onClick={() => onAccept({ choiceIndex: i })} />
                  )
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------- Leaderboard ----------

/** How long the previous standings stay on screen before re-ordering. */
const REORDER_DELAY_MS = 1200;

/** Row size of the individual leaderboard: everyone is listed (up to 15), so it shrinks. */
function leaderboardRow(count: number, besideTeams: boolean): [string, AvatarSize] {
  if (besideTeams || count > 10) return ['gap-4 px-5 py-1 text-2xl', 'sm'];
  if (count > 6) return ['gap-5 px-6 py-2 text-3xl', 'md'];
  return ['gap-6 px-8 py-3 text-4xl', 'lg'];
}

export function LeaderboardScreen({
  top,
  previous,
  instant,
  teams = [],
  survival = null,
  questionIndex = -1,
}: {
  top: RankedPlayer[];
  /** Standings after the previous question ([] for the first one or after a reload). */
  previous: RankedPlayer[];
  instant: boolean;
  /** Team mode: team ranking, shown first; the individual ranking goes beside it. */
  teams?: RankedTeam[];
  /** « Survie »: hearts of everyone (who lost one on `questionIndex`). */
  survival?: SurvivalStatePayload | null;
  questionIndex?: number;
}) {
  const bi = useBi();
  const reorder = !instant && previous.length > 0;
  const [showNew, setShowNew] = useState(!reorder);
  useEffect(() => {
    if (!reorder) return;
    const id = setTimeout(() => setShowNew(true), REORDER_DELAY_MS);
    return () => clearTimeout(id);
  }, [reorder]);

  const prevScore = new Map(previous.map((p) => [p.nickname, p.score]));
  // Phase 1: last question's top 5 with their old scores; phase 2: the new order, scores count up.
  const rows = showNew ? top : previous;
  const withTeams = teams.length > 0;
  const [rowSize, avatarSize] = leaderboardRow(Math.max(rows.length, top.length), withTeams);
  const lostNow = new Set(
    survival?.players.filter((p) => p.lastLoss === questionIndex).map((p) => p.nickname),
  );
  // The new rows carry the hearts after this question: the previous ones show them too.
  const heartsOf = new Map(top.map((p) => [p.nickname, p.survival]));
  // What each one earned on this question (T41): shown from the first phase on.
  const gainOf = new Map(top.map((p) => [p.nickname, p.gained]));

  return (
    <div className="flex flex-1 flex-col items-center gap-8 p-8">
      <motion.h2
        initial={instant ? false : { y: -30, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="rounded-2xl bg-white px-10 py-4 font-display text-5xl font-black text-brand"
      >
        {survival ? bi('Survivants', 'Survivors') : bi('Classement', 'Ranking')}
      </motion.h2>
      <div
        className={`flex w-full items-start gap-8 ${withTeams ? 'max-w-7xl' : 'max-w-4xl justify-center'}`}
      >
        {withTeams && (
          <div className="flex-[3]">
            <TeamRanking teams={teams} instant={instant} />
          </div>
        )}
        <ol className={`flex w-full flex-col ${withTeams ? 'flex-[2] gap-1.5' : 'gap-3'}`}>
          <AnimatePresence initial={!instant}>
            {rows.map((p, i) => {
              const life = heartsOf.get(p.nickname) ?? p.survival;
              const ghost = life !== undefined && life.hearts === 0;
              return (
                <motion.li
                  key={p.nickname}
                  layout
                  initial={{ x: -60, opacity: 0 }}
                  animate={{ x: 0, opacity: ghost && showNew ? 0.55 : 1 }}
                  exit={{ x: 60, opacity: 0 }}
                  transition={{
                    layout: { type: 'spring', stiffness: 200, damping: 24 },
                    delay: showNew && reorder ? 0 : i * 0.12,
                  }}
                  className={`flex items-center rounded-xl font-bold shadow-lg transition-colors duration-500 ${rowSize} ${i === 0 ? 'bg-white text-brand' : 'bg-panel'}`}
                >
                  <span className="w-10 tabular-nums opacity-70">{i + 1}</span>
                  <Avatar id={p.avatar} size={avatarSize} />
                  <span className="flex-1 truncate">{p.nickname}</span>
                  {life && survival && (
                    <Hearts
                      hearts={showNew ? life.hearts : (p.survival?.hearts ?? life.hearts)}
                      max={survival.hearts}
                      lostNow={showNew && lostNow.has(p.nickname)}
                      className="text-[0.7em]"
                    />
                  )}
                  {p.jokers && <JokerIcons jokers={p.jokers} />}
                  {gainOf.get(p.nickname) !== undefined && (
                    <GainBadge
                      gained={gainOf.get(p.nickname)!}
                      instant={instant}
                      delay={reorder ? 0.3 + i * 0.12 : i * 0.12 + 0.2}
                    />
                  )}
                  <span className="tabular-nums">
                    {showNew && reorder ? (
                      <CountUp value={p.score} from={prevScore.get(p.nickname) ?? 0} />
                    ) : (
                      p.score
                    )}
                  </span>
                </motion.li>
              );
            })}
          </AnimatePresence>
          {top.length === 0 && <p className="text-center text-2xl opacity-80">Aucun joueur</p>}
        </ol>
      </div>
    </div>
  );
}

// ---------- Podium ----------

/** 3rd, then 2nd, then 1st (in seconds); `podium.wav` is timed on these. */
const PODIUM_SLOTS = [
  { rank: 1, height: 'h-[34vh]', bg: 'bg-yellow-400', delay: 2 },
  { rank: 0, height: 'h-[46vh]', bg: 'bg-amber-300', delay: 3.2 },
  { rank: 2, height: 'h-[24vh]', bg: 'bg-orange-400', delay: 0.8 },
] as const;
const WINNER_DELAY = 3.2;

export function PodiumScreen({
  top,
  instant,
  maxHearts,
}: {
  top: RankedPlayer[];
  instant: boolean;
  /** « Survie »: survivors' podium (hearts left, or when each one was eliminated). */
  maxHearts?: number;
}) {
  const bi = useBi();
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-5 p-6">
      <h2 className="theme-lobby-title font-display text-6xl font-black">
        {maxHearts !== undefined ? bi('Podium des survivants', 'Survivors’ podium') : 'Podium'}
      </h2>
      <div className="flex flex-1 items-end gap-6">
        {PODIUM_SLOTS.map(({ rank, height, bg, delay }) => {
          const p = top[rank];
          if (!p) return <div key={rank} className="w-64" />;
          return (
            <motion.div
              key={rank}
              className="flex w-64 flex-col items-center gap-3"
              initial={instant ? false : { y: 400, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay, type: 'spring', stiffness: 80, damping: 14 }}
            >
              {rank === 0 && (
                <motion.span
                  className="text-7xl"
                  aria-hidden="true"
                  initial={instant ? false : { scale: 0, rotate: -30 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ delay: instant ? 0 : WINNER_DELAY + 0.5, type: 'spring' }}
                >
                  👑
                </motion.span>
              )}
              <Avatar id={p.avatar} size="xl" className="shadow-xl ring-4 ring-white" />
              <span className="w-full truncate text-center text-4xl font-black">{p.nickname}</span>
              <span className="text-2xl font-bold tabular-nums">{p.score} pts</span>
              {p.survival && (
                <span className="text-xl font-bold" data-testid="podium-survival">
                  {rank === 0 && p.survival.hearts > 0
                    ? `🏆 Dernier survivant · ${heartsText(p.survival.hearts, maxHearts ?? p.survival.hearts)}`
                    : survivalLabel(p.survival)}
                </span>
              )}
              <div
                className={`flex w-full items-start justify-center rounded-t-2xl pt-6 text-8xl font-black text-brand shadow-2xl ${height} ${bg}`}
              >
                {rank + 1}
              </div>
            </motion.div>
          );
        })}
      </div>
      {top.length > 3 && <PodiumRest rest={top.slice(3)} instant={instant} />}
      {!instant && top.length > 0 && <Confetti delay={WINNER_DELAY + 0.2} />}
    </div>
  );
}

/**
 * T66: the last question goes straight to the podium, so the rest of the final ranking (4th and
 * after) comes in under it once the winner is revealed.
 */
export function PodiumRest({ rest, instant }: { rest: RankedPlayer[]; instant: boolean }) {
  return (
    <ol className="flex max-w-full flex-wrap justify-center gap-3" data-testid="podium-rest">
      {rest.map((p, i) => (
        <motion.li
          key={p.nickname}
          className="flex items-center gap-2 rounded-full bg-panel py-1 pr-4 pl-1 text-xl font-bold"
          initial={instant ? false : { y: 30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: instant ? 0 : WINNER_DELAY + 1.5 + i * 0.15 }}
        >
          <Avatar id={p.avatar} size="sm" />
          <span className="opacity-70">{i + 4}.</span>
          <span className="max-w-48 truncate">{p.nickname}</span>
          <span className="tabular-nums opacity-80">{p.score} pts</span>
        </motion.li>
      ))}
    </ol>
  );
}
