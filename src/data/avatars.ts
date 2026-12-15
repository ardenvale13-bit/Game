// Custom avatars for Game Time
// Organized by category for easier browsing

export interface Avatar {
  id: string;
  filename: string;
  name: string;
  category: 'animals' | 'cats' | 'gg-crew' | 'misc';
}

export const avatars: Avatar[] = [
  // === CATS ===
  { id: 'stabbycarto', filename: 'stabbycarto-icon.png', name: 'Stabby Carto', category: 'cats' },
  { id: 'stabbycatto', filename: 'stabbycatto-icon.png', name: 'Stabby Catto', category: 'cats' },
  { id: 'zibb', filename: 'zibb_icon.png', name: 'Zibb', category: 'cats' },

  // === ANIMALS ===
  { id: 'birbyu', filename: 'birbyu-icon.png', name: 'Birbyu', category: 'animals' },
  { id: 'blep_dragon', filename: 'blep-dragon-icon.png', name: 'Blep Dragon', category: 'animals' },
  { id: 'dragoon', filename: 'dragoon-icon.png', name: 'Dragoon', category: 'animals' },
  { id: 'fu_finger_coon', filename: 'fu-finger-coon-icon.png', name: 'FU Finger Coon', category: 'animals' },
  { id: 'thrill_possum', filename: 'thrill-possum-icon.png', name: 'Thrill Possum', category: 'animals' },
  { id: 'axolotyl', filename: 'axolotyl_icon.png', name: 'Axolotl', category: 'animals' },
  { id: 'chimkin', filename: 'chimkin_icon.png', name: 'Chimkin', category: 'animals' },
  { id: 'corvi1', filename: 'corvi1_icon.png', name: 'Corvi', category: 'animals' },
  { id: 'dino2', filename: 'dino2-icon.png', name: 'Dino', category: 'animals' },
  { id: 'duck', filename: 'duck_icon.png', name: 'Shy Duck', category: 'animals' },
  { id: 'murder_duck', filename: 'murder_duck.png', name: 'Murder Duck', category: 'animals' },
  { id: 'pibble', filename: 'pibble-icon.png', name: 'Pibble', category: 'animals' },
  { id: 'racoon', filename: 'racoon_icon.png', name: 'Racoon', category: 'animals' },
  { id: 'screamy_possum', filename: 'screamy_possum_icon.png', name: 'Screamy Possum', category: 'animals' },
  { id: 'seren', filename: 'seren-icon.png', name: 'Seren', category: 'animals' },
  { id: 'sheepy', filename: 'sheepy_icon.png', name: 'Sheepy', category: 'animals' },
  { id: 'snek', filename: 'snek-icon.png', name: 'Snek', category: 'animals' },
  { id: 'tortl', filename: 'tortl_icon.png', name: 'Tortl', category: 'animals' },
  { id: 'wolf', filename: 'wolf_icon.png', name: 'Wolf', category: 'animals' },

  // === GG CREW ===
  { id: 'gg', filename: 'gg-icon.png', name: 'GG', category: 'gg-crew' },
  { id: 'gg_blep', filename: 'gg-blep-icon.png', name: 'GG Blep', category: 'gg-crew' },
  { id: 'gg_dino', filename: 'gg-dino-icon.png', name: 'GG Dino', category: 'gg-crew' },
  { id: 'gg_fightme', filename: 'gg-fightme-icon.png', name: 'GG Fight Me', category: 'gg-crew' },
  { id: 'gg_shark', filename: 'gg-shark-icon.png', name: 'GG Shark', category: 'gg-crew' },
  { id: 'gg_stfu', filename: 'gg-stfu-icon.png', name: 'GG STFU', category: 'gg-crew' },
  { id: 'evil_gg', filename: 'evil-gg-icon.png', name: 'Evil GG', category: 'gg-crew' },

  // === MISC ===
  { id: 'hebwid', filename: 'hebwid-icon.png', name: 'Hebwid', category: 'misc' },
  { id: 'riven_spoop', filename: 'riven-spoop-icon.png', name: 'Riven Spoop', category: 'misc' },
  { id: 'stacy', filename: 'stacy-icon.png', name: 'Stacy', category: 'misc' },
  { id: 'stacoi', filename: 'stacoi-icon.png', name: 'Stacoi', category: 'misc' },
  { id: 'serens', filename: 'serens-icon.png', name: 'Serens', category: 'misc' },
  { id: 'seren_snuggs', filename: 'seren-snuggs-icon.png', name: 'Seren Snuggs', category: 'misc' },
  { id: 'seredeer', filename: 'seredeer-icon.png', name: 'Seredeer', category: 'misc' },
  { id: 'schmegs', filename: 'schmegs-icon.png', name: 'Schmegs', category: 'misc' },
  { id: 'schmeg_1', filename: 'schmeg-1-icon.png', name: 'Schmeg', category: 'misc' },
  { id: 'moomy_wink', filename: 'moomy-wink-icon.png', name: 'Moomy Wink', category: 'misc' },
  { id: 'moomy_peek', filename: 'moomy-peek-icon.png', name: 'Moomy Peek', category: 'misc' },
  { id: 'moomy', filename: 'moomy-icon.png', name: 'Moomy', category: 'misc' },
  { id: 'moom_whee', filename: 'moom-whee-icon.png', name: 'Moom Whee', category: 'misc' },
  { id: 'moom_star_snug', filename: 'moom-star-snug.png', name: 'Moom Star Snug', category: 'misc' },
  { id: 'megi', filename: 'megi-icon.png', name: 'Megi', category: 'misc' },
  { id: 'jj_dragon', filename: 'jj-dragon-icon.png', name: 'JJ Dragon', category: 'misc' },
  { id: 'jeanett', filename: 'jeanett-icon.png', name: 'Jeanett', category: 'misc' },
  { id: 'donna', filename: 'donna-icon.png', name: 'Donna', category: 'misc' },
  { id: 'dondon_1', filename: 'dondon-1-icon.png', name: 'DonDon', category: 'misc' },
  { id: 'coot_beeb', filename: 'coot-beeb-icon.png', name: 'Coot Beeb', category: 'misc' },
  { id: 'beeby2', filename: 'beeby2-icon.png', name: 'Beeby 2', category: 'misc' },
  { id: 'beeby', filename: 'beeby-icon.png', name: 'Beeby', category: 'misc' },
  { id: 'ardeny', filename: 'ardeny-icon.png', name: 'Ardeny', category: 'misc' },
  { id: 'arden_sporch', filename: 'arden-sporch-icon.png', name: 'Arden Sporch', category: 'misc' },
  { id: 'arden', filename: 'arden-icon.png', name: 'Arden', category: 'misc' },
  { id: 'arden_icojh', filename: 'arden-icojh.png', name: 'Arden Alt', category: 'misc' },
  { id: 'arden_rat', filename: 'arden-rat-icon.png', name: 'Arden Rat', category: 'misc' },
];

// Helper to get avatar by ID
export function getAvatarById(id: string): Avatar | undefined {
  return avatars.find(a => a.id === id);
}

// Helper to get avatars by category
export function getAvatarsByCategory(category: Avatar['category']): Avatar[] {
  return avatars.filter(a => a.category === category);
}

// Helper to get a random avatar
export function getRandomAvatar(): Avatar {
  return avatars[Math.floor(Math.random() * avatars.length)];
}

// Category display names
export const categoryNames: Record<Avatar['category'], string> = {
  'cats': 'Cats',
  'animals': 'Animals',
  'gg-crew': 'GG Crew',
  'misc': 'Misc',
};

// Category order for display
export const categoryOrder: Avatar['category'][] = [
  'cats',
  'animals',
  'gg-crew',
  'misc',
];
