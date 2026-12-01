// Character definitions. Sprite frames live in assets/<id>/<frame>.png (cut from
// mascots/sheets by tools/) and their metadata (size, anchor, hit tip) in js/frames.js.
// All frames face RIGHT; `s` scales frames to screen.
const CHARACTERS = {
  arbie: {
    id: 'arbie',
    name: 'ARBIE',
    title: 'The Bowler-Hatted Lender',
    bank: 'ROYAL BANCSTER MORTGAGE',
    s: 1.15,
    hasHat: true,
    hurtW: 84, push: 40,
    walkF: 3.2, walkB: 2.6,
    color: '#3d7bff',
    portrait: ['guard', 38, 0, 62, 62],
    // which frame each state shows (every move has its own drawn frame)
    pose: { idle: 'guard', walk: 'walk', crouch: 'crouch', jump: 'jump', block: 'block', crouchBlock: 'cblock',
            hit: 'guard', down: 'guard', win: 'jump', windup: 'hatgrab', throw: 'throw' },
    moves: { punch: 'punch', cpunch: 'cpunch', kick: 'kick', sweep: 'sweep', jpunch: 'jpunch', jkick: 'jkick' },
    special: 'hat', specialName: 'BOWLER BOOMERANG',
    quotes: [
      'Care for a spot of tea and a mortgage renewal?',
      'Your application has been... DECLINED.',
      'You really should have locked in your rate.',
      'I\'ll take that marketshare. Fixed term, of course.',
    ],
  },
  green: {
    id: 'green',
    name: 'GREEN GUY',
    title: 'The Most Convenient Lender',
    bank: 'GREENBACK MORTGAGE',
    s: 1.15,
    hasHat: false,
    frameScale: { torpedo: 0.85, launch: 0.95 },
    hurtW: 106, push: 48,
    walkF: 3.0, walkB: 2.5,
    color: '#5fd13a',
    portrait: ['guard', 22, 0, 120, 120],
    pose: { idle: 'guard', walk: 'walk', crouch: 'crouch', jump: 'jump', block: 'block', crouchBlock: 'cblock',
            hit: 'guard', down: 'guard', win: 'jump', launch: 'launch', torpedo: 'torpedo' },
    moves: { punch: 'punch', cpunch: 'cpunch', kick: 'kick', sweep: 'sweep', jpunch: 'jpunch', jkick: 'jkick' },
    special: 'torpedo', specialName: 'CONVENIENCE TORPEDO',
    quotes: [
      'Open early, open late, pre-approved to WIN.',
      'That was... CONVENIENT.',
      'Green means GO. Your rate means GONE.',
      'No line-ups, no closing costs, no mercy.',
    ],
  },
};

// Frame data (60fps). su=startup, act=active, rec=recovery.
// dmg = marketshare points removed (out of 100). cash = dollars earned on hit.
const MOVES = {
  punch:  { name: 'punch',  su: 4, act: 3,  rec: 9,  dmg: 5, hs: 15, bs: 10, push: 5, level: 'mid',  lunge: 1.5, cash: 12_500_000 },
  kick:   { name: 'kick',   su: 7, act: 4,  rec: 14, dmg: 8, hs: 18, bs: 12, push: 7, level: 'mid',  lunge: 3,   cash: 18_750_000 },
  cpunch: { name: 'cpunch', su: 4, act: 3,  rec: 9,  dmg: 4, hs: 14, bs: 9,  push: 4, level: 'mid',  crouch: true, cash: 10_000_000 },
  sweep:  { name: 'sweep',  su: 8, act: 5,  rec: 20, dmg: 7, hs: 0,  bs: 12, push: 6, level: 'low',  lunge: 3.5, crouch: true, knockdown: true, cash: 22_500_000 },
  jpunch: { name: 'jpunch', su: 3, act: 14, rec: 6,  dmg: 7, hs: 17, bs: 10, push: 4, level: 'high', air: true, cash: 15_000_000 },
  jkick:  { name: 'jkick',  su: 5, act: 14, rec: 6,  dmg: 9, hs: 19, bs: 12, push: 6, level: 'high', air: true, cash: 21_000_000 },
  hat:    { name: 'hat',    dmg: 10, hs: 20, bs: 14, push: 6, level: 'mid', chip: 1.5, special: true, cash: 42_000_000 },
  torpedo:{ name: 'torpedo',dmg: 15, hs: 0,  bs: 18, push: 8, level: 'mid', chip: 2,   special: true, knockdown: true, cash: 65_000_000 },
};

// On-hit headlines: good news for the attacker, bad news for whoever got hit.
const HEADLINES = {
  good: ['SUCCESSFUL CAMPAIGN!', 'LAUNCHED NEW TOOL!', 'COLLABORATION!'],
  bad: {
    green: ['CREATED MORTGAGE PRIME'],
    arbie: ['RATE HIKE!', 'MISSED RENEWAL', 'LOW APPRAISAL'],
  },
};
