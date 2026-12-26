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

  { id: 'c2', name: '第二章　熄灯以后', brief: '晚上八点，停播多年的电台亮起了灯。避开巡夜的保安，上楼看看是谁。', start: [172, 328], needs: 'c1', credit: 80, sneak: true, tale: { who: 'man', hour: 20.2, alone: true,
    call: [['man', '灯真的亮了！综合楼二楼，电台那一间！', 1], ['man', '我在公园石拱桥东头盯着，你快来，别走大路。', 1]],
    open: [['man', '你看，二楼。那间屋子锁了二十多年，钥匙早就没了。'], ['me', '有人在里面。'], ['man', '今晚巡夜的保安多了一倍，像是有人特意提醒过他们。'], ['man', '我在这儿看着大门。夜里静，一跑起来老远就听得见，慢慢走。']],
    end: [['voice', '你、小满、小七，人快到齐了。'], ['voice', '明天有位客人要用车。把箱子带上，她会认得它。']] }, steps: [
    { do: 'go', to: [178, 291], r: 2.6, say: '避开保安，穿过公园（别跑，会被听见）' },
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

  { id: 'c3', name: '第三章　替人送客', brief: '南边路口有位客人，她认得那只箱子。可是有辆灰色轿车也在等她。', start: [62, 333], needs: 'c2', credit: 90, open: true, tale: { who: 'voice', now: true, hour: 15.2,
    end: [['shu', '喂，我叫阿树。你们在查的那个号码，我知道是谁办的。', 1], ['shu', '想知道？晚上到西大门来，跑赢我再说。', 1]] }, steps: [
    { do: 'ride', what: 'car', say: '带上箱子，坐进跑车（按 F）', lines: [['voice', '南边路口，穿深色外套的客人，姓林。'], ['me', '你到底想干什么？'], ['voice', '你见到她，就明白一半了。']] },
    { do: 'pick', to: [9, 480], foot: [-1, 482], who: ['lin'], say: '出西大门往南，接上林姐', lines: [['lin', '你车上……有只旧铁箱？'], ['me', '您认得它？'], ['lin', '先开车，掉头往北。后面那辆灰车跟了我一上午。']] },
    { do: 'go', to: [19.45, 440], r: 9, ride: true, say: '掉头，开上往北的车道' },
    { do: 'shake', hold: 3, say: '甩掉后面的灰色轿车', lines: [['lin', '他跟上来了！']], end: [['lin', '看不见他了。你这车开得，比当年的他还野。'], ['me', '当年的他？'], ['lin', '……没什么。去东大门吧，从校园北路穿过去。']] },
    { do: 'drop', to: [372, 261.5], r: 7, say: '开进学校，穿过校园北路，送林姐到东大门', lines: [['lin', '就到这儿。那只箱子，能给我吗？'], ['lin', '里面那盘磁带，是我录的。']] },
    { do: 'choose', key: 'tape', ask: '林姐想要那只箱子', sec: 12, say: '决定箱子给不给林姐', options: [
      { text: '把箱子交给她', value: 'give', lines: [['me', '东西本来就是您的，拿好。'], ['lin', '谢谢。二十多年了，我都不敢听它。']] },
      { text: '先问清楚再说', value: 'keep', lines: [['me', '有人拿它指挥我们跑来跑去，我得先弄明白。'], ['lin', '也好。等你弄明白了，替我问他一句：为什么没播？']] }] },
    { do: 'hear', say: '小满打来电话', lines: [['man', '查到了！值班表上有两个主持人，一个姓林！', 1], ['me', '她刚下我的车。另一个是谁？'], ['man', '名字被墨水涂掉了……', 1]] }] },

  { id: 'c4', name: '第四章　跑赢再说', brief: '阿树知道是谁办的那个号码。条件只有一个：在国泰路上跑赢他。', start: [58, 330], needs: 'c3', credit: 100, open: true, tale: { who: 'shu', hour: 19.6,
    call: [['shu', '我在西大门里面。车都热好了，就等你。', 1]],
    open: [['shu', '规矩简单：往南跑，前面掉头，先回到校门口的赢。'], ['me', '我赢了，你就告诉我号码是谁办的？'], ['shu', '一个字都不瞒你。'], ['shu', '路上有别的车，躲着点，谁撞谁丢人。']],
    end: [['tang', '……你们终于打过来了。', 1], ['tang', '今晚有雨，信号会很好。有本事，就从天上来找我。', 1]] }, steps: [
    { do: 'ride', what: 'car', say: '坐进跑车（按 F）' },
    { do: 'race', course: 'short', n: 2, pace: [20, 18.5], need: 1, say: '开到国泰路上的起点' },
    { do: 'go', to: [62, 338], r: 7, ride: true, say: '开回西大门里面，找阿树兑现', lines: [['shu', '行，愿赌服输。回校门里说。', 1]] },
    { do: 'talk', to: [66, 331], who: 'shu', say: '下车，听阿树怎么说', lines: [['me', '说吧，是谁？'], ['shu', '别急。你先回拨那个号码试试。'], ['me', '……等等，铃声是从你口袋里响的！'], ['shu', '别看我！这手机是今天早上有人塞给我的！'], ['shu', '他说你一定会打回来，让我替他接着。'], ['me', '谁？'], ['shu', '对面修车铺的老唐。']] },
    { do: 'hear', when: ['note', 'note'], say: '想起值班本上的字', lines: [['me', '老唐……他修车时总说“稳当要紧”。'], ['me', '值班本最后一页，就是这四个字！']] },
    { do: 'choose', key: 'shu', ask: '阿树：我也想知道他图什么，带我一个？', sec: 10, say: '决定带不带阿树', options: [
      { text: '一起来，正缺个会开车的', value: 'yes', lines: [['shu', '够意思！天上的归你，地上的归我。']] }, { text: '你先把手机给我', value: 'no', lines: [['shu', '拿去。不过你会需要我的，信不信？']] }] }] },

  { id: 'c5', name: '第五章　雨夜追信号', brief: '老唐带着一台发射机不见了。雨夜里，只有从天上才找得到他的信号。', start: [318, 126], needs: 'c4', credit: 110, open: true, limit: 330, air: { hour: 20.6, weather: 'drizzle' }, tale: { who: 'man', hour: 20.6,
    call: [['man', '收音机里又有声音了！他在移动，地面上测不准！', 1], ['man', '运动场西边停着一架直升机，你快过去！', 1]],
    open: [['man', '接收机给你绑好了。天上有四个地方信号最强，飞过去就能锁定。'], ['me', '要是没追上呢？'], ['man', '他说播完今晚就把机器拆了。雨越来越大，抓紧！']],
    end: [['tang', '戏楼的灯，我给你们留着。都来吧，带上她。', 1]] }, steps: [
    { do: 'heli', say: '坐进直升机（按 F），空格升空' },
    { do: 'rings', count: 2, say: '穿过光环，锁定信号', lines: [['tang', '各位听众，这里是一个没有名字的电台。', 1], ['tang', '二十多年前的今天，有一期节目没有播出去。', 1]] },
    { do: 'rings', count: 2, say: '还差两处，信号越来越近', lines: [['man', '锁定一半了！他在校园里，一直没离开过！', 1], ['tang', '那天我跟她吵了一架，把带子锁进了箱子。', 1]] },
    { do: 'go', to: [340, 263], r: 24, say: '信号在校园北路！跳伞或降落过去', lines: [['man', '找到了！校园北路，花戏楼那一带！', 1], ['me', '看到了，那里亮着灯。']] }] },

  { id: 'c6', name: '第六章　戏楼下的人', brief: '花戏楼的灯亮着。绕开巡夜的保安，去见那个打电话的人。', start: [340, 263], needs: 'c5', credit: 110, sneak: true, tale: { who: 'qi', hour: 21, alone: true,
    call: [['qi', '我和小满到了，在校园北路上。你快过来！', 1]],
    open: [['qi', '保安正在挨个儿清场，我们一起走太显眼。'], ['me', '我先过去。你们看见他出来，就喊我。'], ['qi', '他要是又跑呢？'], ['me', '那就再追一次。']],
    end: [['tang', '那台发射机还能用。明晚八点，来帮我播完最后一期吧。']] }, steps: [
    { do: 'go', to: [318, 263], r: 2.6, say: '贴着路边，躲开巡夜的保安' },
    { do: 'go', to: [299, 263.5], r: 2.6, say: '摸到花戏楼前' },
    { do: 'rest' },
    { do: 'flee', who: 'tang', from: [287, 262], ways: [[262, 266], [240, 266], [208, 268], [204, 281], [193, 303], [172, 328]], head: 11, goal: '离石拱桥', shout: ['还是来了……', '别追，我这把年纪了！', '你跟我当年一样倔！'], say: '他要走，追上老唐', lines: [['me', '老唐！别走！']] },
    { do: 'talk', to: 'runner', who: 'tang', with: ['lin'], say: '问问老唐，为什么', lines: [['tang', '行了，跑不动了。稳当要紧，稳当要紧。'], ['me', '电话是你打的，短信也是你发的。为什么要耍我们？'], ['tang', '一个电台，要有人跑腿，有人懂机器，有人写稿，还要有人敢开快车。'], ['tang', '我一个人凑不齐，只好让你们自己撞到一起。'], ['lin', '那箱子呢？你让人把它拉走，又让他追回来？'], ['tang', '……我想看看，还有没有人舍不得它。'], ['lin', '二十多年了，你就不能好好打个电话？'], ['tang', '我打了。每次听到你的声音，我就挂了。']] },
    { do: 'hear', when: ['tape', 'give'], say: '听听那盘磁带', lines: [['lin', '带子我昨晚听了。最后一句，是你录的道歉。'], ['tang', '嗯。迟了点。']] },
    { do: 'hear', when: ['tape', 'keep'], say: '听听那盘磁带', lines: [['me', '林姐让我问你一句：为什么没播？'], ['tang', '最后一句是我录的道歉。我没脸让全校都听见。']] },
    { do: 'choose', key: 'air', ask: '最后一期，还播吗？', sec: 14, say: '替他们拿个主意', options: [
      { text: '播，让大家都听见', value: 'play', lines: [['me', '播。都等了二十多年了。'], ['lin', '那就播。稿子我重新念。']] },
      { text: '磁带留给他们，播新的', value: 'new', lines: [['me', '这盘是你们俩的。明晚我们播新的一期。'], ['tang', '……好小子。那我来给你们管机器。']] }] }] },

  { id: 'c7', name: '终章　今晚开播', brief: '八点整开播，只剩三分多钟，人却堵在路上。开车把他们一个个接回来。', start: [214, 340], needs: 'c6', limit: 200, credit: 200, open: true, tale: { who: 'man', hour: 19.6,
    call: [['man', '机器好了，稿子好了，就是人没到齐！', 1], ['man', '我在集会广场西头，你开车来，快！', 1]],
    open: [['man', '林姐在南边路口，阿树的车半路抛锚了，老唐去北边取天线。'], ['me', '三分多钟，三个人，一辆车。'], ['man', '八点一到，不管人齐不齐，我都得推上开关。'], ['me', '等着，一个都不会少。']],
    end: [['voice', '……喂？听得到吗？我这里，也有一只箱子。']] }, steps: [
    { do: 'ride', what: 'car', say: '找一辆车坐进去（按 F）' },
    { do: 'pick', to: [9, 372], foot: [-1, 374], who: ['shu'], say: '到西大门外接阿树', lines: [['shu', '偏偏今天抛锚！别笑，快开！']] },
    { do: 'pick', to: [9, 500], foot: [-1, 502], who: ['lin'], say: '往南，接上林姐', lines: [['lin', '稿子我改了三遍，手还在抖。'], ['shu', '抖什么，当年您不是全校最红的主持人吗？']] },
    { do: 'pick', to: [19, 215], foot: [29.5, 215], who: ['tang'], say: '掉头往北，接上老唐', lines: [['tang', '天线拿到了。慢点开……算了，今天快一点吧。'], ['lin', '你也有说“快一点”的时候。']] },
    { do: 'drop', to: [226, 341], r: 8, say: '赶回集会广场，八点开播', show: true, lines: [['shu', '赶上了！还剩几秒！']] },
    { do: 'talk', to: [221, 336], who: 'man', with: ['lin', 'tang'], say: '下车，推上开关', lines: [['man', '三，二，一……开播！'], ['lin', '各位听众晚上好。这里是停播了二十多年的校园电台。'], ['tang', '今天这一期，迟到了很久。慢一点，稳当一点，总算到了。'], ['lin', '感谢那个接了陌生电话、还真的追出去的人。'], ['me', '抬头看，天上亮起来了！']] }] },
];

/** where somebody may want to go: the place, where a car stops there and where people wait */
export const STOPS: { name: string; car: Spot; foot: Spot }[] = [
  { name: '国泰路南边路口', car: [9, 560], foot: [-1, 561] }, { name: '国泰路南段', car: [9, 460], foot: [-1, 461] }, { name: '西大门外', car: [9, 345], foot: [-1, 346] },
  { name: '国泰路北段', car: [19, 190], foot: [29.5, 190] }, { name: '国泰路北边路口', car: [19, 70], foot: [29.5, 70] }, { name: '集会广场', car: [262, 341], foot: [262, 336] }, { name: '东大门', car: [372, 261.5], foot: [371, 265.5] }, { name: '西大门内广场', car: [66, 337], foot: [66, 331.5] },
];
