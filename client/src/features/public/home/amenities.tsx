// Cards of the "What makes it special" section. The owner can add, remove and edit cards in
// admin → Content. Stored as content blocks:
//   amenities.cards     JSON array of card ids, in display order (same in every language)
//   amenity.<id>.title  card title (per language)
//   amenity.<id>.body   card text (per language)
//   amenity.<id>.icon   a key of AMENITY_ICONS (same in every language)
// Shared keys are written to all locales at once by the admin. Until the list is saved, the
// built-in cards (AMENITY_KEYS) are shown with their texts from the translations.
import type { SvgIconComponent } from '@mui/icons-material';
import AcUnitIcon from '@mui/icons-material/AcUnit';
import BathtubIcon from '@mui/icons-material/Bathtub';
import BedIcon from '@mui/icons-material/Bed';
import BedtimeIcon from '@mui/icons-material/Bedtime';
import CelebrationIcon from '@mui/icons-material/Celebration';
import ChildFriendlyIcon from '@mui/icons-material/ChildFriendly';
import DeckIcon from '@mui/icons-material/Deck';
import DirectionsBikeIcon from '@mui/icons-material/DirectionsBike';
import FireplaceIcon from '@mui/icons-material/Fireplace';
import ForestIcon from '@mui/icons-material/Forest';
import HikingIcon from '@mui/icons-material/Hiking';
import HotTubIcon from '@mui/icons-material/HotTub';
import KayakingIcon from '@mui/icons-material/Kayaking';
import KitchenIcon from '@mui/icons-material/Kitchen';
import LandscapeIcon from '@mui/icons-material/Landscape';
import LocalCafeIcon from '@mui/icons-material/LocalCafe';
import LocalFireDepartmentIcon from '@mui/icons-material/LocalFireDepartment';
import LocalParkingIcon from '@mui/icons-material/LocalParking';
import NaturePeopleIcon from '@mui/icons-material/NaturePeople';
import OutdoorGrillIcon from '@mui/icons-material/OutdoorGrill';
import ParkIcon from '@mui/icons-material/Park';
import PetsIcon from '@mui/icons-material/Pets';
import PhishingIcon from '@mui/icons-material/Phishing';
import PoolIcon from '@mui/icons-material/Pool';
import SailingIcon from '@mui/icons-material/Sailing';
import SelfImprovementIcon from '@mui/icons-material/SelfImprovement';
import SpaIcon from '@mui/icons-material/Spa';
import TvIcon from '@mui/icons-material/Tv';
import WavesIcon from '@mui/icons-material/Waves';
import WbSunnyIcon from '@mui/icons-material/WbSunny';
import WifiIcon from '@mui/icons-material/Wifi';
import YardIcon from '@mui/icons-material/Yard';
import type { Lang } from '@/i18n/translations';

export const AMENITY_KEYS = ['fishing', 'bbq', 'tub', 'privacy', 'wildlife'] as const;
export type AmenityKey = (typeof AMENITY_KEYS)[number];

export const AMENITIES_LIST_KEY = 'amenities.cards';
export const MAX_AMENITY_CARDS = 12;
const CARD_ID = /^[a-z0-9]{1,24}$/i;

export const isBuiltInAmenity = (id: string): id is AmenityKey => (AMENITY_KEYS as readonly string[]).includes(id);

// Card ids from the stored list; the built-in cards while nothing (or something broken) is stored.
export function parseAmenityCards(json: string | undefined): string[] {
  if (!json) return [...AMENITY_KEYS];
  try {
    const list = JSON.parse(json) as unknown;
    if (!Array.isArray(list)) return [...AMENITY_KEYS];
    const ids = list.filter((x): x is string => typeof x === 'string' && CARD_ID.test(x));
    return [...new Set(ids)].slice(0, MAX_AMENITY_CARDS);
  } catch {
    return [...AMENITY_KEYS];
  }
}

export const newAmenityId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const amenityFieldKey = (id: string, part: 'title' | 'body' | 'icon') => `amenity.${id}.${part}`;

// Content keys that belong to the cards (kept out of the admin's "Other fields").
export const isAmenityBlockKey = (key: string) =>
  key === AMENITIES_LIST_KEY || /^amenity\.[^.]+\.(title|body|icon)$/.test(key);

// Icons the owner can pick for a card (stored by key, so renaming a label never breaks saved data).
export const AMENITY_ICONS: Record<string, { Icon: SvgIconComponent; label: Record<Lang, string> }> = {
  fishing: { Icon: PhishingIcon, label: { uk: 'Риболовля', en: 'Fishing' } },
  grill: { Icon: OutdoorGrillIcon, label: { uk: 'Гриль', en: 'Grill' } },
  hotTub: { Icon: HotTubIcon, label: { uk: 'Купіль', en: 'Hot tub' } },
  landscape: { Icon: LandscapeIcon, label: { uk: 'Краєвид', en: 'Landscape' } },
  pets: { Icon: PetsIcon, label: { uk: 'Тварини', en: 'Animals' } },
  kayak: { Icon: KayakingIcon, label: { uk: 'Каяк', en: 'Kayak' } },
  sailing: { Icon: SailingIcon, label: { uk: 'Човен', en: 'Boat' } },
  waves: { Icon: WavesIcon, label: { uk: 'Річка', en: 'River' } },
  forest: { Icon: ForestIcon, label: { uk: 'Ліс', en: 'Forest' } },
  park: { Icon: ParkIcon, label: { uk: 'Дерево', en: 'Tree' } },
  yard: { Icon: YardIcon, label: { uk: 'Подвір’я', en: 'Yard' } },
  deck: { Icon: DeckIcon, label: { uk: 'Тераса', en: 'Terrace' } },
  hiking: { Icon: HikingIcon, label: { uk: 'Прогулянки', en: 'Hiking' } },
  bike: { Icon: DirectionsBikeIcon, label: { uk: 'Велосипед', en: 'Bike' } },
  nature: { Icon: NaturePeopleIcon, label: { uk: 'Природа', en: 'Nature' } },
  spa: { Icon: SpaIcon, label: { uk: 'Спа', en: 'Spa' } },
  relax: { Icon: SelfImprovementIcon, label: { uk: 'Відпочинок', en: 'Relax' } },
  pool: { Icon: PoolIcon, label: { uk: 'Басейн', en: 'Pool' } },
  fireplace: { Icon: FireplaceIcon, label: { uk: 'Камін', en: 'Fireplace' } },
  fire: { Icon: LocalFireDepartmentIcon, label: { uk: 'Вогнище', en: 'Campfire' } },
  bed: { Icon: BedIcon, label: { uk: 'Ліжко', en: 'Bed' } },
  bath: { Icon: BathtubIcon, label: { uk: 'Ванна', en: 'Bath' } },
  kitchen: { Icon: KitchenIcon, label: { uk: 'Кухня', en: 'Kitchen' } },
  coffee: { Icon: LocalCafeIcon, label: { uk: 'Кава', en: 'Coffee' } },
  wifi: { Icon: WifiIcon, label: { uk: 'Wi-Fi', en: 'Wi-Fi' } },
  parking: { Icon: LocalParkingIcon, label: { uk: 'Парковка', en: 'Parking' } },
  tv: { Icon: TvIcon, label: { uk: 'Телевізор', en: 'TV' } },
  ac: { Icon: AcUnitIcon, label: { uk: 'Кондиціонер', en: 'Air conditioning' } },
  sun: { Icon: WbSunnyIcon, label: { uk: 'Сонце', en: 'Sun' } },
  night: { Icon: BedtimeIcon, label: { uk: 'Тиша вночі', en: 'Quiet nights' } },
  kids: { Icon: ChildFriendlyIcon, label: { uk: 'Для дітей', en: 'Kids' } },
  party: { Icon: CelebrationIcon, label: { uk: 'Свято', en: 'Celebration' } },
};

// Icon each card shows until the owner picks another one (new cards get FALLBACK_AMENITY_ICON).
export const FALLBACK_AMENITY_ICON = 'park';
export const DEFAULT_AMENITY_ICON: Record<AmenityKey, string> = {
  fishing: 'fishing',
  bbq: 'grill',
  tub: 'hotTub',
  privacy: 'landscape',
  wildlife: 'pets',
};

export const defaultAmenityIcon = (id: string) =>
  isBuiltInAmenity(id) ? DEFAULT_AMENITY_ICON[id] : FALLBACK_AMENITY_ICON;

// The icon component for a stored value, falling back to the card's default for an unknown/empty one.
export function amenityIcon(id: string, stored: string | undefined): SvgIconComponent {
  return (AMENITY_ICONS[stored ?? ''] ?? AMENITY_ICONS[defaultAmenityIcon(id)])!.Icon;
}
