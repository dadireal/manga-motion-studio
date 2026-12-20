/**
 * Manga Cinema Renderer v4 — In-Panel 2.5D Depth Parallax + Continuous Scroll-Scrub + Sakuga 4-Beat Motion Engine
 * Inspired by installed skills: sakuga-motion-craft + paper-cut-motion
 *
 * Key capabilities:
 * - True 3-Plane In-Panel 2.5D Z-Order Compositing (when `enableInPanelDepth === true`):
 *     bgCanvas (0.88x parallax, healed/brightened)
 *     -> mid-layer atmospheric snow / sunflare / floodlights / steam
 *     -> fgCanvas (1.18x parallax + subtle organic breathing scale + soft depth shadow)
 *     -> foreground bokeh snow & 100% razor-sharp unshifted speech bubbles!
 * - Multi-Plane Page-Level 2.5D Pop-Out Elevation & Shonen Jump Spoiler-Shield Assembly
 * - Continuous Scroll-Scrub Transition Support (`nextPanel`, `nextImg`, `transitionBlend` in 0..1):
 *     - Same-page cubic camera glide + clean cross-elevation highlight handoff
 *     - Cross-page tactile RTL horizontal page-turn slide driven continuously by `transitionBlend`
 * - Responsive Portrait / Mobile (9:16 & 4:5) HUD, Kinetic SFX, Caption, and Bubble Zoom Loupe sizing
 */

import { AMBIENCE_META } from './panelDetector.js';

export const ASPECT_RESOLUTIONS = {
  '16:9': { w: 1280, h: 720 },
  '9:16': { w: 720, h: 1280 },
  '4:5': { w: 864, h: 1080 },
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutQuint(t) {
  return 1 - Math.pow(1 - t, 5);
}

function easeInOutSine(t) {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

// Analytical underdamped spring response (0 -> 1 with crisp sakuga overshoot & settle)
function springOvershoot(tSec, omega = 13.5, zeta = 0.56) {
  if (tSec <= 0) return 0;
  if (tSec > 1.4) return 1;
  const wd = omega * Math.sqrt(Math.max(0.01, 1 - zeta * zeta));
  const env = Math.exp(-zeta * omega * tSec);
  return 1 - env * (Math.cos(wd * tSec) + (zeta * omega / wd) * Math.sin(wd * tSec));
}

function truncateCanvasText(ctx, text, maxWidth) {
  if (!text || maxWidth <= 12) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(text.slice(0, mid) + ellipsis).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? text.slice(0, lo).trimEnd() + ellipsis : ellipsis;
}

export class MangaCinemaRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.aspect = '16:9';
    this.viewMode = 'spotlight'; // 'spotlight' (default) | 'assembly' | 'card'
    this.showVfx = true;
    this.showHud = true;
    this.showSfxText = true;
    this.showRecordingWatermark = false;
    this.bubbleZoomIdx = -1; // -1 = off, 0..N = magnified Arabic bubble loupe

    // Pre-baked 128x128 organic paper grain tile (stepped at 12fps per paper-cut-motion skill)
    this._grainCanvas = document.createElement('canvas');
    this._grainCanvas.width = 128;
    this._grainCanvas.height = 128;
    const gctx = this._grainCanvas.getContext('2d');
    const gImg = gctx.createImageData(128, 128);
    for (let i = 0; i < gImg.data.length; i += 4) {
      const v = Math.random() > 0.5 ? 255 : 0;
      gImg.data[i] = v;
      gImg.data[i + 1] = v;
      gImg.data[i + 2] = v;
      gImg.data[i + 3] = Math.floor(Math.random() * 28);
    }
    gctx.putImageData(gImg, 0, 0);

    // 3-layer realistic bokeh snow (layer 0 = distant, 1 = mid, 2 = foreground bokeh)
    this.snowflakes = Array.from({ length: 88 }, (_, i) => {
      const layer = i < 18 ? 2 : i < 46 ? 1 : 0;
      return {
        x: Math.random(),
        y: Math.random(),
        r: layer === 2 ? 4.5 + Math.random() * 5.5 : layer === 1 ? 1.8 + Math.random() * 2.5 : 0.9 + Math.random() * 1.2,
        vx: layer === 2 ? -0.055 : layer === 1 ? -0.032 : -0.016,
        vy: layer === 2 ? 0.14 + Math.random() * 0.08 : layer === 1 ? 0.075 + Math.random() * 0.045 : 0.04 + Math.random() * 0.025,
        swayAmp: layer === 2 ? 0.03 : 0.015,
        swayFreq: 0.7 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2,
        alpha: layer === 2 ? 0.45 + Math.random() * 0.25 : layer === 1 ? 0.45 + Math.random() * 0.35 : 0.25 + Math.random() * 0.25,
        layer,
      };
    });

    // Floating warm dust / stadium sparks
    this.motes = Array.from({ length: 36 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.2 + Math.random() * 2.6,
      vx: (Math.random() - 0.5) * 0.02,
      vy: -0.015 - Math.random() * 0.028,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.25 + Math.random() * 0.5,
    }));

    // Soft steam wisps for hot tea/coffee scenes
    this.steamPuffs = Array.from({ length: 14 }, (_, i) => ({
      offsetX: (Math.random() - 0.5) * 0.22,
      phase: (i / 14) * Math.PI * 2,
      speed: 0.22 + Math.random() * 0.14,
      size: 42 + Math.random() * 54,
    }));

    // Speed lines & impact burst rays
    this.speedLineSeeds = Array.from({ length: 44 }, (_, i) => ({
      angle: (i / 44) * Math.PI * 2 + (Math.random() - 0.5) * 0.07,
      inner: 0.58 + Math.random() * 0.18,
      width: 1.3 + Math.random() * 3.0,
      speed: 7 + Math.random() * 9,
    }));

    // Smoothly blended atmosphere & color-grade intensities
    this.atmoLevels = {
      snow: 0,
      sunflare: 0,
      floodlights: 0,
      speedLines: 0,
      tensionFocus: 0,
      steam: 0,
    };

    this._blurCacheImg = null;
    this._blurCanvas = document.createElement('canvas');
    this._blurCanvas.width = 256;
    this._blurCanvas.height = 256;

    this._nextBlurCacheImg = null;
    this._nextBlurCanvas = document.createElement('canvas');
    this._nextBlurCanvas.width = 256;
    this._nextBlurCanvas.height = 256;

    // Interactive subtle pointer parallax (-1..1) & mobile 2-finger pinch-zoom
    this.pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
    this.userZoom = { scale: 1, x: 0, y: 0 };

    // Previous camera & page state for smooth glides and physical page turns
    this.prevCam = null;
    this.prevImg = null;
    this.lastPageIndex = -1;

    this.setAspect('16:9');
  }

  setPointerNormalized(nx, ny) {
    this.pointer.targetX = clamp(nx, -1, 1);
    this.pointer.targetY = clamp(ny, -1, 1);
  }

  setUserZoom(scale, x = 0, y = 0) {
    const s = clamp(Number(scale) || 1, 1, 3.0);
    if (s <= 1.02) {
      this.userZoom = { scale: 1, x: 0, y: 0 };
      return;
    }
    const maxPanX = this.canvas.width * (s - 1) * 0.48;
    const maxPanY = this.canvas.height * (s - 1) * 0.48;
    this.userZoom = {
      scale: s,
      x: clamp(x, -maxPanX, maxPanX),
      y: clamp(y, -maxPanY, maxPanY),
    };
  }

  resetUserZoom() {
    this.userZoom = { scale: 1, x: 0, y: 0 };
  }

  setAspect(aspect) {
    const res = ASPECT_RESOLUTIONS[aspect] || ASPECT_RESOLUTIONS['16:9'];
    this.aspect = aspect;
    this.canvas.width = res.w;
    this.canvas.height = res.h;
  }

  setViewMode(mode) {
    this.viewMode = ['assembly', 'spotlight', 'card'].includes(mode) ? mode : 'spotlight';
  }

  setInPanelDepth(enabled) {
    this.enableInPanelDepth = Boolean(enabled);
  }

  setBubbleZoomIndex(idx) {
    this.bubbleZoomIdx = typeof idx === 'number' ? idx : -1;
  }

  resetAtmospheres() {
    for (const key of Object.keys(this.atmoLevels)) {
      this.atmoLevels[key] = 0;
    }
  }

  _updateBlurCache(img) {
    if (this._blurCacheImg === img || !img) return;
    this._blurCacheImg = img;
    const bctx = this._blurCanvas.getContext('2d');
    bctx.clearRect(0, 0, 256, 256);
    bctx.filter = 'blur(16px) brightness(0.38) contrast(1.15)';
    bctx.drawImage(img, -16, -16, 288, 288);
    bctx.filter = 'none';
  }

  _updateNextBlurCache(img) {
    if (this._nextBlurCacheImg === img || !img) return;
    this._nextBlurCacheImg = img;
    const bctx = this._nextBlurCanvas.getContext('2d');
    bctx.clearRect(0, 0, 256, 256);
    bctx.filter = 'blur(16px) brightness(0.38) contrast(1.15)';
    bctx.drawImage(img, -16, -16, 288, 288);
    bctx.filter = 'none';
  }

  computePanelCamera(img, panel, progress, elapsedSec, isScrollMode = false, allowDynamicPan = true) {
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const iw = img.naturalWidth || img.width || 800;
    const ih = img.naturalHeight || img.height || 1200;

    const r = panel.rect;
    const pw = Math.max(20, r.w * iw);
    const ph = Math.max(20, r.h * ih);
    const cx = (r.x + r.w * 0.5) * iw;
    const cy = (r.y + r.h * 0.5) * ih;

    // Fit FULL panel artwork + character + dialogue cleanly inside viewport without clipping edges!
    const isPortrait = ch > cw;
    const padFactor = this.viewMode === 'spotlight' ? (isPortrait ? 0.95 : 0.89) : (isPortrait ? 0.95 : 0.91);
    const fitW = (cw * padFactor) / pw;
    const fitH = (ch * padFactor) / ph;
    let baseScale = Math.min(fitW, fitH);
    let tallScrollSpan = 0;
    let widePanSpan = 0;

    // Only apply dynamic vertical/horizontal pan sweeps when actively playing/scrolling!
    // In interactive / paused mode (allowDynamicPan === false), ALWAYS fit 100% of panel width & height
    // so both right and left Arabic speech bubbles remain completely visible without edge cutoff.
    if (allowDynamicPan) {
      // Tall full-body character / webtoon panel: keep full width crisp & glide smoothly top -> bottom!
      const minReadableScale = fitW * (isPortrait ? 0.92 : 0.80);
      if (baseScale < minReadableScale && ph > pw * 1.48) {
        baseScale = minReadableScale;
        const visibleImgH = (ch * 0.96) / baseScale;
        tallScrollSpan = Math.max(0, ph - visibleImgH);
      } else if (isPortrait && pw > ph * 2.15) {
        // Truly ultra-wide panoramic spread on portrait phone: gentle RTL sweep (never crop normal dialogue rows!)
        const boostScale = Math.min(fitH * 0.88, fitW * 1.28);
        if (boostScale > baseScale * 1.1) {
          baseScale = boostScale;
          const visibleImgW = (cw * 0.96) / baseScale;
          widePanSpan = Math.max(0, pw - visibleImgW);
        }
      }
    }

    const p = easeInOutSine(clamp(progress, 0, 1));
    // Gentle dwell at start & end of glides so dialogue at the top is read comfortably before panning down
    const glideP = easeInOutCubic(clamp((progress - 0.12) / 0.76, 0, 1));
    let zoomMult = 1.0;
    let panX = 0;
    let panY = 0;

    const entrance = panel.entrance || 'popOut';

    if (tallScrollSpan > 8) {
      // Smooth full-body vertical glide: starts on face + speech bubble at top, glides down to full outfit & stance
      zoomMult = 1.0;
      panY = lerp(-tallScrollSpan * 0.5, tallScrollSpan * 0.5, glideP);
    } else if (widePanSpan > 8) {
      // Wide panorama sweep (RTL right -> left) showing 100% of the wide scene
      zoomMult = 1.0;
      panX = lerp(widePanSpan * 0.5, -widePanSpan * 0.5, glideP);
    } else {
      // Refined anime-cinema motion: keeps 100% of the character, clothes & dialogue inside the safe frame!
      switch (panel.cameraMove) {
        case 'steady':
          zoomMult = lerp(0.975, 1.005, p);
          break;
        case 'zoomIn':
          zoomMult = lerp(0.955, 1.025, p);
          break;
        case 'zoomOut':
          zoomMult = lerp(1.035, 0.97, p);
          break;
        case 'panLeft':
          zoomMult = 1.02;
          panX = lerp(pw * 0.028, -pw * 0.028, p);
          break;
        case 'panRight':
          zoomMult = 1.02;
          panX = lerp(-pw * 0.028, pw * 0.028, p);
          break;
        case 'tiltDown':
          zoomMult = 1.02;
          panY = lerp(-ph * 0.028, ph * 0.028, p);
          break;
        case 'tiltUp':
          zoomMult = 1.02;
          panY = lerp(ph * 0.028, -ph * 0.028, p);
          break;
        case 'dramaticReveal':
          zoomMult = lerp(1.06, 0.975, easeOutCubic(clamp(progress, 0, 1)));
          break;
        default:
          zoomMult = lerp(0.965, 1.015, p);
      }
    }

    // Refined Sakuga Entrance Physics (subtle impact punch without clipping the scene!)
    if (!isScrollMode) {
      if (entrance === 'slam' && elapsedSec < 0.6) {
        const sp = springOvershoot(elapsedSec, 16, 0.52);
        zoomMult *= lerp(1.09, 1.0, sp);
      } else if (entrance === 'snapFocus' && elapsedSec < 0.5) {
        const sp = springOvershoot(elapsedSec, 18, 0.56);
        zoomMult *= lerp(0.91, 1.01, sp);
      } else if (entrance === 'doorReveal' && elapsedSec < 1.6) {
        const rev = easeOutCubic(clamp(elapsedSec / 1.5, 0, 1));
        zoomMult = lerp(1.07, 0.99, rev);
        panY = lerp(-ph * 0.025, 0, rev);
      }
    }

    let finalScale = baseScale * zoomMult;
    // In portrait 9:16 mode, never let entrance/zoom animations clip outer Arabic speech bubbles
    if (isPortrait && tallScrollSpan <= 0 && widePanSpan <= 0) {
      const maxSafeWidthScale = (cw * 0.96) / pw;
      if (finalScale > maxSafeWidthScale) {
        finalScale = maxSafeWidthScale;
        panX = 0;
      }
    }

    return {
      x: cx + panX,
      y: cy + panY,
      scale: finalScale,
    };
  }

  captureCameraSnapshot(img, panel, progress, elapsedSec) {
    if (!img || !panel) return;
    this.prevCam = this.computePanelCamera(img, panel, progress, elapsedSec, false);
    this.prevImg = img;
    this.lastPageIndex = panel.pageIndex;
  }

  _updateSmoothBlends(activeAtmo, dt) {
    const speed = Math.min(1, dt * 3.8);
    for (const key of Object.keys(this.atmoLevels)) {
      const target = this.showVfx && activeAtmo === key ? 1 : 0;
      this.atmoLevels[key] = lerp(this.atmoLevels[key], target, speed);
    }
    this.pointer.x = lerp(this.pointer.x, this.pointer.targetX, Math.min(1, dt * 5));
    this.pointer.y = lerp(this.pointer.y, this.pointer.targetY, Math.min(1, dt * 5));
  }

  render(state) {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;

    ctx.save();
    ctx.fillStyle = '#060910';
    ctx.fillRect(0, 0, cw, ch);

    // Apply user 2-finger pinch-zoom / pan transform smoothly on top of cinema camera
    if (this.userZoom && this.userZoom.scale > 1.01) {
      ctx.translate(cw * 0.5 + this.userZoom.x, ch * 0.5 + this.userZoom.y);
      ctx.scale(this.userZoom.scale, this.userZoom.scale);
      ctx.translate(-cw * 0.5, -ch * 0.5);
    }

    if (!state || !state.img || !state.panel) {
      this._renderEmptyStage(ctx, cw, ch, state?.statusText || 'الصق رابط فصل مانغا للبدء');
      ctx.restore();
      return;
    }

    const {
      img,
      panel,
      pagePanels = [],
      progress = 0,
      elapsedSec = 0,
      timeSec = 0,
      dt = 0.016,
      pageMeta,
      panelGlobalIdx = 0,
      totalGlobalPanels = 1,
      readingMode = 'interactive',
      nextPanel = null,
      nextImg = null,
      nextPagePanels = null,
      transitionBlend = 0,
    } = state;

    const isScrollMode = readingMode === 'scroll';
    const allowDynamicPan = readingMode === 'auto';
    const rawBlend = nextPanel && Number.isFinite(transitionBlend) ? clamp(transitionBlend, 0, 1) : 0;
    const isScrubbing = Boolean(nextPanel && rawBlend > 0.0005);
    const isSamePageScrub = isScrubbing && nextPanel.pageIndex === panel.pageIndex;
    const isCrossPageScrub = isScrubbing && nextPanel.pageIndex !== panel.pageIndex && Boolean(nextImg);
    const blendT = isScrubbing ? easeInOutCubic(rawBlend) : 0;

    const activeAtmo =
      isScrubbing && blendT > 0.5 && nextPanel
        ? nextPanel.atmosphere || 'none'
        : panel.atmosphere || 'none';

    this._updateBlurCache(img);
    if (isCrossPageScrub && nextImg) {
      this._updateNextBlurCache(nextImg);
    }
    this._updateSmoothBlends(activeAtmo, dt);

    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const entrance = panel.entrance || 'popOut';
    const isNewPage = !isScrollMode && !isScrubbing && this.lastPageIndex !== -1 && this.lastPageIndex !== panel.pageIndex;

    // 1. Deep Parallax Ambient Backdrop (moves at 0.25x for depth; cross-blends on page scrub)
    ctx.save();
    const bgShiftX = -this.pointer.x * 16 + Math.sin(timeSec * 0.45) * 6;
    const bgShiftY = -this.pointer.y * 12 + Math.cos(timeSec * 0.35) * 5;
    ctx.drawImage(this._blurCanvas, bgShiftX - 24, bgShiftY - 24, cw + 48, ch + 48);
    if (isCrossPageScrub && nextImg) {
      ctx.globalAlpha = blendT;
      ctx.drawImage(this._nextBlurCanvas, bgShiftX - 24, bgShiftY - 24, cw + 48, ch + 48);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = 'rgba(5, 8, 15, 0.58)';
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();

    let usedInPanelDepth = false;

    // === 2. RENDER STAGE (Cross-Page Scrub | Same-Page Scrub | Normal Panel) ===
    if (isCrossPageScrub) {
      // Tactile continuous RTL horizontal page-turn slide driven directly by transitionBlend (0..1)
      // Current page glides off to the right while next page sweeps cleanly in from the left!
      const nextIw = nextImg.naturalWidth || nextImg.width;
      const nextIh = nextImg.naturalHeight || nextImg.height;
      const camA = this.computePanelCamera(img, panel, progress, isScrollMode ? 1.5 : elapsedSec, true, allowDynamicPan);
      const camB = this.computePanelCamera(nextImg, nextPanel, 0, 1.5, true, allowDynamicPan);

      const outOx = blendT * cw * 0.94;
      const inOx = -(1 - blendT) * cw * 0.94;
      const outScale = lerp(1.0, 0.92, blendT);
      const inScale = lerp(0.93, 1.0, blendT);
      const outAlpha = clamp(1 - blendT * 0.35, 0.25, 1);
      const inAlpha = clamp(0.35 + blendT * 0.65, 0, 1);

      const scaledCamA = { x: camA.x, y: camA.y, scale: camA.scale * outScale };
      const scaledCamB = { x: camB.x, y: camB.y, scale: camB.scale * inScale };

      // Render incoming page first (underneath), then outgoing turning sheet gliding across to the right
      const nextPanelsList = Array.isArray(nextPagePanels) && nextPagePanels.length ? nextPagePanels : [nextPanel];
      if (this.viewMode === 'assembly' || this.viewMode === 'spotlight') {
        const dIn = this._render25DPopOutSpotlight(ctx, nextImg, nextIw, nextIh, nextPanel, scaledCamB, {
          ox: inOx,
          oy: 0,
          alpha: inAlpha,
          elapsedSec: 1.5,
          timeSec,
          progress: 0,
          entrance: 'popOut',
          spoilerShield: this.viewMode === 'assembly',
          pagePanels: nextPanelsList,
          isScrollMode: true,
          depthAmount: 0.35 + blendT * 0.65,
        });

        const dOut = this._render25DPopOutSpotlight(ctx, img, iw, ih, panel, scaledCamA, {
          ox: outOx,
          oy: 0,
          alpha: outAlpha,
          elapsedSec: 1.5,
          timeSec,
          progress,
          entrance: 'popOut',
          spoilerShield: this.viewMode === 'assembly',
          pagePanels,
          isScrollMode: true,
          depthAmount: Math.max(0.15, 1 - blendT * 0.65),
        });
        usedInPanelDepth = dIn || dOut;
      } else {
        const dIn = this._render25DCardStage(ctx, nextImg, nextIw, nextIh, nextPanel, 0, 1.5, timeSec, {
          ox: inOx,
          oy: 0,
          alpha: inAlpha,
          entrance: 'popOut',
          isScrollMode: true,
          scaleMult: inScale,
          depthAmount: 0.35 + blendT * 0.65,
        });
        const dOut = this._render25DCardStage(ctx, img, iw, ih, panel, progress, 1.5, timeSec, {
          ox: outOx,
          oy: 0,
          alpha: outAlpha,
          entrance: 'popOut',
          isScrollMode: true,
          scaleMult: outScale,
          depthAmount: Math.max(0.15, 1 - blendT * 0.65),
        });
        usedInPanelDepth = dIn || dOut;
      }

      // Physical manga page-turn spine shadow sweeping right across the stage
      const creaseAlpha = Math.sin(blendT * Math.PI) * 0.52;
      if (creaseAlpha > 0.01) {
        const seamX = blendT * cw;
        ctx.save();
        const seamW = clamp(cw * 0.14, 64, 170);
        const grad = ctx.createLinearGradient(seamX - seamW, 0, seamX + seamW * 0.35, 0);
        grad.addColorStop(0, 'rgba(3, 5, 12, 0)');
        grad.addColorStop(0.72, `rgba(3, 5, 12, ${creaseAlpha.toFixed(3)})`);
        grad.addColorStop(0.86, `rgba(255, 250, 240, ${(creaseAlpha * 0.22).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(3, 5, 12, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(seamX - seamW, 0, seamW * 1.35, ch);
        ctx.restore();
      }
    } else {
      // Same-Page Scrub OR Normal Single-Panel Render
      const targetCam = this.computePanelCamera(img, panel, progress, elapsedSec, isScrollMode, allowDynamicPan);
      let cam = targetCam;

      if (isSamePageScrub) {
        const camB = this.computePanelCamera(img, nextPanel, 0, 1.5, true, allowDynamicPan);
        cam = {
          x: lerp(targetCam.x, camB.x, blendT),
          y: lerp(targetCam.y, camB.y, blendT),
          scale: lerp(targetCam.scale, camB.scale, blendT),
        };
      } else {
        const samePageTransition =
          !isScrollMode && this.prevCam && this.lastPageIndex === panel.pageIndex && elapsedSec < 0.52;
        if (samePageTransition) {
          // Spring-driven camera whip glide across the page!
          const t = springOvershoot(elapsedSec, 11.5, 0.74);
          cam = {
            x: lerp(this.prevCam.x, targetCam.x, t),
            y: lerp(this.prevCam.y, targetCam.y, t),
            scale: lerp(this.prevCam.scale, targetCam.scale, t),
          };
        }
      }

      // Sakuga 4-Beat Impact Shake (for door pounds, slams, heavy hits — skipped during continuous scroll-scrub)
      let shakeX = 0;
      let shakeY = 0;
      if (this.showVfx && !isScrollMode && !isScrubbing && (panel.shake || entrance === 'slam') && elapsedSec < 0.46) {
        const decay = 1 - elapsedSec / 0.46;
        const amp = (panel.shake ? 16 : 9) * decay * decay;
        shakeX = Math.sin(elapsedSec * 78) * amp;
        shakeY = Math.cos(elapsedSec * 62) * amp * 0.75;
      }

      // Tactile Page-Turn Horizontal Slide Wipe when changing pages in interactive/auto mode
      let pageSlideX = 0;
      let pageAlpha = 1;
      if (isNewPage && elapsedSec < 0.44) {
        const pt = easeOutQuint(clamp(elapsedSec / 0.44, 0, 1));
        pageSlideX = lerp(-cw * 0.14, 0, pt); // RTL manga page turns from left-to-right
        pageAlpha = clamp(elapsedSec / 0.22, 0, 1);

        // Draw receding previous page softly sliding off to the right
        if (this.prevImg) {
          ctx.save();
          ctx.globalAlpha = (1 - pt) * 0.45;
          const pFit = Math.min((cw * 0.8) / this.prevImg.naturalWidth, (ch * 0.85) / this.prevImg.naturalHeight);
          const pdw = this.prevImg.naturalWidth * pFit;
          const pdh = this.prevImg.naturalHeight * pFit;
          ctx.drawImage(this.prevImg, (cw - pdw) * 0.5 + pt * cw * 0.25, (ch - pdh) * 0.5, pdw, pdh);
          ctx.restore();
        }
      }

      if (this.viewMode === 'assembly' || this.viewMode === 'spotlight') {
        usedInPanelDepth = this._render25DPopOutSpotlight(ctx, img, iw, ih, panel, cam, {
          ox: shakeX + pageSlideX,
          oy: shakeY,
          alpha: pageAlpha,
          elapsedSec,
          timeSec,
          progress,
          entrance,
          spoilerShield: this.viewMode === 'assembly',
          pagePanels,
          isScrollMode,
          nextPanel: isSamePageScrub ? nextPanel : null,
          scrubBlend: isSamePageScrub ? blendT : 0,
          depthAmount: 1,
        });
      } else if (isSamePageScrub) {
        // Card mode same-page continuous RTL cross-slide
        const dA = this._render25DCardStage(ctx, img, iw, ih, panel, progress, 1.5, timeSec, {
          ox: blendT * cw * 0.28,
          oy: 0,
          alpha: clamp(1 - blendT, 0, 1),
          entrance: 'popOut',
          isScrollMode: true,
          scaleMult: lerp(1.0, 0.91, blendT),
          depthAmount: 1 - blendT,
        });
        const dB = this._render25DCardStage(ctx, img, iw, ih, nextPanel, 0, 1.5, timeSec, {
          ox: -(1 - blendT) * cw * 0.28,
          oy: 0,
          alpha: clamp(blendT, 0, 1),
          entrance: 'popOut',
          isScrollMode: true,
          scaleMult: lerp(0.91, 1.0, blendT),
          depthAmount: blendT,
        });
        usedInPanelDepth = dA || dB;
      } else {
        usedInPanelDepth = this._render25DCardStage(ctx, img, iw, ih, panel, progress, elapsedSec, timeSec, {
          ox: shakeX + pageSlideX,
          oy: shakeY,
          alpha: pageAlpha,
          entrance,
          isScrollMode,
          scaleMult: 1,
          depthAmount: 1,
        });
      }
    }

    // 3. Door-Open Sweeping Warm Light Reveal (e.g., Coach Narimiya opening the office door!)
    if (this.showVfx && !isScrollMode && !isScrubbing && entrance === 'doorReveal' && elapsedSec < 1.9) {
      this._renderDoorRevealWipe(ctx, cw, ch, elapsedSec);
    }

    // 4. Sakuga 1-Frame Impact Flash & Burst Lines on Slam
    if (this.showVfx && !isScrollMode && !isScrubbing && (entrance === 'slam' || panel.shake) && elapsedSec < 0.26) {
      const f = 1 - elapsedSec / 0.26;
      ctx.save();
      ctx.fillStyle = `rgba(255, 252, 245, ${(f * f * 0.52).toFixed(3)})`;
      ctx.fillRect(0, 0, cw, ch);
      ctx.restore();
      this._renderImpactBurst(ctx, cw, ch, elapsedSec / 0.26);
    }

    // 5. Scene-Matched Cinematic Color Grading & Volumetric Foreground Atmospheres
    if (this.showVfx) {
      const gradePanel = isScrubbing && blendT > 0.5 && nextPanel ? nextPanel : panel;
      this._renderSceneColorGrade(ctx, cw, ch, gradePanel);

      if (usedInPanelDepth) {
        // Mid-layer snow/sunflare/floodlights/steam already composited BEHIND fgCanvas!
        // Now composite subtle foreground light wrap & foreground bokeh snow IN FRONT of fgCanvas!
        if (this.atmoLevels.floodlights > 0.01) {
          this._renderFloodlights(ctx, cw, ch, timeSec, this.atmoLevels.floodlights * 0.28);
        }
        if (this.atmoLevels.sunflare > 0.01) {
          this._renderSunflare(ctx, cw, ch, timeSec, this.atmoLevels.sunflare * 0.26);
        }
        if (this.atmoLevels.snow > 0.01) {
          this._renderSnow(ctx, cw, ch, timeSec, this.atmoLevels.snow, 'fg');
        }
      } else {
        // Standard full-atmosphere pass when in-panel depth is disabled or panel has no FG silhouette
        if (this.atmoLevels.floodlights > 0.01) {
          this._renderFloodlights(ctx, cw, ch, timeSec, this.atmoLevels.floodlights);
        }
        if (this.atmoLevels.sunflare > 0.01) {
          this._renderSunflare(ctx, cw, ch, timeSec, this.atmoLevels.sunflare);
        }
        if (this.atmoLevels.steam > 0.01) {
          this._renderSteamWisps(ctx, cw, ch, timeSec, this.atmoLevels.steam);
        }
        if (this.atmoLevels.snow > 0.01) {
          this._renderSnow(ctx, cw, ch, timeSec, this.atmoLevels.snow, 'all');
        }
      }

      if (this.atmoLevels.speedLines > 0.01) {
        this._renderSpeedLines(ctx, cw, ch, timeSec, this.atmoLevels.speedLines);
      }
      this._renderVignette(ctx, cw, ch, this.atmoLevels.tensionFocus, timeSec);
      this._renderSteppedPaperGrain(ctx, cw, ch, timeSec);
    }

    // 5b. Kinetic Brush Onomatopoeia (hero script beats only, 4-beat Sakuga scale-shrink exit!)
    if (this.showVfx && this.showSfxText && !isScrubbing && panel.sfxText && elapsedSec < 1.35) {
      this._renderKineticSfxText(ctx, cw, ch, panel.sfxText, elapsedSec, panel.shake || entrance === 'slam');
    }

    // 5c. Live Speech-Bubble Zoom Loupe (press Z or click Bubble Zoom button)
    if (this.bubbleZoomIdx >= 0 && panel.bubbles && panel.bubbles[this.bubbleZoomIdx]) {
      this._renderBubbleZoomLoupe(ctx, img, iw, ih, panel.bubbles[this.bubbleZoomIdx], this.bubbleZoomIdx, panel.bubbles.length);
    }

    // 6. Optional Subtitle Caption
    const captionPanel = isScrubbing && blendT > 0.5 && nextPanel ? nextPanel : panel;
    if (captionPanel.caption && captionPanel.caption.trim()) {
      this._renderCaption(ctx, cw, ch, captionPanel.caption.trim());
    }

    // 7. Minimal Non-Intrusive Reader HUD (responsive for 16:9, 4:5, and 9:16 mobile)
    if (this.showHud) {
      const hudPanel = isScrubbing && blendT > 0.5 && nextPanel ? nextPanel : panel;
      this._renderHud(ctx, cw, ch, {
        panel: hudPanel,
        displayPageNum: pageMeta?.displayPageNum || 1,
        displayTotalPages: pageMeta?.displayTotalPages || 1,
        panelGlobalIdx,
        totalGlobalPanels,
        progress,
        transitionBlend: rawBlend,
        readingMode,
      });
    }

    // 8. Subtle Branded Watermark (ONLY during MP4/WebM Reels video export)
    if (this.showRecordingWatermark) {
      this._renderRecordingWatermark(ctx, cw, ch);
    }

    ctx.restore();
  }

  setRecordingWatermark(enabled) {
    this.showRecordingWatermark = Boolean(enabled);
  }

  _renderRecordingWatermark(ctx, cw, ch) {
    ctx.save();
    ctx.direction = 'ltr';
    const isPortrait = ch > cw;
    // Align symmetrically opposite the top-right page HUD pill (exact same height & top margin)
    const margin = isPortrait ? 14 : 16;
    const pillH = isPortrait ? 36 : 28;
    const fontSize = isPortrait ? 15 : 12.5;
    const label = 'MangaMotion';
    ctx.font = `800 ${fontSize}px Cairo, system-ui, sans-serif`;
    const textW = ctx.measureText(label).width;
    const iconSize = Math.round(pillH * 0.56);
    const padX = isPortrait ? 12 : 10;
    const gap = Math.round(fontSize * 0.52);
    const pillW = Math.round(padX * 2 + iconSize + gap + textW);
    const x = margin;
    const y = margin;
    const radius = Math.round(pillH / 2);

    const drawRoundedBox = (rx, ry, rw, rh, rad) => {
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(rx, ry, rw, rh, rad);
      } else {
        ctx.rect(rx, ry, rw, rh);
      }
    };

    ctx.globalAlpha = 0.88;
    ctx.fillStyle = 'rgba(8, 12, 20, 0.74)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    drawRoundedBox(x, y, pillW, pillH, radius);
    ctx.fill();
    ctx.stroke();

    // Mini crimson play-panel emblem
    const ix = x + padX;
    const iy = y + Math.round((pillH - iconSize) / 2);
    ctx.fillStyle = '#e11d48';
    drawRoundedBox(ix, iy, iconSize, iconSize, Math.max(3, Math.round(iconSize * 0.24)));
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(ix + iconSize * 0.38, iy + iconSize * 0.27);
    ctx.lineTo(ix + iconSize * 0.38, iy + iconSize * 0.73);
    ctx.lineTo(ix + iconSize * 0.74, iy + iconSize * 0.5);
    ctx.closePath();
    ctx.fill();

    // Crisp LTR brand wordmark (zero RTL bidi flip or vertical clipping)
    ctx.fillStyle = '#f4f4f6';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, ix + iconSize + gap, y + pillH * 0.52);
    ctx.restore();
  }

  /**
   * Composites mid-layer atmospheric effects (distant + mid snow, sunflare, floodlights, steam)
   * meant to drift BEHIND foreground character silhouettes in true 3-plane Z-order.
   */
  _renderMidLayerAtmospheres(ctx, cw, ch, timeSec, intensityMult = 1.0) {
    if (this.atmoLevels.floodlights > 0.01) {
      this._renderFloodlights(ctx, cw, ch, timeSec, this.atmoLevels.floodlights * 0.9 * intensityMult);
    }
    if (this.atmoLevels.sunflare > 0.01) {
      this._renderSunflare(ctx, cw, ch, timeSec, this.atmoLevels.sunflare * 0.88 * intensityMult);
    }
    if (this.atmoLevels.steam > 0.01) {
      this._renderSteamWisps(ctx, cw, ch, timeSec, this.atmoLevels.steam * 0.95 * intensityMult);
    }
    if (this.atmoLevels.snow > 0.01) {
      this._renderSnow(ctx, cw, ch, timeSec, this.atmoLevels.snow * intensityMult, 'mid');
    }
  }

  /**
   * Renders the active panel's 100% crisp, untouched original manga artwork.
   */
  _drawActivePanelArtwork(ctx, img, iw, ih, panel, dstX, dstY, dstW, dstH, opts) {
    const {
      sakugaInvert = false,
      brightnessMult = 1,
    } = opts;

    const r = panel.rect;
    const sx = r.x * iw;
    const sy = r.y * ih;
    const sw = Math.max(8, r.w * iw);
    const sh = Math.max(8, r.h * ih);

    ctx.save();
    ctx.beginPath();
    ctx.rect(dstX, dstY, dstW, dstH);
    ctx.clip();

    ctx.filter = sakugaInvert
      ? 'invert(1) contrast(1.65)'
      : brightnessMult < 0.99
        ? `brightness(${brightnessMult.toFixed(2)}) contrast(1.06)`
        : 'contrast(1.06) brightness(1.01)';
    ctx.drawImage(img, sx, sy, sw, sh, dstX, dstY, dstW, dstH);
    ctx.filter = 'none';
    ctx.restore();
    return false;
  }

  _renderElevatedPanelCutout(ctx, img, iw, ih, panel, cam, opts) {
    const {
      cw,
      ch,
      ox,
      oy,
      alpha,
      panelParX,
      panelParY,
      microTilt,
      breathScale,
      elevation, // 0..1
      borderDrawT, // 0..1
      sakugaInvert,
      timeSec,
      progress,
      depthAmount,
      spoilerShield,
      drawMidAtmo,
    } = opts;

    if (elevation <= 0.005) return false;

    const r = panel.rect;
    const px = r.x * iw;
    const py = r.y * ih;
    const pw = Math.max(12, r.w * iw);
    const ph = Math.max(12, r.h * ih);

    const isFullPage = r.w > 0.9 && r.h > 0.9;
    const popScale = isFullPage ? 1.0 : lerp(1.0, 1.028, elevation);
    const fgScale = cam.scale * popScale * lerp(1.0, breathScale, elevation);

    // Smoothly interpolate parallax offset & tilt with elevation so settling panels align with Plane A!
    const parLerpX = lerp(opts.pageParX, panelParX, elevation);
    const parLerpY = lerp(opts.pageParY, panelParY, elevation);
    const tilt = microTilt * elevation;
    const dimFloor = spoilerShield ? 0.5 : 0.42;
    const brightnessMult = lerp(dimFloor, 1.02, clamp(elevation * 1.15, 0, 1));

    ctx.save();
    ctx.globalAlpha = alpha * clamp(elevation * 1.65, 0, 1);
    ctx.translate(cw * 0.5 + ox + parLerpX, ch * 0.5 + oy + parLerpY);
    ctx.rotate(tilt);
    ctx.scale(fgScale, fgScale);
    ctx.translate(-cam.x, -cam.y);

    // Physical 3D elevation drop shadow cast onto the manga page beneath
    if (!isFullPage && elevation > 0.04) {
      ctx.save();
      ctx.shadowColor = `rgba(0, 0, 0, ${(0.88 * elevation).toFixed(3)})`;
      ctx.shadowBlur = (42 * elevation) / fgScale;
      ctx.shadowOffsetX = (-this.pointer.x * 12 * elevation) / fgScale;
      ctx.shadowOffsetY = ((18 - this.pointer.y * 8) * elevation) / fgScale;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px - 2 / fgScale, py - 2 / fgScale, pw + 4 / fgScale, ph + 4 / fgScale);
      ctx.restore();
    }

    // Active panel artwork (3-plane 2.5D depth if enabled!)
    const usedDepth = this._drawActivePanelArtwork(ctx, img, iw, ih, panel, px, py, pw, ph, {
      coordScale: fgScale,
      timeSec,
      progress,
      sakugaInvert,
      depthAmount: depthAmount * elevation,
      brightnessMult,
      drawMidAtmo,
    });

    // Animated ink-border perimeter draw on entrance / cross-elevation
    if (!isFullPage && borderDrawT > 0.02) {
      const perim = (pw + ph) * 2;
      ctx.save();
      ctx.strokeStyle = sakugaInvert
        ? '#ffffff'
        : `rgba(255, 255, 255, ${(0.45 * elevation).toFixed(3)})`;
      ctx.lineWidth = 2.0 / fgScale;
      if (borderDrawT < 0.99) {
        ctx.setLineDash([perim * borderDrawT, perim]);
      }
      ctx.strokeRect(px, py, pw, ph);
      ctx.restore();
    }

    ctx.restore();
    return usedDepth;
  }

  _render25DPopOutSpotlight(ctx, img, iw, ih, panel, cam, anim) {
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const r = panel.rect;
    const isFullPage = r.w > 0.9 && r.h > 0.9 && !anim.nextPanel;
    const scrubBlend = anim.scrubBlend || 0;
    const isSamePageScrub = Boolean(anim.nextPanel && scrubBlend > 0.0005);

    // 2.5D Z-Elevation Spring: active panel physically lifts OFF the manga page!
    const liftSpring = anim.isScrollMode ? 1.0 : springOvershoot(anim.elapsedSec, 12.5, 0.62);

    // Living organic breathing micro-motion + pointer 2.5D parallax split between Page Plane & Pop-Out Panel Plane
    const breathScale = 1 + Math.sin(anim.timeSec * 1.4) * 0.005;
    const pageParX = this.pointer.x * 7 + Math.sin(anim.timeSec * 0.6) * 2.5;
    const pageParY = this.pointer.y * 5 + Math.cos(anim.timeSec * 0.5) * 2.0;

    const panelParX = this.pointer.x * 19 + Math.sin(anim.timeSec * 0.6) * 5.5;
    const panelParY = this.pointer.y * 14 + Math.cos(anim.timeSec * 0.5) * 4.5;

    // Subtle organic 2.5D rotation sway (tiny enough that text stays razor-crisp, dynamic enough to feel alive!)
    const microTilt = isFullPage
      ? 0
      : !anim.isScrollMode && anim.entrance === 'slam' && anim.elapsedSec < 0.45
        ? Math.sin(anim.elapsedSec * 22) * 0.016 * (1 - anim.elapsedSec / 0.45)
        : Math.sin(anim.timeSec * 0.75) * 0.0045 + this.pointer.x * 0.006;

    const sakugaInvert = !anim.isScrollMode && !isSamePageScrub && this.showVfx && anim.entrance === 'slam' && anim.elapsedSec < 0.062;

    // Full-page splash: apply full 3-plane in-panel depth directly on the full sheet!
    if (isFullPage) {
      ctx.save();
      ctx.globalAlpha = anim.alpha;
      ctx.translate(cw * 0.5 + anim.ox + pageParX, ch * 0.5 + anim.oy + pageParY);
      const bgPageScale = cam.scale;
      ctx.scale(bgPageScale, bgPageScale);
      ctx.translate(-cam.x, -cam.y);

      const usedDepth = this._drawActivePanelArtwork(ctx, img, iw, ih, panel, 0, 0, iw, ih, {
        coordScale: bgPageScale,
        timeSec: anim.timeSec,
        progress: anim.progress ?? 0,
        sakugaInvert,
        depthAmount: anim.depthAmount ?? 1,
        brightnessMult: 1,
        drawMidAtmo: true,
      });
      ctx.restore();
      return usedDepth;
    }

    // === PLANE A: Underlying Full Manga Page (Assembly Mode = Spoiler Shield hiding unread panels!) ===
    ctx.save();
    ctx.globalAlpha = anim.alpha;
    ctx.translate(cw * 0.5 + anim.ox + pageParX, ch * 0.5 + anim.oy + pageParY);
    const bgPageScale = cam.scale * 0.955;
    ctx.scale(bgPageScale, bgPageScale);
    ctx.translate(-cam.x, -cam.y);

    if (anim.spoilerShield && Array.isArray(anim.pagePanels) && anim.pagePanels.length >= 1) {
      // Shonen Jump Live Page Assembly: warm dark paper sheet + previously read panels revealed, unread panels shielded!
      ctx.fillStyle = '#0d121d';
      ctx.fillRect(0, 0, iw, ih);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 2 / bgPageScale;
      ctx.strokeRect(0, 0, iw, ih);

      const nextIdx = isSamePageScrub ? anim.nextPanel.panelIndex : -1;

      for (const pItem of anim.pagePanels) {
        const pr = pItem.rect;
        const bx = pr.x * iw;
        const by = pr.y * ih;
        const bw = pr.w * iw;
        const bh = pr.h * ih;

        if (pItem.panelIndex < panel.panelIndex || (isSamePageScrub && pItem.panelIndex === panel.panelIndex)) {
          // Already read (or currently settling) panel stays softly anchored on the assembled page
          ctx.save();
          ctx.filter = 'brightness(0.45) contrast(1.04)';
          ctx.drawImage(img, bx, by, bw, bh, bx, by, bw, bh);
          ctx.filter = 'none';
          ctx.restore();
        } else if (isSamePageScrub && pItem.panelIndex === nextIdx) {
          // Incoming scrub target: smoothly reveal under its rising Plane B cutout
          ctx.save();
          ctx.filter = 'brightness(0.45) contrast(1.04)';
          ctx.drawImage(img, bx, by, bw, bh, bx, by, bw, bh);
          ctx.filter = 'none';
          ctx.fillStyle = `rgba(20, 27, 42, ${(0.92 * (1 - scrubBlend)).toFixed(3)})`;
          ctx.fillRect(bx, by, bw, bh);
          ctx.restore();
        } else if (pItem.panelIndex > panel.panelIndex) {
          // Unread panel: subtle paper veil (zero spoilers!)
          ctx.fillStyle = 'rgba(20, 27, 42, 0.92)';
          ctx.fillRect(bx, by, bw, bh);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
          ctx.lineWidth = 1.5 / bgPageScale;
          ctx.strokeRect(bx, by, bw, bh);
        }
      }
    } else {
      ctx.filter = 'brightness(0.42) contrast(1.04)';
      ctx.drawImage(img, 0, 0, iw, ih);
      ctx.filter = 'none';
    }
    ctx.restore();

    // === PLANE B: Elevated Active Panel Cutout(s) Popping Out in 2.5D Space ===
    const baseCutoutOpts = {
      cw,
      ch,
      ox: anim.ox,
      oy: anim.oy,
      alpha: anim.alpha,
      pageParX,
      pageParY,
      panelParX,
      panelParY,
      microTilt,
      breathScale,
      timeSec: anim.timeSec,
      depthAmount: anim.depthAmount ?? 1,
      spoilerShield: anim.spoilerShield,
    };

    if (isSamePageScrub) {
      // Cross-elevate outgoing `panel` (settling down) and incoming `nextPanel` (lifting up)!
      const elevA = 1 - scrubBlend;
      const elevB = scrubBlend;
      const drawA = () =>
        this._renderElevatedPanelCutout(ctx, img, iw, ih, panel, cam, {
          ...baseCutoutOpts,
          elevation: elevA,
          borderDrawT: elevA,
          sakugaInvert: false,
          progress: anim.progress ?? 1,
          drawMidAtmo: elevA >= elevB,
        });
      const drawB = () =>
        this._renderElevatedPanelCutout(ctx, img, iw, ih, anim.nextPanel, cam, {
          ...baseCutoutOpts,
          elevation: elevB,
          borderDrawT: easeOutCubic(elevB),
          sakugaInvert: false,
          progress: 0,
          drawMidAtmo: elevB > elevA,
        });

      // Draw whichever panel is higher in Z-elevation LAST so it cleanly takes visual focus
      if (elevB >= elevA) {
        const dA = drawA();
        const dB = drawB();
        return dA || dB;
      } else {
        const dB = drawB();
        const dA = drawA();
        return dA || dB;
      }
    }

    const drawT = anim.isScrollMode ? 1.0 : easeOutCubic(clamp(anim.elapsedSec / 0.32, 0, 1));
    return this._renderElevatedPanelCutout(ctx, img, iw, ih, panel, cam, {
      ...baseCutoutOpts,
      elevation: liftSpring,
      borderDrawT: drawT,
      sakugaInvert,
      progress: anim.progress ?? 0,
      drawMidAtmo: true,
    });
  }

  _render25DCardStage(ctx, img, iw, ih, panel, progress, elapsedSec, timeSec, anim) {
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const r = panel.rect;
    const sw = Math.max(10, r.w * iw);
    const sh = Math.max(10, r.h * ih);

    const isPortrait = ch > cw;
    const maxW = cw * (isPortrait ? 0.90 : 0.86);
    const maxH = ch * (isPortrait ? 0.78 : 0.82);
    const fit = Math.min(maxW / sw, maxH / sh);
    const dw = sw * fit;
    const dh = sh * fit;

    const sp = anim.isScrollMode ? 1.0 : springOvershoot(elapsedSec, 13, 0.58);
    const p = easeInOutSine(clamp(progress, 0, 1));
    let zoom = lerp(0.96, 1.02, p);
    if (panel.cameraMove === 'zoomOut' || panel.cameraMove === 'dramaticReveal') {
      zoom = lerp(1.04, 0.975, p);
    }
    const entryScale = anim.isScrollMode
      ? 1.0
      : anim.entrance === 'slam'
        ? lerp(1.09, 1.0, sp)
        : lerp(0.92, 1.0, sp);

    const totalScale = zoom * entryScale * (anim.scaleMult ?? 1);
    const tilt = Math.sin(timeSec * 0.7) * 0.005 + this.pointer.x * 0.008;
    const px = this.pointer.x * 16;
    const py = this.pointer.y * 12;

    const fadeAlpha = anim.isScrollMode ? 1.0 : clamp(elapsedSec / 0.16, 0, 1);

    ctx.save();
    ctx.globalAlpha = anim.alpha * fadeAlpha;
    ctx.translate(cw * 0.5 + anim.ox + px, ch * 0.5 + anim.oy + py);
    ctx.rotate(tilt);
    ctx.scale(totalScale, totalScale);

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.82)';
    ctx.shadowBlur = 46;
    ctx.shadowOffsetY = 20;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-dw * 0.5 - 4, -dh * 0.5 - 4, dw + 8, dh + 8);
    ctx.restore();

    const sakugaInvert = !anim.isScrollMode && this.showVfx && anim.entrance === 'slam' && elapsedSec < 0.062;
    const usedDepth = this._drawActivePanelArtwork(ctx, img, iw, ih, panel, -dw * 0.5, -dh * 0.5, dw, dh, {
      coordScale: totalScale,
      timeSec,
      progress,
      sakugaInvert,
      depthAmount: anim.depthAmount ?? 1,
      brightnessMult: 1,
      drawMidAtmo: true,
    });

    ctx.restore();
    return usedDepth;
  }

  _renderDoorRevealWipe(ctx, cw, ch, elapsedSec) {
    // Simulates a doorway swinging open from pitch shadow into warm reveal light
    const t = easeOutCubic(clamp(elapsedSec / 1.55, 0, 1));
    ctx.save();
    // Sliding door shadow curtain opening cleanly from right-to-left
    const openEdge = cw * (1 - t);
    if (openEdge > 2) {
      const grad = ctx.createLinearGradient(openEdge - 90, 0, openEdge + 30, 0);
      grad.addColorStop(0, 'rgba(4, 6, 12, 0)');
      grad.addColorStop(0.7, 'rgba(4, 6, 12, 0.78)');
      grad.addColorStop(1, 'rgba(4, 6, 12, 0.94)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = 'rgba(4, 6, 12, 0.94)';
      ctx.fillRect(openEdge + 30, 0, cw - openEdge, ch);
    }

    // Warm shaft of hallway light spilling across the doorway as it opens
    const shaftAlpha = Math.sin(t * Math.PI) * 0.24;
    if (shaftAlpha > 0.01) {
      ctx.globalCompositeOperation = 'screen';
      const lg = ctx.createLinearGradient(0, 0, cw * 0.75, ch * 0.4);
      lg.addColorStop(0, `rgba(255, 240, 210, ${shaftAlpha.toFixed(3)})`);
      lg.addColorStop(1, 'rgba(255, 240, 210, 0)');
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, cw, ch);
    }
    ctx.restore();
  }

  _renderImpactBurst(ctx, cw, ch, tNorm) {
    const cx = cw * 0.5;
    const cy = ch * 0.5;
    const maxR = Math.hypot(cx, cy);
    const alpha = (1 - tNorm) * 0.34;
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r0 = maxR * (0.46 + tNorm * 0.22);
      const r1 = maxR * 1.05;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a - 0.015) * r1, Math.sin(a - 0.015) * r1);
      ctx.lineTo(Math.cos(a + 0.015) * r1, Math.sin(a + 0.015) * r1);
      ctx.closePath();
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      ctx.fill();
    }
    ctx.restore();
  }

  _renderSceneColorGrade(ctx, cw, ch, panel) {
    // Cinematic color grading derived smoothly from atmosphere levels & scene ambience
    const amb = panel?.ambience || 'silence';
    const snowWeight = Math.max(this.atmoLevels.snow, amb === 'snow_wind' ? 0.85 : 0);
    const sunWeight = this.atmoLevels.sunflare;
    const floodWeight = Math.max(this.atmoLevels.floodlights, amb === 'stadium_loud' ? 0.8 : 0);
    const indoorWeight = Math.max(this.atmoLevels.steam, amb === 'indoor_quiet' ? 0.85 : 0);

    ctx.save();
    if (snowWeight > 0.02) {
      // Crisp cold winter blue grade + frosty bottom mist
      ctx.fillStyle = `rgba(135, 195, 255, ${(0.11 * snowWeight).toFixed(3)})`;
      ctx.globalCompositeOperation = 'color';
      ctx.fillRect(0, 0, cw, ch);

      ctx.globalCompositeOperation = 'screen';
      const mist = ctx.createLinearGradient(0, ch * 0.72, 0, ch);
      mist.addColorStop(0, 'rgba(200, 228, 255, 0)');
      mist.addColorStop(1, `rgba(200, 228, 255, ${(0.14 * snowWeight).toFixed(3)})`);
      ctx.fillStyle = mist;
      ctx.fillRect(0, ch * 0.72, cw, ch * 0.28);
    }
    if (sunWeight > 0.02) {
      // Warm afternoon golden grade
      ctx.fillStyle = `rgba(255, 196, 110, ${(0.12 * sunWeight).toFixed(3)})`;
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillRect(0, 0, cw, ch);
    }
    if (floodWeight > 0.02) {
      // Cool energetic night-stadium grade
      ctx.fillStyle = `rgba(90, 165, 255, ${(0.09 * floodWeight).toFixed(3)})`;
      ctx.globalCompositeOperation = 'screen';
      ctx.fillRect(0, 0, cw, ch);
    }
    if (indoorWeight > 0.02 && snowWeight < 0.3 && sunWeight < 0.3 && floodWeight < 0.3) {
      // Subtle cozy warm indoor tone
      ctx.fillStyle = `rgba(255, 210, 165, ${(0.05 * indoorWeight).toFixed(3)})`;
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillRect(0, 0, cw, ch);
    }
    ctx.restore();
  }

  _renderSnow(ctx, cw, ch, timeSec, level, layerFilter = 'all') {
    ctx.save();
    for (const f of this.snowflakes) {
      if (layerFilter === 'mid' && f.layer === 2) continue;
      if (layerFilter === 'fg' && f.layer !== 2) continue;

      const py = ((f.y + timeSec * f.vy) % 1.08) - 0.04;
      const sway = Math.sin(timeSec * f.swayFreq + f.phase) * f.swayAmp;
      const px = ((f.x + timeSec * f.vx + sway) % 1 + 1) % 1;
      const a = f.alpha * level;

      if (f.layer === 2) {
        const grad = ctx.createRadialGradient(px * cw, py * ch, 0, px * cw, py * ch, f.r * 1.5);
        grad.addColorStop(0, `rgba(240, 249, 255, ${a.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(220, 240, 255, ${(a * 0.45).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(220, 240, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px * cw, py * ch, f.r * 1.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(248, 252, 255, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px * cw, py * ch, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _renderSteamWisps(ctx, cw, ch, timeSec, level) {
    // Soft curling warm steam wisps rising gently from bottom-left (hot tea mug)
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const s of this.steamPuffs) {
      const cycle = ((timeSec * s.speed + s.phase) % 1 + 1) % 1;
      const x = cw * (0.34 + s.offsetX) + Math.sin(cycle * 5 + s.phase) * 26;
      const y = ch * (0.78 - cycle * 0.5);
      const radius = s.size * (0.7 + cycle * 0.9);
      const alpha = Math.sin(cycle * Math.PI) * 0.14 * level;
      if (alpha <= 0.005) continue;

      const grad = ctx.createRadialGradient(x, y, 2, x, y, radius);
      grad.addColorStop(0, `rgba(255, 248, 238, ${alpha.toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 248, 238, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _renderSunflare(ctx, cw, ch, timeSec, level) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const cx = cw * 0.47 + Math.sin(timeSec * 0.45) * 16;
    const cy = ch * 0.16;
    const pulse = 0.88 + 0.12 * Math.sin(timeSec * 1.4);

    // Core sun bloom
    const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, cw * 0.58);
    glow.addColorStop(0, `rgba(255, 248, 224, ${(0.44 * level * pulse).toFixed(3)})`);
    glow.addColorStop(0.28, `rgba(255, 224, 150, ${(0.2 * level * pulse).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(255, 224, 150, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, cw, ch);

    // Soft diagonal volumetric god-rays
    for (let i = 0; i < 4; i++) {
      const ang = 0.55 + i * 0.24 + Math.sin(timeSec * 0.35 + i) * 0.04;
      const len = ch * 1.1;
      const spread = 0.075;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang - spread) * len, cy + Math.sin(ang - spread) * len);
      ctx.lineTo(cx + Math.cos(ang + spread) * len, cy + Math.sin(ang + spread) * len);
      ctx.closePath();
      const rg = ctx.createLinearGradient(cx, cy, cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
      rg.addColorStop(0, `rgba(255, 242, 200, ${(0.14 * level).toFixed(3)})`);
      rg.addColorStop(1, 'rgba(255, 242, 200, 0)');
      ctx.fillStyle = rg;
      ctx.fill();
    }

    // Floating warm sunlit motes
    for (const m of this.motes) {
      const mx = ((m.x + timeSec * m.vx) % 1 + 1) % 1;
      const my = ((m.y + timeSec * m.vy) % 1 + 1) % 1;
      const a = m.alpha * 0.5 * level;
      ctx.fillStyle = `rgba(255, 238, 195, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx * cw, my * ch, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _renderFloodlights(ctx, cw, ch, timeSec, level) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const shimmer = 0.88 + 0.12 * Math.sin(timeSec * 2.8);

    // Sweeping volumetric stadium light cones from upper left & right towers
    const towers = [
      { x: cw * 0.12, y: -20, baseAng: 0.95 },
      { x: cw * 0.88, y: -20, baseAng: Math.PI - 0.95 },
    ];
    for (let idx = 0; idx < towers.length; idx++) {
      const tw = towers[idx];
      const ang = tw.baseAng + Math.sin(timeSec * 0.6 + idx * 2.2) * 0.08;
      const len = ch * 1.15;
      const spread = 0.22;

      ctx.beginPath();
      ctx.moveTo(tw.x, tw.y);
      ctx.lineTo(tw.x + Math.cos(ang - spread) * len, tw.y + Math.sin(ang - spread) * len);
      ctx.lineTo(tw.x + Math.cos(ang + spread) * len, tw.y + Math.sin(ang + spread) * len);
      ctx.closePath();

      const cg = ctx.createLinearGradient(tw.x, tw.y, tw.x + Math.cos(ang) * len, tw.y + Math.sin(ang) * len);
      cg.addColorStop(0, `rgba(235, 248, 255, ${(0.3 * level * shimmer).toFixed(3)})`);
      cg.addColorStop(0.5, `rgba(180, 224, 255, ${(0.1 * level * shimmer).toFixed(3)})`);
      cg.addColorStop(1, 'rgba(180, 224, 255, 0)');
      ctx.fillStyle = cg;
      ctx.fill();

      // Tower bulb glow
      const bg = ctx.createRadialGradient(tw.x, tw.y + 40, 4, tw.x, tw.y + 40, cw * 0.26);
      bg.addColorStop(0, `rgba(255, 255, 255, ${(0.34 * level * shimmer).toFixed(3)})`);
      bg.addColorStop(1, 'rgba(200, 235, 255, 0)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, cw, ch);
    }

    // Rising celebratory stadium sparks/motes
    for (const m of this.motes) {
      const mx = ((m.x + timeSec * m.vx * 1.5) % 1 + 1) % 1;
      const my = ((m.y + timeSec * m.vy * 1.8) % 1 + 1) % 1;
      const a = m.alpha * 0.55 * level * (0.6 + 0.4 * Math.sin(timeSec * 4 + m.phase));
      ctx.fillStyle = `rgba(235, 248, 255, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx * cw, my * ch, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _renderSpeedLines(ctx, cw, ch, timeSec, level) {
    const cx = cw * 0.5;
    const cy = ch * 0.5;
    const maxR = Math.hypot(cx, cy) * 1.08;

    ctx.save();
    ctx.translate(cx, cy);
    for (const line of this.speedLineSeeds) {
      const flicker = 0.55 + 0.45 * Math.sin(timeSec * line.speed + line.angle * 7);
      const rIn = maxR * (line.inner - flicker * 0.06);
      const spread = (line.width / maxR) * 1.2;

      ctx.beginPath();
      ctx.moveTo(Math.cos(line.angle) * rIn, Math.sin(line.angle) * rIn);
      ctx.lineTo(Math.cos(line.angle - spread) * maxR, Math.sin(line.angle - spread) * maxR);
      ctx.lineTo(Math.cos(line.angle + spread) * maxR, Math.sin(line.angle + spread) * maxR);
      ctx.closePath();
      ctx.fillStyle = `rgba(241, 245, 249, ${(0.22 * level * flicker).toFixed(3)})`;
      ctx.fill();
    }
    ctx.restore();
  }

  _renderVignette(ctx, cw, ch, tensionLevel, timeSec) {
    const cx = cw * 0.5;
    const cy = ch * 0.5;
    const maxR = Math.hypot(cx, cy);
    const pulse = tensionLevel > 0.2 ? Math.sin(timeSec * 3.1) * 0.05 * tensionLevel : 0;
    const outerAlpha = clamp(lerp(0.32, 0.72, tensionLevel) + pulse, 0.25, 0.82);

    const grad = ctx.createRadialGradient(cx, cy, maxR * 0.44, cx, cy, maxR);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(3, 5, 10, ${outerAlpha.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cw, ch);
  }

  _renderSteppedPaperGrain(ctx, cw, ch, timeSec) {
    // 12fps stepped organic paper grain per paper-cut-motion skill
    const step = Math.floor(timeSec * 12);
    const ox = (step * 37) % 128;
    const oy = (step * 53) % 128;
    ctx.save();
    ctx.globalAlpha = 0.04;
    ctx.translate(-ox, -oy);
    const pat = ctx.createPattern(this._grainCanvas, 'repeat');
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(ox, oy, cw + 128, ch + 128);
    }
    ctx.restore();
  }

  _renderKineticSfxText(ctx, cw, ch, text, elapsedSec, isHeavy) {
    // 4-Beat Sakuga Lettering: spring slam in -> micro vibration -> shrink exit (never muddy opacity fade)
    const enter = springOvershoot(elapsedSec, 18, 0.45);
    const exitScale = elapsedSec > 1.0 ? Math.max(0, 1 - (elapsedSec - 1.0) / 0.32) : 1;
    const s = Math.max(0.01, enter * exitScale);
    if (s <= 0.02) return;

    const isPortrait = ch > cw;
    const fontSize = Math.round(clamp(cw * (isPortrait ? 0.052 : 0.04), 26, 52));
    const vib = isHeavy && elapsedSec < 0.35 ? Math.sin(elapsedSec * 90) * 4 * (1 - elapsedSec / 0.35) : 0;

    ctx.save();
    ctx.font = `900 ${fontSize}px "Cairo", "Tajawal", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    const textW = ctx.measureText(text).width;
    const safeHalfW = Math.min(cw * 0.44, textW * 0.55 + 24);
    const tx = clamp(cw * (isPortrait ? 0.24 : 0.14) + vib, safeHalfW, cw - safeHalfW);
    const ty = clamp(ch * (isPortrait ? 0.16 : 0.2), isPortrait ? 92 : 68, ch - 84);

    ctx.translate(tx, ty);
    ctx.rotate(-0.12);
    ctx.scale(s, s);

    // Subtle chromatic impact split on heavy slams
    if (isHeavy && elapsedSec < 0.24) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.fillText(text, -4, 0);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.65)';
      ctx.fillText(text, 4, 0);
    }

    ctx.lineWidth = Math.max(7, Math.round(fontSize * 0.2));
    ctx.strokeStyle = '#070a12';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  _renderBubbleZoomLoupe(ctx, img, iw, ih, bubble, idx, total) {
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const isPortrait = ch > cw;

    const sx = bubble.x * iw;
    const sy = bubble.y * ih;
    const sw = Math.max(20, bubble.w * iw);
    const sh = Math.max(20, bubble.h * ih);

    const edgePad = isPortrait ? 16 : 22;
    const framePad = isPortrait ? 8 : 10;
    const pillFontSize = isPortrait ? 15 : 12.5;
    const pillH = isPortrait ? 38 : 30;
    const pillGap = isPortrait ? 14 : 18;
    const topSafe = this.showHud ? (isPortrait ? 98 : 58) : edgePad;
    const bottomSafe = edgePad + pillH + pillGap + 8;

    const availW = Math.max(120, cw - (edgePad + framePad) * 2);
    const availH = Math.max(120, ch - topSafe - bottomSafe - framePad * 2);
    const maxW = availW * (isPortrait ? 0.94 : 0.68);
    const maxH = availH * (isPortrait ? 0.84 : 0.82);
    const maxZoom = isPortrait ? 3.2 : 2.6;

    const fit = Math.min(maxW / sw, maxH / sh, maxZoom);
    const dw = sw * fit;
    const dh = sh * fit;
    const bx = (cw - dw) * 0.5;
    const centeredBy = (ch - dh - pillGap - pillH) * 0.5;
    const minBy = topSafe + framePad;
    const maxBy = Math.max(minBy, ch - bottomSafe - dh - framePad);
    const by = clamp(centeredBy, minBy, maxBy);

    ctx.save();
    // Subtle dark dimmer behind the loupe
    ctx.fillStyle = 'rgba(4, 7, 14, 0.58)';
    ctx.fillRect(0, 0, cw, ch);

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(bx - framePad, by - framePad, dw + framePad * 2, dh + framePad * 2, isPortrait ? 16 : 18);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(bx, by, dw, dh, 12);
    ctx.clip();
    ctx.filter = 'contrast(1.12)';
    ctx.drawImage(img, sx, sy, sw, sh, bx, by, dw, dh);
    ctx.filter = 'none';
    ctx.restore();

    // Responsive helper pill underneath (never clips on 9:16 mobile!)
    const fullHint = `فقاعة ${idx + 1} / ${total}  •  اضغط Z للتالية أو Esc للإغلاق`;
    const compactHint = `فقاعة ${idx + 1} / ${total}  •  انقر للتالية`;
    ctx.font = `700 ${pillFontSize}px "Cairo", "Tajawal", sans-serif`;

    const maxPillW = cw - edgePad * 2;
    let hint = fullHint;
    if (ctx.measureText(hint).width + 28 > maxPillW) {
      hint = compactHint;
    }
    hint = truncateCanvasText(ctx, hint, maxPillW - 28);

    const hw = Math.min(maxPillW, ctx.measureText(hint).width + 28);
    const pillX = (cw - hw) * 0.5;
    const pillY = Math.min(ch - pillH - 12, by + dh + framePad + pillGap);

    ctx.fillStyle = 'rgba(8, 12, 22, 0.90)';
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, hw, pillH, 999);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(hint, cw * 0.5, pillY + pillH * 0.5);
    ctx.restore();
  }

  _renderCaption(ctx, cw, ch, text) {
    ctx.save();
    const isPortrait = ch > cw;
    const fontSize = Math.round(clamp(cw * (isPortrait ? 0.028 : 0.022), 17, 28));
    ctx.font = `700 ${fontSize}px "Cairo", "Tajawal", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const maxWidth = cw * (isPortrait ? 0.84 : 0.76);
    const words = text.split(/\s+/);
    const lines = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);

    const lineH = fontSize * 1.45;
    const boxH = lines.length * lineH + 20;
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const boxW = Math.min(cw - 24, widest + 40);
    const bx = (cw - boxW) * 0.5;
    const by = clamp(ch - boxH - (isPortrait ? 38 : 34), 64, ch - boxH - 14);

    ctx.fillStyle = 'rgba(8, 12, 20, 0.84)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    lines.forEach((line, i) => {
      ctx.fillText(line, cw * 0.5, by + 10 + lineH * (i + 0.5));
    });
    ctx.restore();
  }

  _renderHud(ctx, cw, ch, hud) {
    const {
      panel,
      displayPageNum,
      displayTotalPages,
      panelGlobalIdx,
      totalGlobalPanels,
      progress,
      transitionBlend = 0,
      readingMode,
    } = hud;

    const isPortrait = ch > cw;
    const margin = isPortrait ? 14 : 16;
    const pillH = isPortrait ? 36 : 28;
    const pageFontSize = isPortrait ? 16 : 13;
    const infoFontSize = isPortrait ? 15 : 12.5;
    const padX = isPortrait ? 14 : 13;

    ctx.save();

    // Right pill: Page counter (always crisp & inside bounds)
    const pageText = `صفحة ${displayPageNum} / ${displayTotalPages}`;
    ctx.font = `700 ${pageFontSize}px "Cairo", "Tajawal", sans-serif`;
    const pw = Math.min(cw - margin * 2, ctx.measureText(pageText).width + padX * 2);
    const pageX = cw - pw - margin;
    const pageY = margin;

    ctx.fillStyle = 'rgba(8, 12, 20, 0.72)';
    ctx.beginPath();
    ctx.roundRect(pageX, pageY, pw, pillH, 999);
    ctx.fill();
    ctx.fillStyle = 'rgba(241, 245, 249, 0.94)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pageText, pageX + pw * 0.5, pageY + pillH * 0.5);

    // Left/Stacked pill: Scene event label & ambience (auto-ellipsized & clipped so it NEVER overflows!)
    const envMeta = AMBIENCE_META[panel.ambience] || AMBIENCE_META.silence;
    const labelParts = [];
    if (panel.eventLabel) labelParts.push(panel.eventLabel);
    if (panel.ambience && panel.ambience !== 'silence') {
      labelParts.push(envMeta.icon ? `${envMeta.icon} ${envMeta.label}` : envMeta.label);
    }

    if (labelParts.length) {
      const rawInfo = labelParts.join('  •  ');
      ctx.font = `600 ${infoFontSize}px "Cairo", "Tajawal", sans-serif`;

      const sideAvailW = cw - pw - margin * 3;
      const useSecondRow = sideAvailW < (isPortrait ? 210 : 150);
      const maxInfoPillW = useSecondRow ? cw - margin * 2 : sideAvailW;
      const fittedText = truncateCanvasText(ctx, rawInfo, maxInfoPillW - padX * 2);

      if (fittedText) {
        const iwPill = Math.min(maxInfoPillW, ctx.measureText(fittedText).width + padX * 2);
        const infoX = useSecondRow ? cw - iwPill - margin : margin;
        const infoY = useSecondRow ? margin + pillH + 8 : margin;

        ctx.save();
        ctx.fillStyle = 'rgba(8, 12, 20, 0.72)';
        ctx.beginPath();
        ctx.roundRect(infoX, infoY, iwPill, pillH, 999);
        ctx.fill();
        ctx.clip();

        ctx.fillStyle = 'rgba(226, 232, 240, 0.95)';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(fittedText, infoX + iwPill - padX, infoY + pillH * 0.5);
        ctx.restore();
      }
    }

    // Bottom progress bar (glides continuously in both auto and scroll-scrub modes)
    const total = Math.max(1, totalGlobalPanels);
    const panelContribution =
      readingMode === 'scroll'
        ? clamp(progress * 0.78 + transitionBlend * 0.22, 0, 1)
        : readingMode === 'auto'
          ? clamp(progress, 0, 1)
          : 1;
    const overall = clamp((panelGlobalIdx + panelContribution) / total, 0, 1);
    const barH = isPortrait ? 4 : 3;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(0, ch - barH, cw, barH);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.fillRect(0, ch - barH, cw * overall, barH);

    ctx.restore();
  }

  _renderEmptyStage(ctx, cw, ch, text) {
    const grad = ctx.createRadialGradient(cw * 0.5, ch * 0.45, 20, cw * 0.5, ch * 0.5, cw * 0.65);
    grad.addColorStop(0, '#111827');
    grad.addColorStop(1, '#06090f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cw, ch);

    const fontSize = Math.round(clamp(cw * 0.032, 16, 24));
    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.font = `700 ${fontSize}px "Cairo", "Tajawal", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fitted = truncateCanvasText(ctx, text, cw - 40);
    ctx.fillText(fitted, cw * 0.5, ch * 0.5);
  }
}
