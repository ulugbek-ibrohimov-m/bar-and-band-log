/* Bar & Band Log — plans, movement demos, Athletic Build block, and coach lines */
const P = {
  "A: Back": [
    ["Pull-ups", "4 sets", 8],
    ["Band rows", "3 × 12–20", 20],
    ["Band lateral raises", "4 × 12–25", 25],
    ["Band curls", "3 × 10–20", 20],
    ["Dead hang (seconds)", "3 × max", 45]
  ],
  "B: Shoulders": [
    ["Max jumps", "4 × 4", 0],
    ["Pike push-ups", "4 × 6–12", 12],
    ["Push-ups", "3 × 8–20", 20],
    ["Diamond push-ups", "3 × 8–15", 15],
    ["Band lateral raises", "4 × 12–25", 25],
    ["Split squats (each leg)", "3 × 10–15", 15]
  ],
  "C: Full": [
    ["Max jumps", "4 × 4", 0],
    ["Chin-ups", "4 sets", 8],
    ["Push-ups", "3 sets", 20],
    ["Band pull-aparts", "3 × 15–25", 25],
    ["Triceps extensions", "3 × 12–20", 20],
    ["Single-leg calf raises", "3 × 12–20", 20],
    ["Towel hang (seconds)", "3 × max", 45]
  ]
};

const BASE = Object.fromEntries(Object.entries(P).map(([k, v]) => [k, [...v]]));
const META = Object.fromEntries(Object.values(P).flat().map(x => [x[0], x]));

const SUBS = {
  "Pull-ups": ["Band lat pulldowns|band"],
  "Chin-ups": ["Band lat pulldowns|band"],
  "Band rows": ["Backpack rows|none"],
  "Band curls": ["Backpack curls|none"],
  "Band lateral raises": ["Backpack lateral raises (each side)|none"],
  "Dead hang (seconds)": ["Towel squeeze (seconds)|none"],
  "Max jumps": ["Rope skips (jumps)|rope"],
  "Pike push-ups": ["Band shoulder press|band"],
  "Push-ups": ["Knee push-ups|none"],
  "Split squats (each leg)": ["Bodyweight squats|none"],
  "Single-leg calf raises": ["Two-leg calf raises|none"],
  "Band pull-aparts": ["Prone Y raises|none"],
  "Triceps extensions": ["Close-grip push-ups|none"]
};

const EQUIP = {};
Object.values(SUBS).flat().forEach(s => {
  const [n, e] = s.split("|");
  EQUIP[n] = e;
  META[n] = [n, n.includes("seconds") ? "3 × max" : "3 sets", n.includes("seconds") ? 45 : 15];
});
for (const n in META) {
  EQUIP[n] = EQUIP[n] || (
    /band|curls|raises$|extensions/i.test(n) && !/calf/.test(n) ? "band"
      : /pull-ups|chin|hang/i.test(n) ? "bar" : "none"
  );
}

/* Animated SVG movement demos: [headStart, bodyStart, gearStart, headEnd, bodyEnd, gearEnd, cues] */
const F = "M15 92H85";
const B = "M10 10H90";
const hang = (h, x, y) => `M${x} ${y}L${x - 3} ${y + 16}L50 ${y + 30}L${103 - x} ${y + 16}L${100 - x} ${y}M50 ${y + 30}V${y + 55}M42 ${y + 80}L50 ${y + 55}L58 ${y + 80}`;
const up = "M32 10L28 28L50 19L72 28L68 10M50 19V43M42 68L50 43L58 68";
const front = a => a + "M50 35V62M40 90L50 62L60 90";
const push = ["18 54", "M28 90L28 74L28 58L52 68L70 76L88 90", F, "18 77", "M28 90L42 80L28 80L52 83L70 86L88 90", F];

const H = {
  "Pull-ups": ["50 30", hang(0, 32, 10), B, "50 8", up, B, "Hands wider than shoulders, palms away.|Pull elbows down to your ribs until chin clears the bar.|Lower slowly to straight arms."],
  "Chin-ups": ["50 30", hang(0, 42, 10), B, "50 8", up.replace("M32", "M42").replace("68 10", "58 10"), B, "Palms face you, shoulder width.|Pull chest toward the bar.|Lower fully, no swinging."],
  "Dead hang (seconds)": ["50 30", hang(0, 36, 10), B, "50 31", hang(0, 36, 10), B, "Grip hard with thumbs around the bar.|Keep shoulders slightly pulled down.|Step off before your grip slips."],
  "Towel hang (seconds)": ["50 42", hang(0, 40, 22), B + "M40 10V26M60 10V26", "50 43", hang(0, 40, 22), B + "M40 10V26M60 10V26", "Loop a strong towel over a solid bar.|Hold one end in each hand and hang.|Keep feet close to the floor."],
  "Band rows": ["35 36", "M75 50L55 50L35 48L35 75L58 70L80 80", F + "M80 80L75 50", "35 36", "M42 58L20 60L35 48L35 75L58 70L80 80", F + "M80 80L42 58", "Sit, loop the band around your feet.|Pull hands to your stomach, elbows close.|Squeeze shoulder blades, return slowly."],
  "Band lateral raises": ["50 24", front("M36 62L40 48L50 35L60 48L64 62"), "M36 62L45 90H55L64 62", "50 24", front("M18 35L34 35L50 35L66 35L82 35"), "M18 35L45 90H55L82 35", "Stand on the band, one end in each hand.|Raise arms out to shoulder height, elbows soft.|No shrugging. Lower slowly."],
  "Band curls": ["50 17", "M56 60L52 44L50 28L50 58L50 74L50 92", "M52 92L56 60", "50 17", "M62 32L53 46L50 28L50 58L50 74L50 92", "M52 92L62 32", "Stand on the band, palms forward.|Keep elbows at your sides and curl up.|Lower for 2–3 seconds."],
  "Band pull-aparts": ["50 22", front("M40 36L44 38L50 35L56 38L60 36"), "M40 36H60", "50 22", front("M14 35L32 35L50 35L68 35L86 35"), "M14 35H86", "Hold the band in front at chest height.|Pull hands apart to touch the band to your chest.|Return with control."],
  "Triceps extensions": ["46 20", "M38 30L56 14L50 32L50 60L50 76L50 92", "M38 30L50 60", "46 20", "M62 2L56 16L50 32L50 60L50 76L50 92", "M62 2L50 60", "Anchor the band under a foot, hold it behind your head.|Keep elbows pointing up.|Straighten arms fully, lower slowly."],
  "Push-ups": [...push, "Hands a bit wider than shoulders.|Body straight from head to heels.|Chest near the floor, elbows about 45°."],
  "Diamond push-ups": [...push, "Thumbs and index fingers touch under your chest.|Keep elbows close to your body.|Lower and press with a straight body."],
  "Pike push-ups": ["30 66", "M25 90L30 72L38 58L55 35L68 62L80 90", F, "22 84", "M25 90L44 78L30 74L50 45L66 66L80 90", F, "Make an upside-down V, hips high.|Bend elbows and lower your head in front of your hands.|Press back up."],
  "Max jumps": ["58 34", "M30 62L38 54L52 45L36 65L60 72L50 92", F, "50 12", "M60 2L56 12L50 22L50 50L50 66L47 80", F, "Dip to a quarter squat, arms back.|Swing arms and jump as high as you can.|Land softly, knees over toes. Reset each rep."],
  "Split squats (each leg)": ["50 15", "M50 52L50 40L50 27L50 56L66 72L72 92M50 56L38 74L34 92", F, "50 30", "M50 67L50 55L50 42L50 70L60 89L76 89M50 70L32 72L34 92", F, "Take a long step stance.|Drop the back knee toward the floor.|Drive up through the front foot."],
  "Single-leg calf raises": ["50 17", "M62 45L60 38L50 28L50 56L50 74L50 91L58 92", F + "M64 10V92", "50 10", "M62 45L60 34L50 21L50 49L50 67L50 84L58 92", F + "M64 10V92", "Stand on one foot, hold a wall.|Rise as high as possible and pause.|Lower slowly."]
};

const HARD = {
  "Pull-ups": "3-second lowering, then add a backpack with books",
  "Chin-ups": "3-second lowering, then add a backpack with books",
  "Push-ups": "raise your feet",
  "Diamond push-ups": "raise your feet",
  "Pike push-ups": "raise your feet on a step",
  "Split squats (each leg)": "rear foot raised on a chair",
  "Single-leg calf raises": "stand on a step and pause at the top",
  "Dead hang (seconds)": "one hand assisting lightly",
  "Towel hang (seconds)": "thicker towel"
};

/* Athletic Build, Block 01: name|sets|low|high|rest|muscles|tip */
const PR = {};
const BL = {};
`Pull-ups|3|6|12|120|Lats,Biceps,Forearms|Full hang to chin over bar, no swinging.
Backpack one-arm rows (each side)|3|10|15|75|Lats,Upper back,Biceps|Brace a hand on a sturdy chair, pull elbow to hip, back flat.
Band face pulls|2|15|20|60|Rear delts,Upper back|Anchor at face height, pull to forehead, elbows high.
Band lateral raises|3|15|20|60|Side delts|Raise to shoulder height, no shrugging.
Backpack/band curls|3|10|15|60|Biceps,Forearms|Elbows at your sides, lower slowly.
Bulgarian split squats (each leg)|2|8|10|90|Legs|Rear foot on a stable chair, front knee tracks toes.
Hand gripper (each side)|2|8|15|60|Forearms|Close smoothly, open slowly. Never max out daily.
Pike push-ups|3|6|12|90|Side delts,Triceps|Hips high, head travels in front of hands.
Push-ups|3|10|20|75|Chest,Triceps|Straight body, chest near floor.
Band chest press|2|12|15|75|Chest,Triceps|Band behind your back or on a secure anchor, press without flaring.
Overhead band triceps extensions|3|10|15|60|Triceps|Stand firmly on the band, elbows point up.
Backpack Romanian deadlifts|3|10|15|90|Legs|Soft knees, push hips back, flat back.
Calf raises|2|15|20|45|Legs|Pause at the top, full stretch below.
Vertical jumps (jumps)|3|3|3|90|Legs|Full effort, land softly. Quality, never fatigue.
Chin-ups|3|6|12|120|Lats,Biceps,Forearms|Palms toward you, full range.
Backpack rows|2|10|15|75|Lats,Upper back,Biceps|Hinge forward, flat back, pull to lower ribs.
Decline push-ups|3|8|15|90|Chest,Triceps|Feet on a stable step, body straight.
Backpack hammer curls|2|10|15|60|Biceps,Forearms|Hold the straps with thumbs up.
Band triceps extensions|2|12|15|60|Triceps|Elbows still, straighten fully.
Backpack curls|3|10|15|60|Biceps,Forearms|Elbows at your sides.
Backpack lateral raises (each side)|3|15|20|60|Side delts|Light bottle or small bag, raise to shoulder height.
Prone Y raises|2|12|20|45|Rear delts,Upper back|Lie face down, lift arms in a Y, pause.
Backpack triceps extensions|3|10|15|60|Triceps|Hold the bag overhead with both hands, lower carefully.
Tempo push-ups|2|8|15|75|Chest,Triceps|3 seconds down, then press.
Towel squeeze (seconds)|2|20|40|60|Forearms|Wring a rolled towel hard, breathe.`.split("\n").forEach(l => {
  const [n, s, lo, hi, r, m, tip] = l.split("|");
  PR[n] = { s: +s, lo: +lo, hi: +hi, r: +r, m: m.split(","), tip };
  META[n] = META[n] || [n, s + " × " + (lo === hi ? lo : lo + "–" + hi), +hi];
  BL[n] = [n, s + " × " + (lo === hi ? lo : lo + "–" + hi), +hi];
});

for (const n in PR) {
  if (n.includes("Bulgarian") || n === "Decline push-ups") {
    H[n] = H[n.includes("Bulgarian") ? "Split squats (each leg)" : "Push-ups"];
  }
}

const NEED = {
  "Band face pulls": ["band", "Prone Y raises"],
  "Band lateral raises": ["band", "Backpack lateral raises (each side)"],
  "Backpack/band curls": ["band", "Backpack curls"],
  "Band chest press": ["band", "Tempo push-ups"],
  "Overhead band triceps extensions": ["band", "Backpack triceps extensions"],
  "Band triceps extensions": ["band", "Diamond push-ups"],
  "Hand gripper (each side)": ["gripper", "Towel squeeze (seconds)"]
};

const DAYS = {
  "A: Back": ["Pull + width", ["Pull-ups", "Backpack one-arm rows (each side)", "Band face pulls", "Band lateral raises", "Backpack/band curls", "Bulgarian split squats (each leg)", "Hand gripper (each side)"]],
  "B: Shoulders": ["Push + shoulders", ["Pike push-ups", "Push-ups", "Band chest press", "Band lateral raises", "Overhead band triceps extensions", "Backpack Romanian deadlifts", "Calf raises"]],
  "C: Full": ["Full body + athletic", ["Vertical jumps (jumps)", "Chin-ups", "Backpack rows", "Decline push-ups", "Band lateral raises", "Backpack hammer curls", "Band triceps extensions", "Bulgarian split squats (each leg)", "Hand gripper (each side)"]]
};

const GEAR = {
  rope: ["Jump rope", "owned", "Mogold speed rope"],
  bar: ["Pull-up bar", "owned", ""],
  backpack: ["Loaded backpack", "owned", ""],
  band: ["Resistance bands", "planned", "levels: "],
  gripper: ["Hand gripper", "planned", "kg: "],
  trainer: ["Finger trainer", "planned", "13 / 17 / 21 lb"]
};

/* Roast pools: level|text */
const R = {
  warm: "1|Warm-up time. The couch will survive without you.;;2|Rope first. Excuses don’t count as cardio.;;3|You opened the app. Don’t expect a parade. Warm up.;;4|Look who remembered training exists. Jump.",
  hard: "1|Nice work. Keep it tidy.;;2|That set had less drama than your excuses. Good.;;3|Your discipline just showed up late. Keep it here.;;4|Your lazy side filed a complaint. Denied. Clean reps.",
  rest: "1|Rest up. You earned it.;;2|Rest, not a scrolling holiday.;;3|75 seconds, not a documentary. Phone down.;;4|Resting is allowed. Moving into this break permanently is not.",
  fail: "1|{n} today, {last} last time. It happens.;;2|{n} after {last}. Noted, with raised eyebrows.;;3|{last} last time, {n} now. Own it, keep form, stop before it breaks.;;4|From {last} to {n}. Even the pull-up bar is confused. Rest properly, then go again cleanly.",
  pr: "1|New record on {ex}: {n}. Lovely.;;2|{n} on {ex}. So you could do it all along.;;3|PR: {n}. Annoyingly impressive.;;4|{n}?! Who are you and what did you do with yesterday’s excuses?",
  done: "1|Workout saved. Well done.;;2|Done. A whole workout with no negotiations filed.;;3|Finished. Suspiciously disciplined of you.;;4|Session complete. Your excuses are unemployed tonight.",
  skip: "1|{days} days away. Good to see you.;;2|{days} days. The bar was about to file a missing person report.;;3|{days} days off. Your plan didn’t pause out of respect. Start.;;4|{days} days! Archaeologists found your jump rope. Pick it up.",
  miss: "1|Missed it. Rest, then try clean.;;2|The target won this round.;;3|Target one, you zero. Earn it back next session.;;4|That set said no. Ugly reps won’t change its mind.",
  open: "1|Let’s train.;;2|You showed up. Shocking.;;3|Open app: done. Now the part that counts.;;4|Tapping Start burns no calories. Move.",
  before: "1|Next set. Stay tidy.;;2|Set your grip and stop bargaining.;;3|This one decides whether you trained or just attended.;;4|Your excuses are warming up. Beat them to the bar.",
  back: "1|Welcome back.;;2|{days} days. Nice of you to drop in.;;3|{days} days gone. Restart smaller, but restart.;;4|{days} days! Your pull-up bar thought you’d moved abroad."
};

/* Her Mode pools: [gentle, brutal, unhinged], split by / */
const HER = {
  open: [
    "Start for yourself today./Be someone you can rely on.",
    "She’s busy with her life. Get busy with yours./You’ve thought about her enough for one morning. Train./Want to be dependable? Attendance comes first./Put the chat down. Your word to yourself is waiting.",
    "You’ve replayed that conversation a hundred times. Replay one workout instead./No reply is coming to do these sets for you./She isn’t your coach, your reason or your alarm clock. Get up./You’re waiting for her to choose you. When did you last choose yourself?/You want a life she’d respect? You’d better respect it first."
  ],
  warm: [
    "Warm up, and leave the overthinking outside./This hour is yours.",
    "Skip the rope and keep the daydream? Wrong order./Your mind is with her. Your feet have to jump./Miss her later. Warm up now./Dependable men prepare. Start preparing.",
    "You can picture her face in perfect detail. Picture your own form./Five minutes of rope. Less than you spent checking if she’s online./You’d cross a city for her. Cross the room and pick up the rope./She’s living today. You’re rehearsing a message. Jump."
  ],
  before: [
    "One honest set./Breathe and focus on you.",
    "You want to protect someone? Keep your own promise first./This set doesn’t care who left you on read./Stand your ground for one set before you dream of standing beside her.",
    "You say you’d do anything for her. Do one hard thing for yourself./You remember when you sent that message. Remember why you started this./Stop auditioning to be her hero. Be your own, for one set./You know her last seen. Do you know your last best?/Daydream you is incredibly disciplined. Let’s meet the real one."
  ],
  miss: [
    "A miss is allowed. Come back./Honest numbers build trust.",
    "Fine, not today. Don’t dress it up as your best if it wasn’t./Reliable means returning after a bad set./You wanted to impress her in your head. Reality wants another session.",
    "You can’t control her answer. You did control how you showed up. Own it./A man she could be proud of doesn’t lie about a missed target./Your imagination gave you twenty reps. The bar disagreed./Sulking about her and sulking about the set: same trap. Get out./Explain to your future self why you quit. If form broke, you were right. If not, he’s waiting."
  ],
  rest: [
    "Rest. No need to check anything./Breathe. You’re doing this for you.",
    "Rest timer, not reply timer./That phone won’t give you a stronger back./Missing her is human. Pausing your life for it is a choice.",
    "Another notification check? Your next set is still missing./She owes you no reply. You owe yourself the next set./You’re giving an empty chat more attention than your own future./You study her words like an exam. Where’s that effort for your goals?/Stare at last seen all you like. It has never added a rep."
  ],
  pr: [
    "That’s yours./Earned, not wished for.",
    "No text needed. You broke a record./She may never know. You do./You earned your own respect today.",
    "For once you didn’t wait for someone else to make your day./She didn’t do that. Missing her didn’t do that. You did./New record. Don’t you dare turn it into a screenshot for her./Proof: the energy you spend overthinking can lift you instead./Remember this next time you think your life starts when she replies."
  ],
  done: [
    "Promise kept./Good. That was for you.",
    "No need to tell her. You showed up./Today your actions said more than any long message./One day or no day with her, this still counts.",
    "If she never comes back, this effort stays. Good./You didn’t get her reply. You got your self-respect. Keep that one./You spent an hour being the man instead of imagining him./Maybe she’ll never see how you changed. Change anyway."
  ],
  skip: [
    "Today is still open./Come back when you’re ready.",
    "You had time to miss her. Where was the time for you?/The plan said today. The chat said nothing. Which did you obey?",
    "She’s not responsible for the days you spend waiting. You are./Another planned day handed to overthinking. Take the next one back./You memorise her details and forget your own schedule./Her silence didn’t cancel your workout. You did."
  ],
  back: [
    "Welcome back. Start easy./Good to see you again.",
    "{days} days. She didn’t stop her life. Why did yours pause?/{days} days off. Dependable is built by coming back.",
    "{days} days lost to waiting. Not one more. Start light, start now./{days} days. Whatever you were hoping she’d send, it wasn’t a training plan./{days} days of being someone’s maybe in your own head. Be your own yes./{days} days away. The man you keep describing doesn’t disappear like that. Return."
  ]
};

const FREQ = { low: 3, normal: 2, often: 1 };

/* Navigation tabs in true visual + DOM order */
const NAV_TABS = ["Home", "Today", "Guide", "History", "Progress"];
const ICON = {
  Home: "M3 11l9-8 9 8M5 10v11h14V10",
  Today: "M4 20h4L20 8l-4-4L4 16zM14 6l4 4",
  Guide: "M7 4l12 8-12 8z",
  History: "M4 6h16v15H4zM4 10h16M9 3v5M15 3v5",
  Progress: "M4 20V10M10 20V4M16 20v-7M22 20H2"
};
const LABEL = {
  Home: "Home",
  Today: "Log",
  Guide: "Train",
  History: "History",
  Progress: "Progress"
};
