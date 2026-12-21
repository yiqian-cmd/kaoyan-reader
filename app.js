/* ============================================================
   词境 · 考研英语每日阅读
   Single-page app. No dependencies.
   ============================================================ */
(function () {
  "use strict";

  /* ----------------------------------------------------------
     Constants
     ---------------------------------------------------------- */

  const STORE = {
    settings: "cijing.settings.v1",
    history: "cijing.history.v1",
    historyDeleted: "cijing.historyDeleted.v1",
    historyClearedAt: "cijing.historyClearedAt.v1",
    stats: "cijing.stats.v1",
    dict: "cijing.dict.v1",
    translate: "cijing.translate.v1",
    draft: "cijing.draft.v1",
    theme: "cijing.theme.v1"
  };

  const LENGTHS = {
    short: { label: "短", words: 260, maxTokens: 5200 },
    standard: { label: "标准", words: 350, maxTokens: 6400 },
    long: { label: "长", words: 460, maxTokens: 8192 }
  };

  // 一次取词的数量上限：今天的新词 + 复习词一次性全部放入（足够覆盖每日上限和到期复习）
  const WORD_LIMIT = 400;
  // 单篇文章最多容纳的目标词数（每篇超过这个数就自动分篇）
  const BATCH_MAX = 100;

  const PROVIDERS = [
    {
      id: "deepseek",
      name: "DeepSeek",
      baseUrl: "https://api.deepseek.com",
      model: "deepseek-chat",
      note: "官方接口，性价比高，适合每天生成。"
    },
    {
      id: "siliconflow",
      name: "硅基流动",
      baseUrl: "https://api.siliconflow.cn/v1",
      model: "deepseek-ai/DeepSeek-V3",
      note: "聚合平台，模型名可按控制台实际名称修改。"
    },
    {
      id: "zhipu",
      name: "智谱",
      baseUrl: "https://open.bigmodel.cn/api/paas/v4",
      model: "glm-4-flash",
      note: "glm-4-flash 通常有免费额度。"
    },
    {
      id: "moonshot",
      name: "Kimi",
      baseUrl: "https://api.moonshot.cn/v1",
      model: "moonshot-v1-8k",
      note: "长文本能力好，模型名按控制台修改。"
    },
    {
      id: "openai",
      name: "OpenAI",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      note: "需要可访问 OpenAI 的网络环境。"
    },
    {
      id: "ollama",
      name: "Ollama 本地",
      baseUrl: "http://localhost:11434/v1",
      model: "qwen2.5:7b",
      note: "本机模型，无需 Key；需先 ollama serve。"
    },
    {
      id: "custom",
      name: "自定义",
      baseUrl: "",
      model: "",
      note: "任何兼容 OpenAI /chat/completions 的服务。"
    }
  ];

  const STATUS_META = {
    known: { label: "认识", cls: "on-known" },
    fuzzy: { label: "模糊", cls: "on-fuzzy" },
    unknown: { label: "生词", cls: "on-unknown" }
  };

  const DEFAULT_SETTINGS = {
    provider: "deepseek",
    baseUrl: "https://api.deepseek.com",
    model: "deepseek-chat",
    apiKey: "",
    temperature: 0.82,
    length: "standard",
    topic: "auto",
    translation: true,
    questions: true,
    wordsPer: 80
  };

  const SYSTEM_PROMPT =
    "你是有多年命题经验的考研英语命题组老师，熟悉英语一/英语二阅读 Part A 的选材、篇章结构、设题方式和干扰项设计。" +
    "你写的文章贴近《经济学人》《卫报》《科学美国人》等考研真题常选外刊的评论或科普文章，观点明确、论证严密、句式有难度，绝不写成故事、对话或单词释义的堆砌。" +
    "你只输出合法 JSON，不输出 Markdown 代码块、前后缀说明或任何多余文字。";

  const DEMO_ARTICLE = {
    title: "The Price of Endless Attention",
    topic: "科技与媒介",
    passage: `Few readers would deny that the way we encounter information has changed. A generation ago, a thoughtful essay arrived on paper, bounded by an editor's judgment and a reader's unhurried attention. Today it competes with an [[abundant]] supply of alerts, clips and posts, each engineered to capture the next few seconds. The result is not simply a faster reading habit; it is a different relationship with ideas.

Defenders of this shift [[advocate]] a familiar argument: choice is liberation. If readers can [[integrate]] news, opinion and entertainment into a single stream, they will supposedly become better informed. The claim sounds [[plausible]], but the evidence is more [[ambiguous]] than it first appears. Platforms [[accumulate]] detailed records of what holds our gaze, then use that data to refine what we see next. Convenience and manipulation can share the same interface, and users rarely [[perceive]] where one ends and the other begins.

Critics often [[assess]] the damage in moral terms, blaming short attention spans or lazy readers. That explanation is too simple. A more [[compelling]] account begins with incentives. When advertising rewards time spent rather than understanding gained, platforms have a [[fundamental]] [[incentive]] to keep us scrolling. Outrage travels faster than nuance, and a [[coherent]] argument is expensive to produce. None of this [[contradict|contradicts]] the idea that readers are free agents; it simply reminds us that freedom is shaped by the environment in which it is exercised.

Some researchers therefore [[advocate]] structural remedies. They propose [[diverse]] feeds, transparent ranking and tools that help users [[enhance]] their control over recommendations. Yet [[empirical]] support for any single fix remains thin. What works for a teenager may [[diminish]] the benefits for a busy parent, and a policy that looks effective in one country may [[undermine]] trust in another. The [[inevitable]] conclusion is that no technical adjustment can [[justify]] abandoning the harder work of teaching discernment.

Reading well has always required effort. The question is whether we can [[retain]] that effort when every design cue rewards its opposite. If we cannot, the loss will be [[fundamental]] rather than cosmetic: not merely fewer long articles, but a [[diminish|diminished]] capacity to follow an argument to its end. The remedy is unlikely to be a single app or rule. It begins with a decision, made repeatedly, to treat attention as something worth protecting.`,
    translation: [
      "很少有读者会否认，我们接触信息的方式已经改变。上一代人读到的是一篇经过深思熟虑的文章，它印在纸上，受编辑判断的约束，也享有读者不慌不忙的注意力。如今，它却要与大量提醒、短视频和帖子争夺注意力，而这些东西被设计出来，就是为了抓住接下来那几秒钟。结果不只是阅读习惯变快，而是我们与思想之间建立起了一种不同的关系。",
      "这场转变的拥护者提倡一个熟悉的论点：选择即解放。如果读者能把新闻、观点和娱乐整合进同一个信息流，他们按理说会变得更见多识广。这个说法听起来似乎合理，但证据比初看时更加模棱两可。平台积累关于什么能留住我们目光的详细记录，再用这些数据来调整我们接下来看到的内容。便利与操纵可以共享同一个界面，而用户很少察觉到二者的边界在哪里。",
      "批评者常常从道德层面评估这种损害，把问题归咎于注意力持续时间短或读者懒惰。这种解释过于简单。更有说服力的解释要从激励机制说起。当广告奖励的是用户停留的时间而非获得的理解时，平台就有一种根本性的动机让我们不断下滑。愤怒比细微差别传播得更快，而一篇连贯的论证生产成本高昂。这一切并不否认读者是自由的行动者；它只是提醒我们，自由是由行使自由的环境塑造的。",
      "因此，一些研究者主张进行结构性补救。他们提出多元的信息流、透明的排序机制，以及帮助用户增强对推荐内容控制力的工具。然而，支持任何单一解决方案的实证证据仍然薄弱。对青少年有效的做法，可能会削弱它对忙碌家长的益处；在一个国家看起来有效的政策，可能会削弱另一个国家的信任。不可避免的结论是：任何技术调整都无法为放弃教授辨别力这项更艰难的工作提供正当理由。",
      "读好书一直需要付出努力。问题在于，当每一个设计线索都在奖励相反的行为时，我们是否还能保持这种努力。如果不能，损失将是根本性的，而非表面性的：不只是长文章变少，而是追随一个论证直到终点的能力被削弱。补救之道不太可能是某个应用或某条规则。它始于一个反复做出的决定：把注意力当作值得保护的东西。"
    ],
    words: [
      { word: "abundant", phonetic: "/əˈbʌndənt/", pos: "adj.", meaning: "丰富的；充裕的", collocation: "an abundant supply of", example: "The region has abundant natural resources but limited infrastructure." },
      { word: "accumulate", phonetic: "/əˈkjuːmjəleɪt/", pos: "v.", meaning: "积累，积聚", collocation: "accumulate data", example: "Over the years she accumulated a remarkable collection of letters." },
      { word: "advocate", phonetic: "/ˈædvəkeɪt/", pos: "v.", meaning: "提倡，主张；拥护", collocation: "advocate reform", example: "Many economists advocate raising the retirement age." },
      { word: "ambiguous", phonetic: "/æmˈbɪɡjuəs/", pos: "adj.", meaning: "模棱两可的，含糊不清的", collocation: "an ambiguous reply", example: "The instructions were ambiguous enough to invite several interpretations." },
      { word: "assess", phonetic: "/əˈses/", pos: "v.", meaning: "评估，评价", collocation: "assess the impact", example: "It is too early to assess the full impact of the policy." },
      { word: "coherent", phonetic: "/kəʊˈhɪərənt/", pos: "adj.", meaning: "连贯的，条理清楚的", collocation: "a coherent argument", example: "She offered a coherent explanation for the sudden change." },
      { word: "compelling", phonetic: "/kəmˈpelɪŋ/", pos: "adj.", meaning: "令人信服的；引人入胜的", collocation: "compelling evidence", example: "The report offers compelling evidence that the programme works." },
      { word: "contradict", phonetic: "/ˌkɒntrəˈdɪkt/", pos: "v.", meaning: "反驳；与……矛盾", collocation: "contradict a claim", example: "The new findings contradict earlier assumptions about memory." },
      { word: "diminish", phonetic: "/dɪˈmɪnɪʃ/", pos: "v.", meaning: "减少，减弱；贬低", collocation: "diminish the value", example: "Constant interruptions diminish our ability to concentrate." },
      { word: "diverse", phonetic: "/daɪˈvɜːs/", pos: "adj.", meaning: "多种多样的，不同的", collocation: "a diverse range of", example: "The city is home to a diverse range of communities." },
      { word: "empirical", phonetic: "/ɪmˈpɪrɪkl/", pos: "adj.", meaning: "以经验为依据的，实证的", collocation: "empirical evidence", example: "The theory is elegant but lacks empirical support." },
      { word: "enhance", phonetic: "/ɪnˈhɑːns/", pos: "v.", meaning: "提高，增强", collocation: "enhance efficiency", example: "Good lighting can enhance both comfort and productivity." },
      { word: "fundamental", phonetic: "/ˌfʌndəˈmentl/", pos: "adj.", meaning: "根本的；基础的", collocation: "a fundamental change", example: "Trust is fundamental to any lasting partnership." },
      { word: "incentive", phonetic: "/ɪnˈsentɪv/", pos: "n.", meaning: "激励，动机", collocation: "a financial incentive", example: "The tax break gives firms an incentive to invest." },
      { word: "inevitable", phonetic: "/ɪnˈevɪtəbl/", pos: "adj.", meaning: "不可避免的", collocation: "an inevitable consequence", example: "Some delay is inevitable when so many people are involved." },
      { word: "integrate", phonetic: "/ˈɪntɪɡreɪt/", pos: "v.", meaning: "整合，使融合", collocation: "integrate into", example: "The city has struggled to integrate new arrivals into its schools." },
      { word: "justify", phonetic: "/ˈdʒʌstɪfaɪ/", pos: "v.", meaning: "证明……正当；为……辩护", collocation: "justify the cost", example: "Nothing can justify treating employees so poorly." },
      { word: "perceive", phonetic: "/pəˈsiːv/", pos: "v.", meaning: "察觉，认为", collocation: "perceive as", example: "Children often perceive risk differently from adults." },
      { word: "plausible", phonetic: "/ˈplɔːzəbl/", pos: "adj.", meaning: "看似合理的，似乎可信的", collocation: "a plausible explanation", example: "Her account sounds plausible, but it does not match the timeline." },
      { word: "retain", phonetic: "/rɪˈteɪn/", pos: "v.", meaning: "保持，保留；记住", collocation: "retain control", example: "The company struggled to retain experienced staff." },
      { word: "undermine", phonetic: "/ˌʌndəˈmaɪn/", pos: "v.", meaning: "逐渐削弱；暗中破坏", collocation: "undermine confidence", example: "Repeated delays undermined public confidence in the project." }
    ],
    questions: [
      {
        stem: "The passage is mainly concerned with ______.",
        options: [
          "why digital platforms are more profitable than newspapers",
          "how the attention economy is reshaping the way people read and think",
          "how to eliminate distraction from modern life",
          "whether readers should give up long-form journalism"
        ],
        answer: "B",
        explanation: "全文围绕注意力经济如何改变阅读习惯、认知方式与社会环境展开，B 概括最全面。A 只是背景，C、D 都过于绝对。",
        evidence: "The result is not simply a faster reading habit; it is a different relationship with ideas."
      },
      {
        stem: "According to Paragraph 2, platforms use the data they accumulate to ______.",
        options: [
          "train editors to produce better opinion pieces",
          "decide which content users will see next",
          "measure how much readers actually understand",
          "reduce the cost of advertising"
        ],
        answer: "B",
        explanation: "第二段明确说平台记录什么能吸引目光，再“refine what we see next”，即决定用户接下来看到的内容。",
        evidence: "Platforms accumulate detailed records of what holds our gaze, then use that data to refine what we see next."
      },
      {
        stem: "The author implies that blaming readers' short attention spans is ______.",
        options: [
          "a view supported by strong empirical evidence",
          "the most compelling explanation available",
          "an oversimplification that ignores structural incentives",
          "a necessary first step toward reform"
        ],
        answer: "C",
        explanation: "作者说这种解释“too simple”，并指出更有说服力的解释要从平台的激励机制出发，因此 C 最准确。",
        evidence: "That explanation is too simple. A more compelling account begins with incentives."
      },
      {
        stem: "The word \"undermine\" in Paragraph 4 is closest in meaning to ______.",
        options: ["strengthen", "weaken", "justify", "replace"],
        answer: "B",
        explanation: "“undermine trust” 指逐渐削弱信任，与 weaken 最接近。",
        evidence: "...a policy that looks effective in one country may undermine trust in another."
      },
      {
        stem: "Which of the following best describes the author's attitude toward the prospect of reading well?",
        options: [
          "Confident that a single technological fix will solve the problem.",
          "Indifferent to the fate of long-form reading.",
          "Concerned, yet convinced that sustained effort is still necessary.",
          "Hostile to any form of digital reading."
        ],
        answer: "C",
        explanation: "作者既担忧注意力经济带来的损失，又在结尾强调补救始于反复做出的决定，态度是“担忧但仍相信持续努力”。",
        evidence: "It begins with a decision, made repeatedly, to treat attention as something worth protecting."
      }
    ]
  };

  const DEMO_WORDS = DEMO_ARTICLE.words.map(function (w) {
    return { word: w.word, meaning: w.meaning };
  });

  /* ----------------------------------------------------------
     本地词库查词（阅读页任意单词点击）
     ---------------------------------------------------------- */

  const BANK_BY_WORD = new Map();
  (Array.isArray(window.REDBOOK) ? window.REDBOOK : []).forEach(function (row) {
    if (!Array.isArray(row)) return;
    const key = String(row[0] || "").toLowerCase();
    if (key && !BANK_BY_WORD.has(key)) BANK_BY_WORD.set(key, row);
  });

  const DICT_LOOKUP_CACHE = new Map();
  const DICT_IRREGULAR = {
    was: "be", were: "be", been: "be", am: "be", is: "be", are: "be",
    had: "have", has: "have", did: "do", does: "do",
    went: "go", gone: "go", came: "come", saw: "see", seen: "see",
    took: "take", taken: "take", gave: "give", given: "give",
    found: "find", thought: "think", brought: "bring", bought: "buy",
    taught: "teach", caught: "catch", made: "make", said: "say",
    told: "tell", felt: "feel", kept: "keep", left: "leave", lost: "lose",
    meant: "mean", met: "meet", paid: "pay", sent: "send", spent: "spend",
    built: "build", heard: "hear", held: "hold", stood: "stand",
    understood: "understand", wrote: "write", written: "write",
    spoke: "speak", spoken: "speak", broke: "break", broken: "break",
    chose: "choose", chosen: "choose", drove: "drive", driven: "drive",
    rose: "rise", risen: "rise", grew: "grow", grown: "grow",
    knew: "know", known: "know", threw: "throw", thrown: "throw",
    flew: "fly", flown: "fly", drew: "draw", drawn: "draw",
    won: "win", began: "begin", begun: "begin", drank: "drink",
    drunk: "drink", ran: "run", sat: "sit", sang: "sing", sung: "sing",
    swam: "swim", swum: "swim", men: "man", women: "woman",
    children: "child", feet: "foot", teeth: "tooth", mice: "mouse",
    better: "good", best: "good", worse: "bad", worst: "bad"
  };

  const COMMON_GLOSS = {
    a: "art. 一（个）；任一", an: "art. 一（个）；任一", the: "art. 这；那；这些；那些（定冠词）",
    be: "v. 是；存在；成为", am: "v. 是（be 的第一人称单数现在式）", is: "v. 是（be 的第三人称单数现在式）",
    are: "v. 是（be 的复数现在式）", was: "v. 是（be 的过去式单数）", were: "v. 是（be 的过去式复数）",
    been: "v. be 的过去分词", being: "v. be 的现在分词；n. 存在",
    have: "v. 有；拥有；经历", has: "v. 有（have 的第三人称单数现在式）", had: "v. 有（have 的过去式/过去分词）",
    do: "v. 做；干；助动词", does: "v. 做（do 的第三人称单数现在式）", did: "v. 做（do 的过去式）",
    i: "pron. 我", me: "pron. 我（宾格）", my: "pron. 我的", mine: "pron. 我的（东西）",
    you: "pron. 你；你们", your: "pron. 你的；你们的", yours: "pron. 你的；你们的（东西）",
    he: "pron. 他", him: "pron. 他（宾格）", his: "pron. 他的", she: "pron. 她",
    her: "pron. 她（宾格）；她的", hers: "pron. 她的（东西）", it: "pron. 它", its: "pron. 它的",
    we: "pron. 我们", us: "pron. 我们（宾格）", our: "pron. 我们的", ours: "pron. 我们的（东西）",
    they: "pron. 他们；它们", them: "pron. 他们；它们（宾格）", their: "pron. 他们的", theirs: "pron. 他们的（东西）",
    this: "pron. 这；这个", that: "pron. 那；那个；conj. 引导从句", these: "pron. 这些", those: "pron. 那些",
    who: "pron. 谁", whom: "pron. 谁（宾格）", whose: "pron. 谁的", which: "pron. 哪一个；哪些",
    what: "pron. 什么；所…的事物", where: "adv. 在哪里；在…的地方", when: "adv. 什么时候；conj. 当…时",
    why: "adv. 为什么", how: "adv. 怎样；多么",
    and: "conj. 和；并且", or: "conj. 或者；否则", but: "conj. 但是；除了", so: "conj. 所以；adv. 如此",
    yet: "conj. 然而；adv. 还", nor: "conj. 也不", for: "prep. 为了；对于；conj. 因为",
    if: "conj. 如果；是否", because: "conj. 因为", although: "conj. 虽然", though: "conj. 虽然；不过",
    while: "conj. 当…时；虽然；而", whether: "conj. 是否；不管", as: "conj. 当…时；因为；像；prep. 作为",
    than: "conj. 比", of: "prep. …的；由…组成；关于", to: "prep. 到；向；对于；动词不定式符号",
    in: "prep. 在…里面；在…方面；adv. 进入", on: "prep. 在…上；关于；在…时候",
    at: "prep. 在（某地/某时）；向", by: "prep. 由；通过；在…旁边；到…为止",
    with: "prep. 和…一起；带有；用；随着", from: "prep. 从；来自；由于", into: "prep. 进入；变成",
    onto: "prep. 到…上", over: "prep. 在…上方；超过；遍及", under: "prep. 在…下面；少于；在…情况下",
    about: "prep. 关于；大约；adv. 大约", after: "prep./conj. 在…之后", before: "prep./conj. 在…之前",
    between: "prep. 在…之间（两者）", among: "prep. 在…之间（三者以上）", through: "prep. 穿过；通过；经历",
    during: "prep. 在…期间", without: "prep. 没有；不", within: "prep. 在…之内",
    against: "prep. 反对；靠着；对抗", across: "prep. 横过；穿过；在…对面", along: "prep. 沿着",
    around: "prep. 在…周围；大约", behind: "prep. 在…后面；落后于", below: "prep. 在…下面",
    beside: "prep. 在…旁边", beyond: "prep. 超出；在…那边", near: "prep. 在…附近；adj. 近的",
    off: "prep./adv. 离开；脱离；关闭", out: "adv. 出去；向外", up: "adv. 向上；起来", down: "adv. 向下",
    per: "prep. 每；按照",
    all: "adj./pron. 全部；所有", any: "adj./pron. 任何；一些", both: "adj./pron. 两者都",
    each: "adj./pron. 每个", every: "adj. 每个；每隔", either: "adj./pron. 两者之一；也",
    neither: "adj./pron. 两者都不", other: "adj./pron. 其他的；另一个", another: "adj./pron. 另一个；又一个",
    some: "adj./pron. 一些；某个", many: "adj./pron. 许多", much: "adj./pron. 许多；adv. 非常",
    more: "adj./adv. 更多；更", most: "adj./adv. 最多；大多数", few: "adj./pron. 很少的；少数",
    fewer: "adj. 更少的", less: "adj./adv. 更少的；较少", least: "adj./adv. 最少的",
    several: "adj./pron. 几个；若干", such: "adj. 这样的；如此的", own: "adj. 自己的；v. 拥有",
    same: "adj. 相同的；同样的", different: "adj. 不同的；有差异的",
    here: "adv. 这里；在这里", there: "adv. 那里；存在", now: "adv. 现在",
    today: "adv./n. 今天；现今", tomorrow: "adv./n. 明天", yesterday: "adv./n. 昨天",
    ago: "adv. 以前", soon: "adv. 不久；很快", always: "adv. 总是；一直", often: "adv. 经常",
    sometimes: "adv. 有时", never: "adv. 从不；决不", usually: "adv. 通常", again: "adv. 再次；又",
    also: "adv. 也；而且", too: "adv. 也；太", very: "adv. 非常", quite: "adv. 相当；很",
    rather: "adv. 宁可；相当", just: "adv. 刚刚；只是；恰好", only: "adv. 只；仅仅",
    even: "adv. 甚至；即使", still: "adv. 仍然；但是", already: "adv. 已经",
    ever: "adv. 曾经；无论何时", once: "adv. 一次；曾经；conj. 一旦",
    not: "adv. 不；没有", no: "adj./adv. 没有；不", yes: "adv. 是；对", cannot: "v. 不能；无法",
    will: "modal v. 将；愿意；n. 意志", would: "modal v. 将会；愿意；过去常常",
    shall: "modal v. 将；应该", should: "modal v. 应该；将会", can: "modal v. 能；可以",
    could: "modal v. 能；可能；可以", may: "modal v. 可能；可以",
    might: "modal v. 可能；可以（may 的过去式）", must: "modal v. 必须；一定",
    one: "num./pron. 一；一个", two: "num. 二；两个", three: "num. 三；三个",
    first: "adj./adv. 第一；首先", second: "adj./adv. 第二；其次；n. 秒",
    last: "adj. 最后的；上一个；v. 持续", next: "adj./adv. 下一个；接下来",
    people: "n. 人们；民族", person: "n. 人；个人", man: "n. 男人；人类", woman: "n. 女人",
    child: "n. 孩子；儿童", world: "n. 世界", year: "n. 年；年度", day: "n. 天；日子；时期",
    time: "n. 时间；次数；v. 计时", way: "n. 方法；道路；方向", thing: "n. 事情；东西",
    life: "n. 生命；生活", idea: "n. 想法；主意；概念", question: "n. 问题；v. 询问；质疑",
    use: "v./n. 使用；利用", help: "v./n. 帮助；有助于", record: "n. 记录；唱片；v. 记录",
    parent: "n. 父亲或母亲；父母", app: "n. 应用程序", short: "adj. 短的；简短的；不足的",
    long: "adj. 长的；长时间的；adv. 长久地", good: "adj. 好的；有益的", bad: "adj. 坏的；有害的",
    free: "adj. 自由的；免费的；v. 释放", busy: "adj. 忙碌的；繁忙的",
    lazy: "adj. 懒惰的；懒散的", thin: "adj. 薄的；瘦的；稀少的",
    expensive: "adj. 昂贵的；花费高的", small: "adj. 小的；少的", big: "adj. 大的；重要的",
    new: "adj. 新的；新近的", old: "adj. 老的；旧的", young: "adj. 年轻的",
    high: "adj. 高的；高级的；adv. 高高地", low: "adj. 低的；矮的；adv. 低",
    early: "adj./adv. 早的；早期的", late: "adj./adv. 迟的；晚期的",
    important: "adj. 重要的；重大的", possible: "adj. 可能的；可行的"
  };

  function dictKey(value) {
    return String(value || "").toLowerCase().replace(/[’']s$/u, "").replace(/^[^a-z]+|[^a-z]+$/g, "");
  }

  function dictBaseCandidates(word, maxDepth) {
    const out = [];
    const seen = new Set([word]);
    let frontier = [word];
    for (let depth = 0; depth < (maxDepth || 3); depth++) {
      const next = [];
      frontier.forEach(function (current) {
        const candidates = [];
        const add = function (candidate) {
          if (!candidate || candidate.length < 2 || seen.has(candidate)) return;
          seen.add(candidate);
          candidates.push(candidate);
        };
        if (DICT_IRREGULAR[current]) add(DICT_IRREGULAR[current]);
        if (current.endsWith("ies") && current.length > 4) add(current.slice(0, -3) + "y");
        if (current.endsWith("ves")) { add(current.slice(0, -3) + "f"); add(current.slice(0, -3) + "fe"); }
        if (current.endsWith("es")) add(current.slice(0, -2));
        if (current.endsWith("s")) add(current.slice(0, -1));
        if (current.endsWith("ied")) add(current.slice(0, -3) + "y");
        if (current.endsWith("ier")) add(current.slice(0, -3) + "y");
        if (current.endsWith("iest")) add(current.slice(0, -4) + "y");
        if (current.endsWith("ed")) { add(current.slice(0, -2)); add(current.slice(0, -1)); }
        if (current.endsWith("ing")) { add(current.slice(0, -3)); add(current.slice(0, -3) + "e"); }
        if (current.endsWith("ly")) add(current.slice(0, -2));
        if (current.endsWith("ily")) add(current.slice(0, -3) + "y");
        if (current.endsWith("ally")) add(current.slice(0, -4));
        if (current.endsWith("er")) { add(current.slice(0, -2)); add(current.slice(0, -1)); }
        if (current.endsWith("est")) { add(current.slice(0, -3)); add(current.slice(0, -2)); }
        if (current.endsWith("ion")) { add(current.slice(0, -3)); add(current.slice(0, -3) + "e"); }
        if (current.endsWith("ation")) add(current.slice(0, -5));
        if (current.endsWith("sion")) add(current.slice(0, -4));
        if (current.endsWith("ive")) { add(current.slice(0, -3)); add(current.slice(0, -3) + "e"); }
        if (current.endsWith("ity")) add(current.slice(0, -3));
        if (current.endsWith("iness")) add(current.slice(0, -5) + "y");
        if (current.endsWith("ment")) { add(current.slice(0, -4)); add(current.slice(0, -4) + "e"); }
        ["ness", "ment", "ful", "less", "ous", "al", "able", "ible", "ize", "ise", "ify"].forEach(function (suffix) {
          if (current.endsWith(suffix)) add(current.slice(0, -suffix.length));
        });
        const doubled = current.match(/^(.+?)([bcdfghjklmnpqrstvwxz])\2(ed|ing|er|est)$/);
        if (doubled) {
          add(doubled[1] + doubled[2]);
          add(doubled[1] + doubled[2] + "e");
        }
        candidates.forEach(function (candidate) {
          out.push(candidate);
          next.push(candidate);
        });
      });
      frontier = next;
      if (!frontier.length) break;
    }
    return out;
  }

  function lookupBankRow(surface) {
    const key = dictKey(surface);
    if (!key) return null;
    if (DICT_LOOKUP_CACHE.has(key)) return DICT_LOOKUP_CACHE.get(key);
    let row = BANK_BY_WORD.get(key) || null;
    if (!row) {
      const candidates = dictBaseCandidates(key, 3);
      for (let i = 0; i < candidates.length; i++) {
        row = BANK_BY_WORD.get(candidates[i]) || null;
        if (row) break;
      }
    }
    DICT_LOOKUP_CACHE.set(key, row || null);
    return row || null;
  }

  function parsePosMeaning(raw) {
    const text = String(raw || "").trim();
    const match = text.match(/^\s*((?:modal\s+v|adj|adv|n|vt|vi|v|prep|conj|pron|num|art|int|aux|abbr)\.)\s*/i);
    if (!match) return { pos: "", meaning: text };
    return { pos: match[1], meaning: text.slice(match[0].length) };
  }

  function bankRowToNote(row) {
    if (!row) return null;
    const parsed = parsePosMeaning(row[1]);
    return {
      word: String(row[0] || "").toLowerCase(),
      phonetic: row[2] ? "[" + row[2] + "]" : "",
      pos: parsed.pos,
      meaning: parsed.meaning || String(row[1] || ""),
      collocation: "",
      example: "",
      source: "bank"
    };
  }

  function localWordNote(surface) {
    const key = dictKey(surface);
    if (!key) return null;
    const row = lookupBankRow(key);
    if (row) return bankRowToNote(row);
    let commonKey = key;
    let common = COMMON_GLOSS[key];
    if (!common) {
      const candidates = dictBaseCandidates(key, 3);
      for (let i = 0; i < candidates.length; i++) {
        if (COMMON_GLOSS[candidates[i]]) {
          commonKey = candidates[i];
          common = COMMON_GLOSS[commonKey];
          break;
        }
      }
    }
    if (common) {
      const parsed = parsePosMeaning(common);
      return {
        word: commonKey,
        phonetic: "",
        pos: parsed.pos,
        meaning: parsed.meaning,
        collocation: "",
        example: "",
        source: "common"
      };
    }
    return null;
  }

  /* ----------------------------------------------------------
     State & DOM
     ---------------------------------------------------------- */

  const state = {
    words: [],
    settings: loadJSON(STORE.settings, DEFAULT_SETTINGS, true),
    stats: loadJSON(STORE.stats, { days: [], total: 0, words: {} }),
    history: loadJSON(STORE.history, []),
    historyDeleted: loadJSON(STORE.historyDeleted, {}),
    historyClearedAt: Number(loadJSON(STORE.historyClearedAt, 0)) || 0,
    article: null,
    meta: null,
    currentHistoryId: "",
    linkedWord: "",
    answers: {},
    submitted: false,
    busy: false,
    proxyReady: false,
    showTranslation: false,
    cloze: false,
    batch: null,
    promptWords: null,
    selection: { text: "", seq: 0 },
    grammar: null,
    grammarBusy: false,
    toastTimer: 0,
    statusTimer: 0,
    statusStart: 0,
    popWord: "",
    popTarget: null,
    lastError: "",
    dict: loadJSON(STORE.dict, {})
  };

  if (!state.stats || typeof state.stats !== "object") state.stats = { days: [], total: 0, words: {} };
  if (!Array.isArray(state.stats.days)) state.stats.days = [];
  if (!state.stats.words || typeof state.stats.words !== "object") state.stats.words = {};
  if (!Array.isArray(state.history)) state.history = [];
  if (!state.historyDeleted || typeof state.historyDeleted !== "object" || Array.isArray(state.historyDeleted)) state.historyDeleted = {};
  if (typeof state.historyClearedAt !== "number") state.historyClearedAt = 0;
  if (!state.dict || typeof state.dict !== "object" || Array.isArray(state.dict)) state.dict = {};
  if (!state.settings || typeof state.settings !== "object" || Array.isArray(state.settings)) {
    state.settings = clone(DEFAULT_SETTINGS);
  } else {
    state.settings = Object.assign({}, DEFAULT_SETTINGS, state.settings);
  }

  const $ = function (sel, root) { return (root || document).querySelector(sel); };
  const $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  const els = {
    html: document.documentElement,
    wordInput: $("#wordInput"),
    wordCount: $("#wordCount"),
    parseHint: $("#parseHint"),
    wordChips: $("#wordChips"),
    lengthSeg: $("#lengthSeg"),
    wordsPerSeg: $("#wordsPerSeg"),
    wordsPerHint: $("#wordsPerHint"),
    topicSelect: $("#topicSelect"),
    translationToggle: $("#translationToggle"),
    questionsToggle: $("#questionsToggle"),
    generateBtn: $("#generateBtn"),
    genStatus: $("#genStatus"),
    miniStats: $("#miniStats"),
    emptyState: $("#emptyState"),
    articleView: $("#articleView"),
    articleBody: $("#articleBody"),
    artTitle: $("#artTitle"),
    artMeta: $("#artMeta"),
    artDate: $("#artDate"),
    artBadge: $("#artBadge"),
    coverageBox: $("#coverageBox"),
    batchBar: $("#batchBar"),
    batchTitle: $("#batchTitle"),
    batchHint: $("#batchHint"),
    nextBatchBtn: $("#nextBatchBtn"),
    grammarBtn: $("#grammarBtn"),
    editTitleBtn: $("#editTitleBtn"),
    grammarSection: $("#grammarSection"),
    grammarList: $("#grammarList"),
    grammarCount: $("#grammarCount"),
    questionsSection: $("#questionsSection"),
    questions: $("#questions"),
    qCount: $("#qCount"),
    submitAnswers: $("#submitAnswers"),
    resetAnswers: $("#resetAnswers"),
    scoreLine: $("#scoreLine"),
    wordGrid: $("#wordGrid"),
    addUnknownBtn: $("#addUnknownBtn"),
    titleModal: $("#titleModal"),
    titleInput: $("#titleInput"),
    saveTitleBtn: $("#saveTitleBtn"),
    bilingualBtn: $("#bilingualBtn"),
    clozeBtn: $("#clozeBtn"),
    regenerateBtn: $("#regenerateBtn"),
    exportBtn: $("#exportBtn"),
    toast: $("#toast"),
    selectionBar: $("#selectionBar"),
    selectionHead: $("#selectionHead"),
    selectionSource: $("#selectionSource"),
    selectionResult: $("#selectionResult"),
    selectionClose: $("#selectionClose"),
    wordPop: $("#wordPop"),
    popContent: $("#popContent"),
    popClose: $("#popClose"),
    settingsModal: $("#settingsModal"),
    promptModal: $("#promptModal"),
    importModal: $("#importModal"),
    historyModal: $("#historyModal"),
    providerRow: $("#providerRow"),
    baseUrl: $("#baseUrl"),
    modelName: $("#modelName"),
    apiKey: $("#apiKey"),
    connStatus: $("#connStatus"),
    promptText: $("#promptText"),
    promptScopeSelect: $("#promptScopeSelect"),
    promptCompactToggle: $("#promptCompactToggle"),
    importText: $("#importText"),
    importStatus: $("#importStatus"),
    historyList: $("#historyList"),
    historyCount: $("#historyCount"),
    modeHint: $("#modeHint")
  };

  const GENERATE_BTN_HTML = els.generateBtn.innerHTML;
  const WORD_RE_CACHE = new Map();
  let dictLookupSeq = 0;

  /* ----------------------------------------------------------
     Utilities
     ---------------------------------------------------------- */

  function loadJSON(key, fallback, mergeDefaults) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return clone(fallback);
      const parsed = JSON.parse(raw);
      if (parsed === null || parsed === undefined) return clone(fallback);
      if (mergeDefaults && fallback && !Array.isArray(fallback) && parsed && typeof parsed === "object") {
        return Object.assign({}, clone(fallback), parsed);
      }
      return parsed;
    } catch (err) {
      return clone(fallback);
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function cleanInline(value) {
    return String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  }

  /* ----------------------------------------------------------
     单词朗读（Web Speech API）
     手机浏览器注意事项：
     1. 微信 / QQ / 微博等内置浏览器没有 speechSynthesis，需要用系统浏览器打开；
     2. iOS / Android 要求第一次朗读由用户点击触发，页面自动静默朗读可能被拦截；
     3. iOS 上 cancel() 后立刻 speak() 有时会吞掉声音，这里做了延后一拍的处理。
     ---------------------------------------------------------- */

  const speechState = {
    hintShown: false,
    lastUtterance: null,
    blockedWarned: false,
    unlocked: false,
    hasGesture: false,
    pending: "",
    lastText: "",
    lastAt: 0
  };

  function speechUnavailableReason() {
    if (typeof window === "undefined" || !window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== "function") {
      return "unsupported";
    }
    const ua = (navigator && navigator.userAgent) || "";
    if (/MicroMessenger|MQQBrowser|QQ\/|Weibo|AlipayClient|DingTalk|baiduboxapp/i.test(ua)) return "inapp";
    return "";
  }

  function speechHint(reason, force) {
    if (speechState.hintShown && !force) return;
    speechState.hintShown = true;
    let message = "当前浏览器不支持英文朗读，请用系统浏览器（Safari / Chrome）打开。";
    if (reason === "inapp") {
      message = "微信 / QQ 等内置浏览器不支持朗读，请点右上角「···」选择在系统浏览器（Safari / Chrome）中打开。";
    } else if (reason === "not-allowed") {
      message = "浏览器拦截了自动朗读，请点卡片或释义框里的「朗读」按钮播放；iPhone 请同时检查静音开关和音量。";
    } else if (reason === "voice") {
      message = "手机没有可用的英文语音包。请在系统设置里安装/启用英文 TTS（iPhone：设置 → 辅助功能 → 朗读内容 → 声音 → 英语；Android：设置 → 语言和输入法 → 文字转语音）。";
    }
    if (window.CIJING && typeof window.CIJING.toast === "function") window.CIJING.toast(message, "error");
  }

  function pickEnglishVoice(voices) {
    let fallback = null;
    for (let i = 0; i < voices.length; i++) {
      const voice = voices[i];
      const lang = String(voice.lang || "");
      if (/^en[-_]/i.test(lang)) {
        fallback = fallback || voice;
        if (/^en[-_]US/i.test(lang)) return voice;
        if (/^en[-_]GB/i.test(lang) && !fallback) fallback = voice;
      }
    }
    return fallback;
  }

  function isIOSDevice() {
    return /iP(hone|ad|od)/i.test(navigator.userAgent || "") ||
      (typeof navigator.maxTouchPoints === "number" && navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent || ""));
  }

  function isTouchDevice() {
    const ua = (navigator && navigator.userAgent) || "";
    return (/Mobi|Android|iPhone|iPad|iPod/i.test(ua)) ||
      (typeof navigator !== "undefined" && typeof navigator.maxTouchPoints === "number" && navigator.maxTouchPoints > 0 && /Macintosh/i.test(ua));
  }

  // 手机浏览器要求第一次朗读由点击/触摸触发；页面加载后自动朗读会被拦截，
  // 所以先把想读的词暂存，用户第一次触摸时立刻补读。
  function markSpeechGesture() {
    if (speechState.hasGesture) return;
    speechState.hasGesture = true;
    const pending = speechState.pending;
    speechState.pending = "";
    if (pending) speakText(pending);
  }

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    ["pointerdown", "touchstart", "mousedown", "keydown"].forEach(function (name) {
      document.addEventListener(name, markSpeechGesture, { passive: true });
    });
  }

  function speakText(text) {
    const value = String(text || "").trim();
    if (!value) return false;
    const unavailable = speechUnavailableReason();
    if (unavailable) {
      speechHint(unavailable);
      return false;
    }
    const synth = window.speechSynthesis;
    // 同一个词在 500ms 内被重复触发（例如触摸事件 + click 事件）时只读一次
    if (speechState.lastText === value && Date.now() - speechState.lastAt < 500 && (synth.speaking || synth.pending)) {
      return true;
    }
    if (isTouchDevice() && !speechState.hasGesture) {
      speechState.pending = value;
      return true;
    }
    try {
      const utterance = new window.SpeechSynthesisUtterance(value);
      utterance.lang = "en-US";
      utterance.rate = 0.9;
      utterance.pitch = 1;
      utterance.volume = 1;
      let voices = [];
      try { voices = typeof synth.getVoices === "function" ? synth.getVoices() : []; } catch (err) { voices = []; }
      const voice = pickEnglishVoice(voices);
      if (voice) utterance.voice = voice;
      utterance.onstart = function () {
        speechState.unlocked = true;
        speechState.blockedWarned = false;
      };
      utterance.onerror = function (event) {
        const code = event && event.error;
        if (code === "not-allowed") {
          if (!speechState.blockedWarned) {
            speechState.blockedWarned = true;
            speechHint("not-allowed");
          }
        } else if (code === "synthesis-unavailable" || code === "language-unavailable" || code === "voice-unavailable" || code === "synthesis-failed") {
          speechHint("voice");
        }
        // canceled / interrupted 是主动取消上一个词时触发的，不算错误
      };
      // 防止 utterance 被垃圾回收导致部分移动浏览器无声
      speechState.lastUtterance = utterance;
      speechState.lastText = value;
      speechState.lastAt = Date.now();

      const busy = synth.speaking || synth.pending;
      if (busy) {
        try { synth.cancel(); } catch (err) { /* ignore */ }
        if (isIOSDevice() && speechState.unlocked) {
          setTimeout(function () {
            try {
              speechState.lastUtterance = utterance;
              synth.speak(utterance);
            } catch (err) { /* ignore */ }
          }, 80);
        } else {
          try { synth.speak(utterance); } catch (err) { /* ignore */ }
        }
      } else {
        synth.speak(utterance);
      }
      return true;
    } catch (err) {
      speechHint("unsupported");
      return false;
    }
  }

  window.CIJING_SPEAK = speakText;
  window.CIJING_SPEECH = {
    speak: speakText,
    unavailableReason: speechUnavailableReason,
    isSupported: function () { return !speechUnavailableReason(); }
  };

  function cleanBlock(value) {
    return String(value == null ? "" : value)
      .replace(/\r\n?/g, "\n")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function listOf(value) {
    if (Array.isArray(value)) return value;
    if (value && typeof value === "object") return Object.values(value);
    return [];
  }

  function debounce(fn, wait) {
    let t = 0;
    return function () {
      const args = arguments;
      const self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, wait);
    };
  }

  function pad(n) { return String(n).padStart(2, "0"); }

  function dateKey(d) {
    const x = d ? new Date(d) : new Date();
    return x.getFullYear() + "-" + pad(x.getMonth() + 1) + "-" + pad(x.getDate());
  }

  function fmtDate(ts) {
    const d = new Date(ts || Date.now());
    if (isNaN(d.getTime())) return "";
    const opts = { month: "long", day: "numeric" };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
    try {
      return new Intl.DateTimeFormat("zh-CN", opts).format(d);
    } catch (err) {
      return d.getFullYear() + "年" + (d.getMonth() + 1) + "月" + d.getDate() + "日";
    }
  }

  function fmtDateTime(ts) {
    const d = new Date(ts || Date.now());
    if (isNaN(d.getTime())) return "";
    return d.getFullYear() + "/" + pad(d.getMonth() + 1) + "/" + pad(d.getDate()) +
      " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function toast(message, type) {
    const el = els.toast;
    el.textContent = message;
    el.className = "toast show" + (type === "error" ? " error" : "");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      el.className = "toast";
    }, 3400);
  }

  function stripMarkers(text) {
    return String(text || "").replace(/\[\[([^\]|\n]{1,80})(?:\|([^\]\n]{1,80}))?\]\]/g, function (_, base, surface) {
      return surface || base;
    });
  }

  function countWords(text) {
    const plain = stripMarkers(text);
    const matches = plain.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g);
    return matches ? matches.length : 0;
  }

  function splitParagraphs(passage) {
    let parts = String(passage || "").split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(Boolean);
    if (parts.length <= 1 && String(passage || "").indexOf("\n") >= 0) {
      parts = String(passage || "").split(/\n+/).map(function (p) { return p.trim(); }).filter(Boolean);
    }
    return parts;
  }

  function safeFileName(name) {
    return String(name || "reading").replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, "-").slice(0, 48) || "reading";
  }

  function downloadText(filename, text) {
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (err) { /* fall through */ }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      ta.style.top = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (err) {
      return false;
    }
  }

  /* ----------------------------------------------------------
     Word list parsing
     ---------------------------------------------------------- */

  const POS_RE = /\b(?:n|v|vt|vi|adj|adv|prep|conj|pron|num|art|int|aux|phr)\./gi;
  const STOP_WORDS = new Set([
    "a", "an", "the", "and", "or", "of", "to", "in", "on", "at", "for", "with",
    "is", "are", "was", "were", "be", "been", "being", "it", "this", "that",
    "these", "those", "i", "you", "he", "she", "we", "they", "as", "by"
  ]);

  function parseWordList(text) {
    const lines = String(text || "").split(/\r?\n/);
    const map = new Map();
    let ignored = 0;
    let duplicates = 0;

    for (let i = 0; i < lines.length; i++) {
      let line = lines[i].trim();
      if (!line || /^(?:#|\/\/)/.test(line)) continue;

      line = line.replace(/^\s*(?:\(\d+\)|\d+[\.\)、])\s*/, "");
      line = line.replace(/\/[^\/\n]{1,40}\//g, " ");
      line = line.replace(/\[[^\]\n]{1,40}\]/g, " ");

      const cnIndex = line.search(/[\u4e00-\u9fff]/);
      let enPart = cnIndex >= 0 ? line.slice(0, cnIndex) : line;
      let zhPart = cnIndex >= 0 ? line.slice(cnIndex) : "";

      enPart = enPart.replace(POS_RE, " ");
      enPart = enPart.replace(/[（(][^）)]*[）)]/g, " ").replace(/[（(][^）)]*$/, " ");

      const alpha = enPart.match(/[A-Za-z][A-Za-z'’-]*/g) || [];
      const filtered = alpha.filter(function (token) {
        return !STOP_WORDS.has(token.toLowerCase());
      });

      if (!filtered.length) { ignored++; continue; }

      let word = "";
      if (filtered.length === 1) {
        word = filtered[0];
      } else if (filtered.length <= 3) {
        word = filtered.join(" ");
      } else {
        word = filtered[0];
      }

      word = word.toLowerCase().replace(/^[-'’]+|[-'’]+$/g, "");
      if (!/^[a-z][a-z'’-]*(?: [a-z][a-z'’-]*){0,2}$/.test(word)) { ignored++; continue; }
      if (word.length < 2) { ignored++; continue; }

      let meaning = cleanInline(zhPart);
      meaning = meaning.replace(/^[\s:：,，;；\-—–（(]+/, "").replace(/[\s:：,，;；\-—–）)]+$/, "");
      if (!meaning) {
        const tail = enPart.replace(/[A-Za-z][A-Za-z'’ -]*/g, " ").trim();
        if (tail && /^[\x20-\x7E]{2,60}$/.test(tail)) meaning = cleanInline(tail);
      }
      if (meaning.length > 90) meaning = meaning.slice(0, 90).trim();

      if (map.has(word)) {
        duplicates++;
        const existing = map.get(word);
        if (meaning && (!existing.meaning || meaning.length > existing.meaning.length)) {
          existing.meaning = meaning;
        }
      } else {
        map.set(word, { word: word, meaning: meaning });
      }
    }

    let words = Array.from(map.values());
    if (words.length > WORD_LIMIT) {
      ignored += words.length - WORD_LIMIT;
      words = words.slice(0, WORD_LIMIT);
    }
    return { words: words, ignored: ignored, duplicates: duplicates };
  }

  function wordsToText(words) {
    return words.map(function (w) {
      return w.word + (w.meaning ? " " + w.meaning : "");
    }).join("\n");
  }

  function setInputWords(words) {
    clearBatch();
    els.wordInput.value = wordsToText(words);
    refreshWordState();
  }

  function refreshWordState() {
    const parsed = parseWordList(els.wordInput.value);
    state.words = parsed.words;
    // 词单变了，之前复制的提示词对应的词单就不再可信
    state.promptWords = null;

    els.wordCount.textContent = parsed.words.length ? parsed.words.length + " 个单词" : "0 个单词";
    const hints = [];
    if (parsed.duplicates) hints.push("合并 " + parsed.duplicates + " 个重复");
    if (parsed.ignored) hints.push("忽略 " + parsed.ignored + " 行");
    els.parseHint.textContent = hints.length ? hints.join(" · ") : (parsed.words.length ? "最多 " + WORD_LIMIT + " 个" : "");

    renderChips(parsed.words);
    els.generateBtn.disabled = parsed.words.length === 0 || state.busy;
    updateWordsPerHint();
    saveDraftSoon();
  }

  function renderChips(words) {
    if (!words.length) {
      els.wordChips.innerHTML = "";
      return;
    }
    const visible = words.slice(0, 12);
    let html = visible.map(function (w) {
      return '<span class="chip">' + esc(w.word) +
        '<button type="button" data-remove="' + esc(w.word) + '" aria-label="移除 ' + esc(w.word) + '">×</button></span>';
    }).join("");
    if (words.length > visible.length) {
      html += '<span class="chip chip-more">+' + (words.length - visible.length) + '</span>';
    }
    els.wordChips.innerHTML = html;
  }

  const saveDraftSoon = debounce(function () {
    saveJSON(STORE.draft, els.wordInput.value);
  }, 350);

  function removeWord(word) {
    const next = state.words.filter(function (w) { return w.word !== word; });
    setInputWords(next);
  }

  function appendUnknownWords() {
    if (!state.article || !state.meta) {
      toast("先生成或打开一篇文章");
      return;
    }
    const source = state.meta.sourceWords || [];
    const picked = source.filter(function (w) {
      const status = state.stats.words[w.word] && state.stats.words[w.word].s;
      return status === "unknown" || status === "fuzzy";
    });
    if (!picked.length) {
      toast("还没有标记「生词」或「模糊」的单词");
      return;
    }
    const replacing = state.words.some(function (w) {
      return !picked.some(function (p) { return p.word === w.word; });
    });
    if (replacing && !window.confirm("用这 " + picked.length + " 个生词替换当前词单，生成一篇复习阅读？")) {
      return;
    }
    const next = picked.map(function (w) {
      const note = noteFor(w.word);
      return { word: w.word, meaning: (note && note.meaning) || w.meaning || "" };
    });
    setInputWords(next);
    toast("已把 " + next.length + " 个生词设为今日词单，可以直接生成复习篇");
    if (window.innerWidth < 940) {
      els.wordInput.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  /* ----------------------------------------------------------
     Prompt building
     ---------------------------------------------------------- */

  function topicText(topic) {
    if (!topic || topic === "auto") {
      return "根据这组单词的气质，自行选择一个适合考研阅读的常见话题（社会、科技、教育、经济、环境、心理、文化等）";
    }
    return "固定为「" + topic + "」方向，但不要写成空洞的套话";
  }

  function buildPrompt(sourceWords, opts) {
    opts = opts || {};
    const words = sourceWords || [];
    const length = LENGTHS[opts.length] || LENGTHS.standard;
    // 目标词越多，文章要写得越长，否则每个词只能硬塞一次
    const scaled = Math.round(words.length * 9);
    const targetWords = words.length > 34
      ? Math.min(1000, Math.max(length.words, 470, scaled))
      : length.words;
    const compact = !!opts.compact;
    const askTranslation = compact ? false : opts.translation !== false;
    const askQuestions = opts.questions !== false;
    const compactNotes = words.length > 40;

    const wordLines = words.map(function (w, i) {
      return (i + 1) + ". " + w.word + (w.meaning ? " —— " + w.meaning : "");
    }).join("\n");

    const user = [
      "【今日单词｜共 " + words.length + " 个】",
      wordLines,
      "",
      "【写作要求】",
      "1. 写一篇考研英语阅读 Part A 风格的议论文或说明文，不要写成故事、对话、单词释义的堆砌。主题：" + topicText(opts.topic) + "。开头用一个现象、争议或研究切入，提出中心论点；中间 2—3 层论证，至少一处让步或反驳；结尾回扣中心或提出警示。标题用英文，简洁、像真题文章标题。",
      "2. 长度严格控制在约 " + targetWords + " 词（允许上下浮动 15%，不要超写成长篇大论），分 4—6 段，每段 3—6 句。语言难度对标考研英语一阅读（约 CEFR B2—C1，偏正式书面语）：句子长短交错，适当使用从句、插入语、被动语态以及让步/对比/因果衔接；不要口语化，不要空洞说教，不要为了难而难。目标词较多时用更紧凑的句子把它们自然带入，而不是靠拉长文章。",
      "3. 必须自然使用【今日单词】中的每一个词至少一次。可以改变词形（时态、单复数、比较级、派生词），但必须保留原词的语义核心，并且符合语境；禁止为了塞词而写出不通顺的句子。每个目标词每次出现都写成 [[原形|文中形式]]；如果文中形式就是原形，写成 [[原形]]。原形必须与词表完全一致（小写，不含词性）。",
      "4. 正文只能有英文。不要在正文里解释单词，不要加中文，不要给目标词加引号、括号或注释。",
      "5. 不要输出 Markdown 代码块，不要在 JSON 前后写任何说明文字。",
      askQuestions
        ? "6. 出 5 道单项选择题，题型依次为：主旨大意、细节理解、推理判断、词义/句意（题干需引用文中某个词或句子）、作者态度或最佳标题；题目顺序大致对应文章顺序。每题 4 个选项，只有 1 个正确答案；干扰项按考研常见方式设计（偷换概念、以偏概全、张冠李戴、过度推断、无中生有、反向干扰等），不得有争议；正确答案在 A—D 中尽量均匀。题干和选项用英文，选项不要写 \"A.\" 前缀。"
        : "6. 不需要出题，questions 输出空数组 []。",
      askTranslation
        ? "7. 为每一段提供准确、通顺的中文翻译。translation 数组长度必须等于段落数，顺序与段落一致。"
        : "7. 不需要中文翻译，translation 输出空数组 []。",
      compact
        ? "8. words 输出空数组 []（不需要音标、词性、释义、搭配和例句），网页会用本地词库补全单词卡；正文仍必须自然覆盖全部目标词。"
        : "8. 为每个目标词提供：音标、词性、结合本文语境的中文释义" +
          (compactNotes
            ? "、文中搭配（从正文原样摘 2—5 个词）；目标词较多，例句可以省略。"
            : "、文中搭配（从正文原样摘 2—5 个词）、一个不超过 18 词的英文例句（考研风格）。"),
      compact
        ? "9. 输出前逐词自查：每个目标词都出现了吗？JSON 合法、括号闭合吗？不得遗漏任何单词。"
        : "9. 输出前逐词自查：每个词都出现了吗？词义和搭配准确吗？JSON 合法吗？不得遗漏任何单词。",
      "",
      "【输出 JSON 结构】",
      "{",
      '  "title": "英文标题",',
      '  "topic": "中文话题标签",',
      '  "passage": "第一段\\n\\n第二段\\n\\n第三段",',
      askTranslation
        ? '  "translation": ["第一段中文翻译", "第二段中文翻译", "第三段中文翻译"],'
        : '  "translation": [],',
      compact
        ? '  "words": [],'
        : '  "words": [{"word": "abundant", "phonetic": "/əˈbʌndənt/", "pos": "adj.", "meaning": "丰富的；充裕的", "collocation": "an abundant supply of", "example": "The region has abundant natural resources."}],',
      '  "questions": [{"stem": "英文题干", "options": ["选项一", "选项二", "选项三", "选项四"], "answer": "A", "explanation": "中文解析", "evidence": "文中对应句"}]',
      "}"
    ].join("\n");

    return { system: SYSTEM_PROMPT, user: user };
  }

  function combinedPrompt(sourceWords, opts) {
    const prompt = buildPrompt(sourceWords, opts);
    return prompt.system + "\n\n" + prompt.user;
  }

  function currentOptions() {
    return {
      length: state.settings.length || "standard",
      topic: state.settings.topic || "auto",
      translation: state.settings.translation !== false,
      questions: state.settings.questions !== false,
      wordsPer: Number(state.settings.wordsPer) || 0
    };
  }

  /* ----------------------------------------------------------
     分篇：词多时一篇装不下，按每篇词数切成多篇
     ---------------------------------------------------------- */

  // 返回每篇切分后的词数组；wordsPer <= 0 表示「全部」，不超过单篇上限时放一篇，否则自动按上限拆篇
  function splitIntoBatches(words, wordsPer) {
    const list = Array.isArray(words) ? words : [];
    if (!list.length) return [];
    const requested = Number(wordsPer) || 0;
    const size = requested > 0 ? Math.max(1, Math.min(requested, BATCH_MAX)) : Math.min(list.length, BATCH_MAX);
    const batches = [];
    for (let i = 0; i < list.length; i += size) batches.push(list.slice(i, i + size));
    return batches;
  }

  function batchSize(wordsPer, total) {
    const requested = Number(wordsPer) || 0;
    if (requested > 0) return Math.max(1, Math.min(requested, BATCH_MAX));
    return total > BATCH_MAX ? BATCH_MAX : Math.max(1, total);
  }

  function startBatch(words) {
    const opts = currentOptions();
    const batches = splitIntoBatches(words, opts.wordsPer);
    state.batch = {
      all: words.slice(),
      batches: batches,
      index: -1,
      pendingIndex: null,
      size: batchSize(opts.wordsPer, words.length)
    };
    return batches.length ? batches[0] : [];
  }

  function batchRemainingCount() {
    if (!state.batch) return 0;
    const remaining = state.batch.batches.slice(state.batch.index + 1);
    return remaining.reduce(function (sum, batch) { return sum + batch.length; }, 0);
  }

  function clearBatch() {
    state.batch = null;
    if (els.batchBar) els.batchBar.hidden = true;
  }

  function renderBatchBar() {
    if (!els.batchBar) return;
    const batch = state.batch;
    if (!batch || batch.batches.length <= 1 || batch.index < 0) {
      els.batchBar.hidden = true;
      return;
    }
    const total = batch.all.length;
    const currentCount = batch.batches[batch.index] ? batch.batches[batch.index].length : 0;
    const remaining = batchRemainingCount();
    els.batchBar.hidden = false;
    els.batchTitle.textContent = "今天的任务词已分成 " + batch.batches.length + " 篇";
    els.batchHint.textContent = "当前第 " + (batch.index + 1) + " / " + batch.batches.length + " 篇，本篇 " + currentCount +
      " 个词；今天共 " + total + " 个任务词" + (remaining ? "，还剩 " + remaining + " 个词没读。" : "，已全部生成完。") +
      "（按当前词单顺序排，不会重复）";
    els.nextBatchBtn.hidden = !remaining;
    els.nextBatchBtn.disabled = !remaining || state.busy;
    els.nextBatchBtn.textContent = "生成下一篇（剩 " + remaining + " 词）";
  }

  /* ----------------------------------------------------------
     JSON parsing & normalization
     ---------------------------------------------------------- */

  function findMatching(text, start) {
    const open = text[start];
    const close = open === "{" ? "}" : "]";
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) { escaped = false; continue; }
        if (ch === "\\") { escaped = true; continue; }
        if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') { inString = true; continue; }
      if (ch === open) depth++;
      else if (ch === close) {
        depth--;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  function jsonTruncationInfo(text) {
    const brace = text.indexOf("{");
    const bracket = text.indexOf("[");
    let start = -1;
    if (brace >= 0 && bracket >= 0) start = Math.min(brace, bracket);
    else start = Math.max(brace, bracket);
    const candidate = start >= 0 ? text.slice(start) : text;
    let depth = 0;
    let inString = false;
    let escaped = false;
    let started = false;
    for (let i = 0; i < candidate.length; i++) {
      const ch = candidate[i];
      if (inString) {
        if (escaped) { escaped = false; continue; }
        if (ch === "\\") { escaped = true; continue; }
        if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') { inString = true; continue; }
      if (ch === "{" || ch === "[") { depth++; started = true; }
      else if (ch === "}" || ch === "]") depth--;
    }
    return { start: start, candidate: candidate, started: started, depth: depth, inString: inString };
  }

  function nextNonSpace(text, from) {
    for (let i = from; i < text.length; i++) {
      if (!/\s/.test(text[i])) return text[i];
    }
    return "";
  }

  // 当 AI 输出被截断时，尽量保留前面已经完整的部分（标题、正文、完整题目等）。
  // 做法：从后往前找最后一个可能的 JSON 值结束位置，截断后补齐未闭合的括号再尝试解析。
  function repairTruncatedJson(text) {
    let source = String(text || "").replace(/^\uFEFF/, "").trim();
    source = source.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    if (!source) return null;
    const info = jsonTruncationInfo(source);
    if (!info.started || (info.depth <= 0 && !info.inString)) return null;
    const candidate = info.candidate;
    const cuts = [];
    let inString = false;
    let escaped = false;
    for (let i = 0; i < candidate.length; i++) {
      const ch = candidate[i];
      if (inString) {
        if (escaped) { escaped = false; continue; }
        if (ch === "\\") { escaped = true; continue; }
        if (ch === '"') {
          inString = false;
          const next = nextNonSpace(candidate, i + 1);
          if (next === "," || next === "}" || next === "]" || next === "") cuts.push(i + 1);
        }
        continue;
      }
      if (ch === '"') { inString = true; continue; }
      if (ch === "}" || ch === "]") cuts.push(i + 1);
    }
    if (!cuts.length) return null;
    cuts.sort(function (a, b) { return b - a; });
    const limit = Math.min(cuts.length, 300);
    for (let c = 0; c < limit; c++) {
      const cut = cuts[c];
      let prefix = candidate.slice(0, cut);
      let depth = 0;
      let str = false;
      let esc = false;
      const stack = [];
      for (let i = 0; i < prefix.length; i++) {
        const ch = prefix[i];
        if (str) {
          if (esc) { esc = false; continue; }
          if (ch === "\\") { esc = true; continue; }
          if (ch === '"') str = false;
          continue;
        }
        if (ch === '"') { str = true; continue; }
        if (ch === "{" || ch === "[") { stack.push(ch); depth++; }
        else if (ch === "}" || ch === "]") { stack.pop(); depth--; }
      }
      if (str) continue;
      if (depth < 0) continue;
      let repaired = prefix.replace(/[,\s]+$/, "");
      for (let i = stack.length - 1; i >= 0; i--) {
        repaired += stack[i] === "{" ? "}" : "]";
      }
      try {
        const parsed = JSON.parse(repaired.replace(/,\s*([}\]])/g, "$1"));
        if (parsed && typeof parsed === "object") return parsed;
      } catch (err) { /* try earlier cut */ }
    }
    return null;
  }

  function parseJsonLoose(text) {
    if (text && typeof text === "object") return text;
    let source = String(text || "").replace(/^\uFEFF/, "").trim();
    source = source.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    if (!source) throw new Error("内容是空的");

    try { return JSON.parse(source); } catch (err) { /* continue */ }

    const starts = [];
    for (let i = 0; i < source.length; i++) {
      if (source[i] === "{" || source[i] === "[") { starts.push(i); if (starts.length >= 8) break; }
    }
    for (let i = 0; i < starts.length; i++) {
      const start = starts[i];
      const end = findMatching(source, start);
      if (end > start) {
        const slice = source.slice(start, end + 1);
        try { return JSON.parse(slice); } catch (err) { /* continue */ }
      }
    }

    try {
      return JSON.parse(source.replace(/,\s*([}\]])/g, "$1"));
    } catch (err) {
      // 判断是不是内容被截断：从第一个 { 或 [ 开始检查括号和引号是否闭合
      const info = jsonTruncationInfo(source);
      if (info.started && (info.depth > 0 || info.inString)) {
        throw new Error(
          "AI 返回的 JSON 不完整（内容被截断了，缺少结尾的引号或 } ]）。" +
          "常见原因：手机 App 单次输出长度有限，而 90 个词的词表、翻译、题目太长。" +
          "请把词数减少到 30–50 个再复制提示词，或让 AI「继续输出」后复制完整的 JSON，也可以改用 API 生成。"
        );
      }
      throw new Error("没有找到可解析的 JSON，请确认 AI 返回的是完整 JSON 对象" +
        (err && err.message ? "（" + String(err.message).slice(0, 100) + "）" : ""));
    }
  }

  function normalizeAnswer(value, options) {
    if (typeof value === "number" && Number.isInteger(value)) {
      return value >= 0 && value < options.length ? value : 0;
    }
    let text = cleanInline(value).replace(/^[A-Da-d][\.\)、:：]\s*/, "");
    if (/^[A-Da-d]$/.test(text)) return text.toUpperCase().charCodeAt(0) - 65;
    if (/^[0-3]$/.test(text)) {
      const num = Number(text);
      return num < options.length ? num : 0;
    }
    const exact = options.findIndex(function (opt) {
      return opt.toLowerCase() === text.toLowerCase();
    });
    return exact >= 0 ? exact : 0;
  }

  function normalizeArticle(rawInput, sourceWords, opts) {
    opts = opts || {};
    let raw = rawInput;
    if (raw && raw.article && typeof raw.article === "object") raw = raw.article;
    if (Array.isArray(raw)) raw = raw[0];
    if (!raw || typeof raw !== "object") throw new Error("AI 返回的不是一个 JSON 对象");

    let passageSource = raw.passage || raw.text || raw.article_text || "";
    if (Array.isArray(passageSource)) passageSource = passageSource.join("\n\n");
    let passage = cleanBlock(passageSource);
    if (!passage) throw new Error("AI 返回的内容里没有找到文章正文 passage");

    if (passage.indexOf("[[") < 0 && passage.indexOf("**") >= 0) {
      passage = passage.replace(/\*\*([^*\n]{1,80})\*\*/g, "[[$1]]");
    }

    const art = {
      title: cleanInline(raw.title || raw.headline || "A Reading for Today") || "A Reading for Today",
      topic: cleanInline(raw.topic || (opts.topic !== "auto" ? opts.topic : "") || "考研阅读"),
      passage: passage,
      translation: (Array.isArray(raw.translation)
        ? raw.translation
        : (typeof raw.translation === "string"
          ? raw.translation.split(/\n\s*\n/)
          : listOf(raw.translation))
      ).map(cleanBlock).filter(Boolean),
      words: [],
      questions: []
    };

    const rawWords = Array.isArray(raw.words) ? raw.words : (Array.isArray(raw.vocabulary) ? raw.vocabulary : listOf(raw.words || raw.vocabulary));
    art.words = rawWords.map(function (w) {
      if (typeof w === "string") return { word: w.toLowerCase(), phonetic: "", pos: "", meaning: "", collocation: "", example: "" };
      return {
        word: cleanInline(w.word || w.term || "").toLowerCase(),
        phonetic: cleanInline(w.phonetic || w.ipa || w.pronunciation || ""),
        pos: cleanInline(w.pos || w.part_of_speech || w.type || ""),
        meaning: cleanInline(w.meaning || w.definition || w.chinese || w.zh || ""),
        collocation: cleanInline(w.collocation || w.phrase || w.collocations || ""),
        example: cleanInline(w.example || w.example_sentence || w.sentence || "")
      };
    }).filter(function (w) { return w.word; });

    const rawQuestions = Array.isArray(raw.questions) ? raw.questions : (Array.isArray(raw.exercises) ? raw.exercises : listOf(raw.questions || raw.exercises));
    art.questions = rawQuestions.map(function (q) {
      if (!q || typeof q !== "object") return null;
      let options = [];
      if (Array.isArray(q.options)) options = q.options.slice();
      else if (q.options && typeof q.options === "object") options = Object.keys(q.options).sort().map(function (k) { return q.options[k]; });
      options = options.map(function (o) {
        return cleanInline(typeof o === "string" ? o : (o && (o.text || o.content)) || "").replace(/^[A-Da-d][\.\)、:：]\s*/, "");
      }).filter(Boolean).slice(0, 4);
      if (!options.length) return null;
      const rawAnswer = q.answer != null ? q.answer : (q.correct != null ? q.correct : q.answer_index);
      // 没有答案的题目（常见于被截断的 JSON）不显示，避免把第一项误当成正确答案
      if (rawAnswer == null || rawAnswer === "") return null;
      const answer = normalizeAnswer(rawAnswer, options);
      return {
        stem: cleanInline(q.stem || q.question || q.prompt || ""),
        options: options,
        answer: answer,
        explanation: cleanInline(q.explanation || q.analysis || q.reason || ""),
        evidence: cleanInline(q.evidence || q.support || q.quote || "")
      };
    }).filter(function (q) { return q && q.stem && q.options.length >= 2; });

    const noteMap = new Map();
    art.words.forEach(function (w) { noteMap.set(w.word, w); });

    const orderedWords = [];
    (sourceWords || []).forEach(function (sw) {
      const key = sw.word;
      let note = noteMap.get(key);
      if (!note) {
        note = { word: key, phonetic: "", pos: "", meaning: sw.meaning || "", collocation: "", example: "" };
        art.words.push(note);
        noteMap.set(key, note);
      } else if (!note.meaning && sw.meaning) {
        note.meaning = sw.meaning;
      }
      orderedWords.push(note);
    });

    if (!orderedWords.length) {
      orderedWords.push.apply(orderedWords, art.words);
    }

    const seen = new Set();
    art.words = orderedWords.filter(function (w) {
      if (!w || seen.has(w.word)) return false;
      seen.add(w.word);
      return true;
    });

    if (!art.translation.length && opts.translation !== false) {
      art.translation = [];
    }
    if (opts.translation === false) art.translation = [];
    if (opts.questions === false) art.questions = [];

    return art;
  }

  /* ----------------------------------------------------------
     API
     ---------------------------------------------------------- */

  function endpointFor(baseUrl) {
    const base = String(baseUrl || "").trim().replace(/\/+$/, "");
    if (!base) return "";
    if (/\/chat\/completions$/i.test(base)) return base;
    return base + "/chat/completions";
  }

  async function sendChatRequest(cfg, messages, options) {
    const opts = options || {};
    if (!state.proxyReady && /^https?:$/.test(location.protocol)) {
      state.proxyReady = await detectProxy();
      updateModeHint();
    }
    const baseUrl = String(cfg.baseUrl || "").trim().replace(/\/+$/, "");
    if (!baseUrl) throw new Error("请先填写 Base URL");
    if (!cfg.model) throw new Error("请先填写模型名称");

    const payload = {
      model: cfg.model,
      messages: messages,
      temperature: Number(cfg.temperature) >= 0 ? Number(cfg.temperature) : 0.82,
      max_tokens: opts.maxTokens || 6000,
      stream: false
    };
    if (opts.jsonMode !== false) payload.response_format = { type: "json_object" };

    const useProxy = state.proxyReady;
    const url = useProxy ? "/api/chat" : endpointFor(baseUrl);
    const body = useProxy
      ? Object.assign({ baseUrl: baseUrl, apiKey: cfg.apiKey || "" }, payload)
      : payload;
    const headers = { "Content-Type": "application/json" };
    if (!useProxy && cfg.apiKey) headers.Authorization = "Bearer " + cfg.apiKey;

    const controller = new AbortController();
    const timeout = setTimeout(function () { controller.abort(); }, opts.timeout || 240000);
    let response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: headers,
        body: JSON.stringify(body),
        signal: controller.signal
      });
    } catch (err) {
      clearTimeout(timeout);
      if (err && err.name === "AbortError") {
        throw new Error("请求超时。可以换一个更快的模型，或稍后重试。");
      }
      const crossOrigin = !useProxy && location.protocol === "file:";
      throw new Error(
        "网络请求失败" + (crossOrigin ? "（本地文件直接调用 API 可能被浏览器跨域拦截）" : "") +
        "。请检查网络，或双击 start.bat 用本地服务打开后再试；也可以改用「复制提示词」。"
      );
    }
    clearTimeout(timeout);

    const rawText = await response.text();
    let data = null;
    try { data = JSON.parse(rawText); } catch (err) { /* not json */ }

    if (!response.ok) {
      let message = "";
      if (data && data.error) message = data.error.message || data.error.code || "";
      if (!message && data && data.message) message = data.message;
      if (!message) message = rawText.slice(0, 260);
      const apiError = new Error(message || ("HTTP " + response.status));
      apiError.status = response.status;
      apiError.raw = rawText;
      throw apiError;
    }

    if (!data) throw new Error("模型返回的内容不是合法 JSON（HTTP 响应无法解析）");
    const choice = data.choices && data.choices[0];
    let content = choice && choice.message ? choice.message.content : "";
    if (Array.isArray(content)) {
      content = content.map(function (part) { return part && (part.text || part.content) || ""; }).join("");
    }
    if (!content && choice && choice.message) content = choice.message.reasoning_content || "";
    if (!content && data.output_text) content = data.output_text;
    if (!content && typeof data.response === "string") content = data.response;
    if (content && typeof content === "object" && !Array.isArray(content)) {
      content = JSON.stringify(content);
    }
    if (!content || !String(content).trim()) {
      throw new Error("模型没有返回正文内容，请重试或换一个模型");
    }
    return String(content).trim();
  }

  async function callChat(cfg, messages, options) {
    const opts = options || {};
    let jsonMode = opts.jsonMode !== false;
    let maxTokens = opts.maxTokens || 6000;
    let lastError = null;

    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        return await sendChatRequest(cfg, messages, {
          jsonMode: jsonMode,
          maxTokens: maxTokens,
          timeout: opts.timeout || 240000
        });
      } catch (err) {
        lastError = err;
        const status = err && err.status;
        const message = String((err && err.message) || "");
        const paramIssue = /response_format|json_object|json mode|max_tokens|maximum.*token|too large|context length|token limit/i.test(message);
        const upstreamIssue = /upstream|stream returned|error event|internal server error|bad gateway|service unavailable|overloaded|上游|负载已饱和|无可用渠道|没有可用渠道|no available channel|模型.*不存在|model.*not found/i.test(message) || status >= 500;
        if (attempt >= 5) break;
        let changed = false;
        // 1) 有些中转站或模型不支持 response_format，先关闭 JSON mode 重试
        if (jsonMode && (paramIssue || upstreamIssue || status === 400 || status === 422)) {
          jsonMode = false;
          changed = true;
        }
        // 2) 仍失败且输出参数过大时，逐级下调 max_tokens（8192 → 4096 → 2048）
        if (!changed && maxTokens > 2048 && (paramIssue || upstreamIssue || status >= 500)) {
          const steps = [8192, 4096, 2048];
          for (let i = 0; i < steps.length; i++) {
            if (steps[i] < maxTokens) {
              maxTokens = steps[i];
              changed = true;
              break;
            }
          }
        }
        if (!changed) break;
        // 上游偶发失败稍等再重试，避免连续打到同一条坏渠道
        await new Promise(function (resolve) { setTimeout(resolve, 500 * attempt); });
      }
    }
    throw lastError || new Error("请求未完成，请稍后重试");
  }

  function friendlyApiError(err) {
    if (!err) return "生成失败，请重试";
    const status = err.status;
    const message = String(err.message || "");
    if (status === 401 || status === 403) return "API Key 无效或没有该模型的权限。请到设置里检查 Key、模型名和账户余额。";
    if (status === 402) return "账户余额不足，请充值或换一个模型。";
    if (/上游|负载已饱和|无可用渠道|没有可用渠道|no available channel|模型.*不存在|model.*not found/i.test(message)) {
      return "中转站上游没有可用渠道或模型不可用（不是你的 Key 或网络问题）。请确认模型名和中转站模型列表完全一致，或换一个模型；稍后再试。";
    }
    if (status === 429) return "请求太频繁或额度用完，等一会儿再试。";
    if (status === 404) return "接口地址或模型名不正确（404）。请检查 Base URL 是否包含 /v1，以及模型名是否与控制台一致。";
    if (/upstream|stream returned|error event/i.test(message)) {
      return "上游模型返回错误（不是你的 Key 或网络问题）。程序已自动降级重试仍失败：常见原因是模型名在该中转站不可用、模型不支持 JSON 输出，或一次输出词数过多。请换一个模型（如 deepseek-chat / gpt-4o-mini），或把「每篇词数」调小到 30 再试，也可以改用「复制提示词」。";
    }
    if (status === 400) return "模型拒绝了这次请求：" + message.slice(0, 180);
    if (/超时|timeout/i.test(message)) return message;
    if (/跨域|网络请求失败|Failed to fetch|NetworkError/i.test(message)) return message;
    return message ? message.slice(0, 220) : "生成失败，请重试";
  }

  /* ----------------------------------------------------------
     Word regex & passage tokenizing
     ---------------------------------------------------------- */

  function wordVariants(word) {
    const w = String(word || "").toLowerCase();
    const set = new Set([w]);
    if (!w || w.indexOf(" ") >= 0) return Array.from(set);

    ["s", "es", "ed", "d", "ing", "ly", "er", "est", "ment", "ness", "ion", "ions", "ive", "ous", "al", "ity", "ities"].forEach(function (suffix) {
      set.add(w + suffix);
    });
    if (w.endsWith("e")) {
      set.add(w.slice(0, -1) + "ing");
      set.add(w.slice(0, -1) + "ed");
    }
    if (w.endsWith("y")) {
      const stem = w.slice(0, -1);
      ["ies", "ied", "ier", "iest", "ily", "ying"].forEach(function (suffix) { set.add(stem + suffix); });
    }
    if (/[^aeiou][aeiou][^aeiouwy]$/.test(w)) {
      const last = w.charAt(w.length - 1);
      set.add(w + last + "ed");
      set.add(w + last + "ing");
      set.add(w + last + "er");
      set.add(w + last + "est");
    }
    return Array.from(set).filter(Boolean);
  }

  function makeWordRegex(word) {
    const key = String(word || "").toLowerCase();
    if (WORD_RE_CACHE.has(key)) return WORD_RE_CACHE.get(key);
    const variants = wordVariants(key)
      .sort(function (a, b) { return b.length - a.length; })
      .map(function (v) {
        return v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
      });
    let re;
    try {
      re = new RegExp("(?<![A-Za-z])(?:" + variants.join("|") + ")(?![A-Za-z])", "gi");
    } catch (err) {
      re = new RegExp("\\b(?:" + variants.join("|") + ")\\b", "gi");
    }
    WORD_RE_CACHE.set(key, re);
    return re;
  }

  function autoMark(tokens, sourceWords, used) {
    const pending = (sourceWords || []).filter(function (w) { return w && !used.has(w.word); });
    if (!pending.length) return tokens;

    const output = [];
    tokens.forEach(function (token) {
      if (token.type !== "text") {
        output.push(token);
        return;
      }
      let segments = [token];
      pending.forEach(function (word) {
        if (used.has(word.word)) return;
        const re = makeWordRegex(word.word);
        const next = [];
        for (let i = 0; i < segments.length; i++) {
          const seg = segments[i];
          if (seg.type !== "text") { next.push(seg); continue; }
          re.lastIndex = 0;
          const match = re.exec(seg.text);
          if (!match) { next.push(seg); continue; }
          if (match.index > 0) next.push({ type: "text", text: seg.text.slice(0, match.index) });
          next.push({ type: "word", base: word.word, surface: match[0] });
          const rest = seg.text.slice(match.index + match[0].length);
          if (rest) next.push({ type: "text", text: rest });
          used.add(word.word);
          break;
        }
        segments = next;
      });
      output.push.apply(output, segments);
    });
    return output;
  }

  function tokenizeParagraph(paragraph, sourceWords, used) {
    const tokens = [];
    const re = /\[\[([^\]|\n]{1,80})(?:\|([^\]\n]{1,80}))?\]\]/g;
    let last = 0;
    let match;
    while ((match = re.exec(paragraph)) !== null) {
      if (match.index > last) tokens.push({ type: "text", text: paragraph.slice(last, match.index) });
      const base = cleanInline(match[1]).toLowerCase();
      const surface = cleanInline(match[2] || match[1]);
      tokens.push({ type: "word", base: base, surface: surface });
      used.add(base);
      last = match.index + match[0].length;
    }
    if (last < paragraph.length) tokens.push({ type: "text", text: paragraph.slice(last) });
    if (!tokens.length) tokens.push({ type: "text", text: paragraph });
    return autoMark(tokens, sourceWords, used);
  }

  function renderInlineText(text) {
    const source = String(text || "");
    const re = /[A-Za-z]+(?:['’][A-Za-z]+)*/g;
    let html = "";
    let last = 0;
    let match;
    while ((match = re.exec(source)) !== null) {
      if (match.index > last) html += esc(source.slice(last, match.index));
      const surface = match[0];
      const row = lookupBankRow(surface);
      const base = row ? String(row[0] || "").toLowerCase() : (dictKey(surface) || surface.toLowerCase());
      html += '<span class="dict-word" data-base="' + esc(base) + '" data-surface="' + esc(surface) +
        '" tabindex="0" role="button" aria-label="查看 ' + esc(base) + ' 的释义">' + esc(surface) + "</span>";
      last = match.index + surface.length;
    }
    if (last < source.length) html += esc(source.slice(last));
    return html;
  }

  function renderTokens(tokens) {
    return tokens.map(function (token) {
      if (token.type === "text") return renderInlineText(token.text);
      return '<span class="target" data-base="' + esc(token.base) + '" data-surface="' + esc(token.surface) +
        '" tabindex="0" role="button" aria-label="查看 ' + esc(token.base) + ' 的释义">' + esc(token.surface) + "</span>";
    }).join("");
  }

  /* ----------------------------------------------------------
     Article rendering
     ---------------------------------------------------------- */

  function articleWordCount(art) {
    return countWords(art.passage);
  }

  function noteFor(word) {
    if (!state.article) return null;
    const key = String(word || "").toLowerCase();
    return state.article.words.find(function (w) { return w.word === key; }) || null;
  }

  function renderArticle(art, meta) {
    // 切换文章前，先把当前文章的阅读位置记到它的历史条目里
    saveReadProgress(true);
    clearTimeout(readProgressTimer);
    readProgressTimer = 0;
    state.article = art;
    state.meta = meta || {};
    state.currentHistoryId = state.meta.historyId || "";
    state.linkedWord = "";
    state.answers = {};
    state.submitted = false;
    state.cloze = false;
    resetGrammar();
    closePopover();
    hideSelectionBar();

    const sourceWords = state.meta.sourceWords || [];
    const paragraphs = splitParagraphs(art.passage);
    const used = new Set();

    els.articleBody.innerHTML = paragraphs.map(function (paragraph, index) {
      const tokens = tokenizeParagraph(paragraph, sourceWords, used);
      let html = "<p>" + renderTokens(tokens) + "</p>";
      if (art.translation[index]) {
        html += '<div class="translation">' + esc(art.translation[index]) + "</div>";
      }
      return html;
    }).join("");

    els.artTitle.textContent = art.title;
    els.artBadge.textContent = state.meta.demo ? "示例文章" : (state.meta.imported ? "导入文章" : "AI 生成");
    els.artDate.textContent = fmtDate(art.createdAt || Date.now());

    if (state.meta.batch && state.batch && state.batch.batches.length > 1) {
      els.artBadge.textContent = "AI 生成 · 第 " + (state.batch.index + 1) + "/" + state.batch.batches.length + " 篇";
    }

    // 自定义过标题（存于历史记录）时，优先显示历史里的标题
    if (state.currentHistoryId) {
      const currentEntry = state.history.find(function (item) { return item.id === state.currentHistoryId; });
      if (currentEntry && currentEntry.title) {
        art.title = currentEntry.title;
        els.artTitle.textContent = currentEntry.title;
        document.title = currentEntry.title + " · 词境";
      }
    }

    const wc = articleWordCount(art);
    const minutes = Math.max(1, Math.ceil(wc / 200));
    const metaItems = [
      "约 " + wc + " 词",
      paragraphs.length + " 段",
      art.topic || "考研阅读",
      "阅读 " + minutes + " 分钟"
    ];
    els.artMeta.innerHTML = metaItems.map(function (item) { return "<span>" + esc(item) + "</span>"; }).join("");

    const total = sourceWords.length || art.words.length;
    const usedCount = sourceWords.length
      ? sourceWords.filter(function (w) { return used.has(w.word); }).length
      : art.words.filter(function (w) { return used.has(w.word); }).length;
    const missing = sourceWords.filter(function (w) { return !used.has(w.word); });
    const pct = total ? Math.round((usedCount / total) * 100) : 0;

    els.coverageBox.innerHTML =
      '<div class="coverage-line"><span>目标词覆盖</span><div class="coverage-bar"><i style="width:' + pct + '%"></i></div><b>' +
      usedCount + " / " + total + "</b></div>" +
      (missing.length ? '<div class="missing-words">未自然入文：' + esc(missing.slice(0, 10).map(function (w) { return w.word; }).join("、")) + (missing.length > 10 ? " 等" : "") + "</div>" : "") +
      (state.batch && state.batch.batches.length > 1
        ? '<div class="batch-note">本篇是今天的第 ' + (state.batch.index + 1) + " / " + state.batch.batches.length + " 篇，只包含 " +
          total + " 个词；剩余的词用「生成下一篇」继续。</div>"
        : "") +
      (state.meta && state.meta.partial
        ? '<div class="batch-note">⚠ 这次导入的 JSON 不完整，只导入了其中完整的部分（例如标题、正文、完整题目）。被截断的翻译、题目或单词卡需要重新生成。</div>'
        : "");

    els.bilingualBtn.hidden = !art.translation.length;
    els.bilingualBtn.setAttribute("aria-pressed", state.showTranslation ? "true" : "false");
    els.articleView.classList.toggle("hide-translation", !state.showTranslation);
    els.clozeBtn.setAttribute("aria-pressed", "false");

    renderQuestions();
    renderWordGrid();
    renderBatchBar();

    els.emptyState.hidden = true;
    els.articleView.hidden = false;
    document.title = art.title + " · 词境";

    if (state.meta.restoreRatio != null) {
      restoreArticleScroll(state.meta.restoreRatio);
    } else if (window.innerWidth < 960) {
      setTimeout(function () {
        els.articleView.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 80);
    }
  }

  function renderQuestions() {
    const art = state.article;
    const questions = art && art.questions ? art.questions : [];
    els.questionsSection.hidden = !questions.length;
    els.qCount.textContent = questions.length + " 题";

    els.questions.innerHTML = questions.map(function (q, qi) {
      const options = q.options.map(function (option, oi) {
        return '<button class="q-option" type="button" data-q="' + qi + '" data-o="' + oi + '">' +
          '<span class="q-letter">' + "ABCD".charAt(oi) + "</span>" +
          "<span>" + esc(option) + "</span></button>";
      }).join("");
      return '<div class="question" data-q="' + qi + '">' +
        '<p class="q-stem"><span class="q-num">' + (qi + 1) + "</span><span>" + esc(q.stem) + "</span></p>" +
        '<div class="q-options">' + options + "</div>" +
        '<div class="q-explain" hidden></div>' +
        "</div>";
    }).join("");

    els.qCount.textContent = questions.length + " 题";
    els.submitAnswers.disabled = false;
    els.submitAnswers.hidden = !questions.length;
    els.resetAnswers.hidden = true;
    els.scoreLine.textContent = "";
  }

  function currentStatus(word) {
    const record = state.stats.words[word];
    return record && record.s ? record.s : "";
  }

  function renderWordGrid() {
    const art = state.article;
    if (!art) return;
    const source = state.meta && state.meta.sourceWords && state.meta.sourceWords.length
      ? state.meta.sourceWords
      : art.words;

    const notes = source.map(function (sw) {
      return noteFor(sw.word) || {
        word: sw.word,
        phonetic: "",
        pos: "",
        meaning: sw.meaning || "",
        collocation: "",
        example: ""
      };
    });

    els.wordGrid.innerHTML = notes.map(function (note) {
      const status = currentStatus(note.word);
      const statusButtons = Object.keys(STATUS_META).map(function (key) {
        const meta = STATUS_META[key];
        return '<button type="button" data-word="' + esc(note.word) + '" data-status="' + key + '" class="' +
          (status === key ? meta.cls : "") + '">' + meta.label + "</button>";
      }).join("");
      return '<div class="word-card" data-status="' + esc(status) + '" data-word="' + esc(note.word) + '">' +
        '<div class="word-card-top"><strong class="word-card-word" data-locate="' + esc(note.word) + '" title="点击定位到文中语境">' + esc(note.word) + "</strong><span class=\"phon\">" + esc(note.phonetic || "") + "</span>" +
        '<button type="button" class="word-locate" data-locate="' + esc(note.word) + '" title="在文章中找到这个词">语境</button></div>' +
        '<div class="word-meaning">' + (note.pos ? '<span class="pos">' + esc(note.pos) + "</span>" : "") +
        "<span>" + esc(note.meaning || "释义待补充") + "</span></div>" +
        (note.collocation ? '<div class="colloc">' + esc(note.collocation) + "</div>" : "") +
        (note.example ? '<p class="example">' + esc(note.example) + "</p>" : "") +
        '<div class="status-row">' + statusButtons + "</div>" +
        "</div>";
    }).join("");
  }

  /* ----------------------------------------------------------
     单词 ↔ 语境双向关联：
     - 点单词卡里的「语境」或词头：跳到文章里该词第一次出现的位置，并高亮所有出现处
     - 点文章里的词：弹窗里可「看词卡」，并高亮所有出现处与对应词卡
     ---------------------------------------------------------- */

  function clearContextLinks() {
    if (els.articleBody) {
      $$(".ctx-linked, .ctx-flash", els.articleBody).forEach(function (el) {
        el.classList.remove("ctx-linked", "ctx-flash");
      });
    }
    if (els.wordGrid) {
      $$(".word-card.linked", els.wordGrid).forEach(function (el) {
        el.classList.remove("linked");
      });
    }
    state.linkedWord = "";
  }

  function markLinkedWord(word, options) {
    const key = String(word || "").toLowerCase();
    if (!key) return 0;
    const opts = options || {};
    clearContextLinks();
    state.linkedWord = key;
    let matches = [];
    if (els.articleBody) {
      matches = $$('[data-base]', els.articleBody).filter(function (el) {
        return (el.getAttribute("data-base") || "").toLowerCase() === key;
      });
      matches.forEach(function (el) { el.classList.add("ctx-linked"); });
    }
    if (els.wordGrid) {
      const card = $('.word-card[data-word="' + key.replace(/"/g, '\\"') + '"]', els.wordGrid);
      if (card) card.classList.add("linked");
    }
    if (opts.scroll && matches.length) {
      const first = matches[0];
      matches.forEach(function (el) {
        el.classList.remove("ctx-flash");
        void el.offsetWidth;
        el.classList.add("ctx-flash");
      });
      try {
        first.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch (err) {
        first.scrollIntoView();
      }
    }
    return matches.length;
  }

  function locateWordInContext(word) {
    const key = String(word || "").toLowerCase();
    if (!key) return;
    const count = markLinkedWord(key, { scroll: true });
    if (!count) {
      toast("这篇文章的正文里没有找到 " + word + "（可能只出现在词卡里）");
      return;
    }
    toast("已在文中定位「" + word + "」，共 " + count + " 处");
  }

  function locateWordCard(word) {
    const key = String(word || "").toLowerCase();
    if (!key) return;
    if (!els.wordGrid) return;
    const card = $('.word-card[data-word="' + key.replace(/"/g, '\\"') + '"]', els.wordGrid);
    if (!card) {
      toast("本篇词卡里没有「" + word + "」，可以点文章里的词查看释义");
      return;
    }
    markLinkedWord(key, { scroll: false });
    card.classList.add("linked", "ctx-flash");
    try {
      card.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (err) {
      card.scrollIntoView();
    }
    closePopover();
    toast("已定位到「" + word + "」的单词卡");
  }

  /* ----------------------------------------------------------
     语法解析（AI 拆解长难句）
     ---------------------------------------------------------- */

  const GRAMMAR_SYSTEM_PROMPT =
    "你是一位考研英语语法老师，擅长把长难句拆成主干（主谓宾/主系表）、从句、非谓语和插入语。" +
    "你只输出合法 JSON，不输出 Markdown 代码块、前后缀说明或任何多余文字。";

  function grammarPassageText() {
    if (!state.article) return "";
    return stripMarkers(state.article.passage || "").replace(/\s+/g, " ").trim();
  }

  function resetGrammar() {
    state.grammar = null;
    state.grammarBusy = false;
    if (els.grammarSection) els.grammarSection.hidden = true;
    if (els.grammarList) els.grammarList.innerHTML = "";
    if (els.grammarCount) els.grammarCount.textContent = "";
    if (els.grammarBtn) {
      els.grammarBtn.disabled = false;
      els.grammarBtn.setAttribute("aria-pressed", "false");
      els.grammarBtn.textContent = "语法";
    }
  }

  function normalizeGrammarList(raw) {
    let list = [];
    if (Array.isArray(raw)) list = raw;
    else if (raw && typeof raw === "object") {
      ["sentences", "items", "analysis", "grammar", "data"].some(function (key) {
        if (Array.isArray(raw[key])) { list = raw[key]; return true; }
        return false;
      });
    }
    return list.map(function (item) {
      if (!item || typeof item !== "object") return null;
      const sentence = cleanInline(item.sentence || item.text || item.original || "");
      if (!sentence) return null;
      let points = item.points || item.grammarPoints || item.notes || [];
      if (typeof points === "string") points = points.split(/[；;\n]/);
      if (!Array.isArray(points)) points = [];
      points = points.map(function (p) { return cleanInline(p); }).filter(Boolean).slice(0, 6);
      return {
        sentence: sentence,
        pattern: cleanInline(item.pattern || item.type || item.grammar || ""),
        structure: cleanInline(item.structure || item.analysis || item.structure_note || ""),
        points: points,
        translation: cleanInline(item.translation || item.meaning || item.zh || "")
      };
    }).filter(Boolean);
  }

  function renderGrammar() {
    if (!els.grammarList) return;
    const items = state.grammar || [];
    els.grammarCount.textContent = items.length ? items.length + " 句" : "";
    els.grammarList.innerHTML = items.map(function (item, index) {
      const points = item.points && item.points.length
        ? '<ul class="grammar-points">' + item.points.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul>"
        : "";
      return '<div class="grammar-card">' +
        '<div class="grammar-card-head"><span class="grammar-num">' + (index + 1) + "</span>" +
        '<p class="grammar-sentence">' + esc(item.sentence) + "</p></div>" +
        (item.pattern ? '<div class="grammar-pattern">' + esc(item.pattern) + "</div>" : "") +
        (item.structure ? '<p class="grammar-structure"><b>结构：</b>' + esc(item.structure) + "</p>" : "") +
        points +
        (item.translation ? '<p class="grammar-trans"><b>译文：</b>' + esc(item.translation) + "</p>" : "") +
        "</div>";
    }).join("");
  }

  function setGrammarError(message) {
    els.grammarSection.hidden = false;
    els.grammarCount.textContent = "";
    els.grammarList.innerHTML =
      '<div class="grammar-error"><p>' + esc(message) + "</p>" +
      '<button class="ghost-btn small" id="grammarRetryBtn" type="button">重新解析</button></div>';
    const retryBtn = $("#grammarRetryBtn");
    if (retryBtn) retryBtn.addEventListener("click", function () {
      state.grammar = null;
      analyzeGrammar();
    });
  }

  async function analyzeGrammar() {
    if (!state.article) {
      toast("先生成或打开一篇文章");
      return;
    }
    if (state.grammarBusy) return;
    // 已有解析结果：再点一次收起 / 展开
    if (state.grammar && state.grammar.length) {
      els.grammarSection.hidden = !els.grammarSection.hidden;
      els.grammarBtn.setAttribute("aria-pressed", els.grammarSection.hidden ? "false" : "true");
      if (!els.grammarSection.hidden) els.grammarSection.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const cfg = ensureModelReady();
    if (!cfg) return;
    const passage = grammarPassageText();
    if (!passage) { toast("这篇文章没有正文"); return; }

    state.grammarBusy = true;
    els.grammarBtn.disabled = true;
    els.grammarBtn.textContent = "解析中…";
    els.grammarSection.hidden = false;
    els.grammarCount.textContent = "生成中";
    els.grammarList.innerHTML = '<div class="grammar-loading">正在让 AI 挑出长难句并拆解语法结构，通常需要 10–30 秒…</div>';
    els.grammarSection.scrollIntoView({ behavior: "smooth", block: "start" });

    try {
      const instruction =
        "下面是一篇考研英语阅读文章。请挑出 4—6 个最难或最典型的句子（优先长难句：含从句、非谓语、倒装、插入语或并列结构），逐句做语法解析。\n" +
        "文章：\n" + passage + "\n\n" +
        "只输出 JSON，结构如下：\n" +
        '{"sentences":[{"sentence":"原文整句（英文，照抄原文）","pattern":"句型（如：主句 + that 宾语从句 + 定语从句）","structure":"成分拆解：主语 …；谓语 …；宾语 …；修饰/从句 …","points":["语法点 1","语法点 2","语法点 3"],"translation":"这句的中文翻译"}]}\n' +
        "要求：sentence 必须能在原文中找到；structure 用中文按成分说明；points 至少 2 条，讲清从句类型、非谓语、指代或逻辑关系；translation 通顺准确。";
      const content = await callChat(cfg, [
        { role: "system", content: GRAMMAR_SYSTEM_PROMPT },
        { role: "user", content: instruction }
      ], { jsonMode: true, maxTokens: 4000, timeout: 120000 });
      const data = parseJsonLoose(content);
      const items = normalizeGrammarList(data);
      if (!items.length) throw new Error("AI 没有返回可用的语法解析");
      state.grammar = items;
      renderGrammar();
      els.grammarBtn.setAttribute("aria-pressed", "true");
    } catch (err) {
      const message = typeof friendlyApiError === "function" ? friendlyApiError(err) : String((err && err.message) || "语法解析失败");
      setGrammarError("语法解析失败：" + message);
    } finally {
      state.grammarBusy = false;
      els.grammarBtn.disabled = false;
      els.grammarBtn.textContent = "语法";
    }
  }

  function setWordStatus(word, status) {
    const key = String(word || "").toLowerCase();
    if (!key) return;
    const existing = state.stats.words[key];
    if (existing && existing.s === status) {
      delete state.stats.words[key];
    } else {
      state.stats.words[key] = {
        s: status,
        n: (existing && existing.n ? existing.n : 0) + 1,
        t: Date.now()
      };
    }
    saveJSON(STORE.stats, state.stats);
    updateMiniStats();
    renderWordGrid();
    if (state.popWord === key) {
      refreshPopoverStatus();
    }
  }

  /* ----------------------------------------------------------
     Popover
     ---------------------------------------------------------- */

  function canUseAI() {
    const cfg = state.settings || {};
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(cfg.baseUrl || "");
    return !!(cfg.baseUrl && cfg.model && (cfg.apiKey || isLocal));
  }

  function sentenceForTarget(target) {
    try {
      const paragraph = target.closest("p");
      const text = cleanInline(paragraph ? paragraph.textContent : "");
      return text.length > 320 ? text.slice(0, 320) + "…" : text;
    } catch (err) {
      return "";
    }
  }

  function popHeadHtml(word, phonetic, surface) {
    const surfaceText = String(surface || "");
    const showSurface = surfaceText && surfaceText.toLowerCase() !== String(word || "").toLowerCase();
    return '<div class="pop-head"><strong>' + esc(word) + "</strong>" +
      (phonetic ? "<span>" + esc(phonetic) + "</span>" : "") +
      (showSurface ? '<span class="pop-surface">文中：' + esc(surfaceText) + "</span>" : "") +
      '<button type="button" class="pop-speak" data-pop-speak="' + esc(word) + '" aria-label="朗读 ' + esc(word) + '">朗读</button>' +
      '<button type="button" class="pop-speak" data-pop-locate="' + esc(word) + '" title="在文章中高亮并定位这个词">文中定位</button></div>';
  }

  function renderPopoverNote(note, base, surface) {
    const status = currentStatus(base);
    els.popContent.innerHTML = popHeadHtml(note.word || base, note.phonetic || "", surface) +
      '<p class="pop-meaning">' + (note.pos ? '<span class="pos">' + esc(note.pos) + "</span> " : "") +
      esc(note.meaning || "释义待补充") + "</p>" +
      (note.collocation ? '<p class="pop-colloc">' + esc(note.collocation) + "</p>" : "") +
      (note.example ? '<p class="pop-example">' + esc(note.example) + "</p>" : "") +
      '<div class="pop-link-row"><button type="button" class="pop-link" data-pop-card="' + esc(base) + '">查看单词卡 →</button></div>' +
      '<div class="pop-status"><span>读完后，这个词对你来说：</span>' +
      Object.keys(STATUS_META).map(function (key) {
        return '<button type="button" data-pop-status="' + key + '" class="' + (status === key ? STATUS_META[key].cls : "") + '">' + STATUS_META[key].label + "</button>";
      }).join("") + "</div>";
  }

  function renderPopoverMessage(word, surface, message, extraHtml) {
    els.popContent.innerHTML = popHeadHtml(word, "", surface) +
      '<p class="pop-meaning">' + message + "</p>" + (extraHtml || "");
  }

  function positionPopover(target) {
    if (!target || els.wordPop.hidden) return;
    const rect = target.getBoundingClientRect();
    const popRect = els.wordPop.getBoundingClientRect();
    const margin = 12;
    let left = rect.left + rect.width / 2 - popRect.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - popRect.width - margin));
    let top = rect.bottom + 9;
    if (top + popRect.height > window.innerHeight - margin) {
      top = Math.max(margin, rect.top - popRect.height - 9);
    }
    els.wordPop.style.left = left + "px";
    els.wordPop.style.top = top + "px";
    els.wordPop.style.setProperty("--arrow-x", Math.max(14, Math.min(rect.left + rect.width / 2 - left - 5, popRect.width - 24)) + "px");
  }

  async function fetchWordDefinition(base, surface, target) {
    const context = sentenceForTarget(target);
    const cfg = Object.assign({}, state.settings, { temperature: 0.2 });
    const content = await callChat(cfg, [
      { role: "system", content: "你是考研英语词典编辑。只输出合法 JSON，不要 Markdown 代码块或任何解释。" },
      {
        role: "user",
        content: "单词：" + (surface || base) + "\n所在句子：" + (context || "（无上下文）") +
          "\n请用中文给出该词在此句中的词性和释义，并补充音标、常见搭配和一个简短例句。只输出 JSON：" +
          '{"word":"...","phonetic":"...","pos":"...","meaning":"...","collocation":"...","example":"..."}'
      }
    ], { jsonMode: true, maxTokens: 450, timeout: 45000 });
    const data = parseJsonLoose(content);
    if (!data || typeof data !== "object") throw new Error("AI 没有返回有效的词典数据");
    const meaning = cleanInline(data.meaning || data.definition || data.chinese || data.zh || "");
    if (!meaning) throw new Error("AI 没有返回释义");
    return {
      word: cleanInline(data.word || base).toLowerCase(),
      phonetic: cleanInline(data.phonetic || data.ipa || data.pronunciation || ""),
      pos: cleanInline(data.pos || data.part_of_speech || data.type || ""),
      meaning: meaning,
      collocation: cleanInline(data.collocation || data.phrase || data.collocations || ""),
      example: cleanInline(data.example || data.example_sentence || data.sentence || ""),
      source: "ai"
    };
  }

  function showPopover(target) {
    if (!target) return;
    const rawBase = target.getAttribute("data-base") || "";
    const base = dictKey(rawBase) || String(rawBase).toLowerCase();
    const surface = target.getAttribute("data-surface") || base;
    const note = noteFor(base) || localWordNote(base) || state.dict[base] || null;
    const seq = ++dictLookupSeq;
    els.wordPop.hidden = false;
    state.popTarget = target;
    state.popWord = note && note.word ? String(note.word).toLowerCase() : base;

    if (note) {
      renderPopoverNote(note, state.popWord, surface);
      positionPopover(target);
      return;
    }

    if (!canUseAI()) {
      renderPopoverMessage(base, surface,
        "本地词库没有收录这个词。可以在「设置」里配置模型后，用 AI 查询释义。",
        '<div class="pop-status"><button type="button" data-pop-settings="1">去设置模型</button></div>');
      positionPopover(target);
      return;
    }

    renderPopoverMessage(base, surface, "本地词库未收录，正在用 AI 查询释义…", "");
    positionPopover(target);
    fetchWordDefinition(base, surface, target).then(function (result) {
      if (seq !== dictLookupSeq || els.wordPop.hidden || state.popTarget !== target) return;
      state.dict[base] = result;
      if (result.word) state.dict[String(result.word).toLowerCase()] = result;
      saveJSON(STORE.dict, state.dict);
      state.popWord = String(result.word || base).toLowerCase();
      renderPopoverNote(result, state.popWord, surface);
      positionPopover(target);
    }).catch(function (err) {
      if (seq !== dictLookupSeq || els.wordPop.hidden || state.popTarget !== target) return;
      const message = typeof friendlyApiError === "function" ? friendlyApiError(err) : String((err && err.message) || "查询失败");
      renderPopoverMessage(base, surface, "AI 查询失败：" + esc(message),
        '<div class="pop-status"><button type="button" data-pop-lookup="1">重试</button></div>');
      positionPopover(target);
    });
  }

  function refreshPopoverStatus() {
    const buttons = $$("[data-pop-status]", els.wordPop);
    const status = currentStatus(state.popWord);
    buttons.forEach(function (btn) {
      btn.className = btn.getAttribute("data-pop-status") === status ? STATUS_META[btn.getAttribute("data-pop-status")].cls : "";
    });
  }

  function closePopover() {
    dictLookupSeq++;
    els.wordPop.hidden = true;
    state.popWord = "";
    state.popTarget = null;
  }

  /* ----------------------------------------------------------
     选中文本翻译：选中文章里的句子或几个词后，在页面底部显示中文翻译
     ---------------------------------------------------------- */

  let selectionTimer = 0;
  let selectionDrag = null;

  function selectionDragPoint(event) {
    if (event.touches && event.touches[0]) return event.touches[0];
    if (event.changedTouches && event.changedTouches[0]) return event.changedTouches[0];
    return event;
  }

  function onSelectionDragStart(event) {
    if (!els.selectionBar || els.selectionBar.hidden) return;
    if (event.target && event.target.closest && event.target.closest("button")) return;
    const point = selectionDragPoint(event);
    if (point.clientX == null) return;
    const rect = els.selectionBar.getBoundingClientRect();
    selectionDrag = {
      startX: point.clientX,
      startY: point.clientY,
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height
    };
    els.selectionBar.classList.add("dragging");
    els.selectionBar.style.transform = "none";
    els.selectionBar.style.bottom = "auto";
    els.selectionBar.style.left = rect.left + "px";
    els.selectionBar.style.top = rect.top + "px";
    if (event.preventDefault) event.preventDefault();
  }

  function onSelectionDragMove(event) {
    if (!selectionDrag || !els.selectionBar) return;
    const point = selectionDragPoint(event);
    if (point.clientX == null) return;
    const vw = window.innerWidth || document.documentElement.clientWidth || 1200;
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;
    const maxLeft = Math.max(0, vw - selectionDrag.width);
    const maxTop = Math.max(0, vh - Math.min(selectionDrag.height, vh));
    const left = Math.min(maxLeft, Math.max(0, selectionDrag.left + point.clientX - selectionDrag.startX));
    const top = Math.min(maxTop, Math.max(0, selectionDrag.top + point.clientY - selectionDrag.startY));
    els.selectionBar.style.left = left + "px";
    els.selectionBar.style.top = top + "px";
    if (event.preventDefault) event.preventDefault();
  }

  function onSelectionDragEnd() {
    if (!selectionDrag) return;
    selectionDrag = null;
    if (els.selectionBar) els.selectionBar.classList.remove("dragging");
  }

  function currentArticleSelection() {
    if (!els.articleBody) return "";
    const sel = window.getSelection ? window.getSelection() : null;
    if (!sel || !sel.rangeCount || sel.isCollapsed) return "";
    const range = sel.getRangeAt(0);
    const node = range.commonAncestorContainer;
    if (node !== els.articleBody && !els.articleBody.contains(node)) return "";
    const text = String(sel).replace(/\s+/g, " ").trim();
    if (!text) return "";
    return text.length > 1200 ? text.slice(0, 1200) : text;
  }

  // 选中的是一个单词时优先用文章注释 / 本地词库，不必调用模型
  function localSelectionNote(text) {
    if (!/^[A-Za-z][A-Za-z'’-]*$/.test(text)) return "";
    const key = text.toLowerCase();
    const note = noteFor(key) || localWordNote(key);
    if (!note) return "";
    return (note.pos ? note.pos + " " : "") + (note.meaning || "");
  }

  function hideSelectionBar() {
    if (!els.selectionBar) return;
    els.selectionBar.hidden = true;
    // 复位拖动位置，下次打开重新贴底
    els.selectionBar.style.left = "";
    els.selectionBar.style.top = "";
    els.selectionBar.style.bottom = "";
    els.selectionBar.style.transform = "";
    els.selectionBar.classList.remove("dragging");
    selectionDrag = null;
    state.selection.seq++;
    state.selection.text = "";
  }

  async function translateSelection(text) {
    const seq = ++state.selection.seq;
    if (!els.selectionBar || !els.selectionResult) return;
    const local = localSelectionNote(text);
    if (local) {
      els.selectionResult.className = "selection-result";
      els.selectionResult.textContent = local;
      return;
    }
    const cache = loadJSON(STORE.translate, {});
    if (cache && cache[text] && cache[text].t) {
      els.selectionResult.className = "selection-result";
      els.selectionResult.textContent = cache[text].t;
      return;
    }
    if (!canUseAI()) {
      els.selectionResult.className = "selection-result bad";
      els.selectionResult.textContent = "还没有配置模型。到「设置」里填写模型后，选中文本就能自动翻译；单个单词仍会显示本地词库释义。";
      return;
    }
    els.selectionResult.className = "selection-result loading";
    els.selectionResult.textContent = "正在翻译…";
    try {
      const cfg = Object.assign({}, state.settings, { temperature: 0.2 });
      const maxTokens = Math.min(2000, 200 + Math.round(text.length * 2));
      const content = await callChat(cfg, [
        { role: "system", content: "你是考研英语翻译老师。只输出中文译文，不要解释、不要加引号、不要输出原文。" },
        { role: "user", content: "请把下面这段英文翻译成通顺、准确的中文（考研阅读语境），只输出译文：\n\n" + text }
      ], { jsonMode: false, maxTokens: maxTokens, timeout: 60000 });
      if (seq !== state.selection.seq) return;
      const result = cleanInline(content);
      els.selectionResult.className = "selection-result";
      els.selectionResult.textContent = result;
      cache[text] = { t: result, at: Date.now() };
      const keys = Object.keys(cache);
      if (keys.length > 200) {
        keys.sort(function (a, b) { return (cache[a].at || 0) - (cache[b].at || 0); });
        keys.slice(0, keys.length - 200).forEach(function (k) { delete cache[k]; });
      }
      saveJSON(STORE.translate, cache);
    } catch (err) {
      if (seq !== state.selection.seq) return;
      const message = typeof friendlyApiError === "function" ? friendlyApiError(err) : String((err && err.message) || "翻译失败");
      els.selectionResult.className = "selection-result bad";
      els.selectionResult.textContent = "翻译失败：" + message;
    }
  }

  function openSelectionBar(text) {
    if (!els.selectionBar) return;
    state.selection.text = text;
    els.selectionBar.hidden = false;
    if (els.selectionSource) els.selectionSource.textContent = text;
    translateSelection(text);
  }

  function handleSelectionChange() {
    const text = currentArticleSelection();
    if (!text) return; // 取消选中时保留当前译文，直到用户点 × 关闭
    if (text === state.selection.text) return;
    openSelectionBar(text);
  }

  function scheduleSelectionCheck() {
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(handleSelectionChange, 320);
  }

  /* ----------------------------------------------------------
     Questions
     ---------------------------------------------------------- */

  function selectAnswer(qIndex, oIndex) {
    if (state.submitted) return;
    state.answers[qIndex] = oIndex;
    const question = els.questions.querySelector('.question[data-q="' + qIndex + '"]');
    if (!question) return;
    $$(".q-option", question).forEach(function (btn) {
      btn.classList.toggle("selected", Number(btn.getAttribute("data-o")) === oIndex);
    });
  }

  function submitAnswers() {
    const art = state.article;
    if (!art || !art.questions.length) return;
    const total = art.questions.length;
    const answered = Object.keys(state.answers).length;
    if (!answered) {
      toast("先选一个答案再提交");
      return;
    }

    let score = 0;
    art.questions.forEach(function (q, qi) {
      const selected = state.answers[qi];
      if (selected === q.answer) score++;
      const question = els.questions.querySelector('.question[data-q="' + qi + '"]');
      if (!question) return;
      $$(".q-option", question).forEach(function (btn) {
        const oi = Number(btn.getAttribute("data-o"));
        btn.disabled = true;
        btn.classList.remove("selected");
        if (oi === q.answer) btn.classList.add("correct");
        if (oi === selected && selected !== q.answer) btn.classList.add("wrong");
      });
      const explain = $(".q-explain", question);
      if (explain) {
        explain.hidden = false;
        explain.innerHTML = "<strong>答案 " + "ABCD".charAt(q.answer) + "</strong> " +
          esc(q.explanation || "对照原文定位答案所在句。") +
          (q.evidence ? '<span class="evidence">“' + esc(q.evidence) + "”</span>" : "");
      }
    });

    state.submitted = true;
    els.submitAnswers.disabled = true;
    els.resetAnswers.hidden = false;
    els.scoreLine.innerHTML = "答对 <strong>" + score + "</strong> / " + total +
      (score === total ? " · 全对" : "");
  }

  function resetAnswers() {
    state.answers = {};
    state.submitted = false;
    renderQuestions();
    toast("已清空答案，可以再做一次");
  }

  /* ----------------------------------------------------------
     History & stats
     ---------------------------------------------------------- */

  function getStreak() {
    const days = new Set(state.stats.days || []);
    if (!days.size) return 0;
    const cursor = new Date();
    cursor.setHours(0, 0, 0, 0);
    if (!days.has(dateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    let count = 0;
    while (days.has(dateKey(cursor))) {
      count++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return count;
  }

  function updateMiniStats() {
    const streak = getStreak();
    const bad = Object.keys(state.stats.words || {}).filter(function (word) {
      const s = state.stats.words[word].s;
      return s === "unknown" || s === "fuzzy";
    }).length;
    els.miniStats.innerHTML =
      "<span>连续 <b>" + streak + "</b> 天</span>" +
      "<span>已读 <b>" + (state.stats.total || 0) + "</b> 篇</span>" +
      "<span>生词 <b>" + bad + "</b></span>";
  }

  function recordStudy() {
    const day = dateKey();
    if (!state.stats.days.includes(day)) state.stats.days.push(day);
    state.stats.total = (state.stats.total || 0) + 1;
    state.stats.days = state.stats.days.slice(-400);
    saveJSON(STORE.stats, state.stats);
    updateMiniStats();
  }

  /* ----------------------------------------------------------
     阅读进度：记录当前文章读到哪一段（按全文高度比例），换设备打开时恢复
     ---------------------------------------------------------- */

  let readProgressTimer = 0;

  function articleScrollRatio() {
    const view = els.articleView;
    if (!view || view.hidden) return null;
    const rect = view.getBoundingClientRect();
    const total = rect.height;
    if (!total || total < 40) return null;
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;
    // 已经滚到文章底部，直接记为 100%
    if (rect.bottom <= vh + 4) return 1;
    const topOffset = Math.max(0, -rect.top);
    const ratio = (topOffset + vh * 0.25) / total;
    return Math.min(1, Math.max(0, ratio));
  }

  function saveReadProgress(force) {
    if (!state.currentHistoryId) return;
    const ratio = articleScrollRatio();
    if (ratio == null) return;
    const entry = state.history.find(function (item) { return item.id === state.currentHistoryId; });
    if (!entry) return;
    const prev = typeof entry.readRatio === "number" ? entry.readRatio : 0;
    // 只记录往后读；往回翻不把进度改小
    if (!force && ratio <= prev + 0.02) return;
    if (Math.abs(ratio - prev) < 0.02 && !force) return;
    updateHistoryEntry(state.currentHistoryId, { readRatio: Math.max(prev, ratio) });
  }

  function scheduleReadProgress() {
    if (!state.currentHistoryId) return;
    clearTimeout(readProgressTimer);
    readProgressTimer = setTimeout(function () {
      readProgressTimer = 0;
      saveReadProgress(false);
    }, 600);
  }

  function restoreArticleScroll(ratio) {
    if (ratio == null || isNaN(ratio)) return;
    setTimeout(function () {
      if (!els.articleView || els.articleView.hidden) return;
      const rect = els.articleView.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight || 800;
      const target = rect.top + window.scrollY + rect.height * ratio - vh * 0.25;
      window.scrollTo({ top: Math.max(0, target), behavior: "auto" });
    }, 120);
  }

  function saveHistory(art, sourceWords, opts, imported) {
    if (state.meta && state.meta.demo) return;
    const entry = {
      id: "a" + Date.now() + Math.random().toString(36).slice(2, 7),
      createdAt: art.createdAt || Date.now(),
      updatedAt: Date.now(),
      title: art.title,
      topic: art.topic,
      wordCount: articleWordCount(art),
      sourceWords: sourceWords || [],
      opts: opts || currentOptions(),
      imported: !!imported,
      partial: !!(state.meta && state.meta.partial),
      article: art
    };
    state.history.unshift(entry);
    if (!saveJSON(STORE.history, state.history)) {
      state.history.shift();
      toast("本地存储空间不足，历史文章未能保存；请删除一些旧文章或清理浏览器存储。", "error");
      return;
    }
    state.currentHistoryId = entry.id;
    recordStudy();
    renderHistory();
    emitHistoryChange();
  }

  function emitHistoryChange() {
    try {
      window.dispatchEvent(new CustomEvent("cijing:historychange"));
    } catch (err) { /* ignore */ }
  }

  function renderHistory() {
    if (!state.history.length) {
      els.historyList.innerHTML = '<div class="history-empty">还没有读过的文章。生成第一篇后会自动保存在这里。</div>';
      els.historyCount.textContent = "";
      return;
    }
    els.historyList.innerHTML = state.history.map(function (entry) {
      const progressText = typeof entry.readRatio === "number"
        ? " · 已读 " + Math.round(entry.readRatio * 100) + "%"
        : "";
      return '<div class="history-item" data-id="' + esc(entry.id) + '">' +
        '<div class="history-main" data-open="' + esc(entry.id) + '">' +
        "<strong>" + esc(entry.title) + "</strong>" +
        "<small>" + esc(fmtDateTime(entry.createdAt)) + " · " + (entry.wordCount || 0) + " 词 · " + esc(entry.topic || "考研阅读") + progressText + "</small>" +
        "</div>" +
        '<button class="history-open" type="button" data-open="' + esc(entry.id) + '">打开</button>' +
        '<button class="history-del" type="button" data-del="' + esc(entry.id) + '">删除</button>' +
        "</div>";
    }).join("");
    els.historyCount.textContent = "共 " + state.history.length + " 篇";
  }

  function openHistoryEntry(id) {
    const entry = state.history.find(function (item) { return item.id === id; });
    if (!entry) return;
    clearBatch();
    state.promptWords = null;
    // 注意：currentHistoryId 交给 renderArticle 在记录完旧文章进度之后再切换，
    // 否则旧文章的滚动比例会被写进新打开的这一篇
    if (!els.wordInput.value.trim()) {
      setInputWords(entry.sourceWords || []);
    }
    renderArticle(entry.article, {
      demo: false,
      imported: entry.imported,
      sourceWords: entry.sourceWords || [],
      partial: !!entry.partial,
      historyId: entry.id,
      restoreRatio: typeof entry.readRatio === "number" ? entry.readRatio : null
    });
    closeModal(els.historyModal);
    toast("已打开《" + entry.title + "》");
  }

  function deleteHistoryEntry(id) {
    const now = Date.now();
    state.history = state.history.filter(function (item) { return item.id !== id; });
    if (id) state.historyDeleted[id] = now;
    pruneHistoryDeleted();
    saveJSON(STORE.history, state.history);
    saveJSON(STORE.historyDeleted, state.historyDeleted);
    renderHistory();
    emitHistoryChange();
  }

  // 删除墓碑只留最近 60 天，避免 Gist 越来越大
  function pruneHistoryDeleted() {
    const cutoff = Date.now() - 60 * 24 * 3600 * 1000;
    Object.keys(state.historyDeleted).forEach(function (id) {
      if (Number(state.historyDeleted[id]) < cutoff) delete state.historyDeleted[id];
    });
  }

  function historyStateSnapshot() {
    return {
      history: clone(state.history),
      deleted: clone(state.historyDeleted),
      clearedAt: Number(state.historyClearedAt) || 0
    };
  }

  // 当前打开的文章若是历史记录里的一篇，就更新它（改标题、记录阅读进度）并触发同步
  function updateHistoryEntry(id, patch, options) {
    if (!id) return false;
    const entry = state.history.find(function (item) { return item.id === id; });
    if (!entry) return false;
    const opts = options || {};
    Object.keys(patch).forEach(function (key) { entry[key] = patch[key]; });
    if (opts.touch !== false) entry.updatedAt = Date.now();
    if (patch.article) entry.article = patch.article;
    saveJSON(STORE.history, state.history);
    renderHistory();
    emitHistoryChange();
    return true;
  }

  /* ---------- 修改当前文章标题 ---------- */
  function openTitleModal() {
    if (!els.titleModal || !els.titleInput) return;
    if (!state.article) {
      toast("先生成或打开一篇文章");
      return;
    }
    let title = state.article.title || "";
    if (state.currentHistoryId) {
      const entry = state.history.find(function (item) { return item.id === state.currentHistoryId; });
      if (entry && entry.title) title = entry.title;
    }
    els.titleInput.value = title;
    openModal(els.titleModal);
    setTimeout(function () {
      els.titleInput.focus();
      els.titleInput.select();
    }, 60);
  }

  function saveTitle() {
    if (!state.article || !els.titleInput) return;
    const title = cleanInline(els.titleInput.value) || state.article.title || "未命名文章";
    state.article.title = title;
    if (els.artTitle) els.artTitle.textContent = title;
    document.title = title + " · 词境";
    if (state.currentHistoryId) {
      // 历史条目里也保留一份 article 的标题，避免下次打开又变回旧标题
      const entry = state.history.find(function (item) { return item.id === state.currentHistoryId; });
      if (entry) {
        entry.title = title;
        if (entry.article) entry.article.title = title;
      }
      updateHistoryEntry(state.currentHistoryId, { title: title, article: state.article });
    }
    closeModal(els.titleModal);
    toast("标题已更新");
  }

  function applyHistoryState(next) {
    if (!next || typeof next !== "object") return false;
    const list = Array.isArray(next.history) ? next.history.filter(function (entry) {
      return entry && typeof entry === "object" && entry.article && entry.id;
    }) : [];
    state.history = list;
    state.historyDeleted = next.deleted && typeof next.deleted === "object" && !Array.isArray(next.deleted) ? next.deleted : {};
    state.historyClearedAt = Number(next.clearedAt) || 0;
    saveJSON(STORE.history, state.history);
    saveJSON(STORE.historyDeleted, state.historyDeleted);
    saveJSON(STORE.historyClearedAt, state.historyClearedAt);
    renderHistory();
    return true;
  }

  /* ----------------------------------------------------------
     Settings
     ---------------------------------------------------------- */

  function activeProviderId(settings) {
    const match = PROVIDERS.find(function (p) {
      return p.baseUrl && p.baseUrl.replace(/\/+$/, "") === String(settings.baseUrl || "").replace(/\/+$/, "");
    });
    return match ? match.id : "custom";
  }

  function renderProviders(selectedId) {
    els.providerRow.innerHTML = PROVIDERS.map(function (p) {
      return '<button class="provider' + (p.id === selectedId ? " active" : "") + '" type="button" data-provider="' + p.id + '" title="' + esc(p.note) + '">' + esc(p.name) + "</button>";
    }).join("");
  }

  function openSettings() {
    const settings = state.settings;
    els.baseUrl.value = settings.baseUrl || "";
    els.modelName.value = settings.model || "";
    els.apiKey.value = settings.apiKey || "";
    els.apiKey.type = "password";
    $("#toggleKey").textContent = "显示";
    renderProviders(activeProviderId(settings));
    els.connStatus.className = "conn-status";
    els.connStatus.textContent = state.proxyReady
      ? "本地服务已连接，可以绕过浏览器跨域限制。"
      : "当前为浏览器直连模式；若测试失败，请用 start.bat 启动本地服务。";
    openModal(els.settingsModal);
    setTimeout(function () { els.apiKey.focus(); }, 60);
  }

  function chooseProvider(id) {
    const provider = PROVIDERS.find(function (p) { return p.id === id; });
    if (!provider) return;
    renderProviders(id);
    if (provider.id !== "custom") {
      els.baseUrl.value = provider.baseUrl;
      els.modelName.value = provider.model;
    }
    els.connStatus.className = "conn-status";
    els.connStatus.textContent = provider.note + (provider.id === "ollama" ? " Key 可留空。" : "");
    if (provider.id === "custom") {
      els.baseUrl.focus();
    } else {
      els.apiKey.focus();
    }
  }

  function formConfig() {
    return {
      provider: activeProviderId({ baseUrl: els.baseUrl.value, model: els.modelName.value }),
      baseUrl: els.baseUrl.value.trim(),
      model: els.modelName.value.trim(),
      apiKey: els.apiKey.value.trim(),
      temperature: state.settings.temperature
    };
  }

  function saveSettings() {
    const cfg = formConfig();
    if (!cfg.baseUrl) { toast("请填写 Base URL"); els.baseUrl.focus(); return; }
    if (!/^https?:\/\//i.test(cfg.baseUrl)) { toast("Base URL 需要以 http:// 或 https:// 开头"); els.baseUrl.focus(); return; }
    if (!cfg.model) { toast("请填写模型名称"); els.modelName.focus(); return; }
    state.settings = Object.assign({}, state.settings, cfg);
    saveJSON(STORE.settings, state.settings);
    closeModal(els.settingsModal);
    toast("设置已保存");
  }

  async function testConnection() {
    const cfg = formConfig();
    if (!cfg.baseUrl || !cfg.model) {
      els.connStatus.className = "conn-status bad";
      els.connStatus.textContent = "先填写 Base URL 和模型名称。";
      return;
    }
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(cfg.baseUrl);
    if (!cfg.apiKey && !isLocal) {
      els.connStatus.className = "conn-status bad";
      els.connStatus.textContent = "请先填写 API Key。";
      return;
    }
    const btn = $("#testConn");
    const old = btn.textContent;
    btn.disabled = true;
    btn.textContent = "测试中…";
    els.connStatus.className = "conn-status";
    els.connStatus.textContent = "正在连接 " + cfg.model + " …";

    try {
      const content = await callChat(cfg, [{ role: "user", content: "只回复两个字：可用" }], {
        jsonMode: false,
        maxTokens: 24,
        timeout: 45000
      });
      els.connStatus.className = "conn-status ok";
      els.connStatus.textContent = "连接成功 · " + cfg.model + " · 返回：" + cleanInline(content).slice(0, 40);
    } catch (err) {
      els.connStatus.className = "conn-status bad";
      els.connStatus.textContent = friendlyApiError(err);
    } finally {
      btn.disabled = false;
      btn.textContent = old;
    }
  }

  /* ----------------------------------------------------------
     Generate
     ---------------------------------------------------------- */

  function setBusy(busy) {
    state.busy = busy;
    els.generateBtn.classList.toggle("loading", busy);
    els.generateBtn.disabled = busy || state.words.length === 0;
    if (busy) {
      els.generateBtn.innerHTML = '<span class="spinner"></span><span>正在生成…</span>';
    } else {
      els.generateBtn.innerHTML = GENERATE_BTN_HTML;
    }
  }

  function startStatus() {
    state.statusStart = Date.now();
    els.genStatus.hidden = false;
    els.genStatus.className = "gen-status";
    const tips = [
      "让单词在论点、转折和例证里各就各位。",
      "覆盖全部目标词，同时保证句子像人写的。",
      "读的时候，先猜词义，再看标注。",
      "生成后可以切到「挖空」自测。"
    ];
    const tip = tips[Math.floor(Math.random() * tips.length)];
    const tick = function () {
      const sec = Math.floor((Date.now() - state.statusStart) / 1000);
      els.genStatus.innerHTML =
        '<div class="status-title"><span>正在织入语境…</span><span>' + sec + "s</span></div>" +
        '<div class="status-sub">' + esc(tip) + " 通常需要 20–60 秒，请保持页面打开。</div>";
    };
    tick();
    clearInterval(state.statusTimer);
    state.statusTimer = setInterval(tick, 1000);
  }

  function stopStatus() {
    clearInterval(state.statusTimer);
    state.statusTimer = 0;
  }

  function showGenError(err) {
    stopStatus();
    const message = friendlyApiError(err);
    state.lastError = message;
    els.genStatus.hidden = false;
    els.genStatus.className = "gen-status error";
    els.genStatus.innerHTML =
      '<div class="status-title"><span>这次没有生成成功</span><span>!</span></div>' +
      '<div class="status-sub">' + esc(message) + "</div>" +
      '<div class="status-actions"><button type="button" data-action="retry">重试</button><button type="button" data-action="prompt">改用提示词</button></div>';
    const retry = $('[data-action="retry"]', els.genStatus);
    const prompt = $('[data-action="prompt"]', els.genStatus);
    if (retry) retry.addEventListener("click", retryLastBatch);
    if (prompt) prompt.addEventListener("click", openPromptModal);
  }

  function ensureModelReady() {
    const cfg = Object.assign({}, state.settings);
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(cfg.baseUrl || "");
    if (!cfg.baseUrl || !cfg.model) {
      toast("先完成模型设置");
      openSettings();
      return null;
    }
    if (!cfg.apiKey && !isLocal) {
      toast("还没有填写 API Key");
      openSettings();
      return null;
    }
    return cfg;
  }

  async function requestArticle(words, opts) {
    const cfg = ensureModelReady();
    if (!cfg) return null;
    const prompt = buildPrompt(words, opts);
    // 目标词越多，需要的输出 token 越多；服务端不支持时会自动下调（见 callChat）
    const maxTokens = Math.min(16000, (LENGTHS[opts.length] || LENGTHS.standard).maxTokens + Math.max(0, words.length - 20) * 120);
    const content = await callChat(cfg, [
      { role: "system", content: prompt.system },
      { role: "user", content: prompt.user }
    ], { jsonMode: true, maxTokens: maxTokens, timeout: 260000 });
    const raw = parseJsonLoose(content);
    const art = normalizeArticle(raw, words, opts);
    art.createdAt = Date.now();
    return art;
  }

  function batchLabel(batch, index) {
    if (!batch || batch.batches.length <= 1) return "";
    return "（第 " + ((index == null ? batch.index : index) + 1) + " / " + batch.batches.length + " 篇）";
  }

  async function runBatch(words, opts, targetIndex) {
    const batch = state.batch;
    const wanted = targetIndex == null ? (batch ? batch.index : 0) : targetIndex;
    if (batch) batch.pendingIndex = wanted;
    setBusy(true);
    startStatus();
    try {
      const art = await requestArticle(words, opts);
      if (!art) return false;
      // 只有生成成功才把这一篇记为「当前篇」：失败时 index 不动，「重试/生成下一篇」会重试同一篇
      if (batch) {
        batch.index = wanted;
        batch.pendingIndex = null;
      }
      stopStatus();
      els.genStatus.hidden = true;
      renderArticle(art, { demo: false, imported: false, sourceWords: words, batch: batch ? { index: wanted, total: batch.batches.length } : null });
      saveHistory(art, words, opts, false);
      renderBatchBar();
      const rest = batchRemainingCount();
      toast("文章已生成" + batchLabel(batch, wanted) + " · 覆盖 " + words.length + " 个目标词" +
        (rest ? "，还剩 " + rest + " 词，点「生成下一篇」" : ""));
      return true;
    } catch (err) {
      showGenError(err);
      return false;
    } finally {
      stopStatus();
      setBusy(false);
      refreshWordState();
      renderBatchBar();
    }
  }

  async function generateArticle() {
    if (state.busy) return;
    const parsed = parseWordList(els.wordInput.value);
    if (!parsed.words.length) {
      toast("先粘贴今天的单词");
      els.wordInput.focus();
      return;
    }
    state.words = parsed.words;
    const opts = currentOptions();
    if (!ensureModelReady()) return;
    const first = startBatch(parsed.words);
    const totalBatches = state.batch ? state.batch.batches.length : 1;
    if (totalBatches > 1) {
      toast("今天共 " + parsed.words.length + " 个词，按每篇 " + state.batch.size + " 个分成 " + totalBatches + " 篇，先生成第 1 篇");
    }
    await runBatch(first, opts, 0);
  }

  async function generateNextBatch() {
    if (state.busy || !state.batch) return;
    const nextIndex = state.batch.index + 1;
    const nextWords = state.batch.batches[nextIndex];
    if (!nextWords) {
      toast("今天的词已经全部生成完了");
      renderBatchBar();
      return;
    }
    await runBatch(nextWords, currentOptions(), nextIndex);
  }

  async function retryLastBatch() {
    if (state.busy) return;
    if (state.batch && state.batch.pendingIndex != null) {
      const index = state.batch.pendingIndex;
      const words = state.batch.batches[index];
      if (words) {
        return await runBatch(words, currentOptions(), index);
      }
    }
    if (state.batch) return await generateNextBatch();
    return await generateArticle();
  }

  async function regenerateCurrent() {
    if (state.busy) return;
    if (state.batch && state.batch.index >= 0 && state.batch.batches[state.batch.index]) {
      // 分篇模式下「换一篇」只重写当前这一篇，不把整组词重来
      await runBatch(state.batch.batches[state.batch.index], currentOptions(), state.batch.index);
      return;
    }
    await generateArticle();
  }

  /* ----------------------------------------------------------
     Prompt / import modals
     ---------------------------------------------------------- */

  function promptSelectedWords() {
    const scope = els.promptScopeSelect ? els.promptScopeSelect.value : "all";
    if (scope === "all" || scope === "") return state.words;
    const index = Number(scope);
    const batches = splitIntoBatches(state.words, currentOptions().wordsPer);
    if (Number.isInteger(index) && batches[index]) return batches[index];
    return state.words;
  }

  function promptOptionsFromUI() {
    return Object.assign({}, currentOptions(), {
      compact: !!(els.promptCompactToggle && els.promptCompactToggle.checked)
    });
  }

  function refreshPromptPreview() {
    const words = promptSelectedWords();
    els.promptText.value = combinedPrompt(words, promptOptionsFromUI());
  }

  function populatePromptScopes() {
    const select = els.promptScopeSelect;
    if (!select) return;
    const total = state.words.length;
    const batches = splitIntoBatches(state.words, currentOptions().wordsPer);
    let html = '<option value="all">全部（' + total + " 词）</option>";
    if (batches.length > 1) {
      batches.forEach(function (batch, index) {
        html += '<option value="' + index + '">第 ' + (index + 1) + " 篇（" + batch.length + " 词）</option>";
      });
    }
    select.innerHTML = html;
    select.value = "all";
  }

  function openPromptModal() {
    // 默认仍复制完整词单；需要适配手机 AI 时可在弹窗里选择分篇或精简输出
    const words = state.words;
    if (!words.length) {
      toast("先粘贴今天的单词");
      els.wordInput.focus();
      return;
    }
    populatePromptScopes();
    if (els.promptCompactToggle) els.promptCompactToggle.checked = false;
    refreshPromptPreview();
    openModal(els.promptModal);
    setTimeout(function () {
      els.promptText.focus();
      els.promptText.select();
      els.promptText.scrollTop = 0;
    }, 60);
  }

  async function copyPrompt(showToast) {
    const words = state.words;
    if (!words.length) {
      toast("先粘贴今天的单词");
      return false;
    }
    state.promptWords = words.slice();
    const text = combinedPrompt(words, currentOptions());
    const ok = await copyText(text);
    if (showToast) {
      toast(ok ? "提示词已复制（完整 " + words.length + " 个词）。粘贴到任意 AI，生成后把 JSON 贴回来。" : "复制失败，请手动全选复制");
    }
    return ok;
  }

  function openImportModal() {
    els.importText.value = "";
    els.importStatus.className = "conn-status";
    els.importStatus.textContent = "";
    openModal(els.importModal);
    setTimeout(function () { els.importText.focus(); }, 60);
  }

  function renderImported() {
    const text = els.importText.value.trim();
    if (!text) {
      els.importStatus.className = "conn-status bad";
      els.importStatus.textContent = "先把 AI 返回的 JSON 粘贴进来。";
      return;
    }
    let raw;
    let partial = false;
    try {
      raw = parseJsonLoose(text);
    } catch (err) {
      const repaired = repairTruncatedJson(text);
      if (repaired) {
        raw = repaired;
        partial = true;
        els.importStatus.className = "conn-status";
        els.importStatus.textContent = "检测到 JSON 被截断，正在导入其中完整的部分……";
      } else {
        els.importStatus.className = "conn-status bad";
        els.importStatus.textContent = err.message;
        return;
      }
    }
    try {
      const promptWords = Array.isArray(state.promptWords) && state.promptWords.length ? state.promptWords : null;
      const sourceWords = promptWords
        ? promptWords.slice()
        : state.words.length
        ? state.words
        : (listOf(raw.words).map(function (w) {
          return { word: cleanInline(w.word || w.term || "").toLowerCase(), meaning: cleanInline(w.meaning || w.definition || "") };
        }).filter(function (w) { return w.word; }));
      if (!state.words.length && sourceWords.length) {
        setInputWords(sourceWords);
      }
      const opts = currentOptions();
      const art = normalizeArticle(raw, sourceWords, opts);
      art.createdAt = Date.now();
      clearBatch();
      renderArticle(art, { demo: false, imported: true, sourceWords: sourceWords, partial: partial });
      saveHistory(art, sourceWords, opts, true);
      closeModal(els.importModal);
      toast(
        partial
          ? "JSON 不完整，已导入能解析的部分；缺少的翻译、题目或单词卡请重新生成"
          : "已渲染导入的文章（覆盖 " + sourceWords.length + " 个目标词" +
            (promptWords && sourceWords.length < state.words.length ? "，这一篇是分篇词单" : "") + "）"
      );
    } catch (err) {
      els.importStatus.className = "conn-status bad";
      els.importStatus.textContent = err.message;
    }
  }

  /* ----------------------------------------------------------
     Export / print
     ---------------------------------------------------------- */

  function buildMarkdown() {
    const art = state.article;
    if (!art) return "";
    const plain = stripMarkers(art.passage);
    const paragraphs = splitParagraphs(plain);
    const lines = [];
    lines.push("# " + art.title);
    lines.push("");
    lines.push("> " + fmtDate(art.createdAt) + " · 约 " + countWords(art.passage) + " 词 · " + (art.topic || "考研阅读"));
    lines.push("");
    paragraphs.forEach(function (p) {
      lines.push(p);
      lines.push("");
    });
    if (art.translation.length) {
      lines.push("## 参考译文");
      lines.push("");
      art.translation.forEach(function (t) { lines.push(t); lines.push(""); });
    }
    if (art.questions.length) {
      lines.push("## 阅读理解");
      lines.push("");
      art.questions.forEach(function (q, i) {
        lines.push("### " + (i + 1) + ". " + q.stem);
        lines.push("");
        q.options.forEach(function (o, oi) { lines.push("- " + "ABCD".charAt(oi) + ". " + o); });
        lines.push("");
        lines.push("**答案：" + "ABCD".charAt(q.answer) + "**");
        if (q.explanation) lines.push("");
        if (q.explanation) lines.push(q.explanation);
        if (q.evidence) lines.push("");
        if (q.evidence) lines.push("> " + q.evidence);
        lines.push("");
      });
    }
    if (art.words.length) {
      lines.push("## 单词");
      lines.push("");
      art.words.forEach(function (w) {
        lines.push("- **" + w.word + "** " + (w.phonetic || "") + " *" + (w.pos || "") + "* " + (w.meaning || ""));
        if (w.collocation) lines.push("  - 搭配：" + w.collocation);
        if (w.example) lines.push("  - 例句：" + w.example);
      });
    }
    return lines.join("\n");
  }

  function exportMarkdown() {
    if (!state.article) return;
    const md = buildMarkdown();
    downloadText("词境-" + dateKey() + "-" + safeFileName(state.article.title) + ".md", md);
    toast("已导出 Markdown");
  }

  /* ----------------------------------------------------------
     Modals
     ---------------------------------------------------------- */

  function openModal(modal) {
    $$(".modal").forEach(function (m) { if (m !== modal) m.hidden = true; });
    modal.hidden = false;
    document.body.classList.add("modal-open");
  }

  function closeModal(modal) {
    if (!modal) return;
    modal.hidden = true;
    if (!$$(".modal").some(function (m) { return !m.hidden; })) {
      document.body.classList.remove("modal-open");
    }
  }

  function closeAllModals() {
    $$(".modal").forEach(function (m) { m.hidden = true; });
    document.body.classList.remove("modal-open");
  }

  /* ----------------------------------------------------------
     Demo & empty-state actions
     ---------------------------------------------------------- */

  function loadDemo() {
    const art = normalizeArticle(clone(DEMO_ARTICLE), DEMO_WORDS, {
      length: "standard",
      topic: "auto",
      translation: true,
      questions: true
    });
    art.createdAt = Date.now();
    setInputWords(DEMO_WORDS);
    renderArticle(art, { demo: true, imported: false, sourceWords: DEMO_WORDS });
    toast("示例已打开。生成自己的文章时会自动替换。");
  }

  function applySettingsToUI() {
    const s = state.settings;
    $$("#lengthSeg button").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-value") === (s.length || "standard"));
    });
    if (els.wordsPerSeg) {
      const current = String(Number(s.wordsPer) || 0);
      $$("#wordsPerSeg button").forEach(function (btn) {
        btn.classList.toggle("active", btn.getAttribute("data-value") === current);
      });
    }
    updateWordsPerHint();
    els.topicSelect.value = s.topic || "auto";
    els.translationToggle.checked = s.translation !== false;
    els.questionsToggle.checked = s.questions !== false;
  }

  function updateWordsPerHint() {
    if (!els.wordsPerHint) return;
    const total = state.words.length;
    const per = Number(state.settings.wordsPer) || 0;
    if (!per) {
      els.wordsPerHint.textContent = total > BATCH_MAX
        ? "当前 " + total + " 个词，选「全部」会按每篇最多 " + BATCH_MAX + " 个分成 " + Math.ceil(total / BATCH_MAX) + " 篇。"
        : "选「全部」时所有词放进同一篇；词多时可在上方选 20 / 30 / 50 / 80 分篇。";
      return;
    }
    const size = Math.max(1, Math.min(per, BATCH_MAX));
    els.wordsPerHint.textContent = total
      ? "当前 " + total + " 个词，按每篇 " + size + " 个分成 " + Math.ceil(total / size) + " 篇，生成后点「生成下一篇」。"
      : "默认每篇最多 " + size + " 个；词多时自动分篇，生成后点「生成下一篇」。";
  }

  function saveUISettings() {
    saveJSON(STORE.settings, state.settings);
  }

  /* ----------------------------------------------------------
     Init & events
     ---------------------------------------------------------- */

  function bindEvents() {
    els.wordInput.addEventListener("input", refreshWordState);
    els.wordInput.addEventListener("input", function () {
      // 手动改动词单后，原来的分篇进度就失效了，避免「生成下一篇」用错词
      if (state.batch) clearBatch();
    });
    els.wordInput.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        generateArticle();
      }
    });

    els.wordChips.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-remove]");
      if (btn) removeWord(btn.getAttribute("data-remove"));
    });

    $("#sampleWordsBtn").addEventListener("click", function () {
      setInputWords(DEMO_WORDS);
      toast("已填入 21 个示例单词");
    });

    var pullBtn = $("#pullTodayBtn");
    if (pullBtn) {
      pullBtn.addEventListener("click", function () {
        if (!window.CIJING_STUDY || typeof window.CIJING_STUDY.todayWords !== "function") {
          toast("背词模块还没加载完，稍后再试");
          return;
        }
        var limit = typeof window.CIJING_STUDY.todayWordLimit === "number" ? window.CIJING_STUDY.todayWordLimit : WORD_LIMIT;
        var words = window.CIJING_STUDY.todayWords(limit);
        if (!words.length) {
          toast("今天没有要学的新词或到期的复习词，先去「计划」调整每日新学量或词库范围");
          return;
        }
        setInputWords(words);
        var total = typeof window.CIJING_STUDY.todayWordTotal === "function" ? window.CIJING_STUDY.todayWordTotal() : words.length;
        var counts = typeof window.CIJING_STUDY.todayTaskCounts === "function"
          ? window.CIJING_STUDY.todayTaskCounts()
          : { newWords: 0, reviews: 0 };
        var perForToast = Number(state.settings.wordsPer) || 0;
        var batchCount = splitIntoBatches(words, perForToast).length;
        var batchNote = batchCount > 1
          ? (perForToast > 0
            ? "，按每篇 " + Math.min(perForToast, BATCH_MAX) + " 个分成 " + batchCount + " 篇"
            : "，会按每篇最多 " + BATCH_MAX + " 个分成 " + batchCount + " 篇")
          : "";
        toast(
          total > words.length
            ? "今天共有 " + total + " 个任务词，一次最多填入 " + words.length + " 个，已填入前 " + words.length + " 个"
            : "已一次填入今天的新词 " + (counts.newWords || 0) + " 个 + 复习词 " + (counts.reviews || 0) + " 个" + batchNote
        );
      });
    }

    $("#clearWordsBtn").addEventListener("click", function () {
      els.wordInput.value = "";
      clearBatch();
      refreshWordState();
      els.wordInput.focus();
    });

    $("#fileInput").addEventListener("change", function (e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        const existing = els.wordInput.value.trim();
        els.wordInput.value = (existing ? existing + "\n" : "") + String(reader.result || "");
        refreshWordState();
        toast("已导入 " + file.name);
      };
      reader.onerror = function () { toast("文件读取失败", "error"); };
      reader.readAsText(file, "UTF-8");
      e.target.value = "";
    });

    els.lengthSeg.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-value]");
      if (!btn) return;
      state.settings.length = btn.getAttribute("data-value");
      $$("#lengthSeg button").forEach(function (b) { b.classList.toggle("active", b === btn); });
      saveUISettings();
    });

    if (els.wordsPerSeg) {
      els.wordsPerSeg.addEventListener("click", function (e) {
        const btn = e.target.closest("[data-value]");
        if (!btn) return;
        state.settings.wordsPer = Number(btn.getAttribute("data-value")) || 0;
        $$("#wordsPerSeg button").forEach(function (b) { b.classList.toggle("active", b === btn); });
        saveUISettings();
        updateWordsPerHint();
        // 改了每篇词数后，旧的切分就不作数了
        clearBatch();
      });
    }

    els.topicSelect.addEventListener("change", function () {
      state.settings.topic = els.topicSelect.value;
      saveUISettings();
    });

    els.translationToggle.addEventListener("change", function () {
      state.settings.translation = els.translationToggle.checked;
      // 整段翻译默认隐藏：取消勾选时立即收起，勾选也不会自动展开
      if (!els.translationToggle.checked) state.showTranslation = false;
      if (state.article) {
        els.bilingualBtn.setAttribute("aria-pressed", state.showTranslation ? "true" : "false");
        els.articleView.classList.toggle("hide-translation", !state.showTranslation);
      }
      saveUISettings();
    });

    els.questionsToggle.addEventListener("change", function () {
      state.settings.questions = els.questionsToggle.checked;
      saveUISettings();
    });

    els.generateBtn.addEventListener("click", generateArticle);
    if (els.nextBatchBtn) els.nextBatchBtn.addEventListener("click", generateNextBatch);

    $("#demoBtn").addEventListener("click", loadDemo);
    $("#focusInputBtn").addEventListener("click", function () {
      els.wordInput.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(function () { els.wordInput.focus(); }, 350);
    });
    $("#brandHome").addEventListener("click", function (e) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    els.articleBody.addEventListener("click", function (e) {
      // 正在框选文字时不要弹出单词释义，避免干扰选中翻译
      const selected = window.getSelection ? String(window.getSelection()).trim() : "";
      if (selected) return;
      const target = e.target.closest(".target, .dict-word");
      if (!target) return;
      if (target.classList.contains("cloze") && !target.classList.contains("revealed")) {
        target.classList.add("revealed");
        return;
      }
      showPopover(target);
    });
    els.articleBody.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      const target = e.target.closest(".target, .dict-word");
      if (!target) return;
      e.preventDefault();
      if (target.classList.contains("cloze") && !target.classList.contains("revealed")) {
        target.classList.add("revealed");
        return;
      }
      showPopover(target);
    });

    document.addEventListener("selectionchange", scheduleSelectionCheck);
    document.addEventListener("mouseup", scheduleSelectionCheck);
    document.addEventListener("touchend", scheduleSelectionCheck);
    if (els.selectionClose) els.selectionClose.addEventListener("click", hideSelectionBar);
    if (els.selectionHead) {
      if (window.PointerEvent) {
        els.selectionHead.addEventListener("pointerdown", onSelectionDragStart);
        document.addEventListener("pointermove", onSelectionDragMove);
        document.addEventListener("pointerup", onSelectionDragEnd);
        document.addEventListener("pointercancel", onSelectionDragEnd);
      } else {
        els.selectionHead.addEventListener("mousedown", onSelectionDragStart);
        els.selectionHead.addEventListener("touchstart", onSelectionDragStart, { passive: false });
        document.addEventListener("mousemove", onSelectionDragMove);
        document.addEventListener("touchmove", onSelectionDragMove, { passive: false });
        document.addEventListener("mouseup", onSelectionDragEnd);
        document.addEventListener("touchend", onSelectionDragEnd);
      }
    }

    els.popClose.addEventListener("click", closePopover);
    els.wordPop.addEventListener("click", function (e) {
      const speakBtn = e.target.closest("[data-pop-speak]");
      if (speakBtn) {
        speakText(speakBtn.getAttribute("data-pop-speak"));
        return;
      }
      const lookupBtn = e.target.closest("[data-pop-lookup]");
      if (lookupBtn) {
        if (state.popTarget) showPopover(state.popTarget);
        return;
      }
      const settingsBtn = e.target.closest("[data-pop-settings]");
      if (settingsBtn) {
        closePopover();
        openModal(els.settingsModal);
        return;
      }
      const locateBtn = e.target.closest("[data-pop-locate]");
      if (locateBtn) {
        locateWordInContext(locateBtn.getAttribute("data-pop-locate"));
        return;
      }
      const cardBtn = e.target.closest("[data-pop-card]");
      if (cardBtn) {
        locateWordCard(cardBtn.getAttribute("data-pop-card"));
        return;
      }
      const btn = e.target.closest("[data-pop-status]");
      if (!btn) return;
      setWordStatus(state.popWord, btn.getAttribute("data-pop-status"));
    });

    els.bilingualBtn.addEventListener("click", function () {
      state.showTranslation = !state.showTranslation;
      els.articleView.classList.toggle("hide-translation", !state.showTranslation);
      els.bilingualBtn.setAttribute("aria-pressed", state.showTranslation ? "true" : "false");
    });

    if (els.editTitleBtn) els.editTitleBtn.addEventListener("click", openTitleModal);
    if (els.saveTitleBtn) els.saveTitleBtn.addEventListener("click", saveTitle);
    if (els.titleInput) els.titleInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); saveTitle(); }
    });

    els.clozeBtn.addEventListener("click", function () {
      state.cloze = !state.cloze;
      els.clozeBtn.setAttribute("aria-pressed", state.cloze ? "true" : "false");
      $$(".target", els.articleBody).forEach(function (el) {
        el.classList.toggle("cloze", state.cloze);
        el.classList.remove("revealed");
      });
      if (state.cloze) {
        closePopover();
        toast("已挖空：点击空格回忆，再点一次看释义");
      }
    });

    if (els.grammarBtn) els.grammarBtn.addEventListener("click", analyzeGrammar);

    els.exportBtn.addEventListener("click", exportMarkdown);
    if (els.regenerateBtn) els.regenerateBtn.addEventListener("click", regenerateCurrent);
    $("#printBtn").addEventListener("click", function () { window.print(); });

    els.questions.addEventListener("click", function (e) {
      const btn = e.target.closest(".q-option");
      if (!btn) return;
      selectAnswer(Number(btn.getAttribute("data-q")), Number(btn.getAttribute("data-o")));
    });
    els.submitAnswers.addEventListener("click", submitAnswers);
    els.resetAnswers.addEventListener("click", resetAnswers);

    els.wordGrid.addEventListener("click", function (e) {
      const locate = e.target.closest("[data-locate]");
      if (locate) {
        e.stopPropagation();
        locateWordInContext(locate.getAttribute("data-locate"));
        return;
      }
      const btn = e.target.closest("[data-status]");
      if (!btn) return;
      setWordStatus(btn.getAttribute("data-word"), btn.getAttribute("data-status"));
    });
    els.addUnknownBtn.addEventListener("click", appendUnknownWords);

    $("#settingsBtn").addEventListener("click", openSettings);
    $("#historyBtn").addEventListener("click", function () {
      renderHistory();
      openModal(els.historyModal);
    });
    $("#themeBtn").addEventListener("click", toggleTheme);

    els.providerRow.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-provider]");
      if (btn) chooseProvider(btn.getAttribute("data-provider"));
    });
    $("#toggleKey").addEventListener("click", function () {
      const isPassword = els.apiKey.type === "password";
      els.apiKey.type = isPassword ? "text" : "password";
      $("#toggleKey").textContent = isPassword ? "隐藏" : "显示";
    });
    $("#saveSettings").addEventListener("click", saveSettings);
    $("#testConn").addEventListener("click", testConnection);

    els.promptText.addEventListener("click", function () { els.promptText.select(); });
    if (els.promptScopeSelect) els.promptScopeSelect.addEventListener("change", refreshPromptPreview);
    if (els.promptCompactToggle) els.promptCompactToggle.addEventListener("change", refreshPromptPreview);
    $("#copyPromptBtn").addEventListener("click", async function () {
      await copyPrompt(true);
      openPromptModal();
    });
    $("#copyPromptInModal").addEventListener("click", async function () {
      const words = promptSelectedWords();
      state.promptWords = words.slice();
      const compact = !!(els.promptCompactToggle && els.promptCompactToggle.checked);
      const ok = await copyText(els.promptText.value);
      toast(ok
        ? "已复制提示词（" + words.length + " 个词" + (compact ? "，精简输出" : "") + "）"
        : "复制失败，请手动全选复制");
    });
    $("#promptImportBtn").addEventListener("click", function () {
      closeModal(els.promptModal);
      openImportModal();
    });
    $("#copyPromptInModal").addEventListener("dblclick", function () {
      els.promptText.select();
    });

    $("#importJsonBtn").addEventListener("click", openImportModal);
    $("#renderImport").addEventListener("click", renderImported);

    els.historyList.addEventListener("click", function (e) {
      const open = e.target.closest("[data-open]");
      const del = e.target.closest("[data-del]");
      if (open) openHistoryEntry(open.getAttribute("data-open"));
      if (del) deleteHistoryEntry(del.getAttribute("data-del"));
    });
    $("#clearHistory").addEventListener("click", function () {
      if (!state.history.length) return;
      if (!window.confirm("清空全部阅读历史？单词标记与学习统计不会删除。")) return;
      const now = Date.now();
      state.history.forEach(function (entry) {
        if (entry && entry.id) state.historyDeleted[entry.id] = now;
      });
      state.historyClearedAt = now;
      pruneHistoryDeleted();
      state.history = [];
      saveJSON(STORE.history, state.history);
      saveJSON(STORE.historyDeleted, state.historyDeleted);
      saveJSON(STORE.historyClearedAt, state.historyClearedAt);
      renderHistory();
      emitHistoryChange();
      toast("历史已清空");
    });

    $$(".close-modal").forEach(function (btn) {
      btn.addEventListener("click", function () {
        closeModal(btn.closest(".modal"));
      });
    });
    $$(".modal").forEach(function (modal) {
      modal.addEventListener("mousedown", function (e) {
        if (e.target === modal) closeModal(modal);
      });
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        closePopover();
        closeAllModals();
      }
    });
    document.addEventListener("click", function (e) {
      if (els.wordPop.hidden) return;
      if (e.target.closest("#wordPop")) return;
      if (e.target.closest(".target, .dict-word")) return;
      closePopover();
    });
    window.addEventListener("scroll", function () {
      if (!els.wordPop.hidden) closePopover();
      scheduleReadProgress();
    }, { passive: true });
    window.addEventListener("beforeunload", function () { saveReadProgress(true); });
    window.addEventListener("resize", function () {
      if (!els.wordPop.hidden) closePopover();
    });
  }

  function toggleTheme() {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    saveJSON(STORE.theme, next);
    const btn = $("#themeBtn");
    btn.setAttribute("aria-label", next === "dark" ? "切换浅色模式" : "切换深色模式");
    btn.setAttribute("title", next === "dark" ? "切换浅色模式" : "切换深色模式");
  }

  async function detectProxy() {
    if (!/^https?:$/.test(location.protocol)) return false;
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      if (!res.ok) return false;
      const data = await res.json();
      return !!(data && data.ok);
    } catch (err) {
      return false;
    }
  }

  function updateModeHint() {
    if (state.proxyReady) {
      els.modeHint.textContent = "本地服务已连接 · Key 只保存在本机";
    } else if (location.protocol === "file:") {
      els.modeHint.textContent = "本地文件模式 · 如遇跨域，请用 start.bat 打开";
    } else {
      els.modeHint.textContent = "浏览器直连模式 · Key 只保存在本机";
    }
  }

  async function init() {
    const savedTheme = (function () {
      try { return localStorage.getItem(STORE.theme); } catch (err) { return null; }
    })();
    const theme = savedTheme || (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", theme);
    const themeBtn = $("#themeBtn");
    themeBtn.setAttribute("aria-label", theme === "dark" ? "切换浅色模式" : "切换深色模式");
    themeBtn.setAttribute("title", theme === "dark" ? "切换浅色模式" : "切换深色模式");

    applySettingsToUI();
    updateMiniStats();
    bindEvents();

    let draft = "";
    try { draft = localStorage.getItem(STORE.draft) || ""; } catch (err) { draft = ""; }
    if (draft) els.wordInput.value = draft;
    refreshWordState();
    updateModeHint();

    state.proxyReady = await detectProxy();
    updateModeHint();

    renderHistory();

    if (/[?&]demo=1\b/.test(location.search)) {
      loadDemo();
    }
  }

  window.CIJING = {
    setMode: function (mode) {
      if (window.CIJING_STUDY && typeof window.CIJING_STUDY.setMode === "function") {
        window.CIJING_STUDY.setMode(mode, true);
      }
    },
    toast: toast,
    fillWordList: function (words) {
      if (!Array.isArray(words) || !words.length) return;
      setInputWords(words.map(function (w) {
        return { word: w.word, meaning: w.meaning || "" };
      }));
    },
    getWords: function () { return state.words.slice(); },
    getHistoryState: historyStateSnapshot,
    applyHistoryState: applyHistoryState
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
