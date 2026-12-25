import React from 'react';
import { cn } from '@/lib/utils';

interface SantaReindeerArtworkProps {
  /** Whether the scene is rendered over a dark surface (adjusts rim contrast & shadow) */
  isDarkMode?: boolean;
  /** Disable subtle leg stride / scarf motion (e.g. static banner thumbnail or reduced motion) */
  staticPose?: boolean;
  className?: string;
}

/**
 * Original high-resolution transparent-background vector illustration of
 * Santa Claus riding a mahogany-and-brass sleigh pulled by four mid-stride reindeer.
 *
 * Baseline orientation: left-to-right (+X, lead reindeer on the right, sleigh on the left).
 * Flip horizontally via CSS `scaleX(-1)` for right-to-left trajectories.
 * Zero rectangular background, zero external assets, crisp at 320px to 4K viewports.
 */
export const SantaReindeerArtwork: React.FC<SantaReindeerArtworkProps> = ({
  isDarkMode = false,
  staticPose = false,
  className,
}) => {
  const rimStroke = isDarkMode ? 'rgba(240, 212, 138, 0.38)' : 'rgba(16, 24, 19, 0.22)';
  const furStroke = isDarkMode ? 'rgba(255, 255, 255, 0.25)' : 'rgba(71, 85, 76, 0.36)';
  const reinColor = isDarkMode ? '#E7C878' : '#7C5A18';
  const antlerColor = isDarkMode ? '#A98462' : '#4E301B';

  return (
    <svg
      viewBox="0 0 640 210"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      data-testid="santa-reindeer-artwork"
      className={cn(
        'w-full h-auto block select-none pointer-events-none',
        !staticPose && 'mts-santa-svg-active',
        className
      )}
      style={{
        filter: isDarkMode
          ? 'drop-shadow(0 8px 18px rgba(0, 0, 0, 0.48)) drop-shadow(0 1px 2px rgba(214, 177, 94, 0.16))'
          : 'drop-shadow(0 8px 14px rgba(16, 24, 19, 0.22))',
      }}
    >
      {/* Harness reins linking sleigh front to all four reindeer collars */}
      <g stroke={reinColor} strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="M180 120 C226 124, 252 106, 286 98" strokeOpacity="0.92" />
        <path d="M180 120 C258 134, 316 112, 378 96" strokeOpacity="0.86" />
        <path d="M180 120 C295 142, 386 116, 468 92" strokeOpacity="0.8" />
        <path d="M180 120 C338 150, 462 122, 558 88" strokeOpacity="0.76" />
      </g>

      {/* Back row reindeer pair (subtle depth separation) */}
      <g className={cn(!staticPose && 'mts-reindeer-stride-b')} opacity="0.92">
        {/* Reindeer #2 (behind front pair, mid-rear) */}
        <g transform="translate(278, 36) scale(0.92)">
          {/* Antlers */}
          <path
            d="M84 44 C82 28, 74 20, 68 15 M78 30 C84 24, 88 18, 90 12 M72 23 C68 24, 64 22, 62 18"
            stroke={antlerColor}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <path
            d="M90 43 C93 29, 98 21, 104 17 M96 31 C102 27, 105 22, 106 18"
            stroke={antlerColor}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          {/* Back legs (extending back-left) */}
          <path d="M26 84 L12 102 L4 108" stroke="#4D2C18" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M36 86 L24 106 L17 115" stroke="#62381F" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          {/* Front legs (reaching forward-right) */}
          <path d="M68 82 L86 96 L96 101" stroke="#4D2C18" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M64 84 L80 103 L90 110" stroke="#62381F" strokeWidth="5.8" strokeLinecap="round" strokeLinejoin="round" />
          {/* Hooves */}
          <circle cx="3" cy="109" r="3" fill="#2A180D" />
          <circle cx="16" cy="116" r="3" fill="#2A180D" />
          <circle cx="97" cy="102" r="3" fill="#2A180D" />
          <circle cx="91" cy="111" r="3" fill="#2A180D" />
          {/* Tail */}
          <path d="M18 68 C10 64, 8 72, 14 75 Z" fill="#E6D2BC" />
          {/* Body */}
          <path
            d="M17 70 C24 56, 48 56, 66 57 C74 52, 79 44, 85 43 C92 42, 99 48, 103 52 C105 55, 103 60, 98 61 C92 62, 87 61, 82 65 C79 73, 73 84, 62 86 C48 89, 31 89, 21 82 C16 79, 14 74, 17 70 Z"
            fill="#693C21"
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          {/* Warm chest & underbelly shading */}
          <path
            d="M28 82 C42 86, 56 85, 67 79 C73 75, 76 68, 77 62 C70 72, 54 78, 28 82 Z"
            fill="#C7A27E"
            opacity="0.72"
          />
          {/* Crimson collar + brass bell */}
          <path d="M68 56 C73 61, 77 67, 79 73" stroke="#B4232F" strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="80" cy="75" r="3.6" fill="#D6B15E" stroke="#7A5A1A" strokeWidth="0.8" />
          {/* Ear & eye */}
          <path d="M81 47 C74 44, 72 48, 76 51" fill="#693C21" />
          <circle cx="91" cy="52" r="1.6" fill="#1C1410" />
          <ellipse cx="102.5" cy="54.5" rx="2.3" ry="1.9" fill="#2A180D" />
        </g>

        {/* Reindeer #4 (front-back lead wingman) */}
        <g transform="translate(460, 26) scale(0.95)">
          <path
            d="M84 44 C82 28, 74 20, 68 15 M78 30 C84 24, 88 18, 90 12 M72 23 C68 24, 64 22, 62 18"
            stroke={antlerColor}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <path
            d="M90 43 C93 29, 98 21, 104 17 M96 31 C102 27, 105 22, 106 18"
            stroke={antlerColor}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path d="M26 84 L11 101 L3 106" stroke="#4D2C18" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M36 86 L25 107 L18 115" stroke="#62381F" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M68 82 L88 94 L98 99" stroke="#4D2C18" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M64 84 L81 103 L91 109" stroke="#62381F" strokeWidth="5.8" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="2" cy="107" r="3" fill="#2A180D" />
          <circle cx="17" cy="116" r="3" fill="#2A180D" />
          <circle cx="99" cy="100" r="3" fill="#2A180D" />
          <circle cx="92" cy="110" r="3" fill="#2A180D" />
          <path d="M18 68 C10 64, 8 72, 14 75 Z" fill="#E6D2BC" />
          <path
            d="M17 70 C24 56, 48 56, 66 57 C74 52, 79 44, 85 43 C92 42, 99 48, 103 52 C105 55, 103 60, 98 61 C92 62, 87 61, 82 65 C79 73, 73 84, 62 86 C48 89, 31 89, 21 82 C16 79, 14 74, 17 70 Z"
            fill="#7A4728"
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path
            d="M28 82 C42 86, 56 85, 67 79 C73 75, 76 68, 77 62 C70 72, 54 78, 28 82 Z"
            fill="#D4B28E"
            opacity="0.72"
          />
          <path d="M68 56 C73 61, 77 67, 79 73" stroke="#B4232F" strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="80" cy="75" r="3.6" fill="#D6B15E" stroke="#7A5A1A" strokeWidth="0.8" />
          <path d="M81 47 C74 44, 72 48, 76 51" fill="#7A4728" />
          <circle cx="91" cy="52" r="1.6" fill="#1C1410" />
          <ellipse cx="102.5" cy="54.5" rx="2.3" ry="1.9" fill="#2A180D" />
        </g>
      </g>

      {/* Foreground reindeer pair (closest to viewer, richer detail) */}
      <g className={cn(!staticPose && 'mts-reindeer-stride-a')}>
        {/* Reindeer #1 (nearest sleigh) */}
        <g transform="translate(226, 62) scale(1)">
          {/* Antlers */}
          <path
            d="M84 44 C82 26, 73 17, 66 12 M78 29 C84 22, 88 16, 90 10 M72 22 C67 23, 63 20, 61 16"
            stroke={antlerColor}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M90 43 C94 27, 100 19, 106 14 M96 30 C102 26, 106 21, 108 16"
            stroke={antlerColor}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          {/* Rear legs */}
          <path d="M26 84 L12 103 L2 110" stroke="#5A331B" strokeWidth="6.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M36 86 L26 108 L18 118" stroke="#7C4A2B" strokeWidth="6.2" strokeLinecap="round" strokeLinejoin="round" />
          {/* Front legs */}
          <path d="M68 82 L88 94 L99 98" stroke="#5A331B" strokeWidth="6.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M64 84 L81 104 L92 111" stroke="#7C4A2B" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          {/* Hooves */}
          <circle cx="1" cy="111" r="3.2" fill="#2A180D" />
          <circle cx="17" cy="119" r="3.2" fill="#2A180D" />
          <circle cx="100" cy="99" r="3.2" fill="#2A180D" />
          <circle cx="93" cy="112" r="3.2" fill="#2A180D" />
          {/* Tail */}
          <path d="M18 68 C10 64, 7 72, 14 76 Z" fill="#EFE0CE" />
          {/* Body */}
          <path
            d="M17 70 C24 55, 48 56, 66 57 C74 52, 79 44, 85 43 C92 42, 99 48, 103 52 C105 55, 103 60, 98 61 C92 62, 87 61, 82 65 C79 73, 73 84, 62 86 C48 89, 31 89, 21 82 C16 79, 14 74, 17 70 Z"
            fill="#855131"
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          {/* Cream chest & belly */}
          <path
            d="M28 82 C42 86, 56 85, 67 79 C73 75, 76 68, 77 62 C70 72, 54 78, 28 82 Z"
            fill="#DFC2A0"
            opacity="0.78"
          />
          {/* Saddle blanket accent */}
          <path d="M35 58 C44 56, 54 57, 60 59 L58 67 C50 65, 41 65, 34 67 Z" fill="#14532D" />
          <path d="M34 67 C41 65, 50 65, 58 67" stroke="#D6B15E" strokeWidth="1.8" />
          {/* Crimson collar + brass bell */}
          <path d="M68 56 C73 61, 77 67, 79 73" stroke="#B4232F" strokeWidth="4.8" strokeLinecap="round" />
          <circle cx="80" cy="75" r="3.9" fill="#D6B15E" stroke="#7A5A1A" strokeWidth="0.9" />
          {/* Ear, eye & dark nose */}
          <path d="M81 47 C74 44, 72 48, 76 51" fill="#855131" />
          <circle cx="91" cy="52" r="1.7" fill="#1C1410" />
          <ellipse cx="102.5" cy="54.5" rx="2.5" ry="2" fill="#2A180D" />
        </g>

        {/* Lead Reindeer #3 (frontmost, subtle crimson nose) */}
        <g transform="translate(508, 44) scale(1.04)">
          <path
            d="M84 44 C81 24, 72 15, 64 10 M77 28 C84 21, 88 14, 90 8 M71 20 C66 21, 61 18, 59 14"
            stroke={antlerColor}
            strokeWidth="2.9"
            strokeLinecap="round"
          />
          <path
            d="M90 43 C94 26, 100 18, 108 13 M96 29 C103 24, 107 19, 109 14"
            stroke={antlerColor}
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <path d="M26 84 L12 103 L2 110" stroke="#5A331B" strokeWidth="6.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M36 86 L25 107 L17 117" stroke="#7C4A2B" strokeWidth="6.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M68 82 L88 94 L100 98" stroke="#5A331B" strokeWidth="6.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M64 84 L82 104 L93 111" stroke="#7C4A2B" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="1" cy="111" r="3.2" fill="#2A180D" />
          <circle cx="16" cy="118" r="3.2" fill="#2A180D" />
          <circle cx="101" cy="99" r="3.2" fill="#2A180D" />
          <circle cx="94" cy="112" r="3.2" fill="#2A180D" />
          <path d="M18 68 C10 64, 7 72, 14 76 Z" fill="#EFE0CE" />
          <path
            d="M17 70 C24 55, 48 56, 66 57 C74 52, 79 44, 85 43 C92 42, 99 48, 103 52 C105 55, 103 60, 98 61 C92 62, 87 61, 82 65 C79 73, 73 84, 62 86 C48 89, 31 89, 21 82 C16 79, 14 74, 17 70 Z"
            fill="#8D5635"
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path
            d="M28 82 C42 86, 56 85, 67 79 C73 75, 76 68, 77 62 C70 72, 54 78, 28 82 Z"
            fill="#E3C8A8"
            opacity="0.82"
          />
          <path d="M35 58 C44 56, 54 57, 60 59 L58 67 C50 65, 41 65, 34 67 Z" fill="#B4232F" />
          <path d="M34 67 C41 65, 50 65, 58 67" stroke="#D6B15E" strokeWidth="1.8" />
          <path d="M68 56 C73 61, 77 67, 79 73" stroke="#14532D" strokeWidth="4.8" strokeLinecap="round" />
          <circle cx="80" cy="75" r="3.9" fill="#D6B15E" stroke="#7A5A1A" strokeWidth="0.9" />
          <path d="M81 47 C74 44, 72 48, 76 51" fill="#8D5635" />
          <circle cx="91" cy="52" r="1.7" fill="#1C1410" />
          {/* Restrained classic Rudolph crimson nose (no harsh neon halo) */}
          <circle cx="103.5" cy="54" r="3.6" fill="#B4232F" />
          <circle cx="104.5" cy="52.8" r="1.1" fill="#FDE2E4" />
        </g>
      </g>

      {/* Santa's Sleigh & Santa Claus */}
      <g transform="translate(8, 36)">
        {/* Flowing Evergreen Gift Sack behind Santa */}
        <path
          d="M28 80 C18 68, 22 46, 36 42 C46 39, 54 44, 58 42 C63 40, 70 46, 70 58 L72 90 L30 92 Z"
          fill="#14532D"
          stroke={rimStroke}
          strokeWidth="1.2"
        />
        {/* Gift box peeking from sack */}
        <rect x="40" y="34" width="16" height="14" rx="2" fill="#D6B15E" stroke="#7A5A1A" strokeWidth="1" transform="rotate(-12 40 34)" />
        <path d="M48 33 L49.5 47" stroke="#B4232F" strokeWidth="2.5" transform="rotate(-12 48 40)" />
        {/* Wrapped gold tie on sack */}
        <path d="M31 54 C42 57, 52 57, 63 53" stroke="#D6B15E" strokeWidth="2.6" strokeLinecap="round" />

        {/* Subtle scarf flutter behind Santa */}
        <g className={cn(!staticPose && 'mts-santa-scarf')}>
          <path
            d="M84 62 C68 60, 56 53, 44 57 C52 63, 68 67, 84 66 Z"
            fill="#9E1F2A"
            stroke="#D6B15E"
            strokeWidth="0.9"
          />
        </g>

        {/* Santa torso & crimson coat */}
        <path
          d="M72 94 C71 76, 77 60, 92 56 C106 53, 120 62, 125 78 L128 96 Z"
          fill="#B4232F"
          stroke={rimStroke}
          strokeWidth="1.2"
        />
        {/* Coat white fur center trim & waist belt */}
        <path d="M108 59 C112 72, 113 84, 113 94" stroke="#F8FAF8" strokeWidth="5" strokeLinecap="round" />
        <path d="M74 82 C92 85, 110 84, 125 80" stroke="#1E1B18" strokeWidth="6" strokeLinecap="round" />
        <rect x="103" y="77" width="11" height="9" rx="1.5" fill="none" stroke="#D6B15E" strokeWidth="2.2" />

        {/* Santa gloved arm holding reins */}
        <path
          d="M98 66 C114 66, 130 72, 146 78"
          stroke="#B4232F"
          strokeWidth="11"
          strokeLinecap="round"
        />
        <path
          d="M140 76 L149 79"
          stroke="#F8FAF8"
          strokeWidth="9.5"
          strokeLinecap="round"
        />
        <circle cx="151" cy="80" r="5.5" fill="#1F1A17" />

        {/* Santa head, beard, glasses & classic fur-trimmed cap */}
        <circle cx="102" cy="48" r="11" fill="#F2C8AE" stroke={rimStroke} strokeWidth="0.8" />
        {/* Rosy cheek */}
        <circle cx="107" cy="50" r="2.6" fill="#E07A7A" opacity="0.55" />
        {/* Full fluffy beard & mustache */}
        <path
          d="M94 50 C92 61, 98 73, 108 75 C119 76, 124 66, 121 56 C117 51, 111 49, 105 51 Z"
          fill="#F8FAF8"
          stroke={furStroke}
          strokeWidth="1.2"
        />
        <path
          d="M104 51 C109 49, 114 50, 116 54 C112 55, 107 54, 104 52 Z"
          fill="#FFFFFF"
          stroke={furStroke}
          strokeWidth="0.8"
        />
        {/* Eye & round wire glasses */}
        <circle cx="107" cy="45" r="1.4" fill="#1C1410" />
        <circle cx="107" cy="45" r="3.4" stroke="#D6B15E" strokeWidth="1" fill="none" />
        {/* Hat body drooping back-left */}
        <path
          d="M91 44 C92 27, 108 26, 113 38 C104 37, 94 39, 91 44 Z"
          fill="#B4232F"
          stroke={rimStroke}
          strokeWidth="0.9"
        />
        <path d="M97 30 C82 28, 72 34, 65 44 C75 40, 86 38, 97 38 Z" fill="#B4232F" />
        {/* Hat fur brim & pom-pom */}
        <path
          d="M89 44 C97 39, 107 39, 114 42"
          stroke="#F8FAF8"
          strokeWidth="7.5"
          strokeLinecap="round"
        />
        <circle cx="64" cy="46" r="5.2" fill="#F8FAF8" stroke={furStroke} strokeWidth="1.1" />

        {/* Ornate Mahogany & Crimson Sleigh Body */}
        <path
          d="M10 82 C16 74, 24 80, 32 90 C44 102, 74 102, 104 96 C126 91, 144 82, 160 80 C168 79, 174 84, 170 92 C166 100, 158 106, 154 114 C148 126, 134 134, 108 135 L38 136 C20 135, 10 120, 8 98 C7 90, 7 86, 10 82 Z"
          fill="#7F1D2D"
          stroke={rimStroke}
          strokeWidth="1.4"
        />
        {/* Upper crimson sleigh panel */}
        <path
          d="M12 85 C20 82, 26 89, 34 96 C48 108, 78 108, 108 101 C129 96, 146 88, 160 85 C154 104, 138 118, 108 121 L38 121 C24 120, 16 109, 12 85 Z"
          fill="#B4232F"
        />
        {/* Warm gold sleigh trim scrollwork */}
        <path
          d="M10 83 C18 76, 26 83, 35 92 C48 104, 78 104, 108 97 C128 92, 146 83, 162 82 C168 81, 172 86, 168 92"
          stroke="#D6B15E"
          strokeWidth="3.2"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M36 122 C66 126, 108 125, 140 116"
          stroke="#F0D48A"
          strokeWidth="1.8"
          strokeLinecap="round"
          opacity="0.85"
        />
        {/* Gold side emblem */}
        <circle cx="88" cy="113" r="5" fill="#D6B15E" />
        <circle cx="88" cy="113" r="2.2" fill="#7F1D2D" />

        {/* Brass Sleigh Struts & Curved Runners */}
        <path d="M44 134 L40 150 M114 133 L118 148 M142 126 L146 144" stroke="#B8903D" strokeWidth="4" strokeLinecap="round" />
        <path
          d="M16 151 L136 148 C162 147, 176 135, 178 121 C179 113, 172 108, 166 112 C162 115, 163 121, 168 122"
          stroke="#D6B15E"
          strokeWidth="5.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <path
          d="M18 149.5 L136 146.5 C159 145.5, 172 135, 174 122"
          stroke="#F0D48A"
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
        />
      </g>
    </svg>
  );
};

export default SantaReindeerArtwork;
