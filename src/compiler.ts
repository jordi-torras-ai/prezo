import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked, type Token, type Tokens } from 'marked';
import sanitizeHtml from 'sanitize-html';
import { parseHTML } from 'linkedom';
import { build } from 'esbuild';
import { writeLaunchers } from './launchers.js';
import type { Frame, PresentationConfig, TemplateDefinition, PlayerData, ImageArea, LogoConfig } from './types.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const builtinTemplates: Record<string, TemplateDefinition> = {
  section: { label: 'Section title', file: 'section.html', slots: ['main'] },
  text: { label: 'Title and text', file: 'text.html', slots: ['main'] },
  bullets: { label: 'Title and bullets', file: 'bullets.html', slots: ['main'] },
  table: { label: 'Title and table', file: 'table.html', slots: ['main'] },
  image: { label: 'Title and image', file: 'image.html', slots: ['main'] },
  'bullets-image': { label: 'Bullets left, image right', file: 'bullets-image.html', slots: ['main', 'aside'] },
  'image-bullets': { label: 'Image left, bullets right', file: 'image-bullets.html', slots: ['main', 'aside'] },
  'text-image': { label: 'Text and image', file: 'text-image.html', slots: ['main', 'aside'] },
  'table-image': { label: 'Table and image', file: 'table-image.html', slots: ['main', 'aside'] },
  comparison: { label: 'Two-column comparison', file: 'comparison.html', slots: ['main', 'aside'] },
  quote: { label: 'Quote and attribution', file: 'quote.html', slots: ['main'] },
  cards: { label: 'Cards or key figures', file: 'cards.html', slots: ['main'] },
};
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
function object(value: unknown, name: string): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name} must be an object.`);
  return value as Record<string, any>;
}
function string(value: unknown, name: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} must be a nonempty string.`);
  return value;
}
function number(value: unknown, name: string, fallback: number, min = -Infinity, max = Infinity): number {
  const n = value === undefined ? fallback : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) throw new Error(`${name} must be a number between ${min} and ${max}.`);
  return n;
}
function frame(value: unknown, name: string, defaults: Frame): Frame {
  const f = object(value ?? {}, name);
  return { x: number(f.x, `${name}.x`, defaults.x), y: number(f.y, `${name}.y`, defaults.y),
    width: number(f.width, `${name}.width`, defaults.width, 400, 30000), height: number(f.height, `${name}.height`, defaults.height, 300, 30000),
    rotation: number(f.rotation, `${name}.rotation`, defaults.rotation, -3600, 3600) };
}
export function validateConfig(input: unknown): PresentationConfig {
  const c = object(input, 'presentation.json');
  if (c.version !== 1) throw new Error('presentation.json version must be 1.');
  const title = string(c.title, 'title');
  const slideBackgroundOpacity = number(c.slideBackgroundOpacity, 'slideBackgroundOpacity', 1, 0, 1);
  if (!Array.isArray(c.slides) || c.slides.length === 0) throw new Error('slides must be a nonempty array.');
  const theme = c.theme ?? 'midnight';
  if (!['midnight', 'paper', 'forest'].includes(theme)) throw new Error(`Unknown theme: ${theme}`);
  if (c.branding !== undefined && typeof c.branding !== 'boolean') throw new Error('branding must be true or false.');
  if (c.tagline !== undefined && typeof c.tagline !== 'string') throw new Error('tagline must be a string (use an empty string to hide it).');
  let logo: LogoConfig | undefined;
  if (c.logo !== undefined && c.logo !== false) {
    const l = object(c.logo, 'logo');
    const position = l.position ?? 'top-right';
    if (!['top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(position)) throw new Error('logo.position must be top, bottom, left, right, or a corner such as top-right.');
    if (l.alt !== undefined && typeof l.alt !== 'string') throw new Error('logo.alt must be a string.');
    logo = { src: string(l.src, 'logo.src'), alt: l.alt ?? 'Presentation logo', position,
      width: number(l.width, 'logo.width', 140, 16, 800), margin: number(l.margin, 'logo.margin', 24, 0, 200) };
  }
  const custom: Record<string, TemplateDefinition> = {};
  for (const [id, raw] of Object.entries(object(c.templates ?? {}, 'templates'))) {
    if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error(`Invalid template ID: ${id}`);
    const t = object(raw, `templates.${id}`);
    if (!Array.isArray(t.slots) || !t.slots.length || t.slots.some((s: unknown) => typeof s !== 'string' || !/^[a-z][a-z0-9-]*$/.test(s)) || new Set(t.slots).size !== t.slots.length) throw new Error(`templates.${id}.slots must contain unique lowercase slot names.`);
    custom[id] = { label: string(t.label ?? id, `templates.${id}.label`), file: string(t.file, `templates.${id}.file`), slots: t.slots };
  }
  const templates = { ...builtinTemplates, ...custom };
  const ids = new Set<string>();
  const slides = c.slides.map((raw: unknown, i: number) => {
    const s = object(raw, `slides[${i}]`);
    const id = string(s.id, `slides[${i}].id`);
    if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(id) || ids.has(id)) throw new Error(`Slide ID must be unique and contain only letters, digits, _ or -: ${id}`);
    ids.add(id);
    const template = string(s.template, `${id}.template`);
    if (!Object.hasOwn(templates, template)) throw new Error(`Unknown template "${template}" on slide ${id}. Run prezo templates.`);
    if (s.attention !== undefined && (!Array.isArray(s.attention) || s.attention.some((v: unknown) => typeof v !== 'string') || new Set(s.attention).size !== s.attention.length)) throw new Error(`${id}.attention must be an array of unique attention IDs.`);
    const imageAreas: Record<string, ImageArea[]> = {};
    for (const [imageId, rawAreas] of Object.entries(object(s.imageAreas ?? {}, `${id}.imageAreas`))) {
      if (!Array.isArray(rawAreas) || !rawAreas.length) throw new Error(`${id}.imageAreas.${imageId} must be a nonempty array.`);
      const regionIds = new Set<string>();
      imageAreas[imageId] = rawAreas.map((rawArea, areaIndex) => {
        const name = `${id}.imageAreas.${imageId}[${areaIndex}]`;
        const area = object(rawArea, name);
        const regionId = string(area.id, `${name}.id`);
        if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(regionId) || regionIds.has(regionId)) throw new Error(`${name}.id must be unique within the image and use letters, digits, _ or -.`);
        regionIds.add(regionId);
        const x = number(area.x, `${name}.x`, NaN, 0, 100);
        const y = number(area.y, `${name}.y`, NaN, 0, 100);
        const width = number(area.width, `${name}.width`, NaN, Number.EPSILON, 100);
        const height = number(area.height, `${name}.height`, NaN, Number.EPSILON, 100);
        if (x + width > 100 || y + height > 100) throw new Error(`${name} extends outside the image. Coordinates and sizes are percentages from 0 to 100.`);
        return { id: regionId, label: string(area.label ?? regionId, `${name}.label`), x, y, width, height };
      });
    }
    return { id, source: string(s.source, `${id}.source`), template, frame: frame(s.frame, `${id}.frame`, { x: (i - (c.slides.length - 1) / 2) * 2200, y: 1200, width: 1600, height: 900, rotation: 0 }), backgroundOpacity: number(s.backgroundOpacity, `${id}.backgroundOpacity`, slideBackgroundOpacity, 0, 1), attention: s.attention, imageAreas };
  });
  const background = object(c.background ?? {}, 'background');
  if (background.image !== undefined) string(background.image, 'background.image');
  if (!['grid', 'dots', 'none'].includes(background.pattern ?? 'grid')) throw new Error('background.pattern must be grid, dots, or none.');
  if (!['fixed', 'canvas'].includes(background.mode ?? 'fixed')) throw new Error('background.mode must be fixed or canvas.');
  const transition = object(c.transition ?? {}, 'transition');
  const entrance = c.entrance === undefined || c.entrance === false ? undefined : object(c.entrance, 'entrance');
  if (!['context', 'direct'].includes(transition.betweenDetails ?? 'context')) throw new Error('transition.betweenDetails must be context or direct.');
  if (c.subtitle !== undefined && typeof c.subtitle !== 'string') throw new Error('subtitle must be a string.');
  // Include rotated slide corners and the fixed title composition in the default home view.
  let minX = -3100, maxX = 3100, minY = -1550, maxY = 350;
  for (const slide of slides) {
    const f = slide.frame, r = f.rotation * Math.PI / 180;
    const hw = (Math.abs(Math.cos(r)) * f.width + Math.abs(Math.sin(r)) * f.height) / 2;
    const hh = (Math.abs(Math.sin(r)) * f.width + Math.abs(Math.cos(r)) * f.height) / 2;
    minX = Math.min(minX, f.x - hw - 100); maxX = Math.max(maxX, f.x + hw + 100);
    minY = Math.min(minY, f.y - hh - 100); maxY = Math.max(maxY, f.y + hh + 100);
  }
  return { version: 1, title, subtitle: c.subtitle, theme, branding: c.branding ?? true, tagline: c.tagline ?? 'A DIFFERENT POINT OF VIEW', logo, slideBackgroundOpacity,
    background: { pattern: background.pattern ?? 'grid', image: background.image, mode: background.mode ?? 'fixed' },
    transition: { duration: number(transition.duration, 'transition.duration', 1100, 0, 10000), contextPause: number(transition.contextPause, 'transition.contextPause', 100, 0, 3000), betweenDetails: transition.betweenDetails ?? 'context' },
    ...(entrance ? { entrance: {
      duration: number(entrance.duration, 'entrance.duration', 450, 0, 5000),
      stagger: number(entrance.stagger, 'entrance.stagger', 180, 0, 3000),
    } } : {}),
    home: frame(c.home, 'home', { x: (minX + maxX) / 2, y: (minY + maxY) / 2, width: maxX - minX, height: maxY - minY, rotation: 0 }),
    slides, templates: custom };
}
const mime: Record<string, string> = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.woff2': 'font/woff2', '.woff': 'font/woff' };
async function embeddedAsset(href: string, directory: string): Promise<string> {
  if (/^data:image\/(?:png|jpeg|webp|gif|avif|svg\+xml);base64,/i.test(href)) return href;
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) throw new Error(`Use a local asset for offline export: ${href}`);
  const filename = path.resolve(directory, decodeURIComponent(href));
  const type = mime[path.extname(filename).toLowerCase()];
  if (!type) throw new Error(`Unsupported asset type: ${href}`);
  let buffer: Buffer;
  try { buffer = await readFile(filename); } catch { throw new Error(`Asset not found: ${filename}`); }
  if (type === 'image/svg+xml' && /<(?:script|foreignObject)\b|(?:href|src)\s*=\s*["']\s*(?!#|data:)|url\(\s*["']?\s*(?!#|data:)/i.test(buffer.toString())) throw new Error(`SVG must be self-contained without scripts or external resources: ${href}`);
  return `data:${type};base64,${buffer.toString('base64')}`;
}
function splitMarkdown(source: string, file: string, slots: string[]): { title: string; regions: Map<string, Token[]> } {
  const tokens = marked.lexer(source.replace(/^\uFEFF/, ''));
  let title = '', current = slots[0];
  const regions = new Map<string, Token[]>();
  for (const token of tokens) {
    if (token.type === 'heading' && token.depth === 1) {
      if (title) throw new Error(`${file}: use exactly one # slide title.`);
      title = token.text; continue;
    }
    if (token.type === 'heading' && token.depth === 2) {
      current = token.text.trim();
      if (!slots.includes(current)) throw new Error(`${file}: unknown region "${current}". Expected ${slots.join(', ')}. Use ### for visible subheadings.`);
      if (regions.has(current) && regions.get(current)!.some(t => t.type !== 'space')) throw new Error(`${file}: duplicate region "${current}".`);
      if (!regions.has(current)) regions.set(current, []);
      continue;
    }
    if (token.type !== 'space' || regions.has(current)) {
      if (!regions.has(current)) regions.set(current, []);
      regions.get(current)!.push(token);
    }
  }
  if (!title) throw new Error(`${file}: missing # slide title.`);
  for (const slot of slots) if (!regions.get(slot)?.some(t => t.type !== 'space')) throw new Error(`${file}: missing content for region "${slot}".`);
  // Reference links live on the original token list; preserve them for each region.
  for (const region of regions.values()) Object.assign(region, { links: tokens.links });
  return { title, regions };
}
async function renderRegion(tokens: Token[], directory: string, slot: string, cards: boolean): Promise<string> {
  await Promise.all(marked.walkTokens(tokens, async token => {
    if (token.type === 'image') token.href = await embeddedAsset(token.href, directory);
  }));
  const rendered = marked.parser(tokens as TokensList);
  const clean = sanitizeHtml(rendered, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img'],
    allowedAttributes: { ...sanitizeHtml.defaults.allowedAttributes, img: ['src', 'alt', 'title', 'width', 'height'], a: ['href', 'title'] },
    allowedSchemes: ['http', 'https', 'mailto'], allowedSchemesByTag: { img: ['data'] },
  });
  const { document } = parseHTML(`<div id="region">${clean}</div>`);
  const region = document.getElementById('region')!;
  region.querySelectorAll('a').forEach(a => { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); });
  // Paragraphs made entirely of images form one framed figure, with optional alt caption.
  region.querySelectorAll('p').forEach(p => {
    if (p.querySelector('img') && !p.textContent?.trim()) {
      const figure = document.createElement('figure'); figure.className = 'image-block';
      while (p.firstChild) figure.append(p.firstChild);
      const alt = figure.querySelector('img')?.getAttribute('alt');
      if (alt) { const caption = document.createElement('figcaption'); caption.textContent = alt; figure.append(caption); }
      p.replaceWith(figure);
    }
  });
  if (cards) {
    const grid = document.createElement('div'); grid.className = 'cards';
    let card: HTMLElement | null = null;
    for (const node of [...region.children]) {
      if (node.tagName === 'H3' || !card) { card = document.createElement('article') as unknown as HTMLElement; card.className = 'card'; grid.append(card); }
      card.append(node);
    }
    region.append(grid);
  }
  region.querySelectorAll('li').forEach(li => {
    const span = document.createElement('div'); span.className = 'bullet-content';
    for (const node of [...li.childNodes]) if (!(node.nodeType === 1 && ['UL', 'OL'].includes((node as unknown as HTMLElement).tagName))) span.append(node);
    li.prepend(span);
  });
  let i = 0;
  region.querySelectorAll('.card,.bullet-content,p,figure,table,blockquote,pre').forEach(node => {
    if (node.parentElement?.closest('.card,.bullet-content,figure,table,blockquote,pre')) return;
    node.setAttribute('data-attention', `${slot}-${++i}`);
  });
  return region.innerHTML;
}
type TokensList = ReturnType<typeof marked.lexer>;

export interface Compilation { html: string; config: PresentationConfig; stops: number; warnings: string[] }
export async function compile(directory: string): Promise<Compilation> {
  directory = path.resolve(directory);
  let raw: unknown;
  try { raw = JSON.parse(await readFile(path.join(directory, 'presentation.json'), 'utf8')); }
  catch (error) { throw new Error(`Cannot read presentation.json in ${directory}: ${(error as Error).message}`); }
  const config = validateConfig(raw);
  const templateDefs = { ...builtinTemplates, ...config.templates };
  const warnings: string[] = [];
  const slideHtml: string[] = [];
  const playerSlides: PlayerData['slides'] = [];
  let stops = 1;
  for (const [i, slide] of config.slides.entries()) {
    const file = path.resolve(directory, slide.source);
    const definition = templateDefs[slide.template];
    const source = await readFile(file, 'utf8').catch(() => { throw new Error(`Slide source not found: ${file}`); });
    const { title, regions } = splitMarkdown(source, slide.source, definition.slots);
    const values: Record<string, string> = { title: escapeHtml(title), number: String(i + 1).padStart(2, '0'), presentation: escapeHtml(config.title) };
    for (const [slot, tokens] of regions) values[slot] = await renderRegion(tokens, path.dirname(file), slot, slide.template === 'cards');
    const custom = Object.hasOwn(config.templates ?? {}, slide.template);
    const templatePath = custom ? path.resolve(directory, definition.file) : path.join(root, 'templates', definition.file);
    const template = await readFile(templatePath, 'utf8').catch(() => { throw new Error(`Template not found: ${templatePath}`); });
    const html = template.replace(/\{\{([a-z][a-z0-9-]*)\}\}/g, (_match, key: string) => {
      if (values[key] === undefined) throw new Error(`Unknown placeholder {{${key}}} in ${definition.file}`);
      return values[key];
    });
    const { document } = parseHTML(`<div id="content">${html}</div>`);
    const content = document.getElementById('content')!;
    for (const [imageId, areas] of Object.entries(slide.imageAreas ?? {})) {
      const figure = [...content.querySelectorAll('figure.image-block[data-attention]')].find(node => node.getAttribute('data-attention') === imageId);
      if (!figure || figure.querySelectorAll('img').length !== 1) throw new Error(`${slide.id}.imageAreas: "${imageId}" must refer to a standalone image stop containing exactly one image. Run prezo check without imageAreas to see the available IDs.`);
      const img = figure.querySelector('img')!;
      const surface = document.createElement('span');
      surface.className = 'image-surface';
      img.replaceWith(surface);
      surface.append(img);
      for (const area of areas) {
        const region = document.createElement('span');
        region.className = 'image-area';
        region.setAttribute('data-attention', `${imageId}:${area.id}`);
        region.setAttribute('data-image-area', 'true');
        region.setAttribute('role', 'img');
        region.setAttribute('aria-label', area.label);
        region.setAttribute('style', `left:${area.x}%;top:${area.y}%;width:${area.width}%;height:${area.height}%`);
        surface.append(region);
      }
    }
    const attention = [...content.querySelectorAll('[data-attention]')];
    if (slide.attention !== undefined) {
      const unknown = slide.attention.filter(id => !attention.some(el => el.getAttribute('data-attention') === id));
      if (unknown.length) throw new Error(`${slide.id}: unknown attention IDs ${unknown.join(', ')}. Available: ${attention.map(n => n.getAttribute('data-attention')).join(', ')}`);
      for (const node of attention) if (!slide.attention.includes(node.getAttribute('data-attention')!)) node.removeAttribute('data-attention');
      // Navigation order is stored separately; visual DOM order stays unchanged.
    }
    const f = slide.frame;
    const count = content.querySelectorAll('[data-attention]').length;
    stops += 1 + count;
    if (title.length > 75) warnings.push(`${slide.id}: long title; check that it fits the template.`);
    slideHtml.push(`<article id="slide-${slide.id}" class="slide layout-${slide.template}" aria-label="${escapeHtml(title)}" data-order="${escapeHtml(JSON.stringify(slide.attention ?? []))}" style="left:${f.x - f.width / 2}px;top:${f.y - f.height / 2}px;width:${f.width}px;height:${f.height}px;transform:rotate(${f.rotation}deg);--slide-background-opacity:${slide.backgroundOpacity}">${content.innerHTML}</article>`);
    playerSlides.push({ ...slide, title });
  }
  const player: PlayerData = { ...config, slides: playerSlides };
  const runtime = await build({ entryPoints: [path.join(root, 'src/player/player.ts')], bundle: true, write: false, format: 'iife', target: ['chrome100', 'firefox100', 'safari15.4'], minify: true });
  const css = await readFile(path.join(root, 'src/player/styles.css'), 'utf8');
  let customCSS = '';
  const cssFile = path.join(directory, 'theme.css');
  try { await access(cssFile); customCSS = await readFile(cssFile, 'utf8'); }
  catch { /* A local theme is optional. */ }
  const matches = [...customCSS.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)];
  for (const match of matches) {
    if (match[2].startsWith('#')) continue;
    customCSS = customCSS.replace(match[0], `url("${await embeddedAsset(match[2], directory)}")`);
  }
  if (/@import\b/i.test(customCSS)) throw new Error('theme.css cannot use @import; put all styles in this file for offline export.');
  const background = config.background.image ? await embeddedAsset(config.background.image, directory) : '';
  const backdropHtml = `<div id="backdrop"${background ? ` style="background-image:url('${background}')"` : ''}></div>`;
  const canvasBackground = config.background.mode === 'canvas';
  const canvasBackdropHtml = canvasBackground ? `<div id="canvas-background" class="canvas-background" data-pattern="${config.background.pattern}">${backdropHtml}</div>` : '';
  let logoHtml = '';
  if (config.logo) {
    const src = await embeddedAsset(config.logo.src, directory);
    if (!src.startsWith('data:image/')) throw new Error('logo.src must be a supported image file.');
    logoHtml = `<img id="presentation-logo" class="presentation-logo" data-position="${config.logo.position}" src="${src}" alt="${escapeHtml(config.logo.alt)}" draggable="false" style="--logo-width:${config.logo.width}px;--logo-margin:min(${config.logo.margin}px,10vw,10vh)">`;
  }
  const json = JSON.stringify(player).replace(/</g, '\\u003c');
  const icon = (body: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  const toolbarIcons = {
    next: icon('<path d="m9 6 6 6-6 6"/>'),
    previous: icon('<path d="m14 6-6 6 6 6"/>'),
    nextSlide: icon('<path d="m5 6 6 6-6 6m8-12 6 6-6 6"/>'),
    previousSlide: icon('<path d="m11 6-6 6 6 6m8-12-6 6 6 6"/>'),
    home: icon('<path d="m3 11 9-8 9 8M5 10v11h5v-7h4v7h5V10"/>'),
    overview: icon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h10M7 13h6"/>'),
    fullscreen: icon('<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>'),
    help: '?',
  };
  const helpRow = (label: string, description: string, symbol = '') =>
    `<dt><span class="help-icon" aria-hidden="true">${symbol}</span><span>${label}</span></dt><dd>${description}</dd>`;
  const helpRows = [
    helpRow('Next detail', '→ / ↓ / Page Down / Space / Enter', toolbarIcons.next),
    helpRow('Previous detail', '← / ↑ / Page Up / Backspace', toolbarIcons.previous),
    helpRow('Next slide', 'Double right arrow in the toolbar', toolbarIcons.nextSlide),
    helpRow('Previous slide', 'Double left arrow in the toolbar', toolbarIcons.previousSlide),
    helpRow('Return home', 'Home', toolbarIcons.home),
    helpRow('Show whole slide', 'Overview button in the toolbar', toolbarIcons.overview),
    helpRow('Last detail', 'End'),
    helpRow('Fullscreen', 'F · Escape to exit', toolbarIcons.fullscreen),
    helpRow('Jump to a slide or detail', 'Click or tap it on the canvas'),
    helpRow('Help', '? to open · Escape to close', toolbarIcons.help),
  ].join('\n');
  const brandingHeader = config.branding ? `<header class="topbar"><div class="brand"><span class="brand-symbol"></span>PREZO</div>${config.tagline.trim() ? `<span class="topbar-right">${escapeHtml(config.tagline)}</span>` : ''}</header>` : '';
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>${escapeHtml(config.title)} · Prezo</title><style>${css.replace(/<\/style/gi, '<\\/style')}\n${customCSS.replace(/<\/style/gi, '<\\/style')}</style></head>
<body data-theme="${config.theme}" data-ready="false">${brandingHeader}
<main id="viewport" data-pattern="${canvasBackground ? 'none' : config.background.pattern}" aria-label="Presentation canvas">${canvasBackground ? '' : backdropHtml}<div id="world">${canvasBackdropHtml}<section id="cover"><p class="eyebrow">A CANVAS FOR YOUR IDEAS</p><h1 class="cover-title${config.title.length > 24 ? ' long' : ''}">${escapeHtml(config.title)}</h1>${config.subtitle ? `<p class="cover-subtitle">${escapeHtml(config.subtitle)}</p>` : ''}<div class="cover-rule"></div></section>${slideHtml.join('\n')}</div>${logoHtml}</main>
<nav class="controls" aria-label="Presentation controls"><div class="progress"><div id="progress-fill"></div></div><div class="control-group"><button id="home" title="Return home (Home)" aria-label="Return home">${toolbarIcons.home}</button><button id="slide-overview" disabled title="Show whole slide" aria-label="Show whole slide">${toolbarIcons.overview}</button><button id="fullscreen" aria-label="Enter fullscreen (F)" aria-pressed="false" title="Fullscreen (F)">${toolbarIcons.fullscreen}</button><button id="help-button" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">${toolbarIcons.help}</button><button id="previous-slide" disabled aria-label="Previous slide" title="Previous slide">${toolbarIcons.previousSlide}</button><button id="previous" aria-label="Previous attention stop" title="Previous (← / ↑ / Page Up)">${toolbarIcons.previous}</button><button id="next" aria-label="Next attention stop" title="Next (→ / ↓ / Page Down)">${toolbarIcons.next}</button><button id="next-slide" aria-label="Next slide" title="Next slide">${toolbarIcons.nextSlide}</button></div></nav>
<div id="announcement" class="sr-only" aria-live="polite"></div><div id="notice" role="status"></div><dialog id="help" aria-label="Keyboard shortcuts"><dl>${helpRows}</dl><button id="close-help">Got it</button></dialog><noscript>This presentation needs JavaScript enabled for canvas navigation.</noscript><script type="application/json" id="prezo-data">${json}</script><script>${runtime.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
  return { html, config, stops, warnings };
}
export async function buildPresentation(directory: string, output?: string) {
  const result = await compile(directory);
  const filename = output ? path.resolve(output) : path.resolve(directory, 'dist/presentation.html');
  // Do not allow a mistaken --output to overwrite an authoring file.
  if (path.extname(filename).toLowerCase() !== '.html') throw new Error('Output must have an .html extension.');
  await mkdir(path.dirname(filename), { recursive: true });
  await writeFile(filename, result.html);
  const launchers = await writeLaunchers(filename);
  return { ...result, filename, launchers };
}
