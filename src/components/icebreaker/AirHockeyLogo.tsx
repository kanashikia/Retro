import React from 'react';

/**
 * The air-hockey logo: a tilted mini rink with both paddles and the puck, and the AIR HOCKEY
 * wordmark. The same drawing as the game's own logo (air-hockey's logo()), kept here so the lobby
 * shows it without loading the game's chunk.
 */
const AirHockeyLogo: React.FC<{ className?: string; title?: string }> = ({ className, title = 'Air Hockey' }) => (
  <svg viewBox="0 0 320 120" className={className} role="img" aria-label={title}>
    <g transform="rotate(-6 60 60)" fill="none" strokeWidth="3">
      <rect x="8" y="22" width="104" height="76" rx="22" fill="#e6f4fc" stroke="#2a7de1" strokeWidth="4" />
      <path d="M60 24v72M8 46h6v28H8m104-28h-6v28h6" stroke="#e8384f" />
      <circle cx="60" cy="60" r="13" stroke="#2a7de1" />
      <path d="M38 58l22-6" stroke="#fc3" strokeWidth="6" strokeLinecap="round" opacity=".5" />
      <g strokeWidth="7">
        <circle cx="30" cy="70" r="7.5" fill="#b3172e" stroke="#e8384f" />
        <circle cx="92" cy="48" r="7.5" fill="#15803d" stroke="#22c55e" />
      </g>
      <circle cx="66" cy="54" r="7" fill="#1d2430" stroke="#fc3" strokeWidth="2" />
    </g>
    <g fontFamily="system-ui,sans-serif" fontWeight="900" fontStyle="italic" fontSize="40">
      <text x="128" y="58" fill="#2a7de1">AIR</text>
      <text x="128" y="98" fill="#e8384f">HOCKEY</text>
    </g>
  </svg>
);

export default AirHockeyLogo;
