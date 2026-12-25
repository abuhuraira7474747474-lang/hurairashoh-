import {
  bodyCount,
  clamp,
  classicRank,
  computeClassicPose,
  computeFootOffset,
  computeMeasure,
  computeRingPose,
  FEEL_BALANCED,
  ringRank,
  shortestDelta,
  stepClassicBody,
  stepSpring,
  wrap,
  type ClassicBodyState,
  type Pose,
} from './runway-math';
import type { BagAPI } from './bag-controller';

interface BodySlot {
  el: HTMLElement;
  hit: HTMLButtonElement | null;
  lookIndex: number;
  w: number;
  lastBlur: string;
  classic: ClassicBodyState;
}

interface VariantRecord {
  id: number;
  a: boolean;
  o: string[];
}

const SHEET_TOKENS = [
  '--rw-panel',
  '--rw-text',
  '--rw-muted',
  '--rw-line',
  '--rw-accent',
  '--rw-on-accent',
  '--rw-btn-bg',
  '--rw-btn-fg',
  '--rw-btn-radius',
  '--rw-pill-radius',
  '--rw-bar-r',
  '--rw-thumb-radius',
  '--rw-pt-size',
  '--rw-price',
  '--rw-opt',
  '--rw-ease',
  '--rw-ease-sheet',
  '--rw-ease-spring',
];

let globalBag: BagAPI | null = null;

export function setRunwayBag(bag: BagAPI): void {
  globalBag = bag;
}

export class RunwaySection extends HTMLElement {
  private n = 6;
  private N = 12;
  private index = 0;
  private target = 0;
  private cur = 0;
  private vel = 0;

  private mode: 'ring' | 'classic' = 'ring';
  private isMobile = false;
  private useBlur = true;
  private autoplayEnabled = true;
  private speed = 5000;
  private msgChoose = 'Pick a size for: [items]';
  private msgError = 'Couldn’t add to bag. Please try again.';
  private msgSoldOut = 'Sold out';

  private W = 800;
  private H = 600;
  private fs = 1.08;
  private unit = 240;
  private latchedVh = 0;
  private latchedW = 0;

  private reducedMotion = false;
  private finePointer = false;
  private visible = true;
  private still = false;
  private playing = false;
  private engaged = false;
  private panelHover = false;
  private zoomed = false;
  private dragging = false;
  private suppressClickUntil = 0;

  private stage!: HTMLElement;
  private actorsEl!: HTMLElement;
  private heroesEl!: HTMLElement;
  private panelEl!: HTMLElement;
  private liveEl!: HTMLElement;
  private piecesEl!: HTMLElement;
  private autoBtn!: HTMLButtonElement;
  private cursorEl: HTMLElement | null = null;
  private lbEl!: HTMLElement;
  private lbStage!: HTMLElement;
  private lbKicker!: HTMLElement;
  private lbName!: HTMLElement;
  private lbClose!: HTMLButtonElement;

  private heroes: HTMLElement[] = [];
  private ticks: HTMLButtonElement[] = [];
  private panels: HTMLElement[] = [];
  private bodies: BodySlot[] = [];

  private rafId: number | null = null;
  private lastTs = 0;
  private autoTimer: number | null = null;
  private resizeTimer: number | null = null;
  private wheelAcc = 0;
  private wheelLockUntil = 0;
  private lbClearTimer: number | null = null;
  private lbModel: HTMLElement | null = null;
  private lbOpenBtn: HTMLElement | null = null;

  private ioRender: IntersectionObserver | null = null;
  private ioReveal: IntersectionObserver | null = null;
  private roStage: ResizeObserver | null = null;
  private measureRaf: number | null = null;

  private sheetHost: HTMLDivElement | null = null;
  private openSheetPicker: HTMLElement | null = null;
  private openSheetCard: HTMLElement | null = null;
  private openSheetReturnBtn: HTMLButtonElement | null = null;

  // Drag state
  private dragPointerId: number | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragStartTarget = 0;
  private dragAbandoned = false;
  private dragSamples: Array<{ x: number; time: number }> = [];

  // Custom cursor state
  private cx = 0;
  private cy = 0;
  private ctx = 0;
  private cty = 0;
  private cursorOn = false;
  private cursorRaf: number | null = null;

  connectedCallback(): void {
    this.stage = this.querySelector('[data-rw-stage]') as HTMLElement;
    this.actorsEl = this.querySelector('[data-rw-actors]') as HTMLElement;
    this.heroesEl = this.querySelector('[data-rw-heroes]') as HTMLElement;
    this.panelEl = this.querySelector('.rw__panel') as HTMLElement;
    this.liveEl = this.querySelector('[data-rw-live]') as HTMLElement;
    this.piecesEl = this.querySelector('[data-rw-pieces]') as HTMLElement;
    this.autoBtn = this.querySelector('[data-rw-auto]') as HTMLButtonElement;
    this.cursorEl = this.querySelector('[data-rw-cursor]');
    this.lbEl = this.querySelector('[data-rw-lb]') as HTMLElement;
    this.lbStage = this.querySelector('[data-rw-lb-stage]') as HTMLElement;
    this.lbKicker = this.querySelector('[data-rw-lb-kicker]') as HTMLElement;
    this.lbName = this.querySelector('[data-rw-lb-name]') as HTMLElement;
    this.lbClose = this.querySelector('[data-rw-zoom-close]') as HTMLButtonElement;

    if (!this.stage || !this.actorsEl || !this.heroesEl) return;

    this.useBlur = this.dataset.blur !== 'false';
    this.autoplayEnabled = this.dataset.autoplay === 'true';
    this.speed = Math.max(1000, Number(this.dataset.speed) || 5000);
    this.msgChoose = this.dataset.msgChoose || this.msgChoose;
    this.msgError = this.dataset.msgError || this.msgError;
    this.msgSoldOut = this.dataset.msgSoldout || this.msgSoldOut;

    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    this.heroes = Array.from(this.querySelectorAll('[data-rw-hero]'));
    this.ticks = Array.from(this.querySelectorAll('[data-rw-tick]'));
    this.panels = Array.from(this.querySelectorAll('[data-rw-panel]'));
    this.n = this.heroes.length || 6;
    this.N = bodyCount(this.n);

    this.setupBodies();
    this.setupImages();
    this.setupPickers();
    this.setupCursor();

    this.latchedVh = window.innerHeight;
    this.latchedW = window.innerWidth;

    const startOffset = this.reducedMotion ? 0 : 1.15;
    this.target = 0;
    this.cur = -startOffset;
    for (let a = 0; a < this.N; a++) {
      const g = wrap(a - this.target, this.N);
      const initX = g + startOffset;
      this.bodies[a].classic = {
        x: initX,
        g: initX,
        v: 0,
        goal: g,
        from: initX,
        trip: false,
      };
    }

    this.measure();
    this.setIndex(0, true);
    this.renderAll();

    // Intro reveal
    this.classList.add('rw--js');
    if (this.reducedMotion) {
      this.classList.add('is-revealed');
      this.setStill(true);
      this.renderAll();
    } else {
      this.ioReveal = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                this.classList.add('is-revealed');
              });
            });
            this.ioReveal?.disconnect();
            this.ioReveal = null;
          }
        },
        { threshold: 0, rootMargin: '0px 0px -22% 0px' },
      );
      this.ioReveal.observe(this);
    }

    this.ioRender = new IntersectionObserver(
      (entries) => {
        this.visible = entries.some((e) => e.isIntersecting);
        if (this.visible) {
          this.kick();
          if (this.playing) this.restartAutoTimer();
        }
      },
      { threshold: 0 },
    );
    this.ioRender.observe(this);

    if (typeof ResizeObserver !== 'undefined') {
      this.roStage = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (entry) {
          const { width, height } = entry.contentRect;
          if (Math.abs(width - this.W) < 1 && Math.abs(height - this.H) < 1) {
            return;
          }
        }
        if (this.measureRaf !== null) cancelAnimationFrame(this.measureRaf);
        this.measureRaf = requestAnimationFrame(() => {
          this.measureRaf = null;
          if (!this.isConnected) return;
          this.measure();
        });
      });
      this.roStage.observe(this.stage);
    }

    this.bindEvents();
    this.kick();

    if (this.autoplayEnabled && !this.reducedMotion) {
      this.play(true);
    }
  }

  disconnectedCallback(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.cursorRaf !== null) cancelAnimationFrame(this.cursorRaf);
    if (this.measureRaf !== null) cancelAnimationFrame(this.measureRaf);
    if (this.autoTimer !== null) clearTimeout(this.autoTimer);
    if (this.resizeTimer !== null) clearTimeout(this.resizeTimer);
    if (this.lbClearTimer !== null) clearTimeout(this.lbClearTimer);

    this.ioRender?.disconnect();
    this.ioReveal?.disconnect();
    this.roStage?.disconnect();

    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.removeEventListener('click', this.onClick);
    this.removeEventListener('click', this.onSuppressClick, true);
    this.removeEventListener('keydown', this.onKeyDown);
    this.removeEventListener('change', this.onChange);

    this.dockAllSheets();
    this.sheetHost?.remove();
    this.sheetHost = null;
  }

  private setupBodies(): void {
    const originals = Array.from(this.actorsEl.querySelectorAll<HTMLElement>('[data-rw-model]'));
    for (let i = originals.length; i < this.N; i++) {
      const src = originals[i % this.n];
      const clone = src.cloneNode(true) as HTMLElement;
      clone.dataset.rwClone = 'true';
      clone.querySelectorAll('img').forEach((img) => {
        img.loading = 'lazy';
      });
      this.actorsEl.appendChild(clone);
    }

    const all = Array.from(this.actorsEl.querySelectorAll<HTMLElement>('[data-rw-model]'));
    this.bodies = all.slice(0, this.N).map((el, a) => ({
      el,
      hit: el.querySelector<HTMLButtonElement>('[data-rw-go]'),
      lookIndex: a % this.n,
      w: el.offsetWidth || 320,
      lastBlur: '',
      classic: { x: a, g: a, v: 0, goal: a, from: a, trip: false },
    }));
  }

  private setupImages(): void {
    const imgs = Array.from(this.querySelectorAll<HTMLImageElement>('img[data-model-image]'));
    imgs.forEach((img) => this.decodeImg(img));
    this.heroes.forEach((hero, i) => {
      const probeUrl = hero.dataset.probe;
      if (probeUrl) this.probeFeet(probeUrl, i);
    });
  }

  private decodeImg(img: HTMLImageElement): void {
    const mark = () => img.classList.add('is-decoded');
    if (img.complete && img.naturalWidth > 0) {
      if (typeof img.decode === 'function') {
        img.decode().then(mark).catch(mark);
      } else {
        mark();
      }
      return;
    }
    if (typeof img.decode === 'function') {
      img
        .decode()
        .then(mark)
        .catch(() => {
          img.addEventListener('load', mark, { once: true });
        });
    } else {
      img.addEventListener('load', mark, { once: true });
    }
  }

  private probeFeet(url: string, lookIndex: number): void {
    try {
      const probe = new Image();
      probe.crossOrigin = 'anonymous';
      probe.onload = () => {
        try {
          const w = 48;
          const h = Math.max(1, Math.round((probe.naturalHeight / (probe.naturalWidth || 1)) * w));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(probe, 0, 0, w, h);
          const data = ctx.getImageData(0, 0, w, h).data;
          const offset = computeFootOffset(data, w, h);
          if (offset > 0) {
            const val = offset.toFixed(4);
            this.heroes[lookIndex]?.style.setProperty('--rw-foot', val);
            this.bodies.forEach((b) => {
              if (b.lookIndex === lookIndex) {
                b.el.style.setProperty('--rw-foot', val);
              }
            });
          }
        } catch {
          // Tainted canvas; silently keep offset 0
        }
      };
      probe.src = url;
    } catch {
      // Silently ignore probe failures
    }
  }

  private setupPickers(): void {
    const cards = Array.from(this.querySelectorAll<HTMLElement>('[data-rw-card]'));
    cards.forEach((card) => this.syncPickerState(card, false));
  }

  private getVariants(picker: HTMLElement): VariantRecord[] {
    const script = picker.querySelector<HTMLScriptElement>('script[data-rw-variants]');
    if (!script?.textContent) return [];
    try {
      return JSON.parse(script.textContent) as VariantRecord[];
    } catch {
      return [];
    }
  }

  private syncPickerState(card: HTMLElement, isUserChange: boolean): void {
    const pickerId = card.querySelector<HTMLButtonElement>('[data-rw-add]')?.getAttribute('aria-controls');
    const picker =
      card.querySelector<HTMLElement>('[data-rw-picker]') ||
      (pickerId ? document.getElementById(pickerId) : null);
    if (!picker) return;

    const variants = this.getVariants(picker);
    const radios = Array.from(picker.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
    const checked = radios.find((r) => r.checked);
    const selectedVal = checked?.value;

    const match = variants.find((v) => v.o[0] === selectedVal);
    radios.forEach((radio) => {
      const pill = radio.closest('.rw__pill');
      const avail = variants.some((v) => v.a && v.o[0] === radio.value);
      pill?.classList.toggle('is-unavailable', !avail);
    });

    const confirmBtn = picker.querySelector<HTMLButtonElement>('[data-rw-confirm]');
    const confirmLabel = picker.querySelector<HTMLElement>('[data-rw-confirm-label]');
    if (match && match.a) {
      card.dataset.selected = String(match.id);
      if (confirmBtn) confirmBtn.disabled = false;
      if (confirmLabel) confirmLabel.textContent = confirmLabel.dataset.add || 'Add to bag';
    } else {
      delete card.dataset.selected;
      if (confirmBtn) confirmBtn.disabled = true;
      if (confirmLabel) confirmLabel.textContent = this.msgSoldOut;
    }

    if (isUserChange) {
      card.dataset.touched = '1';
    }
  }

  private setupCursor(): void {
    if (!this.cursorEl) return;
    if (!this.finePointer) {
      this.cursorEl.remove();
      this.cursorEl = null;
      return;
    }
    this.classList.add('rw--cursor');
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.addEventListener('click', this.onClick);
    this.addEventListener('click', this.onSuppressClick, true);
    this.addEventListener('keydown', this.onKeyDown);
    this.addEventListener('change', this.onChange);

    this.stage.addEventListener('pointerdown', this.onPointerDown);
    this.stage.addEventListener('pointermove', this.onPointerMove);
    this.stage.addEventListener('pointerup', this.onPointerUp);
    this.stage.addEventListener('pointercancel', this.onPointerUp);
    this.stage.addEventListener('pointerleave', this.onStageLeave);
    this.stage.addEventListener('wheel', this.onWheel, { passive: false });

    this.panelEl?.addEventListener('pointerenter', this.onPanelEnter);
    this.panelEl?.addEventListener('pointerleave', this.onPanelLeave);
    this.panelEl?.addEventListener('pointerover', this.onPanelOver);
    this.panelEl?.addEventListener('pointerout', this.onPanelOut);
    this.panelEl?.addEventListener('click', this.onPanelEngage);
  }

  private onResize = (): void => {
    if (this.resizeTimer !== null) clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => {
      const nextW = window.innerWidth;
      const nextH = window.innerHeight;
      if (nextW !== this.latchedW || Math.abs(nextH - this.latchedVh) >= 160) {
        this.latchedW = nextW;
        this.latchedVh = nextH;
      }
      this.measure();
    }, 120);
  };

  private onVisibilityChange = (): void => {
    if (!document.hidden) {
      this.kick();
      if (this.playing) this.restartAutoTimer();
    }
  };

  private measure(): void {
    const prevMobile = this.isMobile;
    this.isMobile = window.innerWidth <= 749;
    this.mode = this.isMobile ? 'classic' : 'ring';

    if (prevMobile && !this.isMobile) {
      this.dockAllSheets();
    }

    let headerH = 0;
    document
      .querySelectorAll<HTMLElement>(
        '.shopify-section-group-header-group, #shopify-section-header, #shopify-section-announcement-bar',
      )
      .forEach((el) => {
        if (!el.contains(this) && el.offsetParent !== null) {
          headerH += el.getBoundingClientRect().height;
        }
      });

    const initialH = this.isMobile ? this.latchedVh || window.innerHeight : window.innerHeight;
    const prelimFrame = this.isMobile
      ? initialH * (clamp(Number(this.dataset.mheightVh) || 109, 50, 120) / 100)
      : Math.max(380, window.innerHeight - headerH);

    const frameHVal = `${Math.round(prelimFrame)}px`;
    if (this.style.getPropertyValue('--rw-frame-h') !== frameHVal) {
      this.style.setProperty('--rw-frame-h', frameHVal);
    }

    const rect = this.stage.getBoundingClientRect();
    this.W = Math.max(1, rect.width);
    this.H = Math.max(1, rect.height);

    const m = computeMeasure(
      this.mode,
      this.isMobile,
      initialH,
      headerH,
      this.W,
      this.H,
      Number(this.dataset.mheightVh) || 109,
    );
    this.fs = m.fs;
    this.unit = m.unit;

    const fsVal = String(this.fs);
    if (this.stage.style.getPropertyValue('--rw-fs') !== fsVal) {
      this.stage.style.setProperty('--rw-fs', fsVal);
    }
    const modelHVal = `${m.modelH}px`;
    if (this.stage.style.getPropertyValue('--rw-model-h') !== modelHVal) {
      this.stage.style.setProperty('--rw-model-h', modelHVal);
    }
    const hxVal = `${m.hx}px`;
    if (this.stage.style.getPropertyValue('--rw-hx') !== hxVal) {
      this.stage.style.setProperty('--rw-hx', hxVal);
    }
    const hyVal = `${m.hy}px`;
    if (this.stage.style.getPropertyValue('--rw-hy') !== hyVal) {
      this.stage.style.setProperty('--rw-hy', hyVal);
    }
    const axVal = `${m.axPct.toFixed(2)}%`;
    if (this.style.getPropertyValue('--rw-ax') !== axVal) {
      this.style.setProperty('--rw-ax', axVal);
    }

    this.bodies.forEach((b) => {
      b.w = b.el.offsetWidth || m.modelH * 0.5625;
    });

    if (this.zoomed && this.lbModel) {
      this.sizeLightboxModel(this.lbModel);
    }

    this.updateBodyAccessibility();
    this.renderAll();
    this.kick();
  }

  private setStill(val: boolean): void {
    if (this.still === val) return;
    this.still = val;
    this.classList.toggle('rw--still', val);
  }

  private kick(): void {
    if (this.rafId !== null || !this.visible || document.hidden) return;
    this.lastTs = 0;
    this.rafId = requestAnimationFrame(this.frame);
  }

  private frame = (ts: number): void => {
    this.rafId = null;
    if (!this.visible || document.hidden) return;

    const dt = this.lastTs ? Math.min(0.034, (ts - this.lastTs) / 1000) : 1 / 60;
    this.lastTs = ts;

    let allSettled = true;

    if (this.mode === 'ring') {
      if (this.reducedMotion) {
        this.cur = this.target;
        this.vel = 0;
        allSettled = !this.dragging;
      } else {
        const res = stepSpring(this.cur, this.vel, this.target, FEEL_BALANCED.k, FEEL_BALANCED.c, dt);
        this.cur = res.cur;
        this.vel = res.vel;
        allSettled = res.settled && !this.dragging;
      }
    } else {
      for (let a = 0; a < this.N; a++) {
        const goal = wrap(a - this.target, this.N);
        const s = this.bodies[a].classic;
        if (this.reducedMotion) {
          s.x = goal;
          s.g = goal;
          s.v = 0;
          s.goal = goal;
          s.trip = false;
        } else {
          const settled = stepClassicBody(s, goal, this.N, dt, this.dragging, FEEL_BALANCED);
          if (!settled) allSettled = false;
        }
      }
      if (this.dragging) allSettled = false;
    }

    if (allSettled) {
      this.setStill(true);
      this.renderAll();
    } else {
      this.setStill(false);
      this.renderAll();
      this.rafId = requestAnimationFrame(this.frame);
    }
  };

  private renderAll(): void {
    for (let a = 0; a < this.N; a++) {
      const b = this.bodies[a];
      const pose: Pose =
        this.mode === 'ring'
          ? computeRingPose(a, this.cur, this.N, this.W, this.H, this.fs, this.still, this.isMobile, this.useBlur)
          : computeClassicPose(b.classic, this.W, this.isMobile, this.still, this.useBlur);
      this.put(b, pose);
    }
  }

  private put(b: BodySlot, pose: Pose): void {
    let opacity = pose.opacity;
    if (pose.x + (b.w * pose.scale) / 2 < -4 || pose.x - (b.w * pose.scale) / 2 > this.W + 4) {
      opacity = 0;
    }
    const el = b.el;
    el.style.transform = `translate3d(${pose.x.toFixed(2)}px, ${(-pose.bottom).toFixed(2)}px, 0) translateX(-50%) scale(${pose.scale.toFixed(4)})`;
    el.style.opacity = opacity.toFixed(3);
    el.style.zIndex = String(pose.z);
    el.style.visibility = opacity < 0.01 ? 'hidden' : 'visible';
    el.style.pointerEvents = opacity < 0.5 ? 'none' : 'auto';

    const blurStr = opacity < 0.01 || pose.blur <= 0.05 ? '' : `blur(${pose.blur.toFixed(1)}px)`;
    if (blurStr !== b.lastBlur) {
      b.lastBlur = blurStr;
      el.style.filter = blurStr;
    }
  }

  private updateBodyAccessibility(): void {
    const maxAbs = this.mode === 'ring' ? 2 : 3;
    this.bodies.forEach((b, a) => {
      const k =
        this.mode === 'ring'
          ? ringRank(a, this.target, this.N)
          : classicRank(a, this.target, this.N);
      const reachable = k !== 0 && Math.abs(k) <= maxAbs;
      if (reachable) {
        b.el.removeAttribute('aria-hidden');
        if (b.hit) {
          b.hit.tabIndex = 0;
          b.hit.removeAttribute('aria-hidden');
        }
      } else {
        b.el.setAttribute('aria-hidden', 'true');
        if (b.hit) {
          b.hit.tabIndex = -1;
          b.hit.setAttribute('aria-hidden', 'true');
        }
      }
    });
  }

  private setIndex(i: number, silent = false): void {
    const nextIdx = wrap(i, this.n);
    const prevIdx = this.index;
    this.index = nextIdx;
    this.updateBodyAccessibility();

    if (!silent) {
      this.closeLightbox();
      this.closeSheet();
    }

    this.style.setProperty('--rw-progress', ((nextIdx + 1) / this.n).toFixed(3));

    this.heroes.forEach((hero, idx) => {
      hero.classList.remove('was');
      if (idx === nextIdx) {
        hero.classList.add('is-on');
        hero.removeAttribute('aria-hidden');
        const zoom = hero.querySelector<HTMLButtonElement>('[data-rw-zoom]');
        if (zoom) zoom.tabIndex = 0;
      } else {
        if (idx === prevIdx && !silent) hero.classList.add('was');
        hero.classList.remove('is-on');
        hero.setAttribute('aria-hidden', 'true');
        const zoom = hero.querySelector<HTMLButtonElement>('[data-rw-zoom]');
        if (zoom) zoom.tabIndex = -1;
      }
    });

    this.ticks.forEach((tick, idx) => {
      tick.setAttribute('aria-current', idx === nextIdx ? 'true' : 'false');
      tick.classList.toggle('is-past', idx < nextIdx);
    });

    const activePanel = this.panels[nextIdx];
    this.panels.forEach((panel, idx) => {
      panel.hidden = idx !== nextIdx;
      if (!silent) panel.classList.remove('is-in');
    });

    if (activePanel) {
      if (!silent) {
        void activePanel.offsetWidth;
        activePanel.classList.add('is-in');
      }
      const tpl = activePanel.querySelector<HTMLTemplateElement>('template[data-rw-pieces-text]');
      const labelText = tpl?.content.textContent?.trim() || '';
      if (this.piecesEl) {
        this.piecesEl.textContent = labelText;
        if (!silent) {
          this.piecesEl.classList.remove('is-swap');
          void this.piecesEl.offsetWidth;
          this.piecesEl.classList.add('is-swap');
        }
      }
    }

    this.clearHot();

    if (!silent) {
      if (!this.reducedMotion) {
        this.stage.classList.remove('is-sweep');
        void this.stage.offsetWidth;
        this.stage.classList.add('is-sweep');
      }
      const heroLabel = this.heroes[nextIdx]?.dataset.label || `Look ${nextIdx + 1}`;
      if (this.liveEl) this.liveEl.textContent = heroLabel;
    }

    this.restartAutoTimer();
    this.kick();
  }

  private moveTo(T: number): void {
    this.target = T;
    this.setStill(false);
    this.setIndex(wrap(Math.round(T), this.n), false);
    this.kick();
  }

  private next(): void {
    this.moveTo(Math.round(this.target) + 1);
  }

  private prev(): void {
    this.moveTo(Math.round(this.target) - 1);
  }

  private go(i: number): void {
    const d = shortestDelta(this.index, i, this.n);
    if (d === 0) return;
    this.moveTo(Math.round(this.target) + d);
  }

  private play(state: boolean): void {
    this.playing = state && !this.reducedMotion;
    this.classList.toggle('is-playing', this.playing);
    this.autoBtn?.setAttribute('aria-pressed', this.playing ? 'true' : 'false');
    if (this.playing) {
      this.restartAutoTimer();
    } else {
      if (this.autoTimer !== null) {
        clearTimeout(this.autoTimer);
        this.autoTimer = null;
      }
      this.ticks.forEach((t) => t.classList.remove('is-run'));
    }
  }

  private restartAutoTimer(): void {
    if (this.autoTimer !== null) {
      clearTimeout(this.autoTimer);
      this.autoTimer = null;
    }
    this.ticks.forEach((t) => t.classList.remove('is-run'));
    if (!this.playing) return;
    const activeTick = this.ticks[this.index];
    if (activeTick) {
      void activeTick.offsetWidth;
      activeTick.classList.add('is-run');
    }
    this.autoTimer = window.setTimeout(() => {
      if (
        this.playing &&
        this.visible &&
        !this.dragging &&
        !document.hidden &&
        !this.panelHover &&
        !this.zoomed &&
        !this.engaged
      ) {
        this.next();
      } else {
        this.restartAutoTimer();
      }
    }, this.speed);
  }

  private engage(): void {
    if (this.engaged) return;
    this.engaged = true;
    this.play(false);
  }

  private clearHot(): void {
    this.querySelectorAll('.is-hot').forEach((el) => el.classList.remove('is-hot'));
  }

  private hot(n: number, scroll = false): void {
    this.clearHot();
    const pinScope = this.zoomed && this.lbModel ? this.lbModel : this.heroes[this.index];
    pinScope?.querySelector(`[data-rw-pin="${n}"]`)?.classList.add('is-hot');
    const card = this.panels[this.index]?.querySelector<HTMLElement>(`[data-rw-card="${n}"]`);
    if (card) {
      card.classList.add('is-hot');
      if (scroll) this.revealCard(card);
    }
  }

  private revealCard(card: HTMLElement): void {
    const list = card.closest<HTMLElement>('.rw__items');
    const behavior: ScrollBehavior = this.reducedMotion ? 'auto' : 'smooth';
    if (list && list.scrollWidth > list.clientWidth + 2) {
      const left = card.getBoundingClientRect().left - list.getBoundingClientRect().left + list.scrollLeft - 20;
      list.scrollTo({ left, behavior });
    } else if (list && list.scrollHeight > list.clientHeight + 2) {
      list.scrollTo({ top: card.offsetTop - list.offsetTop - 12, behavior });
    } else {
      const r = card.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight - 140) {
        window.scrollBy({ top: r.top - 0.3 * window.innerHeight, behavior });
      }
    }
  }

  // ---------- Pointer / Wheel / Keyboard ----------
  private onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.dragPointerId = e.pointerId;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.dragStartTarget = this.target;
    this.dragAbandoned = false;
    this.dragSamples = [{ x: e.clientX, time: performance.now() }];
  };

  private onPointerMove = (e: PointerEvent): void => {
    // Custom cursor tracking
    if (this.finePointer && this.cursorEl && e.pointerType === 'mouse') {
      const r = this.stage.getBoundingClientRect();
      this.ctx = e.clientX - r.left;
      this.cty = e.clientY - r.top;
      if (!this.cursorOn) {
        this.cx = this.ctx;
        this.cy = this.cty;
        this.cursorEl.style.transform = `translate3d(${this.cx}px, ${this.cy}px, 0)`;
        this.cursorEl.classList.add('is-on');
        this.cursorOn = true;
      }
      const targetEl = e.target as HTMLElement | null;
      const isZoom = !this.dragging && !!targetEl?.closest('[data-rw-zoom]');
      const isLink =
        !this.dragging &&
        (!!targetEl?.closest('[data-rw-pin]') || !!targetEl?.closest('[data-rw-go]'));
      this.cursorEl.classList.toggle('is-view', isZoom && !isLink);
      this.cursorEl.classList.toggle('is-link', isLink);
      if (this.cursorRaf === null) {
        this.cursorRaf = requestAnimationFrame(this.stepCursor);
      }
    }

    if (this.dragPointerId !== e.pointerId || this.dragAbandoned) return;
    if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
      this.finishDrag(e);
      return;
    }

    const dx = e.clientX - this.dragStartX;
    const dy = e.clientY - this.dragStartY;

    if (!this.dragging) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        this.dragAbandoned = true;
        this.dragPointerId = null;
        return;
      }
      if (Math.abs(dx) > 8 && Math.abs(dx) > 1.2 * Math.abs(dy)) {
        this.dragging = true;
        this.classList.add('is-dragging');
        this.setStill(false);
        try {
          this.stage.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors
        }
      } else {
        return;
      }
    }

    this.dragSamples.push({ x: e.clientX, time: performance.now() });
    if (this.dragSamples.length > 6) this.dragSamples.shift();

    this.target = this.dragStartTarget - dx / this.unit;
    this.kick();
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.dragPointerId !== e.pointerId) return;
    this.finishDrag(e);
  };

  private finishDrag(e: PointerEvent): void {
    const wasDragging = this.dragging;
    const dx = e.clientX - this.dragStartX;
    const from = Math.round(this.dragStartTarget);
    this.dragPointerId = null;
    this.dragging = false;
    this.dragAbandoned = false;
    this.classList.remove('is-dragging');

    if (!wasDragging) return;

    try {
      this.stage.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    const first = this.dragSamples[0];
    const last = this.dragSamples[this.dragSamples.length - 1];
    const dt = last && first ? last.time - first.time : 0;
    const vx = dt > 0 ? (last.x - first.x) / dt : 0;
    const sign = -1;

    if (this.isMobile) {
      if (Math.abs(dx) > 30 || Math.abs(vx) > 0.3) {
        this.moveTo(from + sign * (dx > 0 ? 1 : -1));
      } else {
        this.moveTo(from);
      }
    } else {
      let idx = Math.round(this.target + (sign * vx * 160) / this.unit);
      if (idx === from && Math.abs(vx) > 0.3) {
        idx = from + (vx < 0 ? 1 : -1);
      }
      idx = clamp(idx, from - 2, from + 2);
      this.moveTo(idx);
    }

    this.suppressClickUntil = performance.now() + 60;
  }

  private onSuppressClick = (e: MouseEvent): void => {
    if (performance.now() < this.suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  private onStageLeave = (): void => {
    if (this.cursorEl) {
      this.cursorEl.classList.remove('is-on', 'is-link', 'is-view');
    }
    this.cursorOn = false;
  };

  private stepCursor = (): void => {
    this.cursorRaf = null;
    if (!this.cursorEl || !this.cursorOn) return;
    const factor = this.reducedMotion ? 1 : 0.18;
    this.cx += (this.ctx - this.cx) * factor;
    this.cy += (this.cty - this.cy) * factor;
    this.cursorEl.style.transform = `translate3d(${this.cx.toFixed(2)}px, ${this.cy.toFixed(2)}px, 0)`;
    if (Math.hypot(this.ctx - this.cx, this.cty - this.cy) >= 0.2) {
      this.cursorRaf = requestAnimationFrame(this.stepCursor);
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    const now = performance.now();
    if (now < this.wheelLockUntil) return;
    this.wheelAcc += e.deltaX;
    if (Math.abs(this.wheelAcc) > 45) {
      if (this.wheelAcc > 0) this.next();
      else this.prev();
      this.wheelAcc = 0;
      this.wheelLockUntil = now + 520;
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      if (this.openSheetPicker) {
        this.closeSheet(true);
        return;
      }
      if (this.zoomed) {
        this.closeLightbox(true);
      }
      return;
    }
    if (e.target === this.stage || this.stage.contains(e.target as Node)) {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.prev();
      }
    }
  };

  private onPanelEnter = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') this.panelHover = true;
  };

  private onPanelLeave = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') {
      this.panelHover = false;
      if (this.playing) this.restartAutoTimer();
    }
  };

  private onPanelOver = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return;
    const card = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-rw-card]');
    if (card?.dataset.rwCard) {
      this.hot(Number(card.dataset.rwCard), false);
    }
  };

  private onPanelOut = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return;
    const card = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-rw-card]');
    if (card && !card.contains(e.relatedTarget as Node | null)) {
      this.clearHot();
    }
  };

  private onPanelEngage = (e: MouseEvent): void => {
    if ((e.target as HTMLElement | null)?.closest('button, a, input, select, label')) {
      this.engage();
    }
  };

  private onChange = (e: Event): void => {
    const target = e.target as HTMLElement | null;
    if (!target?.matches('input[data-rw-option]')) return;
    this.engage();
    const card =
      target.closest<HTMLElement>('[data-rw-card]') ||
      (this.openSheetPicker && this.openSheetPicker.contains(target) ? this.openSheetCard : null);
    if (card) {
      this.syncPickerState(card, true);
    }
  };

  // ---------- Delegated Click Router ----------
  private onClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    this.routeClick(target);
  };

  private routeClick(target: HTMLElement): void {
    // 1. pick-close
    if (target.closest('[data-rw-pick-close]')) {
      this.closeSheet(true);
      return;
    }
    // 2. popup close button
    if (target.closest('[data-rw-zoom-close]')) {
      this.closeLightbox(true);
      return;
    }
    // 3. popup backdrop or stage beside model
    if (
      this.zoomed &&
      (target === this.lbStage || target === this.lbEl) &&
      !target.closest('.rw__lb-model')
    ) {
      this.closeLightbox(true);
      return;
    }
    // 4. [data-rw-zoom] opens popup
    const zoomBtn = target.closest<HTMLElement>('[data-rw-zoom]');
    if (zoomBtn) {
      this.openLightbox(zoomBtn);
      return;
    }
    // 5. next
    if (target.closest('[data-rw-next]')) {
      this.next();
      return;
    }
    // 6. prev
    if (target.closest('[data-rw-prev]')) {
      this.prev();
      return;
    }
    // 7. tick
    const tick = target.closest<HTMLElement>('[data-rw-tick]');
    if (tick && tick.dataset.rwTick !== undefined) {
      this.go(Number(tick.dataset.rwTick));
      return;
    }
    // 8. autoplay toggle
    if (target.closest('[data-rw-auto]')) {
      if (!this.playing) this.engaged = false;
      this.play(!this.playing);
      return;
    }
    // 9. pin
    const pin = target.closest<HTMLElement>('[data-rw-pin]');
    if (pin && pin.dataset.rwPin) {
      this.engage();
      this.hot(Number(pin.dataset.rwPin), true);
      return;
    }
    // 10. queue body hit area
    const hit = target.closest<HTMLElement>('[data-rw-go]');
    if (hit) {
      const modelEl = hit.closest<HTMLElement>('[data-rw-model]');
      const a = modelEl ? this.bodies.findIndex((b) => b.el === modelEl) : -1;
      if (a >= 0) {
        const k =
          this.mode === 'ring'
            ? ringRank(a, this.target, this.N)
            : classicRank(a, this.target, this.N);
        if (k === 0) {
          this.openLightbox(hit);
        } else if (Math.abs(k) < 6) {
          this.moveTo(Math.round(this.target) + k);
        }
      }
      return;
    }
    // 11. size confirm
    const confirmBtn = target.closest<HTMLButtonElement>('[data-rw-confirm]');
    if (confirmBtn) {
      const picker = confirmBtn.closest<HTMLElement>('[data-rw-picker]');
      const card =
        confirmBtn.closest<HTMLElement>('[data-rw-card]') ||
        (picker === this.openSheetPicker ? this.openSheetCard : null);
      if (card) {
        card.dataset.touched = '1';
        void this.addSingleCard(card);
      }
      return;
    }
    // 12. plus button
    const addBtn = target.closest<HTMLButtonElement>('[data-rw-add]');
    if (addBtn) {
      const card = addBtn.closest<HTMLElement>('[data-rw-card]');
      if (card && !card.classList.contains('is-added')) {
        this.togglePicker(card, addBtn);
      }
      return;
    }
    // 13. add full look
    const ctaBtn = target.closest<HTMLButtonElement>('[data-rw-all]');
    if (ctaBtn) {
      const panel = ctaBtn.closest<HTMLElement>('[data-rw-panel]');
      if (panel) {
        void this.addFullLook(panel, ctaBtn);
      }
    }
  }

  // ---------- Lightbox Popup ----------
  private openLightbox(trigger?: HTMLElement): void {
    const hero = this.heroes[this.index];
    if (!hero || this.zoomed) return;
    this.engage();
    this.clearHot();
    this.lbOpenBtn = trigger || this.stage;

    if (this.lbClearTimer !== null) {
      clearTimeout(this.lbClearTimer);
      this.lbClearTimer = null;
    }

    const srcFig = hero.querySelector<HTMLElement>('.rw__figure');
    const srcShadow = hero.querySelector<HTMLElement>('.rw__shadow');
    if (!srcFig) return;

    const aRect = srcFig.getBoundingClientRect();

    this.lbStage.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'rw__lb-model';
    if (srcShadow) wrapper.appendChild(srcShadow.cloneNode(true));
    const figClone = srcFig.cloneNode(true) as HTMLElement;
    figClone.querySelector('[data-rw-zoom]')?.remove();
    figClone.querySelectorAll<HTMLButtonElement>('[data-rw-pin]').forEach((p) => {
      p.tabIndex = 0;
    });
    figClone.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
      img.loading = 'eager';
      img.classList.add('is-decoded');
      this.decodeImg(img);
    });

    const foot = hero.style.getPropertyValue('--rw-foot');
    if (foot) figClone.style.setProperty('--rw-foot', foot);

    wrapper.appendChild(figClone);
    this.lbStage.appendChild(wrapper);
    this.lbModel = wrapper;
    this.sizeLightboxModel(wrapper);

    const word = this.lbEl.dataset.word || 'Look';
    this.lbKicker.textContent = `${word} ${String(this.index + 1).padStart(2, '0')}`;
    this.lbName.textContent = hero.dataset.name || '';

    this.zoomed = true;
    this.classList.add('rw--zoom');
    this.lbEl.setAttribute('aria-hidden', 'false');

    if (!this.reducedMotion && aRect.height > 0) {
      const bRect = figClone.getBoundingClientRect();
      if (bRect.height > 0) {
        const dx = aRect.left - bRect.left;
        const dy = aRect.bottom - bRect.bottom;
        const s = aRect.height / bRect.height;
        wrapper.style.transition = 'none';
        wrapper.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${s})`;
        void wrapper.offsetWidth;
        wrapper.style.transition = '';
        wrapper.style.transform = '';
      }
    }

    this.lbClose?.focus({ preventScroll: true });
  }

  private sizeLightboxModel(wrapper: HTMLElement): void {
    const r = this.lbStage.getBoundingClientRect();
    const h = Math.max(160, Math.min(r.height, r.width / 0.5625));
    wrapper.style.setProperty('--rw-model-h', `${Math.round(h)}px`);
    const sizesVal = `${Math.round(h * 0.5625)}px`;
    wrapper.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
      img.sizes = sizesVal;
    });
  }

  private closeLightbox(returnFocus = false): void {
    if (!this.zoomed) return;
    this.zoomed = false;

    const wrapper = this.lbModel;
    const hero = this.heroes[this.index];
    const srcFig = hero?.querySelector<HTMLElement>('.rw__figure');
    const figClone = wrapper?.querySelector<HTMLElement>('.rw__figure');

    if (!this.reducedMotion && wrapper && srcFig && figClone) {
      const aRect = srcFig.getBoundingClientRect();
      const bRect = figClone.getBoundingClientRect();
      if (aRect.height > 0 && bRect.height > 0) {
        const dx = aRect.left - bRect.left;
        const dy = aRect.bottom - bRect.bottom;
        const s = aRect.height / bRect.height;
        wrapper.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${s})`;
      }
    }

    this.classList.remove('rw--zoom');
    this.lbEl.setAttribute('aria-hidden', 'true');

    if (returnFocus && this.lbEl.contains(document.activeElement)) {
      (this.lbOpenBtn || this.stage).focus({ preventScroll: true });
    }

    this.lbClearTimer = window.setTimeout(() => {
      this.lbStage.innerHTML = '';
      this.lbModel = null;
      this.lbClearTimer = null;
    }, this.reducedMotion ? 0 : 950);
  }

  // ---------- Pickers & Mobile Bottom Sheet ----------
  private togglePicker(card: HTMLElement, btn: HTMLButtonElement): void {
    const picker =
      card.querySelector<HTMLElement>('[data-rw-picker]') ||
      (card === this.openSheetCard ? this.openSheetPicker : null);
    if (!picker) return;

    const isOpen = card.classList.contains('is-picking');
    if (isOpen) {
      this.closePicker(card, btn);
    } else {
      this.openPicker(card, btn);
    }
  }

  private openPicker(card: HTMLElement, btn: HTMLButtonElement): void {
    if (this.isMobile) {
      this.openSheet(card, btn);
      return;
    }
    const picker = card.querySelector<HTMLElement>('[data-rw-picker]');
    if (!picker) return;
    picker.hidden = false;
    card.classList.add('is-picking');
    btn.setAttribute('aria-expanded', 'true');
    const checked = picker.querySelector<HTMLInputElement>('input[type="radio"]:checked');
    checked?.focus({ preventScroll: true });
    this.revealCard(card);
  }

  private closePicker(card: HTMLElement, btn: HTMLButtonElement): void {
    if (this.isMobile && card === this.openSheetCard) {
      this.closeSheet(false);
      return;
    }
    const picker = card.querySelector<HTMLElement>('[data-rw-picker]');
    if (picker) picker.hidden = true;
    card.classList.remove('is-picking');
    btn.setAttribute('aria-expanded', 'false');
  }

  private ensureSheetHost(): HTMLDivElement {
    if (this.sheetHost) return this.sheetHost;
    const host = document.createElement('div');
    host.className = 'rw-sheet-host';

    const scrim = document.createElement('button');
    scrim.type = 'button';
    scrim.className = 'rw__pick-scrim';
    scrim.setAttribute('data-rw-pick-close', '');
    scrim.tabIndex = -1;
    scrim.setAttribute('aria-hidden', 'true');
    host.appendChild(scrim);

    host.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (target) this.routeClick(target);
    });
    host.addEventListener('change', (e) => {
      this.onChange(e);
    });
    host.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeSheet(true);
      }
    });

    document.body.appendChild(host);
    this.sheetHost = host;
    return host;
  }

  private openSheet(card: HTMLElement, btn: HTMLButtonElement): void {
    if (this.openSheetCard && this.openSheetCard !== card) {
      this.closeSheet(false);
    }
    const picker = card.querySelector<HTMLElement>('[data-rw-picker]');
    if (!picker) return;

    const host = this.ensureSheetHost();
    const cs = getComputedStyle(this);
    SHEET_TOKENS.forEach((tok) => {
      host.style.setProperty(tok, cs.getPropertyValue(tok));
    });
    host.style.fontFamily = cs.fontFamily;
    host.style.color = cs.color;

    picker.hidden = false;
    host.appendChild(picker);
    requestAnimationFrame(() => host.classList.add('is-open'));

    this.openSheetPicker = picker;
    this.openSheetCard = card;
    this.openSheetReturnBtn = btn;
    card.classList.add('is-picking');
    btn.setAttribute('aria-expanded', 'true');
    this.classList.add('rw--picking');

    const checked = picker.querySelector<HTMLInputElement>('input[type="radio"]:checked');
    checked?.focus({ preventScroll: true });
  }

  private closeSheet(returnFocus = false): void {
    const picker = this.openSheetPicker;
    const card = this.openSheetCard;
    const btn = this.openSheetReturnBtn;
    if (!picker || !card) return;

    picker.hidden = true;
    card.appendChild(picker);
    card.classList.remove('is-picking');
    btn?.setAttribute('aria-expanded', 'false');

    this.sheetHost?.classList.remove('is-open');
    this.classList.remove('rw--picking');

    this.openSheetPicker = null;
    this.openSheetCard = null;
    this.openSheetReturnBtn = null;

    if (returnFocus) btn?.focus({ preventScroll: true });
  }

  private dockAllSheets(): void {
    if (this.openSheetPicker && this.openSheetCard) {
      this.closeSheet(false);
    }
  }

  // ---------- Add Single & Full Look ----------
  private async addSingleCard(card: HTMLElement): Promise<void> {
    if (!globalBag || card.classList.contains('is-added') || card.classList.contains('is-loading')) {
      return;
    }
    const panel = card.closest<HTMLElement>('[data-rw-panel]') || this.panels[this.index];
    const msgEl = panel?.querySelector<HTMLElement>('[data-rw-msg]');
    if (msgEl) msgEl.textContent = '';

    const variantId = Number(card.dataset.selected);
    if (!Number.isSafeInteger(variantId)) {
      if (msgEl) msgEl.textContent = this.msgError;
      return;
    }

    card.classList.add('is-loading');
    try {
      await globalBag.add([{ id: variantId, quantity: 1 }]);
      this.markCardAdded(card);
      if (panel) this.checkPanelComplete(panel);
    } catch (err) {
      card.classList.remove('is-loading');
      if (msgEl) {
        msgEl.textContent = err instanceof Error ? err.message : this.msgError;
      }
    }
  }

  private async addFullLook(panel: HTMLElement, cta: HTMLButtonElement): Promise<void> {
    if (!globalBag || panel.classList.contains('is-complete') || cta.classList.contains('is-loading')) {
      return;
    }
    const msgEl = panel.querySelector<HTMLElement>('[data-rw-msg]');
    if (msgEl) msgEl.textContent = '';

    const cards = Array.from(panel.querySelectorAll<HTMLElement>('[data-rw-card]')).filter(
      (c) => !c.classList.contains('is-added'),
    );
    const ready: Array<{ card: HTMLElement; id: number }> = [];
    const pending: HTMLElement[] = [];

    for (const card of cards) {
      const selected = Number(card.dataset.selected);
      if (card.dataset.touched === '1' && Number.isSafeInteger(selected)) {
        ready.push({ card, id: selected });
      } else {
        pending.push(card);
      }
    }

    if (ready.length > 0) {
      cta.classList.add('is-loading');
      ready.forEach((r) => r.card.classList.add('is-loading'));
      try {
        await globalBag.add(ready.map((r) => ({ id: r.id, quantity: 1 })));
        ready.forEach((r) => this.markCardAdded(r.card));
      } catch (err) {
        ready.forEach((r) => r.card.classList.remove('is-loading'));
        if (msgEl) msgEl.textContent = err instanceof Error ? err.message : this.msgError;
      } finally {
        cta.classList.remove('is-loading');
      }
    }

    if (pending.length > 0) {
      if (this.isMobile) {
        const firstBtn = pending[0].querySelector<HTMLButtonElement>('[data-rw-add]');
        if (firstBtn) this.openSheet(pending[0], firstBtn);
      } else {
        pending.forEach((card) => {
          const btn = card.querySelector<HTMLButtonElement>('[data-rw-add]');
          if (btn && !card.classList.contains('is-picking')) {
            this.openPicker(card, btn);
          }
        });
      }
      this.revealCard(pending[0]);
      if (msgEl) {
        const names = pending.map((c) => c.dataset.title || '').filter(Boolean).join(', ');
        msgEl.textContent = this.msgChoose.replace('[items]', names);
      }
    }

    this.checkPanelComplete(panel);
  }

  private markCardAdded(card: HTMLElement): void {
    const addBtn = card.querySelector<HTMLButtonElement>('[data-rw-add]');
    if (card === this.openSheetCard) {
      this.closeSheet(false);
    } else {
      const picker = card.querySelector<HTMLElement>('[data-rw-picker]');
      if (picker) picker.hidden = true;
    }
    card.classList.remove('is-loading', 'is-picking');
    card.classList.add('is-added');
    if (addBtn) {
      addBtn.setAttribute('aria-label', addBtn.dataset.addedLabel || 'Added to bag');
      addBtn.removeAttribute('aria-expanded');
    }
    if (this.isMobile && !this.reducedMotion && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(12);
      } catch {
        // Ignore vibrate failures
      }
    }
  }

  private checkPanelComplete(panel: HTMLElement): void {
    const cards = Array.from(panel.querySelectorAll<HTMLElement>('[data-rw-card]'));
    if (cards.length >= 2 && cards.every((c) => c.classList.contains('is-added'))) {
      panel.classList.add('is-complete');
      const msgEl = panel.querySelector<HTMLElement>('[data-rw-msg]');
      if (msgEl) msgEl.textContent = '';
    }
  }
}

export function defineRunwayElement(): void {
  if (!customElements.get('runway-section')) {
    customElements.define('runway-section', RunwaySection);
  }
}
