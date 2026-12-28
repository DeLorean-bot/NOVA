import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type ButtonHTMLAttributes,
  type ForwardRefExoticComponent,
  type RefAttributes,
} from "react";

import { useControllable } from "./internal/controllable";
import { cx } from "./internal/cx";
import { held } from "./internal/hold";
import { createSpring, type Spring } from "./internal/spring";

export interface SwitchProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "value" | "defaultValue" | "defaultChecked" | "onChange"> {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}

// How far the thumb travels across the track: 57.9 of the 160 it's drawn at, at the scale it's shown at (see
// --lg-scale in styles.css), which makes the switch a whole 26px high and its thumb sit level in it.
const TRAVEL = 57.9 * (26 / 67);
const unit = (value: number) => Math.min(1, Math.max(0, value));

export const Switch: ForwardRefExoticComponent<SwitchProps & RefAttributes<HTMLButtonElement>> = /* @__PURE__ */ forwardRef<
  HTMLButtonElement,
  SwitchProps
>(function Switch(
  { checked: checkedProp, defaultChecked = false, onCheckedChange, className, ...props },
  forwardedRef,
) {
  const ref = useRef<HTMLButtonElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const [checked, setChecked] = useControllable(checkedProp, defaultChecked, onCheckedChange);
  const travel = TRAVEL;
  const latest = useRef({ checked, setChecked, travel });
  const springs = useRef<{ position: Spring; color: Spring } | null>(null);
  useImperativeHandle(forwardedRef, () => ref.current!);

  useEffect(() => {
    latest.current = { checked, setChecked, travel };
    springs.current?.position.set(checked ? 1 : 0);
    springs.current?.color.set(checked ? 1 : 0);
  }, [checked, setChecked, travel]);

  useEffect(() => {
    springs.current?.position.paint();
  }, [travel]);

  useEffect(() => {
    const el = ref.current!;
    const thumb = thumbRef.current!;
    const initial = latest.current.checked ? 1 : 0;
    const position = createSpring(initial, 1000, 80, (value) => {
      thumb.style.transform = `translate(${value * latest.current.travel}px, -50%) scale(.65)`;
    });
    const color = createSpring(initial, 1000, 80, (value) => {
      fillRef.current!.style.opacity = String(unit(value));
    });
    springs.current = { position, color };
    position.paint();
    color.paint();

    let gesture: { id: number; x: number; y: number; from: number; moved: boolean; at: number; box: DOMRect; scale: number } | null =
      null;
    let ignoreClick = false;
    const sync = () => {
      position.set(latest.current.checked ? 1 : 0);
      color.set(latest.current.checked ? 1 : 0);
    };

    const settle = (next?: boolean) => {
      const old = gesture;
      gesture = null;
      if (old && el.hasPointerCapture(old.id)) el.releasePointerCapture(old.id);
      if (next === undefined || next === latest.current.checked) return sync();
      latest.current.setChecked(next);
      requestAnimationFrame(sync);
    };

    const down = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0 || el.disabled) return;
      event.preventDefault();
      ignoreClick = false;
      const box = el.getBoundingClientRect();
      gesture = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        from: latest.current.checked ? 1 : 0,
        moved: false,
        at: performance.now(),
        box,
        // The pointer moves in the screen's pixels and the thumb in the
        // switch's own: a zoomed or scaled switch's are larger or smaller.
        scale: el.offsetWidth && box.width ? box.width / el.offsetWidth : 1,
      };
      el.setPointerCapture(event.pointerId);
    };

    const move = (event: PointerEvent) => {
      if (event.pointerId !== gesture?.id) return;
      const dx = (event.clientX - gesture.x) / gesture.scale;
      const dy = Math.abs(event.clientY - gesture.y);
      // A quick vertical swipe is a scroll; once held, the switch keeps it.
      if (!held(gesture.at, gesture.moved) && dy > 10 && dy > Math.abs(dx) + 4) {
        ignoreClick = true;
        return settle();
      }
      if (!gesture.moved && Math.abs(dx) < 4) return;
      gesture.moved = true;
      const value = gesture.from + dx / latest.current.travel;
      const overshoot = value < 0 ? value : value > 1 ? value - 1 : 0;
      position.set(unit(value) + overshoot / 22);
      color.set(value > 0.5 ? 1 : 0);
    };

    const up = (event: PointerEvent) => {
      if (event.pointerId !== gesture?.id) return;
      ignoreClick = true;
      const { from, x, moved, box, scale } = gesture;
      const value = from + (event.clientX - x) / scale / latest.current.travel;
      // A drag lands where it's let go; a tap only counts on the switch.
      const near = event.clientY >= box.top - 24 && event.clientY <= box.bottom + 24;
      settle(moved ? value > 0.5 : near ? !latest.current.checked : undefined);
    };

    const keep = (event: TouchEvent) => {
      if (gesture && event.cancelable && held(gesture.at, gesture.moved)) event.preventDefault();
    };

    const cancel = () => {
      if (!gesture) return;
      ignoreClick = true;
      settle();
    };

    const click = () => {
      if (ignoreClick) ignoreClick = false;
      else if (!el.disabled) latest.current.setChecked(!latest.current.checked);
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
    el.addEventListener("lostpointercapture", cancel);
    el.addEventListener("touchmove", keep, { passive: false });
    el.addEventListener("click", click);
    return () => {
      springs.current = null;
      [position, color].forEach((spring) => spring.stop());
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      el.removeEventListener("lostpointercapture", cancel);
      el.removeEventListener("touchmove", keep);
      el.removeEventListener("click", click);
    };
  }, []);

  return (
    <button
      ref={ref}
      type="button"
      role="switch"
      aria-checked={checked}
      className={cx("lg-switch", className)}
      {...props}
    >
      <span className="lg-switch-bed" aria-hidden>
        <span className="lg-switch-track">
          <span ref={fillRef} className="lg-switch-fill" />
        </span>
      </span>
      <span ref={thumbRef} className="lg-switch-thumb" aria-hidden>
        <span className="lg-thumb-face" />
      </span>
    </button>
  );
});
