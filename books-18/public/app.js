I18N.add({
  pageTitle: ['陶仙居 · 店主语音记账', 'Taoxianju · Voice bookkeeping'],
  loginTitle: ['收工说一句，账就记好了', 'Say it after closing - the books are done'],
  loginLead: ['说出今天卖了什么、进了什么货，自动记账、出日报周报，再告诉你明天备多少料。', 'Say what sold today and what stock came in. It keeps the books, makes daily and weekly reports, and tells you how much to prepare tomorrow.'],
  demoLogin: ['进入「{name}」的账本（演示）', 'Open the “{name}” ledger (demo)'],
  demoNote: ['演示账本里已有 30 天模拟流水，演示密码 {pin}。所有数据都是虚构的。', 'The demo ledger holds 30 days of simulated records; demo PIN {pin}. All data is fictional.'],
  lockNote: ['每位店主一个账本，用店主自己的密码加密保存，别的账户（包括其他店主）都打不开。', 'Each owner has one ledger, encrypted with that owner\'s own PIN. No other account, including other owners, can open it.'],
  ownSummary: ['用我自己的店名开一个新账本 / 登录', 'Start my own ledger / sign in'],
  shopName: ['店名', 'Shop name'], pinLabel: ['密码（4–8 位数字）', 'PIN (4–8 digits)'],
  pinHelp: ['密码用来加密你的账本。忘了密码，账本就打不开了，请记好。', 'The PIN encrypts your ledger. If you forget it the ledger cannot be opened - keep it safe.'],
  signupBtn: ['新开账本', 'Create ledger'], loginBtn: ['登录', 'Sign in'],
  tabRecord: ['记账', 'Record'], tabDay: ['日报', 'Daily'], tabWeek: ['周报', 'Weekly'], tabPrep: ['明天备料', 'Prep'],
  sayTitle: ['说一句今天的账', 'Say today\'s numbers'], micAria: ['开始录音', 'Start recording'],
  micIdle: ['点一下开始说，说完再点一下', 'Tap to start, tap again when done'],
  micRec: ['正在听… {s} 秒（再点一下结束）', 'Listening… {s} s (tap again to finish)'],
  micHint: ['例如：“鱼籽炸酱面小碗卖了五十二碗，进了三十斤碱水面，九十块”。录音只交给店里自己的服务器听写，不用谷歌。', 'e.g. “Sold 52 small fish-roe noodles, bought 30 jin of noodles for 90 yuan.” Audio is transcribed on our own server, not by Google.'],
  micDenied: ['没有拿到麦克风权限。可以点下面的示例，或者直接打字。', 'No microphone permission. Tap a sample below, or type instead.'],
  micOpening: ['正在打开麦克风…', 'Opening the microphone…'],
  micSilent: ['麦克风没有反应。请检查浏览器的麦克风权限，或者点下面的示例、直接打字。', 'The microphone did not respond. Check the browser\'s microphone permission, or tap a sample below, or type.'],
  micUnsupported: ['这个浏览器不能录音。可以点下面的示例，或者直接打字。', 'This browser cannot record. Tap a sample below, or type instead.'],
  listening: ['正在听写…（本机 Whisper）', 'Transcribing… (local Whisper)'], splitting: ['正在拆成账目…', 'Splitting into ledger lines…'],
  orSample: ['没有麦克风？点一句示例录音', 'No microphone? Tap a sample recording'], orType: ['或者打字', 'or type it'],
  typeLabel: ['打字记账', 'Type it'], typePh: ['例如：热干面卖了二十三碗，猪肉末进了三斤半，十六块一斤', 'e.g. 热干面卖了二十三碗，猪肉末进了三斤半，十六块一斤'],
  parseBtn: ['把这句拆成账目', 'Split into lines'],
  confirmTitle: ['核对一下再记', 'Check, then record'],
  heardVoice: ['听到的话', 'What was heard'], heardText: ['你打的字', 'What you typed'],
  timing: ['听写 {a} 秒 · 拆账 {b} 秒', 'Transcribe {a} s · split {b} s'], timingText: ['拆账 {b} 秒', 'Split {b} s'],
  agreeAll: ['AI 和规则两种读法完全一致', 'The AI reading and the rule reading agree'],
  agreeSome: ['有 {n} 条两种读法不一致，已标出，请看一眼', '{n} line(s) read differently by the AI and the rules - please check'],
  cachedNote: ['（这句之前读过，直接用了缓存）', '(read before - cached)'],
  rawHeard: ['原始听写', 'Raw transcript'],
  rawHeardTip: ['Whisper 原样听到的字。常见的同音错字（如“净了”→“进了”、“减水面”→“碱水面”、“偶夹”→“藕夹”）由程序按固定的对照表纠正，上面一行是纠正后的。', 'Exactly what Whisper heard. Common sound-alike mistakes are fixed by a fixed lookup table in code; the line above is the corrected one.'],
  rowDisagree: ['两种读法不一致，请核对', 'Readings differ - please check'],
  rulesOnly: ['AI 暂时没连上，用规则读的', 'AI unavailable - read by rules'],
  agreeTip: ['同一句话用两种独立的方法读：AI（Grok）负责拆句子、认菜名；规则程序自己认数字和单位。数字、单价、金额都由程序算，不由 AI 算。两种读法一致说明很可靠。', 'Each sentence is read two independent ways: the AI (Grok) splits it and maps dish names, while a rule program reads numbers and units itself. Numbers, unit prices and amounts are always computed by code, never by the AI. When both agree, it is very reliable.'],
  kind: ['类型', 'Type'], kindSale: ['卖出', 'Sold'], kindPurchase: ['进货', 'Bought'],
  item: ['名称', 'Item'], size: ['规格', 'Size'], qty: ['数量', 'Qty'], unit: ['单位', 'Unit'], amount: ['金额（元）', 'Amount (yuan)'],
  amountSaleTip: ['菜单价 {p} 元 × {q}{u} = {a} 元。价格来自 #17 扫码点单的同一份菜单，记账时不能改。', 'Menu price {p} x {q} {u} = {a} yuan. Prices come from the same menu as the #17 ordering app and cannot be changed here.'],
  removeRow: ['删掉这一行', 'Remove this line'], addRow: ['加一行', 'Add a line'], discard: ['不要了', 'Discard'],
  saveBtn: ['记入账本（{n} 条）', 'Record {n} line(s)'], saved: ['已记入 {n} 条', '{n} line(s) recorded'],
  fixFirst: ['还有红色的问题，改好才能记。', 'Fix the red items first.'],
  noEntries: ['没听出卖了什么、进了什么。请说菜名和数量，例如“鱼籽炸酱面卖了三十碗”“进了二十斤面花了九十”。', 'No sales or purchases were found. Say the item and the amount, e.g. "sold 30 bowls of fish-roe noodles".'],
  todayTitle: ['今天已经记的', 'Recorded today'], todayEmpty: ['今天还没记账。点上面的话筒说一句。', 'Nothing recorded today yet. Tap the microphone and say something.'],
  revenue: ['营业额', 'Revenue'], cost: ['进货支出', 'Purchases'], net: ['当天结余', 'Net'], noodles: ['卖出面（份）', 'Noodle portions'],
  revenueTip: ['当天所有“卖出”记录的金额相加。每条金额 = 菜单价 × 份数。', 'Sum of every sale that day. Each line = menu price x quantity.'],
  costTip: ['当天所有“进货”记录的金额相加（店主说的总价，或单价 × 数量）。', 'Sum of every purchase that day (the total said, or unit price x quantity).'],
  netTip: ['营业额 − 进货支出。粗算：没算房租、人工、水电。进货是隔几天进一次的，所以单看一天会忽高忽低，看周报更准。', 'Revenue - purchases. Rough: rent, wages and utilities not included. Stock is bought every few days, so one day swings; the weekly view is steadier.'],
  noodlesTip: ['按配方折算成“面的份数”：一碗面 = 1 份，一人套餐 1 份，双人套餐 2 份，加面 0.5 份。备料就是按这个数算的。', 'Converted to noodle portions: one bowl = 1, set for one = 1, set for two = 2, extra noodles = 0.5. Prep suggestions use this number.'],
  deleteEntry: ['删除', 'Delete'], confirmDelete: ['确定删除？', 'Delete?'], deleted: ['已删除', 'Deleted'],
  sourceVoice: ['语音', 'voice'], sourceText: ['打字', 'typed'], sourceManual: ['手填', 'manual'], sourceSim: ['模拟', 'simulated'],
  prevDay: ['前一天', 'Previous day'], nextDay: ['后一天', 'Next day'], prevWeek: ['上一周', 'Previous week'], nextWeek: ['下一周', 'Next week'],
  dayTitle: ['{d} 日报', 'Daily report · {d}'], weekTitle: ['{a} – {b} 周报', 'Weekly report · {a} – {b}'],
  weatherPill: ['{w} {c}°C · 模拟天气', '{w} {c}°C · simulated weather'],
  weatherTip: ['演示用的模拟天气（按日期生成），不是真实记录。真实使用时可以接天气预报。', 'Simulated weather for the demo (generated from the date), not a real record. A real forecast can be plugged in.'],
  vsLastWeek: ['比上{w} {p}', '{p} vs last {w}'], vsNone: ['上{w}没有记账，没法比', 'No records last {w} to compare'],
  vsTip: ['（今天营业额 − 上周同一天营业额）÷ 上周同一天营业额。上周同一天：{d}，营业额 {r}。', '(Revenue today - same day last week) / same day last week. Same day last week: {d}, revenue {r}.'],
  salesTable: ['卖出明细', 'Sales'], purchaseTable: ['进货明细', 'Purchases'], unitPrice: ['单价', 'Unit price'],
  noSales: ['这天没有卖出记录。', 'No sales recorded that day.'], noPurchases: ['这天没有进货。', 'No purchases that day.'],
  rawTitle: ['每一条原话（{n} 条）', 'Every line and what was said ({n})'],
  exportDay: ['导出日报表格', 'Export daily sheet'], exportWeek: ['导出周报表格', 'Export weekly sheet'], exporting: ['正在生成表格…', 'Building the spreadsheet…'],
  exportTip: ['Excel 表格：第一页汇总，然后是明细，最后一页是原始流水。', 'Excel file: summary first, then details, raw ledger on the last tab.'],
  weekRevenue: ['本周营业额', 'Revenue this week'], weekCost: ['本周进货', 'Purchases this week'], weekNet: ['本周结余', 'Net this week'], avgRevenue: ['日均营业额', 'Average per day'],
  weekRevenueTip: ['本周每天的营业额相加（周一到周日）。', 'Sum of each day\'s revenue, Monday to Sunday.'],
  weekCostTip: ['本周每天的进货金额相加。', 'Sum of each day\'s purchases.'],
  weekNetTip: ['本周营业额 − 本周进货。粗算，不含房租人工。', 'Revenue - purchases this week. Rough, no rent or wages.'],
  avgTip: ['本周营业额 ÷ 有记账的天数（{n} 天）。', 'Revenue this week / days with records ({n}).'],
  vsWeek: ['日均比上周 {p}', 'Daily average {p} vs last week'],
  vsWeekTip: ['用日均比，不用总数比：本周还没过完时也公平。上周 {n} 天，营业额 {r}。', 'Compares daily averages so a week in progress is still fair. Last week: {n} days, revenue {r}.'],
  chartTitle: ['每天营业额', 'Revenue by day'], perDay: ['每天', 'By day'],
  date: ['日期', 'Date'], weather: ['天气', 'Weather'],
  verifyOk: ['逐笔相加核对：一致', 'Line-by-line re-add: matches'],
  verifyBad: ['逐笔相加核对：不一致！', 'Line-by-line re-add: MISMATCH'],
  verifyTip: ['浏览器把本周 {n} 条原始流水重新一条条加一遍（不用服务器的报表程序），和上面的数字对比。', 'Your browser re-adds this week\'s {n} raw ledger lines one by one (without the server\'s report code) and compares them with the numbers above.'],
  topItems: ['本周卖得最多', 'Best sellers this week'], showAll: ['看全部', 'Show all'],
  prepTitle: ['{d} 备料建议', 'Prep for {d}'],
  prepLead: ['按你店里过去的销量算：同一个星期几的平均 × 天气 × 最近趋势 × 余量。每个数都能点开看怎么来的。', 'Worked out from your own sales: same-weekday average x weather x recent trend x buffer. Tap any number to see where it came from.'],
  weatherChoice: ['明天天气（模拟预报）', 'Tomorrow\'s weather (simulated forecast)'],
  weatherChoiceHelp: ['默认是按日期生成的模拟预报，不是真实预报。可以改成你知道的天气，建议马上重算。', 'The default is a simulated forecast generated from the date, not a real one. Change it to the weather you expect and the numbers update at once.'],
  tempLabel: ['气温 °C', 'Temp °C'],
  factorsTitle: ['这几个系数怎么来的', 'Where the factors come from'],
  fBase: ['基础量', 'Base'], fBaseText: ['近 {n} 个{w}卖出的平均数（每样不同，见下面每张卡片）。', 'Average sold on the last {n} {w}s (different per item - see each card).'],
  fWeather: ['天气系数', 'Weather'],
  fWeatherMeasured: ['你店里过去 {n} 个「{w}」天，实际卖出的面比同一个星期几的平均水平是 {v} 倍。', 'On your past {n} “{w}” days you sold {v}x the usual amount for that weekday.'],
  fWeatherAssumed: ['过去「{w}」天不到 3 天，数据不够，先用经验值 {v}（假设：晴/多云 1.00，阴 0.97，小雨 0.90，大雨 0.75）。', 'Fewer than 3 past “{w}” days, so an assumed value {v} is used (assumption: sunny/cloudy 1.00, overcast 0.97, light rain 0.90, heavy rain 0.75).'],
  fTrend: ['趋势系数', 'Trend'],
  fTrendText: ['最近 7 天平均每天卖 {a} 份面，再往前 7 天平均 {b} 份，{a} ÷ {b} = {v}（限制在 0.90–1.10，防止一两天的波动带偏）。', 'Last 7 days averaged {a} noodle portions a day, the 7 days before {b}: {a} / {b} = {v} (kept within 0.90–1.10 so a one-off day does not swing it).'],
  fTrendNone: ['最近两周记账不到 5 天，先不算趋势（按 1.00）。', 'Fewer than 5 recorded days in each of the last two weeks, so no trend (1.00).'],
  fTemp: ['气温系数', 'Temperature'],
  fTempText: ['只影响饮品：≤3°C 热饮（蛋酒、豆浆、蛋花汤）× 1.15、绿豆汤 × 0.7；≥30°C 绿豆汤 × 1.4、热饮 × 0.85。这是经验假设。', 'Drinks only: at ≤3°C hot drinks x 1.15 and mung-bean soup x 0.7; at ≥30°C mung-bean soup x 1.4 and hot drinks x 0.85. An assumption.'],
  fBuffer: ['余量', 'Buffer'], fBufferText: ['多备 {p}%，防止卖断货。可以在“更多选项”里改。', 'Prepare {p}% extra so you do not sell out. Change it under “More options”.'],
  suggest: ['建议备', 'Prepare'], about: ['约 {n} {u}', 'about {n} {u}'],
  rawTip: ['按每份面 0.3 斤生面算（假设，可按店里实际调整）。', 'At 0.3 jin of raw noodles per portion (an assumption - adjust to your shop).'],
  howCard: ['怎么算的', 'How it is worked out'],
  baseDays: ['近 {n} 个{w}', 'Last {n} {w}s'],
  formula: ['{b} × {w} × {t}{x} × {f} = {r}，向上取整 → {s}', '{b} x {w} x {t}{x} x {f} = {r}, rounded up -> {s}'],
  moreOptions: ['更多选项', 'More options'],
  bufferLabel: ['余量 {p}%', 'Buffer {p}%'], weeksLabel: ['参考最近几个同一天', 'How many past same weekdays'],
  showAllItems: ['显示全部 {n} 样（含小菜和饮品）', 'Show all {n} items (incl. sides and drinks)'],
  prepEmpty: ['还没有同一个星期几的记账，记满一周后这里就有建议了。', 'No records for this weekday yet - suggestions appear after one week of bookkeeping.'],
  prepNote: ['今天的账记完以后再看明天的建议最准：今天的数会算进“最近 7 天”。', 'Check after today\'s books are done: today counts towards the last 7 days.'],
  accountTitle: ['我的账本', 'My ledger'],
  acOwner: ['店名', 'Shop'], acWhere: ['账本存在哪里', 'Where the ledger is stored'],
  acWhereText: ['服务器上只有这一个文件：{p}（{b} 字节），用 AES-256-GCM 加密，钥匙由你的密码算出来。服务器上存的是乱码，开头是：', 'One file on the server: {p} ({b} bytes), encrypted with AES-256-GCM using a key derived from your PIN. What the server holds is scrambled; it starts with:'],
  acRules: ['怎么保证只在你的账户里', 'How it stays in your account only'],
  acRule1: ['每个店主一个单独的加密文件，没有“所有店主”的汇总表，也没有管理员后台能看别人的账。', 'Each owner has a separate encrypted file. There is no all-owners table and no admin screen that can see another owner\'s books.'],
  acRule2: ['读账本只认你的登录凭证；就算别人知道你的账本编号，用他自己的登录也打不开（评审演示里可以现场试）。', 'Reading a ledger only works with your own sign-in. Even someone who knows your ledger ID cannot open it with their own sign-in (try it live in the judge demo).'],
  acRule3: ['发给 AI 的只有你刚说的那一句话的文字，不带店名、账户和历史账目；录音只在本机服务器听写，听完就删。', 'The AI only receives the text of the one sentence you just said - no shop name, account or past records. Audio is transcribed on our own server and deleted right after.'],
  acRule4: ['和 #17 扫码点单只共用菜单和价格，不共用任何账目。', 'Shares only the menu and prices with the #17 ordering app - no records.'],
  exportJson: ['导出我的全部数据', 'Export all my data'], resetDemo: ['重置演示数据', 'Reset demo data'],
  resetDone: ['演示数据已重置为 30 天模拟流水', 'Demo data reset to 30 simulated days'],
  deleteAccount: ['删除我的账本', 'Delete my ledger'], deleteSure: ['再点一次确认：账本会永久删除', 'Tap again to confirm: the ledger is deleted for good'],
  logout: ['退出登录', 'Sign out'], accountDeleted: ['账本已删除', 'Ledger deleted'],
  loading: ['正在加载…', 'Loading…'],
});

const $ = (id) => document.getElementById(id);
const state = { me: null, tab: 'record', parsed: null, day: null, weekDay: null, prep: { weather: '', temp: '', buffer: null, weeks: 4, showAll: false }, recorder: null, deleteArmed: null };
const SAMPLE_CHIPS = ['s11', 's37', 's01', 's14'];
const MAX_RECORD_SECONDS = 20;
const MIC_OPEN_TIMEOUT_MS = 8000;

const kindName = (kind) => t(kind === 'purchase' ? 'kindPurchase' : 'kindSale');
const sourceName = (source) => t({ voice: 'sourceVoice', text: 'sourceText', manual: 'sourceManual', sim: 'sourceSim' }[source] ?? 'sourceManual');
const loadingHtml = () => `<p class="muted"><span class="spinner"></span> ${esc(t('loading'))}</p>`;
const errorHtml = (error) => `<p class="err">${esc(error.message)}</p>`;

function showLogin() {
  $('appView').hidden = true;
  $('accountBtn').hidden = true;
  $('loginView').hidden = false;
  $('demoLogin').textContent = t('demoLogin', { name: BOOT.demoName });
  document.querySelector('[data-i=demoNote]').textContent = t('demoNote', { pin: BOOT.demoPin });
}

async function enter(path, body) {
  $('loginErr').hidden = true;
  try {
    const result = await api(path, { body });
    AUTH.set(result.token);
    Object.assign(state, { tab: 'record', day: null, weekDay: null, parsed: null, deleteArmed: null });
    history.replaceState(null, '', `${location.pathname}${location.search}`);
    await loadMe();
  } catch (error) {
    $('loginErr').textContent = error.message;
    $('loginErr').hidden = false;
    $('ownBox').open = true;
  }
}

async function loadMe() {
  try {
    state.me = await api('/api/me');
  } catch {
    showLogin();
    return;
  }
  $('loginView').hidden = true;
  $('appView').hidden = false;
  $('accountBtn').hidden = false;
  $('accountBtn').textContent = state.me.owner.name;
  state.day = state.day ?? state.me.today;
  state.weekDay = state.weekDay ?? state.me.today;
  const fromHash = location.hash.slice(1);
  selectTab(['record', 'day', 'week', 'prep'].includes(fromHash) ? fromHash : state.tab);
  document.dispatchEvent(new Event('booksready'));
}

function selectTab(name) {
  state.tab = name;
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
  document.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== name; });
  if (location.hash.slice(1) !== name) history.replaceState(null, '', `${location.pathname}${location.search}#${name}`);
  ({ record: renderRecord, day: renderDay, week: renderWeek, prep: renderPrep })[name]();
}

function renderRecord() {
  renderSamples();
  renderConfirm();
  renderToday();
}

let samplesCache = null;
async function renderSamples() {
  if (!samplesCache) samplesCache = (await api('/api/judge/samples').catch(() => ({ samples: [] }))).samples;
  $('sampleChips').innerHTML = SAMPLE_CHIPS.map((id) => samplesCache.find((s) => s.id === id)).filter(Boolean)
    .map((s) => `<button class="chip" data-sample="${s.id}">▶ ${esc(s.text)}</button>`).join('');
}

function setMicStatus(text) { $('micStatus').textContent = text; }

function openMicrophone() {
  return Promise.race([
    navigator.mediaDevices.getUserMedia({ audio: true }),
    new Promise((resolve, reject) => setTimeout(() => reject(new Error('timeout')), MIC_OPEN_TIMEOUT_MS)),
  ]);
}

async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setMicStatus(t('micUnsupported')); return; }
  if (state.micOpening) return;
  state.micOpening = true;
  setMicStatus(t('micOpening'));
  let stream;
  try {
    stream = await openMicrophone();
  } catch (error) {
    setMicStatus(t(error.message === 'timeout' ? 'micSilent' : 'micDenied'));
    return;
  } finally {
    state.micOpening = false;
  }
  const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported?.(m)) ?? '';
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {});
  const chunks = [];
  const started = Date.now();
  recorder.addEventListener('dataavailable', (e) => { if (e.data.size) chunks.push(e.data); });
  recorder.addEventListener('stop', () => {
    stream.getTracks().forEach((track) => track.stop());
    clearInterval(recorder.timer);
    $('micBtn').classList.remove('recording');
    state.recorder = null;
    recognise(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
  });
  recorder.timer = setInterval(() => {
    const seconds = Math.round((Date.now() - started) / 1000);
    setMicStatus(t('micRec', { s: seconds }));
    if (seconds >= MAX_RECORD_SECONDS) recorder.stop();
  }, 250);
  recorder.start();
  state.recorder = recorder;
  $('micBtn').classList.add('recording');
  setMicStatus(t('micRec', { s: 0 }));
}

async function recognise(blob) {
  setMicStatus(t('listening'));
  try {
    const heard = await api('/api/stt', { raw: blob });
    await parseText(heard.text, 'voice', heard.ms);
  } catch (error) {
    setMicStatus(error.message);
  }
}

async function playSample(id) {
  const sample = samplesCache.find((s) => s.id === id);
  document.querySelectorAll('[data-sample]').forEach((b) => b.classList.toggle('on', b.dataset.sample === id));
  const audio = new Audio(sample.audio);
  audio.play().catch(() => null);
  setMicStatus(t('listening'));
  try {
    const blob = await (await fetch(sample.audio)).blob();
    await recognise(blob);
  } finally {
    document.querySelectorAll('[data-sample]').forEach((b) => b.classList.remove('on'));
  }
}

async function parseText(text, source, sttMs = null) {
  setMicStatus(t('splitting'));
  try {
    const result = await api('/api/parse', { body: { text } });
    state.parsed = { text: result.text, raw: result.raw, source, sttMs, ms: result.ms, cached: result.cached, method: result.method, entries: result.entries };
    setMicStatus(t('micIdle'));
    renderConfirm();
    $('confirmCard').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } catch (error) {
    setMicStatus(error.message);
  }
}

function itemOptions(entry) {
  const list = entry.kind === 'purchase' ? BOOT.ingredients : BOOT.menu;
  const blank = entry.itemId ? '' : `<option value="" selected>${esc(entry.heard ?? '?')}</option>`;
  return blank + list.map((item) => `<option value="${item.id}" ${item.id === entry.itemId ? 'selected' : ''}>${esc(nameOf(item.name))}</option>`).join('');
}

function entryRow(entry, index) {
  const menuItem = BOOT.menu.find((m) => m.id === entry.itemId);
  const ingredient = BOOT.ingredients.find((i) => i.id === entry.itemId);
  const specs = entry.kind === 'sale' && menuItem && menuItem.specs.length > 1
    ? `<select data-f="specId">${menuItem.specs.map((s) => `<option value="${s.id}" ${s.id === entry.specId ? 'selected' : ''}>${esc(nameOf(s.name))}</option>`).join('')}</select>`
    : '<input disabled value="—">';
  const units = entry.kind === 'purchase' && ingredient
    ? `<select data-f="unit">${[...new Set([entry.unit, ...ingredient.units].filter(Boolean))].map((u) => `<option ${u === entry.unit ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select>`
    : `<input disabled value="${esc(entry.unit ?? '')}">`;
  const amount = entry.kind === 'sale'
    ? `<div class="amount num" ${tip(t('amountSaleTip', { p: yuanText(entry.unitPrice ?? 0), q: entry.qty, u: entry.unit, a: yuanText(entry.amount) }))}>${money(entry.amount)}</div>`
    : `<input data-f="amount" type="number" inputmode="decimal" min="0" step="0.1" value="${entry.amount ? entry.amount / 100 : ''}">`;
  const checks = entry.checks.map((c) => `<p class="check ${c.level}">${esc(I18N.pick(c))}</p>`).join('');
  const disagree = entry.agree === false ? `<span class="pill warn" ${tip(t('agreeTip'))}>${esc(t('rowDisagree'))}</span>` : '';
  return `<div class="entry" data-row="${index}">
    <div class="row between"><b class="kind-${entry.kind}">${esc(kindName(entry.kind))} · ${esc(nameOf(entry.name))}${entry.specName ? ` · ${esc(nameOf(entry.specName))}` : ''}</b>${disagree}<button class="link danger" data-remove="${index}" aria-label="${esc(t('removeRow'))}">×</button></div>
    <div class="entry-grid">
      <label><span>${esc(t('kind'))}</span><select data-f="kind"><option value="sale" ${entry.kind === 'sale' ? 'selected' : ''}>${esc(t('kindSale'))}</option><option value="purchase" ${entry.kind === 'purchase' ? 'selected' : ''}>${esc(t('kindPurchase'))}</option></select></label>
      <label class="wide"><span>${esc(t('item'))}</span><select data-f="itemId">${itemOptions(entry)}</select></label>
      <label><span>${esc(t('size'))}</span>${specs}</label>
      <label><span>${esc(t('qty'))}</span><input data-f="qty" type="number" inputmode="decimal" min="0" step="any" value="${entry.qty || ''}"></label>
      <label><span>${esc(t('unit'))}</span>${units}</label>
      <label><span>${esc(t('amount'))}</span>${amount}</label>
    </div>${checks}</div>`;
}

function renderConfirm() {
  const card = $('confirmCard');
  const parsed = state.parsed;
  if (!parsed) { card.hidden = true; return; }
  card.hidden = false;
  const disagreements = parsed.entries.filter((e) => e.agree === false).length;
  const agreement = parsed.method !== 'llm' ? `<span class="pill">${esc(t('rulesOnly'))}</span>`
    : disagreements ? `<span class="pill warn" ${tip(t('agreeTip'))}>${esc(t('agreeSome', { n: disagreements }))}</span>`
      : `<span class="pill ok" ${tip(t('agreeTip'))}>✓ ${esc(t('agreeAll'))}</span>`;
  const timing = parsed.sttMs !== null ? t('timing', { a: (parsed.sttMs / 1000).toFixed(1), b: (parsed.ms / 1000).toFixed(1) }) : t('timingText', { b: (parsed.ms / 1000).toFixed(1) });
  const ok = parsed.entries.length > 0 && parsed.entries.every((e) => e.ok);
  const timingLabel = parsed.cached ? `${timing} ${t('cachedNote')}` : timing;
  card.innerHTML = `<div class="row between"><h2>${esc(t('confirmTitle'))}</h2><span class="small">${esc(timingLabel)}</span></div>
    <p class="heard"><span class="small">${esc(t(parsed.source === 'voice' ? 'heardVoice' : 'heardText'))}：</span><b>${esc(parsed.text)}</b>${parsed.raw ? `<br><span class="small" ${tip(t('rawHeardTip'))}>${esc(t('rawHeard'))}：${esc(parsed.raw)}</span>` : ''}</p>
    <div>${agreement}</div>
    ${parsed.entries.map(entryRow).join('')}
    <div class="row between"><button class="link" id="addRow">+ ${esc(t('addRow'))}</button>
      <div class="row"><button id="discardBtn">${esc(t('discard'))}</button><button class="primary" id="saveBtn" ${ok ? '' : 'disabled'}>${esc(t('saveBtn', { n: parsed.entries.length }))}</button></div></div>
    ${parsed.entries.length ? '' : `<p class="small">${esc(t('noEntries'))}</p>`}
    ${ok || !parsed.entries.length ? '' : `<p class="small">${esc(t('fixFirst'))}</p>`}`;
}

function readRows() {
  return [...document.querySelectorAll('#confirmCard [data-row]')].map((row) => {
    const value = (f) => row.querySelector(`[data-f=${f}]`)?.value;
    const entry = state.parsed.entries[Number(row.dataset.row)];
    const kind = value('kind');
    const amountInput = value('amount');
    return {
      kind,
      itemId: value('itemId') || entry.itemId || '',
      specId: value('specId') ?? entry.specId,
      qty: Number(value('qty')),
      unit: kind === entry.kind ? value('unit') ?? entry.unit : null,
      amount: amountInput !== undefined && amountInput !== '' ? Math.round(Number(amountInput) * 100) : null,
      heard: entry.heard,
    };
  });
}

let latestRecheck = 0;
async function recheck(entries) {
  const ticket = ++latestRecheck;
  try {
    const { entries: checked } = await api('/api/entries/check', { body: { entries } });
    if (ticket !== latestRecheck || !state.parsed) return;
    state.parsed.entries = checked.map((e, i) => ({ ...e, agree: entries[i]?.keepAgree ?? null }));
  } catch (error) {
    if (ticket !== latestRecheck) return;
    toast(error.message);
  }
  renderConfirm();
}

async function saveParsed() {
  const button = $('saveBtn');
  button.disabled = true;
  try {
    const { saved } = await api('/api/entries/add', { body: { entries: readRows(), said: state.parsed.text, source: state.parsed.source, day: state.me.today } });
    toast(t('saved', { n: saved.length }));
    state.parsed = null;
    $('textInput').value = '';
    renderConfirm();
    renderToday();
  } catch (error) {
    toast(error.message, 4000);
    button.disabled = false;
  }
}

async function renderToday() {
  const card = $('todayCard');
  if (!card.innerHTML) card.innerHTML = loadingHtml();
  try {
    const report = await api(`/api/report/day?day=${state.me.today}`);
    const list = report.entries.slice().reverse().map((e) => `<div class="list-item">
      <div class="grow"><div><b class="kind-${e.kind}">${esc(kindName(e.kind))}</b> ${esc(nameOf(e.name))}${e.specName ? ` · ${esc(nameOf(e.specName))}` : ''} · <span class="num">${e.qty}${esc(e.unit)}</span> · <b class="num">${money(e.amount)}</b></div>
      <div class="said" title="${esc(e.said)}">${esc(sourceName(e.source))}：${esc(e.said || '—')}</div></div>
      <button class="link danger" data-del="${e.id}">${esc(state.deleteArmed === e.id ? t('confirmDelete') : t('deleteEntry'))}</button></div>`).join('');
    card.innerHTML = `<div class="row between"><h2>${esc(t('todayTitle'))}</h2><span class="small">${esc(dayLabel(report.day))}</span></div>
      ${miniTiles(report.totals)}
      ${report.entries.length ? `<div>${list}</div>` : `<p class="empty">${esc(t('todayEmpty'))}</p>`}`;
  } catch (error) {
    card.innerHTML = errorHtml(error);
  }
}

function miniTiles(totals) {
  return `<div class="tiles" style="grid-template-columns:repeat(3,minmax(0,1fr))">
    ${tile(money(totals.revenue), t('revenue'), t('revenueTip'))}${tile(money(totals.cost), t('cost'), t('costTip'))}${tile(money(totals.net), t('net'), t('netTip'))}</div>`;
}

const tile = (value, label, help) => `<div class="tile" ${tip(help)}><div class="v num">${esc(value)}</div><div class="k">${esc(label)}</div></div>`;

function pct(value) {
  if (value === null || value === undefined) return '';
  return `${value > 0 ? '+' : ''}${value}%`;
}

function weatherPill(w) {
  if (!w) return '';
  return `<span class="pill" ${tip(t('weatherTip'))}>${esc(t('weatherPill', { w: weatherName(w.weather), c: w.tempC }))}</span>`;
}

function itemTable(lines, withUnitPrice) {
  return `<div class="scroll-x"><table><thead><tr><th>${esc(t('item'))}</th><th class="n">${esc(t('qty'))}</th>${withUnitPrice ? `<th class="n">${esc(t('unitPrice'))}</th>` : ''}<th class="n">${esc(t('amount'))}</th></tr></thead><tbody>
    ${lines.map((l) => `<tr><td>${esc(nameOf(l.name))}${l.specName ? ` · ${esc(nameOf(l.specName))}` : ''}</td><td class="n">${l.qty}${esc(l.unit)}</td>${withUnitPrice ? `<td class="n">${l.qty ? money(Math.round(l.amount / l.qty)) : ''}</td>` : ''}<td class="n">${money(l.amount)}</td></tr>`).join('')}
  </tbody></table></div>`;
}

async function renderDay() {
  const panel = document.querySelector('[data-panel=day]');
  panel.innerHTML = loadingHtml();
  try {
    const r = await api(`/api/report/day?day=${state.day}`);
    const weekdayWord = weekdayName(r.weekday);
    const compare = r.compare.revenuePct === null
      ? `<span class="small">${esc(t('vsNone', { w: weekdayWord }))}</span>`
      : `<span class="pill ${r.compare.revenuePct >= 0 ? 'ok' : 'warn'}" ${tip(t('vsTip', { d: dayLabel(r.compare.day), r: money(r.compare.revenue) }))}>${esc(t('vsLastWeek', { w: weekdayWord, p: pct(r.compare.revenuePct) }))}</span>`;
    const raw = r.entries.map((e) => `<div class="list-item"><div class="grow"><div><b class="kind-${e.kind}">${esc(kindName(e.kind))}</b> ${esc(nameOf(e.name))}${e.specName ? ` · ${esc(nameOf(e.specName))}` : ''} · <span class="num">${e.qty}${esc(e.unit)}</span> · <b class="num">${money(e.amount)}</b></div><div class="said">${esc(sourceName(e.source))}：${esc(e.said || '—')}</div></div></div>`).join('');
    panel.innerHTML = `<div class="datebar"><button class="navbtn" data-day-step="-1" aria-label="${esc(t('prevDay'))}">‹</button><h2>${esc(t('dayTitle', { d: dayLabel(r.day) }))}</h2><button class="navbtn" data-day-step="1" aria-label="${esc(t('nextDay'))}" ${r.day >= state.me.today ? 'disabled' : ''}>›</button>${weatherPill(r.weather)}<span class="grow"></span><button id="exportDay" ${tip(t('exportTip'))}>${esc(t('exportDay'))}</button></div>
      <div class="stack">
        <div class="tiles">${tile(money(r.totals.revenue), t('revenue'), t('revenueTip'))}${tile(money(r.totals.cost), t('cost'), t('costTip'))}${tile(money(r.totals.net), t('net'), t('netTip'))}${tile(String(r.totals.noodles), t('noodles'), t('noodlesTip'))}</div>
        <div>${compare}</div>
        <div class="cols-even">
          <div class="card stack-s"><h3>${esc(t('salesTable'))}</h3>${r.sales.length ? itemTable(r.sales, true) : `<p class="empty">${esc(t('noSales'))}</p>`}</div>
          <div class="card stack-s"><h3>${esc(t('purchaseTable'))}</h3>${r.purchases.length ? itemTable(r.purchases, true) : `<p class="empty">${esc(t('noPurchases'))}</p>`}</div>
        </div>
        <details class="card"><summary>${esc(t('rawTitle', { n: r.entries.length }))}</summary>${raw}</details>
      </div>`;
  } catch (error) {
    panel.innerHTML = errorHtml(error);
  }
}

function revenueChart(perDay) {
  const width = 700;
  const height = 220;
  const top = 28;
  const bottom = 40;
  const max = Math.max(1, ...perDay.map((d) => d.revenue));
  const slot = width / perDay.length;
  const bars = perDay.map((d, i) => {
    const h = Math.round((d.revenue / max) * (height - top - bottom));
    const x = Math.round(i * slot + slot * 0.2);
    const w = Math.round(slot * 0.6);
    const y = height - bottom - h;
    return `<g><rect x="${x}" y="${y}" width="${w}" height="${Math.max(h, 1)}" rx="6" fill="${d.revenue ? '#e4572e' : '#ece6dd'}"><title>${esc(dayLabel(d.day))} ${money(d.revenue)}</title></rect>
      ${d.revenue ? `<text class="val" x="${x + w / 2}" y="${y - 8}" text-anchor="middle">${esc(yuanText(Math.round(d.revenue / 100) * 100))}</text>` : ''}
      <text x="${x + w / 2}" y="${height - 20}" text-anchor="middle">${esc(weekdayName(d.weekday))}</text>
      <text x="${x + w / 2}" y="${height - 4}" text-anchor="middle">${esc(d.weather ? weatherName(d.weather.weather) : '')}</text></g>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(t('chartTitle'))}">${bars}</svg>`;
}

function independentWeekTotals(entries) {
  let revenue = 0;
  let cost = 0;
  for (const entry of entries) {
    if (entry.kind === 'sale') revenue += entry.qty * entry.unitPrice;
    else cost += entry.amount;
  }
  return { revenue: Math.round(revenue), cost: Math.round(cost) };
}

async function renderWeek() {
  const panel = document.querySelector('[data-panel=week]');
  panel.innerHTML = loadingHtml();
  try {
    const r = await api(`/api/report/week?day=${state.weekDay}`);
    const ledger = await api(`/api/ledger?day=${r.start}&to=${r.end}`);
    const check = independentWeekTotals(ledger.entries);
    const matches = check.revenue === r.totals.revenue && check.cost === r.totals.cost;
    const compare = r.compare.avgRevenuePct === null ? '' : `<span class="pill ${r.compare.avgRevenuePct >= 0 ? 'ok' : 'warn'}" ${tip(t('vsWeekTip', { n: r.compare.days, r: money(r.compare.revenue) }))}>${esc(t('vsWeek', { p: pct(r.compare.avgRevenuePct) }))}</span>`;
    const verify = `<span class="pill ${matches ? 'ok' : 'warn'}" id="weekVerify" ${tip(t('verifyTip', { n: ledger.entries.length }))}>${matches ? '✓ ' : '✗ '}${esc(t(matches ? 'verifyOk' : 'verifyBad'))} · ${money(check.revenue)} / ${money(check.cost)}</span>`;
    const dayRows = r.perDay.map((d) => `<tr class="${d.entryCount ? '' : 'muted'}"><td><button class="link" data-goto-day="${d.day}">${esc(dayLabel(d.day))}</button></td><td>${esc(d.weather ? `${weatherName(d.weather.weather)} ${d.weather.tempC}°C` : '—')}</td><td class="n">${money(d.revenue)}</td><td class="n">${money(d.cost)}</td><td class="n">${money(d.net)}</td><td class="n">${d.noodles}</td></tr>`).join('');
    const top = state.showAllWeekItems ? r.sales : r.sales.slice(0, 8);
    panel.innerHTML = `<div class="datebar"><button class="navbtn" data-week-step="-7" aria-label="${esc(t('prevWeek'))}">‹</button><h2>${esc(t('weekTitle', { a: dayLabel(r.start), b: dayLabel(r.end) }))}</h2><button class="navbtn" data-week-step="7" aria-label="${esc(t('nextWeek'))}" ${r.end >= state.me.today ? 'disabled' : ''}>›</button><span class="grow"></span><button id="exportWeek" ${tip(t('exportTip'))}>${esc(t('exportWeek'))}</button></div>
      <div class="stack">
        <div class="tiles">${tile(money(r.totals.revenue), t('weekRevenue'), t('weekRevenueTip'))}${tile(money(r.totals.cost), t('weekCost'), t('weekCostTip'))}${tile(money(r.totals.net), t('weekNet'), t('weekNetTip'))}${tile(money(r.totals.avgRevenue), t('avgRevenue'), t('avgTip', { n: r.totals.daysWithData }))}</div>
        <div class="row">${verify}${compare}</div>
        <div class="card stack-s"><h3>${esc(t('chartTitle'))}</h3>${revenueChart(r.perDay)}</div>
        <div class="card stack-s"><h3>${esc(t('perDay'))}</h3><div class="scroll-x"><table><thead><tr><th>${esc(t('date'))}</th><th>${esc(t('weather'))}</th><th class="n">${esc(t('revenue'))}</th><th class="n">${esc(t('cost'))}</th><th class="n">${esc(t('net'))}</th><th class="n">${esc(t('noodles'))}</th></tr></thead><tbody>${dayRows}</tbody></table></div></div>
        <div class="cols-even">
          <div class="card stack-s"><div class="row between"><h3>${esc(t('topItems'))}</h3>${r.sales.length > 8 ? `<button class="link" id="weekAll">${esc(t('showAll'))}</button>` : ''}</div>${itemTable(top, false)}</div>
          <div class="card stack-s"><h3>${esc(t('purchaseTable'))}</h3>${r.purchases.length ? itemTable(r.purchases, true) : `<p class="empty">${esc(t('noPurchases'))}</p>`}</div>
        </div>
      </div>`;
  } catch (error) {
    panel.innerHTML = errorHtml(error);
  }
}

function prepQuery() {
  const p = state.prep;
  const query = new URLSearchParams({ weeks: String(p.weeks) });
  if (p.weather) query.set('weather', p.weather);
  if (p.temp !== '') query.set('temp', String(p.temp));
  if (p.buffer !== null) query.set('buffer', String(p.buffer));
  return query.toString();
}

function prepCard(item, weekdayWord) {
  const f = item.factors;
  const product = Math.round(item.base * f.weather * f.trend * f.temp * f.buffer * 100) / 100;
  const rows = item.baseDays.map((d) => `<tr><td>${esc(dayLabel(d.day))}</td><td class="n">${d.value} ${esc(nameOf(item.unit))}</td></tr>`).join('');
  const raw = item.rawAmount ? `<p class="small" ${tip(t('rawTip'))}>${esc(t('about', { n: item.rawAmount, u: nameOf(item.rawUnit) }))}</p>` : '';
  return `<div class="prep" data-prep="${item.id}">
    <div class="row between"><h3>${esc(nameOf(item.name))}</h3><span class="small">${esc(t('suggest'))}</span></div>
    <div class="big">${item.suggestion} <span style="font-size:16px">${esc(nameOf(item.unit))}</span></div>${raw}
    <p class="reason">${esc(I18N.pick(item.reason))}</p>
    <details><summary>${esc(t('howCard'))}</summary>
      <table><thead><tr><th>${esc(t('baseDays', { n: item.baseDays.length, w: weekdayWord }))}</th><th class="n">${esc(t('qty'))}</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="small" style="margin-top:8px">${esc(t('formula', { b: item.base, w: f.weather, t: f.trend, x: f.temp !== 1 ? ` × ${f.temp}` : '', f: f.buffer, r: product, s: item.suggestion }))}</p>
    </details></div>`;
}

async function renderPrep() {
  const panel = document.querySelector('[data-panel=prep]');
  if (!panel.querySelector('.prep-grid')) panel.innerHTML = loadingHtml();
  try {
    const r = await api(`/api/prep?${prepQuery()}`);
    const weekdayWord = weekdayName(r.weekday);
    const wf = r.weatherFactor;
    const weatherText = wf.source === 'measured' ? t('fWeatherMeasured', { n: wf.days, w: I18N.pick(r.weather), v: wf.value }) : t('fWeatherAssumed', { w: I18N.pick(r.weather), v: wf.value });
    const trendText = r.trend.enoughData ? t('fTrendText', { a: r.trend.recentAvg, b: r.trend.earlierAvg, v: r.trend.value }) : t('fTrendNone');
    const items = state.prep.showAll ? r.items : r.items.filter((i) => i.main);
    const chips = BOOT.weather.map((w) => `<button class="chip ${w.id === r.weather.id ? 'on' : ''}" data-weather="${w.id}">${esc(I18N.pick(w))}</button>`).join('');
    panel.innerHTML = `<div class="stack">
      <div><h2>${esc(t('prepTitle', { d: dayLabel(r.targetDay) }))}</h2><p class="muted" style="margin-top:8px">${esc(t('prepLead'))}</p></div>
      <div class="card stack-s"><label class="field"><span>${esc(t('weatherChoice'))}</span></label>
        <div class="row"><div class="chips" id="weatherChips">${chips}</div><label class="row small" style="gap:8px">${esc(t('tempLabel'))}<input id="tempInput" type="number" inputmode="numeric" style="width:88px" value="${r.weather.tempC}"></label></div>
        <p class="help">${esc(t('weatherChoiceHelp'))}</p></div>
      ${r.items.length ? `<div class="prep-grid">${items.map((i) => prepCard(i, weekdayWord)).join('')}</div>` : `<p class="empty card">${esc(t('prepEmpty'))}</p>`}
      <details class="card" id="factorBox"><summary>${esc(t('factorsTitle'))}</summary>
        <div class="factor"><span>${esc(t('fBase'))}</span><b>—</b><span>${esc(t('fBaseText', { n: r.weeks, w: weekdayWord }))}</span></div>
        <div class="factor"><span>${esc(t('fWeather'))}</span><b>${wf.value}</b><span>${esc(weatherText)}</span></div>
        <div class="factor"><span>${esc(t('fTrend'))}</span><b>${r.trend.value}</b><span>${esc(trendText)}</span></div>
        <div class="factor"><span>${esc(t('fTemp'))}</span><b>${r.weather.tempC}°C</b><span>${esc(t('fTempText'))}</span></div>
        <div class="factor"><span>${esc(t('fBuffer'))}</span><b>${Math.round(100 + r.bufferPct) / 100}</b><span>${esc(t('fBufferText', { p: r.bufferPct }))}</span></div>
        <p class="small" style="margin-top:8px">${esc(t('prepNote'))}</p>
      </details>
      <details class="card" id="prepMore"><summary>${esc(t('moreOptions'))}</summary><div class="stack" style="margin-top:8px">
        <label class="field"><span id="bufferLabel">${esc(t('bufferLabel', { p: r.bufferPct }))}</span><input id="bufferInput" type="range" min="0" max="30" step="5" value="${r.bufferPct}"></label>
        <label class="field"><span>${esc(t('weeksLabel'))}</span><select id="weeksInput">${[2, 3, 4, 6, 8].map((n) => `<option ${n === r.weeks ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="row"><input id="showAllInput" type="checkbox" style="width:24px;min-height:24px" ${state.prep.showAll ? 'checked' : ''}><span>${esc(t('showAllItems', { n: r.items.length }))}</span></label>
      </div></details></div>`;
    if (state.prepMoreOpen) $('prepMore').open = true;
    if (state.factorOpen) $('factorBox').open = true;
  } catch (error) {
    panel.innerHTML = errorHtml(error);
  }
}

function openAccount() {
  openSheet(t('accountTitle'), loadingHtml(), async (body) => {
    try {
      const info = await api('/api/privacy');
      const demo = info.owner.demo;
      body.innerHTML = `<div class="stack">
        <p><span class="small">${esc(t('acOwner'))}</span><br><b>${esc(info.owner.name)}</b></p>
        <div class="stack-s"><h3>${esc(t('acWhere'))}</h3><p class="small">${esc(t('acWhereText', { p: info.storage.path, b: info.storage.bytes }))}</p><p class="mono heard">${esc(info.storage.head)}…</p></div>
        <div class="stack-s"><h3>${esc(t('acRules'))}</h3>${['acRule1', 'acRule2', 'acRule3', 'acRule4'].map((k) => `<p class="small">✓ ${esc(t(k))}</p>`).join('')}</div>
        <div class="stack-s">
          <button class="block" id="exportJson">${esc(t('exportJson'))}</button>
          ${demo ? `<button class="block" id="resetDemo">${esc(t('resetDemo'))}</button>` : `<button class="block danger" id="deleteAccount">${esc(t('deleteAccount'))}</button>`}
          <button class="block" id="logout">${esc(t('logout'))}</button>
        </div></div>`;
      body.querySelector('#exportJson').addEventListener('click', () => download('/api/export.json', 'ledger.json').catch((e) => toast(e.message)));
      body.querySelector('#logout').addEventListener('click', () => { AUTH.clear(); closeSheet(); state.me = null; state.parsed = null; showLogin(); });
      body.querySelector('#resetDemo')?.addEventListener('click', async () => { await api('/api/demo/reset', { body: {} }); toast(t('resetDone')); closeSheet(); selectTab(state.tab); });
      body.querySelector('#deleteAccount')?.addEventListener('click', async (e) => {
        if (!e.currentTarget.dataset.armed) { e.currentTarget.dataset.armed = '1'; e.currentTarget.textContent = t('deleteSure'); return; }
        await api('/api/account/delete', { body: {} });
        AUTH.clear(); closeSheet(); toast(t('accountDeleted')); showLogin();
      });
    } catch (error) {
      body.innerHTML = errorHtml(error);
    }
  });
}

function wireEvents() {
  $('demoLogin').addEventListener('click', () => enter('/api/login', { name: BOOT.demoName, pin: BOOT.demoPin }));
  $('signupBtn').addEventListener('click', () => enter('/api/signup', { name: $('nameInput').value, pin: $('pinInput').value }));
  $('loginBtn').addEventListener('click', () => enter('/api/login', { name: $('nameInput').value, pin: $('pinInput').value }));
  $('accountBtn').addEventListener('click', openAccount);
  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => selectTab(b.dataset.tab)));
  $('micBtn').addEventListener('click', () => (state.recorder ? state.recorder.stop() : startRecording()));
  $('parseBtn').addEventListener('click', () => {
    const text = $('textInput').value.trim();
    if (text) parseText(text, 'text');
    else $('textInput').focus();
  });
  document.addEventListener('click', (e) => {
    const target = e.target.closest('button, a');
    if (!target) return;
    if (target.dataset.sample) playSample(target.dataset.sample);
    else if (target.dataset.remove !== undefined) {
      state.parsed.entries.splice(Number(target.dataset.remove), 1);
      if (!state.parsed.entries.length) state.parsed = null;
      renderConfirm();
    } else if (target.id === 'addRow') {
      recheck([...readRows(), { kind: 'sale', itemId: 'yuzi-zhajiang', specId: 's', qty: 1 }]);
    } else if (target.id === 'discardBtn') { state.parsed = null; renderConfirm(); }
    else if (target.id === 'saveBtn') saveParsed();
    else if (target.dataset.del) {
      if (state.deleteArmed !== target.dataset.del) { state.deleteArmed = target.dataset.del; renderToday(); return; }
      api('/api/entries/delete', { body: { id: target.dataset.del } }).then(() => { toast(t('deleted')); state.deleteArmed = null; renderToday(); }).catch((err) => toast(err.message));
    } else if (target.dataset.dayStep) { state.day = addDays(state.day, Number(target.dataset.dayStep)); renderDay(); }
    else if (target.dataset.weekStep) { state.weekDay = addDays(state.weekDay, Number(target.dataset.weekStep)); renderWeek(); }
    else if (target.dataset.gotoDay) { state.day = target.dataset.gotoDay; selectTab('day'); }
    else if (target.id === 'weekAll') { state.showAllWeekItems = true; renderWeek(); }
    else if (target.id === 'exportDay' || target.id === 'exportWeek') {
      const week = target.id === 'exportWeek';
      toast(t('exporting'));
      download(`/api/export.xlsx?view=${week ? 'week' : 'day'}&day=${week ? state.weekDay : state.day}&lang=${I18N.lang}`, 'report.xlsx').catch((err) => toast(err.message));
    } else if (target.dataset.weather) { state.prep.weather = target.dataset.weather; state.prep.temp = ''; renderPrep(); }
  });
  document.addEventListener('change', (e) => {
    if (e.target.closest('#confirmCard [data-row]')) recheck(readRows().map((row, i) => ({ ...row, keepAgree: null, index: i })));
    else if (e.target.id === 'tempInput') { state.prep.temp = e.target.value; renderPrep(); }
    else if (e.target.id === 'weeksInput') { state.prep.weeks = Number(e.target.value); renderPrep(); }
    else if (e.target.id === 'showAllInput') { state.prep.showAll = e.target.checked; renderPrep(); }
    else if (e.target.id === 'bufferInput') {
      state.prep.buffer = Number(e.target.value);
      api('/api/settings', { body: { bufferPct: state.prep.buffer } }).catch(() => null);
      renderPrep();
    }
  });
  document.addEventListener('input', (e) => { if (e.target.id === 'bufferInput') $('bufferLabel').textContent = t('bufferLabel', { p: e.target.value }); });
  document.addEventListener('toggle', (e) => {
    if (e.target.id === 'prepMore') state.prepMoreOpen = e.target.open;
    if (e.target.id === 'factorBox') state.factorOpen = e.target.open;
  }, true);
  document.addEventListener('langchange', () => {
    if (state.me) { $('accountBtn').textContent = state.me.owner.name; selectTab(state.tab); } else showLogin();
  });
}

I18N.init();
wireEvents();
if (AUTH.token()) loadMe(); else showLogin();
