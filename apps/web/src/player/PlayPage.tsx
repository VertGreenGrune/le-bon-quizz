import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  SHAPES,
  TEAM_NAMES,
  TYPE_ANSWER_MAX_LENGTH,
  type JokerEffects,
  WORD_CLOUD_MAX_LENGTH,
  type QuestionPromptPayload,
  type QuestionShowPayload,
  type SliderPrompt,
  type TeamId,
} from '@lbq/shared';
import { Avatar } from '../components/Avatar';
import { FullscreenBanner, FullscreenButton } from '../components/FullscreenButton';
import { DisplaySizeButton, useDisplaySize } from '../lib/displaySize';
import { Confetti, CountUp } from '../components/motion';
import { ShapeIcon, shapeBg } from '../components/shapes';
import { formatValue, sliderInitialValue, snapToStep } from '../lib/numbers';
import { competitionRanks } from '../lib/ranks';
import {
  copyingTarget,
  drawRole,
  errorMessage,
  foundTheWord,
  formatRank,
  teamName,
  jokerEffects,
  myTeam,
  pauseWaitingText,
  playerScreen,
  type PlayerState,
  followsTheme,
} from './playerState';
import { EveningLine } from './evening';
import { MoreAnswered, OrderAnswer, PinAnswer, WhoOfUsAnswer } from './moreAnswers';
import { MatchAnswer, MatchAnswered, MatchResult } from './match';
import { BluffAnswered, BluffResultLines, BluffVote, BluffWrite } from './bluff';
import { BuzzerPad, buzzerResultTitle } from './buzzer';
import {
  DrawFound,
  DrawGetReady,
  DrawResultLines,
  DrawerPad,
  GuessPad,
  drawResultTitle,
} from './draw';
import { chooseTeam, leaveGame, resumeSession, sendAnswer, usePlayerState } from './playerStore';
import { useWakeLock } from './useWakeLock';
import { CancelAnswerButton } from './cancelAnswer';
import { ListPad, ListResultLines, listResultTitle } from './list';
import { PointlessResultLine, pointlessResultTitle } from './pointless';
import { WagerAnswered, WagerBet, WagerGuess, WagerResultLines } from './wager';
import { wagerResultTitle } from '../lib/wager';
import { WavelengthAnswer, WavelengthAnswered, WavelengthResultLines } from './wavelength';
import { wavelengthResultTitle } from '../lib/wavelength';
import { PotatoPad, PotatoResultLines } from './potato';
import { potatoResultTitle } from '../lib/potato';
import { ColorsAnswered, ColorsMemo, ColorsPad, ColorsResultLines } from './colors';
import { MissingMemo } from './missing';
import { getTheme, useTheme } from '../themes';
import { ThemedMain } from '../themes/ThemedMain';
import { ExplanationNote, MultiAnswerButtons, MultipleResultLine, ShapeList } from './multiAnswer';
import { MovingButtons } from './MovingButtons';
import {
  ChoiceFace,
  ClipLine,
  HostBar,
  HostPauseControls,
  MemoPicture,
  PhoneClipProvider,
  PhoneDrawing,
  PhoneLeaderboard,
  PhoneLobby,
  PhoneReveal,
  QuestionIntro,
  QuestionStrip,
  usePhoneQuestion,
} from './phoneScreen';
import { AuctionResultLine, BidPad } from './auction';
import { EliminatedOverlay, HauntBar, HeartsBadge, SurvivalResultLine } from './survival';
import { heartsText, survivalLabel } from '../lib/survival';
import {
  CopyWaiting,
  FrozenOverlay,
  JokerBar,
  JokerChip,
  JokerResultLines,
  JokerToast,
} from './jokers';
import { LangSwitch, isEnglish, pickLang, tr, usePlayerLanguage } from '../lib/i18n';

/** /play — phone controller. Question text is only on the shared screen. */
export function PlayPage() {
  usePlayerLanguage();
  const [session] = useState(resumeSession);
  const s = usePlayerState();
  const screen = playerScreen(s);
  // « 📱 Sans TV » (T69): the question as the TV would show it (null with a TV).
  const q = usePhoneQuestion(s);
  useDisplaySize();
  useWakeLock(!!session && screen !== 'ended' && screen !== 'kicked' && screen !== 'lost');

  if (!session && screen !== 'kicked' && screen !== 'lost') return <Navigate to="/join" replace />;

  return (
    <MotionConfig reducedMotion="user">
      <PhoneClipProvider s={s}>
        <ThemedMain
          theme={getTheme(s.theme)}
          brand={false}
          decorated={followsTheme(screen)}
          background={s.background}
          light
          className="flex h-dvh select-none flex-col overflow-hidden"
        >
          <TopBar s={s} screen={screen} />
          <FullscreenBanner />
          <AnimatePresence mode="wait">
            <motion.section
              key={`${screen}-${s.questionIndex}`}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex min-h-0 flex-1 flex-col overflow-y-auto"
            >
              {renderScreen(screen, s, q)}
            </motion.section>
          </AnimatePresence>
          <JokerBar s={s} screen={screen} />
          <HauntBar s={s} screen={screen} />
          <HostBar s={s} screen={screen} />
          <FrozenOverlay s={s} />
          <EliminatedOverlay s={s} />
          <JokerToast s={s} />
          {!s.connected && screen !== 'kicked' && screen !== 'lost' && (
            <div className="bg-black/70 py-2 text-center text-sm font-bold">
              {tr('Reconnexion…', 'Reconnecting…')}
            </div>
          )}
          <AnimatePresence>{s.paused && s.connected && <PauseOverlay s={s} />}</AnimatePresence>
        </ThemedMain>
      </PhoneClipProvider>
    </MotionConfig>
  );
}

function renderScreen(
  screen: ReturnType<typeof playerScreen>,
  s: PlayerState,
  q: QuestionShowPayload | null,
) {
  switch (screen) {
    case 'connecting':
      return <Message title={tr('Connexion…', 'Connecting…')} />;
    case 'lobby':
      // « 📱 Sans TV »: the QR code and the players are on every phone.
      if (s.phones)
        return <PhoneLobby s={s}>{s.mode === 'teams' && <TeamPicker s={s} embedded />}</PhoneLobby>;
      if (s.mode === 'teams') return <TeamPicker s={s} />;
      return (
        <Message
          title={tr('Tu es dans la partie !', "You're in!")}
          subtitle={tr(
            "Ton pseudo apparaît sur l'écran. On attend les autres…",
            'Your nickname is on the screen. Waiting for the others…',
          )}
        >
          {s.quizTitle && (
            <p
              className="rounded-2xl bg-black/25 px-4 py-2 text-lg font-bold"
              data-testid="phone-quiz-title"
            >
              Quiz : {pickLang(s.quizTitle, s.quizTitleEn)}
            </p>
          )}
          <EveningLine evening={s.evening} nickname={s.nickname} />
          {s.test && (
            <p className="rounded-2xl bg-white px-4 py-2 font-black text-brand">
              {tr('🧪 Partie de test : rien n’est enregistré', '🧪 Test game: nothing is saved')}
            </p>
          )}
          {s.survival && (
            <p className="rounded-2xl bg-black/25 px-4 py-2 font-bold">
              {tr('💀 Survie', '💀 Survival')} : {heartsText(s.survival.hearts, s.survival.hearts)}{' '}
              —{' '}
              {tr(
                'une erreur coûte un cœur, le dernier en vie gagne !',
                'a mistake costs a heart, the last one alive wins!',
              )}
            </p>
          )}
          {s.avatar && (
            <motion.span
              initial={{ scale: 0, rotate: -40 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 400, damping: 10 }}
              className="flex"
            >
              <Avatar id={s.avatar} size="xl" className="shadow-xl ring-4 ring-white" />
            </motion.span>
          )}
          <BouncingShapes />
          <FullscreenButton variant="big" />
        </Message>
      );
    case 'bid':
      return <BidPad key={`${s.questionIndex}-${s.bid ? 1 : 0}`} s={s} />;
    case 'getReady':
      if (q)
        return (
          <QuestionIntro q={q}>
            <ClipLine q={q} />
            <DrawGetReady s={s} />
          </QuestionIntro>
        );
      return (
        <Message
          title={`Question ${s.questionIndex + 1}`}
          subtitle={tr("Prépare-toi… regarde l'écran !", 'Get ready… look at the screen!')}
        >
          <motion.p
            className="text-8xl font-black"
            initial={{ scale: 0 }}
            animate={{ scale: [0, 1.25, 1] }}
            transition={{ duration: 0.6 }}
            aria-hidden="true"
          >
            {s.questionIndex + 1}
          </motion.p>
          <DrawGetReady s={s} />
          <BouncingShapes />
        </Message>
      );
    case 'answer': {
      const answer = renderAnswer(s, q);
      if (!q || drawRole(s) === 'drawer' || isMemo(s)) return answer;
      return (
        <>
          <QuestionStrip q={q} />
          {drawRole(s) === 'guesser' && <PhoneDrawing />}
          {q.audio && !q.audioOnReveal && (
            <div className="flex justify-center px-3 pt-2">
              <ClipLine q={q} />
            </div>
          )}
          {answer}
        </>
      );
    }
    case 'answered':
      return (
        <>
          {q && drawRole(s) !== 'drawer' && <QuestionStrip q={q} />}
          {q && drawRole(s) === 'guesser' && <PhoneDrawing />}
          <Answered s={s} />
        </>
      );
    case 'waitingResult':
      return (
        <Message
          title={tr('Résultat…', 'Result…')}
          subtitle={s.phones ? undefined : tr("Regarde l'écran !", 'Look at the screen!')}
        />
      );
    case 'result':
      // The host accepted the answer (T44): the screen plays again with the new result.
      return <Result key={s.result?.accepted ? 'accepted' : 'judged'} s={s} />;
    case 'standings':
      return <Standings s={s} />;
    case 'podium':
      return <Podium s={s} />;
    case 'ended':
      return (
        <End
          title={tr('Partie terminée', 'Game over')}
          subtitle={`${tr('Score final', 'Final score')} : ${s.totalScore} pts`}
          hint={tr(
            'Reste ici : si l’animateur enchaîne un autre quiz, tu y seras automatiquement.',
            "Stay here: if the host starts another quiz, you'll be in it automatically.",
          )}
        >
          <EveningLine evening={s.evening} nickname={s.nickname} />
        </End>
      );
    case 'kicked':
      return <End title={tr('Tu as été exclu de la partie', 'You were removed from the game')} />;
    case 'lost':
      return (
        <End title={tr('Partie introuvable', 'Game not found')} subtitle={errorMessage(s.lost!)} />
      );
  }
}

/** « Couleurs perdues » / « Qu'est-ce qui a disparu ? » while memorizing (nothing to answer yet). */
function isMemo(s: PlayerState): boolean {
  return s.prompt?.colors?.stage === 'memo' || s.prompt?.missing?.stage === 'memo';
}

/** The answer screen of the current question (`q`: « Sans TV », the question as on the TV). */
function renderAnswer(s: PlayerState, q: QuestionShowPayload | null) {
  // Remounted when the hand changes: an old « X a buzzé avant toi » goes away.
  if (s.prompt?.buzzer) return <BuzzerPad key={s.buzzer?.holder?.id ?? 'open'} s={s} />;
  if (s.prompt?.type === 'HOT_POTATO' && s.prompt.potato)
    return <PotatoPad prompt={s.prompt.potato} playerId={s.playerId} />;
  const role = drawRole(s);
  if (role === 'drawer')
    return (
      <DrawerPad s={s} timer={<Countdown endsAt={s.answeringEndsAt} frozenMs={s.frozenMs} />} />
    );
  if (role === 'guesser') return <GuessPad s={s} />;
  if (s.prompt?.type === 'LIST' && s.prompt.list) return <ListPad s={s} />;
  if (s.prompt?.type === 'COLORS' && s.prompt.colors)
    return s.prompt.colors.stage === 'memo' ? (
      q ? (
        <MemoPicture q={q} />
      ) : (
        <ColorsMemo />
      )
    ) : (
      <ColorsPad
        key={s.prompt.index}
        board={s.prompt.colors.board}
        palette={s.prompt.colors.palette ?? []}
        hints={jokerEffects(s).colorHints}
      />
    );
  if (s.prompt?.type === 'MISSING' && s.prompt.missing?.stage === 'memo')
    return q ? <MemoPicture q={q} /> : <MissingMemo />;
  const copying = copyingTarget(s);
  if (copying) return <CopyWaiting target={copying} />;
  return <AnswerScreen s={s} prompt={s.prompt!} effects={jokerEffects(s)} labels={q?.choices} />;
}

function TopBar({ s, screen }: { s: PlayerState; screen: ReturnType<typeof playerScreen> }) {
  const inQuestion = s.questionIndex >= 0 && s.phase !== 'PODIUM' && s.phase !== 'ENDED';
  // Team mode: the header band takes the team color for the whole game.
  const team = myTeam(s);
  const shape = team ? SHAPES[team.id] : null;
  // « Dessine-moi », phone held sideways: the pad takes the whole height (its own timer).
  const drawing = screen === 'answer' && drawRole(s) === 'drawer';
  return (
    <header
      className={`flex items-center justify-between gap-2 px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-sm font-bold ${
        shape ? shapeBg[shape.color] : 'bg-black/20'
      } ${drawing ? 'landscape:hidden' : ''}`}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        {s.avatar && <Avatar id={s.avatar} size="sm" />}
        {shape && <ShapeIcon shape={shape.shape} className="size-4 shrink-0 fill-white" />}
        <span className="truncate">
          {s.nickname}
          {team && <span className="opacity-85"> · {teamName(team.id)}</span>}
        </span>
        <HeartsBadge s={s} />
      </span>
      <span className="flex items-center gap-2">
        <JokerChip s={s} screen={screen} />
        {inQuestion && s.totalQuestions > 0 && (
          <span className="opacity-80">
            {s.questionIndex + 1}/{s.totalQuestions}
          </span>
        )}
        {/* « Patate chaude »: no clock, the fuse is secret. */}
        {s.phase === 'ANSWERING' && s.prompt?.type !== 'HOT_POTATO' && (
          <Countdown endsAt={s.answeringEndsAt} frozenMs={s.frozenMs} />
        )}
        <motion.span
          key={s.totalScore}
          initial={s.totalScore > 0 ? { scale: 1.5 } : false}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 500, damping: 15 }}
          className="rounded bg-white px-2 py-0.5 text-brand"
        >
          {s.totalScore}
        </motion.span>
        <LangSwitch compact />
        <DisplaySizeButton />
        <FullscreenButton variant="icon" />
      </span>
    </header>
  );
}

/** `frozenMs`: paused game / someone answering out loud, the timer doesn't move. */
function Countdown({ endsAt, frozenMs }: { endsAt: number | null; frozenMs: number | null }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const left = frozenMs ?? (endsAt === null ? null : endsAt - now);
  if (left === null) return null;
  const sec = Math.max(0, Math.ceil(left / 1000));
  return (
    <motion.span
      key={sec}
      data-testid="countdown"
      initial={{ scale: sec <= 5 ? 1.5 : 1.2 }}
      animate={{ scale: 1 }}
      className={`flex size-8 items-center justify-center rounded-full tabular-nums ${
        sec <= 5 ? 'bg-answer-red text-white' : 'bg-white/90 text-brand'
      }`}
    >
      {sec}
    </motion.span>
  );
}

/**
 * Over the current screen while the game is paused: who it waits for, then the 3-2-1 countdown
 * once everyone is back.
 */
function PauseOverlay({ s }: { s: PlayerState }) {
  const [now, setNow] = useState(Date.now);
  const counting = s.resumeAt !== null;
  useEffect(() => {
    if (!counting) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [counting]);
  const count = s.resumeAt !== null ? Math.max(1, Math.ceil((s.resumeAt - now) / 1000)) : null;
  return (
    <motion.div
      role="status"
      data-testid="pause-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-gray-900/90 p-6 text-center"
    >
      {count !== null ? (
        <>
          <p className="text-2xl font-black">{tr('Ça reprend !', 'Here we go again!')}</p>
          <motion.p
            key={count}
            initial={{ scale: 2, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="text-9xl font-black tabular-nums"
          >
            {count}
          </motion.p>
        </>
      ) : (
        <>
          <p className="text-6xl" aria-hidden="true">
            ⏸
          </p>
          <h2 className="text-3xl font-black">{tr('Partie en pause', 'Game paused')}</h2>
          <p className="text-xl font-semibold opacity-90">{pauseWaitingText(s.paused!)}</p>
          <div className="flex flex-wrap justify-center gap-3">
            {s.paused!.waitingFor.map((p) => (
              <Avatar key={p.id} id={p.avatar} size="lg" className="opacity-70 grayscale" />
            ))}
          </div>
          <p className="text-sm opacity-70">
            {tr(
              'Le chrono est arrêté, personne ne perd de points.',
              'The timer is stopped, nobody loses points.',
            )}
          </p>
          <HostPauseControls s={s} />
        </>
      )}
    </motion.div>
  );
}

/**
 * Shape buttons, a text field, a slider… depending on the question type. `effects`: jokers
 * (50/50 hides choices / narrows the slider / gives a first letter, Brouilleur moves the buttons).
 */
function AnswerScreen({
  s,
  prompt,
  effects = {},
  labels,
}: {
  s: PlayerState;
  prompt: QuestionPromptPayload;
  effects?: JokerEffects;
  /** « 📱 Sans TV » (T69): the choice texts, written on the buttons. */
  labels?: string[];
}) {
  // After « Annuler ma réponse », the screen starts from the answer just cancelled.
  const previous = s.cancelled?.questionIndex === prompt.index ? s.cancelled : null;
  const previousText = previous && 'text' in previous ? previous.text : '';
  if (prompt.type === 'TYPE_ANSWER')
    return (
      <TextAnswer
        maxLength={prompt.maxLength ?? TYPE_ANSWER_MAX_LENGTH}
        firstLetter={effects.firstLetter}
        initial={previousText}
      />
    );
  if (prompt.type === 'POINTLESS')
    return (
      <TextAnswer
        maxLength={prompt.maxLength ?? TYPE_ANSWER_MAX_LENGTH}
        firstLetter={effects.firstLetter}
        initial={previousText}
        title={tr('Une seule réponse', 'One answer only')}
        hint={tr(
          '💎 Moins il y a de joueurs qui la donnent, plus elle rapporte !',
          "💎 The fewer players give it, the more it's worth!",
        )}
        firstLetterText={tr(
          'Une des bonnes réponses commence par',
          'One of the right answers starts with',
        )}
      />
    );
  if (prompt.type === 'WORD_CLOUD')
    return (
      <TextAnswer
        initial={previousText}
        maxLength={prompt.maxLength ?? WORD_CLOUD_MAX_LENGTH}
        title={tr('Un mot ou deux', 'A word or two')}
        placeholder={tr('Ton mot…', 'Your word…')}
      />
    );
  if (prompt.type === 'SLIDER' && prompt.slider) {
    const range = effects.sliderRange;
    return (
      <SliderAnswer
        key={range ? 'narrowed' : 'full'}
        slider={{
          ...prompt.slider,
          ...(isEnglish() && prompt.en?.slider?.unit && { unit: prompt.en.slider.unit }),
          ...range,
          ...(previous && 'value' in previous && { start: previous.value }),
        }}
        narrowed={!!range}
      />
    );
  }
  if (prompt.type === 'MATCH' && prompt.match)
    return (
      <MatchAnswer
        columns={pickLang(prompt.match, prompt.en?.match)}
        initial={previous && 'matches' in previous ? previous.matches : undefined}
      />
    );
  if (prompt.type === 'ORDER' && prompt.items)
    return (
      <OrderAnswer
        items={pickLang(prompt.items, prompt.en?.items)}
        initial={previous && 'order' in previous ? previous.order : undefined}
      />
    );
  // « Qu'est-ce qui a disparu ? »: the same screen on the picture « après » (T59).
  if ((prompt.type === 'PIN' || prompt.type === 'MISSING') && prompt.imageUrl)
    return (
      <PinAnswer
        imageUrl={prompt.imageUrl}
        initial={previous && 'point' in previous ? previous.point : undefined}
      />
    );
  if (prompt.type === 'WHO_OF_US' && prompt.candidates)
    return <WhoOfUsAnswer candidates={prompt.candidates} />;
  if (prompt.type === 'BLUFF' && prompt.bluff)
    return prompt.bluff.stage === 'write' ? (
      <BluffWrite maxLength={prompt.bluff.maxLength} />
    ) : (
      <BluffVote prompt={prompt.bluff} hidden={effects.hiddenChoices ?? []} />
    );
  if (prompt.type === 'WAGER' && prompt.wager)
    return prompt.wager.stage === 'guess' ? (
      <WagerGuess unit={prompt.wager.unit} />
    ) : (
      <WagerBet prompt={prompt.wager} />
    );
  if (prompt.type === 'WAVELENGTH' && prompt.wavelength)
    return (
      <WavelengthAnswer
        key={prompt.wavelength.stage}
        prompt={prompt.wavelength}
        initial={previous && 'value' in previous ? previous.value : undefined}
      />
    );
  // Brouilleur: the buttons move all over the screen (single answer or « select all »).
  if (effects.scrambled)
    return (
      <MovingButtons
        choiceCount={prompt.choiceCount ?? 4}
        hidden={effects.hiddenChoices}
        by={effects.scrambled.by}
        multiple={prompt.multiple}
        s={s}
      />
    );
  // « Select all »: toggles + « Valider ».
  if (prompt.multiple)
    return (
      <MultiAnswerButtons
        s={s}
        choiceCount={prompt.choiceCount ?? 4}
        hidden={effects.hiddenChoices ?? []}
        labels={labels}
      />
    );
  return (
    <AnswerButtons
      choiceCount={prompt.choiceCount ?? 4}
      hidden={effects.hiddenChoices ?? []}
      labels={labels}
    />
  );
}

/** Réponse libre / nuage de mots: the keyboard opens right away; « Valider » sends the text. */
function TextAnswer({
  maxLength,
  firstLetter,
  title = tr('Écris ta réponse', 'Type your answer'),
  placeholder = tr('Ta réponse…', 'Your answer…'),
  initial = '',
  hint,
  firstLetterText = tr('Commence par', 'Starts with'),
}: {
  initial?: string;
  /** A line under the title (« Pas évident ! »: the rarer, the better). */
  hint?: string;
  firstLetterText?: string;
  maxLength: number;
  firstLetter?: string;
  title?: string;
  placeholder?: string;
}) {
  const [text, setText] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const answer = text.trim();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (answer) sendAnswer({ text: answer });
      }}
      className="flex flex-1 flex-col gap-4 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <h2 className="text-center text-2xl font-black">{title}</h2>
      {hint && <p className="-mt-2 text-center font-bold opacity-90">{hint}</p>}
      {firstLetter && (
        <p className="-mt-2 text-center font-black" data-testid="first-letter">
          🎯 {firstLetterText} « {firstLetter} »
        </p>
      )}
      <input
        ref={input}
        value={text}
        maxLength={maxLength}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={tr('Ta réponse', 'Your answer')}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="send"
        className="rounded-2xl bg-white px-4 py-4 text-center text-2xl font-black text-brand outline-none placeholder:text-brand/40"
      />
      <p className="-mt-2 text-right text-sm font-semibold opacity-80 tabular-nums">
        {text.length} / {maxLength}
      </p>
      <motion.button
        type="submit"
        disabled={!answer}
        whileTap={{ scale: 0.95 }}
        className="touch-manipulation rounded-2xl bg-answer-green py-4 text-2xl font-black shadow-[inset_0_-6px_0_rgba(0,0,0,0.25)] disabled:opacity-50"
      >
        {tr('Valider', 'Submit')}
      </motion.button>
    </form>
  );
}

/** Curseur: big value, slider with − / + for fine tuning, « Valider ». */
function SliderAnswer({ slider, narrowed }: { slider: SliderPrompt; narrowed?: boolean }) {
  const { min, max, step, unit } = slider;
  const [value, setValue] = useState(() => sliderInitialValue(slider));
  const nudge = (direction: 1 | -1) =>
    setValue((v) => snapToStep(v + direction * step, min, max, step));
  const nudgeClass =
    'flex size-14 shrink-0 touch-manipulation items-center justify-center rounded-full bg-white/20 text-3xl font-black active:bg-white/40';
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <h2 className="text-2xl font-black">{tr('Choisis ta valeur', 'Pick your value')}</h2>
      {narrowed && (
        <p className="-mt-4 font-black">
          {tr('🎯 50/50 : plage réduite', '🎯 50/50: narrower range')}
        </p>
      )}
      <p className="text-6xl font-black tabular-nums" aria-live="polite">
        {formatValue(value, unit)}
      </p>
      <div className="flex w-full items-center gap-3">
        <button
          type="button"
          aria-label={tr('Moins', 'Less')}
          onClick={() => nudge(-1)}
          className={nudgeClass}
        >
          −
        </button>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => setValue(snapToStep(Number(e.target.value), min, max, step))}
          aria-label={tr('Ta valeur', 'Your value')}
          className="slider-big min-w-0 flex-1"
        />
        <button
          type="button"
          aria-label={tr('Plus', 'More')}
          onClick={() => nudge(1)}
          className={nudgeClass}
        >
          +
        </button>
      </div>
      <div className="flex w-full justify-between px-16 text-sm font-bold opacity-80 tabular-nums">
        <span>{formatValue(min, unit)}</span>
        <span>{formatValue(max, unit)}</span>
      </div>
      <motion.button
        type="button"
        whileTap={{ scale: 0.95 }}
        onClick={() => sendAnswer({ value })}
        className="w-full touch-manipulation rounded-2xl bg-answer-green py-4 text-2xl font-black shadow-[inset_0_-6px_0_rgba(0,0,0,0.25)]"
      >
        {tr('Valider', 'Submit')}
      </motion.button>
    </div>
  );
}

function AnswerButtons({
  choiceCount,
  hidden,
  labels,
}: {
  choiceCount: number;
  hidden: number[];
  labels?: string[];
}) {
  const shapes = SHAPES.slice(0, choiceCount);
  return (
    <div
      className={`grid flex-1 gap-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] ${
        choiceCount === 2 ? 'grid-cols-1 grid-rows-2' : 'grid-cols-2 grid-rows-2'
      }`}
    >
      {shapes.map((shape, i) =>
        // 50/50: the hidden wrong choices leave an empty slot (the layout doesn't move).
        hidden.includes(shape.index) ? (
          <div key={shape.index} className="rounded-2xl bg-black/20" aria-hidden="true" />
        ) : (
          <motion.button
            key={shape.index}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            whileTap={{ scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 400, damping: 20, delay: i * 0.05 }}
            type="button"
            onPointerDown={(e) => {
              // Fire on touch-down for speed (points depend on response time).
              e.preventDefault();
              sendAnswer({ choiceIndex: shape.index });
            }}
            onClick={() => sendAnswer({ choiceIndex: shape.index })}
            aria-label={`${tr('Réponse', 'Answer')} ${shape.symbol}`}
            className={`flex touch-manipulation items-center justify-center rounded-2xl shadow-[inset_0_-6px_0_rgba(0,0,0,0.25)] active:brightness-90 ${shapeBg[shape.color]}`}
          >
            <ChoiceFace index={shape.index} label={labels?.[shape.index]} />
          </motion.button>
        ),
      )}
    </div>
  );
}

/** What the player sent, in words: « Pacifique », 1789 ans… (null for a shape and the rest). */
function answerLabel(s: PlayerState): string | null {
  const a = s.myAnswer;
  if (!a) return null;
  if ('text' in a) return `« ${a.text} »`;
  if ('value' in a) return formatValue(a.value, s.prompt?.slider?.unit);
  return null;
}

function Answered({ s }: { s: PlayerState }) {
  if (s.prompt?.type === 'BLUFF') return <BluffAnswered s={s} />;
  if (s.prompt?.type === 'WAGER') return <WagerAnswered s={s} />;
  if (s.prompt?.type === 'DRAW' || foundTheWord(s)) return <DrawFound s={s} />;
  return (
    <Message
      title={tr('Réponse envoyée !', 'Answer sent!')}
      subtitle={tr('On attend les autres…', 'Waiting for the others…')}
    >
      <AnsweredValue s={s} />
      <CancelAnswerButton s={s} />
    </Message>
  );
}

/** What the player answered, big on the « Réponse envoyée ! » screen. */
function AnsweredValue({ s }: { s: PlayerState }) {
  if (s.myAnswer && 'choiceIndexes' in s.myAnswer)
    return <ShapeList indexes={s.myAnswer.choiceIndexes} />;
  const a = s.myAnswer;
  if (a && ('order' in a || 'point' in a || 'playerId' in a)) return <MoreAnswered s={s} />;
  if (a && 'matches' in a && s.prompt?.match)
    return (
      <MatchAnswered columns={pickLang(s.prompt.match, s.prompt.en?.match)} links={a.matches} />
    );
  if (a && 'colors' in a && s.prompt?.colors?.stage === 'answer')
    return (
      <ColorsAnswered
        board={s.prompt.colors.board}
        palette={s.prompt.colors.palette ?? []}
        colors={a.colors}
      />
    );
  if (a && 'value' in a && s.prompt?.wavelength)
    return <WavelengthAnswered prompt={s.prompt.wavelength} value={a.value} />;
  const label = answerLabel(s);
  if (label !== null) {
    return (
      <motion.p
        initial={{ scale: 1.4, rotate: -6 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 350, damping: 12 }}
        className="max-w-full break-words rounded-2xl bg-white px-6 py-4 text-3xl font-black text-brand"
      >
        {label}
      </motion.p>
    );
  }
  const shape = SHAPES[a && 'choiceIndex' in a ? a.choiceIndex : 0] ?? SHAPES[0];
  return (
    <div className="relative">
      <motion.div
        className={`pointer-events-none absolute inset-0 rounded-2xl ${shapeBg[shape.color]}`}
        initial={{ scale: 1, opacity: 0.6 }}
        animate={{ scale: 1.8, opacity: 0 }}
        transition={{ duration: 1.2, repeat: Infinity, ease: 'easeOut' }}
        aria-hidden="true"
      />
      <motion.div
        className={`relative rounded-2xl p-6 ${shapeBg[shape.color]}`}
        initial={{ scale: 1.6, rotate: -10 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 350, damping: 12 }}
      >
        <ShapeIcon shape={shape.shape} className="size-20 fill-white" />
      </motion.div>
    </div>
  );
}

function Result({ s }: { s: PlayerState }) {
  const r = s.result!;
  const answered = s.myAnswer?.questionIndex === s.questionIndex;
  if (r.poll) return <PollThanks s={s} voted={answered} />;

  // Partial points (order, pin close to the zone): not right, but not for nothing.
  const partial = !r.correct && r.pointsEarned > 0;
  // « Dessine-moi »: the drawer had nothing to answer (green when the drawing was found).
  const drew = !!r.draw?.drew;
  // « Buzzer »: not buzzing isn't a mistake (neutral screen).
  // « Patate chaude » alone: nothing was played.
  const idle =
    (!!r.buzzer && !r.buzzer.won && !r.buzzer.wrong) ||
    (drew && !r.draw!.finders) ||
    (!!r.potato && !r.potato.loser);
  const title = r.buzzer
    ? buzzerResultTitle(r.buzzer)
    : r.list
      ? listResultTitle(r)
      : r.pointless
        ? pointlessResultTitle(r, answered)
        : r.wager
          ? wagerResultTitle(r)
          : r.wavelength
            ? wavelengthResultTitle(r)
            : r.potato
              ? potatoResultTitle(r)
              : r.draw
                ? drawResultTitle(r.draw)
                : r.bluff
                  ? r.bluff.found
                    ? tr('Vérité trouvée !', 'Truth found!')
                    : partial
                      ? tr('Bien mythoné !', 'Nice fib!')
                      : tr('Piégé !', 'Fooled!')
                  : r.correct
                    ? tr('Correct !', 'Correct!')
                    : partial
                      ? tr('Presque !', 'Almost!')
                      : answered
                        ? tr('Raté !', 'Wrong!')
                        : tr('Temps écoulé !', "Time's up!");
  const unit = s.prompt?.slider?.unit;
  return (
    <div
      className={`flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-4 overflow-y-auto p-6 text-center ${
        r.correct || (drew && !idle)
          ? 'bg-answer-green'
          : partial
            ? 'bg-answer-yellow'
            : idle
              ? 'bg-black/20'
              : 'bg-answer-red'
      }`}
    >
      <motion.div
        initial={{ scale: 0.3, rotate: -20 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 14 }}
        className="flex size-28 items-center justify-center rounded-full bg-white/20 text-7xl font-black"
        aria-hidden="true"
      >
        {drew
          ? '🎨'
          : r.potato?.exploded
            ? '💥'
            : r.correct
              ? '✓'
              : partial
                ? '≈'
                : idle
                  ? '🔔'
                  : '✗'}
      </motion.div>
      <h2 className="text-4xl font-black">{title}</h2>
      {r.accepted && (
        <motion.p
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="rounded-xl bg-white px-4 py-2 text-lg font-black text-answer-green shadow"
          data-testid="accepted-note"
        >
          {tr('✅ Réponse acceptée par l’animateur\u00a0!', '✅ Answer accepted by the host!')}
        </motion.p>
      )}
      {r.buzzer && r.buzzer.answer.length > 0 && (
        <p className="font-bold">
          {tr('Bonne réponse', 'Right answer')} : {r.buzzer.answer.join(' / ')}
        </p>
      )}
      <motion.p
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.2 }}
        className="rounded-lg bg-black/25 px-5 py-2 text-2xl font-black tabular-nums"
      >
        {r.pointsEarned > 0 ? (
          <>
            + <CountUp value={r.pointsEarned} from={0} delay={250} /> pts
          </>
        ) : r.pointsEarned < 0 ? (
          `− ${-r.pointsEarned} pts`
        ) : (
          '+ 0 pt'
        )}
      </motion.p>
      {r.multiple && !r.correct && (
        <MultipleResultLine correctIndexes={r.multiple.correctIndexes} />
      )}
      {r.match && (
        <MatchResult
          match={r.match}
          columns={s.prompt?.match && pickLang(s.prompt.match, s.prompt.en?.match)}
        />
      )}
      {r.placed && (
        <p className="font-bold">
          {r.placed.correct} / {r.placed.total}{' '}
          {tr(`bien placé${r.placed.correct > 1 ? 's' : ''}`, 'in the right place')}
        </p>
      )}
      {r.correctValue !== undefined ? (
        <p className="font-bold">
          {r.yourValue !== undefined && (
            <>
              {tr('Ta réponse', 'Your answer')} : {formatValue(r.yourValue, unit)} ·{' '}
            </>
          )}
          {tr('Bonne réponse', 'Right answer')} : {formatValue(r.correctValue, unit)}
        </p>
      ) : (
        answered &&
        !r.wavelength &&
        answerLabel(s) && (
          <p className="font-bold">
            {tr('Ta réponse', 'Your answer')} : {answerLabel(s)}
          </p>
        )
      )}
      {r.survival && <SurvivalResultLine survival={r.survival} max={s.survival?.hearts ?? 0} />}
      {r.streak >= 2 && <Streak streak={r.streak} bonus={r.streakBonus} />}
      {r.bluff && <BluffResultLines bluff={r.bluff} />}
      {r.draw && <DrawResultLines draw={r.draw} />}
      {r.list && <ListResultLines list={r.list} />}
      {r.pointless && <PointlessResultLine pointless={r.pointless} />}
      {r.wager && <WagerResultLines wager={r.wager} />}
      {r.wavelength && <WavelengthResultLines wavelength={r.wavelength} />}
      {r.potato && <PotatoResultLines potato={r.potato} />}
      {r.colors && (
        <ColorsResultLines
          colors={r.colors}
          board={s.prompt?.colors?.stage === 'answer' ? s.prompt.colors.board : undefined}
        />
      )}
      {r.auction && <AuctionResultLine auction={r.auction} />}
      {r.jokers && <JokerResultLines results={r.jokers} />}
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5 }}
        className="text-lg font-bold"
      >
        {tr('Tu es', 'You are')} {formatRank(r.rank)}
      </motion.p>
      {r.team && <TeamLine {...r.team} />}
      <PhoneReveal s={s} />
      {r.explanation && <ExplanationNote text={pickLang(r.explanation, r.explanationEn)} />}
    </div>
  );
}

/**
 * Poll, « Qui de nous ? », word cloud: no right or wrong; the streak is untouched. Only the
 * « Qui de nous ? » majority bonus gives points.
 */
function PollThanks({ s, voted }: { s: PlayerState; voted: boolean }) {
  const r = s.result!;
  const who = r.votesReceived !== undefined;
  const cloud = s.prompt?.type === 'WORD_CLOUD';
  const thanks = cloud
    ? tr('Merci pour ta réponse !', 'Thanks for your answer!')
    : tr('Merci pour ton vote !', 'Thanks for your vote!');
  const over = cloud
    ? tr('Temps écoulé', "Time's up")
    : who
      ? tr('Vote terminé', 'Vote over')
      : tr('Sondage terminé', 'Poll over');
  return (
    <Message
      title={voted ? thanks : over}
      subtitle={
        s.phones
          ? undefined
          : tr("Regarde les résultats sur l'écran", 'Look at the results on the screen')
      }
    >
      <motion.p
        initial={{ scale: 0.3, rotate: -20 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 14 }}
        className="text-7xl"
        aria-hidden="true"
      >
        {cloud ? '☁️' : who ? '👀' : '🗳️'}
      </motion.p>
      {who && (
        <p className="text-xl font-black">
          {r.votesReceived === 0
            ? tr('Personne n’a voté pour toi', 'Nobody voted for you')
            : tr(
                `${r.votesReceived} vote${r.votesReceived! > 1 ? 's' : ''} pour toi !`,
                `${r.votesReceived} vote${r.votesReceived! > 1 ? 's' : ''} for you!`,
              )}
        </p>
      )}
      {r.pointsEarned > 0 && (
        <p className="rounded-lg bg-black/25 px-5 py-2 text-xl font-black tabular-nums">
          + {r.pointsEarned} pts :{' '}
          {tr('tu as voté comme la majorité !', 'you voted with the majority!')}
        </p>
      )}
      {r.survival?.ghost && (
        <SurvivalResultLine survival={r.survival} max={s.survival?.hearts ?? 0} />
      )}
      {r.streak >= 2 && <Streak streak={r.streak} bonus={0} />}
      <p className="text-lg font-bold">
        {tr('Tu es', 'You are')} {formatRank(r.rank)}
      </p>
      {r.team && <TeamLine {...r.team} />}
      <PhoneReveal s={s} />
      {r.explanation && <ExplanationNote text={pickLang(r.explanation, r.explanationEn)} />}
    </Message>
  );
}

/** Team mode: the team's score and rank (score = average of its players). */
function TeamLine({ id, score, rank }: { id: TeamId; score: number; rank: number }) {
  const shape = SHAPES[id];
  return (
    <motion.p
      initial={{ y: 20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay: 0.6 }}
      className={`flex items-center gap-2 rounded-full px-4 py-2 font-black shadow ${shapeBg[shape.color]}`}
    >
      <ShapeIcon shape={shape.shape} className="size-5 fill-white" />
      {TEAM_NAMES[id]} : {formatRank(rank, true)} · {score} pts
    </motion.p>
  );
}

/** Team mode, lobby: big team buttons with their members; tap to join / switch. */
function TeamPicker({ s, embedded = false }: { s: PlayerState; embedded?: boolean }) {
  const mine = myTeam(s);
  return (
    <div
      className={`flex w-full flex-col gap-3 ${
        embedded ? '' : 'flex-1 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]'
      }`}
    >
      <h2 className="text-center text-2xl font-black">
        {mine
          ? tr(
              `Tu es dans l'${mine.name.replace('Équipe', 'équipe')} !`,
              `You're in the ${teamName(mine.id)}!`,
            )
          : tr('Choisis ton équipe', 'Pick your team')}
      </h2>
      <p className="text-center text-sm font-semibold opacity-85">
        {mine
          ? tr(
              'Tu peux changer jusqu’au début de la partie.',
              'You can change until the game starts.',
            )
          : tr('Touche une équipe pour la rejoindre.', 'Tap a team to join it.')}
      </p>
      {s.teams.map((t) => {
        const shape = SHAPES[t.id];
        const selected = mine?.id === t.id;
        return (
          <motion.button
            key={t.id}
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={() => chooseTeam(t.id)}
            aria-pressed={selected}
            className={`flex min-h-20 flex-1 touch-manipulation items-center gap-4 rounded-2xl px-5 py-3 text-left shadow-[inset_0_-6px_0_rgba(0,0,0,0.25)] ${shapeBg[shape.color]} ${
              selected ? 'ring-4 ring-white' : mine ? 'opacity-70' : ''
            }`}
          >
            <ShapeIcon shape={shape.shape} className="size-12 shrink-0 fill-white drop-shadow" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-xl font-black">
                {teamName(t.id)}
                {selected && ' ✓'}
              </span>
              {t.members.length === 0 ? (
                <span className="text-sm font-semibold opacity-90">
                  {tr('Personne pour l’instant', 'Nobody yet')}
                </span>
              ) : (
                <span className="flex flex-wrap gap-x-2 gap-y-1 text-sm font-semibold">
                  {t.members.map((m) => (
                    <span key={m.id} className="flex min-w-0 items-center gap-1">
                      <Avatar id={m.avatar} size="xs" />
                      <span className="max-w-24 truncate">{m.nickname}</span>
                    </span>
                  ))}
                </span>
              )}
            </span>
            <span className="rounded-lg bg-black/25 px-3 py-1 text-xl font-black tabular-nums">
              {t.members.length}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}

/** 🔥 streak badge: the flame flickers, the bonus pops in. */
function Streak({ streak, bonus }: { streak: number; bonus: number }) {
  return (
    <motion.div
      initial={{ scale: 0, rotate: -15 }}
      animate={{ scale: 1, rotate: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 12, delay: 0.35 }}
      className="flex items-center gap-2 rounded-full bg-black/25 px-5 py-2 text-xl font-black"
    >
      <motion.span
        aria-hidden="true"
        className="inline-block text-3xl"
        animate={{ scale: [1, 1.25, 0.95, 1.15, 1], rotate: [0, -8, 6, -4, 0] }}
        transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
      >
        🔥
      </motion.span>
      {tr('Série de', 'Streak of')} {streak}
      {bonus > 0 && <span className="text-amber-200"> · bonus + {bonus}</span>}
    </motion.div>
  );
}

function Standings({ s }: { s: PlayerState }) {
  return (
    <Message
      title={
        s.result
          ? `${tr('Tu es', 'You are')} ${formatRank(s.result.rank)}`
          : tr('Classement', 'Ranking')
      }
      subtitle={
        s.phones
          ? undefined
          : tr("Regarde le classement sur l'écran", 'Look at the ranking on the screen')
      }
    >
      <motion.p
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="text-5xl font-black tabular-nums"
      >
        {s.totalScore} pts
      </motion.p>
      {s.result?.team && <TeamLine {...s.result.team} />}
      {s.result?.survival && s.survival && (
        <p className="text-2xl font-black">
          {s.result.survival.hearts > 0
            ? heartsText(s.result.survival.hearts, s.survival.hearts)
            : tr('👻 Fantôme', '👻 Ghost')}
        </p>
      )}
      <PhoneLeaderboard s={s} />
    </Message>
  );
}

const medals = ['🥇', '🥈', '🥉'];

function Podium({ s }: { s: PlayerState }) {
  if (s.podiumTeams.length > 0) return <TeamPodium s={s} />;
  // The podium lists everyone (T66): the top 3 on the phone, the player's own place otherwise.
  const podium = s.podium?.slice(0, 3) ?? null;
  const index = s.podium?.findIndex((p) => p.nickname === s.nickname) ?? -1;
  const myPlace = index < 3 ? index : -1;
  const survivor = myPlace === 0 && (s.podium?.[0]?.survival?.hearts ?? 0) > 0;
  const title = survivor
    ? tr('🏆 Tu es le dernier survivant !', "🏆 You're the last survivor!")
    : myPlace >= 0
      ? tr(
          `${medals[myPlace]} Bravo, tu es ${formatRank(myPlace + 1)} !`,
          `${medals[myPlace]} Well done, you're ${formatRank(myPlace + 1)}!`,
        )
      : s.result || index >= 0
        ? tr(
            `Tu termines ${formatRank(s.result?.rank ?? index + 1)}`,
            `You finish ${formatRank(s.result?.rank ?? index + 1)}`,
          )
        : tr('Podium', 'Podium');
  return (
    <Message title={title} subtitle={`${s.totalScore} pts`}>
      {myPlace === 0 && <Confetti count={60} />}
      <EveningLine evening={s.evening} nickname={s.nickname} />
      {podium && (
        <ol className="flex w-full max-w-xs flex-col gap-2">
          {podium.map((p, i, all) => (
            <motion.li
              key={p.nickname}
              initial={{ x: -40, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: 0.2 + (all.length - 1 - i) * 0.25 }}
              className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 font-bold ${
                i === myPlace ? 'bg-white text-brand' : 'bg-white/15'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                {medals[i]}
                <Avatar id={p.avatar} size="sm" />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{p.nickname}</span>
                  {p.survival && (
                    <span className="text-xs font-semibold opacity-80">
                      {survivalLabel(p.survival)}
                    </span>
                  )}
                </span>
              </span>
              <span className="tabular-nums">{p.score}</span>
            </motion.li>
          ))}
        </ol>
      )}
    </Message>
  );
}

/** Team mode: the team ranking, ours highlighted, + our own rank. */
function TeamPodium({ s }: { s: PlayerState }) {
  const teams = s.podiumTeams;
  const ranks = competitionRanks(teams.map((t) => t.score));
  const mine = myTeam(s);
  const index = teams.findIndex((t) => t.id === mine?.id);
  const teamRank = index >= 0 ? ranks[index]! : null;
  const title =
    teamRank === 1
      ? tr('🏆 Ton équipe gagne !', '🏆 Your team wins!')
      : teamRank
        ? tr(
            `Ton équipe termine ${formatRank(teamRank, true)}`,
            `Your team finishes ${formatRank(teamRank, true)}`,
          )
        : tr('Podium des équipes', 'Team podium');
  const subtitle = s.result
    ? `${tr('Tu termines', 'You finish')} ${formatRank(s.result.rank)} · ${s.totalScore} pts`
    : `${s.totalScore} pts`;
  return (
    <Message title={title} subtitle={subtitle}>
      {teamRank === 1 && <Confetti count={60} />}
      <ol className="flex w-full max-w-xs flex-col gap-2">
        {teams.map((t, i) => (
          <motion.li
            key={t.id}
            initial={{ x: -40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ delay: 0.2 + (teams.length - 1 - i) * 0.25 }}
            className={`flex items-center justify-between gap-2 rounded-lg px-4 py-2 font-bold ${shapeBg[SHAPES[t.id].color]} ${
              t.id === mine?.id ? 'ring-4 ring-white' : ''
            }`}
          >
            <span className="truncate">
              {formatRank(ranks[i]!, true)} · {teamName(t.id)}
            </span>
            <span className="tabular-nums">{t.score}</span>
          </motion.li>
        ))}
      </ol>
    </Message>
  );
}

function End({
  title,
  subtitle,
  hint,
  children,
}: {
  title: string;
  subtitle?: string;
  hint?: string;
  children?: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <Message title={title} subtitle={subtitle}>
      {children}
      {hint && <p className="max-w-xs text-center text-sm font-semibold opacity-80">{hint}</p>}
      <button
        type="button"
        onClick={() => {
          leaveGame();
          navigate('/join', { replace: true });
        }}
        className="touch-manipulation rounded-lg bg-white px-6 py-4 text-lg font-black text-brand active:scale-95"
      >
        {tr('Rejoindre une autre partie', 'Join another game')}
      </button>
      <Link to="/" onClick={leaveGame} className="font-bold underline underline-offset-4">
        {tr('Accueil', 'Home')}
      </Link>
    </Message>
  );
}

function Message({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  const themed = useTheme().id !== 'classic';
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-6 overflow-y-auto p-6 text-center">
      <h2
        className={`text-3xl font-black leading-tight ${themed ? 'theme-phone-title font-display text-accent' : ''}`}
      >
        {title}
      </h2>
      {subtitle && <p className="text-lg font-semibold opacity-85">{subtitle}</p>}
      {children}
    </div>
  );
}

/** Waiting animation: the four answer shapes bounce in a wave. */
function BouncingShapes() {
  return (
    <div className="flex gap-3" aria-hidden="true">
      {SHAPES.map((shape, i) => (
        <motion.div
          key={shape.index}
          className={`rounded-lg p-2 ${shapeBg[shape.color]}`}
          animate={{ y: [0, -14, 0] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15, ease: 'easeInOut' }}
        >
          <ShapeIcon shape={shape.shape} className="size-7 fill-white" />
        </motion.div>
      ))}
    </div>
  );
}
