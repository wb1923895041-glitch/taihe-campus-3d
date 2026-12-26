import type { Line } from './talk';
import type { Mission, Spot } from './missions';

/* The story to play through, chapter by chapter: 《陌生频率》. Somebody nobody knows rings up and sets people running, and what he wants comes out bit by
   bit. Everybody and everything in it is made up; none is a pupil or a teacher of the school and nothing of the kind has happened there. What is said about
   real buildings comes from layout.ts and research/README.md. Every chapter has a clock or somebody to catch, one turn nobody expects and something to decide,
   and is taken up again at the step where it went wrong. */
/** who gives a job out and what is said about it. call: he rings up as soon as the job is open; now: whoever answers is in the middle of it, with nobody to
    go and see first; open: the scene at the place where it starts; end: said when it is over; hour: it is played at that time of the day */
export type Tale = { who: string; call?: Line[]; now?: boolean; open?: Line[]; end?: Line[]; hour?: number; /** nobody is about but those of the story */ alone?: boolean };

export const STORY: Mission[] = [
  { id: 'c1', name: '第一章　陌生来电', brief: '一个不认识的号码打来：有人正把学校的旧铁箱运出城。', start: [62, 333], credit: 60, open: true, tale: { who: 'voice', now: true, hour: 15.6,
    end: [['man', '等等，这上面写着：“最后一期，不要播。”'], ['voice', '今晚八点，综合楼的灯会亮。想知道为什么，就别迟到。']] }, steps: [
    { do: 'ride', what: 'car', say: '跳上旁边的跑车（按 F）', lines: [['voice', '别挂。校门外那辆黄色面包车，一分钟后就出城。'], ['voice', '车上有只旧铁箱，是你们学校的。现在只有你追得上。'], ['me', '你是谁？'], ['voice', '先上车。']] },
    { do: 'go', to: [10, 345], r: 9, ride: true, say: '冲出西大门，左转上国泰路' },
    { do: 'close', ahead: 48, far: 460, pace: 18, hold: 10, say: '贴到面包车后面，逼他靠边', lines: [['voice', '就是它。贴上去，让他从后视镜里看见你。']],
      beats: [{ at: 0.3, surge: 3.2, lines: [['me', '他看见我了，在加速！']] }, { at: 0.7, surge: 2.6, lines: [['voice', '别松油门，他撑不了多久。']] }], end: [['me', '他打转向灯了，要停！']] },
    { do: 'talk', to: 'van', who: 'driver', say: '下车（按 F），问问面包车师傅', lines: [['driver', '别追了别追了！我就是个送货的！'], ['me', '这箱子是我们学校的，谁让你拉走的？'], ['driver', '不知道啊，电话里说的，五分钟内出城，给双倍运费。'], ['driver', '喏，就是这个号码，你看。'], ['me', '……这就是刚才打给我的那个号码。'], ['driver', '啊？那他让我跑，又让你追？']] },
    { do: 'choose', key: 'box', ask: '箱子没有上锁，里面有东西在响', sec: 9, say: '决定怎么处理箱子', options: [
      { text: '打开看看', value: 'open', lines: [['me', '一盘老磁带，还有一台收音机，自己开着。'], ['voice', '你打开了。那就跑快一点，保安已经知道了。']] },
      { text: '不碰它，先带回去', value: 'shut', lines: [['me', '算了，来路不明的东西，先带回去。'], ['voice', '沉得住气，很好。不过校门口还有人等着你。']] }] },
    { do: 'go', to: [62, 338], r: 7, ride: true, say: '带着箱子开回西大门', lines: [['me', '小满，我手上有只怪箱子，你在哪儿？'], ['man', '我在综合楼门口。箱子？什么箱子？', 1]] },
    { do: 'alarm', stars: 2, say: '有人打匿名电话举报：“刚进门的那个学生偷了一只铁箱”', when: ['box', 'open'] }, { do: 'alarm', stars: 1, say: '有人打匿名电话举报：“刚进门的那个学生偷了一只铁箱”', when: ['box', 'shut'] },
    { do: 'escape', say: '甩开保安，别让箱子被收走' },
    { do: 'talk', to: [197, 266], who: 'man', say: '把箱子带给综合楼门口的小满', lines: [['man', '你跑得满头汗，出什么事了？'], ['me', '不是你托人打电话，叫我去追箱子的吗？'], ['man', '我？我没给谁打过电话啊。号码我看看。'], ['man', '这是以前校园电台的热线！停用二十多年了。'], ['me', '停用的号码，怎么会打给我？']] }] },

  { id: 'c2', name: '第二章　熄灯以后', brief: '晚上八点，停播多年的电台亮起了灯。避开巡夜的保安，上楼看看是谁。', start: [206, 316], needs: 'c1', credit: 80, sneak: true, tale: { who: 'man', hour: 20.2, alone: true,
    call: [['man', '灯真的亮了！综合楼二楼，电台那一间！', 1], ['man', '我在公园喷泉旁边盯着，你快来，别走大路。', 1]],
    open: [['man', '你看，二楼。那间屋子锁了二十多年，钥匙早就没了。'], ['me', '有人在里面。'], ['man', '今晚巡夜的保安多了一倍，像是有人特意提醒过他们。'], ['man', '我在这儿看着大门。你进去，被发现就赶紧躲。']],
    end: [['voice', '你、小满、小七，人快到齐了。'], ['voice', '明天有位客人要用车。把箱子带上，她会认得它。']] }, steps: [
    { do: 'go', to: [193, 303], r: 2.6, say: '避开保安的视线，穿过公园' },
    { do: 'go', to: [197, 267], r: 2.6, say: '摸到综合楼门前' },
    { do: 'room', id: 'zonghe', kind: 'office', f: 1, rack: true, say: '上二楼，进亮着灯的那间屋子' },
    { do: 'rest' },
    { do: 'hear', say: '屋里没有人，听听发射机里在说什么', lines: [['me', '没有人……可发射机还是热的。'], ['voice', '慢了一步。往窗外看。'], ['me', '楼下有个黑影！']] },
    { do: 'choose', key: 'note', ask: '黑影要跑了', sec: 6, say: '追，还是先看看桌上', options: [
      { text: '马上追下去', value: 'run', lines: [['me', '站住！']] },
      { text: '先拿走桌上的本子', value: 'note', lines: [['me', '值班本？最后一页只写了四个字：稳当要紧。']] }] },
    { do: 'flee', when: ['note', 'run'], who: 'shade', from: [186, 262], ways: [[178, 291], [193, 303], [172, 328], [135.7, 319.7], [92, 330]], head: 13, goal: '离西大门', shout: ['糟了！', '别过来！', '不是你想的那样！', '你怎么跑这么快！'], say: '下楼，追上那个黑影' },
    { do: 'flee', when: ['note', 'note'], who: 'shade', from: [178, 271], ways: [[178, 291], [193, 303], [172, 328], [135.7, 319.7], [92, 330]], head: 20, goal: '离西大门', shout: ['糟了！', '别过来！', '不是你想的那样！', '你怎么跑这么快！'], say: '下楼，追上那个黑影' },
    { do: 'talk', to: 'runner', who: 'qi', say: '他跑不动了，问个明白', lines: [['qi', '呼……不跑了，不跑了！我叫小七，不是坏人！'], ['me', '半夜在电台里开灯的是你？'], ['qi', '是你发短信叫我来的啊！“八点开灯，有人来就跑。”'], ['me', '我？我根本不认识你。'], ['qi', '你自己看，是不是你的号码。'], ['me', '……真是我的号码。']] },
    { do: 'choose', key: 'qi', ask: '小七说的能信吗？', sec: 10, say: '决定要不要带上小七', options: [
      { text: '信他，一起查', value: 'yes', lines: [['me', '有人在耍我们俩。一起把他找出来。'], ['qi', '算我一个！我知道他还联系过谁。']] },
      { text: '不信，让他回去', value: 'no', lines: [['me', '你先回去，这事别跟别人说。'], ['qi', '好吧……不过你要小心，他什么都知道。']] }] }] },
];

/** where somebody may want to go: the place, where a car stops there and where people wait */
export const STOPS: { name: string; car: Spot; foot: Spot }[] = [
  { name: '国泰路南边路口', car: [9, 560], foot: [-1, 561] }, { name: '国泰路南段', car: [9, 460], foot: [-1, 461] }, { name: '西大门外', car: [9, 345], foot: [-1, 346] },
  { name: '国泰路北段', car: [19, 190], foot: [29.5, 190] }, { name: '国泰路北边路口', car: [19, 70], foot: [29.5, 70] }, { name: '集会广场', car: [262, 341], foot: [262, 336] }, { name: '东大门', car: [372, 261.5], foot: [371, 265.5] }, { name: '西大门内广场', car: [66, 337], foot: [66, 331.5] },
];
