import { fit, localFrame, shortestAngle, canvasBackgroundBounds, type Camera } from '../geometry.js';
import type { Frame, PlayerData } from '../types.js';
import { bindSlideJumps, type Stop } from './slide-jumps.js';

const data: PlayerData = JSON.parse(document.querySelector('#prezo-data')!.textContent!);
const viewport = document.querySelector<HTMLElement>('#viewport')!;
const world = document.querySelector<HTMLElement>('#world')!;
const progress = document.querySelector<HTMLElement>('#progress-fill')!;
const help = document.querySelector<HTMLDialogElement>('#help')!;
const notice = document.querySelector<HTMLElement>('#notice')!;
const slides = data.slides.map(s => document.getElementById(`slide-${s.id}`)!);
const stops: Stop[] = [{ slide: -1 }];
slides.forEach((slide, index) => {
  stops.push({ slide: index });
  const elements = [...slide.querySelectorAll<HTMLElement>('[data-attention]')];
  const order: string[] = JSON.parse(slide.dataset.order || '[]');
  if (order.length) elements.sort((a, b) => order.indexOf(a.dataset.attention!) - order.indexOf(b.dataset.attention!));
  elements.forEach(element => stops.push({ slide: index, element }));
});
let index = 0;
const updateSlideJumps = bindSlideJumps(stops, () => stops[index].slide, go);
let camera: Camera;
let token = 0;
let animating = false;
let lastViewport = { width: innerWidth, height: innerHeight };
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let entranceElements: HTMLElement[] = [];
let entranceAnimations: Animation[] = [];

function finishEntrance() {
  entranceAnimations.forEach(animation => animation.cancel());
  entranceAnimations = [];
  entranceElements.forEach(element => element.classList.remove('entrance-pending'));
  entranceElements = [];
}

function prepareEntrance(stop: Stop) {
  if (!data.entrance || reducedMotion.matches || stop.slide < 0 || stop.element) return;
  const candidates = [...slides[stop.slide].querySelectorAll<HTMLElement>(
    '.slot[data-attention], .slot .card, .slot li, .slot figure, .slot table, .slot blockquote, .slot pre, .slot p, .slot h2, .slot h3'
  )].filter(element => !element.closest('.sr-only'));
  entranceElements = candidates.filter(element => !candidates.some(parent => parent !== element && parent.contains(element)));
  entranceElements.forEach(element => element.classList.add('entrance-pending'));
}

function revealEntrance() {
  if (!data.entrance) return;
  entranceElements.forEach((element, position) => {
    element.classList.remove('entrance-pending');
    const animation = element.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: data.entrance!.duration,
      delay: position * data.entrance!.stagger,
      easing: 'ease-out',
      fill: 'both',
    });
    entranceAnimations.push(animation);
    void animation.finished.then(() => animation.cancel(), () => {});
  });
}

reducedMotion.addEventListener('change', () => { if (reducedMotion.matches) finishEntrance(); });

function dimensions() { return { width: viewport.clientWidth, height: viewport.clientHeight }; }
function boundsFor(element: HTMLElement, slide: HTMLElement) {
  let x = 0, y = 0;
  let node: HTMLElement | null = element;
  while (node && node !== slide) {
    x += node.offsetLeft; y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { x, y, width: element.offsetWidth, height: element.offsetHeight };
}
function frameFor(stop: Stop): Frame {
  if (stop.slide < 0) return data.home;
  const frame = data.slides[stop.slide].frame;
  if (!stop.element) return frame;
  if (stop.element.dataset.imageArea) {
    const bounds = boundsFor(stop.element, slides[stop.slide]);
    // Image details use their actual rectangle, without text legibility minimums.
    return { ...localFrame(frame, bounds), width: Math.max(1, bounds.width), height: Math.max(1, bounds.height) };
  }
  if (stop.element.tagName === 'LI') {
    // Measure the group's actual text, rather than the full-width list container.
    const parts = [...stop.element.querySelectorAll<HTMLElement>('.bullet-content')];
    if (parts.length) {
      const boxes = parts.map(part => boundsFor(part, slides[stop.slide]));
      const x = Math.min(...boxes.map(box => box.x));
      const y = Math.min(...boxes.map(box => box.y));
      return localFrame(frame, { x, y,
        width: Math.max(...boxes.map(box => box.x + box.width)) - x,
        height: Math.max(...boxes.map(box => box.y + box.height)) - y });
    }
  }
  return localFrame(frame, boundsFor(stop.element, slides[stop.slide]));
}
function sharedBulletGroup(before: Stop, after: Stop): HTMLElement | undefined {
  if (before.slide !== after.slide || !before.element || !after.element) return;
  let group = before.element.closest<HTMLElement>('li');
  while (group) {
    if (group.contains(after.element)) return group;
    group = group.parentElement?.closest<HTMLElement>('li') ?? null;
  }
}
function sharedImage(before: Stop, after: Stop): HTMLElement | undefined {
  if (before.slide !== after.slide || !before.element || !after.element) return;
  const image = before.element.closest<HTMLElement>('figure.image-block');
  if (image && image === after.element.closest('figure.image-block')) return image;
}
function targetFor(stop: Stop) {
  const screen = dimensions();
  const padding = Math.min(78, screen.width * .065, screen.height * .12);
  return fit(frameFor(stop), screen, padding, stop.element && !stop.element.dataset.imageArea ? 2.2 : Infinity);
}
function sizeCanvasBackground() {
  const sheet = document.querySelector<HTMLElement>('#canvas-background');
  if (!sheet) return;
  const bounds = canvasBackgroundBounds(stops.map(targetFor), dimensions());
  Object.assign(sheet.style, { left: `${bounds.x}px`, top: `${bounds.y}px`, width: `${bounds.width}px`, height: `${bounds.height}px` });
}
function paint(next: Camera) {
  camera = next;
  const { width, height } = dimensions();
  world.style.transform = `translate(${width / 2}px,${height / 2}px) scale(${next.scale}) rotate(${-next.angle}deg) translate(${-next.x}px,${-next.y}px)`;
}
function move(target: Camera, duration: number, generation: number): Promise<boolean> {
  if (generation !== token) return Promise.resolve(false);
  if (duration === 0 || reducedMotion.matches) { paint(target); return Promise.resolve(true); }
  const start = { ...camera };
  const finalAngle = shortestAngle(start.angle, target.angle);
  const started = performance.now();
  return new Promise(resolve => {
    function tick(now: number) {
      if (generation !== token) { resolve(false); return; }
      const t = Math.min(1, (now - started) / duration);
      const eased = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      paint({ x: start.x + (target.x - start.x) * eased, y: start.y + (target.y - start.y) * eased,
        angle: start.angle + (finalAngle - start.angle) * eased,
        scale: Math.exp(Math.log(start.scale) + (Math.log(target.scale) - Math.log(start.scale)) * eased) });
      if (t < 1) requestAnimationFrame(tick); else resolve(true);
    }
    requestAnimationFrame(tick);
  });
}
function updateUI() {
  const stop = stops[index];
  document.querySelectorAll('.is-focused').forEach(node => node.classList.remove('is-focused'));
  slides.forEach((slide, i) => {
    slide.classList.toggle('is-current', i === stop.slide);
    slide.classList.toggle('has-focus', i === stop.slide && !!stop.element);
  });
  stop.element?.classList.add('is-focused');
  document.body.dataset.view = stop.slide < 0 ? 'home' : stop.element ? 'element' : 'slide';
  document.body.dataset.stop = String(index);
  document.body.dataset.slide = stop.slide < 0 ? '' : data.slides[stop.slide].id;
  progress.style.width = `${index / (stops.length - 1) * 100}%`;
  document.querySelector<HTMLButtonElement>('#previous')!.disabled = index === 0;
  document.querySelector<HTMLButtonElement>('#slide-overview')!.disabled = !stop.element;
  updateSlideJumps();
  document.querySelector('#next')!.setAttribute('aria-label', index === stops.length - 1 ? 'Finish and return home' : 'Next attention stop');
  document.querySelector('#announcement')!.textContent = stop.slide < 0 ? data.title : `${data.slides[stop.slide].title}${stop.element ? ': ' + (stop.element.getAttribute('aria-label') ?? stop.element.textContent?.trim().slice(0, 150)) : ', overview'}`;
}
async function go(next: number, instant = false) {
  if (animating && !instant) return;
  const before = stops[index];
  index = next;
  const after = stops[index];
  finishEntrance();
  if (!instant && before.slide !== after.slide) prepareEntrance(after);
  const generation = ++token;
  animating = true;
  document.body.dataset.animating = 'true';
  updateUI();
  const duration = instant ? 0 : data.transition.duration;
  const showContext = before.element && !instant && (
    before.slide !== after.slide || (after.element && data.transition.betweenDetails !== 'direct')
  );
  if (showContext) {
    const group = sharedImage(before, after) ?? sharedBulletGroup(before, after);
    const overview = targetFor({ slide: before.slide, element: group });
    if (group?.tagName === 'LI') {
      // A short group's bounds can fit at the detail zoom limit; still pull back
      // enough to distinguish its context from either individual detail.
      overview.scale = Math.min(overview.scale, camera.scale * .8, targetFor(after).scale * .8);
    }
    if (!await move(overview, duration * .45, generation)) return;
    if (!reducedMotion.matches && data.transition.contextPause > 0) await new Promise(resolve => setTimeout(resolve, data.transition.contextPause));
  }
  if (!await move(targetFor(after), duration * (showContext ? .65 : 1), generation)) return;
  revealEntrance();
  animating = false;
  document.body.dataset.animating = 'false';
}
function next() { void go(index === stops.length - 1 ? 0 : index + 1); }
function previous() { if (index > 0) void go(index - 1); }
function home() { void go(0); }
function slideOverview() {
  const stop = stops[index];
  if (!stop.element || animating) return;
  void go(stops.findIndex(candidate => candidate.slide === stop.slide && !candidate.element));
}
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
    else throw new Error('not supported');
  } catch { notice.textContent = 'Fullscreen is unavailable here. You can still present in this window.'; setTimeout(() => notice.textContent = '', 5000); }
}
document.querySelector('#next')!.addEventListener('click', next);
document.querySelector('#previous')!.addEventListener('click', previous);
document.querySelector('#home')!.addEventListener('click', () => { if (!animating) void go(0); });
document.querySelector('#slide-overview')!.addEventListener('click', slideOverview);
document.querySelector('#fullscreen')!.addEventListener('click', fullscreen);
document.querySelector('#help-button')!.addEventListener('click', () => help.showModal());
document.querySelector('#close-help')!.addEventListener('click', () => help.close());
help.addEventListener('click', event => { if (event.target === help) help.close(); });
document.addEventListener('keydown', event => {
  const target = event.target instanceof HTMLElement ? event.target : document.body;
  if (target.matches('input,textarea,select,[contenteditable="true"]') || event.altKey || event.ctrlKey || event.metaKey) return;
  if (help.open) return;
  const key = event.key;
  if (key === 'Escape' && document.fullscreenElement) { event.preventDefault(); void document.exitFullscreen(); return; }
  if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'Home', 'End', 'f', 'F', '?'].includes(key)) {
    // Preserve ordinary keyboard activation of focused controls.
    if ((key === 'Enter' || key === ' ') && target.closest('button,a')) return;
    event.preventDefault();
    if (event.repeat) return;
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(key)) next();
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(key)) previous();
    else if (key === 'Home') home();
    else if (key === 'End') void go(stops.length - 1);
    else if (key.toLowerCase() === 'f') void fullscreen();
    else help.showModal();
  }
});
world.addEventListener('click', event => {
  const target = event.target as HTMLElement;
  if (target.closest('a') || animating) return;
  const element = target.closest<HTMLElement>('[data-attention]');
  const slide = target.closest<HTMLElement>('.slide');
  const found = stops.findIndex(stop => element ? stop.element === element : slide && !stop.element && slides[stop.slide] === slide);
  if (found >= 0) void go(found);
});
addEventListener('resize', () => {
  const size = dimensions();
  if (size.width === lastViewport.width && size.height === lastViewport.height) return;
  lastViewport = size;
  sizeCanvasBackground();
  void go(index, true);
});
document.addEventListener('fullscreenchange', () => {
  const active = !!document.fullscreenElement;
  document.querySelector('#fullscreen')!.setAttribute('aria-pressed', String(active));
  document.querySelector('#fullscreen')!.setAttribute('aria-label', active ? 'Exit fullscreen (F)' : 'Enter fullscreen (F)');
});

function inspectOverflow() {
  const overflowing = slides.filter(slide => {
    const regions = [...slide.querySelectorAll<HTMLElement>('.slot')];
    return regions.some(region => region.scrollHeight > region.clientHeight + 3 || region.scrollWidth > region.clientWidth + 3);
  });
  if (overflowing.length) {
    notice.textContent = `Content exceeds its layout on ${overflowing.length} slide(s). Shorten the content or choose a larger frame.`;
    console.warn('Prezo layout overflow:', overflowing.map(s => s.id));
  }
  document.body.dataset.overflow = String(overflowing.length);
}
async function start() {
  await document.fonts.ready;
  await Promise.all([...document.images].map(img => img.complete ? Promise.resolve() : new Promise(resolve => { img.onload = resolve; img.onerror = resolve; })));
  sizeCanvasBackground();
  paint(targetFor(stops[0]));
  updateUI();
  inspectOverflow();
  document.body.dataset.ready = 'true';
  document.body.dataset.animating = 'false';
}
void start();
