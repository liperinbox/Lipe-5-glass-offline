import {
  LedgerState,
  Transaction,
  TransactionSourceKind,
  UserApp,
  UserCategory,
  UserFriend,
} from '../types/ledger';
import {
  ESSENTIAL_CATEGORIES,
  EssentialCategory,
  SKYBLUE_THEME_COLOR,
  getEssentialById,
  matchEssentialByName,
} from './categoryEssentials';
import { FUNNY_HUMAN_LOGOS } from './funnyHumanLogos';
import { createTransactionId } from './parser';

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholeWord(haystackLower: string, needleLower: string): boolean {
  const clean = needleLower.trim();
  if (!clean) return false;
  const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(clean)}(?=$|[^a-z0-9])`, 'i');
  return pattern.test(haystackLower);
}

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

function toTitleCase(text: string): string {
  return text
    .trim()
    .split(/\s+/)
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : ''))
    .join(' ');
}

const EXTRA_CATEGORY_KEYWORDS: Array<{ essentialId: string; keywords: string[] }> = [
  { essentialId: 'food', keywords: ['lunch', 'dinner', 'breakfast', 'ulam', 'kain', 'jollibee', 'mcdo', 'chowking', 'mang inasal', 'grabfood', 'foodpanda', 'carinderia', 'bento', 'rice'] },
  { essentialId: 'groceries', keywords: ['grocery', 'groceries', 'sm supermarket', 'puregold', 'robinsons supermarket', 'landers', 'snr', 's&r', 'waltermart', 'savemore', 'alfamart', '7-eleven', '7eleven', 'ministop', 'palengke'] },
  { essentialId: 'electricity', keywords: ['meralco', 'kuryente', 'electricity', 'electric bill', 'veco', 'cebeco'] },
  { essentialId: 'water', keywords: ['maynilad', 'manila water', 'primewater', 'tubig', 'water bill'] },
  { essentialId: 'rent', keywords: ['rent', 'upa', 'renta', 'apartment', 'condo', 'dorm', 'boarding', 'assoc dues', 'association dues'] },
  { essentialId: 'internet', keywords: ['pldt', 'converge', 'globe fiber', 'skycable', 'wifi', 'wi-fi', 'internet', 'fiber'] },
  { essentialId: 'mobile', keywords: ['mobile load', 'prepaid load', 'postpaid', 'smart load', 'globe load', 'dito', 'gomo', 'tnt', 'tm'] },
  { essentialId: 'transport', keywords: ['pamasahe', 'commute', 'jeepney', 'jeep', 'tricycle', 'angkas', 'joyride', 'moveit', 'move it', 'grab car', 'lrt', 'mrt', 'uv express', 'bus fare'] },
  { essentialId: 'fuel', keywords: ['petron', 'shell', 'caltex', 'seaoil', 'cleanfuel', 'unioil', 'gasolina', 'diesel', 'fuel'] },
  { essentialId: 'car', keywords: ['car loan', 'auto loan', 'car wash', 'carwash', 'easytrip', 'autosweep', 'rfid', 'toll', 'parking', 'change oil', 'vulcanizing'] },
  { essentialId: 'medicine', keywords: ['mercury drug', 'watsons', 'southstar', 'generika', 'medicine', 'gamot', 'vitamins'] },
  { essentialId: 'coffee', keywords: ['starbucks', 'sbux', 'coffee', 'kape', 'milk tea', 'milktea', 'macao', 'coco', 'dakasi', 'merienda', 'snack', 'snacks', 'pastry', 'bread'] },
  { essentialId: 'subscriptions', keywords: ['netflix', 'spotify', 'youtube premium', 'disney', 'icloud', 'google one', 'chatgpt', 'canva', 'adobe', 'prime video'] },
  { essentialId: 'shopping', keywords: ['shopee', 'lazada', 'tiktok shop', 'uniqlo', 'sm department', 'shopping', 'parcel', 'cod'] },
  { essentialId: 'debt', keywords: ['amortization', 'installment', 'credit card bill', 'cc bill', 'loan payment'] },
  { essentialId: 'pets', keywords: ['dog food', 'cat food', 'pet', 'vet', 'grooming'] },
  { essentialId: 'laundry', keywords: ['laundry', 'laba', 'detergent', 'soap', 'shampoo', 'toothpaste'] },
  { essentialId: 'fitness', keywords: ['gym', 'anytime fitness', 'fitness', 'workout'] },
  { essentialId: 'travel', keywords: ['cebupac', 'cebu pacific', 'airasia', 'pal', 'flight', 'hotel', 'airbnb', 'klook', 'agoda'] },
  { essentialId: 'entertainment', keywords: ['cinema', 'sine', 'movie', 'bowling', 'arcade', 'steam', 'valorant', 'mlbb'] },
  { essentialId: 'gifts', keywords: ['gift', 'regalo', 'birthday', 'anniversary', 'christmas'] },
  { essentialId: 'charity', keywords: ['tithe', 'offering', 'church', 'charity', 'donation', 'donate'] },
  { essentialId: 'taxes', keywords: ['bir', 'sss', 'pagibig', 'pag-ibig', 'philhealth', 'tax', 'instapay fee', 'pesonet fee', 'bank fee'] },
];

const HONORIFIC_PREFIXES = [
  'ate', 'kuya', 'tito', 'tita', 'nanay', 'tatay', 'mama', 'papa',
  'sir', "ma'am", 'maam', 'mr', 'mrs', 'ms', 'miss', 'doc', 'engr', 'atty',
];

const PERSON_CUE_PHRASES = [
  'paid to', 'pay to', 'sent to', 'transfer to', 'lend to', 'loan to',
  'borrowed from', 'received from', 'utang kay', 'bayad kay', 'hiram kay',
  'padala kay', 'bigay kay', 'hingi kay', 'utang ni', 'bayad ni', 'hiram ni',
  'from', 'to', 'for', 'kay', 'ni', 'si',
];

const NON_NAME_WORDS = new Set([
  'salary', 'payroll', 'sweldo', 'sahod', 'bonus', 'retainer', 'client', 'invoice',
  'commission', 'freelance', 'project', 'side', 'refund', 'reimbursement', 'allowance',
  'savings', 'deposit', 'withdraw', 'withdrawal', 'transfer', 'cash', 'cashin', 'cashout',
  'pay', 'paid', 'payment', 'bill', 'bills', 'loan', 'debt', 'credit', 'card', 'utang',
  'bayad', 'fee', 'fees', 'tax', 'taxes', 'rent', 'food', 'lunch', 'dinner', 'breakfast',
  'snack', 'snacks', 'coffee', 'grocery', 'groceries', 'market', 'shop', 'store', 'mall',
  'online', 'home', 'house', 'condo', 'apt', 'apartment', 'office', 'work', 'school',
  'tuition', 'church', 'bank', 'wallet', 'account', 'item', 'misc', 'other', 'others',
  'test', 'testing', 'asdf', 'qwer', 'qwerty', 'zxcv', 'xyz', 'abc', 'na', 'none', 'null',
  'today', 'tomorrow', 'yesterday', 'monthly', 'weekly', 'daily', 'me', 'myself', 'you',
  'check', 'balance', 'starting', 'initial', 'carryover', 'income', 'expense', 'outflow',
  'inflow', 'money', 'peso', 'pesos', 'php', 'load', 'wifi', 'internet', 'water', 'electric',
  'electricity', 'gas', 'fuel', 'car', 'auto', 'bus', 'jeep', 'train', 'grab', 'taxi',
  'pet', 'pets', 'dog', 'cat', 'gift', 'gifts', 'travel', 'trip', 'flight', 'hotel',
  'movie', 'game', 'games', 'gym', 'laundry', 'repair', 'health', 'medicine', 'insurance',
  'family', 'kids', 'baby', 'parents', 'friend', 'friends',
]);

// Curated set of common Filipino, English, and international first names
const COMMON_FIRST_NAMES = new Set([
  'aaron', 'abigail', 'adrian', 'aimee', 'aldrin', 'alessandra', 'alex', 'alexa', 'alexis',
  'alice', 'alicia', 'aljon', 'allan', 'alvin', 'alyssa', 'amanda', 'amber', 'amy', 'ana',
  'andre', 'andrea', 'andrew', 'angel', 'angela', 'angelica', 'angelique', 'angelo', 'ann',
  'anna', 'anne', 'anthony', 'april', 'ariana', 'ariel', 'arthur', 'arvin', 'ashley',
  'aubrey', 'audrey', 'ava', 'bea', 'bella', 'ben', 'benjamin', 'benjie', 'bernadette',
  'beth', 'beverly', 'bianca', 'bong', 'boy', 'brandon', 'brenda', 'brent', 'brian',
  'bridget', 'britney', 'brix', 'bryan', 'caitlin', 'caleb', 'camille', 'candice', 'cara',
  'carl', 'carla', 'carlo', 'carlos', 'carmen', 'carmelo', 'carol', 'caroline', 'cassandra',
  'catherine', 'cathy', 'cecelia', 'cedric', 'celine', 'charlene', 'charles', 'charlie',
  'charlotte', 'chester', 'chito', 'chloe', 'cholo', 'chris', 'christian', 'christina',
  'christine', 'claire', 'clara', 'clarence', 'clarisse', 'clint', 'clyde', 'colleen',
  'conrad', 'cora', 'craig', 'cris', 'crystal', 'cynthia', 'daisy', 'dana', 'danica',
  'daniel', 'danielle', 'dante', 'daphne', 'darren', 'darwin', 'dave', 'david', 'dawn',
  'dean', 'debbie', 'deborah', 'denise', 'dennis', 'denver', 'derek', 'desiree', 'dexter',
  'diana', 'diane', 'diego', 'dingdong', 'dodong', 'dominic', 'don', 'donna', 'donny',
  'doris', 'drew', 'dylan', 'earl', 'ed', 'edgar', 'edward', 'edwin', 'elaine', 'eleanor',
  'elena', 'elijah', 'elizabeth', 'ella', 'ellen', 'elmer', 'elmo', 'emil', 'emily',
  'emma', 'emmanuel', 'enrique', 'enzo', 'eric', 'erica', 'erick', 'erika', 'erin',
  'ernest', 'ernie', 'esther', 'ethan', 'eugene', 'eunice', 'eva', 'evan', 'evelyn',
  'fabian', 'faith', 'fatima', 'felix', 'ferdie', 'fernando', 'fidel', 'fiona', 'florence',
  'frances', 'francis', 'franco', 'fred', 'freddie', 'gabriel', 'gabrielle', 'gail',
  'gary', 'gelo', 'gemma', 'genesis', 'george', 'georgia', 'gerald', 'geraldine', 'gerard',
  'gil', 'gilbert', 'gillian', 'gina', 'gino', 'gio', 'glen', 'glenn', 'gloria', 'godfrey',
  'gordon', 'grace', 'greg', 'gregg', 'guillermo', 'gus', 'hannah', 'hans', 'harold',
  'harry', 'hazel', 'heather', 'hector', 'helen', 'henry', 'herbert', 'herman', 'homer',
  'hope', 'howard', 'hugo', 'ian', 'iggy', 'ike', 'inday', 'irene', 'irma', 'isaac',
  'isabel', 'isabella', 'ishmael', 'israel', 'iva', 'ivan', 'ivy', 'jackie', 'jacob',
  'jacqueline', 'jade', 'jairo', 'jake', 'james', 'jamie', 'jan', 'jane', 'janet',
  'janice', 'janine', 'jared', 'jasmine', 'jason', 'jay', 'jaypee', 'jayson', 'jean',
  'jed', 'jeff', 'jefferson', 'jeffrey', 'jennifer', 'jenny', 'jeremy', 'jeric', 'jericho',
  'jerick', 'jerome', 'jerrick', 'jerry', 'jessa', 'jesse', 'jessica', 'jester', 'jethro',
  'jhon', 'jillian', 'jim', 'jimmy', 'joan', 'joanna', 'joanne', 'joaquin', 'jobert',
  'jocelyn', 'joel', 'joey', 'john', 'jolina', 'jomar', 'jon', 'jonah', 'jonas', 'jonathan',
  'jonel', 'jordan', 'jorge', 'jose', 'joseph', 'josephine', 'josh', 'joshua', 'jovi',
  'jovit', 'joy', 'joyce', 'jp', 'juan', 'juancho', 'jude', 'judith', 'judy', 'jules',
  'julia', 'julian', 'juliana', 'julie', 'julius', 'jun', 'june', 'junjun', 'justin',
  'justine', 'kacey', 'karen', 'karl', 'karla', 'kate', 'katelyn', 'kath', 'katherine',
  'kathleen', 'kathryn', 'katrina', 'kay', 'kaye', 'kayla', 'keith', 'kelly', 'kelvin',
  'ken', 'kendra', 'kenji', 'kenneth', 'kent', 'kerry', 'kevin', 'kier', 'kiko', 'kim',
  'kimberly', 'kobe', 'kris', 'krista', 'kristen', 'kristin', 'kristine', 'krystal',
  'kurt', 'kyle', 'kylie', 'kyra', 'lance', 'lancelot', 'lander', 'lara', 'larry',
  'laura', 'lauren', 'laurence', 'lawrence', 'lea', 'leah', 'lena', 'lennon', 'leo',
  'leonard', 'leslie', 'lester', 'levi', 'liam', 'lian', 'lillian', 'lily', 'linda',
  'lindsay', 'liper', 'lisa', 'lito', 'liza', 'lloyd', 'lois', 'lorena', 'lorenzo', 'lori',
  'lorna', 'louie', 'louis', 'louise', 'lowell', 'loy', 'lucas', 'lucia', 'lucy', 'luigi',
  'luis', 'luke', 'lydia', 'lynn', 'macky', 'madeline', 'madison', 'mae', 'maggie',
  'mando', 'manny', 'manuel', 'mara', 'marc', 'marcel', 'marcela', 'marco', 'marcus',
  'margaret', 'maria', 'marian', 'mariel', 'mario', 'marisol', 'marissa', 'marites',
  'marjorie', 'mark', 'marlene', 'marlo', 'marlon', 'marta', 'martha', 'martin', 'marvin',
  'mary', 'maryann', 'mateo', 'matthew', 'maurice', 'max', 'megan', 'mel', 'melanie',
  'melinda', 'melissa', 'melvin', 'mercy', 'mia', 'michaela', 'michael', 'michelle',
  'mico', 'migs', 'miguel', 'mika', 'mike', 'miko', 'mildred', 'milly', 'milo', 'miranda',
  'miriam', 'moises', 'molly', 'mon', 'mona', 'monica', 'monte', 'myrna', 'nadine',
  'nancy', 'naomi', 'nat', 'natalie', 'natasha', 'nate', 'nathan', 'nathaniel', 'neal',
  'neil', 'nelly', 'nelson', 'neneng', 'nestor', 'nick', 'nico', 'nicolas', 'nicole',
  'nikki', 'niko', 'nina', 'ning', 'nino', 'noah', 'noel', 'noemi', 'nonoy', 'nora',
  'norma', 'norman', 'olivia', 'oliver', 'omar', 'onofre', 'orlando', 'oscar', 'owen',
  'pablo', 'paige', 'pamela', 'pancho', 'paolo', 'pat', 'patricia', 'patrick', 'paul',
  'paula', 'pauline', 'pearl', 'pedrito', 'pedro', 'penelope', 'penny', 'pepe', 'percy',
  'peter', 'phil', 'philip', 'phoebe', 'pierre', 'pipay', 'polo', 'poncho', 'precious',
  'priscilla', 'queenie', 'quintin', 'rachel', 'rachelle', 'rafael', 'raffy', 'ralph',
  'ram', 'ramil', 'ramon', 'randolph', 'randy', 'raoul', 'raphael', 'raquel', 'raul',
  'ray', 'raymond', 'raymund', 'rebecca', 'red', 'reggie', 'regina', 'renee', 'renzo',
  'rex', 'rey', 'reymark', 'reynald', 'reynaldo', 'rhea', 'rhoda', 'rhod', 'ria', 'ric',
  'rica', 'ricardo', 'richard', 'ricky', 'rico', 'rigor', 'rita', 'rob', 'robbie',
  'robert', 'roberta', 'roberto', 'robin', 'rocco', 'rocio', 'rod', 'rodel', 'rodney',
  'rodrigo', 'rogelio', 'roger', 'roland', 'rolando', 'roman', 'romeo', 'rommel', 'ron',
  'ronald', 'ronaldo', 'ronnie', 'rosa', 'rosalie', 'rosario', 'rose', 'rosemary',
  'rowel', 'rowena', 'roxanne', 'roy', 'ruben', 'ruby', 'rudy', 'ruel', 'russell',
  'ruth', 'ryan', 'sabrina', 'sally', 'sam', 'samantha', 'samuel', 'sandra', 'sandy',
  'santi', 'santo', 'santos', 'sara', 'sarah', 'savannah', 'scott', 'sean', 'sebastian',
  'selena', 'sergio', 'seth', 'shane', 'sharon', 'shawn', 'sheila', 'shelly', 'sheryl',
  'shirley', 'sid', 'sienna', 'simon', 'sofia', 'sonia', 'sonny', 'sophia', 'sophie',
  'spencer', 'stacey', 'stacy', 'stanley', 'stella', 'stephanie', 'stephen', 'steve',
  'steven', 'sue', 'susan', 'susana', 'suzanne', 'sydney', 'sylvia', 'tania', 'tanya',
  'tara', 'ted', 'teddy', 'terence', 'teresa', 'terry', 'tess', 'tessa', 'thea', 'theo',
  'theresa', 'thomas', 'tiffany', 'tim', 'timo', 'timothy', 'tina', 'tito', 'toby',
  'tom', 'tomas', 'tommy', 'tonio', 'tonton', 'tony', 'tracy', 'travis', 'trevor',
  'tricia', 'trina', 'trisha', 'troy', 'tyler', 'ulysses', 'urbano', 'valerie', 'vanessa',
  'vera', 'veronica', 'vic', 'vicente', 'vicky', 'vico', 'victoria', 'vince', 'vincent',
  'violet', 'virgilio', 'virginia', 'vivian', 'von', 'wally', 'walter', 'warren',
  'wayne', 'wendell', 'wendy', 'wesley', 'whitney', 'wilbert', 'wilfredo', 'william',
  'willie', 'willy', 'wilma', 'wilson', 'winnie', 'winston', 'xander', 'xavier',
  'yasmin', 'yuri', 'yvette', 'yvonne', 'zach', 'zachary', 'zack', 'zandro', 'zenon', 'zoe',
]);

function isPlausibleNameToken(word: string): boolean {
  const clean = word.replace(/['’-]/g, '');
  if (!/^[a-zA-Z]{2,20}$/.test(clean)) return false;
  if (NON_NAME_WORDS.has(word.toLowerCase()) || NON_NAME_WORDS.has(clean.toLowerCase())) {
    return false;
  }
  // Reject triple repeated letters like "aaa", "xxx"
  if (/(.)\1\1/i.test(clean)) return false;
  // Must contain at least one vowel (y included) so consonant-mash gibberish is rejected
  if (!/[aeiouyAEIOUY]/.test(clean)) return false;
  return true;
}

function detectEssentialCategory(description: string): EssentialCategory | undefined {
  const lower = description.toLowerCase();
  for (const extra of EXTRA_CATEGORY_KEYWORDS) {
    if (extra.keywords.some((kw) => containsWholeWord(lower, kw))) {
      const found = getEssentialById(extra.essentialId);
      if (found) return found;
    }
  }

  // Check essential category labels & keywords with whole-word boundaries (skipping overly broad 'app'/'transfer' alone unless matched cleanly)
  for (const cat of ESSENTIAL_CATEGORIES) {
    if (containsWholeWord(lower, cat.label.toLowerCase())) return cat;
    const safeKeywords = cat.keywords.filter((kw) => kw !== 'app' && kw !== 'transfer');
    if (safeKeywords.some((kw) => containsWholeWord(lower, kw))) {
      return cat;
    }
  }

  return matchEssentialByName(description);
}

function detectPersonName(description: string): string | undefined {
  const trimmed = description.trim();
  if (!trimmed) return undefined;

  // 1. Honorific + Name (e.g. "Ate Maya", "Kuya Ben", "Sir Alex", "Tita Maria Cruz")
  for (const prefix of HONORIFIC_PREFIXES) {
    const re = new RegExp(
      `(?:^|\\s)${escapeRegExp(prefix)}\\.?\\s+([a-zA-Z][a-zA-Z'-]{1,18}(?:\\s+[a-zA-Z][a-zA-Z'-]{1,18})?)`,
      'i'
    );
    const match = trimmed.match(re);
    if (match && match[1]) {
      const words = match[1].trim().split(/\s+/).filter(isPlausibleNameToken);
      if (words.length > 0) {
        return toTitleCase(`${prefix} ${words.join(' ')}`);
      }
    }
  }

  // 2. Person-context cue phrase (e.g. "Utang kay Carlo", "Paid to Jenny", "From Mark")
  for (const cue of PERSON_CUE_PHRASES) {
    const re = new RegExp(
      `(?:^|\\s)${escapeRegExp(cue)}\\s+([a-zA-Z][a-zA-Z'-]{1,18}(?:\\s+[a-zA-Z][a-zA-Z'-]{1,18})?)`,
      'i'
    );
    const match = trimmed.match(re);
    if (match && match[1]) {
      const rawWords = match[1].trim().split(/\s+/);
      const validWords: string[] = [];
      for (const w of rawWords) {
        if (isPlausibleNameToken(w)) {
          validWords.push(w);
        } else {
          break;
        }
      }
      if (validWords.length > 0) {
        const candidate = toTitleCase(validWords.join(' '));
        // If cue is generic like 'to'/'from'/'for', verify at least the first word is a known name or capitalized proper noun
        const isGenericCue = cue === 'to' || cue === 'from' || cue === 'for';
        const firstRaw = rawWords[0];
        const firstIsKnown = COMMON_FIRST_NAMES.has(firstRaw.toLowerCase());
        const firstIsCapitalized = /^[A-Z][a-z]+$/.test(firstRaw);
        if (!isGenericCue || firstIsKnown || firstIsCapitalized) {
          return candidate;
        }
      }
    }
  }

  // 3. Token-level scan for known first names (e.g. "Juan", "Maria Santos", "Kevin")
  const rawTokens = trimmed
    .replace(/[^a-zA-Z\s'-]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  for (let i = 0; i < rawTokens.length; i++) {
    const tokenLower = rawTokens[i].toLowerCase();
    if (COMMON_FIRST_NAMES.has(tokenLower)) {
      const parts = [rawTokens[i]];
      if (i + 1 < rawTokens.length && isPlausibleNameToken(rawTokens[i + 1])) {
        parts.push(rawTokens[i + 1]);
      }
      return toTitleCase(parts.join(' '));
    }
  }

  // 4. Standalone Full Name (2-3 capitalized words like "Renz Villanueva")
  if (rawTokens.length >= 2 && rawTokens.length <= 3) {
    const allProper = rawTokens.every(
      (t) => /^[A-Z][a-z]{1,18}$/.test(t) && isPlausibleNameToken(t)
    );
    if (allProper) {
      return toTitleCase(rawTokens.join(' '));
    }
  }

  return undefined;
}

/**
 * Automatically detects and assigns Option (App / Category / Friend) and Logo
 * for any transaction that does not yet have a valid assigned option, creating new
 * Apps, Categories, or Friends in the Me tab lists when needed.
 *
 * Non-words or unrecognized labels without a matching logo are assigned to Category
 * with no logo yet (`iconId` omitted).
 */
export function autoAssignLedgerTransactions(
  state: LedgerState,
  onlyTxIds?: Set<string>
): LedgerState {
  const apps: UserApp[] = [...(state.apps ?? [])];
  const categories: UserCategory[] = [...(state.categories ?? [])];
  const friends: UserFriend[] = [...(state.friends ?? [])];

  const appIdSet = new Set(apps.map((a) => a.id));
  const categoryIdSet = new Set(categories.map((c) => c.id));
  const friendIdSet = new Set(friends.map((f) => f.id));

  let changed = false;
  let seq = 0;
  const now = Date.now();

  const isExistingValidAssignment = (tx: Transaction): boolean => {
    if (!tx.sourceKind || !tx.sourceId) return false;
    if (tx.sourceKind === 'app') return appIdSet.has(tx.sourceId);
    if (tx.sourceKind === 'category') return categoryIdSet.has(tx.sourceId);
    if (tx.sourceKind === 'friend') return friendIdSet.has(tx.sourceId);
    return false;
  };

  const nextTransactions = state.transactions.map((tx) => {
    if (onlyTxIds && !onlyTxIds.has(tx.id)) return tx;
    if (tx.deficitBankTxId) return tx;
    if (isExistingValidAssignment(tx)) return tx;

    const desc = tx.description.trim();
    if (!desc) return tx;
    const descLower = desc.toLowerCase();

    const assign = (kind: TransactionSourceKind, id: string): Transaction => {
      changed = true;
      return {
        ...tx,
        sourceKind: kind,
        sourceId: id,
      };
    };

    // 1. Exact case-insensitive match against already saved Apps, Friends, or Categories
    const exactFriend = friends.find((f) => f.name.trim().toLowerCase() === descLower);
    if (exactFriend) return assign('friend', exactFriend.id);

    const exactApp = apps.find((a) => a.name.trim().toLowerCase() === descLower);
    if (exactApp) return assign('app', exactApp.id);

    const exactCat = categories.find((c) => c.name.trim().toLowerCase() === descLower);
    if (exactCat) return assign('category', exactCat.id);

    // 2. Check if description has an honorific person prefix before an app-like word (e.g. "Ate Maya")
    const hasHonorificCue = HONORIFIC_PREFIXES.some((p) =>
      new RegExp(`(?:^|\\s)${escapeRegExp(p)}\\.?\\s+[a-zA-Z]`, 'i').test(desc)
    );

    // 3. Whole-word match against already saved Apps (unless explicitly an honorific person reference)
    if (!hasHonorificCue) {
      const savedAppMatch = apps.find((a) => {
        const base = a.name.replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
        return base.length >= 2 && containsWholeWord(descLower, base);
      });
      if (savedAppMatch) return assign('app', savedAppMatch.id);
    }

    // 4. Whole-word match against already saved Friends
    const savedFriendMatch = friends.find((f) => {
      const nameLower = f.name.trim().toLowerCase();
      return nameLower.length >= 2 && containsWholeWord(descLower, nameLower);
    });
    if (savedFriendMatch) return assign('friend', savedFriendMatch.id);

    // Detect a new Person Name -> auto-add to Me tab Friends list with a funny human logo
    const detectedName = detectPersonName(desc);
    if (detectedName) {
      const nameLower = detectedName.toLowerCase();
      const existingFriend = friends.find(
        (f) => f.name.trim().toLowerCase() === nameLower
      );
      if (existingFriend) {
        return assign('friend', existingFriend.id);
      }
      seq += 1;
      const logoCfg =
        FUNNY_HUMAN_LOGOS[(friends.length + hashString(nameLower)) % FUNNY_HUMAN_LOGOS.length];
      const newFriend: UserFriend = {
        id: createTransactionId(),
        name: detectedName,
        logoId: logoCfg.id,
        color: logoCfg.bg,
        createdAt: now + seq,
      };
      friends.unshift(newFriend);
      friendIdSet.add(newFriend.id);
      return assign('friend', newFriend.id);
    }

    // 5. Whole-word match against already saved Categories
    const savedCategoryMatch = categories.find((c) => {
      const catLower = c.name.trim().toLowerCase();
      return catLower.length >= 2 && containsWholeWord(descLower, catLower);
    });
    if (savedCategoryMatch) return assign('category', savedCategoryMatch.id);

    // Match against the 30 Essential Categories -> auto-add to Me tab Categories list with logo
    const matchedEssential = detectEssentialCategory(desc);
    if (matchedEssential) {
      const existingEssential = categories.find(
        (c) =>
          c.iconId === matchedEssential.id ||
          c.name.trim().toLowerCase() === matchedEssential.label.toLowerCase()
      );
      if (existingEssential) {
        return assign('category', existingEssential.id);
      }
      seq += 1;
      const newCategory: UserCategory = {
        id: createTransactionId(),
        name: matchedEssential.label,
        color: SKYBLUE_THEME_COLOR,
        iconId: matchedEssential.id,
        createdAt: now + seq,
      };
      categories.unshift(newCategory);
      categoryIdSet.add(newCategory.id);
      return assign('category', newCategory.id);
    }

    // 6. Fallback: unrecognized word / non-word / generic label -> assign to Category with NO logo yet
    const existingUnmatched = categories.find(
      (c) => c.name.trim().toLowerCase() === descLower
    );
    if (existingUnmatched) {
      return assign('category', existingUnmatched.id);
    }

    seq += 1;
    const noLogoCategory: UserCategory = {
      id: createTransactionId(),
      name: desc,
      color: SKYBLUE_THEME_COLOR,
      createdAt: now + seq,
    };
    categories.unshift(noLogoCategory);
    categoryIdSet.add(noLogoCategory.id);
    return assign('category', noLogoCategory.id);
  });

  if (!changed) return state;

  return {
    ...state,
    apps,
    categories,
    friends,
    transactions: nextTransactions,
  };
}
