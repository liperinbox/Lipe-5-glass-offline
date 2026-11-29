import React from 'react';

type HairStyle =
  | 'spiky'
  | 'afro'
  | 'curly'
  | 'mohawk'
  | 'bun'
  | 'bald'
  | 'bowl'
  | 'pigtails'
  | 'pompadour'
  | 'crown'
  | 'party'
  | 'chef'
  | 'beanie'
  | 'headphones'
  | 'catears'
  | 'halo'
  | 'horns'
  | 'propeller'
  | 'sidepart'
  | 'bob'
  | 'tophat';

type EyeStyle =
  | 'googly'
  | 'wink'
  | 'star'
  | 'heart'
  | 'dizzy'
  | 'shades'
  | 'monocle'
  | 'sleepy'
  | 'wide'
  | 'visor'
  | 'glasses'
  | 'pirate'
  | 'cyclops'
  | 'derpy';

type MouthStyle =
  | 'grin'
  | 'tongue'
  | 'stache'
  | 'whistle'
  | 'buck'
  | 'shocked'
  | 'smirk'
  | 'fangs'
  | 'beard'
  | 'kiss'
  | 'zigzag'
  | 'drool'
  | 'bubblegum'
  | 'goatee';

type ExtraStyle = 'none' | 'blush' | 'freckles' | 'bandaid' | 'sweat';

export interface FunnyHumanLogo {
  id: string;
  label: string;
  bg: string;
  skin: string;
  hairColor: string;
  hair: HairStyle;
  eyes: EyeStyle;
  mouth: MouthStyle;
  extra: ExtraStyle;
}

export const FUNNY_HUMAN_LOGOS: FunnyHumanLogo[] = [
  { id: 'funny-01', label: 'Googly Gus', bg: '#E0F4FF', skin: '#FFD5B4', hairColor: '#3B2F2F', hair: 'spiky', eyes: 'googly', mouth: 'grin', extra: 'blush' },
  { id: 'funny-02', label: 'Cool Shades', bg: '#BAE6FD', skin: '#F6C29B', hairColor: '#1E293B', hair: 'pompadour', eyes: 'shades', mouth: 'smirk', extra: 'none' },
  { id: 'funny-03', label: 'Mohawk Max', bg: '#E0F2FE', skin: '#EAB38F', hairColor: '#31b5ff', hair: 'mohawk', eyes: 'wide', mouth: 'tongue', extra: 'none' },
  { id: 'funny-04', label: 'Tongue Tina', bg: '#FCE7F3', skin: '#FFD9C0', hairColor: '#7C2D12', hair: 'pigtails', eyes: 'wink', mouth: 'tongue', extra: 'blush' },
  { id: 'funny-05', label: 'Nerd Nibbles', bg: '#EEF2FF', skin: '#FFE0BD', hairColor: '#451A03', hair: 'sidepart', eyes: 'glasses', mouth: 'buck', extra: 'freckles' },
  { id: 'funny-06', label: 'Pirate Pete', bg: '#FEF3C7', skin: '#E0A97E', hairColor: '#1F2937', hair: 'bald', eyes: 'pirate', mouth: 'stache', extra: 'bandaid' },
  { id: 'funny-07', label: 'Party Paul', bg: '#E0F7FF', skin: '#F9C9A7', hairColor: '#92400E', hair: 'party', eyes: 'star', mouth: 'grin', extra: 'blush' },
  { id: 'funny-08', label: 'Afro Andy', bg: '#DCFCE7', skin: '#A86E4B', hairColor: '#1C1917', hair: 'afro', eyes: 'googly', mouth: 'grin', extra: 'none' },
  { id: 'funny-09', label: 'Sleepy Sam', bg: '#F1F5F9', skin: '#FFD5B4', hairColor: '#475569', hair: 'bowl', eyes: 'sleepy', mouth: 'whistle', extra: 'sweat' },
  { id: 'funny-10', label: 'Starry Stella', bg: '#DBEAFE', skin: '#FCE0C8', hairColor: '#D97706', hair: 'bun', eyes: 'star', mouth: 'kiss', extra: 'blush' },
  { id: 'funny-11', label: 'Dizzy Dan', bg: '#EDE9FE', skin: '#F5C49E', hairColor: '#B45309', hair: 'curly', eyes: 'dizzy', mouth: 'zigzag', extra: 'sweat' },
  { id: 'funny-12', label: 'Monocle Monty', bg: '#E0F4FF', skin: '#FFE0BD', hairColor: '#64748B', hair: 'tophat', eyes: 'monocle', mouth: 'stache', extra: 'none' },
  { id: 'funny-13', label: 'Buck-Tooth Bob', bg: '#FEF9C3', skin: '#F2BC94', hairColor: '#78350F', hair: 'bowl', eyes: 'derpy', mouth: 'buck', extra: 'freckles' },
  { id: 'funny-14', label: 'Chef Charlie', bg: '#FFEDD5', skin: '#F7C9A6', hairColor: '#292524', hair: 'chef', eyes: 'wink', mouth: 'stache', extra: 'blush' },
  { id: 'funny-15', label: 'King Kevin', bg: '#FEF3C7', skin: '#E5AE85', hairColor: '#1E293B', hair: 'crown', eyes: 'wide', mouth: 'beard', extra: 'none' },
  { id: 'funny-16', label: 'Halo Hank', bg: '#E0F2FE', skin: '#FFD9C0', hairColor: '#B45309', hair: 'halo', eyes: 'heart', mouth: 'grin', extra: 'blush' },
  { id: 'funny-17', label: 'Cheeky Imp', bg: '#FFE4E6', skin: '#F6C29B', hairColor: '#ff0000', hair: 'horns', eyes: 'wink', mouth: 'fangs', extra: 'none' },
  { id: 'funny-18', label: 'Bubblegum Bea', bg: '#FCE7F3', skin: '#FFE0BD', hairColor: '#EC4899', hair: 'bob', eyes: 'wide', mouth: 'bubblegum', extra: 'blush' },
  { id: 'funny-19', label: 'Mustache Moe', bg: '#E0F4FF', skin: '#D99B72', hairColor: '#27272A', hair: 'bald', eyes: 'glasses', mouth: 'stache', extra: 'none' },
  { id: 'funny-20', label: 'Laser Leo', bg: '#CFFAFE', skin: '#F5C49E', hairColor: '#0F172A', hair: 'spiky', eyes: 'visor', mouth: 'smirk', extra: 'none' },
  { id: 'funny-21', label: 'Beanie Ben', bg: '#DBEAFE', skin: '#F8CAA7', hairColor: '#31b5ff', hair: 'beanie', eyes: 'sleepy', mouth: 'goatee', extra: 'none' },
  { id: 'funny-22', label: 'DJ Danny', bg: '#E0E7FF', skin: '#C58C64', hairColor: '#111827', hair: 'headphones', eyes: 'shades', mouth: 'grin', extra: 'none' },
  { id: 'funny-23', label: 'Cat-Ear Cleo', bg: '#FCE7F3', skin: '#FFE4CC', hairColor: '#312E81', hair: 'catears', eyes: 'wink', mouth: 'tongue', extra: 'blush' },
  { id: 'funny-24', label: 'Propeller Pat', bg: '#DCFCE7', skin: '#FFD5B4', hairColor: '#7C2D12', hair: 'propeller', eyes: 'googly', mouth: 'whistle', extra: 'freckles' },
  { id: 'funny-25', label: 'Shocked Sid', bg: '#FEE2E2', skin: '#F3BA91', hairColor: '#334155', hair: 'spiky', eyes: 'wide', mouth: 'shocked', extra: 'sweat' },
  { id: 'funny-26', label: 'Heart Hazel', bg: '#FFE4E6', skin: '#FFE0BD', hairColor: '#9A3412', hair: 'curly', eyes: 'heart', mouth: 'kiss', extra: 'blush' },
  { id: 'funny-27', label: 'Vampire Vic', bg: '#EDE9FE', skin: '#F1F5F9', hairColor: '#0F172A', hair: 'sidepart', eyes: 'monocle', mouth: 'fangs', extra: 'none' },
  { id: 'funny-28', label: 'Beardy Bruce', bg: '#E0F4FF', skin: '#E5AE85', hairColor: '#451A03', hair: 'beanie', eyes: 'derpy', mouth: 'beard', extra: 'none' },
  { id: 'funny-29', label: 'Pigtail Penny', bg: '#FEF3C7', skin: '#FFD9C0', hairColor: '#F59E0B', hair: 'pigtails', eyes: 'star', mouth: 'grin', extra: 'freckles' },
  { id: 'funny-30', label: 'Elvis Eddie', bg: '#BAE6FD', skin: '#F6C29B', hairColor: '#0F172A', hair: 'pompadour', eyes: 'wink', mouth: 'kiss', extra: 'none' },
  { id: 'funny-31', label: 'Band-Aid Brad', bg: '#E0F2FE', skin: '#EBB088', hairColor: '#57534E', hair: 'bald', eyes: 'derpy', mouth: 'smirk', extra: 'bandaid' },
  { id: 'funny-32', label: 'Sweaty Stu', bg: '#DCFCE7', skin: '#FFD5B4', hairColor: '#3F3F46', hair: 'sidepart', eyes: 'dizzy', mouth: 'zigzag', extra: 'sweat' },
  { id: 'funny-33', label: 'Wink Wendy', bg: '#E0F4FF', skin: '#C98F68', hairColor: '#1E1B4B', hair: 'bun', eyes: 'wink', mouth: 'bubblegum', extra: 'blush' },
  { id: 'funny-34', label: 'Derpy Dave', bg: '#FEF9C3', skin: '#F8CAA7', hairColor: '#92400E', hair: 'mohawk', eyes: 'derpy', mouth: 'drool', extra: 'none' },
  { id: 'funny-35', label: 'Bowl-Cut Billy', bg: '#E0E7FF', skin: '#FFE0BD', hairColor: '#292524', hair: 'bowl', eyes: 'glasses', mouth: 'grin', extra: 'freckles' },
  { id: 'funny-36', label: 'Bun Bella', bg: '#FCE7F3', skin: '#E8B18A', hairColor: '#4C1D95', hair: 'bun', eyes: 'glasses', mouth: 'smirk', extra: 'blush' },
  { id: 'funny-37', label: 'Shiny Bernie', bg: '#E0F7FF', skin: '#D99B72', hairColor: '#94A3B8', hair: 'bald', eyes: 'googly', mouth: 'beard', extra: 'none' },
  { id: 'funny-38', label: 'Freckles Fran', bg: '#FFEDD5', skin: '#FFE0BD', hairColor: '#EA580C', hair: 'curly', eyes: 'wide', mouth: 'buck', extra: 'freckles' },
  { id: 'funny-39', label: 'Smirk Sonny', bg: '#CFFAFE', skin: '#B57A54', hairColor: '#171717', hair: 'afro', eyes: 'shades', mouth: 'goatee', extra: 'none' },
  { id: 'funny-40', label: 'Kissy Kim', bg: '#FFE4E6', skin: '#FFD9C0', hairColor: '#1E293B', hair: 'bob', eyes: 'sleepy', mouth: 'kiss', extra: 'blush' },
  { id: 'funny-41', label: 'Zigzag Zack', bg: '#F1F5F9', skin: '#F5C49E', hairColor: '#0284C7', hair: 'spiky', eyes: 'dizzy', mouth: 'zigzag', extra: 'bandaid' },
  { id: 'funny-42', label: 'Drool Drew', bg: '#DCFCE7', skin: '#FFD5B4', hairColor: '#78350F', hair: 'propeller', eyes: 'sleepy', mouth: 'drool', extra: 'none' },
  { id: 'funny-43', label: 'Curly Carl', bg: '#E0F4FF', skin: '#E0A97E', hairColor: '#451A03', hair: 'curly', eyes: 'googly', mouth: 'whistle', extra: 'none' },
  { id: 'funny-44', label: 'Sally Smarts', bg: '#DBEAFE', skin: '#FFE0BD', hairColor: '#713F12', hair: 'sidepart', eyes: 'glasses', mouth: 'grin', extra: 'blush' },
  { id: 'funny-45', label: 'Brianna Bob', bg: '#EDE9FE', skin: '#C88D66', hairColor: '#0F172A', hair: 'bob', eyes: 'star', mouth: 'tongue', extra: 'none' },
  { id: 'funny-46', label: 'Cyclops Cy', bg: '#CCFBF1', skin: '#A7F3D0', hairColor: '#065F46', hair: 'mohawk', eyes: 'cyclops', mouth: 'fangs', extra: 'none' },
  { id: 'funny-47', label: 'Goatee Greg', bg: '#E0F2FE', skin: '#E5AE85', hairColor: '#1E293B', hair: 'headphones', eyes: 'monocle', mouth: 'goatee', extra: 'none' },
  { id: 'funny-48', label: 'Blushy Bo', bg: '#FCE7F3', skin: '#FFE4CC', hairColor: '#F43F5E', hair: 'catears', eyes: 'heart', mouth: 'whistle', extra: 'blush' },
  { id: 'funny-49', label: 'Top-Hat Tim', bg: '#FEF3C7', skin: '#F6C29B', hairColor: '#1E293B', hair: 'tophat', eyes: 'wink', mouth: 'grin', extra: 'none' },
  { id: 'funny-50', label: 'Super Sue', bg: '#BAE6FD', skin: '#FFD9C0', hairColor: '#31b5ff', hair: 'crown', eyes: 'visor', mouth: 'tongue', extra: 'blush' },
];

export function getFunnyHumanLogo(id?: string): FunnyHumanLogo {
  return FUNNY_HUMAN_LOGOS.find((item) => item.id === id) ?? FUNNY_HUMAN_LOGOS[0];
}

interface FunnyHumanAvatarProps {
  logoId?: string;
  className?: string;
}

export const FunnyHumanAvatar: React.FC<FunnyHumanAvatarProps> = ({
  logoId,
  className = 'w-12 h-12',
}) => {
  const cfg = getFunnyHumanLogo(logoId);

  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      {/* Background rounded square */}
      <rect width="64" height="64" rx="18" fill={cfg.bg} />

      {/* Back Hair Layer */}
      {cfg.hair === 'afro' && (
        <circle cx="32" cy="29" r="22" fill={cfg.hairColor} />
      )}
      {cfg.hair === 'pigtails' && (
        <g fill={cfg.hairColor}>
          <circle cx="11" cy="30" r="7" />
          <circle cx="53" cy="30" r="7" />
          <circle cx="16" cy="25" r="2.2" fill="#31b5ff" />
          <circle cx="48" cy="25" r="2.2" fill="#31b5ff" />
        </g>
      )}
      {cfg.hair === 'bob' && (
        <path
          d="M13 33 C13 14, 51 14, 51 33 L52 46 C47 48, 43 45, 43 42 L21 42 C21 45, 17 48, 12 46 Z"
          fill={cfg.hairColor}
        />
      )}
      {cfg.hair === 'bun' && (
        <g fill={cfg.hairColor}>
          <circle cx="32" cy="11" r="8" />
          <path d="M16 32 C16 16, 48 16, 48 32 Z" />
        </g>
      )}

      {/* Ears */}
      <circle cx="15" cy="35" r="4.2" fill={cfg.skin} />
      <circle cx="49" cy="35" r="4.2" fill={cfg.skin} />

      {/* Head */}
      <circle cx="32" cy="35" r="17" fill={cfg.skin} />

      {/* Front Hair / Hat Layer */}
      {cfg.hair === 'spiky' && (
        <path
          d="M15 30 L17 17 L23 22 L28 11 L33 21 L39 12 L43 22 L49 17 L49 30 C44 23, 20 23, 15 30 Z"
          fill={cfg.hairColor}
        />
      )}
      {cfg.hair === 'curly' && (
        <g fill={cfg.hairColor}>
          <circle cx="20" cy="20" r="6" />
          <circle cx="28" cy="17" r="6.5" />
          <circle cx="36" cy="17" r="6.5" />
          <circle cx="44" cy="20" r="6" />
          <circle cx="16" cy="26" r="4.5" />
          <circle cx="48" cy="26" r="4.5" />
        </g>
      )}
      {cfg.hair === 'mohawk' && (
        <path
          d="M27 22 L29 7 L32 13 L35 7 L37 22 Z"
          fill={cfg.hairColor}
        />
      )}
      {cfg.hair === 'bald' && (
        <ellipse cx="26" cy="23" rx="4" ry="1.8" fill="#FFFFFF" opacity="0.65" transform="rotate(-22 26 23)" />
      )}
      {cfg.hair === 'bowl' && (
        <path
          d="M14 31 C14 15, 50 15, 50 31 L47 28 L17 28 Z"
          fill={cfg.hairColor}
        />
      )}
      {cfg.hair === 'pompadour' && (
        <path
          d="M16 29 C14 14, 38 9, 49 17 C51 22, 49 27, 46 28 C38 22, 22 23, 16 29 Z"
          fill={cfg.hairColor}
        />
      )}
      {cfg.hair === 'sidepart' && (
        <path
          d="M15 31 C15 16, 49 16, 49 31 C45 25, 36 22, 25 25 C21 26, 17 28, 15 31 Z"
          fill={cfg.hairColor}
        />
      )}
      {cfg.hair === 'crown' && (
        <path
          d="M19 23 L17 11 L25 17 L32 8 L39 17 L47 11 L45 23 Z"
          fill="#F59E0B"
          stroke="#B45309"
          strokeWidth="1.3"
        />
      )}
      {cfg.hair === 'party' && (
        <g>
          <polygon points="32,6 22,22 42,22" fill="#31b5ff" />
          <circle cx="32" cy="6" r="2.8" fill="#F59E0B" />
          <line x1="25" y1="17" x2="39" y2="17" stroke="#FFFFFF" strokeWidth="2" />
        </g>
      )}
      {cfg.hair === 'chef' && (
        <g fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.2">
          <circle cx="24" cy="14" r="6" />
          <circle cx="32" cy="11" r="7" />
          <circle cx="40" cy="14" r="6" />
          <rect x="21" y="17" width="22" height="6" rx="2" />
        </g>
      )}
      {cfg.hair === 'beanie' && (
        <g>
          <path d="M15 27 C15 13, 49 13, 49 27 Z" fill={cfg.hairColor} />
          <rect x="14" y="23" width="36" height="5" rx="2.5" fill="#0284C7" />
          <circle cx="32" cy="12" r="3.5" fill="#0284C7" />
        </g>
      )}
      {cfg.hair === 'headphones' && (
        <g>
          <path d="M14 34 C14 14, 50 14, 50 34" fill="none" stroke="#0284C7" strokeWidth="3.5" />
          <rect x="10" y="29" width="6" height="12" rx="3" fill="#31b5ff" />
          <rect x="48" y="29" width="6" height="12" rx="3" fill="#31b5ff" />
        </g>
      )}
      {cfg.hair === 'catears' && (
        <g fill={cfg.hairColor}>
          <polygon points="17,24 19,10 28,19" />
          <polygon points="47,24 45,10 36,19" />
          <polygon points="19,21 20,13 25,18" fill="#F9A8D4" />
          <polygon points="45,21 44,13 39,18" fill="#F9A8D4" />
        </g>
      )}
      {cfg.hair === 'halo' && (
        <ellipse cx="32" cy="12" rx="13" ry="3.5" fill="none" stroke="#FBBF24" strokeWidth="2.8" />
      )}
      {cfg.hair === 'horns' && (
        <g fill="#ff0000">
          <path d="M20 21 Q15 11 23 11 Q23 16 25 20 Z" />
          <path d="M44 21 Q49 11 41 11 Q41 16 39 20 Z" />
        </g>
      )}
      {cfg.hair === 'propeller' && (
        <g>
          <path d="M16 26 C16 14, 48 14, 48 26 Z" fill="#31b5ff" />
          <line x1="32" y1="15" x2="32" y2="10" stroke="#0F172A" strokeWidth="2" />
          <ellipse cx="26" cy="10" rx="6" ry="1.8" fill="#F59E0B" />
          <ellipse cx="38" cy="10" rx="6" ry="1.8" fill="#ff0000" />
        </g>
      )}
      {cfg.hair === 'tophat' && (
        <g fill="#0F172A">
          <rect x="17" y="20" width="30" height="3.5" rx="1.5" />
          <rect x="22" y="7" width="20" height="14" rx="2" />
          <rect x="22" y="17" width="20" height="2.5" fill="#31b5ff" />
        </g>
      )}

      {/* Extras on cheeks / forehead */}
      {cfg.extra === 'blush' && (
        <g fill="#FB7185" opacity="0.45">
          <ellipse cx="20.5" cy="39.5" rx="3.3" ry="2" />
          <ellipse cx="43.5" cy="39.5" rx="3.3" ry="2" />
        </g>
      )}
      {cfg.extra === 'freckles' && (
        <g fill="#B45309" opacity="0.65">
          <circle cx="20" cy="39" r="0.9" />
          <circle cx="22.5" cy="40.5" r="0.9" />
          <circle cx="24" cy="38.8" r="0.9" />
          <circle cx="44" cy="39" r="0.9" />
          <circle cx="41.5" cy="40.5" r="0.9" />
          <circle cx="40" cy="38.8" r="0.9" />
        </g>
      )}
      {cfg.extra === 'bandaid' && (
        <g transform="rotate(-18 41 40)">
          <rect x="37" y="38" width="9" height="4.2" rx="1.5" fill="#FDE68A" stroke="#D97706" strokeWidth="0.7" />
          <circle cx="40" cy="40" r="0.5" fill="#B45309" />
          <circle cx="43" cy="40" r="0.5" fill="#B45309" />
        </g>
      )}
      {cfg.extra === 'sweat' && (
        <path d="M48 22 C51 26, 51 29, 48 29 C45 29, 45 26, 48 22 Z" fill="#31b5ff" />
      )}

      {/* Eyes Layer */}
      {cfg.eyes === 'googly' && (
        <g>
          <circle cx="25" cy="33" r="4.6" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.2" />
          <circle cx="26.5" cy="32" r="2" fill="#0F172A" />
          <circle cx="39" cy="33" r="4.2" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.2" />
          <circle cx="37.5" cy="34.2" r="2" fill="#0F172A" />
        </g>
      )}
      {cfg.eyes === 'wide' && (
        <g>
          <circle cx="25" cy="33" r="4.2" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.2" />
          <circle cx="25" cy="33" r="1.7" fill="#0F172A" />
          <circle cx="39" cy="33" r="4.2" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.2" />
          <circle cx="39" cy="33" r="1.7" fill="#0F172A" />
        </g>
      )}
      {cfg.eyes === 'derpy' && (
        <g>
          <circle cx="25" cy="33" r="4.4" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.2" />
          <circle cx="23" cy="33" r="1.9" fill="#0F172A" />
          <circle cx="39" cy="33" r="4.4" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.2" />
          <circle cx="41" cy="31.5" r="1.9" fill="#0F172A" />
        </g>
      )}
      {cfg.eyes === 'wink' && (
        <g>
          <circle cx="25" cy="33" r="2.4" fill="#0F172A" />
          <circle cx="25.8" cy="32.2" r="0.8" fill="#FFFFFF" />
          <path d="M35.5 33.5 Q39 30 42.5 33.5" fill="none" stroke="#0F172A" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      )}
      {cfg.eyes === 'sleepy' && (
        <g stroke="#0F172A" strokeWidth="2.2" strokeLinecap="round" fill="none">
          <path d="M21 33 Q25 36 29 33" />
          <path d="M35 33 Q39 36 43 33" />
        </g>
      )}
      {cfg.eyes === 'star' && (
        <g fill="#F59E0B" stroke="#B45309" strokeWidth="0.6">
          <polygon points="25,28 26.5,31.5 30,32 27.3,34.3 28,38 25,36 22,38 22.7,34.3 20,32 23.5,31.5" />
          <polygon points="39,28 40.5,31.5 44,32 41.3,34.3 42,38 39,36 36,38 36.7,34.3 34,32 37.5,31.5" />
        </g>
      )}
      {cfg.eyes === 'heart' && (
        <g fill="#ff0000">
          <path d="M25 37 C21 34, 20 30, 23 30 C24.2 30, 25 31.2, 25 31.2 C25 31.2, 25.8 30, 27 30 C30 30, 29 34, 25 37 Z" />
          <path d="M39 37 C35 34, 34 30, 37 30 C38.2 30, 39 31.2, 39 31.2 C39 31.2, 39.8 30, 41 30 C44 30, 43 34, 39 37 Z" />
        </g>
      )}
      {cfg.eyes === 'dizzy' && (
        <g stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" fill="none">
          <path d="M22 30 L28 36 M28 30 L22 36" />
          <path d="M36 30 L42 36 M42 30 L36 36" />
        </g>
      )}
      {cfg.eyes === 'shades' && (
        <g>
          <rect x="18" y="29" width="12" height="8" rx="2.5" fill="#0F172A" />
          <rect x="34" y="29" width="12" height="8" rx="2.5" fill="#0F172A" />
          <line x1="30" y1="32" x2="34" y2="32" stroke="#0F172A" strokeWidth="2.2" />
          <line x1="20" y1="31" x2="23" y2="35" stroke="#38BDF8" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="36" y1="31" x2="39" y2="35" stroke="#38BDF8" strokeWidth="1.2" strokeLinecap="round" />
        </g>
      )}
      {cfg.eyes === 'visor' && (
        <g>
          <rect x="17" y="29" width="30" height="7.5" rx="3.5" fill="#0284C7" stroke="#0F172A" strokeWidth="1.2" />
          <line x1="20" y1="32.5" x2="44" y2="32.5" stroke="#BAE6FD" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
      {cfg.eyes === 'glasses' && (
        <g>
          <circle cx="25" cy="33" r="2" fill="#0F172A" />
          <circle cx="39" cy="33" r="2" fill="#0F172A" />
          <circle cx="25" cy="33" r="5.2" fill="none" stroke="#0F172A" strokeWidth="1.8" />
          <circle cx="39" cy="33" r="5.2" fill="none" stroke="#0F172A" strokeWidth="1.8" />
          <line x1="30.2" y1="33" x2="33.8" y2="33" stroke="#0F172A" strokeWidth="1.8" />
        </g>
      )}
      {cfg.eyes === 'monocle' && (
        <g>
          <circle cx="25" cy="33" r="2.2" fill="#0F172A" />
          <circle cx="39" cy="33" r="2.2" fill="#0F172A" />
          <circle cx="39" cy="33" r="5.5" fill="none" stroke="#F59E0B" strokeWidth="2" />
          <line x1="44.5" y1="35" x2="46" y2="45" stroke="#F59E0B" strokeWidth="1.4" />
        </g>
      )}
      {cfg.eyes === 'pirate' && (
        <g>
          <circle cx="25" cy="33" r="2.3" fill="#0F172A" />
          <line x1="17" y1="26" x2="46" y2="35" stroke="#0F172A" strokeWidth="2" />
          <rect x="34" y="28.5" width="10" height="8.5" rx="3.5" fill="#0F172A" />
        </g>
      )}
      {cfg.eyes === 'cyclops' && (
        <g>
          <circle cx="32" cy="32" r="7" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.5" />
          <circle cx="32" cy="32" r="3" fill="#0F172A" />
          <circle cx="33.2" cy="30.8" r="1" fill="#FFFFFF" />
        </g>
      )}

      {/* Mouth / Facial Hair Layer */}
      {cfg.mouth === 'grin' && (
        <path d="M24 42 Q32 49 40 42 Z" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.5" strokeLinejoin="round" />
      )}
      {cfg.mouth === 'tongue' && (
        <g>
          <path d="M24 41 Q32 47 40 41" fill="none" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" />
          <path d="M29 44 C29 50, 35 50, 35 44 Z" fill="#FB7185" stroke="#0F172A" strokeWidth="1.2" />
        </g>
      )}
      {cfg.mouth === 'stache' && (
        <g>
          <path d="M20 43 C24 39, 30 40, 32 43 C34 40, 40 39, 44 43 C40 45, 34 45, 32 43.5 C30 45, 24 45, 20 43 Z" fill={cfg.hairColor} />
        </g>
      )}
      {cfg.mouth === 'whistle' && (
        <circle cx="33" cy="44" r="3.2" fill="#0F172A" />
      )}
      {cfg.mouth === 'buck' && (
        <g>
          <path d="M24 42 Q32 46 40 42" fill="none" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" />
          <rect x="29.2" y="43.5" width="2.7" height="3.2" rx="0.5" fill="#FFFFFF" stroke="#0F172A" strokeWidth="0.9" />
          <rect x="32.2" y="43.5" width="2.7" height="3.2" rx="0.5" fill="#FFFFFF" stroke="#0F172A" strokeWidth="0.9" />
        </g>
      )}
      {cfg.mouth === 'shocked' && (
        <ellipse cx="32" cy="44" rx="4.2" ry="5" fill="#0F172A" />
      )}
      {cfg.mouth === 'smirk' && (
        <path d="M26 44 Q34 45 39 41" fill="none" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" />
      )}
      {cfg.mouth === 'fangs' && (
        <g>
          <path d="M25 43 Q32 46 39 43" fill="none" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" />
          <polygon points="27,44 28.5,48.5 30,44" fill="#FFFFFF" stroke="#0F172A" strokeWidth="0.8" />
          <polygon points="34,44 35.5,48.5 37,44" fill="#FFFFFF" stroke="#0F172A" strokeWidth="0.8" />
        </g>
      )}
      {cfg.mouth === 'beard' && (
        <g>
          <path d="M17 39 C17 53, 47 53, 47 39 C43 43, 21 43, 17 39 Z" fill={cfg.hairColor} />
          <path d="M26 43 Q32 47 38 43" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
      {cfg.mouth === 'goatee' && (
        <g>
          <path d="M27 42 Q32 45 37 42" fill="none" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M28 46 L36 46 L32 53 Z" fill={cfg.hairColor} />
        </g>
      )}
      {cfg.mouth === 'kiss' && (
        <path d="M29 43 C31 41, 33 43, 31 44.5 C33 45.5, 31 47.5, 29 45.5" fill="none" stroke="#ff0000" strokeWidth="2.2" strokeLinecap="round" />
      )}
      {cfg.mouth === 'zigzag' && (
        <polyline points="24,44 27,42 30,45 34,42 37,45 40,43" fill="none" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {cfg.mouth === 'drool' && (
        <g>
          <path d="M25 43 Q32 46 39 42" fill="none" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" />
          <path d="M36 43 C36 48, 39.5 48, 39.5 43 Z" fill="#31b5ff" />
        </g>
      )}
      {cfg.mouth === 'bubblegum' && (
        <g>
          <circle cx="35" cy="45" r="5" fill="#F472B6" stroke="#DB2777" strokeWidth="1.1" />
          <circle cx="36.5" cy="43.5" r="1.2" fill="#FFFFFF" opacity="0.7" />
        </g>
      )}
    </svg>
  );
};
