import gsap from 'gsap';

/* Customized AAA UI Motion & Juice Director (powered by greensock/GSAP).
   Handles spring/elastic reveals for the TITAN Smartphone, GTA Radial Gadget Wheel,
   Stunt/Combo popups, Chapter Titles, GT Race Countdown Slams, and Rolling Credit Counters. */

export class UiMotion {
  private creditObj = { val: 0 };
  private creditTween: gsap.core.Tween | null = null;

  /** Elastic slide-up reveal for TITAN Smartphone + staggered inner cards */
  openPhone(root: HTMLElement) {
    gsap.killTweensOf(root);
    gsap.fromTo(
      root,
      { y: 36, scale: 0.94, opacity: 0 },
      { y: 0, scale: 1, opacity: 1, duration: 0.34, ease: 'back.out(1.45)', clearProps: 'transform' },
    );
    this.cascadePhoneCards(root);
  }

  /** Smooth staggered cascade whenever switching tabs inside TITAN Phone */
  cascadePhoneCards(root: HTMLElement) {
    const cards = root.querySelectorAll('.ph-card, .ph-chip, .ph-ach, .ph-stats > div');
    if (!cards.length) return;
    gsap.killTweensOf(cards);
    gsap.fromTo(
      cards,
      { y: 12, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.24, stagger: 0.022, ease: 'power2.out', clearProps: 'transform,opacity' },
    );
  }

  /** GTA Radial Gadget Wheel radial burst pop-in */
  openWheel(wheel: HTMLElement) {
    const ring = wheel.querySelector('.w-ring');
    const items = wheel.querySelectorAll('.w-item');
    if (ring) {
      gsap.killTweensOf(ring);
      gsap.fromTo(ring, { scale: 0.72, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.24, ease: 'back.out(1.7)', clearProps: 'transform,opacity' });
    }
    if (items.length) {
      gsap.killTweensOf(items);
      gsap.fromTo(items, { opacity: 0 }, { opacity: 1, duration: 0.2, stagger: 0.025, ease: 'power2.out', clearProps: 'opacity' });
    }
  }

  /** Punchy elastic pop for Stunt & Combo notifications */
  popStunt(el: HTMLElement) {
    gsap.killTweensOf(el);
    gsap.fromTo(
      el,
      { scale: 0.65, y: -14 },
      { scale: 1, y: 0, duration: 0.42, ease: 'elastic.out(1.15, 0.52)', clearProps: 'transform' },
    );
  }

  popCombo(el: HTMLElement) {
    gsap.killTweensOf(el);
    gsap.fromTo(
      el,
      { scale: 1.38 },
      { scale: 1, duration: 0.3, ease: 'back.out(2.2)', clearProps: 'transform' },
    );
  }

  /** Dramatic cinema title reveal */
  popTitle(el: HTMLElement) {
    const b = el.querySelector('b');
    const span = el.querySelector('span');
    if (b) {
      gsap.killTweensOf(b);
      gsap.fromTo(b, { scale: 1.18, y: -10, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: 0.55, ease: 'power3.out', clearProps: 'transform,opacity' });
    }
    if (span) {
      gsap.killTweensOf(span);
      gsap.fromTo(span, { y: 12, opacity: 0 }, { y: 0, opacity: 1, duration: 0.48, delay: 0.08, ease: 'power2.out', clearProps: 'transform,opacity' });
    }
  }

  /** Animated GTA-style rolling credit counter with floating +delta indicator */
  rollCredit(targetEl: HTMLElement, newValue: number) {
    const prev = Math.round(this.creditObj.val);
    if (prev === newValue) {
      targetEl.textContent = String(newValue);
      return;
    }
    const delta = newValue - prev;
    this.creditTween?.kill();
    this.creditTween = gsap.to(this.creditObj, {
      val: newValue,
      duration: Math.min(0.85, Math.max(0.28, Math.abs(delta) * 0.015)),
      ease: 'power2.out',
      onUpdate: () => {
        targetEl.textContent = String(Math.round(this.creditObj.val));
      },
    });
    if (delta !== 0 && prev > 0) {
      gsap.fromTo(targetEl, { scale: 1.32, color: delta > 0 ? '#4ade80' : '#f87171' }, { scale: 1, color: '#ffcf3f', duration: 0.5, ease: 'power2.out', clearProps: 'transform,color' });
    }
  }

  /** Sync initial credit value without animation */
  setCredit(targetEl: HTMLElement, value: number) {
    this.creditTween?.kill();
    this.creditObj.val = value;
    targetEl.textContent = String(value);
  }
}
