export type IntroRect = { left: number; top: number; width: number; height: number };
export function introCardPosition(target: IntroRect | null, card: { width: number; height: number }, viewport: IntroRect) {
  const margin = 12, gap = 16;
  const minX = viewport.left + margin, minY = viewport.top + margin;
  const maxX = Math.max(minX, viewport.left + viewport.width - card.width - margin);
  const maxY = Math.max(minY, viewport.top + viewport.height - card.height - margin);
  const clampX = (x: number) => Math.max(minX, Math.min(maxX, x));
  const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
  if (!target) return { left: clampX(viewport.left + (viewport.width - card.width) / 2), top: clampY(viewport.top + (viewport.height - card.height) / 2) };
  const x = clampX(target.left + (target.width - card.width) / 2);
  const y = clampY(target.top + (target.height - card.height) / 2);
  if (target.top - gap - card.height >= minY) return { left: x, top: target.top - gap - card.height };
  if (target.top + target.height + gap <= maxY) return { left: x, top: target.top + target.height + gap };
  if (target.left - gap - card.width >= minX) return { left: target.left - gap - card.width, top: y };
  if (target.left + target.width + gap <= maxX) return { left: target.left + target.width + gap, top: y };
  return { left: x, top: target.top > viewport.top + viewport.height / 2 ? minY : maxY };
}
