import type { Frame } from './types.js';
export interface Camera { x: number; y: number; angle: number; scale: number }
export function fit(frame: Frame, viewport: { width: number; height: number }, padding = 64, maxScale = Infinity): Camera {
  return { x: frame.x, y: frame.y, angle: frame.rotation,
    scale: Math.max(0.001, Math.min(maxScale, Math.max(1, viewport.width - padding * 2) / frame.width, Math.max(1, viewport.height - padding * 2) / frame.height)) };
}
export function localFrame(slide: Frame, box: { x: number; y: number; width: number; height: number }): Frame {
  const angle = slide.rotation * Math.PI / 180;
  const dx = box.x + box.width / 2 - slide.width / 2;
  const dy = box.y + box.height / 2 - slide.height / 2;
  return { x: slide.x + Math.cos(angle) * dx - Math.sin(angle) * dy,
    y: slide.y + Math.sin(angle) * dx + Math.cos(angle) * dy,
    width: Math.max(360, box.width), height: Math.max(150, box.height), rotation: slide.rotation };
}
export function shortestAngle(from: number, to: number): number { return from + ((to - from + 180) % 360 + 360) % 360 - 180; }

export function canvasBackgroundBounds(cameras: Camera[], viewport: { width: number; height: number }) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const camera of cameras) {
    // Bounding circles cover every rotation; extra space accommodates the
    // player's 20% pullback around groups without exposing a sheet edge.
    const radius = Math.hypot(viewport.width, viewport.height) / (2 * camera.scale * .8);
    left = Math.min(left, camera.x - radius); right = Math.max(right, camera.x + radius);
    top = Math.min(top, camera.y - radius); bottom = Math.max(bottom, camera.y + radius);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}
