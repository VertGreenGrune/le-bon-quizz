import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type RefObject,
  type WheelEvent,
} from 'react';
import { Reorder, motion, useDragControls } from 'framer-motion';
import type { LobbyMember, PinPoint, QuestionPromptPayload } from '@lbq/shared';
import { Avatar } from '../components/Avatar';
import { PinMarker, PinPicture } from '../components/PinPicture';
import { itemLetter } from '../lib/orderItems';
import type { PlayerState } from './playerState';
import { sendAnswer } from './playerStore';
import { useAutoSubmit } from './autoSubmit';
import { IDENTITY, MAX_SCALE, clampView, zoomAt, type View } from './zoomPan';
import { pickLang, tr } from '../lib/i18n';

/** Phone controllers of the ORDER / PIN / WHO_OF_US questions (word clouds use `TextAnswer`). */

/** `order` lists each of the `n` shown indexes exactly once. */
function isPermutation(order: number[] | undefined, n: number): order is number[] {
  return !!order && order.length === n && [...order].sort((a, b) => a - b).every((v, i) => v === i);
}

const validateClass =
  'w-full touch-manipulation rounded-2xl bg-answer-green py-4 text-2xl font-black shadow-[inset_0_-6px_0_rgba(0,0,0,0.25)] disabled:opacity-50';

const arrowClass =
  'flex size-10 shrink-0 touch-manipulation items-center justify-center rounded-lg bg-black/10 text-xl font-black active:bg-black/25 disabled:opacity-30';

/** One item of the ORDER list: dragged by its handle only, moved by ↑ ↓. */
function OrderRow({
  shown,
  text,
  first,
  last,
  onUp,
  onDown,
}: {
  shown: number;
  text: string;
  first: boolean;
  last: boolean;
  onUp: () => void;
  onDown: () => void;
}) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={shown}
      dragListener={false}
      dragControls={controls}
      className="flex shrink-0 items-center gap-2 rounded-2xl bg-white p-2 text-brand shadow [@media(max-height:640px)]:p-1"
      whileDrag={{ scale: 1.04, boxShadow: '0 10px 25px rgba(0,0,0,0.3)' }}
      data-testid="order-item"
    >
      <span
        data-testid="order-handle"
        aria-label={tr(`Déplacer ${text}`, `Move ${text}`)}
        onPointerDown={(e) => controls.start(e)}
        className="flex shrink-0 cursor-grab touch-none items-center gap-1 rounded-full bg-brand py-1.5 pr-2.5 pl-2 font-black text-white"
      >
        <span aria-hidden className="text-lg leading-none opacity-80">
          ⠿
        </span>
        {itemLetter(shown)}
      </span>
      <span className="min-w-0 flex-1 font-bold break-words">{text}</span>
      <button
        type="button"
        aria-label={`Monter ${text}`}
        disabled={first}
        onClick={onUp}
        className={arrowClass}
      >
        ↑
      </button>
      <button
        type="button"
        aria-label={`Descendre ${text}`}
        disabled={last}
        onClick={onDown}
        className={arrowClass}
      >
        ↓
      </button>
    </Reorder.Item>
  );
}

/** Remettre dans l'ordre: drag the items (or use ↑ ↓), then « Valider ». */
export function OrderAnswer({ items, initial }: { items: string[]; initial?: number[] }) {
  // Shown indexes, in the player's order: starts as shown (the same order as on the TV), or as
  // the player had placed them before cancelling their answer.
  const [order, setOrder] = useState(() =>
    isPermutation(initial, items.length) ? [...initial] : items.map((_, i) => i),
  );
  const move = (from: number, to: number) =>
    setOrder((o) => {
      if (to < 0 || to >= o.length) return o;
      const next = [...o];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item!);
      return next;
    });
  // The time runs out: the order as it stands is sent (like « Associer »).
  useAutoSubmit(() => sendAnswer({ order }), true);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <h2 className="text-center text-2xl font-black">
        {tr('Remets dans l’ordre', 'Put in order')}
      </h2>
      <p className="-mt-2 text-center text-sm font-semibold opacity-80">
        {tr(
          'Le premier en haut : fais glisser la poignée ⠿ ou utilise les flèches',
          'First one at the top: drag the ⠿ handle or use the arrows',
        )}
      </p>
      {/* Scrolls on a short phone, so « Valider » always stays on screen (T41). Only the handle
          drags: a finger anywhere else on a row scrolls the list (iPhone without full screen). */}
      <Reorder.Group
        axis="y"
        values={order}
        onReorder={setOrder}
        layoutScroll
        data-testid="order-list"
        className="-mx-1 flex min-h-0 touch-pan-y flex-col gap-2 overflow-y-auto overscroll-contain px-1 py-0.5 [@media(max-height:640px)]:gap-1.5"
      >
        {order.map((shown, position) => (
          <OrderRow
            key={shown}
            shown={shown}
            text={items[shown]!}
            first={position === 0}
            last={position === order.length - 1}
            onUp={() => move(position, position - 1)}
            onDown={() => move(position, position + 1)}
          />
        ))}
      </Reorder.Group>
      <motion.button
        type="button"
        whileTap={{ scale: 0.95 }}
        onClick={() => sendAnswer({ order })}
        className={`mt-auto shrink-0 ${validateClass}`}
      >
        {tr('Valider', 'Submit')}
      </motion.button>
    </div>
  );
}

/** Moves under this many pixels count as a tap (places the pin), above as a drag (pans). */
const TAP_SLOP_PX = 8;

/**
 * Point sur l'image: tap the picture (tap again to move the pin), then « Valider ». The picture can
 * be zoomed (pinch, ＋ / −, mouse wheel) and moved (drag) to place the point precisely; the point is
 * measured on the picture as shown, so it is the same picture fraction whatever the zoom.
 */
export function PinAnswer({ imageUrl, initial }: { imageUrl: string; initial?: PinPoint }) {
  const [point, setPoint] = useState<PinPoint | null>(initial ?? null);
  const [view, setView] = useState<View>(IDENTITY);
  const viewport = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  // The picture takes the height left between the title and « Valider » (T41: never pushes
  // « Valider » out of the screen, whatever the phone and the joker bar).
  const area = useRef<HTMLDivElement>(null);
  const areaHeight = useElementHeight(area);
  // Active pointers and the gesture they started (one finger: tap or pan; two: pinch).
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<
    | { kind: 'one'; x: number; y: number; start: View; moved: boolean }
    | { kind: 'pinch'; dist: number; mid: { x: number; y: number }; start: View }
    | null
  >(null);

  const box = () => viewport.current?.getBoundingClientRect();
  const local = (clientX: number, clientY: number) => {
    const r = box();
    return r ? { x: clientX - r.left, y: clientY - r.top } : { x: 0, y: 0 };
  };
  const zoomBy = (factor: number, cx?: number, cy?: number) => {
    const r = box();
    if (!r) return;
    setView((v) =>
      zoomAt(v, v.scale * factor, cx ?? r.width / 2, cy ?? r.height / 2, r.width, r.height),
    );
  };
  const place = (clientX: number, clientY: number) => {
    const r = picture.current?.getBoundingClientRect(); // includes the zoom / pan
    if (!r || r.width === 0 || r.height === 0) return;
    const f = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10_000) / 10_000;
    setPoint({ x: f((clientX - r.left) / r.width), y: f((clientY - r.top) / r.height) });
  };

  const twoFingers = () => {
    const [a, b] = [...pointers.current.values()];
    return {
      dist: Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1,
      mid: local((a!.x + b!.x) / 2, (a!.y + b!.y) / 2),
    };
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1)
      gesture.current = { kind: 'one', x: e.clientX, y: e.clientY, start: view, moved: false };
    else if (pointers.current.size === 2)
      gesture.current = { kind: 'pinch', ...twoFingers(), start: view };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const r = box();
    if (!g || !r) return;
    if (g.kind === 'pinch' && pointers.current.size >= 2) {
      const { dist, mid } = twoFingers();
      // Zoom around where the fingers started, then follow the fingers' middle.
      const zoomed = zoomAt(
        g.start,
        g.start.scale * (dist / g.dist),
        g.mid.x,
        g.mid.y,
        r.width,
        r.height,
      );
      setView(
        clampView(
          { ...zoomed, x: zoomed.x + mid.x - g.mid.x, y: zoomed.y + mid.y - g.mid.y },
          r.width,
          r.height,
        ),
      );
    } else if (g.kind === 'one') {
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (!g.moved && Math.hypot(dx, dy) < TAP_SLOP_PX) return;
      g.moved = true;
      setView(clampView({ ...g.start, x: g.start.x + dx, y: g.start.y + dy }, r.width, r.height));
    }
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (g?.kind === 'one' && !g.moved) place(e.clientX, e.clientY);
    // A pinch never ends with a tap: wait for every finger to lift before a new gesture.
    gesture.current = pointers.current.size === 0 || g?.kind === 'pinch' ? null : g;
  };
  const onWheel = (e: WheelEvent<HTMLDivElement>) => {
    const p = local(e.clientX, e.clientY);
    zoomBy(e.deltaY < 0 ? 1.25 : 0.8, p.x, p.y);
  };

  const zoomed = view.scale > 1.001;
  const zoomButton =
    'grid size-11 place-items-center rounded-full bg-white/90 text-2xl font-black text-brand shadow-lg disabled:opacity-40';
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <h2 className="text-center text-2xl font-black">{tr('Touche l’image', 'Tap the picture')}</h2>
      <p className="-mt-2 text-center text-sm opacity-80">
        {tr(
          'Pince ou ＋ pour zoomer, glisse pour te déplacer',
          'Pinch or ＋ to zoom, drag to move',
        )}
      </p>
      <div
        ref={area}
        className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden"
        style={{ '--pin-max-h': `${pictureMaxHeight(areaHeight)}px` } as CSSProperties}
      >
        <div className="flex flex-col items-center gap-3">
          <div
            ref={viewport}
            className="relative inline-flex cursor-crosshair touch-none overflow-hidden rounded-xl shadow-lg select-none"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={onWheel}
            data-testid="pin-viewport"
          >
            <div
              style={{
                transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
                transformOrigin: '0 0',
              }}
            >
              <div ref={picture} className="relative">
                <PinPicture src={imageUrl} imgClassName="max-h-(--pin-max-h) max-w-full">
                  {point && <Pin point={point} scale={view.scale} />}
                </PinPicture>
              </div>
            </div>
          </div>
          {/* Under the picture, never over it: every spot of the picture stays tappable. */}
          <div className="flex gap-3">
            <button
              type="button"
              aria-label="Zoomer"
              disabled={view.scale >= MAX_SCALE}
              onClick={() => zoomBy(1.5)}
              className={zoomButton}
            >
              ＋
            </button>
            <button
              type="button"
              aria-label={tr('Dézoomer', 'Zoom out')}
              disabled={!zoomed}
              onClick={() => zoomBy(1 / 1.5)}
              className={zoomButton}
            >
              −
            </button>
            <button
              type="button"
              aria-label={tr('Voir toute l’image', 'See the whole picture')}
              disabled={!zoomed}
              onClick={() => setView(IDENTITY)}
              className={zoomButton}
            >
              ⟲
            </button>
          </div>
        </div>
      </div>
      <motion.button
        type="button"
        disabled={!point}
        whileTap={{ scale: 0.95 }}
        onClick={() => point && sendAnswer({ point })}
        className={validateClass}
      >
        {point
          ? tr('Valider', 'Submit')
          : tr('Touche l’image pour placer ton point', 'Tap the picture to place your pin')}
      </motion.button>
    </div>
  );
}

/** Height of the zoom buttons under the picture + the gap above them + their shadow. */
const ZOOM_ROW_PX = 64;

/** Picture height that fits the area with the zoom buttons (before the first measure: 55vh). */
export function pictureMaxHeight(areaHeight: number | null): number {
  if (areaHeight === null) return Math.round((globalThis.innerHeight ?? 800) * 0.55);
  return Math.max(120, areaHeight - ZOOM_ROW_PX);
}

/** Height of an element, followed on resize (keyboard, rotation, joker bar…). */
function useElementHeight(ref: RefObject<HTMLElement | null>): number | null {
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setHeight(el.clientHeight));
    observer.observe(el);
    setHeight(el.clientHeight);
    return () => observer.disconnect();
  }, [ref]);
  return height;
}

/** `scale`: zoom of the picture — the mark is counter-scaled to keep its size on screen. */
function Pin({ point, scale = 1 }: { point: PinPoint; scale?: number }) {
  return (
    <PinMarker point={point}>
      <span className="block" style={{ transform: `scale(${1 / scale})` }}>
        <motion.span
          key={`${point.x},${point.y}`}
          initial={{ scale: 2, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="block size-7 rounded-full border-4 border-white bg-answer-red shadow-[0_0_0_2px_rgba(0,0,0,0.4)]"
          data-testid="pin-mark"
        />
      </span>
    </PinMarker>
  );
}

/** « Qui de nous ? »: one big button per player of the game. */
export function WhoOfUsAnswer({ candidates }: { candidates: LobbyMember[] }) {
  return (
    <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <h2 className="text-center text-2xl font-black">
        {tr('Vote pour quelqu’un', 'Vote for someone')}
      </h2>
      <div className="grid grid-cols-2 gap-3">
        {candidates.map((c, i) => (
          <motion.button
            key={c.id}
            type="button"
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            whileTap={{ scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 400, damping: 20, delay: i * 0.04 }}
            onClick={() => sendAnswer({ playerId: c.id })}
            aria-label={`${tr('Voter pour', 'Vote for')} ${c.nickname}`}
            className="flex touch-manipulation flex-col items-center gap-2 rounded-2xl bg-white/15 p-3 font-black shadow active:bg-white/30"
          >
            <Avatar id={c.avatar} size="lg" />
            <span className="max-w-full truncate text-lg">{c.nickname}</span>
          </motion.button>
        ))}
      </div>
    </div>
  );
}

/** « Réponse envoyée ! » content for these types (null for the others). */
export function MoreAnswered({ s }: { s: PlayerState }) {
  const a = s.myAnswer;
  const prompt: QuestionPromptPayload | null = s.prompt;
  if (!a) return null;
  if ('order' in a && prompt?.items) {
    const items = pickLang(prompt.items, prompt.en?.items);
    return (
      <ol className="flex w-full max-w-sm flex-col gap-1.5">
        {a.order.map((shown, i) => (
          <motion.li
            key={shown}
            initial={{ x: -20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ delay: i * 0.05 }}
            className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-left font-bold text-brand"
          >
            <span className="font-black">{i + 1}.</span>
            <span className="min-w-0 flex-1 truncate">{items[shown]}</span>
          </motion.li>
        ))}
      </ol>
    );
  }
  if ('point' in a && prompt?.imageUrl) {
    return (
      <PinPicture
        src={prompt.imageUrl}
        className="overflow-hidden rounded-xl"
        imgClassName="max-h-[35vh] max-w-full"
      >
        <Pin point={a.point} />
      </PinPicture>
    );
  }
  if ('playerId' in a) {
    const voted = prompt?.candidates?.find((c) => c.id === a.playerId);
    if (!voted) return null;
    return (
      <motion.div
        initial={{ scale: 1.4, rotate: -6 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 350, damping: 12 }}
        className="flex flex-col items-center gap-2"
      >
        <Avatar id={voted.avatar} size="xl" />
        <span className="text-2xl font-black">{voted.nickname}</span>
      </motion.div>
    );
  }
  return null;
}
