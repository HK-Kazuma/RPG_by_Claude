/**
 * 第1章「起」苔の谷ミドリ — 物語データ（会話・石碑・アイテム図鑑・目録・記録画面）。
 *
 * 担当: narrative-designer ／ 型: src/types/story.ts・src/types/game.ts
 * 正本: docs/story/plot_outline.md（4章 第1章）・docs/story/foreshadowing.md
 *
 * 伏線の扱い（foreshadowing.md「運用ルール」）
 * - 伏線になる台詞は、初見で不自然に強調しない。会話ウィンドウでも他の行と同じ見せ方にする。
 * - `foreshadowing` は管理用。画面には出さない。
 * - 回収後の意味は FlavorText の variants（flag.truthRevealed など）に書いておき、3章以降に自動で書き換わる。
 * - 文言を変えたら foreshadowing.md「第1章の設置箇所」も更新すること。
 */
import type {
  BestiaryEntryDefinition,
  ChapterPhase,
  Condition,
  FlagId,
  ForeshadowingId,
  GameEvent,
  ItemDefinition,
} from '../types/game';
import type {
  ArchiveEntry,
  ChapterStoryData,
  DialogueChoice,
  DialogueScene,
  DialogueSpeaker,
  DialogueStep,
  DialogueStyle,
  FragmentRecord,
  SteleRecord,
} from '../types/story';

// ----------------------------------------------------------------------------
// 記述用の小さなヘルパー（データを読みやすくするためだけのもの）
// ----------------------------------------------------------------------------

const say = (
  speaker: DialogueSpeaker,
  text: string,
  style?: DialogueStyle,
  foreshadowing?: readonly ForeshadowingId[],
): DialogueStep => ({
  kind: 'line',
  speaker,
  text,
  ...(style ? { style } : {}),
  ...(foreshadowing ? { foreshadowing } : {}),
});
const narrate = (text: string, foreshadowing?: readonly ForeshadowingId[]): DialogueStep => say('narration', text, 'narration', foreshadowing);
const think = (text: string, foreshadowing?: readonly ForeshadowingId[]): DialogueStep => say('player', text, 'thought', foreshadowing);
const vision = (text: string): DialogueStep => say('narration', text, 'vision');
const run = (event: GameEvent): DialogueStep => ({ kind: 'event', event });
const choose = (choices: readonly DialogueChoice[], prompt?: string): DialogueStep => ({
  kind: 'choice',
  choices,
  ...(prompt ? { prompt } : {}),
});
const phase = (p: ChapterPhase): DialogueStep => run({ type: 'advance_chapter_phase', chapter: 1, phase: p });

// 条件式
const TRUTH: Condition = { kind: 'flag', flag: 'flag.truthRevealed' };
const URA: Condition = { kind: 'layer', layer: 'ura' };
const ALWAYS: Condition = { kind: 'always' };
const atLeast = (p: ChapterPhase): Condition => ({ kind: 'chapterPhaseAtLeast', chapter: 1, phase: p });
const flag = (f: FlagId): Condition => ({ kind: 'flag', flag: f });

// ----------------------------------------------------------------------------
// 話者
// ----------------------------------------------------------------------------

const SPEAKERS: ChapterStoryData['speakers'] = {
  player: 'リオ',
  'npc.shiori': '栞',
  'npc.touma': '長老トウマ',
  'npc.village_child': '里の子ども',
  'enemy.koke_kage': '苔影',
  'boss.nenookina': '根の翁',
};

// ----------------------------------------------------------------------------
// 会話シーン
// ----------------------------------------------------------------------------

const SCENES: readonly DialogueScene[] = [
  // --- 導入①: 成人の儀と旅立ちの品 ---------------------------------------
  {
    id: 'ev.ch1.ceremony',
    location: '灯ノ里・白の祠',
    backdrop: 'village',
    steps: [
      narrate('白の天蓋の下、灯ノ里。\n今日も空は、昨日と同じ白さで明るい。'),
      say('npc.touma', 'リオ。成人の儀、よくぞ迎えた。'),
      say('npc.touma', '今朝、白の母より神託が下った。\n……おぬしが、次の灯守りじゃ。'),
      think('（灯守り。綻びを浄め、灯台に白の灯をともす人……）'),
      say('npc.touma', 'これを授ける。導きの灯（しるべのひ）じゃ。\n白の母の光を宿しておる。'),
      run({ type: 'give_item', itemId: 'item.shirube_lantern', count: 1 }),
      narrate('ランタンの中で、白い炎が静かに揺れた。\n熱くはない。'),
      say('npc.touma', 'そして、この子がおぬしの旅を見守る。'),
      narrate('長老の袖から、一枚の紙がふわりと舞い上がり、鳥の形に折りたたまれた。'),
      say('npc.shiori', 'はじめまして、リオ！ わたしは栞。\nきみの冒険を、一頁も漏らさず綴じていくのがお仕事だよ。', undefined, ['F10']),
      say('npc.shiori', '疲れたら、わたしの頁で休んでね。\n前の頁から、何度だってやり直せるから。', undefined, ['F03']),
      run({ type: 'give_item', itemId: 'item.shiori_page', count: 1 }),
      say('npc.touma', '白露の雫も持ってゆけ。白の母が与える恵みじゃ。\n傷を白く塞いでくれる。', undefined, ['F02']),
      run({ type: 'give_item', itemId: 'item.shiratsuyu', count: 3 }),
      say('npc.touma', '最後にひとつ。\n影獣の言葉に耳を貸してはならぬ。あれは鳴き声に過ぎん。', undefined, ['F05']),
      choose([
        {
          text: 'はい、長老。',
          steps: [say('npc.touma', 'うむ。それでよい。')],
        },
        {
          text: '影獣は、何て鳴いているんですか？',
          steps: [
            run({ type: 'set_flag', flag: 'flag.ch1.askedAboutBeasts', value: true }),
            narrate('長老は、少しだけ目を伏せた。'),
            say('npc.touma', '……聞くでない。\nわしも、先代も、その先代も、そう言うて灯守りを送り出してきた。', undefined, ['F05']),
          ],
        },
      ]),
      say('npc.touma', '務めを終えた灯守りは、皆、白の母のもとへ還る。\n誉れなことじゃ。……行け、リオ。'),
    ],
  },

  // --- 導入②: 里の子どもの問い --------------------------------------------
  {
    id: 'ev.ch1.child_night',
    location: '灯ノ里・東の門',
    backdrop: 'village',
    steps: [
      say('npc.village_child', 'リオ、もう行っちゃうの？'),
      say('npc.village_child', 'ねえ、夜ってなあに？', undefined, ['F04']),
      say('npc.village_child', '古い歌に出てくるの。\nでも、大人に聞いても、だれも知らないって。'),
      choose(
        [
          {
            text: '……分からない。',
            steps: [say('npc.village_child', 'リオも知らないんだ。灯守りなのに。')],
          },
          {
            text: '空が暗くなること……かな？',
            steps: [
              run({ type: 'set_flag', flag: 'flag.ch1.answeredNight', value: true }),
              say('npc.village_child', '空が暗く？ 空はずっと白いよ。へんなの。'),
              think('（自分でも、どうしてそう答えたのか分からなかった）', ['F04']),
            ],
          },
        ],
        '夜ってなあに？',
      ),
      say('npc.shiori', 'さ、行こう。谷が待ってるよ。'),
    ],
  },

  // --- 新エリア到達 ---------------------------------------------------------
  {
    id: 'ev.ch1.valley_arrival',
    location: '苔の谷ミドリ',
    backdrop: 'valley',
    steps: [
      phase('arrived'),
      narrate('里の東。深い緑と苔に覆われた谷は、水が涸れかけていた。'),
      narrate('干からびた巨大な根が、谷の底を這っている。'),
      say('enemy.koke_kage', '（ククル……ククル……）', 'cry', ['F05']),
      say('npc.shiori', '影獣——苔影だね。\n綻びから湧いて、土地を蝕むんだって。'),
      think('（鳴き声が、谷の奥へ奥へと続いている）'),
      say('npc.shiori', '水路の先に石碑があるよ。調べてみよう。'),
    ],
  },

  // --- 謎解き「根に水を還す」（3D の謎解きが実装されるまでの語りによる代替） ------
  {
    id: 'ev.ch1.root_rises',
    location: '苔の谷・大根（おおね）',
    backdrop: 'root',
    steps: [
      narrate('滝へ流れる水門を閉じ、苔の乾いた古い水門を開く。\n蔓を断ち切ると、水路をふさいでいた倒木が転がり落ちた。'),
      narrate('白く乾いた苔の道を、水が走っていく。'),
      narrate('渇いていた大根が水を吸い、ゆっくりと持ち上がった。\n奥への道が開く。'),
      phase('puzzle_solved'),
      narrate('根の隙間で、何か小さなものが丸くなっていた気がした。', ['F06']),
      narrate('どこからか、かすかな鼻歌。……風の音だろうか。'),
      say('npc.shiori', '開いたね！ この先が守護者の間だよ。'),
    ],
  },

  // --- 守護者戦の前 ---------------------------------------------------------
  {
    id: 'ev.ch1.boss_pre',
    location: '大根の洞',
    backdrop: 'arena',
    steps: [
      narrate('苔むした巨木が、洞の前でゆっくりと身を起こした。'),
      say('boss.nenookina', '（オォ……ォ……）', 'cry'),
      say('npc.shiori', '守護者、根の翁……！\n影に呑まれて、狂ってしまったんだって。'),
      say('npc.shiori', 'あの洞の前から動かないね。巣なのかな。', undefined, ['F06']),
      say('npc.shiori', '灯台はあの奥。翁を浄化して、道を開こう！'),
      think('（導きの灯を、強く握る）'),
    ],
  },

  // --- 守護者戦の後: 真実の断片 ---------------------------------------------
  {
    id: 'ev.ch1.boss_post',
    location: '大根の洞',
    backdrop: 'arena',
    steps: [
      phase('boss_defeated'),
      narrate('翁の体が崩れ、苔の欠片が光の粒になってほどけていく。'),
      narrate('洞の奥で、黒いものがきらりと光った。'),
      run({ type: 'give_item', itemId: 'item.black_glass_1', count: 1 }),
      say('npc.shiori', '黒い……硝子？ 覗いてみて。'),
      vision('暗い。\n空が、暗い。'),
      vision('その暗い空に、白い粒がいくつも浮かんでいる。'),
      vision('根の洞の中で、小さな子どもたちが身を寄せ合って眠っている。'),
      vision('誰かが、低い声で歌っている——'),
      phase('fragment_obtained'),
      think('（空が、暗い……？ あの白い粒は、なんだろう）', ['F04']),
      say('npc.shiori', 'きれいな硝子だね。大事にしまっておこう。'),
      narrate('翁のいた場所に、苔の塊が残っていた。\n手に取ると、不思議と温かい。', ['F06']),
      run({ type: 'give_item', itemId: 'item.okina_moss', count: 1 }),
    ],
  },

  // --- 結び: 灯台の点灯 -----------------------------------------------------
  {
    id: 'ev.ch1.beacon',
    location: '苔の谷の灯台',
    backdrop: 'beacon',
    steps: [
      narrate('谷を見下ろす崖の上に、古い灯台が立っていた。'),
      say('npc.shiori', '導きの灯を、台座へ。'),
      narrate('白い炎が灯台へ移る。\n光の柱が立ちのぼり、谷へ降りていく。'),
      run({ type: 'set_flag', flag: 'flag.ch1.beaconLit', value: true }),
      narrate('苔影の鳴き声が、ひとつ、またひとつ止んでいく。'),
      narrate('谷は静かになった。\n緑が、少しだけ褪せて見えた。', ['F01']),
      think('（……静かだ）'),
      say('npc.shiori', '静かになったね。\n大丈夫、ぜんぶ覚えておくから。', undefined, ['F10']),
      say('npc.shiori', '目録にも、ちゃんと書いておいたよ。\n「浄化完了」って。', undefined, ['F01']),
      phase('completed'),
    ],
  },
];

// ----------------------------------------------------------------------------
// 石碑
// ----------------------------------------------------------------------------

const STELES: readonly SteleRecord[] = [
  {
    id: 'stele.ch1.himori',
    chapter: 1,
    name: '灯守りの碑',
    location: '灯ノ里・白の祠のかたわら',
    type: 'stele',
    requiredForSolution: false,
    text: '白の母の灯を運びし者、ここに名を刻む。\n務めを終えし者は白に還り、\nひとひらの頁となる。',
    condition: '名を刻む欄がびっしりと並んでいる。数えると百十一。どの名も白く削られて読めない。',
    foreshadowing: ['F03', 'F07', 'F09'],
    afterRead: [
      run({ type: 'set_flag', flag: 'flag.ch1.readHimoriStele', value: true }),
      think('（百十一人……。自分の名前も、ここに刻まれるんだろうか）'),
      say('npc.shiori', '刻まれるよ。\nそしてわたしが、ちゃんと頁に綴じてあげる。', undefined, ['F03', 'F10']),
    ],
  },
  {
    // puzzles.json の stele.ch1.root と同じ文面（変更するときは両方を直す）
    id: 'stele.ch1.root',
    chapter: 1,
    name: '根の碑',
    location: '苔の谷・水路の分かれ目',
    type: 'stele',
    mirrored: false,
    requiredForSolution: true,
    text: '水は低きを求め、根は渇きの底に眠る。\n濡れた苔は今の道、乾いた苔はかつての道。\nかつての道を、ふたたび満たせ。',
    foreshadowing: ['F06'],
    afterRead: [
      say('npc.shiori', '濡れた苔と、乾いた苔……。\nそういえば谷の苔、色がまだらだったよね。'),
      think('（根は、渇きの底に「眠る」——）'),
    ],
  },
  {
    id: 'stele.ch1.guardian',
    chapter: 1,
    name: '苔に埋もれた碑',
    location: '大根の洞・入口',
    type: 'stele',
    requiredForSolution: false,
    text: 'この洞に　根を張りし者あり\n夜ごと　子らを抱きて　眠らせる\n星の　ひとつ　ともるまで',
    condition: '下半分は、何かで白く削り取られている。',
    foreshadowing: ['F04', 'F06'],
    afterRead: [
      think('（「夜ごと」……。夜って、あの子が聞いてた言葉だ）', ['F04']),
      say('npc.shiori', '古い碑だね。読めない言葉も多いし、気にしなくていいよ。', undefined, ['F10']),
    ],
  },
];

// ----------------------------------------------------------------------------
// アイテム図鑑（型 ItemDefinition。docs/spec.md 9.1）
// ----------------------------------------------------------------------------

const ITEMS: readonly ItemDefinition[] = [
  {
    id: 'item.shirube_lantern',
    name: '導きの灯',
    category: 'key',
    effect: { kind: 'none' },
    maxStack: 1,
    flavor: {
      default: '白の母の光を宿したランタン。灯せるのは灯守りだけ。\n照らされた綻びは浄められ、土地は静けさを取り戻す。',
      variants: [
        {
          condition: TRUTH,
          text: '白の母の光を宿したランタン。\n照らしたものを白く塗りつぶし、写しの上に清書していく——灯守りという「筆」の、筆先。',
        },
      ],
    },
    foreshadowing: ['F01'],
  },
  {
    id: 'item.shiratsuyu',
    name: '白露の雫',
    category: 'consumable',
    effect: { kind: 'heal_hp_ratio', ratio: 0.5 },
    maxStack: 3,
    flavor: {
      default: '白の母が与える恵み。傷を白く塞ぐ。',
      variants: [
        {
          condition: TRUTH,
          text: '白の母が与える恵み。傷を白く塞ぐ。\n塞がった跡に触れると、肌ではなく、まっさらな紙の手触りがする。',
        },
      ],
    },
    useText: {
      default: '',
      variants: [{ condition: TRUTH, text: '傷口が、白い紙のように塞がった。' }],
    },
    foreshadowing: ['F02'],
  },
  {
    id: 'item.shiori_page',
    name: '栞の頁',
    category: 'key',
    effect: { kind: 'none' },
    maxStack: 1,
    flavor: {
      default: '栞が綴じてくれる旅の記録。\n記録が途切れても、前の頁から何度でもやり直せる。',
      variants: [
        {
          condition: TRUTH,
          text: '旅の記録は、頁ごと天蓋へ送られていた。\n「前の頁」には、先に旅立った百十一人ぶんの記録が綴じられている。',
        },
      ],
    },
    foreshadowing: ['F03', 'F10'],
  },
  {
    id: 'item.black_glass_1',
    name: '黒い硝子のかけら①',
    category: 'fragment',
    effect: { kind: 'none' },
    maxStack: 1,
    flavor: {
      default: '黒く透きとおる硝子のかけら。\n覗くと、見たことのない景色が映る。',
      variants: [
        {
          condition: { kind: 'all', conditions: [TRUTH, URA] },
          text: '裏灯にかざすと、映像の続きが見える。\n眠る子どもたちのそばで、根の翁が子守歌を歌っている。',
        },
      ],
    },
    foreshadowing: ['F04', 'F06'],
  },
  {
    id: 'item.okina_moss',
    name: '翁の苔玉',
    category: 'key',
    effect: { kind: 'none' },
    maxStack: 1,
    flavor: {
      default: '根の翁がいた場所に残っていた苔の塊。\n手に取ると、不思議と温かい。',
      variants: [
        {
          condition: TRUTH,
          text: '苔玉の内側は、小さな手の形にくぼんでいる。\n翁はずっと、誰かを抱いて温めていた。',
        },
      ],
    },
    foreshadowing: ['F06'],
  },
];

// ----------------------------------------------------------------------------
// 目録（敵図鑑。型 BestiaryEntryDefinition。docs/spec.md 9.2）
// ----------------------------------------------------------------------------

const BESTIARY: readonly BestiaryEntryDefinition[] = [
  {
    id: 'enemy.koke_kage',
    name: '苔影',
    // 既定文は puzzles.json（4章 specimen_a）の bestiaryText と同じ
    description: {
      default: '苔の谷に湧いた影獣。湿った根の下を好む。浄化済み',
      variants: [
        {
          condition: TRUTH,
          text: '苔の谷に住んでいたヨルの民。湿った根の下で子を育てる。\n「ククル」は、はぐれた子を呼ぶときの言葉だった。上書き済み',
        },
      ],
    },
    trueName: 'ネム',
    foreshadowing: ['F01', 'F05'],
  },
  {
    id: 'boss.nenookina',
    name: '根の翁',
    description: {
      default: '苔の谷の守護者。影に呑まれて狂い、大根の洞に居座っていた巨木の怪物。浄化済み',
      variants: [
        {
          condition: TRUTH,
          text: '苔の谷の守り手。洞の奥に眠るヨルの子らを、根の下にかくまい続けていた。\n「また」と言ったのは、何人もの灯守りを見てきたから。上書き済み',
        },
      ],
    },
    foreshadowing: ['F01', 'F06'],
  },
];

// ----------------------------------------------------------------------------
// 真実の断片
// ----------------------------------------------------------------------------

const FRAGMENTS: readonly FragmentRecord[] = [
  {
    id: 'fragment_1',
    name: '黒い硝子のかけら①　星空と眠る子ら',
    // bosses.json の reward.vision と同じ
    vision: '星の浮かぶ暗い空の下、根の洞で眠る子どもたち',
    note: {
      default: '暗い空。白い粒。眠る子どもたち。\nどれも見たことがないのに、なぜか懐かしい。',
      variants: [
        {
          condition: TRUTH,
          text: '暗い空は「夜」。白い粒は「星」。\n眠っていたのは、ヨルの子どもたち——翁が守っていた、あの洞の中の。',
        },
      ],
    },
  },
];

// ----------------------------------------------------------------------------
// 記録（アーカイブ）画面: 世界・人物・手記
// 手記（notes）は「気になったこと」を主人公の言葉で残す、伏線のヒント帳。
// ----------------------------------------------------------------------------

const ARCHIVE: readonly ArchiveEntry[] = [
  // 世界
  {
    id: 'archive.world.tengai',
    category: 'world',
    title: '白の天蓋',
    unlock: ALWAYS,
    text: {
      default: '世界を覆う乳白色の空。一日じゅう同じ明るさで、翳ることがない。\n天蓋の上には、地上を見守る女神・白の母がいるという。',
      variants: [
        {
          condition: TRUTH,
          text: '天蓋は空ではなかった。外から来た観測者が、大地にかぶせた覆い。\nその下で、世界はずっと清書され続けている。',
        },
      ],
    },
    foreshadowing: ['F04'],
  },
  {
    id: 'archive.world.himori',
    category: 'world',
    title: '灯守り',
    unlock: ALWAYS,
    text: {
      default: '白の母に選ばれ、導きの灯を運ぶ者。\n綻びを浄め、各地の灯台に白の灯をともす。\n務めを終えた灯守りは、白の母のもとへ還るという。',
      variants: [
        {
          condition: TRUTH,
          text: '灯守りは、白の母が清書のために作った「筆」。\n務めを終えた筆は記録に戻される。リオは百十二本目だった。',
        },
      ],
    },
    foreshadowing: ['F03', 'F09'],
  },
  {
    id: 'archive.world.hokorobi',
    category: 'world',
    title: '綻びと影獣',
    unlock: atLeast('arrived'),
    text: {
      default: '大地のあちこちに生まれる黒い裂け目「綻び」。そこから影獣が湧き、土地を蝕む。\n影獣は言葉を持たず、鳴くだけだという。',
      variants: [
        {
          condition: TRUTH,
          text: '影獣は、清書されずに残った大地の本来の住人「ヨルの民」。\n灯の光を通すと輪郭が崩れ、言葉は鳴き声にしか聞こえない。',
        },
      ],
    },
    foreshadowing: ['F05'],
  },
  {
    id: 'archive.world.beacon',
    category: 'world',
    title: '灯台と浄化',
    unlock: flag('flag.ch1.beaconLit'),
    text: {
      default: '灯守りが灯台に白の灯をともすと、その土地は浄化され、影獣はいなくなる。\n苔の谷は、静かになった。',
      variants: [
        {
          condition: TRUTH,
          text: '浄化とは、上書きのこと。\n灯をともした土地からは、住人も、色も、影も消える。苔の谷が静かになったのは、そのせいだった。',
        },
      ],
    },
    foreshadowing: ['F01'],
  },

  // 人物
  {
    id: 'archive.people.rio',
    category: 'people',
    title: 'リオ',
    unlock: ALWAYS,
    text: {
      default: '灯ノ里で育った。成人の儀の日、白の母の神託により灯守りに選ばれた。',
      variants: [
        {
          condition: TRUTH,
          text: '灯ノ里で育った——と、思っていた。\n体は白（空白）でできている。それでも、ここにいる。',
        },
      ],
    },
    foreshadowing: ['F02'],
  },
  {
    id: 'archive.people.shiori',
    category: 'people',
    title: '栞',
    unlock: ALWAYS,
    text: {
      default: '紙の鳥。リオの冒険を一頁も漏らさず綴じていく、明るい案内役。\n口ぐせは「ぜんぶ覚えておくから」。',
      variants: [
        {
          condition: TRUTH,
          text: '白の母の観測端末。見たものすべてを記録し、天蓋へ送っていた。\n「覚えておく」とは、記録して送るということだった。',
        },
      ],
    },
    foreshadowing: ['F10'],
  },
  {
    id: 'archive.people.touma',
    category: 'people',
    title: '長老トウマ',
    unlock: ALWAYS,
    text: {
      default: '灯ノ里の長。これまで何人もの灯守りを見送ってきた。',
      variants: [
        {
          condition: TRUTH,
          text: '清書された里の長。真実を知らないまま、同じ言葉で、同じ送り出しを何度も繰り返してきた。',
        },
        {
          condition: flag('flag.ch1.askedAboutBeasts'),
          text: '灯ノ里の長。これまで何人もの灯守りを見送ってきた。\n影獣の鳴き声について尋ねると、少しだけ目を伏せた。',
        },
      ],
    },
    foreshadowing: ['F05'],
  },
  {
    id: 'archive.people.nenookina',
    category: 'people',
    title: '根の翁',
    unlock: atLeast('boss_defeated'),
    text: {
      default: '苔の谷の守護者。影に呑まれて狂ったとされる巨木の怪物。\n最後まで、大根の洞の前から動かなかった。',
      variants: [
        {
          condition: TRUTH,
          text: 'ヨルの側の守り手。洞の奥に眠る子らを、上書きから守っていた。',
        },
      ],
    },
    foreshadowing: ['F06'],
  },

  // 手記（伏線のヒント帳）
  {
    id: 'archive.note.night',
    category: 'notes',
    title: '「夜ってなあに？」',
    unlock: atLeast('arrived'),
    text: {
      default: '里の子に聞かれた。誰も答えられなかった。古い歌に出てくる言葉らしい。',
      variants: [
        {
          condition: TRUTH,
          text: '夜は、天蓋によって消されていた。\nこの大地の本当の名も——「ヨル」。',
        },
        {
          condition: atLeast('fragment_obtained'),
          text: '里の子に聞かれた。誰も答えられなかった。\nかけらに映っていた空は、暗かった。……あれが、夜？',
        },
        {
          condition: flag('flag.ch1.answeredNight'),
          text: '里の子に聞かれて、「空が暗くなること」と答えてしまった。\nどうしてそう思ったんだろう。',
        },
      ],
    },
    foreshadowing: ['F04'],
  },
  {
    id: 'archive.note.elder',
    category: 'notes',
    title: '長老の言いつけ',
    unlock: atLeast('arrived'),
    text: {
      default: '「影獣の言葉に耳を貸してはならぬ。あれは鳴き声に過ぎん」\n谷の苔影は「ククル」と鳴いていた。',
      variants: [
        {
          condition: TRUTH,
          text: '「ククル」は鳴き声ではなく、子を呼ぶ言葉だった。\n長老の言いつけは、真実に触れさせないための決まり文句だった。',
        },
        {
          condition: flag('flag.ch1.askedAboutBeasts'),
          text: '「影獣の言葉に耳を貸してはならぬ。あれは鳴き声に過ぎん」\n何て鳴いているのか尋ねたら、「聞くでない」と言われた。\n谷の苔影は「ククル」と鳴いていた。',
        },
      ],
    },
    foreshadowing: ['F05'],
  },
  {
    id: 'archive.note.names',
    category: 'notes',
    title: '削られた名前',
    unlock: flag('flag.ch1.readHimoriStele'),
    text: {
      default: '灯守りの碑に刻まれた名は百十一。どれも白く削られていた。\n自分は、百十二人目になる。',
    },
    foreshadowing: ['F03', 'F07', 'F09'],
  },
  {
    id: 'archive.note.shiratsuyu',
    category: 'notes',
    title: '白く塞ぐ',
    unlock: ALWAYS,
    text: {
      default: '長老がくれた白露の雫は「傷を白く塞ぐ」らしい。\n白く、とはどういうことだろう。',
      variants: [{ condition: TRUTH, text: '傷を塞いだのは白——空白。この体は、筆として作られた白でできている。' }],
    },
    foreshadowing: ['F02'],
  },
  {
    id: 'archive.note.shadow',
    category: 'notes',
    title: '根の隙間',
    unlock: atLeast('puzzle_solved'),
    text: {
      default: '大根が持ち上がったとき、根の隙間で何か小さなものが丸くなっていた気がする。\nかすかな鼻歌も聞こえた。風の音だろうか。',
      variants: [{ condition: TRUTH, text: 'あれは、根の下で眠るヨルの子どもだった。鼻歌は、ヨルの子守歌。' }],
    },
    foreshadowing: ['F06'],
  },
  {
    id: 'archive.note.hollow',
    category: 'notes',
    title: '洞を離れない守護者',
    unlock: atLeast('boss_defeated'),
    text: {
      default: '根の翁は、最後まで洞の前から離れなかった。\n洞へ向かう攻撃を、わざわざ自分の体で受けていた。\n「……また、書き換えに来たのか」——「また」？',
      variants: [
        {
          condition: TRUTH,
          text: '翁は洞の子らを守っていた。\n「また」——翁は、何人もの灯守りが同じことをしに来るのを見てきたのだ。',
        },
      ],
    },
    foreshadowing: ['F06'],
  },
  {
    id: 'archive.note.purified',
    category: 'notes',
    title: '「浄化完了」',
    unlock: flag('flag.ch1.beaconLit'),
    text: {
      default: '灯台に灯をともすと、谷は静かになった。\n緑が少し褪せて見えたのは、気のせいだろうか。目録には「浄化完了」と記されている。',
      variants: [{ condition: TRUTH, text: '浄化完了。——本当は、上書き完了。' }],
    },
    foreshadowing: ['F01'],
  },
  {
    id: 'archive.note.promise',
    category: 'notes',
    title: '栞の約束',
    unlock: flag('flag.ch1.beaconLit'),
    text: {
      default: '「大丈夫、ぜんぶ覚えておくから」\n栞はそう言って、今日のことを頁に綴じた。',
      variants: [
        {
          condition: TRUTH,
          text: '「覚えておく」は、天蓋へ送るということ。\nそれでも栞の声は、いつも本当に優しかった。',
        },
      ],
    },
    foreshadowing: ['F10'],
  },
];

// ----------------------------------------------------------------------------
// 章の進行台本（到達 → 謎解き → 守護者戦 → 真実の断片）
// ----------------------------------------------------------------------------

export const CHAPTER1_STORY: ChapterStoryData = {
  chapter: 1,
  label: '第1章　起',
  title: '苔の谷ミドリ',
  speakers: SPEAKERS,
  scenes: SCENES,
  steles: STELES,
  items: ITEMS,
  bestiary: BESTIARY,
  fragments: FRAGMENTS,
  archive: ARCHIVE,
  flow: [
    { kind: 'scene', sceneId: 'ev.ch1.ceremony' },
    { kind: 'stele', steleId: 'stele.ch1.himori', optional: true, prompt: '祠のかたわらに、古い石碑がある。', backdrop: 'village' },
    { kind: 'scene', sceneId: 'ev.ch1.child_night' },
    { kind: 'scene', sceneId: 'ev.ch1.valley_arrival' },
    { kind: 'stele', steleId: 'stele.ch1.root', backdrop: 'valley' },
    { kind: 'scene', sceneId: 'ev.ch1.root_rises' },
    { kind: 'stele', steleId: 'stele.ch1.guardian', optional: true, prompt: '洞の入口に、苔に埋もれた碑がある。', backdrop: 'root' },
    { kind: 'battle', bossId: 'boss.nenookina', preSceneId: 'ev.ch1.boss_pre', postSceneId: 'ev.ch1.boss_post' },
    { kind: 'scene', sceneId: 'ev.ch1.beacon' },
    { kind: 'chapter_end', title: '第1章　苔の谷ミドリ', sub: '— 完 —' },
  ],
  flags: ['flag.ch1.askedAboutBeasts', 'flag.ch1.answeredNight', 'flag.ch1.readHimoriStele', 'flag.ch1.beaconLit'],
};
