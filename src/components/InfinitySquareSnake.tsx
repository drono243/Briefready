const INFINITY_SQUARE_SNAKE_BLOCKS = ['█', '▓', '▒', '░'] as const;

export interface InfinitySquareSnakeProps {
  className?: string;
  blocks?: readonly string[];
  label?: string;
  decorative?: boolean;
}

/**
 * Infinity Square Snake loader adapted from Loading UI:
 * https://loading-ui.com/docs/components/infinity-square-snake
 *
 * Keyframes and staggered animation delays live in src/index.css so the
 * component uses zero inline <style> tags or style attributes (CSP-safe)
 * and honors prefers-reduced-motion.
 */
export function InfinitySquareSnake({
  className = '',
  blocks = INFINITY_SQUARE_SNAKE_BLOCKS,
  label = 'Loading',
  decorative = false,
}: InfinitySquareSnakeProps) {
  const glyphs = INFINITY_SQUARE_SNAKE_BLOCKS.map(
    (_, index) => blocks[index] ?? INFINITY_SQUARE_SNAKE_BLOCKS[index],
  );

  return (
    <span
      role={decorative ? undefined : 'status'}
      aria-hidden={decorative ? 'true' : undefined}
      className={`infinity-square-snake relative inline-flex h-[5ch] w-[9ch] shrink-0 overflow-hidden font-mono text-xl leading-none text-current select-none ${className}`.trim()}
    >
      {glyphs.map((glyph, index) => (
        <span
          key={`${glyph}-${index}`}
          data-glyph-index={index}
          aria-hidden="true"
          className="infinity-square-snake-glyph pointer-events-none absolute top-0 left-0 flex h-[1ch] w-[1ch] items-center justify-center"
        >
          {glyph}
        </span>
      ))}
      {!decorative && <span className="sr-only">{label}</span>}
    </span>
  );
}
