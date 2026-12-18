const mealKinds = {
  ful_medames: 'stew',
  ful_tomato_onion: 'stew',
  ful_tahini: 'stew',
  taameya: 'falafel',
  shakshuka: 'eggs',
  cheese_stuffed_tomatoes: 'vegetables',
  eggs_cheese_plate: 'eggs',
  koshari: 'koshari',
  fasting_koshari: 'koshari',
  molokhia_chicken_rice: 'stew',
  bamia_beef_rice: 'stew',
  fasolia_beef_rice: 'stew',
  mesaqaa: 'vegetables',
  macarona_bechamel: 'pasta',
  bisella_carrots_rice: 'stew',
  fried_tilapia_rice: 'fish',
  potato_beef_tray_rice: 'rice',
  mahshi_kousa: 'vegetables',
  hawawshi: 'sandwich',
  lentil_soup: 'soup',
  bessara: 'stew',
  baba_ghanoug: 'dip',
  eggah: 'eggs',
  cheese_salad: 'salad',
  yogurt_banana: 'snack',
  tuna_sandwich: 'sandwich',
  keto_eggs_cheese: 'eggs',
  keto_shakshuka: 'eggs',
  keto_cheese_omelette: 'eggs',
  grilled_chicken_salad: 'salad',
  kofta_salad: 'meat',
  grilled_tilapia_salad: 'fish',
  bamia_beef_no_rice: 'stew',
  molokhia_chicken_no_rice: 'stew',
  keto_cheese_salad: 'salad',
  keto_tuna_salad: 'salad',
  keto_baba_ghanoug: 'dip',
  yogurt_cucumber: 'snack',
  pasta_tomato_sauce: 'pasta',
  rice_lentils: 'koshari',
  potato_tray_veg_rice: 'rice',
  fasolia_veg_rice: 'stew',
  tayyibat_potatoes_ghee: 'vegetables',
  tayyibat_fried_potatoes: 'vegetables',
  banana_tahini: 'snack',
  rice_boiled_beef: 'rice',
  rice_minced_beef: 'rice',
  potato_beef_plain: 'meat',
  mashed_potatoes_ghee: 'vegetables',
  potatoes_minced_beef: 'meat',
  bananas_plate: 'snack',
  eggs_tuna_plate: 'eggs',
  chicken_rice_big: 'rice',
  kofta_yogurt: 'meat',
  fasting_bamia_rice: 'stew',
  fasting_molokhia_rice: 'stew',
  fasting_mahshi_kousa: 'vegetables',
  fasting_bisella_rice: 'stew',
  fasting_hummus_tahini: 'dip',
};

function getMealKind(meal) {
  const key = String(meal?.key || '').toLowerCase();
  if (mealKinds[key]) return mealKinds[key];

  const words = [meal?.name, meal?.nameAr].filter(Boolean).join(' ').toLowerCase();
  if (/koshari|كشري/.test(words)) return 'koshari';
  if (/noodle|peanut noodle/.test(words)) return 'noodles';
  if (/pasta|macarona|مكرونة/.test(words)) return 'pasta';
  if (/rice|رز|أرز/.test(words)) return 'rice';
  if (/lentil soup|soup|شوربة|عدس/.test(words)) return 'soup';
  if (/egg|omelette|omelet|shakshuka|toast|بيض|شكشوكة|عجة/.test(words)) return 'eggs';
  if (/fish|tilapia|سمك|بلطي/.test(words)) return 'fish';
  if (/foul|ful|bean|فول|لوبيا|فاصوليا/.test(words)) return 'stew';
  if (/sandwich|hawawshi|سندوتش|حواوشي/.test(words)) return 'sandwich';
  if (/oat|porridge|شوفان/.test(words)) return 'oats';
  if (/chicken|دجاج|فراخ/.test(words)) return 'chicken';
  if (/kofta|beef|meat|كفتة|لحمة/.test(words)) return 'meat';
  if (/salad|سلطة/.test(words)) return 'salad';
  if (/banana|yogurt|fruit|موز|زبادي|فاكهة/.test(words)) return 'snack';
  if (/potato|vegetable|tomato|eggplant|بطاطس|خضار|طماطم|باذنجان/.test(words)) return 'vegetables';
  if (/hummus|tahini|dip|حمص|طحينة/.test(words)) return 'dip';
  return 'plate';
}

function MealIllustration({ kind }) {
  switch (kind) {
    case 'sandwich':
      return (
        <g stroke="#8b4b25" strokeWidth="3" strokeLinejoin="round">
          <path d="M35 70 Q38 28 80 24 Q122 28 125 70 L80 89 Z" fill="#e9a84b" />
          <path d="M41 66 Q80 76 119 66 L116 76 Q80 87 44 76 Z" fill="#70a74b" />
          <path d="M44 55 Q80 66 116 55 L118 67 Q80 78 42 67 Z" fill="#d95d42" />
          <path d="M48 47 Q80 57 112 47" fill="none" stroke="#f6d28d" strokeWidth="5" />
          <path d="M59 35 l5 2 M76 30 l5 2 M94 34 l5 2" stroke="#fff0c9" strokeWidth="3" />
        </g>
      );
    case 'eggs':
      return (
        <g>
          <path d="M29 63 C23 46 37 31 52 37 C64 22 84 30 84 45 C101 29 126 39 126 57 C134 77 113 87 91 80 C70 94 51 82 47 77 C35 81 27 74 29 63Z" fill="#fffdf2" stroke="#d7c7a8" strokeWidth="3" />
          <circle cx="59" cy="58" r="13" fill="#f3b52d" stroke="#df8d1f" strokeWidth="3" />
          <path d="M82 67 C76 52 91 40 104 47 C117 53 117 72 104 78 C91 83 83 77 82 67Z" fill="#fffdf2" stroke="#d7c7a8" strokeWidth="3" />
          <circle cx="100" cy="62" r="10" fill="#f3b52d" stroke="#df8d1f" strokeWidth="3" />
        </g>
      );
    case 'oats':
      return (
        <g strokeLinejoin="round">
          <path d="M36 55 Q80 80 124 55 L115 82 Q80 102 45 82 Z" fill="#d78e48" stroke="#92542f" strokeWidth="3" />
          <ellipse cx="80" cy="54" rx="44" ry="18" fill="#f4e0b8" stroke="#92542f" strokeWidth="3" />
          <path d="M51 54 Q70 42 91 54 T116 55" fill="none" stroke="#fff5dd" strokeWidth="5" />
          <circle cx="61" cy="50" r="4" fill="#8f4939" /><circle cx="80" cy="59" r="4" fill="#8f4939" /><circle cx="98" cy="47" r="4" fill="#8f4939" />
          <path d="M66 32 Q76 17 87 31 Q77 41 66 32Z" fill="#e9ba42" stroke="#b77a26" strokeWidth="2" />
        </g>
      );
    case 'soup':
    case 'stew':
      return (
        <g strokeLinejoin="round">
          <path d="M35 51 Q80 76 125 51 L116 83 Q80 103 44 83 Z" fill="#e9a14b" stroke="#92542f" strokeWidth="3" />
          <ellipse cx="80" cy="51" rx="45" ry="19" fill={kind === 'soup' ? '#d98b32' : '#6f9a46'} stroke="#92542f" strokeWidth="3" />
          <path d="M49 50 Q65 38 80 51 T111 49" fill="none" stroke="#f5d58d" strokeWidth="4" />
          <circle cx="62" cy="49" r="4" fill="#f4d58e" /><circle cx="88" cy="56" r="4" fill="#e9c36d" /><circle cx="101" cy="44" r="3.5" fill="#f2d993" />
          <path d="M64 29 Q57 22 64 14 M82 29 Q75 21 82 13 M100 29 Q93 22 100 15" fill="none" stroke="#fff1d5" strokeWidth="3" strokeLinecap="round" />
        </g>
      );
    case 'koshari':
      return (
        <g strokeLinejoin="round">
          <path d="M31 49 Q80 83 129 49 L117 84 Q80 105 43 84 Z" fill="#d66d32" stroke="#874624" strokeWidth="3" />
          <ellipse cx="80" cy="49" rx="49" ry="21" fill="#e8c18b" stroke="#874624" strokeWidth="3" />
          <path d="M39 48 Q52 31 69 44 Q83 27 97 43 Q113 31 122 48" fill="#b66b36" stroke="#874624" strokeWidth="2.5" />
          <path d="M47 49 Q60 42 73 51 T100 49 T119 50" fill="none" stroke="#f5e0b6" strokeWidth="5" />
          <path d="M55 38 l8 -5 M80 36 l8 -5 M99 40 l7 -6" stroke="#f2d37f" strokeWidth="4" strokeLinecap="round" />
          <circle cx="63" cy="53" r="3" fill="#6d412d" /><circle cx="91" cy="55" r="3" fill="#6d412d" />
        </g>
      );
    case 'noodles':
    case 'pasta':
      return (
        <g strokeLinejoin="round">
          <path d="M34 52 Q80 80 126 52 L116 84 Q80 104 44 84 Z" fill="#d66d32" stroke="#874624" strokeWidth="3" />
          <ellipse cx="80" cy="53" rx="46" ry="19" fill="#f3d18a" stroke="#874624" strokeWidth="3" />
          <path d="M46 51 C53 25 65 71 75 39 S96 69 105 38 S116 59 119 47" fill="none" stroke="#d98b27" strokeWidth="5" strokeLinecap="round" />
          <path d="M52 46 C64 31 66 64 82 44 S96 63 111 42" fill="none" stroke="#f5e4b5" strokeWidth="4" strokeLinecap="round" />
          <path d="M109 16 L130 39 M118 13 L138 34" stroke="#8c5734" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      );
    case 'rice':
      return (
        <g strokeLinejoin="round">
          <path d="M33 54 Q80 79 127 54 L116 84 Q80 104 44 84 Z" fill="#d98d43" stroke="#92542f" strokeWidth="3" />
          <ellipse cx="80" cy="53" rx="47" ry="19" fill="#fff1d3" stroke="#92542f" strokeWidth="3" />
          <path d="M48 55 Q60 34 75 47 Q88 29 104 48 Q115 42 119 55" fill="#fff8e9" stroke="#d4b98e" strokeWidth="2.5" />
          <path d="M58 49 l4 -5 M73 51 l4 -6 M88 45 l4 -5 M103 51 l4 -5" stroke="#d8bd91" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M66 37 Q77 26 88 38" fill="none" stroke="#6f9a46" strokeWidth="4" strokeLinecap="round" />
        </g>
      );
    case 'fish':
      return (
        <g stroke="#285e79" strokeWidth="3" strokeLinejoin="round">
          <path d="M34 55 Q59 22 101 42 Q112 48 124 55 Q112 62 101 68 Q59 88 34 55Z" fill="#68a9bc" />
          <path d="M36 55 L19 37 L19 73 Z" fill="#4f8fa6" />
          <path d="M68 39 Q80 23 91 38 M68 71 Q80 84 91 70" fill="#4f8fa6" />
          <circle cx="103" cy="51" r="3.5" fill="#183d52" stroke="none" />
          <path d="M47 54 Q62 43 76 55" fill="none" stroke="#cce8e6" strokeWidth="3" />
        </g>
      );
    case 'chicken':
    case 'meat':
      return (
        <g stroke="#8e4d32" strokeWidth="3" strokeLinejoin="round">
          <path d="M51 74 C30 59 41 30 67 30 C93 19 117 40 108 62 C103 82 73 91 51 74Z" fill={kind === 'chicken' ? '#d98b45' : '#a94d39'} />
          <path d="M48 69 Q70 61 97 44" fill="none" stroke={kind === 'chicken' ? '#f2c47e' : '#d9876b'} strokeWidth="5" strokeLinecap="round" />
          <path d="M45 68 L33 80 M33 80 L25 75 M33 80 L35 89" fill="none" stroke="#f2dfc8" strokeWidth="7" strokeLinecap="round" />
          <path d="M63 28 Q71 17 80 28" fill="none" stroke="#6f9a46" strokeWidth="4" strokeLinecap="round" />
        </g>
      );
    case 'falafel':
      return (
        <g stroke="#8b5b2e" strokeWidth="3">
          <path d="M39 68 Q31 49 48 37 Q66 26 82 40 Q100 24 118 43 Q135 64 112 78 Q86 96 57 83 Z" fill="#e5a843" />
          <circle cx="58" cy="56" r="4" fill="#688442" stroke="none" /><circle cx="81" cy="44" r="4" fill="#688442" stroke="none" /><circle cx="101" cy="66" r="4" fill="#688442" stroke="none" />
          <circle cx="77" cy="72" r="3" fill="#688442" stroke="none" /><circle cx="111" cy="47" r="3" fill="#688442" stroke="none" />
          <path d="M46 35 Q60 20 74 31" fill="none" stroke="#f1d58f" strokeWidth="4" strokeLinecap="round" />
        </g>
      );
    case 'vegetables':
    case 'salad':
      return (
        <g stroke="#477447" strokeWidth="3" strokeLinejoin="round">
          <path d="M80 83 C50 76 34 56 45 36 C62 35 76 47 80 64 C87 40 105 29 122 38 C129 58 111 77 80 83Z" fill="#80ad5a" />
          <path d="M80 84 Q70 56 52 43 M80 84 Q94 53 115 44" fill="none" stroke="#e5f0bf" strokeWidth="3" />
          <path d="M80 83 C57 91 42 78 43 64 C61 59 74 68 80 83Z" fill="#4f8e55" />
          <path d="M80 84 Q66 70 50 68" fill="none" stroke="#d5e8a8" strokeWidth="3" />
        </g>
      );
    case 'dip':
      return (
        <g strokeLinejoin="round">
          <path d="M35 53 Q80 75 125 53 L116 80 Q80 98 44 80 Z" fill="#d9a15c" stroke="#956137" strokeWidth="3" />
          <ellipse cx="80" cy="53" rx="45" ry="19" fill="#b4a36d" stroke="#956137" strokeWidth="3" />
          <path d="M53 54 Q80 38 108 53" fill="none" stroke="#eee2b8" strokeWidth="5" strokeLinecap="round" />
          <circle cx="71" cy="49" r="4" fill="#a34d35" /><circle cx="94" cy="58" r="4" fill="#6f9149" />
        </g>
      );
    case 'snack':
      return (
        <g strokeLinejoin="round">
          <path d="M38 53 Q80 78 122 53 L113 80 Q80 99 47 80 Z" fill="#d98d43" stroke="#92542f" strokeWidth="3" />
          <ellipse cx="80" cy="53" rx="42" ry="18" fill="#f6e3ba" stroke="#92542f" strokeWidth="3" />
          <path d="M64 51 Q79 30 92 51 Q79 71 64 51Z" fill="#e7bb43" stroke="#b17a29" strokeWidth="2.5" />
          <path d="M79 36 Q82 25 91 28" fill="none" stroke="#66924c" strokeWidth="4" strokeLinecap="round" />
        </g>
      );
    case 'oats':
      return null;
    default:
      return (
        <g strokeLinejoin="round">
          <path d="M35 55 Q80 82 125 55 L115 84 Q80 103 45 84 Z" fill="#d99b58" stroke="#92542f" strokeWidth="3" />
          <ellipse cx="80" cy="55" rx="44" ry="19" fill="#f2dfbb" stroke="#92542f" strokeWidth="3" />
          <path d="M55 55 Q67 42 80 55 T105 54" fill="none" stroke="#fff8e8" strokeWidth="5" strokeLinecap="round" />
          <circle cx="65" cy="50" r="3" fill="#6f9a46" /><circle cx="96" cy="58" r="3" fill="#d98b43" />
        </g>
      );
  }
}

export default function MealArtwork({ meal }) {
  const kind = getMealKind(meal);
  return (
    <svg viewBox="0 0 160 110" width="112" height="78" focusable="false" aria-hidden="true">
      <ellipse cx="80" cy="91" rx="48" ry="7" fill="#71482c" opacity="0.12" />
      <MealIllustration kind={kind} />
    </svg>
  );
}
