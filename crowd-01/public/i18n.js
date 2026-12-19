// EN / 中文 switch. The pages are written in Chinese; in English mode every rendered text node, tooltip and label is
// translated by phrase (longest phrase first, numbers pass through). Switching never reloads, so the analysed picture,
// thresholds and alerts stay. The choice lasts for the browser-tab session.
const DICT = [
  // ---- header, banners, navigation
  ['大客流风险识别与预警', 'Crowd Risk Detection & Warning'], ['异常聚集识别', 'Abnormal Gathering Detection'], ['江岸区公安分局', 'Jiang\'an District Public Security Bureau'],
  ['#01 大客流预警', '#01 Crowd warning'], ['#05 异常聚集', '#05 Gatherings'], ['提示记录（管理）', 'Alert log (admin)'], ['说明与演示脚本', 'Guide & demo script'],
  ['评审演示（按验收标准）', 'Judge demo (by rubric)'], ['提示记录', 'Alert log'], ['导出 CSV', 'Export CSV'], ['上传图片', 'Upload images'],
  ['可多选＝连续画面；也可以点下面的公开数据集图片（数字＝人工标注人数）', 'Select several = a sequence; or click a public-dataset image below (number = hand-labelled count)'], ['新手教程', 'Tutorial'], ['打印本页', 'Print this page'],
  ['仅作提示：', 'Prompts only: '],
  ['不做人脸识别、不做身份比对、不输出任何人的身份信息；所有结果只是“提示”，进入人工复核，系统不自动定性、不自动处置；全部本机离线运行，运行时不调用任何云端接口。', 'no face recognition, no identity matching, no identity output; every result is only a prompt for human review, never an automatic verdict or action; fully offline, no cloud calls at runtime.'],
  ['说明与演示脚本', 'Guide & demo script'], ['#01 大客流预警 · #05 异常聚集', '#01 Crowd warning · #05 Gatherings'], ['#01 大客流 · #05 异常聚集', '#01 Crowd · #05 Gatherings'], ['提示记录（管理）', 'Alert log (admin)'], ['红线承诺：', 'Red lines: '],
  ['结果只是“提示”，须人工复核；系统不自动定性、不自动处置。只数人数，不做人脸识别、不做身份比对。全部在本机离线运行。', 'every result is only a prompt for human review; the system never makes a verdict or takes action. It only counts people — no face recognition, no identity matching. Runs fully offline on this machine.'],
  ['结果只是“提示”，须人工复核；系统不自动定性、不自动处置。只数人数和看人群是否静止，不做人脸识别、不做身份比对。全部在本机离线运行。', 'every result is only a prompt for human review; the system never makes a verdict or takes action. It only counts people and checks whether a crowd stands still — no face recognition, no identity matching. Runs fully offline on this machine.'],
  ['这里只列出系统发出的提示；确认、误报、已处置由值班民警在', 'This lists the prompts the system sent; confirming, marking false alarms and handling are done by duty officers on the'],
  ['复核处理，本系统不自动处置。', 'for review; this system never acts on its own.'],
  // ---- #01 first screen
  ['上传图片（可多选＝连续画面）', 'Upload images (select several = a sequence)'], ['用示例连续画面生成预测', 'Forecast from the sample sequence'], ['用示例连续画面', 'Use sample sequence'],
  ['也可以点下面的公开数据集图片（数字＝人工标注人数）', 'or click a public-dataset image below (number = hand-labelled count)'],
  ['结果画面', 'Result'], ['先上传图片，或点上面的示例图片', 'Upload an image, or click a sample above'], ['正在分析…', 'Analysing…'],
  ['连续画面', 'Sequence'], ['隐藏热力图', 'Hide heatmap'], ['显示热力图', 'Show heatmap'], ['隐藏人框', 'Hide person boxes'], ['显示人框', 'Show person boxes'], ['查看大图', 'View large'],
  ['颜色＝预警等级（按你设的阈值，按局部拥挤程度算）', 'Colour = alert level (your thresholds, by local crowding)'],
  ['完成这个区域', 'Finish this zone'], ['取消画图', 'Cancel drawing'], ['重试', 'Retry'],
  ['全画面人数', 'People in view'], ['处理耗时', 'Processing time'], ['10 分钟后预计', 'In 10 minutes'], ['出入口 进 / 出', 'Entrance in / out'],
  ['要求 ≤1 秒', 'required ≤1 s'], ['需连续 3 张以上', 'needs 3+ frames'], ['在“区域与出入口”里画线', 'draw a line under “Zones & entrance”'],
  ['预警设置', 'Alert settings'], ['改了立即重新判定，画面颜色同步变', 'changes apply at once; picture colours follow'], ['按什么分级：', 'Grade by: '],
  ['按人数', 'People count'], ['按密度（人/㎡）', 'Density (people/m²)'], ['恢复默认阈值', 'Reset thresholds'], ['恢复默认规则', 'Reset rules'], ['恢复默认设置', 'Reset settings'], ['恢复默认', 'Reset'],
  ['某区域达到“≥ 阈值”就触发该级。默认 1/2/3/4 人/㎡ 是假设值：参考人群安全常用的密度分级（Fruin 服务水平）——约 2 人/㎡ 行走开始受限，4 人/㎡ 以上难以自由移动，5 人/㎡ 以上有挤压风险。请按现场核定标准改。', 'A zone reaching “≥ threshold” triggers that level. Defaults 1/2/3/4 people/m² are assumptions based on common crowd-safety density bands (Fruin levels of service): about 2/m² walking becomes restricted, above 4/m² people can hardly move, above 5/m² there is a crush risk. Set them to your site\'s approved limits.'],
  ['某区域人数 ≥ 阈值就触发该级。默认 50/100/200/300 人是假设值，请按该区域核定承载量改。', 'A zone with people ≥ threshold triggers that level. Defaults 50/100/200/300 are assumptions; set them from the zone\'s approved capacity.'],
  ['趋势预测', 'Trend & forecast'], ['区域与出入口', 'Zones & entrance'], ['更多选项', 'More options'],
  ['＋ 在画面上画一个区域', '+ Draw a zone on the picture'], ['画出入口线', 'Draw entrance line'], ['清除出入口线', 'Clear entrance line'], ['示例：院门出入口', 'Sample: courtyard gate'],
  ['人数＝区域内密度图之和（人少时用检测框脚点）。面积请填现场实测值；示例的面积是按画面估算的假设值。', 'People = sum of the density map inside the zone (foot points of boxes when sparse). Enter the measured area; sample areas are estimates from the picture.'],
  ['画面颜色改成“原始密度”（不按阈值，只看哪里最挤）', 'Colour the picture by raw density (ignore thresholds, just where it is most crowded)'],
  ['场景模型', 'Scene model'], ['自动选择（推荐）', 'Automatic (recommended)'], ['街道/中等密度', 'Street / medium density'], ['超密集人群', 'Very dense crowd'],
  ['处理尺寸', 'Processing size'], ['768 像素（默认，约 0.5 秒）', '768 px (default, about 0.5 s)'], ['1024 像素（远处小人多时）', '1024 px (many small far people)'],
  ['连续画面每张间隔', 'Seconds between frames'], ['摄像头', 'Camera'], ['提示同时推送到', 'Also send prompts to the'], ['统一预警看板', 'Unified Alert Board'],
  ['预计 10 分钟后升级时也发提示', 'Also prompt when the 10-minute forecast escalates'], ['清空本次画面和提示', 'Clear pictures and prompts'],
  ['模型：DM-Count 人群密度（MIT）＋ YOLO11n 行人检测（AGPL-3.0），ONNX Runtime 本机推理，不联网。示例图片：ShanghaiTech 公开数据集；连续画面为 AI 生成（xAI Grok Imagine，仅构建时生成）。详见', 'Models: DM-Count crowd density (MIT) + YOLO11n person detection (AGPL-3.0), ONNX Runtime on this machine, no network. Sample images: ShanghaiTech public dataset; sequences are AI-generated (xAI Grok Imagine, at build time only). See the'],
  ['共用 #01 的本机人数模型（DM-Count + YOLO11n，ONNX Runtime）。示例连续画面为 AI 生成（xAI Grok Imagine，仅构建时生成，非真实监控）。详见', 'Shares #01\'s local people-counting models (DM-Count + YOLO11n, ONNX Runtime). Sample sequences are AI-generated (xAI Grok Imagine, build time only, not real surveillance). See the'],
  // ---- statuses, levels
  ['蓝色预警', 'Blue alert'], ['黄色预警', 'Yellow alert'], ['橙色预警', 'Orange alert'], ['红色预警', 'Red alert'],
  ['正常（低于蓝色阈值）', 'normal (below blue threshold)'], ['各区域都低于蓝色阈值（共', 'All zones below the blue threshold ('], ['个区域）。', ' zones).'],
  ['已生成提示，请人工复核。', 'A prompt was created for human review.'], ['达到', 'reached '], ['阈值。', ' threshold.'],
  ['蓝色', 'Blue'], ['黄色', 'Yellow'], ['橙色', 'Orange'], ['红色', 'Red'], ['正常', 'Normal'], ['预警', ' alert'],
  ['人工标注', 'label'], ['误差', 'error'], ['密度图求和', 'density-map sum'], ['人少：逐人检测计数', 'sparse: counted by detection'],
  ['服务器繁忙', 'server busy'], ['模型', 'model'], ['每分钟', 'per min'], ['已分析', 'analysed'], ['前', 'first '], ['张累计', ' frames total'],
  ['需要连续两张以上', 'needs 2+ frames'], ['等待图片', 'Waiting for an image'], ['等待连续画面', 'Waiting for a sequence'],
  // ---- tooltips
  ['人少（密度图之和', 'Sparse (density sum'], ['），改用 YOLO11n 行人检测：检测到', '), so YOLO11n person detection is used: found'], ['个人框（置信度 ≥0.3）。', 'person boxes (confidence ≥0.3).'],
  ['超密集人群模型（ShanghaiTech A 权重）', 'dense-crowd model (ShanghaiTech A weights)'], ['街道模型（ShanghaiTech B 权重）', 'street model (ShanghaiTech B weights)'],
  ['输出的密度图逐格相加', 'density map summed cell by cell'], ['（街道模型先算出超过 220 人，自动换成超密集模型）', '(the quick check found a dense crowd, so the dense model is used)'],
  ['输入', 'Input'], ['像素。', ' px.'], ['来源：本机 ONNX Runtime 推理，图片不出本机。', 'Source: ONNX Runtime on this machine; images never leave it.'],
  ['（要求 ≤10%）。', '(required ≤10%).'], ['的人工标注。', '\'s hand label.'], ['为', ' is '],
  ['单张处理', 'Processing'], ['毫秒', 'ms'], ['（服务器开始处理到算完，计入验收）', '(from start to result on the server; this is what the criterion measures)'],
  ['解码', 'decode'], ['人数模型', 'counting model'], ['行人检测', 'person detection'], ['（人多时不跑检测）', '(no detection in crowds)'],
  ['排队', 'Queueing'], ['（等前一张算完）和网页往返', '(waiting for the previous image) and the web round trip'], ['（含上传）不计入。“显示人框”的检测框是另外算的，也不计入。', '(incl. upload) are not counted. Person boxes for display are computed separately and not counted either.'],
  ['当时服务器负载', 'Server load at the time'], ['个逻辑核）', 'logical cores)'], ['：这台演示服务器正被其他任务占用，时间会偏长', ': this demo server is busy with other jobs, so times are longer'],
  ['演示服务器：Intel i9-12900HK，只用 CPU（GPU 故障），与其他项目共用。', 'Demo server: Intel i9-12900HK, CPU only (GPU faulty), shared with other projects.'],
  ['人</b>（全画面）', ' people (whole view)'], ['用前', 'Using the first'], ['张（每张间隔', 'frames ('], ['秒）做 Holt 双指数平滑（', 's apart), Holt double exponential smoothing ('],
  ['）：趋势', '): trend'], ['人/分钟，外推 10 分钟。', 'people/min, extrapolated 10 minutes.'], ['95% 区间', '95% band'], ['拟合误差', 'fit error'], ['（步数）。', '(steps).'],
  ['只是趋势提示，需人工判断。', 'A trend prompt only; a person decides.'],
  ['需要同一摄像头至少 3 张连续画面（多选上传或点“用示例连续画面”）。', 'Needs at least 3 consecutive frames from one camera (upload several, or use the sample sequence).'],
  ['先在“区域与出入口”里点“画出入口线”，再放连续画面（至少 2 张）。', 'First draw an entrance line under “Zones & entrance”, then run a sequence (2+ frames).'],
  ['相邻图里的人框按位置就近连成短轨迹（距离小于 0.9 个人框高，允许漏检一张），脚点从线的一侧明确走到另一侧（离线超过 0.15 个人框高）算一次；黄色箭头一侧为“进”。线附近的区域会再单独检测一遍，小人不容易漏。', 'Person boxes in consecutive frames are linked into short tracks by nearest position (under 0.9 box heights, one missed frame allowed); a foot point moving clearly from one side of the line to the other (more than 0.15 box heights away) counts once; the yellow arrow side is “in”. The area around the line is detected a second time so small people are not missed.'],
  ['只比较框的位置，不识别是谁。', 'Only box positions are compared; nobody is identified.'],
  ['取所有区域中最高的等级。只是提示，需人工复核。', 'The highest level of all zones. A prompt only; needs human review.'],
  ['阈值：蓝 ≥', 'Thresholds: blue ≥'], ['、黄 ≥', ', yellow ≥'], ['、橙 ≥', ', orange ≥'], ['、红 ≥', ', red ≥'], ['（在“预警阈值”里可改）', '(editable in Alert settings)'],
  ['画面颜色＝预警等级（按当前阈值）', 'Picture colour = alert level (current thresholds)'],
  ['每一处按“如果整个区域都这么挤会是几级”上色：局部人数密度 × 区域格数', 'Each spot is coloured by the level its zone would have if it were this crowded everywhere: local density × zone cells'],
  ['（折合区域人数）', '(as zone people)'], ['÷ 区域面积（人/㎡）', '÷ zone area (people/m²)'], ['，与蓝/黄/橙/红阈值比较；低于蓝色不上色。改阈值，颜色立即跟着变。', ', compared with the blue/yellow/orange/red thresholds; below blue stays clear. Change a threshold and the colours follow at once.'],
  ['右上角色牌是整个区域的等级（区域总人数', 'The badge (top right) is the whole zone\'s level (zone total'], ['÷ 面积', '÷ area'], ['）。整张密度图加起来＝人数', '). The whole density map adds up to the count'],
  ['绿色框＝行人检测能单独看清的人（', 'Green boxes = people the detector can see individually ('], ['个），人很密时会漏框，人数以密度图为准。', '); in dense crowds boxes are missed, the count comes from the density map.'],
  ['人工标注', 'hand-labelled'], ['人（数据集自带的逐人头标注）。点一下就在本机分析并对比误差。', 'people (the dataset\'s per-head labels). Click to analyse here and compare the error.'],
  ['预测方法：Holt 双指数平滑（', 'Method: Holt double exponential smoothing ('], ['），用', '), using'], ['个点外推 10 分钟；浅蓝带为 95% 区间。10 分钟后约', 'points extrapolated 10 minutes; the light band is the 95% interval. In 10 minutes about'],
  ['预测需要同一摄像头的连续 3 张以上图片（多选上传，或点“用示例连续画面”）。', 'A forecast needs 3+ consecutive images from one camera (upload several, or use the sample sequence).'],
  ['全画面人数（实线＝实测，虚线＝预测）', 'People in view (solid = measured, dashed = forecast)'], ['还没有数据：分析一张图片或一个图片序列后，这里显示人数曲线', 'No data yet: analyse an image or a sequence to see the people curve'],
  ['示例场景按人数分级：假设该街段核定承载 200 人，蓝/黄/橙/红 = 约 30%/50%/70%/90%（60/100/140/180 人）。', 'Sample scene graded by people: assumed approved capacity 200, blue/yellow/orange/red ≈ 30/50/70/90% (60/100/140/180 people).'],
  // ---- zones table, alerts list
  ['区域名称', 'Zone name'], ['面积（平方米）', 'Area (m²)'], ['面积 ㎡', 'Area m²'], ['人/㎡', 'people/m²'], ['等级', 'Level'], ['区域', 'Zone'], ['人数', 'People'], ['删除', 'Delete'],
  ['暂无提示。区域达到蓝色及以上阈值、或预计 10 分钟后升级时，这里会出现一条带截图的提示。', 'No prompts yet. When a zone reaches blue or above, or the 10-minute forecast escalates, a prompt with a snapshot appears here.'],
  ['待人工复核', 'awaiting human review'], ['#10 看板：', '#10 board: '], ['发送中', 'sending'], ['未推送（已关闭）', 'not sent (off)'], ['预测', 'Forecast'],
  ['达', ' reached '], ['预警，请复核', ' alert, please review'], ['预计10分钟后约', 'expected in 10 min about '], ['，将达', ', will reach '], ['预警，请关注', ' alert, please watch'],
  // ---- toasts and messages
  ['出入口线已设置，正在重新分析以获得人框…', 'Entrance line set; re-analysing to get person boxes…'], ['已清除出入口线', 'Entrance line cleared'],
  ['区域已添加：面积按占画面比例估算，请在表格里改成实测面积', 'Zone added; its area is estimated from its share of the view — enter the measured area in the table'],
  ['区域已添加，可在表格里改名或设为白名单', 'Zone added; rename it or make it a whitelist zone in the table'],
  ['已清空本次画面和提示（“提示记录”页里的历史不受影响）', 'Pictures and prompts cleared (history in the alert log is kept)'], ['已恢复默认阈值和选项', 'Thresholds and options reset'],
  ['已恢复默认阈值：密度 1/2/3/4 人/㎡，人数 50/100/200/300 人', 'Thresholds reset: density 1/2/3/4 people/m², count 50/100/200/300 people'],
  ['请先上传或选一张图片', 'Upload or pick an image first'], ['至少点 3 个点', 'Click at least 3 points'], ['还没有结果画面', 'No result picture yet'],
  ['正在分析上一批图片，请稍候', 'Still analysing the previous images, please wait'], ['示例连续画面不存在', 'Sample sequence missing'], ['画面图片加载失败，请重试', 'Picture failed to load, please retry'],
  ['画区域：在结果画面上依次点区域的各个角（至少 3 个点），再点“完成这个区域”。', 'Draw a zone: click its corners on the picture (3+ points), then “Finish this zone”.'],
  ['画出入口线：在结果画面上点两下（起点、终点）。黄色箭头一侧为“进”。', 'Entrance line: click twice on the picture (start, end). The yellow arrow side is “in”.'],
  ['没有完成：', 'Not finished: '], ['网络太慢，20 秒没有结果', 'the network is too slow, no result in 20 s'], ['网络连接失败', 'network connection failed'],
  ['上传中', 'Uploading'], ['分析中…', 'Analysing…'], ['接收结果', 'Receiving'], ['压缩图片…', 'Compressing…'], ['加载画面…', 'Loading picture…'],
  // ---- tour
  ['第 1 步：选图片', 'Step 1: pick an image'], ['上传你的图片，或点一张公开数据集示例（数字是人工标注人数）。点“替我点一下”分析第 2 张示例。', 'Upload your image or click a public-dataset sample (number = hand-labelled count). “Do it for me” analyses sample 2.'],
  ['第 2 步：看热力图', 'Step 2: read the picture'], ['越红越挤。画面上的框是区域，标着区域人数。', 'Colours show the alert level of each spot; the outlines are zones with their people counts.'],
  ['第 3 步：看等级和数字', 'Step 3: level and numbers'], ['大色块是预警等级。鼠标放到任何数字上，会解释它怎么算出来的。', 'The big badge is the alert level. Hover any number to see how it was worked out.'],
  ['第 4 步：按需要调整', 'Step 4: adjust'], ['“预警阈值”改分级标准，“区域与出入口”画区域和进出线，“提示”看待复核提示。评审请点右上角橙色“评审演示”。', '“Alert settings” sets the levels, “Zones & entrance” draws zones and lines, “Prompts” lists prompts for review. Judges: click the orange “Judge demo”.'],
  ['第 1 步：放一组连续画面', 'Step 1: run a sequence'], ['上传同一机位的多张图片，或点示例。点“替我点一下”运行“突然聚集”示例。', 'Upload several images from one camera, or click a sample. “Do it for me” runs the sudden-gathering sample.'],
  ['第 2 步：看是否异常', 'Step 2: anything abnormal?'], ['大色块显示最新提示；鼠标放到数字上看它怎么算的。', 'The badge shows the latest prompt; hover a number to see how it was worked out.'],
  ['第 3 步：曲线、提示和白名单', 'Step 3: curve, prompts, whitelist'], ['“人数曲线”上红线是提示，灰线是被白名单拦下；“白名单”页签设活动时段，“区域”页签把区域设为排队区/表演区。', 'On the curve, red lines are prompts and grey lines were held back by the whitelist; set event periods under “Whitelist” and queue/stage zones under “Zones”.'],
  ['第 4 步：评审演示', 'Step 4: judge demo'], ['按验收标准逐条演示，每一步都能自动操作并给出证明数字。', 'Demonstrates each rubric line; every step runs itself and shows the proving number.'],
  ['替我点一下', 'Do it for me'], ['跳过', 'Skip'], ['上一步', 'Back'], ['下一步', 'Next'], ['完成', 'Done'],
  // ---- judge panel
  ['评审演示', 'Judge demo'], ['汇总', 'Summary'], ['讲解词：', 'Say: '], ['演示这一步', 'Show me'], ['正在演示…', 'Running…'], ['看汇总', 'Summary'], ['从头再来', 'Start over'], ['关闭', 'Close'],
  ['点“演示这一步”，程序会用内置示例自动操作并标出证明数字。', 'Click “Show me”: the app runs this step on built-in samples and highlights the proving number.'],
  ['验收标准', 'Criterion'], ['实测', 'Measured'], ['结论', 'Result'], ['✓ 达标', '✓ pass'], ['✗ 未达标', '✗ fail'], ['未演示', 'not run'], ['合计', 'Total'],
  ['分。所有结果只是提示，需人工复核。没演示的步骤可点“上一步”回去补。', 'points. All results are prompts for human review. Use “Back” to run any skipped step.'],
  ['① 人数统计误差 ≤10%', '① Count error ≤10%'], ['② 四级预警触发正确、阈值可配置', '② Four alert levels correct, thresholds configurable'], ['③ 单张图片处理 ≤1 秒', '③ ≤1 s per image'],
  ['④ 热力图和看板一眼看懂', '④ Heatmap & dashboard readable at a glance'], ['⑤ 部署说明完整', '⑤ Complete deployment guide'], ['附：出入口进出人数（任务要求）', 'Extra: entrance in/out counts (task requirement)'],
  ['① 突增和围聚两类都能识别', '① Detects both sudden rises and gatherings'], ['② 白名单区域和时段生效', '② Whitelist zones and periods work'], ['③ 误报每小时 ≤3 次', '③ ≤3 false alarms per hour'], ['④ 提示带截图和人数曲线', '④ Prompts carry a snapshot and a people curve'], ['⑤ 说明完整', '⑤ Complete guide'],
  ['导师现场可换任意公开数据集图片。先用 3 张 ShanghaiTech 测试集图片，和数据集自带的人工标注对比。', 'The mentor can use any public-dataset image. First, 3 ShanghaiTech test images compared with the dataset\'s own hand labels.'],
  ['右边“预警设置”就是阈值，改了立即重新判定，画面颜色同步变。演示：按人数分级 50/100/200/300，看这张 ShanghaiTech A 图（标注 277 人）落在哪一级；再把红色阈值改到这张图的人数以下，看它变红并生成新提示。', '“Alert settings” on the right are the thresholds; changes apply at once and the picture recolours. Demo: grade by people 50/100/200/300, see which level this ShanghaiTech A image (277 labelled) falls in; then set red below its count and watch it turn red with a new prompt.'],
  ['连续分析 5 张公开数据集图片，读出每张在服务器上的处理时间（解码＋模型＋检测）。', 'Analyses 5 public-dataset images and reads each one\'s processing time on the server (decode + model + detection).'],
  ['一个画面加一个状态牌：热力图越红越挤，右上角大色块就是当前预警等级。用 12 张连续画面演示人数上升、10 分钟预测和预警升级。', 'One picture and one badge: colours show alert levels, the big badge is the current level. 12 consecutive frames show the crowd rising, the 10-minute forecast and the escalation.'],
  ['任务要求还包括统计出入口进出人数：院门画了一条黄线，相邻两张图里的人框按位置配对，脚点跨线一次算一次进或出（不识别是谁）。示例为 AI 生成视频，没有人工真值，演示的是统计方法。', 'The task also asks for entrance in/out counts: a yellow line across the gate; person boxes in consecutive frames are paired by position and each foot-point crossing counts once (nobody is identified). The sample is AI video without hand labels; it shows the method.'],
  ['说明页写了硬件要求、Mac 上一条命令离线运行、模型和许可证、准确率自测方法和结果、实施 SOP 和演示脚本。', 'The guide covers hardware, one-command offline run on a Mac, models and licences, the accuracy self-test method and results, the SOP and the demo script.'],
  ['说明页写了模型和许可证、规则和默认值的理由、误报自测方法和结果、部署步骤、SOP 和演示脚本。', 'The guide covers models and licences, the rules and why their defaults, the false-alarm self-test, deployment, the SOP and the demo script.'],
  ['这组 12 张同一机位的连续画面里，街上的人先突然聚起来，然后围成一圈不走。系统应先提示“人数突增”，再提示“长时间围聚”。', 'In these 12 frames from one camera, people suddenly gather and then stand in a circle. The system should first prompt “sudden rise”, then “long gathering”.'],
  ['误报用正常人流的连续画面测：画面里没有异常聚集，规则却提示了就算误报。下面是正常人流示例，以及用同一套规则跑完全部正常画面（折合 1 小时以上）的自测结果。', 'False alarms are measured on normal-flow sequences: any prompt there is a false alarm. Below: the normal-flow sample, and the self-test over all normal footage (over an hour) with the same rules.'],
  ['每条提示都带一张截图（画面＋区域框＋右下角人数曲线），提示列表里还有这条提示的人数曲线；同样推送到', 'Every prompt carries a snapshot (picture + zones + people curve inset) and the prompt list shows its curve; it is also sent to the'],
  ['统一预警看板等人工复核。', 'Unified Alert Board for human review.'],
  ['张中', ' images:'], ['张误差 ≤10%', ' within 10% error'], ['全量自测（方法见说明页）：', 'Full self-test (method in the guide): '], ['图片', 'Image'], ['标注', 'label'], ['系统', 'system'],
  ['张最慢', ' images, slowest'], ['，平均', ', average'], ['。网页往返另含上传时间。演示服务器只用 CPU（无 GPU），与他人共用。', '. Web round trip adds upload time. The demo server is CPU-only (no GPU) and shared.'],
  ['（按阈值应为', ' (expected by thresholds: '], ['）；红色阈值改为', '); red threshold set to'], ['，新提示', ', new prompts'], ['条', ''],
  ['按人数：蓝 ≥50、黄 ≥100、橙 ≥200、红 ≥300。系统数出', 'By people: blue ≥50, yellow ≥100, orange ≥200, red ≥300. Counted'], ['。把红色阈值改成', '. With red set to'], ['后', ','],
  ['，并新增', ', and'], ['条待复核提示（见“提示”页签）。按密度（人/㎡）同理。', 'new prompt(s) for review (see “Prompts”). Density mode works the same way.'],
  ['热力图＋', 'Alert map + '], ['色牌＋人数曲线，10 分钟后预计', ' badge + people curve; in 10 minutes about'],
  ['鼠标放在任何数字上，会说明它是什么、怎么算、来自哪里。点“查看大图”可全屏逐张看。', 'Hover any number to see what it is, how it was calculated and where it comes from. “View large” shows every frame full screen.'],
  ['说明页包含：', 'Guide contains: '], ['已在新标签页打开', 'Opened in a new tab:'], ['说明页', 'the guide'], ['（缺）', '(missing)'], ['演示出错：', 'Demo error: '],
  ['张连续画面：进', ' frames: in'], ['人、出', ', out'], ['黄线为出入口，箭头一侧为“进”。拖动画面下方的滑块可逐张查看。', 'The yellow line is the entrance; the arrow side is “in”. Drag the slider under the picture to step through.'],
  ['硬件要求', 'hardware'], ['部署步骤', 'deployment steps'], ['许可证', 'licences'], ['准确率自测', 'accuracy self-test'],
  // ---- #05
  ['上传连续画面（多选图片）', 'Upload a sequence (select several images)'], ['或用示例（AI 生成的同一机位连续画面）：', 'or use a sample (AI-generated, one fixed camera):'],
  ['先上传连续画面，或点上面的示例', 'Upload a sequence, or click a sample above'], ['逐张查看', 'Step through'],
  ['热力图颜色＝局部人群密度（越红越挤）。虚线框＝白名单区域（排队区/表演区），在这些区域里聚集不提示。', 'Colours = local crowd density. Dashed outlines = whitelist zones (queue/stage); gatherings there are not prompted.'],
  ['本序列提示', 'Prompts in sequence'], ['突增 / 围聚', 'rise / gathering'], ['白名单拦下', 'Held by whitelist'], ['排队区 / 表演区 / 活动时段', 'queue / stage / event period'], ['当前画面人数', 'People now'],
  ['误报自测', 'False-alarm test'], ['次/小时，要求 ≤3', 'per hour, required ≤3'], ['人数曲线', 'People curve'], ['白名单', 'Whitelist'], ['识别规则', 'Rules'],
  ['竖线＝提示（红）或白名单拦下（灰）的时刻。', 'Vertical lines = prompts (red) or whitelist holds (grey).'],
  ['白名单里的聚集照常记录，但不发提示。区域白名单在“区域”页签里把类型设为排队区/表演区。', 'Gatherings in the whitelist are recorded but not prompted. For zones, set the type to queue/stage under “Zones”.'],
  ['活动时段（不提示）', 'Event period (no prompts)'], ['开始', 'Start'], ['结束', 'End'], ['＋ 添加活动时段', '+ Add event period'], ['第一张图拍摄时间', 'First frame taken at'], ['改回“现在”', 'Back to “now”'],
  ['连续画面没有拍摄时间时，按“第一张拍摄时间 + 每张间隔”推算每张的时间，用来判断是否落在活动时段。', 'Without timestamps, each frame\'s time is first-frame time + interval, used to check event periods.'],
  ['类型', 'Type'], ['当前人数', 'People now'], ['普通区域', 'Ordinary zone'], ['排队区（白名单）', 'Queue (whitelist)'], ['表演区（白名单）', 'Stage (whitelist)'],
  ['人数突增', 'Sudden rise'], ['长时间围聚', 'Long gathering'], ['无异常聚集', 'No abnormal gathering'], ['疑似', 'Possible '], ['周末文化活动', 'Weekend cultural event'], ['活动时段', 'Event period'],
  ['突增：回看时间窗', 'Rise: look-back window'], ['突增：至少增加', 'Rise: at least +'], ['突增：且至少增加', 'Rise: and at least +'], ['围聚：区域内至少', 'Gathering: at least'], ['围聚：静止度至少', 'Gathering: stillness ≥'], ['围聚：持续至少', 'Gathering: for at least'],
  ['连续几张都满足才提示', 'Frames in a row before prompting'], ['同一区域同类提示间隔', 'Quiet time per zone and type'], ['分钟', 'min'],
  ['突然聚集＋围聚', 'Sudden gathering + circle'], ['售票处排队（排队区白名单）', 'Ticket queue (queue whitelist)'], ['街头表演围观（表演区白名单）', 'Street show (stage whitelist)'], ['正常人流', 'Normal flow'], ['节日步行街客流上涨', 'Festival street filling up'], ['院门出入口', 'Courtyard gate'],
  ['街上的人先突然聚到一处，然后围成一圈不走。按每张间隔 90 秒模拟约 17 分钟。', 'People suddenly gather in one spot, then stand in a circle. 90 s per frame simulates about 17 minutes.'],
  ['售票亭前排长队，人多且不动，但这是正常排队。区域已设为“排队区（白名单）”。', 'A long queue at a ticket booth: many people standing still, but a normal queue. The zone is set to “Queue (whitelist)”.'],
  ['表演区里观众围成半圆，属于正常围观。区域已设为“表演区（白名单）”。', 'An audience in a semicircle at a street show: normal. The zone is set to “Stage (whitelist)”.'],
  ['街上人来人往，没有聚集。用来看会不会误报。', 'People walking by, no gathering. Checks for false alarms.'],
  ['到当前这张为止没有异常聚集。', 'No abnormal gathering up to this frame.'], ['次聚集落在白名单里，按设置不提示。', 'gathering(s) fell in the whitelist, so no prompt.'],
  ['本序列没有触发提示。规则见“识别规则”页签。', 'No prompts in this sequence. See “Rules”.'], ['没有被白名单拦下的聚集。', 'Nothing was held by the whitelist.'], ['自测结果未加载。', 'Self-test not loaded.'],
  ['人在区域内基本不动（静止度', 'people barely moving in the zone (stillness'], ['），已持续', '), for'], ['分钟内从', ' min from'], ['人升到', ' to'], ['张满足', ' frames'], ['），连续', '), in a row'],
  ['满足条件，但在', 'conditions met but in'], ['，不提示', ', no prompt'], ['只看人数分布，不识别是谁。', 'Only the spread of people is used; nobody is identified.'],
  ['街道中段', 'Mid street'], ['街道近段', 'Near street'], ['门洞前', 'Gate front'], ['排队区', 'Queue'], ['表演区', 'Stage'], ['街道', 'Street'], ['中部', 'Middle'], ['全画面', 'Whole view'],
  ['生成视频抽帧（xAI Grok Imagine，构建时生成；非真实监控；无人工标注真值）', '-generated video frames (xAI Grok Imagine, build time; not real surveillance; no hand labels)'],
  ['生成视频抽帧（xAI Grok Imagine，构建时生成；非真实监控）', '-generated video frames (xAI Grok Imagine, build time; not real surveillance)'],
  ['请一次选 2 张以上同一机位的连续图片（按文件名排序）', 'Select 2+ consecutive images from one camera (sorted by file name)'], ['请先分析一组连续画面', 'Analyse a sequence first'],
  ['已恢复默认规则', 'Rules reset'], ['每张图的时间按“现在”往前推算', 'Frame times now count back from “now”'], ['没有活动时段', 'No event periods'], ['时段名称', 'Period name'], ['开始时间', 'Start time'], ['结束时间', 'End time'],
  // ---- admin
  ['提示总数', 'Prompts'], ['按上面的筛选条件统计', 'with the filters above'], ['#01 大客流', '#01 Crowd'], ['#05 异常聚集', '#05 Gathering'], ['含“预计 10 分钟后升级”的预测提示', 'incl. 10-minute forecast prompts'],
  ['突增＋围聚', 'rises + gatherings'], ['已送达 #10 看板', 'Delivered to #10 board'], ['看板返回成功的条数', 'accepted by the board'], ['来源', 'Source'], ['全部', 'All'], ['日期', 'Date'], ['至', 'to'],
  ['导出 CSV（Excel 可打开）', 'Export CSV (opens in Excel)'], ['刷新', 'Refresh'], ['时间', 'Time'], ['内容', 'Content'], ['状态', 'Status'], ['看板', 'Board'],
  ['没有符合条件的提示', 'No prompts match'], ['条记录（本机 data/alerts.jsonl，只追加）。点一行看截图和详情。', 'records (local data/alerts.jsonl, append-only). Click a row for the snapshot and details.'],
  ['依据：', 'Basis: '], ['摄像头：', 'Camera: '], ['人数：', 'People: '], ['置信度：', 'confidence: '], ['状态：', 'Status: '], ['（在 #10 看板复核）', '(reviewed on the #10 board)'], ['无截图', 'no snapshot'],
  ['大客流预测', 'Crowd forecast'], ['大客流', 'Crowd'], ['异常聚集', 'Gathering'],
  // ---- more fragments found by tests/lang.mjs
  ['请复核', 'please review'], ['请关注', 'please watch'], ['超过 1 秒', 'over 1 s'], ['说明', 'guide'], ['步', ''], ['分', ' pts'],
  ['这台演示服务器正被其他任务占用，时间会偏长', 'this demo server is busy with other jobs, so times are longer'],
  ['测试集', 'test set'], ['平均误差', 'mean error'], ['中位', 'median'], ['的图', 'of images'], ['超密集', 'very dense'], ['平均', 'average'],
  ['静止度', 'stillness'], ['区域内密度图之和（人少时数检测框脚点）', 'sum of the density map in the zone (detection foot points when sparse)'],
  ['区域内相邻两张密度图之差 ÷ 两张之和（1＝完全没动）', 'difference of consecutive density maps in the zone ÷ their sum (1 = nothing moved)'],
  ['—（第一张没有上一张可比）', '— (first frame has nothing to compare with)'], ['门口', 'Gate'], ['测试区', 'Test zone'], ['（白名单）', ' (whitelist)'],
  ['满足条件，但在', 'conditions met but inside'], ['本序列没有触发提示', 'No prompts in this sequence'], ['示例为', 'Samples are'], ['正常人流示例提示', 'Prompts on the normal-flow sample'],
  ['次；自测', '; self-test'], ['次/小时', 'per hour'], ['排队区：拦下', 'Queue: held'], ['；活动时段：拦下', '; event period: held'], ['；改回非活动时段后提示', '; back outside the period, prompts'],
  ['最新提示：截图', 'Latest prompt: snapshot'], ['点人数曲线', '-point people curve'], ['已打开截图大图（Esc 关闭）。', 'Snapshot opened large (Esc closes).'],
  ['灰色竖线＝满足条件但被白名单拦下。白名单只是不发提示，记录照常保留。', 'Grey lines = conditions met but held by the whitelist. The whitelist only suppresses prompts; records are kept.'],
  ['排队区里人多且不动是正常的：区域设成“排队区（白名单）”就不提示。时段白名单：把同一组突增画面的拍摄时间设在“周末文化活动 14:00–16:00”里，也不提示。', 'In a queue many people standing still is normal: a “Queue (whitelist)” zone is not prompted. Period whitelist: put the rise sequence\'s time inside “Weekend cultural event 14:00–16:00” and it is not prompted either.'],
  ['自测未加载', 'self-test not loaded'], ['未完成', 'not finished'], ['无提示', 'no prompt'], ['由 scripts/falsealarm.mjs 用同一套规则和模型跑出，', 'Produced by scripts/falsealarm.mjs with the same rules and model, '],
  ['正常人流画面上触发的提示', 'prompts raised on normal-flow footage'], ['人多的地方 200', 'Where it is busy, 200'], ['只是正常波动，所以同时要求增加的比例。', 'is normal fluctuation, so a percentage is required too.'],
  ['人少时 3', 'With few people, 3'], ['也是 +100%，所以同时要求绝对人数增加。', 'is also +100%, so an absolute increase is required too.'],
  ['只和这段时间内的最低人数比，避免把一整天的缓慢增长当成突增。', 'Compared only with the lowest count in this window, so slow growth over a day is not a sudden rise.'],
  ['三五个人站着聊天不算围聚。', 'A few people chatting is not a gathering.'], ['静止度＝相邻两张图里区域内密度图的重合程度（1＝完全没动）。排队、围观、聚集都是“人多且不动”。', 'Stillness = overlap of the zone\'s density maps in consecutive frames (1 = nothing moved). Queues, audiences and gatherings are all “many people not moving”.'],
  ['短暂停留（等红灯、拍照）不提示。', 'Short stops (traffic lights, photos) are not prompted.'],
  ['只有一张图满足可能是误检，连续两张都满足才提示——这是把误报压到每小时 3 次以下的主要手段。', 'One frame could be a detection glitch; requiring two in a row is the main way false alarms stay under 3 per hour.'],
  ['同一处聚集持续时不会反复刷屏。', 'A lasting gathering does not flood the list.'],
  ['到当前这张为止，没有满足突增或围聚规则的区域（白名单区域/时段除外）。', 'Up to this frame no zone meets the rise or gathering rule (whitelist zones/periods excluded).'],
  ['段正常人流 AI 连续画面（含排队区、表演区白名单场景），共', 'normal-flow AI sequences (incl. queue and stage whitelist scenes), total'], ['张，按每张间隔 90 秒折合', 'frames; at 90 s per frame that is'],
  ['小时，用默认规则跑一遍；这些画面里没有异常聚集，所以任何提示都算误报。', 'hours, run with the default rules; there is no abnormal gathering in this footage, so any prompt is a false alarm.'],
  ['相邻两张实际只隔约 0.8 秒，人走动得比真实 90 秒间隔少，静止度偏高，这个测法偏严。', 'Consecutive frames are really only ~0.8 s apart, so people move less than in 90 s and stillness reads high: this test is on the strict side.'],
  ['画面间隔不到 10 秒，不做 10 分钟预测', 'frames under 10 s apart: no 10-minute forecast'],
  ['工作原理', 'How it works'],
  // ---- cameras
  ['黎黄陂路·中山大道口', 'Li Huangpi Rd / Zhongshan Ave'], ['黎黄陂路·胜利街口', 'Li Huangpi Rd / Shengli St'], ['巴公房子正门', 'Bagong House main gate'], ['黎黄陂路·鄱阳街口', 'Li Huangpi Rd / Poyang St'],
  ['鄱阳街东段', 'Poyang St east'], ['黎黄陂路·洞庭街口', 'Li Huangpi Rd / Dongting St'], ['黎黄陂路·沿江大道口', 'Li Huangpi Rd / Riverside Ave'], ['洞庭街西段', 'Dongting St west'], ['胜利街西段', 'Shengli St west'], ['巴公房子后巷', 'Bagong House back lane'],
  // ---- lightbox, misc words (short fragments last)
  ['上一张', 'Previous'], ['下一张', 'Next'], ['关闭（Esc）', 'Close (Esc)'], ['大图', 'Large view'], ['选择第几张', 'Choose frame'], ['阈值滑块', 'threshold slider'], ['阈值', 'threshold'],
  ['示例', 'Sample'], ['上传', 'Upload'], ['失败', 'failed'], ['画面', 'frame'], ['提示', 'Prompts'], ['突增', 'Rise'], ['围聚', 'Gathering'], ['误报', 'false alarms'],
  ['小时', 'h'], ['次', '×'], ['秒', 's'], ['第', '#'], ['张', ''], ['人', ' people'], ['进', 'in'], ['出', 'out'], ['蓝', 'blue'], ['黄', 'yellow'], ['橙', 'orange'], ['红', 'red'], ['稀', 'sparse'], ['挤', 'crowded'],
  ['共', 'total'], ['有', ''], ['后', ''], ['前', ''], ['约', '~'], ['和', ' and '], ['或', ' or '], ['与', ' and '], ['的', ''], ['在', ' in '], ['已', ''], ['等', ''],
];
const PUNCT = { '，': ', ', '。': '. ', '；': '; ', '：': ': ', '（': ' (', '）': ') ', '、': ', ', '“': '“', '”': '”', '＋': ' + ', '＝': ' = ', '！': '! ', '？': '? ', '…': '…', '　': ' ' };
const CJK = /[㐀-鿿]/;
const KEYS = DICT.map((d) => d[0]);
const MAP = new Map(DICT.map(([k, v]) => [k, v]));
const RE = new RegExp([...new Set(KEYS)].sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');

export function tr(s) {
  if (!s || !CJK.test(s) || lang() === 'zh') return s;
  return s.replace(RE, (m) => ` ${MAP.get(m)} `).replace(/[，。；：（）、＋＝！？　]/g, (c) => PUNCT[c] || c)
    .replace(/ {2,}/g, ' ').replace(/ ([,.;:)%])/g, '$1').replace(/\( /g, '(').trim() + (/\s$/.test(s) ? ' ' : '');
}
export const lang = () => { try { return sessionStorage.getItem('lang') || 'zh'; } catch { return 'zh'; } };

const ATTRS = ['data-tip', 'title', 'aria-label', 'alt', 'placeholder'];
const orig = new WeakMap(); // node → original Chinese text (or {attr: value})
let busy = false;
function translateNode(root) {
  const en = lang() === 'en';
  const walk = (n) => {
    if (n.nodeType === 3) {
      if (n.parentElement?.closest('script,style,[data-noi18n]')) return;
      const o = orig.get(n);
      if (en) { const src = o && n.data === o.en ? o.zh : n.data; if (CJK.test(src)) { const t = tr(src); orig.set(n, { zh: src, en: t }); if (n.data !== t) n.data = t; } }
      else if (o && n.data === o.en) n.data = o.zh;
      return;
    }
    if (n.nodeType !== 1 || n.matches('script,style,[data-noi18n]')) return;
    for (const a of ATTRS) {
      if (!n.hasAttribute(a)) continue;
      const v = n.getAttribute(a); const key = `__${a}`; const o = n[key];
      if (en) { const src = o && v === o.en ? o.zh : v; if (CJK.test(src)) { const t = tr(src); n[key] = { zh: src, en: t }; if (v !== t) n.setAttribute(a, t); } }
      else if (o && v === o.en) n.setAttribute(a, o.zh);
    }
    for (const c of n.childNodes) walk(c);
  };
  busy = true; walk(root); busy = false;
}
export function applyLang() {
  document.documentElement.lang = lang() === 'en' ? 'en' : 'zh-CN';
  document.documentElement.dataset.lang = lang();
  translateNode(document.body);
  if (!document.__zhTitle) document.__zhTitle = document.title;
  document.title = lang() === 'en' ? tr(document.__zhTitle) : document.__zhTitle;
  const b = document.getElementById('btnLang'); if (b) b.textContent = lang() === 'en' ? '中文' : 'EN';
}
export function initLang() {
  const head = document.querySelector('header.top');
  if (head && !document.getElementById('btnLang')) {
    const b = document.createElement('button'); b.id = 'btnLang'; b.className = 'ghost'; b.setAttribute('data-noi18n', '');
    b.title = 'Switch language / 切换语言';
    b.addEventListener('click', () => { try { sessionStorage.setItem('lang', lang() === 'en' ? 'zh' : 'en'); } catch { /* private mode */ } applyLang(); document.dispatchEvent(new Event('langchange')); });
    head.append(b);
  }
  new MutationObserver((ms) => {
    if (busy || lang() === 'zh') return;
    for (const m of ms) translateNode(m.type === 'characterData' ? m.target : m.type === 'attributes' ? m.target : m.target);
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  applyLang();
}
