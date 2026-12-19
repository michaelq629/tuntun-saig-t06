import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'samples');
const RAW = process.env.RAW_DIR || path.join(ROOT, 'eval', 'videos');
const cctv = 'Fixed CCTV security camera mounted high, completely static shot, no camera movement, no zoom, no cuts. Faces small and not identifiable, no text, no logos, no watermark.';
const eye = 'Static camera on a tripod at eye level, no camera movement, no cuts. Faces not the focus, no text, no logos, no watermark.';
const calm = (who, place) => `For the first three seconds ${who} stand and talk calmly ${place};`;

const S = (split, label, cond, zh, en, p, cam = cctv) => ({ split, label, cond, zh, en, p: `${p} ${cam}` });
export const SEQUENCES = {
  a_f01: S('tune', 'fight', 'day', '人行道上两名男子争吵后互殴', 'Two men argue, then trade punches on a sidewalk', `${calm('two men', 'on a wide city sidewalk')} then the argument escalates, they shove each other and start a violent fistfight, punching and grappling. Daytime Wuhan street.`),
  a_f02: S('tune', 'fight', 'day', '菜市场巷子里两人推搡扭打', 'Two men shove and wrestle in a market lane', `${calm('two middle-aged men', 'in a narrow market lane with vegetable stalls')} then one suddenly shoves the other hard and they grab each other and fight, throwing punches, knocking over a crate. Daytime.`),
  a_f03: S('tune', 'fight', 'crowd', '饭店门口四人群殴', 'Four men brawl outside a restaurant', `${calm('four young men', 'outside a small restaurant')} then a brawl breaks out, all four punching, kicking and pulling each other, one is pushed against the wall. Evening street.`),
  a_f04: S('tune', 'fight', 'day', '地铁站口两人激烈厮打', 'Two men fight hard at a metro entrance', `${calm('two men', 'at a metro station entrance plaza')} then they start a furious fight, one swings punches, the other grabs his collar and they wrestle aggressively. Other passengers step back. Daytime.`),
  a_f05: S('tune', 'fight', 'day', '停车场两名司机打架', 'Two drivers fight in a car park', `${calm('two drivers', 'next to their parked cars in an outdoor car park')} then they get into an angry fistfight, punching each other hard. Daytime.`),
  a_f06: S('tune', 'fight', 'day', '两名女子扭打撕扯', 'Two women fight, pulling and hitting', `${calm('two women', 'on a shopping street')} then they start fighting violently, pulling each other\'s hair, slapping and hitting, shoving each other into a shop window. Daytime.`),
  a_f07: S('tune', 'fight', 'crowd', '三人围殴一人，倒地后继续踢打', 'Three men beat one man, kicking him on the ground', `${calm('four men', 'in an empty square')} then three of them attack the fourth man, punching him until he falls, then kicking at him on the ground. Daytime.`),
  a_f08: S('tune', 'fight', 'rain', '雨天公交站两人互殴', 'Rain: two men fight at a bus stop', `Heavy rain. ${calm('two men', 'under a bus stop shelter')} then they start shoving and punching each other angrily, one is knocked against the shelter. Wet grey day.`),
  a_f09: S('tune', 'fight', 'night', '夜间便利店门口两人斗殴', 'Night: two men fight outside a convenience store', `At night under shop lights. ${calm('two men', 'outside a convenience store')} then they fight violently, throwing punches and grappling, one falls to the ground. Dark night street.`),
  a_f10: S('tune', 'fight', 'day', '江边步道两人打成一团', 'Two men wrestle and punch on a riverside path', `${calm('two young men', 'on a riverside walkway')} then they suddenly lunge at each other, wrestling, punching and kicking. Daytime, Wuhan riverside park.`),
  a_f11: S('tune', 'fight', 'day', '外卖员与顾客冲突，挥拳相向', 'Delivery rider and customer come to blows', `${calm('a food delivery rider in a yellow uniform and a customer', 'at a residential compound gate')} then they shove each other and start throwing punches at each other. Daytime.`),
  a_f12: S('tune', 'fight', 'crowd', '小吃街两伙人对打', 'Two groups fight on a snack street', `${calm('two groups of three young men', 'on a busy snack street')} then the groups clash in a brawl, several people punching and pushing, bystanders running away. Evening.`, eye),
  a_p01: S('tune', 'play', 'day', '朋友笑着假装摔跤打闹', 'Friends laughing while play-wrestling', 'Two young friends laughing and joking around, playfully wrestling and pretend-punching each other in a park, both smiling the whole time, clearly having fun. Daytime.'),
  a_p02: S('tune', 'play', 'day', '中学生课后嬉闹推搡', 'Teenagers fooling around after school', 'Three teenage students in school tracksuits fooling around after school on the pavement, playfully pushing each other and laughing, friendly horseplay. Daytime.'),
  a_p03: S('tune', 'play', 'day', '父子在草地上玩闹打滚', 'Father and son play-wrestling on grass', 'A father play-wrestles with his young son on the grass in a park, tickling and rolling around, both laughing happily. Daytime.'),
  a_p04: S('tune', 'play', 'day', '小孩追逐打闹', 'Children chasing and play-fighting', 'Several children chase each other around a plaza, playfully tagging and grabbing each other, laughing and having fun. Daytime.'),
  a_p05: S('tune', 'play', 'day', '两个朋友开玩笑互拍肩膀', 'Two friends joking and slapping shoulders', 'Two male friends joking on a street, playfully punching each other\'s shoulders, putting each other in a friendly headlock and laughing. Daytime.', eye),
  a_h01: S('tune', 'hug', 'day', '车站重逢拥抱', 'Reunion hug at a station', 'Two people meet at a train station exit, run towards each other and hug tightly, happy reunion. Daytime.'),
  a_h02: S('tune', 'hug', 'day', '朋友们围成一圈拥抱', 'Friends in a group hug', 'A group of four friends on a pedestrian street come together in a big group hug, smiling. Daytime.'),
  a_h03: S('tune', 'hug', 'day', '情侣在广场拥抱', 'Couple hugging in a plaza', 'A young couple in a city plaza embrace each other in a long warm hug. Daytime.'),
  a_h04: S('tune', 'hug', 'day', '母亲抱起孩子', 'Mother hugs her child', 'A mother kneels and hugs her small child tightly on the sidewalk outside a school gate. Daytime.'),
  a_d01: S('tune', 'dance', 'day', '广场舞', 'Square dancing', 'A group of middle-aged women doing synchronized Chinese square dancing in a public plaza, arms moving to music. Evening.'),
  a_d02: S('tune', 'dance', 'day', '双人交谊舞', 'Couple ballroom dancing outdoors', 'An elderly couple ballroom dancing together in a riverside park, holding each other and spinning. Daytime.'),
  a_d03: S('tune', 'dance', 'day', '街舞对决', 'Street dance battle', 'Two young street dancers doing a hip-hop dance battle facing each other in a circle of spectators, energetic moves close to each other. Daytime plaza.', eye),
  a_d04: S('tune', 'dance', 'night', '夜晚广场双人舞', 'Night: couple dancing in a square', 'At night under lights, a couple dancing a lively Latin dance together in a public square, turning and stepping. Night.'),
  a_e01: S('tune', 'perform', 'day', '户外舞台上的武打表演', 'Stage-combat show on an outdoor stage', 'Two performers in costume doing a choreographed martial-arts fight scene on an outdoor stage, an audience seated in front watching and clapping. Daytime.'),
  a_e02: S('tune', 'perform', 'day', '公园里的武术套路演示', 'Kung fu demonstration in a park', 'Two martial artists in white uniforms demonstrate a choreographed kung fu sparring routine in a park in front of onlookers. Morning.'),
  a_e03: S('tune', 'perform', 'day', '拳击馆里戴护具对练', 'Boxing sparring in a gym', 'Two boxers wearing gloves and headgear spar in a boxing ring inside a gym, a coach watching. Indoor.'),
  a_e04: S('tune', 'perform', 'day', '街头艺人表演打斗小品', 'Street performers act out a comic fight', 'Two street performers in funny costumes act out a slapstick comedy fight on a pedestrian street, a crowd of tourists watching and laughing. Daytime.', eye),
  a_e05: S('tune', 'perform', 'day', '跆拳道馆对练', 'Taekwondo sparring practice', 'Two teenagers in taekwondo uniforms and protective gear sparring with kicks on a mat in a training hall, an instructor watching. Indoor.'),
  a_n01: S('tune', 'normal', 'day', '行人正常行走', 'People walking normally', 'Pedestrians walking normally along a busy shopping street, nobody interacting. Daytime.'),
  a_n02: S('tune', 'normal', 'day', '两人握手交谈', 'Two people shake hands and chat', 'Two businessmen meet on a sidewalk, shake hands and chat with friendly gestures. Daytime.'),
  b_f01: S('holdout', 'fight', 'night', '夜间酒吧街打架', 'Night: fight on a bar street', `${calm('two men in their thirties', 'on a bar street at night')} then one throws a punch, the other hits back and they fight fiercely, staggering into tables. Neon lights, night.`),
  b_f02: S('holdout', 'fight', 'day', '小巷里两人扭打', 'Two men grapple in an alley', `${calm('two men', 'in an old residential alley with laundry hanging')} then they begin a violent fight, grabbing each other and punching. Daytime.`),
  b_f03: S('holdout', 'fight', 'day', '大学校门口两名学生打架', 'Two university students fight outside a campus gate', `${calm('two adult male university students with backpacks', 'outside a university campus gate')} then they get angry and fight for real, punching and pulling each other, faces angry, other students stepping back. Afternoon.`),
  b_f04: S('holdout', 'fight', 'day', '过街天桥上互殴', 'Fistfight on a pedestrian overpass', `${calm('two men', 'on a pedestrian overpass')} then they push each other against the railing and trade hard punches. Daytime.`),
  b_f05: S('holdout', 'fight', 'crowd', '夜市多人群殴', 'Night market: several people brawl', `${calm('five people', 'at a crowded night market')} then a brawl erupts, people punching, kicking and throwing plastic stools, others scattering. Night.`),
  b_f06: S('holdout', 'fight', 'fog', '雾天广场两人打斗', 'Fog: two men fight in a square', `Thick fog, low visibility. ${calm('two men', 'in a misty square')} then they fight violently, swinging punches and wrestling. Foggy morning.`),
  b_f07: S('holdout', 'fight', 'day', '超市门口顾客与保安冲突', 'Customer fights a security guard outside a supermarket', `${calm('a customer and a security guard in uniform', 'at a supermarket entrance')} then the customer attacks the guard and they fight, punching and grappling on the ground. Daytime.`),
  b_f08: S('holdout', 'fight', 'far', '远景：广场远处有人打架', 'Far away: a fight across a big square', `Very wide view of a large public square, people small in the frame. ${calm('two distant men', 'far in the middle of the square')} then they start fighting, punching and wrestling. Daytime.`),
  b_f09: S('holdout', 'fight', 'day', '公交车站旁两名女子打架', 'Two women fight beside a bus stop', `${calm('two women carrying handbags', 'beside a bus stop')} then they start a real fight, hitting each other with handbags and fists, grabbing hair. Daytime.`, eye),
  b_f10: S('holdout', 'fight', 'occlusion', '围观人群挡住一半的打斗', 'Fight partly hidden by onlookers', `${calm('two men', 'on a busy pedestrian street')} then they start fighting, punching each other, while a crowd of onlookers gathers around and partly blocks the view. Daytime.`),
  b_f11: S('holdout', 'fight', 'rain', '雨夜路口两人厮打', 'Rainy night: two men fight at a crossing', `Rainy night, wet reflective road. ${calm('two men', 'at a road crossing')} then they brawl, one punching the other repeatedly, both slipping. Night rain.`),
  b_f12: S('holdout', 'fight', 'day', '地下通道里一人被两人殴打', 'Underpass: two men beat a third', `${calm('three men', 'in a pedestrian underpass')} then two of them start beating the third, punching and kicking him as he covers his head. Fluorescent lights.`),
  b_p01: S('holdout', 'play', 'day', '大学生宿舍楼下嬉闹', 'University students horsing around', 'Two university students horsing around outside a dormitory, playfully grabbing each other and pretending to box, both laughing loudly. Daytime.'),
  b_p02: S('holdout', 'play', 'day', '兄妹在小区里玩闹', 'Siblings playing rough in a courtyard', 'A brother and sister play rough in a residential courtyard, chasing and playfully pushing each other, giggling. Daytime.'),
  b_p03: S('holdout', 'play', 'day', '朋友枕头大战般打闹', 'Friends having a playful pillow fight', 'A group of friends having a playful pillow fight in a park picnic, laughing and smiling. Daytime.', eye),
  b_p04: S('holdout', 'play', 'day', '情侣嬉戏追打', 'Couple teasing and play-chasing', 'A young couple teasing each other on a riverside path, she playfully swats his arm and he pretends to fight back, both laughing. Daytime.'),
  b_h01: S('holdout', 'hug', 'day', '机场接机拥抱', 'Airport arrival hug', 'At an airport arrivals hall, a man and his elderly father embrace in a long hug, people walking past. Indoor.'),
  b_h02: S('holdout', 'hug', 'day', '毕业生互相拥抱', 'Graduates hugging each other', 'Three university graduates in gowns hug each other happily in front of a campus building. Daytime.'),
  b_h03: S('holdout', 'hug', 'night', '夜里路灯下拥抱', 'Night: two friends hug under a streetlight', 'At night under a streetlight two friends hug goodbye on a sidewalk. Night.'),
  b_h04: S('holdout', 'hug', 'day', '队友进球后拥抱庆祝', 'Teammates hug to celebrate', 'Amateur football players on an outdoor pitch run together and hug to celebrate a goal, jumping. Daytime.'),
  b_d01: S('holdout', 'dance', 'day', '公园里跳交谊舞的人群', 'Ballroom dancers in a park', 'Several couples dancing ballroom style in a park pavilion, holding each other and turning. Morning.'),
  b_d02: S('holdout', 'dance', 'day', '年轻人跳街舞', 'Young people breakdancing', 'A group of young people breakdancing in a circle on a pedestrian street, one spins on the ground while others cheer. Daytime.'),
  b_d03: S('holdout', 'dance', 'day', '民族舞表演队排练', 'Folk dance troupe rehearsing', 'A folk dance group in colorful costumes rehearsing a lively dance in a square. Daytime.'),
  b_d04: S('holdout', 'dance', 'day', '双人探戈', 'Couple dancing tango', 'A couple dancing a dramatic tango on a plaza, sharp turns and dips, onlookers watching. Afternoon.', eye),
  b_e01: S('holdout', 'perform', 'day', '剧组拍摄打斗戏', 'Film crew shooting a fight scene', 'A film crew with cameras, lights and a director shoots a choreographed fight scene between two actors on a street set. Daytime.'),
  b_e02: S('holdout', 'perform', 'day', '戏曲武戏表演', 'Chinese opera martial scene on stage', 'Chinese opera performers in elaborate costumes perform an acrobatic martial fight scene on a stage, audience watching. Evening.'),
  b_e03: S('holdout', 'perform', 'day', '综合格斗擂台比赛', 'MMA match in a ring with referee', 'Two fighters in an MMA cage match with gloves, a referee in the ring and a crowd watching around the cage. Indoor arena lights.'),
  b_e04: S('holdout', 'perform', 'day', '柔道训练', 'Judo practice', 'Two people in judo uniforms practise throws on mats in a dojo, an instructor watching. Indoor.'),
  b_n01: S('holdout', 'normal', 'day', '排队等车的人', 'People queuing for a bus', 'People queuing calmly at a bus stop, some looking at phones. Daytime.'),
  b_n02: S('holdout', 'normal', 'day', '朋友边走边聊', 'Friends chatting as they walk', 'Three friends walk side by side chatting and gesturing on a pedestrian street. Daytime.'),
  c_f01: S('holdout2', 'fight', 'day', '加油站旁两名司机斗殴', 'Two drivers brawl beside a petrol station', `${calm('two drivers', 'next to the pumps at a petrol station')} then one shoves the other and they start a violent fistfight, one is punched to the ground. Daytime.`),
  c_f02: S('holdout2', 'fight', 'night', '夜间烧烤摊前多人斗殴', 'Night: several men brawl at a barbecue stall', `${calm('four men', 'at outdoor tables of a late-night barbecue stall')} then a brawl erupts, they punch and kick each other and knock over plastic chairs. Night, string lights.`),
  c_f03: S('holdout2', 'fight', 'day', '小区门口两名中年男子扭打', 'Two middle-aged men grapple at a residential gate', `${calm('two middle-aged men in jackets', 'at the gate of a residential compound')} then they grab each other by the collar and fight, punching and wrestling against the gate. Overcast day.`),
  c_f04: S('holdout2', 'fight', 'day', '公交车站两名女子厮打', 'Two women fight at a bus stop', `${calm('two women in their thirties', 'at a busy bus stop')} then they attack each other angrily, slapping, pulling hair and pushing each other to the ground. Daytime.`),
  c_f05: S('holdout2', 'fight', 'day', '地下车库三人打一人', 'Underground car park: three men beat one', `${calm('four men', 'in an underground car park')} then three of them start beating the fourth, punching and kicking him while he covers his head. Fluorescent lights.`),
  c_f06: S('holdout2', 'fight', 'day', '天桥下两名外卖员打架', 'Two delivery riders fight under a flyover', `${calm('two food delivery riders in uniforms next to their scooters', 'under a road flyover')} then they fight violently, throwing punches and shoving each other into the scooters. Daytime.`),
  c_f07: S('holdout2', 'fight', 'rain', '雨中商场门口两人互殴', 'Rain: two men fight outside a mall', `Rain. ${calm('two men holding umbrellas', 'outside a shopping mall entrance')} then they drop the umbrellas and fight hard, punching each other on the wet ground. Grey rainy day.`),
  c_f08: S('holdout2', 'fight', 'night', '夜间路口两伙人冲突', 'Night: two groups clash at a crossing', `At night under streetlights. ${calm('two groups of three men', 'at a street crossing')} then they rush at each other and fight, several punching and kicking at once. Night.`),
  c_f09: S('holdout2', 'fight', 'day', '菜场门口顾客与摊主扭打', 'Customer and stall-keeper fight at a market entrance', `${calm('a customer and a stall-keeper in an apron', 'at the entrance of a wet market')} then they shove each other hard and fight, punching and grappling among the crates. Morning.`),
  c_f10: S('holdout2', 'fight', 'day', '江滩广场两名青年打架', 'Two young men fight on a riverside plaza', `${calm('two young men', 'on a wide riverside plaza')} then they get angry and fight, one tackles the other and they keep punching on the ground. Afternoon.`, eye),
  c_p01: S('holdout2', 'play', 'day', '朋友们笑着互相挠痒推搡', 'Friends laughing, tickling and pushing', 'Three young friends on a pedestrian street laughing loudly, tickling and lightly pushing each other, clearly joking around with big smiles. Daytime.'),
  c_p02: S('holdout2', 'play', 'day', '父亲和孩子在广场假装打拳', 'Father and child pretend-boxing in a plaza', 'A father kneels and pretend-boxes slowly with his small child in a plaza, both smiling and laughing, playful and gentle. Daytime.'),
  c_p03: S('holdout2', 'play', 'day', '两个朋友玩闹式摔跤', 'Two friends play-wrestling on a lawn', 'Two friends play-wrestling on a park lawn, laughing the whole time, rolling around and getting up smiling. Daytime.'),
  c_p04: S('holdout2', 'play', 'day', '情侣嬉闹追逐', 'Couple teasing and chasing each other', 'A young couple on a riverside path, she playfully pushes him and runs, he chases her laughing, both smiling. Daytime.', eye),
  c_p05: S('holdout2', 'play', 'day', '下班后同事勾肩打闹', 'Co-workers horsing around after work', 'Two young office co-workers horsing around outside an office building, one puts the other in a joking headlock, both laughing. Evening.'),
  c_h01: S('holdout2', 'hug', 'day', '火车站接人拥抱', 'Hug when meeting at a railway station', 'At a railway station square, a young woman runs to her mother and they hug tightly, smiling. Daytime.'),
  c_h02: S('holdout2', 'hug', 'day', '老朋友见面拥抱拍背', 'Old friends hug and pat backs', 'Two old male friends meet on a sidewalk, hug and pat each other on the back, laughing. Daytime.'),
  c_h03: S('holdout2', 'hug', 'day', '比赛后队员拥抱', 'Team-mates hug after a match', 'Several basketball players on an outdoor court hug each other after winning a match, jumping and celebrating. Daytime.'),
  c_h04: S('holdout2', 'hug', 'rain', '雨中撑伞拥抱', 'Rain: a couple hugs under an umbrella', 'Light rain, a couple hugs under one umbrella on a street corner. Grey day.'),
  c_d01: S('holdout2', 'dance', 'day', '公园里跳街舞的少年', 'Young people popping dance in a park', 'A few young people practising energetic popping and locking dance moves together in a park, music playing. Daytime.'),
  c_d02: S('holdout2', 'dance', 'night', '夜晚广场舞队', 'Night: square-dance group', 'At night in a lit public square, a large group of women do synchronized square dancing. Night.'),
  c_d03: S('holdout2', 'dance', 'day', '双人拉丁舞', 'Couple dancing Latin dance', 'A couple dancing a fast Latin dance on a plaza, spinning and holding each other, people watching. Afternoon.'),
  c_e01: S('holdout2', 'perform', 'day', '商场中庭的功夫表演', 'Kung fu show in a mall atrium', 'Two performers in costume perform a choreographed kung fu fight show on a small stage in a shopping mall atrium, shoppers watching. Indoor.'),
  c_e02: S('holdout2', 'perform', 'day', '景区古装打斗表演', 'Costume swordfight show at a scenic spot', 'Actors in ancient Chinese costumes perform a staged fight with wooden props in front of a crowd of tourists at a scenic old town square. Daytime.'),
  c_e03: S('holdout2', 'perform', 'day', '拳击馆陪练', 'Boxing pad work in a gym', 'A boxing coach holds pads while a boxer throws punches in a boxing gym, other people training in the background. Indoor.'),
  c_e04: S('holdout2', 'perform', 'day', '摔跤比赛', 'Wrestling match on a mat', 'Two wrestlers in singlets compete on a wrestling mat with a referee watching, spectators around. Indoor sports hall.'),
  c_e05: S('holdout2', 'perform', 'day', '街头魔术与小品表演', 'Street comedy sketch with fake slaps', 'Two street performers act out a comedy sketch with exaggerated fake slaps and falls in front of a laughing crowd on a pedestrian street. Daytime.', eye),
  d_f01: S('holdout3', 'fight', 'day', '医院门口两名家属推搡互殴', 'Two relatives brawl outside a hospital entrance', `${calm('two men in their forties', 'outside a hospital entrance with an ambulance parked nearby')} then they start shoving and punching each other furiously, one is pushed against a pillar. Daytime.`),
  d_f02: S('holdout3', 'fight', 'night', '夜间网吧门口三人斗殴', 'Night: three young men fight outside an internet café', `At night under a glowing shop sign. ${calm('three young men', 'outside an internet café')} then two of them attack the third, punching and kicking him while he swings back. Night.`),
  d_f03: S('holdout3', 'fight', 'day', '工地边两名工人打架', 'Two construction workers fight beside a site', `${calm('two construction workers in hard hats and hi-vis vests', 'beside a construction site fence')} then they throw down their hard hats and fight, punching and wrestling on the dusty ground. Daytime.`),
  d_f04: S('holdout3', 'fight', 'day', '公园长椅旁两名老人推打', 'Two elderly men shove and hit by a park bench', `${calm('two elderly men', 'next to a park bench under trees')} then they shove each other hard and start hitting each other with fists. Morning.`),
  d_f05: S('holdout3', 'fight', 'day', '商场停车场入口女子与男子厮打', 'Woman and man grapple at a mall car-park entrance', `${calm('a woman and a man', 'at a shopping mall car-park entrance ramp')} then they grab each other and fight violently, slapping, pulling and shoving. Daytime.`, eye),
  d_f06: S('holdout3', 'fight', 'rain', '雨夜出租车旁司机与乘客互殴', 'Rainy night: taxi driver and passenger fight', `Rainy night. ${calm('a taxi driver and a passenger', 'next to a parked taxi')} then they start a fistfight in the rain, one is punched against the car door. Wet street, night.`),
  d_f07: S('holdout3', 'fight', 'crowd', '步行街五人以上群殴', 'Pedestrian street: a brawl of five or more people', `${calm('six young men', 'in the middle of a busy pedestrian street')} then a mass brawl breaks out, several pairs punching and kicking, people scattering. Afternoon.`),
  d_f08: S('holdout3', 'fight', 'day', '学校操场边两名成年人打架', 'Two adult men fight at the edge of a sports ground', `${calm('two adult men in tracksuits', 'at the edge of a public sports ground running track')} then they fight hard, punching and tackling each other onto the track. Daytime.`),
  d_f09: S('holdout3', 'fight', 'day', '外卖柜前两人扭打倒地', 'Two men grapple to the ground at parcel lockers', `${calm('two men', 'in front of a row of parcel lockers in a residential compound')} then they grab each other, punch and fall to the ground still fighting. Daytime.`),
  d_f10: S('holdout3', 'fight', 'night', '夜间加油站便利店前一人遭多人殴打', 'Night: several men beat one outside a petrol-station shop', `At night under bright canopy lights. ${calm('four men', 'outside a petrol-station convenience shop')} then three of them beat the fourth, punching him to the ground and kicking. Night.`),
  d_f11: S('holdout3', 'fight', 'day', '地铁车厢连接处两人打架', 'Two men fight in a metro carriage', `${calm('two men standing', 'inside a metro train carriage')} then they start a violent fight, punching each other against the doors while other passengers back away. Interior, daytime.`),
  d_p01: S('holdout3', 'play', 'day', '两个男生用书包互相轻打嬉闹', 'Two young men playfully swatting each other with backpacks', 'Two young men on a campus path laughing and playfully swatting each other with their backpacks, clearly joking. Daytime.'),
  d_p02: S('holdout3', 'play', 'day', '兄弟在沙滩上闹着玩摔跤', 'Brothers play-wrestling on a beach', 'Two teenage brothers play-wrestling on a sandy riverside beach, laughing, falling into the sand and getting up smiling. Daytime.'),
  d_p03: S('holdout3', 'play', 'day', '朋友们打水仗', 'Friends having a water fight', 'A group of friends in a park splashing each other with water bottles, running and laughing in a playful water fight. Summer daytime.'),
  d_p04: S('holdout3', 'play', 'day', '朋友假装拳击比划、哈哈大笑', 'Friends shadow-boxing at each other, laughing', 'Two friends on a sidewalk pretend-boxing in slow motion without touching, both laughing loudly. Evening.', eye),
  d_h01: S('holdout3', 'hug', 'day', '比赛结束后两名选手拥抱', 'Two runners hug at a race finish', 'Two runners in race bibs hug each other after crossing the finish line of a city marathon, exhausted and happy. Morning.'),
  d_h02: S('holdout3', 'hug', 'day', '老夫妇在公园拥抱', 'Elderly couple hugging in a park', 'An elderly couple hug warmly on a park path under autumn trees. Daytime.'),
  d_h03: S('holdout3', 'hug', 'night', '夜晚车站送别拥抱', 'Night: farewell hug at a bus station', 'At night at a long-distance bus station, a young man and his father hug goodbye next to a bus. Night.'),
  d_h04: S('holdout3', 'hug', 'day', '一群同学集体拥抱', 'Classmates in a group hug', 'Five young adults in graduation clothes on a campus lawn come together in a tight group hug, smiling. Daytime.'),
  d_e01: S('holdout3', 'perform', 'day', '公园里的太极推手练习', 'Tai chi push-hands practice in a park', 'Two people practise tai chi push-hands slowly in a park, hands touching, other elderly people practising nearby. Morning.'),
  d_e02: S('holdout3', 'perform', 'day', '庙会上的舞狮与武术表演', 'Lion dance and martial-arts show at a temple fair', 'At a busy temple fair, performers do a lion dance and a choreographed martial-arts duel in front of a crowd. Daytime.'),
  d_e03: S('holdout3', 'perform', 'day', '击剑馆击剑训练', 'Fencing practice in a club', 'Two fencers in white suits and masks fence on a piste in a fencing club, a coach watching. Indoor.'),
  d_e04: S('holdout3', 'perform', 'day', '舞台上的话剧打斗场面', 'Stage play fight scene in a theatre', 'Two actors perform a choreographed fight scene in a stage play inside a theatre, an audience seated in the dark. Indoor stage lights.'),
  d_d01: S('holdout3', 'dance', 'day', '公园里扭秧歌', 'Yangge folk dancing in a park', 'A group of people in red outfits doing Chinese yangge folk dance with fans in a park square, drums playing. Daytime.'),
  d_d02: S('holdout3', 'dance', 'night', '夜间广场上的双人摇摆舞', 'Night: couple swing dancing in a square', 'At night in a lit square, a couple swing dancing energetically, spinning and pulling each other. Night.'),
};

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const token = fs.readFileSync(process.argv[2], 'utf8').trim();
  const api = async (url, body) => {
    for (let a = 1; ; a++) {
      try {
        const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
        return await r.json();
      } catch (e) { if (a >= 5) return { error: String(e) }; await new Promise((r) => setTimeout(r, 3000 * a)); }
    }
  };
  fs.mkdirSync(RAW, { recursive: true });
  const want = process.argv.slice(3);
  await Promise.all(Object.entries(SEQUENCES).filter(([k]) => !want.length || want.includes(k)).map(async ([k, s], n) => {
    await new Promise((r) => setTimeout(r, n * 1500));
    const dir = path.join(OUT, k), mp4 = path.join(RAW, `${k}.mp4`);
    if (fs.existsSync(path.join(dir, 'index.json'))) return console.log('skip', k);
    if (!fs.existsSync(mp4)) {
      const jobFile = `${mp4}.job`;
      const job = fs.existsSync(jobFile) ? JSON.parse(fs.readFileSync(jobFile, 'utf8')) : await api('https://api.x.ai/v1/videos/generations', { model: 'grok-imagine-video', prompt: s.p, duration: 8 });
      if (!job.request_id) return console.log('fail', k, JSON.stringify(job).slice(0, 300));
      fs.writeFileSync(jobFile, JSON.stringify(job));
      let v;
      for (let i = 0; i < 160; i++) {
        await new Promise((r) => setTimeout(r, 6000 + n * 200));
        v = await api(`https://api.x.ai/v1/videos/${job.request_id}`);
        if (v.status === 'done' || v.status === 'failed' || v.status === 'expired') break;
      }
      if (!v?.video?.url) return console.log('fail', k, JSON.stringify(v).slice(0, 300));
      for (let a = 1; a <= 4; a++) { try { fs.writeFileSync(mp4, Buffer.from(await (await fetch(v.video.url)).arrayBuffer())); break; } catch { if (a === 4) return console.log('fail download', k); await new Promise((r) => setTimeout(r, 4000)); } }
    }
    fs.mkdirSync(dir, { recursive: true });
    execFileSync('nice', ['-n', '19', 'ffmpeg', '-loglevel', 'error', '-y', '-i', mp4, '-vf', 'fps=2,scale=848:-2', '-q:v', '4', '-frames:v', '16', '-start_number', '0', path.join(dir, 'f%02d.jpg')]);
    const frames = fs.readdirSync(dir).filter((f) => /^f\d+\.jpg$/.test(f)).sort();
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', path.join(dir, frames[Math.min(10, frames.length - 1)]), '-vf', 'scale=240:-2', '-q:v', '6', path.join(dir, 'thumb.jpg')]);
    fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ title: { zh: s.zh, en: s.en }, split: s.split, label: s.label, cond: s.cond, camera: `C0${(n % 9) + 1}`, interval: 0.5, thumb: 'thumb.jpg', prompt: s.p,
      source: { zh: 'xAI Grok Imagine 生成的 8 秒视频，每秒取 2 帧（scripts/gen-sequences.mjs），非真实监控。', en: '8-second xAI Grok Imagine video, 2 frames/s (scripts/gen-sequences.mjs); not real surveillance.' }, frames }, null, 1));
    console.log('ok', k, frames.length, 'frames');
  }));
}
