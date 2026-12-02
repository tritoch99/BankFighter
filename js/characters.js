// Character definitions. Sprite frames live in assets/<id>/<frame>.png (cut from
// mascots/sheets by tools/) and their metadata (size, anchor, hit tip) in js/frames.js.
// All frames face RIGHT; `s` scales frames to screen.
// Two sides: Player 1 fights for Roy Bank, Player 2 / the CPU plays The Competition.
const TEAMS = {
  roy:  { name: 'ROY BANK', color: '#4f9bff' },
  comp: { name: 'THE COMPETITION', color: '#ff5a4a' },
};

const CHARACTERS = {
  arbie: {
    id: 'arbie',
    team: 'roy',
    name: 'ARTIE',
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
            hit: 'hit', fall: 'air', down: 'down', win: 'victory', dazed: 'dazed', windup: 'hatgrab', throw: 'throw' },
    // hit/down come from a smaller-scale image and the gap-fill poses from a bigger one
    frameScale: { hit: 1.25, fall: 1.25, down: 1.25, air: 0.85, victory: 0.85, dazed: 0.85 },
    ticker: 'RBNK', trailColor: '#8fb4ff',
    moves: { punch: 'punch', cpunch: 'cpunch', kick: 'kick', sweep: 'sweep', jpunch: 'jpunch', jkick: 'jkick' },
    special: 'hat', specialName: 'BOWLER BOOMERANG',
    quotes: [
      'Care for a spot of tea and a mortgage renewal?',
      'Your application has been... DECLINED.',
      'You really should have locked in your rate.',
      'I\'ll take that marketshare. Fixed term, of course.',
    ],
  },
  battles: {
    id: 'battles',
    team: 'roy',
    name: 'BATTLE S',
    title: 'The Pug-Riding Champion',
    bank: 'ROY BANK MORTGAGE',
    s: 1.15,
    hasHat: false,
    // the pug is drawn big on the sheet; shrink the riding frames to fit the stage
    frameScale: { charge1: 0.8, charge2: 0.8, fall: 0.82, victory: 0.82, dazed: 0.82 },
    hurtW: 86, push: 42,
    walkF: 3.1, walkB: 2.5,
    color: '#d4a72c',
    ticker: 'BTLS', trailColor: '#ffe9a8',
    portrait: ['guard', 45, 0, 70, 70],
    pose: { idle: 'guard', walk: 'walk', crouch: 'crouch', jump: 'jump', block: 'block', crouchBlock: 'cblock',
            hit: 'hit', fall: 'fall', down: 'down', win: 'victory', dazed: 'dazed' },
    moves: { punch: 'punch', cpunch: 'cpunch', kick: 'kick', sweep: 'sweep', jpunch: 'jpunch', jkick: 'jkick' },
    special: 'pug', specialName: 'PUG STAMPEDE',
    // whistles up the armoured pug and charges across the stage
    dash: { su: 10, act: 30, rec: 14, speed: 12, hurtW: 300, hurtH: 200, sfx: 'torpedo', dust: true,
            startup: [{ until: 10, frame: 'charge2' }],
            active: [{ until: 99, frame: 'charge1' }], cycle: ['charge1', 'charge2'], cycleEvery: 4,
            recovery: 'guard' },
    quotes: [
      'My pug closes faster than your underwriters.',
      'We charge in. You get charged off.',
      'Heel, competition. HEEL.',
      'That marketshare? Fetched it.',
    ],
  },
  ms: {
    id: 'ms',
    team: 'roy',
    name: 'MS',
    title: 'The Mortgage Specialist',
    bank: 'ROY BANK MORTGAGE',
    s: 1.05,
    hasHat: false,
    hurtW: 84, push: 40,
    walkF: 3.2, walkB: 2.6,
    color: '#7f9ccf',
    ticker: 'MSPC', trailColor: '#d6e6ff',
    portrait: ['guard', 35, 0, 70, 70],
    pose: { idle: 'guard', walk: 'walk', crouch: 'crouch', jump: 'jump', block: 'block', crouchBlock: 'crouch',
            hit: 'hit', fall: 'fall', down: 'down', win: 'victory', dazed: 'dazed' },
    moves: { punch: 'punch', cpunch: 'cpunch', kick: 'kick', sweep: 'sweep', jpunch: 'jpunch', jkick: 'jkick' },
    frameScale: { sweep: 0.42 },        // the crouch-kick sprite was drawn much bigger
    windup: { kick: 'kneeup' },          // frame shown during a move's startup instead of the stance
    noFlip: true,                        // leaps forward instead of somersaulting
    special: 'undercut', specialName: 'UNDERCUT',
    // rising uppercut: kneel, launch straight up fist-first (invulnerable on the way up), drop back down
    rise: { su: 5, act: 14, vy: -17, vx: 2.4, invuln: 9, land: 14, sfx: 'torpedo' },
    quotes: [
      'Your rate? Undercut.',
      'Extra authority granted. To win.',
      'Deal approved. Marketshare transferred.',
      'I specialize in closing. You.',
    ],
  },
  scotta: {
    id: 'scotta',
    team: 'comp',
    name: 'SCOTTA',
    title: 'The Polar Power Play',
    bank: 'POLAR TRUST MORTGAGE',
    s: 1.15,
    hasHat: false,
    hurtW: 96, push: 46,
    walkF: 3.0, walkB: 2.5,
    color: '#e8343a',
    ticker: 'SCTA', trailColor: '#ffd0d0',
    portrait: ['guard', 45, 0, 75, 75],
    pose: { idle: 'guard', walk: 'walk', crouch: 'crouch', jump: 'jump', block: 'block', crouchBlock: 'cblock',
            hit: 'hit', fall: 'fall', down: 'down', win: 'victory', dazed: 'dazed' },
    moves: { punch: 'punch', cpunch: 'cpunch', kick: 'kick', sweep: 'sweep', jpunch: 'jpunch', jkick: 'jkick' },
    special: 'claw', specialName: 'DOUBLE-CLAW SLASH',
    // a short lunging double-claw swipe
    dash: { su: 9, act: 14, rec: 16, speed: 7.5, hurtW: 170, hurtH: 210, sfx: 'whoosh',
            startup: [{ until: 9, frame: 'crouch' }],
            active: [{ until: 99, frame: 'claw' }],
            recovery: 'guard' },
    quotes: [
      'Your rate just got clawed back.',
      'Penalty box. Five minutes. Your marketshare stays with me.',
      'Bear market? No. BEAR.',
      'I don\'t hibernate. I underwrite.',
    ],
  },
  green: {
    id: 'green',
    team: 'comp',
    name: 'GREEN GUY',
    title: 'The Most Convenient Lender',
    bank: 'GREENBACK MORTGAGE',
    s: 1.15,
    hasHat: false,
    frameScale: { torpedo: 0.85, launch: 0.95, hit: 1.4, fall: 1.4, down: 1.4, dazed: 0.8 },
    ticker: 'GRNB', trailColor: '#9dff7a',
    hurtW: 106, push: 48,
    walkF: 3.0, walkB: 2.5,
    color: '#5fd13a',
    portrait: ['guard', 22, 0, 120, 120],
    pose: { idle: 'guard', walk: 'walk', crouch: 'crouch', jump: 'jump', block: 'block', crouchBlock: 'cblock',
            hit: 'hit', fall: 'fall', down: 'down', win: 'jump', dazed: 'dazed' },
    moves: { punch: 'punch', cpunch: 'cpunch', kick: 'kick', sweep: 'sweep', jpunch: 'jpunch', jkick: 'jkick' },
    special: 'torpedo', specialName: 'CONVENIENCE TORPEDO',
    // head-first rocket: coil, launch, fly, then tumble back to his feet
    dash: { su: 12, act: 28, rec: 24, speed: 11.5, hurtW: 280, hurtH: 110, sfx: 'torpedo', bob: true,
            startup: [{ until: 12, frame: 'crouch' }],
            active: [{ until: 18, frame: 'launch' }, { until: 99, frame: 'torpedo' }],
            recovery: 'tumble' },
    quotes: [
      'Open early, open late, pre-approved to WIN.',
      'That was... CONVENIENT.',
      'Green means GO. Your rate means GONE.',
      'No line-ups, no closing costs, no mercy.',
    ],
  },
  penguin: {
    id: 'penguin',
    team: 'comp',
    name: 'CIBD PENGUIN',
    title: 'The Cool-Headed Closer',
    bank: 'ICEBERG MORTGAGE',
    s: 1.12,
    hasHat: false,
    hurtW: 88, push: 42,
    walkF: 2.9, walkB: 2.4,
    color: '#e8443c',
    ticker: 'PNGN', trailColor: '#bfeaff',
    portrait: ['guard', 40, 0, 80, 80],
    pose: { idle: 'guard', walk: 'walk', crouch: 'crouch', jump: 'jump', block: 'block', crouchBlock: 'cblock',
            hit: 'hit', hitLow: 'hitlow', fall: 'down', down: 'down', win: 'squawk', dazed: 'dazed' },
    frameScale: { hit: 0.9, hitlow: 0.9, dazed: 0.92 },
    moves: { punch: 'punch', cpunch: 'cpunch', kick: 'kick', sweep: 'sweep', jpunch: 'jpunch', jkick: 'jkick' },
    special: 'slide', specialName: 'FROZEN RATE SLIDE',
    // squawk, then a low belly slide along the ice: must be blocked crouching
    dash: { su: 10, act: 30, rec: 18, speed: 10.5, hurtW: 250, hurtH: 72, startSfx: 'squawk', sfx: 'slide', dust: true,
            startup: [{ until: 10, frame: 'squawk' }],
            active: [{ until: 99, frame: 'slide' }],
            recovery: 'crouch' },
    quotes: [
      'Your rate just got put on ice.',
      'Cool, calm, and pre-approved.',
      'I slid right into first place.',
      'Sorry, your application left me cold.',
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
  undercut:{ name: 'undercut', dmg: 13, hs: 0, bs: 16, push: 5, level: 'mid', chip: 1.5, special: true, knockdown: true, cash: 55_000_000 },
  claw:   { name: 'claw',   dmg: 13, hs: 0,  bs: 16, push: 8, level: 'mid', chip: 1.5, special: true, knockdown: true, cash: 52_000_000 },
  pug:    { name: 'pug',    dmg: 14, hs: 0,  bs: 18, push: 9, level: 'mid', chip: 2,   special: true, knockdown: true, cash: 60_000_000 },
  slide:  { name: 'slide',  dmg: 13, hs: 0,  bs: 16, push: 8, level: 'low', chip: 2,   special: true, knockdown: true, cash: 55_000_000 },
};

// On-hit headlines: good news for the attacker, bad news for whoever got hit.
const HEADLINES = {
  good: ['SUCCESSFUL CAMPAIGN!', 'LAUNCHED NEW TOOL!', 'COLLABORATION!'],
  // fighters with their own good news use these instead
  goodBy: {
    ms: ['RATE SALE!', 'EXTRA AUTHORITY GRANTED', 'DEAL APPROVED'],
  },
  // chance a qualifying hit makes the news at all
  chance: 0.15,
  bad: {
    ms: ['RATE SALE ENDED', 'AUTHORITY REVOKED', 'DEAL FELL THROUGH'],
    scotta: ['PENALTY BOX!', 'RATES HIBERNATING', 'MISSED THE NET'],
    green: ['CREATED MORTGAGE PRIME'],
    arbie: ['RATE HIKE!', 'MISSED RENEWAL', 'LOW APPRAISAL'],
    battles: ['PUG ATE THE PAPERWORK', 'RATE HOLD EXPIRED', 'CAPE CAUGHT IN DOOR'],
    penguin: ['RATES FROZEN!', 'COLD CALL FLOPPED', 'SKATING ON THIN ICE'],
  },
};
