// The town in the harbour: one small building for each part of this site. The order is the order of the plots, the back
// row first, and nothing wide in front of something one should see. components/city/town.js draws them, and the terminal's `go` knows them by name. A plot without an href is
// free: it gets one once its page is there.
export const PLACES = [
  { key: 'forge', name: 'Forge', href: '/forge' },
  { key: 'headers', name: 'Headers', href: '/headers' },
  { key: 'lab', name: 'Lab', href: '/lab' },
  { key: 'blog', name: 'Blog', href: '/blog' },
  { key: 'coolfolio', name: 'Coolfolio', href: '/coolfolio' },
  { key: 'farmmind', name: 'FarmMind', href: '/farmmind' },
  { key: 'you', name: 'You', href: '/you' },
  { key: 'music', name: 'Music', href: '/music' },
  { key: 'air-guitar', name: 'Air guitar', href: '/air' },
];

// What the terminal and the city say to each other. City.js fills it in while the city stands; it is empty elsewhere.
// go(name) flies somewhere and returns its name, light(ids) lights buildings and returns how many it found, sky(mode).
export const city = {};
