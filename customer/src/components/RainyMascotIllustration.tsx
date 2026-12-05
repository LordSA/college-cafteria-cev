'use client';

import { useId } from 'react';
import { useTheme } from '../context/ThemeContext';

interface RainyMascotIllustrationProps {
  mood?: 'curious' | 'sad';
  className?: string;
}

export function RainyMascotIllustration({
  mood = 'curious',
  className = 'w-full h-auto drop-shadow-sm select-none',
}: RainyMascotIllustrationProps) {
  const { activeTheme } = useTheme();
  const uid = useId().replace(/:/g, '');
  const umbrellaGradId = `rainy-umb-${uid}`;
  const blobGradId = `rainy-blob-${uid}`;
  const whiskerColor = activeTheme === 'dark' ? '#d6d3d1' : '#292524';
  const isSad = mood === 'sad';

  return (
    <svg
      viewBox="0 0 360 400"
      className={className}
      role="img"
      aria-label={isSad ? 'Sad cat mascot under umbrella in rain' : 'Cat mascot under umbrella in rain'}
    >
      <defs>
        <linearGradient id={umbrellaGradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ff4b4b" />
          <stop offset="100%" stopColor="#ff7844" />
        </linearGradient>
        <linearGradient id={blobGradId} x1="0" y1="0" x2="0" y2="1">
          <stop
            offset="0%"
            stopColor={activeTheme === 'dark' ? '#ff5e3a' : '#ffe4d8'}
            stopOpacity={activeTheme === 'dark' ? '0.2' : '0.85'}
          />
          <stop
            offset="100%"
            stopColor={activeTheme === 'dark' ? '#ffa040' : '#fff0e6'}
            stopOpacity={activeTheme === 'dark' ? '0.1' : '0.75'}
          />
        </linearGradient>
      </defs>

      <rect x="65" y="135" width="230" height="230" rx="110" fill={`url(#${blobGradId})`} />

      <ellipse
        cx="180"
        cy="362"
        rx="82"
        ry="10"
        fill={activeTheme === 'dark' ? '#000000' : '#e7d5cc'}
        opacity="0.45"
      />

      <g fill="#ff7043" opacity="0.75">
        <path d="M135 28 C135 28 130 37 130 40 A5 5 0 0 0 140 40 C140 37 135 28 135 28 Z" />
        <path d="M172 18 C172 18 167 27 167 30 A5 5 0 0 0 177 30 C177 27 172 18 172 18 Z" />
        <path d="M215 32 C215 32 210 41 210 44 A5 5 0 0 0 220 44 C220 41 215 32 215 32 Z" />
        <path d="M155 56 C155 56 151 64 151 66 A4 4 0 0 0 159 66 C159 64 155 56 155 56 Z" />
        <path d="M196 62 C196 62 192 70 192 72 A4 4 0 0 0 200 72 C200 70 196 62 196 62 Z" />
        <path d="M238 66 C238 66 234 73 234 75 A4 4 0 0 0 242 75 C242 73 238 66 238 66 Z" />
        <path d="M118 74 C118 74 114 81 114 83 A4 4 0 0 0 122 83 C122 81 118 74 118 74 Z" />
      </g>

      <g>
        <path
          d={isSad ? 'M140 154 L125 128 L155 140 Z' : 'M142 150 L132 122 L156 138 Z'}
          fill="#57534e"
        />
        <path
          d={isSad ? 'M220 154 L235 128 L205 140 Z' : 'M218 150 L228 122 L204 138 Z'}
          fill="#57534e"
        />

        <path
          d="M112 248 C108 188 136 146 180 146 C224 146 252 188 248 248 C254 295 234 352 180 352 C126 352 106 295 112 248 Z"
          fill="#78716c"
        />

        <path
          d="M112 245 C98 258 96 286 108 302 C116 298 122 284 122 266 Z"
          fill="#57534e"
        />

        <ellipse cx="180" cy="278" rx="54" ry="64" fill="#fff7ed" />

        <path d="M150 244 Q158 234 166 244" fill="none" stroke="#ff7043" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M172 242 Q180 232 188 242" fill="none" stroke="#ff7043" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M194 244 Q202 234 210 244" fill="none" stroke="#ff7043" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M161 264 Q169 254 177 264" fill="none" stroke="#ff7043" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M183 264 Q191 254 199 264" fill="none" stroke="#ff7043" strokeWidth="3.5" strokeLinecap="round" />

        {isSad ? (
          <>
            <path d="M143 173 Q153 171 163 166" fill="none" stroke="#292524" strokeWidth="3" strokeLinecap="round" />
            <path d="M217 173 Q207 171 197 166" fill="none" stroke="#292524" strokeWidth="3" strokeLinecap="round" />

            <circle cx="154" cy="183" r="9.5" fill="#ffffff" />
            <circle cx="155" cy="185" r="4.5" fill="#1c1917" />
            <circle cx="153" cy="182" r="1.7" fill="#ffffff" />

            <circle cx="206" cy="183" r="9.5" fill="#ffffff" />
            <circle cx="205" cy="185" r="4.5" fill="#1c1917" />
            <circle cx="203" cy="182" r="1.7" fill="#ffffff" />

            <path
              d="M148 193 C148 193 144 198 144 200 A3.5 3.5 0 0 0 151 200 C151 198 148 193 148 193 Z"
              fill="#60a5fa"
              opacity="0.9"
            />
            <path
              d="M212 193 C212 193 209 198 209 200 A3.5 3.5 0 0 0 216 200 C216 198 212 193 212 193 Z"
              fill="#60a5fa"
              opacity="0.9"
            />

            <ellipse cx="180" cy="189" rx="5.5" ry="3.2" fill="#1c1917" />
            <path d="M172 200 Q180 193 188 200" fill="none" stroke="#292524" strokeWidth="2.8" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx="154" cy="182" r="9.5" fill="#ffffff" />
            <circle cx="155" cy="182" r="4" fill="#1c1917" />
            <circle cx="206" cy="182" r="9.5" fill="#ffffff" />
            <circle cx="205" cy="182" r="4" fill="#1c1917" />
            <ellipse cx="180" cy="187" rx="6" ry="3.5" fill="#1c1917" />
            <path d="M174 196 Q180 200 186 196" fill="none" stroke="#292524" strokeWidth="2.5" strokeLinecap="round" />
          </>
        )}

        <line x1="126" y1="184" x2="96" y2="178" stroke={whiskerColor} strokeWidth="2.5" strokeLinecap="round" />
        <line x1="124" y1="191" x2="94" y2="192" stroke={whiskerColor} strokeWidth="2.5" strokeLinecap="round" />
        <line x1="126" y1="198" x2="98" y2="205" stroke={whiskerColor} strokeWidth="2.5" strokeLinecap="round" />
        <line x1="234" y1="184" x2="264" y2="178" stroke={whiskerColor} strokeWidth="2.5" strokeLinecap="round" />
        <line x1="236" y1="191" x2="266" y2="192" stroke={whiskerColor} strokeWidth="2.5" strokeLinecap="round" />
        <line x1="234" y1="198" x2="262" y2="205" stroke={whiskerColor} strokeWidth="2.5" strokeLinecap="round" />

        <path d="M164 146 Q180 132 196 146 Q180 153 164 146 Z" fill="#16a34a" />
      </g>

      <g>
        <line x1="205" y1="90" x2="205" y2="212" stroke="#1c1917" strokeWidth="4" strokeLinecap="round" />
        <path
          d="M205 212 C205 224 192 224 192 214"
          fill="none"
          stroke="#1c1917"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M244 218 C240 206 226 194 205 198 C215 212 228 228 244 218 Z"
          fill="#57534e"
        />
        <path
          d="M114 144 C132 96 278 96 296 144 Q264 134 234 144 Q205 134 176 144 Q145 134 114 144 Z"
          fill={`url(#${umbrellaGradId})`}
        />
        <path
          d="M205 102 C182 110 176 128 176 144"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.35"
          strokeWidth="2.2"
        />
        <path
          d="M205 102 C228 110 234 128 234 144"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.35"
          strokeWidth="2.2"
        />
        <circle cx="205" cy="94" r="4" fill="#1c1917" />
      </g>
    </svg>
  );
}
