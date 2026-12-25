export function hashBoardSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function BoardCardArt({
  boardId,
  accent,
  secondary,
  isDarkCard,
}: {
  boardId: string;
  accent: string;
  secondary: string;
  isDarkCard: boolean;
}) {
  const seed = hashBoardSeed(boardId);
  const tiltA = ((seed >> 3) % 7) - 10; // -10deg .. -4deg
  const tiltB = ((seed >> 6) % 7) + 4; // 4deg .. 10deg
  const tiltC = ((seed >> 9) % 5) - 2; // -2deg .. 2deg
  const flip = (seed >> 12) % 2 === 0;

  return (
    <div
      className="relative h-36 w-36 shrink-0 select-none"
      style={{
        filter:
          'drop-shadow(0 12px 28px rgba(255, 255, 255, 0.22)) drop-shadow(0 10px 24px rgba(0, 0, 0, 0.07))',
      }}
    >
      {/* Back tilted image card */}
      <div
        className="absolute top-5 left-1 h-22 w-20 rounded-xl border border-white/70 bg-white/95 p-1.5 transition-transform duration-300 group-hover:scale-[1.04]"
        style={{ transform: `rotate(${tiltA}deg)` }}
      >
        <div
          className="relative h-full w-full overflow-hidden rounded-lg"
          style={{ backgroundColor: secondary }}
        >
          <div
            className="absolute -right-2 -bottom-2 h-10 w-10 rounded-full opacity-90"
            style={{ backgroundColor: accent }}
          />
          <div className="absolute top-1.5 left-1.5 h-2 w-2 rounded-full bg-white/85" />
        </div>
      </div>

      {/* Center typography specimen card */}
      <div
        className={`absolute top-3 ${flip ? 'right-2' : 'left-9'} z-10 flex h-24 w-21 flex-col justify-between rounded-xl border border-white/80 bg-white p-2.5 transition-transform duration-300 group-hover:-translate-y-0.5`}
        style={{ transform: `rotate(${tiltC}deg)` }}
      >
        <div className="flex items-center justify-between">
          <span className="h-1.5 w-7 rounded-full bg-stone-200" />
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} />
        </div>
        <div className="text-2xl leading-none font-bold tracking-tight text-stone-800">Aa</div>
        <div className="flex gap-1">
          <span className="h-1.5 w-4 rounded-full" style={{ backgroundColor: accent }} />
          <span className="h-1.5 w-4 rounded-full" style={{ backgroundColor: secondary }} />
          <span className="h-1.5 w-3 rounded-full bg-stone-300" />
        </div>
      </div>

      {/* Foreground sticky note card */}
      <div
        className={`absolute bottom-1 ${flip ? 'left-5' : 'right-1'} z-20 flex h-15 w-20 flex-col gap-1.5 rounded-xl border border-amber-200/90 bg-amber-100 p-2 transition-transform duration-300 group-hover:translate-y-0.5`}
        style={{
          transform: `rotate(${tiltB}deg)`,
          opacity: isDarkCard ? 0.96 : 1,
        }}
      >
        <span className="h-1.5 w-9 rounded-full bg-amber-900/25" />
        <span className="h-1.5 w-12 rounded-full bg-amber-900/15" />
        <span className="h-1.5 w-7 rounded-full bg-amber-900/15" />
      </div>
    </div>
  );
}
