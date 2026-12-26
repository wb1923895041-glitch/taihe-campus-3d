import type { Line } from './talk';
import type { Mission, Spot } from './missions';

/* A story to play through: the campus radio is to go on the air again. Everybody in it is made up, none is a pupil or a teacher of the school. What is
   said about real buildings comes from layout.ts and research/README.md. */
/** who gives a job out and what is said about it; `call`: he rings up as soon as the job is open; `hour`: it is played at that time of the day */
export type Tale = { who: string; call?: Line[]; open: Line[]; end?: Line[]; hour?: number };

export const STORY: Mission[] = [
  { id: 'radio', name: '重开校园电台', brief: '小满想让停播的校园电台重新开张，先把散在公园里的旧喇叭找回来。', start: [212, 330], credit: 40, open: true, tale: { who: 'man',
    call: [['man', '喂，是新来的同学吗？我是小满，在公园喷泉南边。'], ['man', '我想把校园电台重新办起来，正缺一个跑得快的人！过来聊聊？'], ['me', '好，我这就来。']],
    open: [['man', '你来啦！校园电台停播好久了，我想让它重新响起来。'], ['me', '听着挺有意思，我能帮什么？'], ['man', '旧喇叭搬家的时候丢在公园里了，一共五只。'], ['man', '你帮我找回来，拿到综合楼门前，我先过去等你！']],
    end: [['man', '太好了，电台算是有嗓子了！'], ['man', '不过调音台还没到，等我消息。']] }, steps: [
    { do: 'collect', at: [[206, 318], [178, 291], [193, 304], [172, 328], [204, 281]], say: '找回公园里的旧喇叭' },
    { do: 'talk', to: [197, 266], who: 'man', say: '把喇叭送到综合楼门前', lines: [['man', '一只不少！你跑得可真快。'], ['me', '小事一桩。下一步呢？'], ['man', '订的调音台今天送到，到时候我给你打电话。']] }] },

  { id: 'van', name: '跟住那辆面包车', brief: '送货的面包车把调音台又拉走了。开车跟上去，别跟丢，也别贴太近。', start: [72, 333], needs: 'radio', credit: 70, open: true, tale: { who: 'man',
    call: [['man', '出事了！送货的面包车没卸调音台就开走了，电话也打不通！'], ['man', '我在西大门里面，你快来，开车去追！']],
    open: [['man', '就是那辆黄色的面包车，刚拐上国泰路往南走。'], ['me', '电话打不通，那只能跟着它了。'], ['man', '别按喇叭硬拦，路上危险。跟着它，等它停下来再跟师傅说。']],
    end: [['man', '调音台到手！你是我们台的大功臣！']] }, steps: [
    { do: 'ride', what: 'car', say: '找一辆车坐进去（按 F）' }, { do: 'go', to: [10, 345], r: 8, ride: true, say: '从西大门开上国泰路' },
    { do: 'tail', far: 330, say: '跟住黄色面包车', lines: [['me', '看到了，就是它。不能太近，也不能跟丢。']] },
    { do: 'talk', to: 'van', who: 'driver', say: '下车，和面包车师傅说一声', lines: [['me', '师傅！您车上还有我们学校的调音台！'], ['driver', '哎呀，真是！我说怎么多了一箱，手机还静音了。'], ['driver', '对不住对不住，这就给你搬上车。']] },
    { do: 'go', to: [62, 338], r: 7, ride: true, say: '开车把调音台送回西大门内', lines: [['me', '小满，东西拿到了，我这就回来。']] }] },

  { id: 'fix', name: '老唐的修车铺', brief: '校门对面的修车铺忙不过来，替老唐接送两位客人的车。慢一点，别磕着。', start: [-3.5, 352], needs: 'radio', limit: 260, credit: 65, open: true, bonus: { kind: 'gentle', most: 0, text: '一次都不磕碰' }, tale: { who: 'tang',
    open: [['tang', '小伙伴，会开车不？我这儿一个人忙不过来。'], ['me', '会开，要去哪儿？'], ['tang', '北边路口有位客人等着用车，门里那辆修好了，你给送过去。'], ['tang', '再把客人捎到东大门。记住，稳当比快要紧！']],
    end: [['tang', '车没磕着，人也送到了，行，是个靠谱的。'], ['tang', '以后车坏了找我，不收你钱。']] }, steps: [
    { do: 'ride', what: 'car', say: '坐进修好的车（按 F）' },
    { do: 'pick', to: [19, 150], foot: [29.5, 150], who: ['lin'], say: '沿国泰路往北，接上林姐', lines: [['lin', '是老唐让你来的吧？开得还挺稳。'], ['lin', '我去东大门，在观音堂街那边，从学校北路穿过去就行。'], ['me', '好嘞，坐稳了。']] },
    { do: 'drop', to: [372, 261.5], r: 7, say: '穿过校园北路，把林姐送到东大门', lines: [['lin', '到啦！谢谢你，回头我跟老唐夸夸你。']] }] },

  { id: 'rival1', name: '国泰路新人赛', brief: '阿树的车队在国泰路上约赛：往南掉头再跑回来，三辆车里拿到前两名就算过关。', start: [58, 330], needs: 'van', credit: 80, open: true, tale: { who: 'shu',
    call: [['shu', '听说你把面包车给跟住了？车开得不错嘛。'], ['shu', '我是阿树，车队的。来西大门里面找我，敢不敢跑一场？']],
    open: [['shu', '哟，真来了。规矩简单：往南跑，前面掉头，先回到校门口的赢。'], ['me', '奖品是什么？'], ['shu', '进前两名，我把功放借给你们电台。'], ['shu', '路上有别的车，躲着点，谁撞谁丢人。']],
    end: [['shu', '可以啊！功放你拿走，不过下次我可要动真格的。']] }, steps: [
    { do: 'ride', what: 'car', say: '找一辆快车（按 F），旁边就有跑车' }, { do: 'race', course: 'short', n: 2, pace: [20.5, 19], need: 2, say: '开到国泰路上的起点' }] },

  { id: 'tour', name: '带新同学逛校园', brief: '两位新同学想看看学校里的老东西。带他们走一圈，走太快他们会跟不上。', start: [240, 336], needs: 'radio', credit: 55, tale: { who: 'nuo',
    open: [['nuo', '同学你好！我是诺诺，他叫小七，我们今天第一天来。'], ['qi', '听说这个学校里有座很老的戏楼，还有古桥？'], ['me', '有啊，跟我走，我带你们看。'], ['nuo', '太好了！你慢一点，我们怕跟丢。']],
    end: [['nuo', '一上午就认识了大半个学校，谢谢你！'], ['qi', '电台要是招人，记得叫上我们呀。']] }, steps: [
    { do: 'lead', to: [206, 317.5], who: ['nuo', 'qi'], from: [240, 336], say: '带他们去公园的喷泉', lines: [['qi', '好大的喷泉！夏天坐这儿肯定凉快。']] },
    { do: 'lead', to: [135.75, 319.7], who: ['nuo', 'qi'], from: [206, 317.5], say: '带他们走上状元湖的石拱桥', lines: [['me', '这湖是老城护城河留下的一段，桥有三个孔。'], ['nuo', '那边水里还有座绿瓦的亭子！']] },
    { do: 'lead', to: [299, 263.5], who: ['nuo', 'qi'], from: [135.75, 319.7], say: '带他们去校园北路的花戏楼', lines: [['me', '花戏楼，1836 年山西商人建的会馆，是县里的文物。'], ['qi', '快两百年了！比学校还老一百岁呢。']] }] },

  { id: 'rival2', name: '两头掉头决胜赛', brief: '阿树动真格了：南北各掉一次头，全程一千四百多米，必须拿第一。', start: [60, 326], needs: 'rival1', credit: 120, open: true, tale: { who: 'shu',
    call: [['shu', '歇够了没？这回南边北边各掉一次头，跑全程。'], ['shu', '你要是第一，天线我亲自帮你们装。老地方见！']],
    open: [['shu', '这次来了四个人，都不是省油的灯。'], ['me', '那就看谁掉头掉得漂亮。'], ['shu', '直道用氮气，进弯先刹车。别说我没教过你！']],
    end: [['shu', '服了，第一是你的。走，装天线去！']] }, steps: [
    { do: 'ride', what: 'car', say: '找一辆快车（按 F），跑车最合适' }, { do: 'race', course: 'long', n: 3, pace: [23, 21.5, 20], need: 1, say: '开到国泰路上的起点' }] },

  { id: 'onair', name: '今晚开播', brief: '天黑就要开播，人还没齐。五分钟内开车把三个人接到集会广场。', start: [214, 340], needs: 'rival2', limit: 300, credit: 150, open: true, tale: { who: 'man', hour: 19.4,
    call: [['man', '喇叭、调音台、功放、天线，全齐了！今晚就开播！'], ['man', '可是大家都堵在路上，你能开车把他们接来吗？我在集会广场西头等你。']],
    open: [['man', '还有五分钟就要开播，阿树、林姐和诺诺都还没到！'], ['me', '告诉我他们在哪儿，我去接。'], ['man', '阿树在西大门外，林姐在南边路口，诺诺在北边路口。'], ['man', '全靠你了，快去快回！']],
    end: [['man', '各位同学晚上好，这里是重新开播的校园电台！'], ['shu', '哈哈，真响起来了！'], ['man', '第一首歌，送给那个满城跑的人。谢谢你！']] }, steps: [
    { do: 'ride', what: 'car', say: '找一辆车坐进去（按 F）' },
    { do: 'pick', to: [9, 372], foot: [-1, 374], who: ['shu'], say: '到西大门外接阿树', lines: [['shu', '可算来了！油门踩起来，时间不等人！']] },
    { do: 'pick', to: [9, 500], foot: [-1, 502], who: ['lin'], say: '往南，接上林姐', lines: [['lin', '我带了一大袋橘子，给大家润润嗓子。']] },
    { do: 'pick', to: [19, 215], foot: [29.5, 215], who: ['nuo'], say: '掉头往北，接上诺诺', lines: [['nuo', '我把主持稿背下来了，好紧张！'], ['shu', '紧张什么，有我们呢。']] },
    { do: 'drop', to: [226, 341], r: 8, say: '赶回集会广场', show: true, lines: [['nuo', '到了到了！还来得及！']] }] },
];

/** where somebody may want to go: the place, where a car stops there and where people wait */
export const STOPS: { name: string; car: Spot; foot: Spot }[] = [
  { name: '国泰路南边路口', car: [9, 560], foot: [-1, 561] }, { name: '国泰路南段', car: [9, 460], foot: [-1, 461] }, { name: '西大门外', car: [9, 345], foot: [-1, 346] },
  { name: '国泰路北段', car: [19, 190], foot: [29.5, 190] }, { name: '国泰路北边路口', car: [19, 70], foot: [29.5, 70] }, { name: '集会广场', car: [262, 341], foot: [262, 336] }, { name: '东大门', car: [372, 261.5], foot: [371, 265.5] }, { name: '西大门内广场', car: [66, 337], foot: [66, 331.5] },
];
