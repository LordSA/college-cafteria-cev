'use client';

export function CustomerLoadingScreen({
  message,
}: {
  message?: string;
}) {
  return (
    <div
      className="min-h-screen w-full bg-[#FFE680] dark:bg-[#12110E] text-[#1E0902] dark:text-[#F5EFEA] flex flex-col items-center justify-center px-6 select-none transition-colors duration-200"
      aria-label={message || 'loading'}
    >
      <div className="flex flex-col items-center text-center">
        <svg
          viewBox="0 0 420 270"
          className="w-28 sm:w-32 h-auto overflow-visible"
          role="img"
          aria-label="Cafeteria CEV Loading"
        >
          <defs>
            <linearGradient id="mugLiquidGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#FFA245" />
              <stop offset="100%" stopColor="#FF6B3D" />
            </linearGradient>
            <clipPath id="mugCavityClip">
              <path d="M 38 22 Q 38 14 46 14 L 288 14 Q 296 14 296 22 L 296 156 Q 296 240 212 240 L 122 240 Q 38 240 38 156 Z" />
            </clipPath>
          </defs>

          <g clipPath="url(#mugCavityClip)">
            <rect
              x="36"
              y="12"
              width="264"
              height="232"
              className="fill-white dark:fill-[#1D1B17]"
            />
            <path
              className="animate-mug-wave-back"
              fill="#F6BC86"
              d="M -60 146 Q 5 110 70 146 T 200 146 T 330 146 T 460 146 T 590 146 L 590 270 L -60 270 Z"
            />
            <path
              className="animate-mug-wave-front"
              fill="url(#mugLiquidGrad)"
              d="M -60 134 Q 5 112 70 134 T 200 134 T 330 134 T 460 134 T 590 134 L 590 270 L -60 270 Z"
            />
          </g>

          <path
            d="M 38 22 Q 38 14 46 14 L 288 14 Q 296 14 296 22 L 296 156 Q 296 240 212 240 L 122 240 Q 38 240 38 156 Z"
            fill="none"
            className="stroke-[#2F0E03] dark:stroke-[#F5EFEA]"
            strokeWidth="15"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <path
            d="M 298 76 L 346 76 Q 364 76 364 94 L 364 128 Q 364 166 292 178"
            fill="none"
            className="stroke-[#2F0E03] dark:stroke-[#F5EFEA]"
            strokeWidth="15"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <line
            x1="14"
            y1="248"
            x2="326"
            y2="248"
            className="stroke-[#2F0E03] dark:stroke-[#F5EFEA]"
            strokeWidth="15"
            strokeLinecap="round"
          />
          <line
            x1="360"
            y1="248"
            x2="394"
            y2="248"
            className="stroke-[#2F0E03] dark:stroke-[#F5EFEA]"
            strokeWidth="15"
            strokeLinecap="round"
          />
        </svg>

        <p className="font-agile mt-5 text-[22px] sm:text-2xl font-semibold tracking-normal text-[#1E0902] dark:text-[#F5EFEA]">
          loading ...
        </p>
      </div>
    </div>
  );
}
