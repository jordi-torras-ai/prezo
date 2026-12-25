export type Stop = { slide: number; element?: HTMLElement };

export function bindSlideJumps(stops: readonly Stop[], currentSlide: () => number, go: (stop: number) => void) {
  const overviews = stops.flatMap((stop, index) => stop.slide >= 0 && !stop.element ? [index] : []);
  const previous = document.querySelector<HTMLButtonElement>('#previous-slide')!;
  const next = document.querySelector<HTMLButtonElement>('#next-slide')!;

  function jump(direction: -1 | 1) {
    const target = overviews[currentSlide() + direction];
    if (target !== undefined) go(target);
  }
  previous.addEventListener('click', () => jump(-1));
  next.addEventListener('click', () => jump(1));

  return () => {
    const slide = currentSlide();
    previous.disabled = slide <= 0;
    next.disabled = slide >= overviews.length - 1;
  };
}
