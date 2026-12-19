import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ============================================================
   0. 基础工具
   ============================================================ */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FINE_POINTER = window.matchMedia('(pointer: fine)').matches;
const isMobile = () => window.innerWidth <= 860;
const easeInOutCubic = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const gaussian = () => {
  let u = 0, v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
};
const pad2 = n => String(n).padStart(2, '0');

const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
const AU_KM = 1.495978707e8;
const MU_SUN = 1.32712440018e11;

const sim = {
  date: new Date(),
  rate: 15,
  paused: false,
  days: (Date.now() - J2000_MS) / 86400000
};

function formatSimDate(d = sim.date) {
  return `${d.getUTCFullYear()}.${pad2(d.getUTCMonth() + 1)}.${pad2(d.getUTCDate())}`;
}
function formatSimClock(d = sim.date) {
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())} UTC`;
}
function raText(hours) {
  const h = Math.floor(hours);
  const m = Math.floor((hours - h) * 60);
  return `${h}h ${pad2(m)}m`;
}
function decText(deg) {
  const s = deg < 0 ? '−' : '+';
  const a = Math.abs(deg);
  const d = Math.floor(a);
  const m = Math.round((a - d) * 60);
  return `${s}${d}° ${pad2(m)}′`;
}
function normalizeDeg(a) { return ((a % 360) + 360) % 360; }

function showToast(text, ms = 2200) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.remove('show'), ms);
}

/* ============================================================
   1. 天体数据（真实参数）
   ============================================================ */
const PLANETS = [
  {
    id: 'mercury', name: '水星', en: 'MERCURY', kind: '类地行星',
    aAU: 0.38710, e: 0.20563, inc: 7.005, node: 48.331, peri: 77.456, L0: 252.251,
    periodDays: 87.969, revHours: 1407.6, tilt: 0.034,
    radiusKm: 2439.7, mass: '3.301 × 10²³ kg', density: '5.427 g/cm³',
    gravity: '3.70 m/s²', temp: '−173 ~ 427 °C', moons: '0',
    atmosphere: '极稀薄外逸层', visR: 0.20, orbitR: 13.2, orbitColor: 0x8fa0b8,
    texture: { type: 'rocky', c1: '#8f8880', c2: '#5f5a55', craters: 220, seed: 3 },
    tagline: '离太阳最近、也最极端的岩石世界。',
    desc: '水星没有真正的大气层来保存热量，昼夜温差超过 600 °C。它的自转与公转形成 3:2 的自旋—轨道共振，一个太阳日长达 176 个地球日。',
    notes: [
      '水星的轨道偏心率 0.206，是八大行星中最大的；近日点与远日点日照差异显著。',
      '表面布满撞击坑，与月球相似，但铁核占比异常高，约占行星质量的 70% 以上。',
      '水星极区永久阴影坑内存在水冰，由 MESSENGER 探测器确认。'
    ]
  },
  {
    id: 'venus', name: '金星', en: 'VENUS', kind: '类地行星',
    aAU: 0.72333, e: 0.00677, inc: 3.395, node: 76.680, peri: 131.533, L0: 181.980,
    periodDays: 224.701, revHours: -5832.5, tilt: 177.36,
    radiusKm: 6051.8, mass: '4.867 × 10²⁴ kg', density: '5.243 g/cm³',
    gravity: '8.87 m/s²', temp: '约 464 °C', moons: '0',
    atmosphere: '96.5% CO₂ · 92 bar', visR: 0.52, orbitR: 18.6, orbitColor: 0xd0b487,
    texture: { type: 'venus', c1: '#e9d6a6', c2: '#a97e46', seed: 7 },
    tagline: '被二氧化碳与硫酸云包裹的失控温室。',
    desc: '金星大小与地球接近，却拥有约 92 倍地球大气压的地表环境。浓厚的二氧化碳大气造成强烈温室效应，使地表温度高于水星。它自转方向与公转相反，是太阳系中唯一的逆行自转行星。',
    notes: [
      '金星自转周期 243 个地球日，比它的公转周期 224.7 天还长。',
      '硫酸云层反射了大部分阳光，使金星成为夜空中除月球外最亮的天体之一。',
      '麦哲伦号雷达测绘显示，金星表面以火山平原为主，约有 1600 座主要火山。'
    ]
  },
  {
    id: 'earth', name: '地球', en: 'EARTH', kind: '类地行星',
    aAU: 1.00000, e: 0.01671, inc: 0.0, node: 0, peri: 102.937, L0: 100.464,
    periodDays: 365.256, revHours: 23.934, tilt: 23.44,
    radiusKm: 6378.1, mass: '5.9722 × 10²⁴ kg', density: '5.514 g/cm³',
    gravity: '9.807 m/s²', temp: '平均 15 °C', moons: '1',
    atmosphere: '78% N₂ · 21% O₂', visR: 0.54, orbitR: 24.2, orbitColor: 0x62a9ff,
    texture: { type: 'earth', seed: 1 },
    tagline: '一颗被液态水、磁场与生命共同改写的行星。',
    desc: '地球是太阳系第三颗行星，也是目前已知唯一孕育生命的天体。71% 的表面被海洋覆盖，氮氧大气与全球磁场共同抵挡太阳风与紫外辐射。',
    notes: [
      '地球自转轴倾角 23.44°，这一倾角造就了四季，而非地球与太阳距离变化。',
      '月球通过潮汐作用稳定地球自转轴，使气候长期保持相对稳定。',
      '地球磁场由外核液态铁的对流发电机产生，磁层向太阳一侧延伸约 6 万公里。'
    ]
  },
  {
    id: 'mars', name: '火星', en: 'MARS', kind: '类地行星',
    aAU: 1.52371, e: 0.09339, inc: 1.850, node: 49.558, peri: 336.041, L0: 355.453,
    periodDays: 686.980, revHours: 24.623, tilt: 25.19,
    radiusKm: 3389.5, mass: '6.417 × 10²³ kg', density: '3.934 g/cm³',
    gravity: '3.71 m/s²', temp: '−143 ~ 35 °C', moons: '2',
    atmosphere: '95% CO₂ · 约 0.006 bar', visR: 0.31, orbitR: 31.8, orbitColor: 0xd97a55,
    texture: { type: 'mars', c1: '#c16845', c2: '#6e3727', craters: 120, seed: 11 },
    tagline: '红色荒漠之下，藏着水的历史。',
    desc: '火星表面覆盖富含氧化铁的尘埃，因而呈红色。它的稀薄大气无法维持液态水长期存在，但河谷、三角洲与含水矿物证明火星早期曾有更温暖湿润的环境。',
    notes: [
      '奥林帕斯山高约 21.9 公里，是太阳系已知最高的火山。',
      '水手号峡谷系统长约 4000 公里，接近地球直径的四分之一。',
      '火星有两颗小卫星：火卫一福波斯与火卫二得摩斯，可能是被捕获的小天体。'
    ]
  },
  {
    id: 'jupiter', name: '木星', en: 'JUPITER', kind: '气态巨行星',
    aAU: 5.20288, e: 0.04839, inc: 1.304, node: 100.464, peri: 14.331, L0: 34.396,
    periodDays: 4332.589, revHours: 9.925, tilt: 3.13,
    radiusKm: 71492, mass: '1.8982 × 10²⁷ kg', density: '1.326 g/cm³',
    gravity: '24.79 m/s²', temp: '云顶约 −145 °C', moons: '95+',
    atmosphere: 'H₂ · He · 微量 CH₄', visR: 1.55, orbitR: 46.5, orbitColor: 0xd8b48a,
    texture: { type: 'gas', c1: '#e3d0b5', c2: '#8b6448', bands: 24, redSpot: true, seed: 19 },
    tagline: '太阳系的质量巨人，风暴持续数百年。',
    desc: '木星的质量是其他七颗行星总和的 2.5 倍。它没有固体表面，氢氦大气在深处逐渐过渡为金属氢。大红斑是一个持续至少数百年的反气旋风暴。',
    notes: [
      '木星自转周期约 9 小时 55 分，是太阳系自转最快的行星，导致明显扁率。',
      '四颗伽利略卫星中，木卫二冰壳下可能存在液态海洋。',
      '木星强大引力像“引力清扫器”，影响小行星带并保护内行星免受部分撞击。'
    ]
  },
  {
    id: 'saturn', name: '土星', en: 'SATURN', kind: '气态巨行星',
    aAU: 9.53667, e: 0.05386, inc: 2.485, node: 113.665, peri: 93.057, L0: 50.077,
    periodDays: 10759.22, revHours: 10.656, tilt: 26.73,
    radiusKm: 60268, mass: '5.6834 × 10²⁶ kg', density: '0.687 g/cm³',
    gravity: '10.44 m/s²', temp: '云顶约 −178 °C', moons: '274（2025）',
    atmosphere: 'H₂ · He · 微量 CH₄', visR: 1.34, orbitR: 59.5, orbitColor: 0xe6cf9b,
    texture: { type: 'gas', c1: '#f1dfb8', c2: '#b18d63', bands: 18, seed: 23 },
    tagline: '密度低于水的环之行星。',
    desc: '土星环主要由水冰颗粒与少量岩石碎屑组成，厚度平均仅约十米，却横跨约 28 万公里。土星平均密度 0.687 g/cm³，低于水。',
    notes: [
      '土星环分为 D、C、B、A、F、G、E 等环，B 环最亮最厚。',
      '卡西尼号在 2017 年“壮丽终章”中坠入土星大气，结束 13 年探测。',
      '土卫六泰坦拥有浓厚氮大气与液态甲烷湖泊，是太阳系中唯一有稳定地表液体的卫星。'
    ]
  },
  {
    id: 'uranus', name: '天王星', en: 'URANUS', kind: '冰巨星',
    aAU: 19.18916, e: 0.04726, inc: 0.773, node: 74.006, peri: 173.005, L0: 314.055,
    periodDays: 30685.4, revHours: -17.24, tilt: 97.77,
    radiusKm: 25362, mass: '8.681 × 10²⁵ kg', density: '1.271 g/cm³',
    gravity: '8.69 m/s²', temp: '约 −224 °C', moons: '28',
    atmosphere: 'H₂ · He · CH₄', visR: 0.92, orbitR: 72.5, orbitColor: 0x86d9df,
    texture: { type: 'ice', c1: '#bfe9ea', c2: '#5d9fa8', bands: 6, seed: 29 },
    tagline: '躺着自转的冰巨星。',
    desc: '天王星自转轴倾角约 97.8°，几乎“躺”在轨道平面上滚动。甲烷吸收红光，使高层大气呈青蓝色。它拥有 13 个已知环系。',
    notes: [
      '天王星的极端倾角可能源于早期一次巨大撞击。',
      '它是第一颗通过望远镜发现的行星，1781 年由威廉·赫歇尔发现。',
      '天王星季节极端：极区可连续 42 年处于阳光照射或黑暗之中。'
    ]
  },
  {
    id: 'neptune', name: '海王星', en: 'NEPTUNE', kind: '冰巨星',
    aAU: 30.06992, e: 0.00859, inc: 1.770, node: 131.784, peri: 48.123, L0: 304.348,
    periodDays: 60189, revHours: 16.11, tilt: 28.32,
    radiusKm: 24622, mass: '1.024 × 10²⁶ kg', density: '1.638 g/cm³',
    gravity: '11.15 m/s²', temp: '约 −214 °C', moons: '16',
    atmosphere: 'H₂ · He · CH₄', visR: 0.90, orbitR: 84.5, orbitColor: 0x5f8dff,
    texture: { type: 'ice', c1: '#4f78d8', c2: '#1b2f74', bands: 5, seed: 31 },
    tagline: '风暴速度超过 2000 km/h 的远海之王。',
    desc: '海王星是距太阳最远的行星，风速可达约 2100 km/h，是太阳系最猛烈的风暴系统。它通过引力扰动天王星轨道的计算被预测，1846 年首次被观测确认。',
    notes: [
      '海王星的一年约 164.8 个地球年；自 1846 年发现以来只完成过一次公转。',
      '海卫一崔顿逆行公转，可能是被捕获的柯伊伯带天体，表面有氮冰间歇泉。',
      '海王星辐射的能量约为其吸收太阳能的 2.6 倍，内部热源仍未完全解释。'
    ]
  }
];

const DB = {};

const PLANET_ORBIT_FACTS = {
  mercury: { meanSpeed: '47.36 km/s' },
  venus: { meanSpeed: '35.02 km/s' },
  earth: { meanSpeed: '29.78 km/s' },
  mars: { meanSpeed: '24.07 km/s' },
  jupiter: { meanSpeed: '13.06 km/s' },
  saturn: { meanSpeed: '9.68 km/s' },
  uranus: { meanSpeed: '6.80 km/s' },
  neptune: { meanSpeed: '5.43 km/s' }
};

PLANETS.forEach(p => {
  DB[p.id] = {
    id: p.id, name: p.name, en: p.en, kind: p.kind,
    tagline: p.tagline, desc: p.desc, notes: p.notes,
    live: 'planet',
    stats: [
      { k: '质量', v: p.mass, n: '采用 NASA JPL 行星事实表数值。' },
      { k: '赤道半径', v: `${p.radiusKm.toLocaleString('en-US')} km`, n: p.id === 'earth' ? '平均半径 6,371 km；赤道半径因自转略大。' : '按 1 bar 等压面定义的气态行星半径为参考值。' },
      { k: '平均密度', v: p.density, n: p.id === 'saturn' ? '低于液态水密度，是太阳系密度最小的行星。' : '由质量与体积估算。' },
      { k: '表面重力', v: p.gravity, n: '气态行星为 1 bar 云顶参考重力。' },
      { k: '表面温度', v: p.temp, n: '气态行星采用云顶温度；岩石行星采用地表范围。' },
      { k: '已知卫星', v: p.moons, n: '卫星数量会随新发现更新。' }
    ],
    orbit: [
      { k: '半长轴', v: `${p.aAU.toFixed(4)} AU`, n: `约 ${(p.aAU * AU_KM / 1e6).toFixed(1)} 百万公里` },
      { k: '公转周期', v: p.periodDays >= 365 ? `${(p.periodDays / 365.25).toFixed(2)} 年` : `${p.periodDays.toFixed(1)} 天` },
      { k: '自转周期', v: `${Math.abs(p.revHours).toFixed(p.revHours < 10 ? 2 : 1)} 小时${p.revHours < 0 ? '（逆行）' : ''}` },
      { k: '轴倾角', v: `${p.tilt.toFixed(2)}°` },
      { k: '轨道偏心率', v: p.e.toFixed(4) },
      { k: '轨道倾角', v: `${p.inc.toFixed(2)}°` },
      { k: '平均轨道速度', v: PLANET_ORBIT_FACTS[p.id].meanSpeed }
    ],
    source: 'NASA JPL Planetary Fact Sheet · NASA Solar System Exploration'
  };
});

DB.earth.stats.push({ k: '大气组成', v: '78% N₂ · 21% O₂', n: '另有 0.93% 氩、0.04% 二氧化碳及水汽等。' });
DB.earth.stats.push({ k: '年龄', v: '约 45.4 亿年', n: '基于最古老陨石与月球岩石的放射性定年。' });
DB.earth.orbit.push({ k: '与太阳距离', v: '1.000 AU', n: '约 149.60 百万公里，即一个天文单位。' });

DB.moon = {
  id: 'moon', name: '月球', en: 'MOON', kind: '天然卫星',
  tagline: '地球唯一的天然卫星，也是潮汐与稳定的锚。',
  desc: '月球直径约 3,475 公里，约为地球的四分之一。它被潮汐锁定，总以同一面朝向地球。主流理论认为，月球形成于约 45 亿年前一次火星大小天体与原始地球的撞击。',
  live: 'moon',
  stats: [
    { k: '质量', v: '7.342 × 10²² kg', n: '约为地球质量的 1.23%。' },
    { k: '平均半径', v: '1,737.4 km', n: '太阳系第五大卫星。' },
    { k: '表面重力', v: '1.62 m/s²', n: '约为地球的六分之一。' },
    { k: '平均距离', v: '384,400 km', n: '激光测距显示月球正以约 3.8 cm/年远离地球。' },
    { k: '轨道周期', v: '27.32 天', n: '恒星月；朔望月约 29.53 天。' },
    { k: '轨道倾角', v: '5.145°', n: '相对黄道面。' }
  ],
  orbit: [
    { k: '公转方向', v: '顺行（与地球相同）' },
    { k: '自转', v: '潮汐锁定' },
    { k: '轨道偏心率', v: '0.0549' },
    { k: '平均轨道速度', v: '1.022 km/s' },
    { k: '反照率', v: '0.136' }
  ],
  notes: [
    '月球没有全球磁场，太阳风可直接作用于月表。',
    '月海是古代大型撞击盆地被玄武岩熔岩填充形成的暗色平原。',
    '月球背面与正面地貌差异显著，正面月海面积远大于背面。'
  ],
  source: 'NASA Moon Fact Sheet · LRO · IAU'
};

DB.sun = {
  id: 'sun', name: '太阳', en: 'SOL', kind: 'G2V 主序星',
  tagline: '占太阳系总质量 99.86% 的恒星。',
  desc: '太阳是一颗 G2V 型主序星，核心通过氢核聚变每秒把约 6 亿吨氢转化为氦，释放的能量经辐射区与对流区向外传递。它的活动周期约为 11 年。',
  live: 'sun',
  stats: [
    { k: '质量', v: '1.9885 × 10³⁰ kg', n: '约占太阳系总质量的 99.86%。' },
    { k: '半径', v: '696,340 km', n: '约为地球半径的 109 倍。' },
    { k: '光度', v: '3.828 × 10²⁶ W', n: '太阳常数在 1 AU 处约 1361 W/m²。' },
    { k: '表面温度', v: '5,772 K', n: '有效温度；黑子温度约 3,800–4,500 K。' },
    { k: '核心温度', v: '约 1.57 × 10⁷ K', n: '足以克服库仑势垒，发生质子—质子链反应。' },
    { k: '年龄', v: '约 46 亿年', n: '正处于主序阶段中期，剩余寿命约 50 亿年。' }
  ],
  orbit: [
    { k: '光谱型', v: 'G2V' },
    { k: '自转周期', v: '25.4 天（赤道）' },
    { k: '距银心', v: '约 26,000 光年' },
    { k: '银河系公转速度', v: '约 220 km/s' },
    { k: '银河年', v: '约 2.3 亿年' },
    { k: '绝对星等', v: '+4.83' }
  ],
  notes: [
    '日冕温度可达百万开尔文，远高于表面，这一“日冕加热问题”仍未完全解决。',
    '太阳风是持续外流的带电粒子流，抵达地球时与磁层相互作用产生极光。',
    '太阳每约 11 年经历一次活动周期，黑子数量与耀斑频率随之变化。'
  ],
  source: 'NASA Solar Physics · IAU 2015 Resolution B3'
};

DB.galaxy = {
  id: 'galaxy', name: '银河系', en: 'MILKY WAY', kind: '棒旋星系 · SB(rs)bc',
  tagline: '我们所在的家园星系，一条缓慢旋转的星光长河。',
  desc: '银河系是一个棒旋星系，拥有四条主要旋臂与中央棒结构。太阳位于猎户臂（本地臂）内侧，距银心约 26,000 光年，以约 220 km/s 绕银心运行。',
  live: 'galaxy',
  stats: [
    { k: '直径', v: '约 105,700 光年', n: '不同测量给出的范围约 100,000–120,000 光年。' },
    { k: '恒星数量', v: '1–4 × 10¹¹', n: '以低质量红矮星为主。' },
    { k: '总质量', v: '约 1.5 × 10¹² M☉', n: '包含暗物质晕；可见重子质量远小于此。' },
    { k: '年龄', v: '约 136 亿年', n: '最古老球状星团年龄接近宇宙年龄。' },
    { k: '中心黑洞', v: '4.297 × 10⁶ M☉', n: '人马座 A*，2022 年由 EHT 成像。' },
    { k: '卫星星系', v: '约 60 个', n: '大麦哲伦云与小麦哲伦云是最明亮的伴星系。' }
  ],
  orbit: [
    { k: '太阳距银心', v: '约 26,000 光年' },
    { k: '太阳公转速度', v: '约 220 km/s' },
    { k: '银河年', v: '约 2.3 × 10⁸ 年' },
    { k: '主旋臂', v: '4 条' },
    { k: '银盘厚度', v: '约 1,000 光年（薄盘）' },
    { k: '星系类型', v: 'SB(rs)bc' }
  ],
  notes: [
    '银河系与仙女座星系正以约 110 km/s 相互接近，约 45 亿年后可能开始并合。',
    '太阳位于猎户臂，介于人马—船底臂与英仙臂之间。',
    '银心方向位于人马座，可见光被尘埃强烈遮挡，需借助红外与射电观测。'
  ],
  source: 'NASA/IPAC · Gaia DR3 · EHT 2022'
};

DB.sgrA = {
  id: 'sgrA', name: '人马座 A*', en: 'SAGITTARIUS A*', kind: '超大质量黑洞',
  tagline: '银河系中心的引力深渊。',
  desc: '人马座 A* 是银河系中心的超大质量黑洞。恒星 S2 的轨道观测与 2022 年事件视界望远镜的成像共同确认了它的存在与质量。它的吸积活动目前很弱，周围环境相对安静。',
  live: 'blackhole',
  stats: [
    { k: '质量', v: '4.297 × 10⁶ M☉', n: '由 GRAVITY 对 S2 轨道的观测与 EHT 成像共同约束。' },
    { k: '史瓦西半径', v: '约 1.27 × 10⁷ km', n: '约 0.085 AU，不到地球—太阳距离的十分之一。' },
    { k: '距离', v: '26,996 光年', n: '约 8.28 千秒差距。' },
    { k: '视界阴影直径', v: '约 51.8 μas', n: 'EHT 2022 年在 1.3 mm 波段的测量结果。' },
    { k: '吸积状态', v: '极低吸积率', n: '远低于爱丁顿吸积率，因此亮度很低。' },
    { k: '自旋', v: '尚未精确测定', n: '受吸积流与观测精度限制。' }
  ],
  orbit: [
    { k: '所在星座', v: '人马座' },
    { k: '银道坐标', v: 'l ≈ 359.944°, b ≈ −0.046°' },
    { k: '最近恒星轨道', v: 'S2：约 16 年' },
    { k: 'S2 近星点速度', v: '约 7,650 km/s' },
    { k: '首次成像', v: '2022 年 5 月 12 日' },
    { k: '观测波段', v: '1.3 mm 射电' }
  ],
  notes: [
    '黑洞本身不发光；我们看到的是吸积盘、光子环与周围被引力弯曲的星光。',
    '本站黑洞画面为物理启发的艺术可视化，不是 EHT 的原始图像。',
    'S2 恒星的近星点进动为广义相对论提供了银河系中心的观测检验。'
  ],
  source: 'EHT Collaboration 2022 · GRAVITY Collaboration 2020 · NASA',
  action: { label: '前往深空观测', target: 'deep', object: 'sgrA' }
};

DB.sunPosition = {
  id: 'sunPosition', name: '太阳系', en: 'SOLAR SYSTEM', kind: '恒星系统位置',
  tagline: '银河系猎户臂内侧的一个普通恒星系统。',
  desc: '太阳系位于银河系猎户臂内侧，距银心约 26,000 光年。它绕银心以约 220 km/s 运行，完成一圈约需 2.3 亿年。',
  stats: [
    { k: '恒星', v: '太阳（G2V）' },
    { k: '行星', v: '8 颗' },
    { k: '年龄', v: '约 46 亿年' },
    { k: '距银心', v: '约 26,000 光年' },
    { k: '公转速度', v: '约 220 km/s' },
    { k: '银河年', v: '约 2.3 亿年' }
  ],
  orbit: [
    { k: '所在旋臂', v: '猎户臂（本地臂）' },
    { k: '银道坐标', v: 'l ≈ 0°, b ≈ 0°' },
    { k: '相对银心方向', v: '人马座方向' },
    { k: '银盘位置', v: '距银道面约 20 光年' }
  ],
  notes: [
    '太阳系在银河系中的位置并不特殊，位于银盘一个相对平静的区域。',
    '银河系内恒星之间的平均距离约数光年，太阳系周围恒星密度较低。'
  ],
  source: 'Gaia DR3 · NASA/IPAC',
  action: { label: '返回太阳系', target: 'solar', object: 'sun' }
};

DB.orion = {
  id: 'orion', name: '猎户座', en: 'ORION', kind: '星座 · 冬季星空',
  tagline: '冬季夜空中最易辨认的猎人与他的腰带。',
  desc: '猎户座横跨天赤道，是北半球冬季最醒目的星座之一。腰带三颗星几乎排成一线，下方悬挂着猎户座大星云 M42——一个正在孕育恒星的气体云。',
  live: 'constellation',
  stats: [
    { k: '面积', v: '594 平方度' },
    { k: '最亮星', v: '参宿七 Rigel（0.13 等）' },
    { k: '主要恒星', v: '7 颗' },
    { k: '最佳观测', v: '1 月（北半球冬季）' },
    { k: '深空天体', v: 'M42 猎户座大星云' },
    { k: '距离范围', v: '约 240–1,340 光年' }
  ],
  orbit: [
    { k: '赤经', v: '约 5h 30m' },
    { k: '赤纬', v: '约 +5°' },
    { k: '邻接星座', v: '金牛 · 双子 · 大犬 · 麒麟 · 天兔' },
    { k: '流星雨', v: '猎户座流星雨（10 月）' }
  ],
  notes: [
    '参宿四是一颗红超巨星，若取代太阳将吞没火星轨道；它最终可能以超新星爆发结束。',
    '猎户座大星云距离约 1,344 光年，是离地球最近的大质量恒星形成区之一。',
    '腰带三星从左至右为参宿三、参宿二、参宿一，民间常称“三星高照”。'
  ],
  source: 'IAU Constellation Boundaries · SIMBAD'
};

DB.ursaMajor = {
  id: 'ursaMajor', name: '大熊座', en: 'URSA MAJOR', kind: '星座 · 北天拱极',
  tagline: '北斗七星的家，北半球春夜的指针。',
  desc: '大熊座是北天第三大星座，包含著名的北斗七星。将北斗斗口两颗星连线并延长约五倍，可以找到北极星。',
  live: 'constellation',
  stats: [
    { k: '面积', v: '1,280 平方度' },
    { k: '最亮星', v: '玉衡 Alioth（1.77 等）' },
    { k: '主要星群', v: '北斗七星' },
    { k: '最佳观测', v: '4 月（北半球春季）' },
    { k: '深空天体', v: 'M81 · M82 星系群' },
    { k: '可见范围', v: '北半球全年（低纬度地区部分可见）' }
  ],
  orbit: [
    { k: '赤经', v: '约 11h 30m' },
    { k: '赤纬', v: '约 +55°' },
    { k: '邻接星座', v: '天龙 · 鹿豹 · 猎犬 · 牧夫 · 狮子' }
  ],
  notes: [
    '北斗七星并非物理上聚在一起的星团，各星距离地球从约 58 到 124 光年不等。',
    '天枢与天璇被称为“指极星”，用于寻找北极星。',
    'M81 与 M82 是一对相互作用星系，距离约 1,200 万光年。'
  ],
  source: 'IAU Constellation Boundaries · SIMBAD'
};

DB.cassiopeia = {
  id: 'cassiopeia', name: '仙后座', en: 'CASSIOPEIA', kind: '星座 · 北天拱极',
  tagline: '夜空中的 W 形王后。',
  desc: '仙后座由五颗亮星组成醒目的 W 形，位于北天拱极区，全年可见。它与北斗七星分居北极星两侧，是寻找北天极的另一组路标。',
  live: 'constellation',
  stats: [
    { k: '面积', v: '598 平方度' },
    { k: '最亮星', v: '王良四 Schedar（2.24 等）' },
    { k: '主要星群', v: 'W 形五星' },
    { k: '最佳观测', v: '11 月（北半球秋季）' },
    { k: '深空天体', v: '仙后座 A 超新星遗迹' },
    { k: '特殊天体', v: '第谷超新星 SN 1572' }
  ],
  orbit: [
    { k: '赤经', v: '约 1h 00m' },
    { k: '赤纬', v: '约 +60°' },
    { k: '邻接星座', v: '仙王 · 鹿豹 · 蝎虎 · 仙女 · 英仙' }
  ],
  notes: [
    '仙后座 A 是银河系内已知最年轻的超新星遗迹之一，约 340 年前爆发。',
    '1572 年第谷·布拉赫观测到的超新星出现在仙后座，动摇了“天不变”的观念。',
    'W 形的开口方向会随观测季节与时间缓慢变化。'
  ],
  source: 'IAU Constellation Boundaries · NASA Chandra'
};

DB.scorpius = {
  id: 'scorpius', name: '天蝎座', en: 'SCORPIUS', kind: '星座 · 夏季星空',
  tagline: '心宿二燃烧在蝎子的心脏。',
  desc: '天蝎座是黄道十二星座之一，形状像一只弯曲的蝎子。红色超巨星心宿二位于蝎子胸口，是夏季夜空中最醒目的红巨星之一。',
  live: 'constellation',
  stats: [
    { k: '面积', v: '497 平方度' },
    { k: '最亮星', v: '心宿二 Antares（1.06 等）' },
    { k: '主要恒星', v: '18 颗' },
    { k: '最佳观测', v: '7 月（北半球夏季）' },
    { k: '深空天体', v: 'M4 · M6 · M7 星团' },
    { k: '距离范围', v: '约 400–6,000 光年' }
  ],
  orbit: [
    { k: '赤经', v: '约 16h 53m' },
    { k: '赤纬', v: '约 −30°' },
    { k: '邻接星座', v: '蛇夫 · 天秤 · 豺狼 · 天坛 · 南冕' }
  ],
  notes: [
    '心宿二是一颗红超巨星，半径约为太阳的 700 倍，距离约 550 光年。',
    '天蝎—半人马 OB 星协是离太阳系最近的 OB 星协之一，驱动本地泡结构。',
    '希腊神话中，天蝎受大地女神盖亚派遣蜇死猎人俄里翁。'
  ],
  source: 'IAU Constellation Boundaries · SIMBAD'
};

DB.cygnus = {
  id: 'cygnus', name: '天鹅座', en: 'CYGNUS', kind: '星座 · 夏季星空',
  tagline: '沿着银河飞翔的北十字。',
  desc: '天鹅座位于银河系盘面方向，主体呈十字形，也称北十字。它包含天鹅座 X-1——人类第一个被广泛接受的黑洞候选体。',
  live: 'constellation',
  stats: [
    { k: '面积', v: '804 平方度' },
    { k: '最亮星', v: '天津四 Deneb（1.25 等）' },
    { k: '主要星群', v: '北十字' },
    { k: '最佳观测', v: '9 月（北半球夏末）' },
    { k: '深空天体', v: '面纱星云 · 北美洲星云' },
    { k: '特殊天体', v: '天鹅座 X-1 黑洞' }
  ],
  orbit: [
    { k: '赤经', v: '约 20h 30m' },
    { k: '赤纬', v: '约 +42°' },
    { k: '邻接星座', v: '天琴 · 天龙 · 仙王 · 飞马 · 狐狸' }
  ],
  notes: [
    '天津四距离约 2,600 光年，是已知最明亮的恒星之一，光度约为太阳的 20 万倍。',
    '天鹅座 X-1 的质量约 21 倍太阳质量，是首个被确认的恒星级黑洞候选体。',
    '天鹅座方向的银河尘埃与气体极为丰富，是射电与红外观测的重要窗口。'
  ],
  source: 'IAU Constellation Boundaries · NASA'
};

DB.leo = {
  id: 'leo', name: '狮子座', en: 'LEO', kind: '星座 · 春季星空',
  tagline: '黄道上的狮子与春季星系群。',
  desc: '狮子座是黄道星座之一，头部由“镰刀”星群构成。每年 11 月，地球穿过坦普尔—塔特尔彗星留下的尘埃带，形成狮子座流星雨。',
  live: 'constellation',
  stats: [
    { k: '面积', v: '947 平方度' },
    { k: '最亮星', v: '轩辕十四 Regulus（1.40 等）' },
    { k: '主要恒星', v: '9 颗' },
    { k: '最佳观测', v: '4 月（北半球春季）' },
    { k: '深空天体', v: '狮子座三重星系 M65/M66/NGC 3628' },
    { k: '流星雨', v: '狮子座流星雨（11 月）' }
  ],
  orbit: [
    { k: '赤经', v: '约 10h 40m' },
    { k: '赤纬', v: '约 +15°' },
    { k: '邻接星座', v: '巨蟹 · 长蛇 · 室女 · 后发 · 小狮' }
  ],
  notes: [
    '轩辕十四距离约 79 光年，是一颗快速自转的 B7 主序星。',
    '狮子座三重星系距离约 3,500 万光年，是业余天文摄影的热门目标。',
    '狮子座流星雨在 1833 年与 1966 年曾出现壮观爆发。'
  ],
  source: 'IAU Constellation Boundaries · NASA'
};

DB.taurus = {
  id: 'taurus', name: '金牛座', en: 'TAURUS', kind: '星座 · 冬季星空',
  tagline: '毕宿五的眼睛与昴星团的蓝色火焰。',
  desc: '金牛座是冬季黄道星座，V 形毕星团构成牛脸，毕宿五是其中最亮的橙色巨星。昴星团 M45 位于牛的肩部，是夜空中最著名的疏散星团之一。',
  live: 'constellation',
  stats: [
    { k: '面积', v: '797 平方度' },
    { k: '最亮星', v: '毕宿五 Aldebaran（0.86 等）' },
    { k: '主要星团', v: '毕星团 · 昴星团' },
    { k: '最佳观测', v: '1 月（北半球冬季）' },
    { k: '深空天体', v: 'M1 蟹状星云' },
    { k: '流星雨', v: '金牛座流星雨（10–11 月）' }
  ],
  orbit: [
    { k: '赤经', v: '约 4h 40m' },
    { k: '赤纬', v: '约 +18°' },
    { k: '邻接星座', v: '白羊 · 英仙 · 御夫 · 猎户 · 双子' }
  ],
  notes: [
    '毕宿五距离约 65 光年，是一颗 K5 型巨星，半径约为太阳的 44 倍。',
    '昴星团距离约 444 光年，成员星以明亮的蓝白色 B 型星为主。',
    'M1 蟹状星云是公元 1054 年超新星的遗迹，中心有一颗每秒自转约 30 次的脉冲星。'
  ],
  source: 'IAU Constellation Boundaries · NASA'
};

DB.canisMajor = {
  id: 'canisMajor', name: '大犬座', en: 'CANIS MAJOR', kind: '星座 · 冬季星空',
  tagline: '天狼星所在，猎户的忠诚猎犬。',
  desc: '大犬座位于猎户座东南方，拥有全天最亮恒星天狼星。天狼星是一颗年轻的 A 型主序星，距离地球仅约 8.6 光年。',
  live: 'constellation',
  stats: [
    { k: '面积', v: '380 平方度' },
    { k: '最亮星', v: '天狼星 Sirius（−1.46 等）' },
    { k: '主要恒星', v: '8 颗' },
    { k: '最佳观测', v: '2 月（北半球冬季）' },
    { k: '深空天体', v: 'M41 疏散星团' },
    { k: '特殊天体', v: 'VY 大犬座红特超巨星' }
  ],
  orbit: [
    { k: '赤经', v: '约 6h 50m' },
    { k: '赤纬', v: '约 −22°' },
    { k: '邻接星座', v: '猎户 · 天兔 · 麒麟 · 天鸽' }
  ],
  notes: [
    '天狼星有一颗白矮星伴星天狼星 B，轨道周期约 50 年。',
    'VY 大犬座是已知体积最大的恒星之一，半径可达太阳的 1,400 倍以上。',
    '古埃及人用天狼星偕日升标记尼罗河泛滥季节。'
  ],
  source: 'IAU Constellation Boundaries · SIMBAD'
};

DB.lyra = {
  id: 'lyra', name: '天琴座', en: 'LYRA', kind: '星座 · 夏季星空',
  tagline: '织女星与环状星云的琴弦。',
  desc: '天琴座是小而明亮的夏季星座，主星织女星是北半球夏季大三角的一角。星座内还有著名的环状星云 M57，是行星状星云的典型样本。',
  live: 'constellation',
  stats: [
    { k: '面积', v: '286 平方度' },
    { k: '最亮星', v: '织女星 Vega（0.03 等）' },
    { k: '主要恒星', v: '5 颗' },
    { k: '最佳观测', v: '8 月（北半球夏季）' },
    { k: '深空天体', v: 'M57 环状星云' },
    { k: '流星雨', v: '天琴座流星雨（4 月）' }
  ],
  orbit: [
    { k: '赤经', v: '约 18h 50m' },
    { k: '赤纬', v: '约 +36°' },
    { k: '邻接星座', v: '天龙 · 武仙 · 天鹅 · 狐狸' }
  ],
  notes: [
    '织女星距离约 25 光年，曾是天文测光的零点基准星。',
    '织女星自转极快，赤道自转速度约 236 km/s，导致星体明显扁化。',
    'M57 距地球约 2,600 光年，中心是一颗正在冷却的白矮星。'
  ],
  source: 'IAU Constellation Boundaries · SIMBAD'
};

DB.crux = {
  id: 'crux', name: '南十字座', en: 'CRUX', kind: '星座 · 南天',
  tagline: '南半球最小的星座，却是最可靠的南方路标。',
  desc: '南十字座是全天面积最小的星座，由四颗主星构成十字。延长十字长轴约 4.5 倍可近似找到南天极，是南半球传统导航的重要工具。',
  live: 'constellation',
  stats: [
    { k: '面积', v: '68 平方度（最小）' },
    { k: '最亮星', v: '十字架二 Acrux（0.76 等）' },
    { k: '主要恒星', v: '4 颗' },
    { k: '最佳观测', v: '5 月（南半球秋季）' },
    { k: '深空天体', v: '煤袋星云' },
    { k: '可见纬度', v: '南纬 25° 以南全年可见' }
  ],
  orbit: [
    { k: '赤经', v: '约 12h 30m' },
    { k: '赤纬', v: '约 −60°' },
    { k: '邻接星座', v: '半人马 · 苍蝇' }
  ],
  notes: [
    '煤袋星云是银河尘埃遮挡形成的暗星云，位于南十字座附近。',
    '南十字座出现在澳大利亚、巴西、新西兰等国的国旗上。',
    '十字架二 Acrux 实际是一个多星系统，主星为 B0.5 型亚巨星。'
  ],
  source: 'IAU Constellation Boundaries · SIMBAD'
};

DB.andromeda = {
  id: 'andromeda', name: '仙女座', en: 'ANDROMEDA', kind: '星座 · 秋季星空',
  tagline: '通往最近大型螺旋星系的门户。',
  desc: '仙女座因仙女座星系 M31 而闻名。M31 距离约 253 万光年，是肉眼可见的最远天体之一，也是本星系群中最大的旋涡星系。',
  live: 'constellation',
  stats: [
    { k: '面积', v: '722 平方度' },
    { k: '最亮星', v: '壁宿二 Alpheratz（2.07 等）' },
    { k: '主要恒星', v: '6 颗' },
    { k: '最佳观测', v: '10 月（北半球秋季）' },
    { k: '深空天体', v: 'M31 仙女座星系 · M32 · M110' },
    { k: '距离范围', v: '约 40–2,500,000 光年' }
  ],
  orbit: [
    { k: '赤经', v: '约 0h 45m' },
    { k: '赤纬', v: '约 +37°' },
    { k: '邻接星座', v: '飞马 · 仙后 · 天蝎 · 双鱼 · 三角' }
  ],
  notes: [
    '仙女座星系正以约 110 km/s 接近银河系，预计约 45 亿年后开始并合。',
    '壁宿二曾是飞马座与仙女座共用的星，称为“飞马座 δ”。',
    'M31 的视直径约 3.2°，实际直径约 152,000 光年。'
  ],
  source: 'IAU Constellation Boundaries · NASA/IPAC'
};

DB.gemini = {
  id: 'gemini', name: '双子座', en: 'GEMINI', kind: '星座 · 冬季星空',
  tagline: '北河二与北河三的双子之光。',
  desc: '双子座是黄道星座，两颗主星北河二与北河三并肩而立。双子座流星雨每年 12 月活跃，以其明亮、稳定的流量著称。',
  live: 'constellation',
  stats: [
    { k: '面积', v: '514 平方度' },
    { k: '最亮星', v: '北河三 Pollux（1.14 等）' },
    { k: '主要恒星', v: '8 颗' },
    { k: '最佳观测', v: '2 月（北半球冬季）' },
    { k: '深空天体', v: 'M35 疏散星团' },
    { k: '流星雨', v: '双子座流星雨（12 月）' }
  ],
  orbit: [
    { k: '赤经', v: '约 7h 00m' },
    { k: '赤纬', v: '约 +25°' },
    { k: '邻接星座', v: '金牛 · 猎户 · 巨蟹 · 天猫 · 御夫' }
  ],
  notes: [
    '北河三是一颗橙色巨星，距离约 34 光年，是离地球最近的巨星之一。',
    '北河二是一个六合星系统，由三对双星组成。',
    '双子座流星雨来自小行星 3200 法厄同，而非彗星。'
  ],
  source: 'IAU Constellation Boundaries · IAU Meteor Data Center'
};

DB.perseus = {
  id: 'perseus', name: '英仙座', en: 'PERSEUS', kind: '星座 · 秋季星空',
  tagline: '英雄珀尔修斯与恶魔之眼。',
  desc: '英仙座位于仙后座与御夫座之间，包含食变星大陵五与英仙座双星团。英仙座流星雨的辐射点也位于这里。',
  live: 'constellation',
  stats: [
    { k: '面积', v: '615 平方度' },
    { k: '最亮星', v: '天船三 Mirfak（1.79 等）' },
    { k: '主要恒星', v: '19 颗' },
    { k: '最佳观测', v: '12 月（北半球冬季）' },
    { k: '深空天体', v: '英仙座双星团 · M34' },
    { k: '特殊天体', v: '大陵五 Algol 食变星' }
  ],
  orbit: [
    { k: '赤经', v: '约 3h 30m' },
    { k: '赤纬', v: '约 +45°' },
    { k: '邻接星座', v: '仙后 · 鹿豹 · 御夫 · 金牛 · 白羊' }
  ],
  notes: [
    '大陵五每隔约 2.87 天经历一次食变，亮度从 2.1 等降至 3.4 等。',
    '英仙座双星团 NGC 869 与 NGC 884 距离约 7,500 光年，是年轻疏散星团。',
    '英仙座流星雨每年 8 月中旬达到峰值，源自斯威夫特—塔特尔彗星。'
  ],
  source: 'IAU Constellation Boundaries · SIMBAD'
};

/* ---------- 恒星 ---------- */
const STAR_COLORS = {
  O: '#9bb0ff', B: '#aabfff', A: '#cad7ff', F: '#f8f7ff',
  G: '#fff4ea', K: '#ffd2a1', M: '#ffb56b'
};
const STARS = [
  { key: 'betelgeuse', name: '参宿四', en: 'Betelgeuse', ra: 5.9195, dec: 7.407, mag: 0.42, spec: 'M1-2Ia-ab', dist: 548, color: '#ffb27a', size: 7.8, con: 'orion', note: '红超巨星，半径约为太阳的 700 倍，已进入演化晚期。' },
  { key: 'rigel', name: '参宿七', en: 'Rigel', ra: 5.2423, dec: -8.2016, mag: 0.13, spec: 'B8Ia', dist: 860, color: '#a9c4ff', size: 8.0, con: 'orion', note: '蓝超巨星，光度约为太阳的 12 万倍。' },
  { key: 'bellatrix', name: '参宿五', en: 'Bellatrix', ra: 5.4189, dec: 6.3497, mag: 1.64, spec: 'B2III', dist: 250, color: '#b6c8ff', size: 5.0, con: 'orion' },
  { key: 'mintaka', name: '参宿三', en: 'Mintaka', ra: 5.5334, dec: -0.2991, mag: 2.23, spec: 'O9.5II', dist: 1200, color: '#aabfff', size: 4.4, con: 'orion' },
  { key: 'alnilam', name: '参宿二', en: 'Alnilam', ra: 5.6036, dec: -1.2019, mag: 1.69, spec: 'B0Ia', dist: 1340, color: '#a9c0ff', size: 5.2, con: 'orion' },
  { key: 'alnitak', name: '参宿一', en: 'Alnitak', ra: 5.6793, dec: -1.9426, mag: 1.77, spec: 'O9.7Ib', dist: 1260, color: '#aabfff', size: 5.1, con: 'orion' },
  { key: 'saiph', name: '参宿六', en: 'Saiph', ra: 5.7959, dec: -9.6696, mag: 2.06, spec: 'B0.5Ia', dist: 650, color: '#a9c4ff', size: 4.6, con: 'orion' },
  { key: 'meissa', name: '觜宿一', en: 'Meissa', ra: 5.5855, dec: 9.9342, mag: 3.39, spec: 'O8III', dist: 1100, color: '#aabfff', size: 3.4, con: 'orion' },
  { key: 'dubhe', name: '天枢', en: 'Dubhe', ra: 11.0621, dec: 61.751, mag: 1.79, spec: 'K0III', dist: 123, color: '#ffd2a1', size: 5.0, con: 'ursaMajor' },
  { key: 'merak', name: '天璇', en: 'Merak', ra: 11.0307, dec: 56.382, mag: 2.37, spec: 'A1V', dist: 79.7, color: '#cad7ff', size: 4.0, con: 'ursaMajor' },
  { key: 'phecda', name: '天玑', en: 'Phecda', ra: 11.8972, dec: 53.695, mag: 2.44, spec: 'A0Ve', dist: 83.2, color: '#cad7ff', size: 3.9, con: 'ursaMajor' },
  { key: 'megrez', name: '天权', en: 'Megrez', ra: 12.2571, dec: 57.033, mag: 3.31, spec: 'A3V', dist: 58.4, color: '#dbe5ff', size: 3.2, con: 'ursaMajor' },
  { key: 'alioth', name: '玉衡', en: 'Alioth', ra: 12.9004, dec: 55.960, mag: 1.77, spec: 'A1III-IVp', dist: 82.6, color: '#cad7ff', size: 5.0, con: 'ursaMajor' },
  { key: 'mizar', name: '开阳', en: 'Mizar', ra: 13.3987, dec: 54.925, mag: 2.23, spec: 'A2Vp', dist: 82.9, color: '#d5e0ff', size: 4.3, con: 'ursaMajor' },
  { key: 'alkaid', name: '摇光', en: 'Alkaid', ra: 13.7923, dec: 49.313, mag: 1.86, spec: 'B3V', dist: 103.9, color: '#b9ccff', size: 4.9, con: 'ursaMajor' },
  { key: 'caph', name: '王良一', en: 'Caph', ra: 0.1529, dec: 59.150, mag: 2.27, spec: 'F2III', dist: 54.5, color: '#f8f7ff', size: 4.2, con: 'cassiopeia' },
  { key: 'schedar', name: '王良四', en: 'Schedar', ra: 0.6751, dec: 56.537, mag: 2.24, spec: 'K0IIIa', dist: 228, color: '#ffd2a1', size: 4.3, con: 'cassiopeia' },
  { key: 'gammaCas', name: '策', en: 'Gamma Cas', ra: 0.9451, dec: 60.717, mag: 2.15, spec: 'B0.5IVe', dist: 550, color: '#b6c8ff', size: 4.4, con: 'cassiopeia' },
  { key: 'ruchbah', name: '阁道三', en: 'Ruchbah', ra: 1.4303, dec: 60.235, mag: 2.68, spec: 'A5IV', dist: 99.4, color: '#dbe5ff', size: 3.7, con: 'cassiopeia' },
  { key: 'segin', name: '阁道二', en: 'Segin', ra: 1.9066, dec: 63.670, mag: 3.35, spec: 'B3IV', dist: 410, color: '#b9ccff', size: 3.2, con: 'cassiopeia' },
  { key: 'antares', name: '心宿二', en: 'Antares', ra: 16.4901, dec: -26.432, mag: 1.06, spec: 'M1.5Iab', dist: 550, color: '#ff9a63', size: 7.0, con: 'scorpius', note: '红超巨星，直径为太阳的约 700 倍。' },
  { key: 'shaula', name: '尾宿八', en: 'Shaula', ra: 17.5601, dec: -37.104, mag: 1.62, spec: 'B2IV', dist: 570, color: '#b6c8ff', size: 5.1, con: 'scorpius' },
  { key: 'sargas', name: '尾宿五', en: 'Sargas', ra: 17.6221, dec: -42.998, mag: 1.86, spec: 'F1II', dist: 300, color: '#f8f7ff', size: 4.9, con: 'scorpius' },
  { key: 'dschubba', name: '房宿三', en: 'Dschubba', ra: 16.0056, dec: -22.622, mag: 2.29, spec: 'B0.3IV', dist: 490, color: '#aabfff', size: 4.2, con: 'scorpius' },
  { key: 'acrab', name: '房宿四', en: 'Acrab', ra: 16.0906, dec: -19.805, mag: 2.56, spec: 'B1V', dist: 400, color: '#aabfff', size: 4.0, con: 'scorpius' },
  { key: 'lesath', name: '尾宿九', en: 'Lesath', ra: 17.5123, dec: -37.296, mag: 2.70, spec: 'B2IV', dist: 580, color: '#b6c8ff', size: 3.9, con: 'scorpius' },
  { key: 'deneb', name: '天津四', en: 'Deneb', ra: 20.6905, dec: 45.280, mag: 1.25, spec: 'A2Ia', dist: 2600, color: '#f2f5ff', size: 8.2, con: 'cygnus', note: '白超巨星，光度约为太阳的 20 万倍。' },
  { key: 'sadr', name: '天津一', en: 'Sadr', ra: 20.3705, dec: 40.257, mag: 2.23, spec: 'F8Iab', dist: 1800, color: '#f8f7ff', size: 4.5, con: 'cygnus' },
  { key: 'gienah', name: '天津九', en: 'Gienah', ra: 20.7702, dec: 33.970, mag: 2.48, spec: 'K0III', dist: 72.7, color: '#ffd2a1', size: 3.9, con: 'cygnus' },
  { key: 'deltaCyg', name: 'δ Cyg', en: 'Delta Cygni', ra: 19.7495, dec: 45.131, mag: 2.87, spec: 'B9.5IV', dist: 165, color: '#cad7ff', size: 3.6, con: 'cygnus' },
  { key: 'albireo', name: '辇道增七', en: 'Albireo', ra: 19.5121, dec: 27.960, mag: 3.05, spec: 'K3II + B8V', dist: 430, color: '#ffd2a1', size: 3.5, con: 'cygnus' },
  { key: 'zetaCyg', name: 'ζ Cyg', en: 'Zeta Cygni', ra: 21.2149, dec: 30.227, mag: 3.21, spec: 'G8III', dist: 143, color: '#fff4ea', size: 3.3, con: 'cygnus' },
  { key: 'regulus', name: '轩辕十四', en: 'Regulus', ra: 10.1395, dec: 11.967, mag: 1.40, spec: 'B7V', dist: 79.3, color: '#b9ccff', size: 5.7, con: 'leo' },
  { key: 'denebola', name: '五帝座一', en: 'Denebola', ra: 11.8177, dec: 14.572, mag: 2.14, spec: 'A3V', dist: 35.9, color: '#dbe5ff', size: 4.3, con: 'leo' },
  { key: 'algieba', name: '轩辕十二', en: 'Algieba', ra: 10.3328, dec: 19.841, mag: 2.08, spec: 'K1III', dist: 130, color: '#ffd2a1', size: 4.5, con: 'leo' },
  { key: 'zosma', name: '西上相', en: 'Zosma', ra: 11.2351, dec: 20.524, mag: 2.56, spec: 'A4V', dist: 58.4, color: '#dbe5ff', size: 4.0, con: 'leo' },
  { key: 'chort', name: '西次相', en: 'Chort', ra: 11.2373, dec: 15.430, mag: 3.33, spec: 'A2IV', dist: 165, color: '#dbe5ff', size: 3.2, con: 'leo' },
  { key: 'adhafera', name: '轩辕十一', en: 'Adhafera', ra: 10.2782, dec: 23.417, mag: 3.44, spec: 'F0III', dist: 274, color: '#f8f7ff', size: 3.1, con: 'leo' },
  { key: 'rasalas', name: 'μ Leo', en: 'Rasalas', ra: 9.8794, dec: 26.007, mag: 3.88, spec: 'K2III', dist: 124, color: '#ffd2a1', size: 2.9, con: 'leo' },
  { key: 'aldebaran', name: '毕宿五', en: 'Aldebaran', ra: 4.5987, dec: 16.509, mag: 0.86, spec: 'K5III', dist: 65.3, color: '#ffc17a', size: 7.1, con: 'taurus', note: '橙色巨星，半径约为太阳的 44 倍。' },
  { key: 'elnath', name: '五车五', en: 'Elnath', ra: 5.4382, dec: 28.608, mag: 1.65, spec: 'B7III', dist: 134, color: '#b9ccff', size: 5.1, con: 'taurus' },
  { key: 'alcyone', name: '昴宿六', en: 'Alcyone', ra: 3.7833, dec: 24.105, mag: 2.87, spec: 'B7IIIe', dist: 444, color: '#b9ccff', size: 3.6, con: 'taurus' },
  { key: 'thetaTau', name: 'θ Tau', en: 'Theta Tauri', ra: 4.4778, dec: 15.871, mag: 3.40, spec: 'A7III', dist: 165, color: '#dbe5ff', size: 3.1, con: 'taurus' },
  { key: 'sirius', name: '天狼星', en: 'Sirius', ra: 6.7525, dec: -16.716, mag: -1.46, spec: 'A1V', dist: 8.60, color: '#dce8ff', size: 9.2, con: 'canisMajor', note: '全天最亮恒星，拥有一颗白矮星伴星。' },
  { key: 'mirzam', name: '军市一', en: 'Mirzam', ra: 6.3779, dec: -17.956, mag: 1.98, spec: 'B1II-III', dist: 500, color: '#aabfff', size: 4.6, con: 'canisMajor' },
  { key: 'wezen', name: '弧矢一', en: 'Wezen', ra: 7.1399, dec: -26.393, mag: 1.83, spec: 'F8Ia', dist: 1600, color: '#f8f7ff', size: 4.9, con: 'canisMajor' },
  { key: 'adhara', name: '弧矢七', en: 'Adhara', ra: 6.9770, dec: -28.972, mag: 1.50, spec: 'B2II', dist: 430, color: '#aabfff', size: 5.4, con: 'canisMajor' },
  { key: 'aludra', name: '弧矢二', en: 'Aludra', ra: 7.4016, dec: -29.303, mag: 2.45, spec: 'B5Ia', dist: 2000, color: '#aabfff', size: 4.0, con: 'canisMajor' },
  { key: 'vega', name: '织女星', en: 'Vega', ra: 18.6156, dec: 38.784, mag: 0.03, spec: 'A0V', dist: 25.0, color: '#d5e0ff', size: 7.4, con: 'lyra', note: '曾是天文测光的零点基准星，自转极快。' },
  { key: 'sheliak', name: '渐台二', en: 'Sheliak', ra: 18.8347, dec: 33.363, mag: 3.52, spec: 'B6-8II', dist: 960, color: '#b6c8ff', size: 3.1, con: 'lyra' },
  { key: 'sulafat', name: '渐台三', en: 'Sulafat', ra: 18.9824, dec: 32.690, mag: 3.25, spec: 'B9III', dist: 620, color: '#cad7ff', size: 3.3, con: 'lyra' },
  { key: 'deltaLyr', name: 'δ Lyr', en: 'Delta Lyrae', ra: 18.9083, dec: 36.899, mag: 4.30, spec: 'M4II', dist: 900, color: '#ff9a63', size: 2.7, con: 'lyra' },
  { key: 'acrux', name: '十字架二', en: 'Acrux', ra: 12.4433, dec: -63.099, mag: 0.76, spec: 'B0.5IV', dist: 321, color: '#aabfff', size: 7.0, con: 'crux' },
  { key: 'mimosa', name: '十字架三', en: 'Mimosa', ra: 12.7953, dec: -59.689, mag: 1.25, spec: 'B0.5III', dist: 280, color: '#aabfff', size: 5.7, con: 'crux' },
  { key: 'gacrux', name: '十字架一', en: 'Gacrux', ra: 12.5194, dec: -57.113, mag: 1.63, spec: 'M3.5III', dist: 88.6, color: '#ffb27a', size: 5.3, con: 'crux' },
  { key: 'deltaCru', name: '十字架四', en: 'Delta Crucis', ra: 12.2525, dec: -58.749, mag: 2.79, spec: 'B2IV', dist: 345, color: '#b6c8ff', size: 3.7, con: 'crux' },
  { key: 'alpheratz', name: '壁宿二', en: 'Alpheratz', ra: 0.1398, dec: 29.091, mag: 2.07, spec: 'B8IVpMnHg', dist: 97, color: '#b9ccff', size: 4.6, con: 'andromeda' },
  { key: 'mirach', name: '奎宿九', en: 'Mirach', ra: 1.1621, dec: 35.621, mag: 2.05, spec: 'M0III', dist: 197, color: '#ffb27a', size: 4.7, con: 'andromeda' },
  { key: 'almach', name: '天大将军一', en: 'Almach', ra: 2.0649, dec: 42.330, mag: 2.10, spec: 'K3IIb', dist: 390, color: '#ffd2a1', size: 4.6, con: 'andromeda' },
  { key: 'castor', name: '北河二', en: 'Castor', ra: 7.5766, dec: 31.888, mag: 1.58, spec: 'A1V', dist: 51.0, color: '#d5e0ff', size: 5.3, con: 'gemini' },
  { key: 'pollux', name: '北河三', en: 'Pollux', ra: 7.7553, dec: 28.026, mag: 1.14, spec: 'K0III', dist: 33.8, color: '#ffd2a1', size: 6.2, con: 'gemini' },
  { key: 'alhena', name: '井宿三', en: 'Alhena', ra: 6.6285, dec: 16.399, mag: 1.92, spec: 'A1.5IV', dist: 109, color: '#dbe5ff', size: 4.8, con: 'gemini' },
  { key: 'wasat', name: 'δ Gem', en: 'Wasat', ra: 7.3354, dec: 21.982, mag: 3.53, spec: 'F0IV', dist: 60.5, color: '#f8f7ff', size: 3.1, con: 'gemini' },
  { key: 'mirfak', name: '天船三', en: 'Mirfak', ra: 3.4054, dec: 49.861, mag: 1.79, spec: 'F5Ib', dist: 510, color: '#fff4ea', size: 5.0, con: 'perseus' },
  { key: 'algol', name: '大陵五', en: 'Algol', ra: 3.1361, dec: 40.957, mag: 2.09, spec: 'B8V', dist: 90, color: '#b9ccff', size: 4.6, con: 'perseus', note: '著名食变星，每 2.87 天发生一次亮度下降。' },
  { key: 'zetaPer', name: 'ζ Per', en: 'Zeta Persei', ra: 3.9022, dec: 31.884, mag: 2.85, spec: 'B1Ib', dist: 750, color: '#aabfff', size: 3.6, con: 'perseus' },
  { key: 'epsilonPer', name: 'ε Per', en: 'Epsilon Persei', ra: 3.9642, dec: 40.010, mag: 2.89, spec: 'B0.5V', dist: 640, color: '#aabfff', size: 3.6, con: 'perseus' },
  { key: 'polaris', name: '北极星', en: 'Polaris', ra: 2.5303, dec: 89.264, mag: 1.98, spec: 'F7Ib', dist: 433, color: '#f8f7ff', size: 5.2, con: null, note: '一颗造父变星，当前非常接近北天极。' }
];

const CONSTELLATIONS = [
  { id: 'orion', name: '猎户座', en: 'ORION', stars: ['betelgeuse', 'rigel', 'bellatrix', 'mintaka', 'alnilam', 'alnitak', 'saiph', 'meissa'], lines: [['betelgeuse', 'bellatrix'], ['betelgeuse', 'alnitak'], ['bellatrix', 'mintaka'], ['mintaka', 'alnilam'], ['alnilam', 'alnitak'], ['mintaka', 'rigel'], ['alnitak', 'saiph'], ['rigel', 'saiph'], ['meissa', 'betelgeuse'], ['meissa', 'bellatrix']] },
  { id: 'ursaMajor', name: '大熊座', en: 'URSA MAJOR', stars: ['dubhe', 'merak', 'phecda', 'megrez', 'alioth', 'mizar', 'alkaid'], lines: [['dubhe', 'merak'], ['merak', 'phecda'], ['phecda', 'megrez'], ['megrez', 'dubhe'], ['megrez', 'alioth'], ['alioth', 'mizar'], ['mizar', 'alkaid']] },
  { id: 'cassiopeia', name: '仙后座', en: 'CASSIOPEIA', stars: ['caph', 'schedar', 'gammaCas', 'ruchbah', 'segin'], lines: [['caph', 'schedar'], ['schedar', 'gammaCas'], ['gammaCas', 'ruchbah'], ['ruchbah', 'segin']] },
  { id: 'scorpius', name: '天蝎座', en: 'SCORPIUS', stars: ['antares', 'shaula', 'sargas', 'dschubba', 'acrab', 'lesath'], lines: [['dschubba', 'acrab'], ['dschubba', 'antares'], ['antares', 'sargas'], ['sargas', 'shaula'], ['shaula', 'lesath']] },
  { id: 'cygnus', name: '天鹅座', en: 'CYGNUS', stars: ['deneb', 'sadr', 'gienah', 'deltaCyg', 'albireo', 'zetaCyg'], lines: [['deneb', 'sadr'], ['sadr', 'albireo'], ['sadr', 'deltaCyg'], ['sadr', 'gienah'], ['gienah', 'zetaCyg']] },
  { id: 'leo', name: '狮子座', en: 'LEO', stars: ['regulus', 'denebola', 'algieba', 'zosma', 'chort', 'adhafera', 'rasalas'], lines: [['regulus', 'algieba'], ['algieba', 'zosma'], ['zosma', 'denebola'], ['denebola', 'chort'], ['chort', 'regulus'], ['algieba', 'adhafera'], ['adhafera', 'rasalas']] },
  { id: 'taurus', name: '金牛座', en: 'TAURUS', stars: ['aldebaran', 'elnath', 'alcyone', 'thetaTau'], lines: [['aldebaran', 'elnath'], ['aldebaran', 'thetaTau'], ['thetaTau', 'alcyone'], ['alcyone', 'elnath']] },
  { id: 'canisMajor', name: '大犬座', en: 'CANIS MAJOR', stars: ['sirius', 'mirzam', 'wezen', 'adhara', 'aludra'], lines: [['sirius', 'mirzam'], ['sirius', 'wezen'], ['wezen', 'adhara'], ['adhara', 'aludra'], ['wezen', 'aludra']] },
  { id: 'lyra', name: '天琴座', en: 'LYRA', stars: ['vega', 'sheliak', 'sulafat', 'deltaLyr'], lines: [['vega', 'sheliak'], ['vega', 'sulafat'], ['sheliak', 'sulafat'], ['sulafat', 'deltaLyr']] },
  { id: 'crux', name: '南十字座', en: 'CRUX', stars: ['acrux', 'mimosa', 'gacrux', 'deltaCru'], lines: [['acrux', 'gacrux'], ['mimosa', 'deltaCru'], ['acrux', 'mimosa'], ['gacrux', 'deltaCru']] },
  { id: 'andromeda', name: '仙女座', en: 'ANDROMEDA', stars: ['alpheratz', 'mirach', 'almach'], lines: [['alpheratz', 'mirach'], ['mirach', 'almach']] },
  { id: 'gemini', name: '双子座', en: 'GEMINI', stars: ['castor', 'pollux', 'alhena', 'wasat'], lines: [['castor', 'pollux'], ['pollux', 'alhena'], ['castor', 'wasat'], ['wasat', 'alhena']] },
  { id: 'perseus', name: '英仙座', en: 'PERSEUS', stars: ['mirfak', 'algol', 'zetaPer', 'epsilonPer'], lines: [['mirfak', 'algol'], ['algol', 'zetaPer'], ['zetaPer', 'epsilonPer'], ['epsilonPer', 'mirfak']] }
];

/* ---------- 恒星档案 ---------- */
STARS.forEach(s => {
  DB[s.key] = {
    id: s.key, name: s.name, en: s.en.toUpperCase(), kind: '恒星',
    tagline: `${s.spec} · 视星等 ${s.mag.toFixed(2)}`,
    desc: s.note || `${s.name}（${s.en}）是一颗 ${s.spec} 型恒星，距离地球约 ${s.dist.toLocaleString('en-US')} 光年。它在当前星座视场中具有显著亮度。`,
    live: 'star',
    stats: [
      { k: '光谱型', v: s.spec, n: '光谱型反映恒星表面温度与电离特征。' },
      { k: '视星等', v: s.mag.toFixed(2), n: '数值越小越亮；天狼星为 −1.46。' },
      { k: '距离', v: `${s.dist.toLocaleString('en-US')} 光年`, n: '基于视差、星团拟合或光谱估计，部分为近似值。' },
      { k: '赤经', v: raText(s.ra), n: 'J2000 历元赤道坐标。' },
      { k: '赤纬', v: decText(s.dec), n: 'J2000 历元赤道坐标。' },
      { k: '所属星座', v: s.con ? (DB[s.con]?.name || s.con) : '北天极附近', n: '星座是观测区域的划分，并非恒星的物理集团。' }
    ],
    orbit: [],
    notes: [
      '星等是视亮度，不等同于真实光度；距离差异会显著改变观感。',
      '恒星颜色反映表面温度：蓝白最热，橙红较冷。',
      s.note || '恒星在星图中的位置会因自行缓慢变化，但肉眼短期内几乎无法察觉。'
    ],
    source: 'SIMBAD · Gaia DR3 · IAU',
    coords: s
  };
});

/* ---------- 深空天体 ---------- */
DB.m31 = {
  id: 'm31', name: '仙女座星系', en: 'ANDROMEDA GALAXY', kind: '旋涡星系 · M31',
  tagline: '离银河系最近的大型旋涡星系。',
  desc: '仙女座星系距离地球约 253 万光年，是本星系群中最大的旋涡星系。它正以约 110 km/s 接近银河系，两者预计在约 45 亿年后开始并合。',
  live: 'deepObject',
  stats: [
    { k: '类型', v: 'SA(s)b' },
    { k: '距离', v: '约 253.7 万光年' },
    { k: '直径', v: '约 152,000 光年' },
    { k: '质量', v: '约 1.5 × 10¹² M☉' },
    { k: '恒星数量', v: '约 10¹²' },
    { k: '视星等', v: '+3.44' }
  ],
  orbit: [
    { k: '赤经', v: '0h 42m 44s' },
    { k: '赤纬', v: '+41° 16′' },
    { k: '所在星座', v: '仙女座' },
    { k: '接近速度', v: '约 110 km/s' },
    { k: '并合时间', v: '约 45 亿年后' }
  ],
  notes: [
    '在暗夜环境下，M31 是肉眼可见的最远天体之一。',
    '它拥有约 1 万亿颗恒星，卫星星系包括 M32 与 M110。',
    '仙女座星系与银河系的质量、结构差异使并合后的形态仍存在不确定性。'
  ],
  source: 'NASA/IPAC Extragalactic Database · Gaia DR3',
  coords: { ra: 0.7123, dec: 41.269, scale: 16 }
};

DB.m42 = {
  id: 'm42', name: '猎户座大星云', en: 'ORION NEBULA', kind: '发射星云 · M42',
  tagline: '离地球最近的大质量恒星形成区之一。',
  desc: '猎户座大星云位于猎户腰带下方，距离约 1,344 光年。它被年轻炽热恒星的紫外辐射电离而发光，内部原行星盘与年轻恒星正被望远镜逐一分辨。',
  live: 'deepObject',
  stats: [
    { k: '类型', v: '发射星云 / H II 区' },
    { k: '距离', v: '约 1,344 光年' },
    { k: '直径', v: '约 24 光年' },
    { k: '质量', v: '约 2,000 M☉' },
    { k: '年龄', v: '约 300 万年' },
    { k: '视星等', v: '+4.0' }
  ],
  orbit: [
    { k: '赤经', v: '5h 35m 17s' },
    { k: '赤纬', v: '−5° 23′' },
    { k: '所在星座', v: '猎户座' },
    { k: '电离源', v: '猎户座四边形星团' }
  ],
  notes: [
    'M42 是哈勃空间望远镜早期最著名的观测目标之一。',
    '星云中心的四边形星团包含四颗年轻的大质量恒星。',
    '星云与地球之间仍有大量尘埃，可见光图像只能看到其部分结构。'
  ],
  source: 'NASA/ESA Hubble · SIMBAD',
  coords: { ra: 5.5881, dec: -5.391, scale: 10 }
};

DB.m1 = {
  id: 'm1', name: '蟹状星云', en: 'CRAB NEBULA', kind: '超新星遗迹 · M1',
  tagline: '公元 1054 年超新星爆发留下的扩张残骸。',
  desc: '蟹状星云是公元 1054 年超新星爆发留下的遗迹，距离约 6,500 光年。中心是一颗每秒自转约 30 次的脉冲星，持续向星云注入高能粒子。',
  live: 'deepObject',
  stats: [
    { k: '类型', v: '超新星遗迹' },
    { k: '距离', v: '约 6,500 光年' },
    { k: '直径', v: '约 11 光年' },
    { k: '爆发年份', v: '1054 年' },
    { k: '脉冲星周期', v: '33.5 毫秒' },
    { k: '视星等', v: '+8.4' }
  ],
  orbit: [
    { k: '赤经', v: '5h 34m 32s' },
    { k: '赤纬', v: '+22° 01′' },
    { k: '所在星座', v: '金牛座' },
    { k: '膨胀速度', v: '约 1,500 km/s' }
  ],
  notes: [
    '中国宋代文献记录了 1054 年的“天关客星”，与蟹状星云位置吻合。',
    '中心脉冲星是一颗高速自转的中子星，直径仅约 20 公里。',
    '蟹状星云是射电、X 射线与伽马射线天文学的重要校准源。'
  ],
  source: 'NASA Chandra · Hubble · IAU',
  coords: { ra: 5.5755, dec: 22.014, scale: 8 }
};

DB.cygnusX1 = {
  id: 'cygnusX1', name: '天鹅座 X-1', en: 'CYGNUS X-1', kind: '恒星级黑洞',
  tagline: '人类第一个被广泛接受的黑洞候选体。',
  desc: '天鹅座 X-1 是一个 X 射线双星系统，包含一颗约 21 倍太阳质量的黑洞与一颗蓝超巨星伴星。黑洞吸积伴星物质，在 X 射线波段强烈辐射。',
  live: 'deepObject',
  stats: [
    { k: '类型', v: '恒星级黑洞双星' },
    { k: '黑洞质量', v: '约 21.2 M☉' },
    { k: '距离', v: '约 7,240 光年' },
    { k: '伴星', v: 'HDE 226868（O9.7Iab）' },
    { k: '轨道周期', v: '5.6 天' },
    { k: '发现', v: '1964 年' }
  ],
  orbit: [
    { k: '赤经', v: '19h 58m 22s' },
    { k: '赤纬', v: '+35° 12′' },
    { k: '所在星座', v: '天鹅座' },
    { k: 'X 射线辐射', v: '持续 + 瞬变' }
  ],
  notes: [
    '天鹅座 X-1 是第一个被观测到 X 射线辐射的黑洞候选体。',
    '伴星物质通过洛希瓣溢出形成吸积盘，而非直接落入视界。',
    '霍金与索恩在 1974 年曾就它是否为黑洞打赌，霍金认输。'
  ],
  source: 'NASA Chandra · MNRAS',
  coords: { ra: 19.9715, dec: 35.202, scale: 6 }
};

/* ---------- 尺度元数据 ---------- */
const LEVEL_META = {
  earth: {
    name: '近地轨道', en: 'EARTH ORBIT', scale: '1.5 × 10⁴ km',
    kind: 'PLANETARY SCIENCE',
    tagline: '在约 400 公里的高度回望，地球是一颗被薄蓝大气包裹的水行星。',
    desc: '这是最接近人类日常经验的尺度。地球自转、云层移动、月球绕行，构成一个持续变化的引力系统。',
    stats: [
      { k: '尺度', v: '10⁴ km' },
      { k: '地球直径', v: '12,742 km' },
      { k: '月球距离', v: '384,400 km' },
      { k: '模拟对象', v: '地球 · 月球' }
    ],
    notes: ['拖动视角观察昼夜分界线；点击地球或月球展开档案。', '地球云层与城市灯光为动态着色，城市灯光仅在夜半球出现。'],
    catalog: ['earth', 'moon', 'sun'],
    source: 'NASA Visible Earth · NASA Moon Fact Sheet'
  },
  solar: {
    name: '太阳系', en: 'SOLAR SYSTEM', scale: '1.4 × 10⁹ km',
    kind: 'PLANETARY SYSTEM',
    tagline: '八颗行星沿真实轨道方向运行，太阳占据系统质量的 99.86%。',
    desc: '行星位置由 J2000 平均轨道要素近似计算，并随模拟时间推进。轨道距离被压缩，但质量、周期比例、倾角与运动方向保持真实。',
    stats: [
      { k: '尺度', v: '约 60 AU' },
      { k: '恒星', v: '太阳 · G2V' },
      { k: '行星', v: '8 颗' },
      { k: '小行星带', v: '火星—木星之间' }
    ],
    notes: ['点击任意行星聚焦并查看实时日心距与轨道速度。', '红色光晕表示太阳风粒子，大小按真实质量层级压缩。'],
    catalog: ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'],
    source: 'NASA JPL Approximate Positions of the Planets · IAU'
  },
  galaxy: {
    name: '银河系', en: 'MILKY WAY', scale: '9.5 × 10¹⁷ km',
    kind: 'GALACTIC STRUCTURE',
    tagline: '四条主旋臂、一个中央棒与约 26,000 光年外的太阳。',
    desc: '银河系是一个棒旋星系。这里的星点位置与旋臂结构为可视化重建，旋转、尺度与质量数据来自观测约束。',
    stats: [
      { k: '尺度', v: '约 105,700 ly' },
      { k: '恒星', v: '1–4 × 10¹¹' },
      { k: '中心黑洞', v: '4.3 × 10⁶ M☉' },
      { k: '太阳位置', v: '猎户臂' }
    ],
    notes: ['星点亮度与颜色用于区分年轻蓝星、老年黄星与核球星族。', '点击太阳系标记，可看到我们在银河系中的位置。'],
    catalog: ['galaxy', 'sgrA', 'sunPosition', 'm31'],
    source: 'Gaia DR3 · NASA/IPAC · EHT 2022'
  },
  deep: {
    name: '深空星图', en: 'DEEP SKY', scale: 'LOCAL SKY',
    kind: 'CELESTIAL SPHERE',
    tagline: '从银河系回望本地星空：星座、星云与黑洞共享同一片天球。',
    desc: '这里以地球观测者的视角重建天球。星座是视线方向的图案，而非恒星在空间中的物理集团；恒星距离从数光年延伸到数千光年。',
    stats: [
      { k: '尺度', v: '本地星图' },
      { k: '星座', v: '13 个' },
      { k: '恒星样本', v: '亮星 + 背景星场' },
      { k: '深空天体', v: 'M31 · M42 · M1 · Sgr A*' }
    ],
    notes: ['拖动视角环顾天球；点击星座标签或目录条目定位。', '黑洞吸积盘为艺术化可视化；点开说明可查看科学依据。'],
    catalog: ['sgrA', 'm31', 'm42', 'm1', 'cygnusX1', 'orion', 'ursaMajor', 'cassiopeia', 'scorpius', 'cygnus', 'leo', 'taurus', 'canisMajor', 'lyra', 'crux', 'andromeda', 'gemini', 'perseus', 'betelgeuse', 'sirius', 'vega'],
    source: 'IAU · SIMBAD · NASA · EHT'
  }
};

const LEVEL_ORDER = ['earth', 'solar', 'galaxy', 'deep'];

/* ============================================================
   2. 渲染器
   ============================================================ */
const container = $('#webgl');
const renderer = new THREE.WebGLRenderer({
  antialias: true, alpha: false, powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

const composer = new EffectComposer(renderer);
composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight), 0.8, 0.55, 0.8
);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

const state = {
  level: 'earth',
  started: false,
  transitioning: false,
  selectedId: null,
  hoveredId: null,
  hoveredObject: null,
  selectedObject: null,
  labels: true,
  orbits: true,
  motion: !REDUCED,
  panelOpen: false,
  lastWheel: 0,
  wheelAccum: 0
};

const texLoader = new THREE.TextureLoader();
const texCache = {};
const TEX = window.COSMOS_TEX || {};

function loadTexture(key, fallback, srgb = true) {
  if (texCache[key]) return texCache[key];
  const src = TEX[key] || fallback;
  const tex = texLoader.load(src);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  texCache[key] = tex;
  return tex;
}

const ASSET_ROOT = './assets/textures/';
const EARTH_TEX = loadTexture('earthDay', ASSET_ROOT + 'earth_day.jpg', true);
const CLOUD_TEX = loadTexture('earthClouds', ASSET_ROOT + 'earth_clouds.jpg', false);
const LIGHTS_TEX = loadTexture('earthNight', ASSET_ROOT + 'earth_night.jpg', true);
const MOON_TEX = loadTexture('moon', ASSET_ROOT + 'moon.jpg', true);
const SKY_TEX = loadTexture('milkyWaySky', ASSET_ROOT + 'stars_milky_way.jpg', true);
const SATURN_RING_TEX = loadTexture('saturnRing', ASSET_ROOT + 'saturn_ring.png', true);
const PLANET_TEX = {};
['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'sun'].forEach(id => {
  PLANET_TEX[id] = loadTexture('planet_' + id, ASSET_ROOT + id + '.jpg', true);
});

/* ============================================================
   3. 共享贴图与材质
   ============================================================ */
function canvasTexture(draw, w = 256, h = 256, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

const GLOW_TEX = canvasTexture((ctx, w, h) => {
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(.18, 'rgba(255,245,225,.72)');
  g.addColorStop(.42, 'rgba(255,190,120,.2)');
  g.addColorStop(1, 'rgba(255,150,80,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
});

const STAR_TEX = canvasTexture((ctx, w, h) => {
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(.16, 'rgba(255,255,255,.9)');
  g.addColorStop(.5, 'rgba(190,215,255,.18)');
  g.addColorStop(1, 'rgba(150,190,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
});

const RING_TEX = canvasTexture((ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, h / 2, w * .30, w / 2, h / 2, w * .43);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(.58, 'rgba(255,255,255,.06)');
  g.addColorStop(.72, 'rgba(255,255,255,.95)');
  g.addColorStop(.79, 'rgba(255,255,255,.32)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}, 256, 256, true);

// 科普 UI 使用细角标，不再用巨大的双圆环遮住天体
const SELECT_TEX = canvasTexture((ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(190,240,255,.88)';
  ctx.lineWidth = 2;
  ctx.shadowColor = 'rgba(110,215,255,.65)';
  ctx.shadowBlur = 5;
  const c = w / 2, r = w * .34;
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    ctx.beginPath();
    ctx.arc(c, c, r, a - .16, a + .16);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * (r - 5), c + Math.sin(a) * (r - 5));
    ctx.lineTo(c + Math.cos(a) * (r + 5), c + Math.sin(a) * (r + 5));
    ctx.stroke();
  }
}, 256, 256, true);

const NEBULA_TEX = canvasTexture((ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  const palette = [
    ['rgba(120,80,255,.30)', 'rgba(20,10,60,0)'],
    ['rgba(255,90,170,.20)', 'rgba(30,5,30,0)'],
    ['rgba(50,180,255,.22)', 'rgba(5,20,50,0)']
  ];
  for (let i = 0; i < 34; i++) {
    const p = palette[i % palette.length];
    const x = Math.random() * w, y = Math.random() * h;
    const r = 28 + Math.random() * 88;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, p[0]);
    g.addColorStop(1, p[1]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
}, 512, 512, true);

const GALAXY_SPRITE_TEX = canvasTexture((ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-0.35);
  for (let i = 0; i < 7; i++) {
    const rw = w * (0.44 - i * 0.045);
    const rh = h * (0.15 - i * 0.012);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rw);
    g.addColorStop(0, 'rgba(255,240,210,.42)');
    g.addColorStop(.5, 'rgba(190,200,255,.13)');
    g.addColorStop(1, 'rgba(120,140,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, rw, rh, 0, 0, TAU);
    ctx.fill();
  }
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.12);
  core.addColorStop(0, 'rgba(255,255,245,.95)');
  core.addColorStop(.35, 'rgba(255,225,160,.55)');
  core.addColorStop(1, 'rgba(255,190,120,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.12, 0, TAU);
  ctx.fill();
}, 512, 512, true);

const HII_TEX = canvasTexture((ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  for (let i = 0; i < 12; i++) {
    const x = w / 2 + gaussian() * w * .13;
    const y = h / 2 + gaussian() * h * .13;
    const r = w * (.08 + Math.random() * .16);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,160,220,.55)');
    g.addColorStop(.45, 'rgba(160,90,255,.18)');
    g.addColorStop(1, 'rgba(80,40,160,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
}, 256, 256, true);

const BLACK_HOLE_TEX = canvasTexture((ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(.34, 'rgba(0,0,0,1)');
  g.addColorStop(.37, 'rgba(255,190,120,.08)');
  g.addColorStop(.4, 'rgba(255,220,170,.6)');
  g.addColorStop(.44, 'rgba(255,130,60,.22)');
  g.addColorStop(.58, 'rgba(255,90,30,.06)');
  g.addColorStop(1, 'rgba(255,80,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}, 512, 512, true);

const NOISE_GLSL = `
  float hash31(vec3 p){
    p = fract(p * 0.3183099 + .1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float vnoise(vec3 p){
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash31(i+vec3(0,0,0)),hash31(i+vec3(1,0,0)),f.x),
                   mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x),
                   mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y),f.z);
  }
  float fbm3(vec3 p){
    float v = 0.0, a = 0.5;
    for(int i=0;i<5;i++){
      v += a * vnoise(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }
`;

const starMaterials = [];
function makeStarMaterial(scale = 300, twinkle = .28, crisp = 0) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.8) },
      uScale: { value: scale },
      uTwinkle: { value: twinkle },
      uOpacity: { value: 1 },
      uCrisp: { value: crisp }
    },
    vertexShader: `
      attribute float aSize;
      attribute vec3 aColor;
      attribute float aPhase;
      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uScale;
      uniform float uTwinkle;
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vAlpha;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float tw = 1.0 - uTwinkle + uTwinkle * (0.5 + 0.5 * sin(uTime * 1.35 + aPhase * 6.28318));
        gl_PointSize = aSize * tw * uPixelRatio * (uScale / max(1.0, -mv.z));
        gl_PointSize = clamp(gl_PointSize, 0.65, 34.0);
        gl_Position = projectionMatrix * mv;
        vColor = aColor;
        vAlpha = (0.7 + 0.3 * tw) * uOpacity;
      }
    `,
    fragmentShader: `
      uniform float uCrisp;
      varying vec3 vColor;
      varying float vAlpha;
      void main(){
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        float core = exp(-d * d * 210.0);
        float halo = (1.0 - smoothstep(0.05, 0.5, d)) * mix(1.0, 0.34, uCrisp);
        float rays = (exp(-abs(uv.x) * 105.0) + exp(-abs(uv.y) * 105.0))
          * (1.0 - smoothstep(0.04, 0.48, d)) * uCrisp;
        float a = clamp(core + halo * 0.72 + rays * 0.11, 0.0, 1.0);
        gl_FragColor = vec4(vColor * (1.08 + core * uCrisp * 0.55), a * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  starMaterials.push(mat);
  return mat;
}

function makeStarField({ count = 2400, radius = 90, minSize = .55, maxSize = 2.1, band = false, brightness = 1 }) {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const phase = new Float32Array(count);
  const palette = [
    [0.66, 0.78, 1.0], [0.82, 0.88, 1.0], [1.0, 1.0, 1.0],
    [1.0, 0.93, 0.82], [1.0, 0.78, 0.55], [1.0, 0.66, 0.42]
  ];
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    let x, y, z;
    if (band) {
      const a = Math.random() * TAU;
      const rr = radius * (0.94 + Math.random() * 0.08);
      const off = gaussian() * radius * 0.07;
      x = Math.cos(a) * rr;
      z = Math.sin(a) * rr;
      y = off;
      // 倾斜银道带
      const cy = Math.cos(.55), sy = Math.sin(.55);
      const y2 = y * cy - z * sy;
      const z2 = y * sy + z * cy;
      y = y2; z = z2;
    } else {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * TAU;
      const s = Math.sqrt(1 - u * u);
      const rr = radius * (0.88 + Math.random() * 0.16);
      x = rr * s * Math.cos(a);
      y = rr * u;
      z = rr * s * Math.sin(a);
    }
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    const p = palette[Math.floor(Math.pow(Math.random(), 1.4) * palette.length)] || palette[0];
    const b = brightness * (0.55 + Math.random() * 0.55);
    col[i * 3] = p[0] * b; col[i * 3 + 1] = p[1] * b; col[i * 3 + 2] = p[2] * b;
    size[i] = minSize + Math.pow(Math.random(), 2.4) * (maxSize - minSize);
    phase[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  const points = new THREE.Points(geo, makeStarMaterial(band ? 420 : 300, .22));
  points.frustumCulled = false;
  return points;
}

function makeGlowSprite(tex, color, scale, opacity) {
  const mat = new THREE.SpriteMaterial({
    map: tex, color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const sp = new THREE.Sprite(mat);
  sp.scale.setScalar(scale);
  return sp;
}

function makeSkyDome(radius, gain = 2.4) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: SKY_TEX }, uGain: { value: gain } },
    vertexShader: `
      varying vec2 vUv;
      void main(){
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uGain;
      varying vec2 vUv;
      void main(){
        vec3 sky = texture2D(uMap, vUv).rgb;
        sky = pow(max(sky, vec3(0.0)), vec3(0.82)) * uGain;
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 32), mat);
  dome.rotation.set(.12, .75, .22);
  dome.renderOrder = -100;
  return dome;
}

const EARTH_WORLD_VERT = `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  void main(){
    vUv = uv;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

function makeEarthSurfaceMaterial(sunPosition) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uDay: { value: EARTH_TEX },
      uNight: { value: LIGHTS_TEX },
      uSunPos: { value: sunPosition }
    },
    vertexShader: EARTH_WORLD_VERT,
    fragmentShader: `
      uniform sampler2D uDay;
      uniform sampler2D uNight;
      uniform vec3 uSunPos;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main(){
        vec3 N = normalize(vNormalW);
        vec3 L = normalize(uSunPos - vWorldPos);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndl = dot(N, L);
        float daylight = smoothstep(-0.16, 0.20, ndl);
        vec3 day = texture2D(uDay, vUv).rgb;
        float lum = dot(day, vec3(0.2126, 0.7152, 0.0722));
        day = mix(vec3(lum), day, 1.12);

        vec3 nightTex = texture2D(uNight, vUv).rgb;
        float lightMask = smoothstep(0.035, 0.32, max(nightTex.r, max(nightTex.g, nightTex.b)));
        vec3 night = nightTex * vec3(1.45, 1.08, 0.68) * 2.8 * lightMask;
        vec3 dayLit = day * (0.075 + max(ndl, 0.0) * 1.08);
        vec3 col = mix(day * 0.007 + night, dayLit, daylight);

        float terminator = exp(-pow(ndl / 0.15, 2.0));
        col += day * vec3(0.32, 0.095, 0.018) * terminator * 0.17;

        float ocean = smoothstep(0.015, 0.16, day.b - day.r) * smoothstep(0.0, 0.08, day.b - day.g * 0.86);
        vec3 H = normalize(L + V);
        float specular = pow(max(dot(N, H), 0.0), 92.0) * ocean * max(ndl, 0.0);
        col += vec3(0.64, 0.79, 1.0) * specular * 0.42;

        float rim = pow(1.0 - max(dot(N, V), 0.0), 3.2);
        col += vec3(0.10, 0.34, 0.92) * rim * (0.035 + max(ndl, 0.0) * 0.16);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}

function makeEarthCloudMaterial(sunPosition) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: CLOUD_TEX },
      uSunPos: { value: sunPosition },
      uTime: { value: 0 }
    },
    vertexShader: EARTH_WORLD_VERT,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uSunPos;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main(){
        vec2 uv1 = vUv + vec2(uTime * 0.00085, 0.0);
        vec2 uv2 = vUv + vec2(-uTime * 0.00032, sin(uTime * 0.007) * 0.0015);
        float c1 = texture2D(uMap, uv1).r;
        float c2 = texture2D(uMap, uv2).r;
        float density = mix(c1, c2, 0.26 + 0.12 * sin(uTime * 0.006));
        density = smoothstep(0.10, 0.83, density);
        if (density < 0.008) discard;

        vec3 N = normalize(vNormalW);
        vec3 L = normalize(uSunPos - vWorldPos);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndl = dot(N, L);
        float daylight = smoothstep(-0.15, 0.18, ndl);
        vec3 dayCloud = vec3(0.98, 0.99, 1.0) * (0.10 + max(ndl, 0.0) * 1.12);
        vec3 nightCloud = vec3(0.008, 0.014, 0.028);
        vec3 col = mix(nightCloud, dayCloud, daylight);
        float terminator = exp(-pow(ndl / 0.16, 2.0));
        col += vec3(0.28, 0.09, 0.025) * terminator * 0.22;
        float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        col += vec3(0.24, 0.40, 0.62) * rim * daylight * 0.24;
        gl_FragColor = vec4(col, density * 0.86);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide
  });
}

const levels = {};
let activeLevel = null;
let followTarget = null;
let followLast = new THREE.Vector3();

function markPickable(level, obj, id, radius) {
  obj.userData.pickId = id;
  obj.userData.focusRadius = radius;
  level.pickables.push(obj);
  return obj;
}

/* ============================================================
   4. 程序化行星纹理
   ============================================================ */
function makePlanetTexture(cfg) {
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const rand = (() => {
    let s = cfg.seed || 1;
    return () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  })();

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, cfg.c2 || '#222');
  grad.addColorStop(.18, cfg.c1 || '#888');
  grad.addColorStop(.5, cfg.c1 || '#888');
  grad.addColorStop(.82, cfg.c2 || '#222');
  grad.addColorStop(1, cfg.c2 || '#222');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  if (cfg.type === 'gas' || cfg.type === 'ice') {
    const bands = cfg.bands || 18;
    for (let i = 0; i < bands * 3; i++) {
      const y = rand() * H;
      const h = 2 + rand() * (cfg.type === 'ice' ? 6 : 13);
      const light = rand() > .5;
      ctx.fillStyle = light ? 'rgba(255,255,255,.075)' : 'rgba(20,10,5,.075)';
      ctx.fillRect(0, y, W, h);
    }
    const blobs = cfg.type === 'ice' ? 90 : 260;
    for (let i = 0; i < blobs; i++) {
      const x = rand() * W, y = rand() * H;
      const rw = 10 + rand() * 90, rh = 1.5 + rand() * 5;
      const light = rand() > .5;
      ctx.fillStyle = light ? `rgba(255,255,255,${.02 + rand() * .05})` : `rgba(30,15,10,${.02 + rand() * .05})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rw, rh, 0, 0, TAU);
      ctx.fill();
    }
    if (cfg.redSpot) {
      const x = W * .61, y = H * .64;
      const g = ctx.createRadialGradient(x, y, 2, x, y, 42);
      g.addColorStop(0, 'rgba(150,55,28,.92)');
      g.addColorStop(.55, 'rgba(176,82,42,.72)');
      g.addColorStop(1, 'rgba(150,90,60,0)');
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1.55, .62);
      ctx.beginPath();
      ctx.arc(0, 0, 42, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,220,190,.16)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.ellipse(x, y, 22 + i * 7, 8 + i * 3.2, -.12, 0, TAU);
        ctx.stroke();
      }
    }
  } else if (cfg.type === 'venus') {
    for (let i = 0; i < 420; i++) {
      const x = rand() * W, y = rand() * H;
      const rw = 14 + rand() * 110, rh = 3 + rand() * 14;
      ctx.fillStyle = rand() > .5 ? `rgba(255,245,205,${.03 + rand() * .08})` : `rgba(160,110,55,${.025 + rand() * .06})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rw, rh, (rand() - .5) * .3, 0, TAU);
      ctx.fill();
    }
  } else {
    const blobs = cfg.craters ? 2600 : 2000;
    for (let i = 0; i < blobs; i++) {
      const x = rand() * W, y = rand() * H;
      const r = 1 + rand() * 9;
      ctx.fillStyle = rand() > .5 ? `rgba(255,230,200,${.025 + rand() * .055})` : `rgba(40,25,18,${.03 + rand() * .07})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
    const craters = cfg.craters || 0;
    for (let i = 0; i < craters; i++) {
      const x = rand() * W, y = rand() * H;
      const r = 1.5 + Math.pow(rand(), 2) * 12;
      ctx.fillStyle = 'rgba(30,22,18,.18)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,235,210,.12)';
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.arc(x, y, r * .95, Math.PI * .1, Math.PI * .9);
      ctx.stroke();
    }
    if (cfg.type === 'mars') {
      ctx.fillStyle = 'rgba(255,245,235,.82)';
      ctx.fillRect(0, 0, W, 9);
      ctx.fillRect(0, H - 9, W, 9);
      ctx.fillStyle = 'rgba(55,32,26,.24)';
      for (let i = 0; i < 22; i++) {
        const x = rand() * W, y = H * (.28 + rand() * .44);
        ctx.beginPath();
        ctx.ellipse(x, y, 18 + rand() * 46, 6 + rand() * 20, rand() * TAU, 0, TAU);
        ctx.fill();
      }
    }
    if (cfg.type === 'rocky') {
      ctx.fillStyle = 'rgba(255,245,235,.55)';
      ctx.fillRect(0, 0, W, 5);
      ctx.fillRect(0, H - 5, W, 5);
    }
  }

  // 细微噪点
  for (let i = 0; i < 4200; i++) {
    const x = rand() * W, y = rand() * H;
    ctx.fillStyle = rand() > .5 ? 'rgba(255,255,255,.022)' : 'rgba(0,0,0,.03)';
    ctx.fillRect(x, y, 1, 1);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

/* ============================================================
   5. 近地轨道
   ============================================================ */
function createEarthLevel() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02040a);
  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, .01, 400);
  camera.position.set(0, .55, 3.5);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = .055;
  controls.enablePan = false;
  controls.minDistance = 1.72;
  controls.maxDistance = 11.5;
  controls.rotateSpeed = .42;
  controls.zoomSpeed = .65;
  controls.target.set(0, 0, 0);

  const sunDir = new THREE.Vector3(1, .32, .72).normalize();
  const sunLight = new THREE.DirectionalLight(0xfff4e2, 2.4);
  sunLight.position.copy(sunDir).multiplyScalar(30);
  scene.add(sunLight);
  scene.add(new THREE.AmbientLight(0x223352, .18));

  scene.add(makeSkyDome(175, 2.35));
  scene.add(makeStarField({ count: 1500, radius: 90, minSize: .45, maxSize: 1.9, brightness: .62 }));
  scene.add(makeStarField({ count: 520, radius: 130, minSize: 1.0, maxSize: 3.2, brightness: .42 }));

  const neb1 = makeGlowSprite(NEBULA_TEX, 0x607dff, 46, .20);
  neb1.position.set(-26, 12, -46);
  scene.add(neb1);
  const neb2 = makeGlowSprite(NEBULA_TEX, 0xa061ff, 34, .14);
  neb2.position.set(28, -14, -54);
  scene.add(neb2);

  const earthTilt = new THREE.Group();
  earthTilt.rotation.z = 23.44 * DEG;
  scene.add(earthTilt);
  const earthSpin = new THREE.Group();
  earthTilt.add(earthSpin);

  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(1, 128, 96),
    makeEarthSurfaceMaterial(sunDir.clone().multiplyScalar(1000))
  );
  earthSpin.add(earth);

  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(1.014, 128, 96),
    makeEarthCloudMaterial(sunDir.clone().multiplyScalar(1000))
  );
  earthSpin.add(clouds);

  const atmoMat = new THREE.ShaderMaterial({
    uniforms: { uSunDir: { value: sunDir } },
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main(){
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPosW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main(){
        vec3 viewDir = normalize(cameraPosition - vPosW);
        float rim = pow(1.0 - abs(dot(viewDir, normalize(vNormalW))), 3.1);
        float sun = max(dot(normalize(vNormalW), uSunDir), 0.0);
        float mu = max(dot(viewDir, uSunDir), 0.0);
        vec3 col = mix(vec3(0.055, 0.18, 0.56), vec3(0.28, 0.58, 1.0), sun);
        col += vec3(0.45, 0.16, 0.035) * pow(mu, 9.0) * (1.0 - sun) * 0.3;
        gl_FragColor = vec4(col * rim * (0.16 + sun * 0.64), 1.0);
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(1.072, 96, 64), atmoMat);
  scene.add(atmosphere);

  const moonOrbit = new THREE.Group();
  moonOrbit.rotation.x = 5.145 * DEG;
  scene.add(moonOrbit);
  const moonPivot = new THREE.Group();
  moonOrbit.add(moonPivot);
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(.2725, 72, 48),
    new THREE.MeshStandardMaterial({ map: MOON_TEX, bumpMap: MOON_TEX, bumpScale: .012, roughness: 1, metalness: 0 })
  );
  moon.position.set(6.2, 0, 0);
  moonPivot.add(moon);

  const orbitPts = [];
  for (let i = 0; i <= 200; i++) {
    const a = i / 200 * TAU;
    orbitPts.push(new THREE.Vector3(Math.cos(a) * 6.2, 0, Math.sin(a) * 6.2));
  }
  const moonOrbitLine = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(orbitPts),
    new THREE.LineBasicMaterial({ color: 0x8db9ff, transparent: true, opacity: .12, depthWrite: false })
  );
  moonOrbit.add(moonOrbitLine);

  const level = {
    id: 'earth', scene, camera, controls,
    pickables: [], labels: [], defaultCam: new THREE.Vector3(0, .55, 3.5),
    defaultTarget: new THREE.Vector3(0, 0, 0),
    earth, moon, earthSpin, clouds, moonPivot, moonOrbitLine, uniforms: { uTime: { value: 0 } },
    enter() {
      flyCamera(this, new THREE.Vector3(0, .78, 4.5), new THREE.Vector3(0, 0, 0), 1900);
    },
    reset() {
      followTarget = null;
      this.controls.minDistance = 1.72;
      flyCamera(this, this.defaultCam.clone(), this.defaultTarget.clone(), 1200);
    },
    focus(id) {
      if (id === 'moon') {
        const p = this.moon.getWorldPosition(new THREE.Vector3());
        this.controls.minDistance = .55;
        flyCamera(this, p.clone().add(new THREE.Vector3(.8, .5, 1.9)), p, 1400, () => {
          setFollow(this.moon);
        });
      } else {
        this.controls.minDistance = 1.72;
        flyCamera(this, new THREE.Vector3(0, .55, 3.5), new THREE.Vector3(0, 0, 0), 1300);
      }
    },
    update(dt, animDt) {
      this.uniforms.uTime.value += dt;
      // 相机进入月球轨道内部时隐藏轨道线，避免一条横贯画面的细线干扰近地视角
      const camDist = this.camera.position.distanceTo(this.controls.target);
      this.moonOrbitLine.visible = state.orbits && camDist > 5.4;
      if (animDt > 0) {
        this.earthSpin.rotation.y += animDt * .085;
        this.clouds.rotation.y += animDt * .016;
        this.clouds.material.uniforms.uTime.value += animDt;
        this.moonPivot.rotation.y += animDt * .052;
        this.moon.rotation.y = -this.moonPivot.rotation.y;
      }
    }
  };

  markPickable(level, earth, 'earth', 1.02);
  markPickable(level, moon, 'moon', .29);

  addLabel(level, { id: 'earth', text: '地球', sub: 'EARTH', radius: 1.08, getPos: () => earth.getWorldPosition(new THREE.Vector3()), onClick: () => openObject('earth', { focus: true }) });
  addLabel(level, { id: 'moon', text: '月球', sub: 'MOON', radius: .30, getPos: () => moon.getWorldPosition(new THREE.Vector3()), onClick: () => openObject('moon', { focus: true }) });

  return level;
}

/* ============================================================
   6. 太阳系
   ============================================================ */
function solveKepler(M, e) {
  let E = M;
  for (let i = 0; i < 6; i++) {
    E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  }
  return E;
}

function orbitalVector(p, nu, aVis) {
  const e = p.e;
  const i = p.inc * DEG;
  const O = p.node * DEG;
  const w = (p.peri - p.node) * DEG;
  const r = aVis * (1 - e * e) / (1 + e * Math.cos(nu));
  const u = nu + w;
  const x = r * (Math.cos(O) * Math.cos(u) - Math.sin(O) * Math.sin(u) * Math.cos(i));
  const y = r * (Math.sin(O) * Math.cos(u) + Math.cos(O) * Math.sin(u) * Math.cos(i));
  const z = r * Math.sin(u) * Math.sin(i);
  return new THREE.Vector3(x, z, -y);
}

function createSolarLevel() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02030a);
  const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, .1, 2200);
  camera.position.set(0, 68, 98);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = .055;
  controls.enablePan = false;
  controls.minDistance = 7;
  controls.maxDistance = 195;
  controls.rotateSpeed = .42;
  controls.zoomSpeed = .7;
  controls.target.set(0, 0, 0);

  scene.add(makeSkyDome(1080, 2.15));
  scene.add(makeStarField({ count: 1800, radius: 720, minSize: .7, maxSize: 2.8, brightness: .62 }));
  scene.add(makeStarField({ count: 800, radius: 900, minSize: 1.2, maxSize: 3.8, brightness: .32 }));

  const neb = makeGlowSprite(NEBULA_TEX, 0x5d72ff, 620, .12);
  neb.position.set(-220, 90, -460);
  scene.add(neb);

  // 轨道距离为可视化压缩，亮度因此做归一化；每颗行星的受光方向仍指向真实太阳中心
  scene.add(new THREE.AmbientLight(0x243452, .20));
  const sunLight = new THREE.PointLight(0xfff1dc, 3.1, 0, 0);
  scene.add(sunLight);

  const sunUniforms = { uTime: { value: 0 } };
  const sunMat = new THREE.ShaderMaterial({
    uniforms: sunUniforms,
    vertexShader: `
      varying vec3 vPos;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main(){
        vPos = position;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vPos;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      ${NOISE_GLSL}
      void main(){
        vec3 p = normalize(vPos) * 4.2;
        float n1 = fbm3(p + vec3(0.0, uTime * 0.06, 0.0));
        float n2 = fbm3(p * 2.6 - vec3(uTime * 0.035, 0.0, uTime * 0.02));
        vec3 deep = vec3(1.0, 0.24, 0.02);
        vec3 mid = vec3(1.0, 0.56, 0.10);
        vec3 hot = vec3(1.0, 0.93, 0.72);
        vec3 col = mix(deep, mid, smoothstep(0.2, 0.72, n1));
        col = mix(col, hot, smoothstep(0.48, 0.88, n1 * 0.55 + n2 * 0.65));
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float limb = pow(max(dot(normalize(vNormalW), viewDir), 0.0), 0.42);
        col *= (0.7 + 0.55 * limb) * 1.28;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const sun = new THREE.Mesh(new THREE.SphereGeometry(3.3, 64, 64), sunMat);
  scene.add(sun);

  const corona1 = makeGlowSprite(GLOW_TEX, 0xff9a45, 16, .7);
  const corona2 = makeGlowSprite(GLOW_TEX, 0xffc06b, 32, .22);
  scene.add(corona1, corona2);

  // 太阳风粒子
  const windCount = 760;
  const windPos = new Float32Array(windCount * 3);
  const windSeed = [];
  for (let i = 0; i < windCount; i++) {
    const dir = new THREE.Vector3(gaussian(), gaussian(), gaussian()).normalize();
    const r = 3.4 + Math.random() * 26;
    windPos[i * 3] = dir.x * r;
    windPos[i * 3 + 1] = dir.y * r * .55;
    windPos[i * 3 + 2] = dir.z * r;
    windSeed.push({ dir, r, speed: .55 + Math.random() * 1.7 });
  }
  const windGeo = new THREE.BufferGeometry();
  windGeo.setAttribute('position', new THREE.BufferAttribute(windPos, 3));
  const windMat = new THREE.PointsMaterial({
    map: STAR_TEX, color: 0xffb36b, size: .34, transparent: true, opacity: .55,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
  });
  const solarWind = new THREE.Points(windGeo, windMat);
  scene.add(solarWind);

  const runtime = new Map();
  const orbitLines = {};
  const planetObjects = {};
  const dynamicClouds = [];

  PLANETS.forEach(p => {
    const group = new THREE.Group();
    const tiltGroup = new THREE.Group();
    tiltGroup.rotation.z = p.tilt * DEG;
    group.add(tiltGroup);
    scene.add(group);

    let mat;
    if (p.id === 'earth') {
      mat = makeEarthSurfaceMaterial(new THREE.Vector3(0, 0, 0));
    } else {
      const rocky = p.id === 'mercury' || p.id === 'mars';
      mat = new THREE.MeshStandardMaterial({
        map: PLANET_TEX[p.id],
        roughness: p.id === 'venus' ? .88 : .96,
        metalness: 0,
        bumpMap: rocky ? PLANET_TEX[p.id] : null,
        bumpScale: rocky ? p.visR * .012 : 0
      });
    }
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(p.visR, 96, 64), mat);
    tiltGroup.add(mesh);

    if (p.id === 'earth') {
      const cloud = new THREE.Mesh(
        new THREE.SphereGeometry(p.visR * 1.014, 80, 56),
        makeEarthCloudMaterial(new THREE.Vector3(0, 0, 0))
      );
      tiltGroup.add(cloud);
      dynamicClouds.push(cloud);
    }

    if (p.id === 'saturn') {
      const inner = p.visR * 1.24, outer = p.visR * 2.34;
      const ringGeo = new THREE.RingGeometry(inner, outer, 256, 12);
      const ringMat = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: SATURN_RING_TEX },
          uInner: { value: inner },
          uOuter: { value: outer },
          uRadius: { value: p.visR },
          uCenter: { value: new THREE.Vector3() },
          uSunPos: { value: new THREE.Vector3(0, 0, 0) }
        },
        vertexShader: `
          varying vec2 vP;
          varying vec3 vWorldPos;
          varying vec3 vNormalW;
          void main(){
            vP = position.xy;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform sampler2D uMap;
          uniform float uInner;
          uniform float uOuter;
          uniform float uRadius;
          uniform vec3 uCenter;
          uniform vec3 uSunPos;
          varying vec2 vP;
          varying vec3 vWorldPos;
          varying vec3 vNormalW;
          ${NOISE_GLSL}
          void main(){
            float r = length(vP);
            float t = clamp((r - uInner) / (uOuter - uInner), 0.0, 1.0);
            vec4 ring = texture2D(uMap, vec2(t, 0.5));
            float edge = smoothstep(0.0, 0.025, t) * (1.0 - smoothstep(0.975, 1.0, t));
            float grain = 0.96 + 0.04 * vnoise(vec3(t * 180.0, 0.0, 0.0));
            vec3 L = normalize(uSunPos - vWorldPos);
            float lit = 0.22 + 0.78 * abs(dot(normalize(vNormalW), L));
            vec3 rel = vWorldPos - uCenter;
            float along = dot(rel, L);
            float perp = length(rel - along * L);
            float behind = smoothstep(0.0, 0.12, -along);
            float shadow = 1.0 - behind * (1.0 - smoothstep(uRadius * 0.92, uRadius * 1.08, perp)) * 0.88;
            vec3 col = ring.rgb * vec3(1.03, 1.0, 0.95) * lit * shadow * grain * 1.25;
            float alpha = ring.a * edge * 0.94;
            if (alpha < 0.008) discard;
            gl_FragColor = vec4(col, alpha);
          }
        `,
        transparent: true, side: THREE.DoubleSide, depthWrite: false
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      tiltGroup.add(ring);
      planetObjects.saturnRing = ring;
    }

    if (p.id === 'uranus') {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(p.visR * 1.62, p.visR * 1.94, 160, 2),
        new THREE.MeshBasicMaterial({ color: 0x88a9b8, transparent: true, opacity: .13, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      tiltGroup.add(ring);
    }

    const orbitPts = [];
    for (let i = 0; i <= 260; i++) {
      orbitPts.push(orbitalVector(p, i / 260 * TAU, p.orbitR));
    }
    const line = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(orbitPts),
      new THREE.LineBasicMaterial({
        color: p.orbitColor, transparent: true, opacity: .14,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    scene.add(line);
    orbitLines[p.id] = line;

    // 用真实的 level 注册（level 在下方创建）
    mesh.userData.pickId = p.id;
    mesh.userData.focusRadius = p.visR;
    mesh.userData.orbitGroup = group;

    // 初始化时即按当前模拟日期计算，避免在其它尺度查看行星档案时读到 0 速
    const M0 = (p.L0 * DEG - p.peri * DEG) + TAU * sim.days / p.periodDays;
    const E0 = solveKepler(M0, p.e);
    const r0 = p.aAU * (1 - p.e * Math.cos(E0));
    const nu0 = Math.atan2(Math.sqrt(1 - p.e * p.e) * Math.sin(E0), Math.cos(E0) - p.e);
    runtime.set(p.id, {
      rAU: r0,
      speed: Math.sqrt(MU_SUN * (2 / (r0 * AU_KM) - 1 / (p.aAU * AU_KM))),
      phase: normalizeDeg((nu0 + (p.peri - p.node) * DEG) / DEG + p.node)
    });
    planetObjects[p.id] = { group, mesh, p };
  });

  // 小行星带
  const beltCount = 2600;
  const beltPos = new Float32Array(beltCount * 3);
  for (let i = 0; i < beltCount; i++) {
    const a = Math.random() * TAU;
    const r = 34 + Math.random() * 8.5;
    beltPos[i * 3] = Math.cos(a) * r;
    beltPos[i * 3 + 1] = gaussian() * .55;
    beltPos[i * 3 + 2] = Math.sin(a) * r;
  }
  const beltGeo = new THREE.BufferGeometry();
  beltGeo.setAttribute('position', new THREE.BufferAttribute(beltPos, 3));
  const belt = new THREE.Points(beltGeo, new THREE.PointsMaterial({
    map: STAR_TEX, color: 0xa8947c, size: .20, transparent: true, opacity: .62,
    depthWrite: false, sizeAttenuation: true
  }));
  scene.add(belt);

  // 黄道参考环
  [30, 52, 74].forEach(r => {
    const pts = [];
    for (let i = 0; i <= 180; i++) {
      const a = i / 180 * TAU;
      pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
    }
    scene.add(new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0x5a84c8, transparent: true, opacity: .045, depthWrite: false })
    ));
  });

  const level = {
    id: 'solar', scene, camera, controls,
    pickables: [], labels: [], defaultCam: new THREE.Vector3(0, 68, 98),
    defaultTarget: new THREE.Vector3(0, 0, 0),
    sun, sunUniforms, corona1, corona2, solarWind, windSeed, windPos, belt,
    runtime, orbitLines, planetObjects, controlsMin: 7,
    enter() {
      followTarget = null;
      this.controls.minDistance = 7;
      flyCamera(this, new THREE.Vector3(0, 130, 192), new THREE.Vector3(0, 0, 0), 2100);
    },
    reset() {
      followTarget = null;
      this.controls.minDistance = 7;
      this.highlightOrbit(null);
      flyCamera(this, this.defaultCam.clone(), this.defaultTarget.clone(), 1400);
    },
    highlightOrbit(id) {
      Object.entries(this.orbitLines).forEach(([pid, line]) => {
        line.material.opacity = pid === id ? .30 : .11;
        line.material.color.set(pid === id ? 0x76c4e8 : 0x5a84c8);
      });
    },
    focus(id) {
      const info = id === 'sun' ? { mesh: this.sun, p: { visR: 3.3 } } : this.planetObjects[id];
      if (!info) return;
      const wp = info.mesh.getWorldPosition(new THREE.Vector3());
      const r = info.p.visR;
      const focusDist = id === 'sun' ? 42 : r * 6.4 + 6.0;
      this.controls.minDistance = Math.max(1.35, r * 2.0);
      const off = new THREE.Vector3(.48, id === 'saturn' ? .72 : .4, 1).normalize().multiplyScalar(focusDist);
      flyCamera(this, wp.clone().add(off), wp, 1500, () => setFollow(info.mesh));
      this.highlightOrbit(id === 'sun' ? null : id);
    },
    update(dt, animDt) {
      this.sunUniforms.uTime.value += animDt;
      this.sun.rotation.y += animDt * .018;
      this.corona1.scale.setScalar(16 + Math.sin(performance.now() * .0008) * .8);
      this.corona2.scale.setScalar(32 + Math.sin(performance.now() * .0005) * 1.4);
      this.belt.rotation.y += animDt * .005;
      const closeFocus = !!followTarget && this.controls.getDistance() < 36;
      Object.values(this.orbitLines).forEach(line => { line.visible = state.orbits && !closeFocus; });

      PLANETS.forEach(p => {
        const rt = this.runtime.get(p.id);
        const info = this.planetObjects[p.id];
        const M = (p.L0 * DEG - p.peri * DEG) + TAU * sim.days / p.periodDays;
        const E = solveKepler(M, p.e);
        const nu = Math.atan2(Math.sqrt(1 - p.e * p.e) * Math.sin(E), Math.cos(E) - p.e);
        const rAU = p.aAU * (1 - p.e * Math.cos(E));
        const pos = orbitalVector(p, nu, p.orbitR * (rAU / p.aAU));
        info.group.position.copy(pos);
        rt.rAU = rAU;
        rt.phase = normalizeDeg((nu + (p.peri - p.node) * DEG) / DEG + p.node);
        rt.speed = Math.sqrt(MU_SUN * (2 / (rAU * AU_KM) - 1 / (p.aAU * AU_KM)));
        const spin = clamp(.16 * 24 / Math.abs(p.revHours), 0, .7) * Math.sign(p.revHours);
        info.mesh.rotation.y += animDt * spin;
      });

      dynamicClouds.forEach(cloud => {
        cloud.rotation.y += animDt * .012;
        cloud.material.uniforms.uTime.value += animDt;
      });
      const saturnRing = this.planetObjects.saturnRing;
      if (saturnRing) {
        this.planetObjects.saturn.group.getWorldPosition(saturnRing.material.uniforms.uCenter.value);
      }

      // 太阳风
      if (animDt > 0) {
        for (let i = 0; i < windCount; i++) {
          const s = this.windSeed[i];
          s.r += s.speed * animDt * 2.4;
          if (s.r > 36) s.r = 3.4 + Math.random() * 2;
          const r = s.r;
          this.windPos[i * 3] = s.dir.x * r;
          this.windPos[i * 3 + 1] = s.dir.y * r * .55;
          this.windPos[i * 3 + 2] = s.dir.z * r;
        }
        this.solarWind.geometry.attributes.position.needsUpdate = true;
      }
    }
  };

  // 注册可拾取对象
  markPickable(level, sun, 'sun', 3.3);
  PLANETS.forEach(p => {
    markPickable(level, planetObjects[p.id].mesh, p.id, p.visR);
  });

  addLabel(level, { id: 'sun', text: '太阳', sub: 'G2V', radius: 3.5, getPos: () => new THREE.Vector3(0, 0, 0), onClick: () => openObject('sun', { focus: true }) });
  PLANETS.forEach(p => {
    addLabel(level, {
      id: p.id, text: p.name, sub: p.en,
      radius: p.id === 'saturn' ? p.visR * 2.4 : p.visR * 1.08,
      getPos: () => planetObjects[p.id].group.getWorldPosition(new THREE.Vector3()),
      onClick: () => openObject(p.id, { focus: true })
    });
  });

  return level;
}

/* ============================================================
   7. 银河系
   ============================================================ */
function makeGalaxyDiskLayer(radius, dust = false) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uRadius: { value: radius } },
    vertexShader: `
      varying vec2 vP;
      void main(){
        vP = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uRadius;
      varying vec2 vP;
      ${NOISE_GLSL}
      void main(){
        float r = length(vP);
        float rn = r / uRadius;
        float edge = 1.0 - smoothstep(0.76, 1.02, rn);
        if (edge < 0.002) discard;
        float spiral = atan(vP.y, vP.x) - log(max(r, 6.0) / 6.0) * 2.25;
        float clumps = fbm3(vec3(vP * 0.115, 3.7));
        ${dust ? `
          float lane = pow(0.5 + 0.5 * cos((spiral + 0.14) * 4.0), 18.0);
          float radial = smoothstep(10.0, 26.0, r) * (1.0 - smoothstep(82.0, 102.0, r));
          float broken = 0.28 + 0.72 * smoothstep(0.22, 0.76, clumps);
          float alpha = lane * radial * edge * broken * 0.88;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(vec3(0.004, 0.006, 0.014), alpha);
        ` : `
          float wave = 0.5 + 0.5 * cos(spiral * 4.0);
          float arms = pow(wave, 5.2);
          float broad = pow(wave, 1.7);
          float wisps = fbm3(vec3(vP * 0.052, 1.3));
          float disk = exp(-rn * 1.9) * edge;
          float core = exp(-r * 0.057) * (0.58 + 0.42 * clumps);
          float dustLane = pow(0.5 + 0.5 * cos((spiral + 0.14) * 4.0), 16.0);
          float density = (broad * 0.15 + arms * 0.76) * disk * (0.45 + 0.80 * wisps) + core * 0.52;
          density *= 1.0 - dustLane * smoothstep(10.0, 26.0, r) * 0.58;
          vec3 warm = vec3(1.0, 0.70, 0.40);
          vec3 blue = vec3(0.32, 0.48, 1.0);
          vec3 col = mix(warm, blue, smoothstep(0.08, 0.62, rn));
          col = mix(col, vec3(0.88, 0.56, 0.78), arms * clumps * 0.18);
          gl_FragColor = vec4(col * (0.65 + wisps * 0.70), density * 1.12);
        `}
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: !dust,
    side: THREE.DoubleSide,
    blending: dust ? THREE.NormalBlending : THREE.AdditiveBlending
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.1, radius * 2.1), mat);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function createGalaxyLevel() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02030a);
  const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, .1, 3200);
  camera.position.set(0, 96, 158);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = .06;
  controls.enablePan = false;
  controls.minDistance = 18;
  controls.maxDistance = 470;
  controls.rotateSpeed = .38;
  controls.zoomSpeed = .68;
  controls.target.set(0, 0, 0);

  scene.add(makeSkyDome(1400, 1.45));
  scene.add(makeStarField({ count: 2600, radius: 760, minSize: .65, maxSize: 2.7, brightness: .40 }));
  scene.add(makeStarField({ count: 1200, radius: 900, minSize: 1.0, maxSize: 3.4, brightness: .20 }));

  const galaxyGroup = new THREE.Group();
  galaxyGroup.rotation.y = .55;
  scene.add(galaxyGroup);

  const R = 100;
  const diskContinuum = makeGalaxyDiskLayer(R);
  diskContinuum.position.y = -.35;
  diskContinuum.renderOrder = -1;
  galaxyGroup.add(diskContinuum);
  const ARM_COUNT = 4;
  const N_ARM = 86000;
  const N_BULGE = 24000;
  const N_HII = 420;
  const total = N_ARM + N_BULGE + N_HII;
  const pos = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  const size = new Float32Array(total);
  const phase = new Float32Array(total);

  const color = new THREE.Color();
  const armPalette = ['#8fb0ff', '#a9c6ff', '#cfe0ff', '#e8f0ff', '#fff0d8'];
  const warmPalette = ['#ffe0b8', '#ffc684', '#ffb06a', '#fff0d8'];
  const hiiPalette = ['#ff92cf', '#ff7ab8', '#b98bff', '#ffb1d8'];

  let idx = 0;
  for (let i = 0; i < N_ARM; i++) {
    const arm = i % ARM_COUNT;
    const r = 6 + Math.pow(Math.random(), .62) * (R - 6);
    const spread = (Math.random() - .5) * (.16 + .40 * (r / R)) + (Math.random() < .18 ? gaussian() * .42 : 0);
    const angle = arm * TAU / ARM_COUNT + Math.log(r / 6) * 2.25 + spread;
    const y = gaussian() * (2.4 + 5.5 * (1 - r / R));
    const jitter = gaussian() * 1.3;
    pos[idx * 3] = Math.cos(angle) * r + Math.cos(angle + Math.PI / 2) * jitter;
    pos[idx * 3 + 1] = y;
    pos[idx * 3 + 2] = Math.sin(angle) * r + Math.sin(angle + Math.PI / 2) * jitter;
    color.setStyle(armPalette[Math.floor(Math.random() * armPalette.length)]).convertSRGBToLinear();
    const dim = .55 + Math.random() * .55;
    col[idx * 3] = color.r * dim; col[idx * 3 + 1] = color.g * dim; col[idx * 3 + 2] = color.b * dim;
    size[idx] = .34 + Math.pow(Math.random(), 2.2) * 1.25;
    phase[idx] = Math.random();
    idx++;
  }

  for (let i = 0; i < N_BULGE; i++) {
    const r = Math.pow(Math.random(), 2.1) * 24;
    const theta = Math.random() * TAU;
    const y = gaussian() * 3.2 * (1 - r / 30);
    const x = Math.cos(theta) * r * 1.35;
    const z = Math.sin(theta) * r * .72;
    pos[idx * 3] = x;
    pos[idx * 3 + 1] = y;
    pos[idx * 3 + 2] = z;
    color.setStyle(warmPalette[Math.floor(Math.random() * warmPalette.length)]).convertSRGBToLinear();
    const dim = .5 + Math.random() * .55;
    col[idx * 3] = color.r * dim; col[idx * 3 + 1] = color.g * dim; col[idx * 3 + 2] = color.b * dim;
    size[idx] = .42 + Math.pow(Math.random(), 2) * 1.25;
    phase[idx] = Math.random();
    idx++;
  }

  for (let i = 0; i < N_HII; i++) {
    const arm = i % ARM_COUNT;
    const r = 12 + Math.random() * (R - 20);
    const angle = arm * TAU / ARM_COUNT + Math.log(r / 6) * 2.25 + gaussian() * .10;
    pos[idx * 3] = Math.cos(angle) * r;
    pos[idx * 3 + 1] = gaussian() * 1.1;
    pos[idx * 3 + 2] = Math.sin(angle) * r;
    color.setStyle(hiiPalette[Math.floor(Math.random() * hiiPalette.length)]).convertSRGBToLinear();
    col[idx * 3] = color.r; col[idx * 3 + 1] = color.g; col[idx * 3 + 2] = color.b;
    size[idx] = 2.4 + Math.random() * 3.4;
    phase[idx] = Math.random();
    idx++;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  const galaxy = new THREE.Points(geo, makeStarMaterial(210, .18));
  galaxy.material.uniforms.uOpacity.value = .52;
  galaxy.frustumCulled = false;
  galaxy.renderOrder = 1;
  galaxyGroup.add(galaxy);

  const dustLanes = makeGalaxyDiskLayer(R, true);
  dustLanes.position.y = .2;
  dustLanes.renderOrder = 3;
  galaxyGroup.add(dustLanes);

  const coreGlow = makeGlowSprite(GLOW_TEX, 0xffe2b8, 34, .5);
  const coreGlow2 = makeGlowSprite(GLOW_TEX, 0xffb36b, 62, .16);
  const coreHaze = makeGlowSprite(NEBULA_TEX, 0xffc79a, 78, .035);
  galaxyGroup.add(coreGlow, coreGlow2, coreHaze);

  // HII 区域近景光晕
  for (let i = 0; i < 6; i++) {
    const a = Math.random() * TAU;
    const r = 34 + Math.random() * 56;
    const h = makeGlowSprite(HII_TEX, 0xff9ad0, 5 + Math.random() * 6, .10);
    h.position.set(Math.cos(a) * r, gaussian() * 2, Math.sin(a) * r);
    galaxyGroup.add(h);
  }

  // 太阳位置标记
  const sunAngle = .78;
  const sunRadius = 42;
  const sunMarker = makeGlowSprite(GLOW_TEX, 0xa9e8ff, 3.4, .95);
  sunMarker.position.set(Math.cos(sunAngle) * sunRadius, .8, Math.sin(sunAngle) * sunRadius);
  galaxyGroup.add(sunMarker);
  const sunRing = makeGlowSprite(SELECT_TEX, 0x8fe8ff, 5.8, .38);
  sunRing.position.copy(sunMarker.position);
  galaxyGroup.add(sunRing);

  // 银心标记
  const coreHit = new THREE.Mesh(
    new THREE.SphereGeometry(5, 16, 16),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  coreHit.userData.pickId = 'sgrA';
  coreHit.userData.focusRadius = 5;
  galaxyGroup.add(coreHit);

  const level = {
    id: 'galaxy', scene, camera, controls,
    pickables: [], labels: [], defaultCam: new THREE.Vector3(0, 96, 158),
    defaultTarget: new THREE.Vector3(0, 0, 0),
    galaxyGroup, galaxy, diskContinuum, dustLanes, coreGlow, coreGlow2, sunMarker, sunRing,
    enter() {
      followTarget = null;
      flyCamera(this, new THREE.Vector3(0, 125, 205), new THREE.Vector3(0, 0, 0), 2200);
    },
    reset() {
      followTarget = null;
      flyCamera(this, this.defaultCam.clone(), this.defaultTarget.clone(), 1500);
    },
    focus(id) {
      if (id === 'sunPosition') {
        const p = this.sunMarker.getWorldPosition(new THREE.Vector3());
        flyCamera(this, p.clone().add(new THREE.Vector3(30, 22, 42)), p, 1600, () => setFollow(this.sunMarker));
      } else if (id === 'sgrA' || id === 'galaxy') {
        this.controls.minDistance = 14;
        flyCamera(this, new THREE.Vector3(0, 18, 58), new THREE.Vector3(0, 0, 0), 1600);
      } else {
        this.reset();
      }
    },
    update(dt, animDt) {
      if (animDt > 0) this.galaxyGroup.rotation.y += animDt * .0065;
      const pulse = 1 + Math.sin(performance.now() * .0009) * .045;
      this.coreGlow.scale.setScalar(34 * pulse);
      this.coreGlow2.scale.setScalar(62 * (2 - pulse));
      this.sunRing.material.opacity = .30 + Math.sin(performance.now() * .0016) * .08;
    }
  };

  markPickable(level, coreHit, 'sgrA', 5);
  markPickable(level, sunMarker, 'sunPosition', 2.2);

  addLabel(level, {
    id: 'galaxy', text: '银河系', sub: 'MILKY WAY',
    getPos: () => new THREE.Vector3(0, 26, 0),
    onClick: () => openObject('galaxy')
  });
  addLabel(level, {
    id: 'sgrA', text: '人马座 A*', sub: 'SGR A*', radius: 8,
    getPos: () => new THREE.Vector3(0, 0, 0),
    onClick: () => openObject('sgrA')
  });
  addLabel(level, {
    id: 'sunPosition', text: '太阳系', sub: '26,000 LY',
    getPos: () => level.sunMarker.getWorldPosition(new THREE.Vector3()),
    onClick: () => openObject('sunPosition', { focus: true })
  });
  [
    { text: '英仙臂', angle: 2.6, r: 74 },
    { text: '人马—船底臂', angle: 4.5, r: 56 },
    { text: '盾牌—半人马臂', angle: 1.1, r: 38 }
  ].forEach(a => {
    addLabel(level, {
      id: null, text: a.text, sub: '', className: 'is-static',
      getPos: () => galaxyGroup.localToWorld(new THREE.Vector3(Math.cos(a.angle) * a.r, 1.5, Math.sin(a.angle) * a.r))
    });
  });

  return level;
}

/* ============================================================
   8. 深空星图
   ============================================================ */
function makeDir(ra, dec) {
  const a = ra / 24 * TAU;
  const d = dec * DEG;
  return new THREE.Vector3(
    Math.cos(d) * Math.cos(a),
    Math.sin(d),
    -Math.cos(d) * Math.sin(a)
  ).normalize();
}

function createDeepLevel() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x010205);
  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, .05, 1600);
  camera.position.set(0, 0, 0);

  scene.add(makeSkyDome(900, 1.9));
  scene.add(makeStarField({ count: 2400, radius: 204, minSize: .35, maxSize: 1.25, brightness: .48 }));
  scene.add(makeStarField({ count: 1050, radius: 206, minSize: .35, maxSize: 1.45, brightness: .25, band: true }));

  const starPos = {};
  const starKeys = [];
  const N = STARS.length;
  const sPos = new Float32Array(N * 3);
  const sCol = new Float32Array(N * 3);
  const sSize = new Float32Array(N);
  const sPhase = new Float32Array(N);
  const tmpColor = new THREE.Color();

  STARS.forEach((s, i) => {
    const dir = makeDir(s.ra, s.dec);
    starPos[s.key] = dir.clone().multiplyScalar(198);
    sPos[i * 3] = starPos[s.key].x;
    sPos[i * 3 + 1] = starPos[s.key].y;
    sPos[i * 3 + 2] = starPos[s.key].z;
    tmpColor.setStyle(s.color).convertSRGBToLinear();
    sCol[i * 3] = tmpColor.r;
    sCol[i * 3 + 1] = tmpColor.g;
    sCol[i * 3 + 2] = tmpColor.b;
    sSize[i] = s.size;
    sPhase[i] = Math.random();
    starKeys.push(s.key);
  });

  const brightGeo = new THREE.BufferGeometry();
  brightGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  brightGeo.setAttribute('aColor', new THREE.BufferAttribute(sCol, 3));
  brightGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
  brightGeo.setAttribute('aPhase', new THREE.BufferAttribute(sPhase, 1));
  const brightStars = new THREE.Points(brightGeo, makeStarMaterial(330, .10, .9));
  brightStars.frustumCulled = false;
  scene.add(brightStars);

  // 星座连线
  const conLines = {};
  const conCenters = {};
  CONSTELLATIONS.forEach(c => {
    const pts = [];
    c.lines.forEach(([a, b]) => {
      if (starPos[a] && starPos[b]) {
        pts.push(starPos[a].clone().multiplyScalar(.995), starPos[b].clone().multiplyScalar(.995));
      }
    });
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: 0x7fd0ff, transparent: true, opacity: .12,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const line = new THREE.LineSegments(geo, mat);
    line.userData.conId = c.id;
    scene.add(line);
    conLines[c.id] = line;

    const center = new THREE.Vector3();
    c.stars.forEach(k => { if (starPos[k]) center.add(starPos[k].clone().normalize()); });
    center.normalize().multiplyScalar(197);
    conCenters[c.id] = center;
  });

  // 深空天体
  const deepPositions = {};
  const deepSprites = {};
  function addDeepSprite(id, tex, tint, scale, opacity) {
    const d = DB[id];
    const dir = makeDir(d.coords.ra, d.coords.dec);
    const p = dir.multiplyScalar(186);
    deepPositions[id] = p.clone();
    const mat = new THREE.SpriteMaterial({
      map: tex, color: tint, transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(p);
    sp.scale.setScalar(scale);
    sp.userData.pickId = id;
    sp.userData.focusRadius = scale * .2;
    scene.add(sp);
    deepSprites[id] = sp;
    return sp;
  }

  addDeepSprite('m31', GALAXY_SPRITE_TEX, 0xdfe8ff, 18, .92);
  addDeepSprite('m42', HII_TEX, 0xffb8d6, 13, .85);
  addDeepSprite('m1', HII_TEX, 0xff9560, 8, .8);
  const cygX1 = addDeepSprite('cygnusX1', RING_TEX, 0x8fe8ff, 6, .8);

  // 黑洞
  const sgrDir = makeDir(17.7611, -29.008);
  const bhPos = sgrDir.clone().multiplyScalar(72);
  deepPositions.sgrA = bhPos.clone();

  const bh = new THREE.Group();
  bh.position.copy(bhPos);
  scene.add(bh);
  bh.lookAt(0, 0, 0);
  bh.rotateX(64 * DEG);
  bh.rotateZ(-18 * DEG);

  const horizon = new THREE.Mesh(
    new THREE.SphereGeometry(2.25, 48, 48),
    new THREE.MeshBasicMaterial({ color: 0x000000 })
  );
  horizon.userData.pickId = 'sgrA';
  horizon.userData.focusRadius = 2.25;
  bh.add(horizon);

  const diskUniforms = { uTime: { value: 0 } };
  const diskMat = new THREE.ShaderMaterial({
    uniforms: diskUniforms,
    vertexShader: `
      varying vec2 vP;
      void main(){
        vP = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vP;
      ${NOISE_GLSL}
      void main(){
        float r = length(vP);
        float t = clamp((r - 2.55) / 5.9, 0.0, 1.0);
        float ang = atan(vP.y, vP.x);
        float spin = uTime * 1.15;
        vec3 q = vec3(cos(ang + spin) * r * 0.42, sin(ang + spin) * r * 0.42, r * 0.14);
        float n = fbm3(q * 1.7 + vec3(0.0, 0.0, uTime * 0.09));
        float streak = 0.55 + 0.45 * sin(ang * 9.0 - r * 6.0 + spin * 3.0 + n * 5.0);
        float heat = pow(1.0 - t, 1.55);
        vec3 hot = vec3(1.0, 0.94, 0.82);
        vec3 cool = vec3(1.0, 0.22, 0.015);
        vec3 col = mix(cool, hot, heat);
        float doppler = 0.52 + 0.95 * pow(max(0.0, dot(normalize(vP), vec2(1.0, 0.12))), 1.6);
        float alpha = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.84, 1.0, t));
        alpha *= (0.30 + 0.70 * n) * streak;
        gl_FragColor = vec4(col * heat * doppler * 1.75, alpha * 0.82);
      }
    `,
    transparent: true, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const disk = new THREE.Mesh(new THREE.RingGeometry(2.55, 8.45, 256, 32), diskMat);
  disk.rotation.x = -Math.PI / 2;
  bh.add(disk);

  const photonRing = makeGlowSprite(RING_TEX, 0xffb073, 9.4, .9);
  bh.add(photonRing);
  const bhGlow = makeGlowSprite(BLACK_HOLE_TEX, 0xffffff, 26, .55);
  bh.add(bhGlow);
  const bhHaze = makeGlowSprite(GLOW_TEX, 0xff8a3a, 22, .16);
  bh.add(bhHaze);

  // 吸积粒子
  const iceCount = 320;
  const icePos = new Float32Array(iceCount * 3);
  const iceData = [];
  for (let i = 0; i < iceCount; i++) {
    const r = 2.7 + Math.random() * 6.4;
    const a = Math.random() * TAU;
    const y = gaussian() * .22;
    icePos[i * 3] = Math.cos(a) * r;
    icePos[i * 3 + 1] = y;
    icePos[i * 3 + 2] = Math.sin(a) * r;
    iceData.push({ r, a, speed: .16 + Math.random() * .5, y });
  }
  const iceGeo = new THREE.BufferGeometry();
  iceGeo.setAttribute('position', new THREE.BufferAttribute(icePos, 3));
  const iceMat = new THREE.PointsMaterial({
    map: STAR_TEX, color: 0xffb98a, size: .2, transparent: true, opacity: .65,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
  });
  const ice = new THREE.Points(iceGeo, iceMat);
  bh.add(ice);

  const sky = {
    yaw: .28, pitch: -.05, dist: 0,
    tYaw: 0, tPitch: -.03, tDist: 0,
    dragging: false, lastX: 0, lastY: 0, moved: 0
  };
  const applySky = () => {
    const cp = Math.cos(sky.pitch), sp = Math.sin(sky.pitch);
    const dir = new THREE.Vector3(-cp * Math.sin(sky.yaw), sp, -cp * Math.cos(sky.yaw));
    camera.position.copy(dir.multiplyScalar(sky.dist));
    camera.quaternion.setFromEuler(new THREE.Euler(sky.pitch, sky.yaw, 0, 'YXZ'));
    camera.updateMatrixWorld();
  };
  applySky();

  function orientTo(dir, dist) {
    sky.tYaw = Math.atan2(-dir.x, -dir.z);
    sky.tPitch = Math.asin(clamp(dir.y, -1, 1));
    sky.tDist = dist;
  }

  const level = {
    id: 'deep', scene, camera, controls: null,
    pickables: [], labels: [], defaultCam: new THREE.Vector3(0, 0, 0),
    defaultTarget: new THREE.Vector3(0, 0, -1),
    starPos, brightStars, starKeys, conLines, conCenters, deepPositions, deepSprites,
    bh, diskUniforms, photonRing, ice, iceData, iceGeo, sky, applySky, orientTo,
    activeCon: null,
    highlightCon(id) {
      this.activeCon = id;
      Object.entries(this.conLines).forEach(([cid, line]) => {
        const on = cid === id;
        line.material.opacity = on ? .72 : .075;
        line.material.color.set(on ? 0xcbf4ff : 0x6fbfe8);
      });
      this.labels.forEach(l => {
        if (l.conId) l.el.classList.toggle('is-active', l.conId === id);
        if (l.className === 'is-star') {
          l.el.classList.toggle('is-active', !!id && DB[l.id]?.coords?.con === id);
        }
      });
    },
    enter() {
      this.highlightCon(null);
      sky.yaw = .32; sky.pitch = -.08; sky.dist = 0;
      sky.tYaw = .04; sky.tPitch = .08; sky.tDist = 0;
      applySky();
    },
    reset() {
      this.highlightCon(null);
      sky.tYaw = .04; sky.tPitch = .08; sky.tDist = 0;
    },
    focus(id) {
      if (CONSTELLATIONS.some(c => c.id === id)) {
        this.highlightCon(id);
        orientTo(conCenters[id].clone().normalize(), 0);
        return;
      }
      if (id === 'sgrA') {
        this.highlightCon(null);
        orientTo(bhPos.clone().normalize(), bhPos.length() - 15);
        return;
      }
      if (deepPositions[id]) {
        this.highlightCon(null);
        const p = deepPositions[id];
        orientTo(p.clone().normalize(), Math.max(0, p.length() - 38));
        return;
      }
      const s = DB[id]?.coords;
      if (s) {
        this.highlightCon(s.con || null);
        orientTo(makeDir(s.ra, s.dec), 0);
      }
    },
    update(dt, animDt) {
      const k = 1 - Math.pow(.001, dt);
      sky.yaw += (sky.tYaw - sky.yaw) * k;
      sky.pitch += (sky.tPitch - sky.pitch) * k;
      sky.dist += (sky.tDist - sky.dist) * k;
      applySky();

      this.diskUniforms.uTime.value += dt;
      const pulse = 1 + Math.sin(performance.now() * .0012) * .06;
      this.photonRing.scale.setScalar(9.4 * pulse);
      this.photonRing.material.opacity = .72 + Math.sin(performance.now() * .0017) * .16;
      cygX1.material.opacity = .55 + Math.sin(performance.now() * .0013) * .22;

      if (animDt > 0) {
        for (let i = 0; i < iceCount; i++) {
          const d = this.iceData[i];
          d.a += d.speed * animDt;
          d.r -= animDt * .13;
          if (d.r < 2.5) {
            d.r = 8.4 + Math.random() * 1.2;
            d.a = Math.random() * TAU;
          }
          this.iceGeo.attributes.position.array[i * 3] = Math.cos(d.a) * d.r;
          this.iceGeo.attributes.position.array[i * 3 + 1] = d.y;
          this.iceGeo.attributes.position.array[i * 3 + 2] = Math.sin(d.a) * d.r;
        }
        this.iceGeo.attributes.position.needsUpdate = true;
      }
    }
  };

  markPickable(level, horizon, 'sgrA', 2.25);
  deepSprites.m31.userData.pickId = 'm31';
  level.pickables.push(deepSprites.m31, deepSprites.m42, deepSprites.m1, cygX1);

  // 星座标签
  CONSTELLATIONS.forEach(c => {
    const entry = {
      id: c.id, text: c.name, sub: c.en, className: 'is-constellation',
      conId: c.id,
      getPos: () => conCenters[c.id],
      onClick: () => openObject(c.id, { focus: true })
    };
    addLabel(level, entry);
  });

  // 深空天体标签
  [
    { id: 'sgrA', text: '人马座 A*', sub: 'BLACK HOLE' },
    { id: 'm31', text: '仙女座星系', sub: 'M31' },
    { id: 'm42', text: '猎户座大星云', sub: 'M42' },
    { id: 'cygnusX1', text: '天鹅座 X-1', sub: 'X-RAY BINARY' }
  ].forEach(o => {
    addLabel(level, {
      id: o.id, text: o.text, sub: o.sub, className: 'is-deep',
      radius: o.id === 'sgrA' ? 9 : o.id === 'm31' ? 8 : 4,
      getPos: () => deepPositions[o.id],
      onClick: () => openObject(o.id, { focus: true })
    });
  });

  // 亮星标签
  ['betelgeuse', 'rigel', 'sirius', 'vega', 'antares', 'deneb', 'polaris', 'aldebaran', 'regulus', 'acrux', 'castor', 'pollux', 'algol'].forEach(k => {
    addLabel(level, {
      id: k, text: DB[k].name, sub: '', className: 'is-star',
      getPos: () => starPos[k],
      onClick: () => openObject(k, { focus: true })
    });
  });

  return level;
}

/* ============================================================
   9. 标签、面板与相机
   ============================================================ */
const labelsRoot = $('#labels');
const panel = $('#dataPanel');
const panelReopen = $('#panelReopen');
const panelScroll = $('#panelScroll');
const accordion = $('#accordion');
const panelActions = $('#panelActions');
const liveStrip = $('#liveStrip');
const hoverTag = $('#hoverTag');
let currentLive = null;

const hoverRing = new THREE.Sprite(new THREE.SpriteMaterial({
  map: SELECT_TEX, color: 0x9fe8ff, transparent: true, opacity: .30,
  depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending
}));
const selectRing = new THREE.Sprite(new THREE.SpriteMaterial({
  map: SELECT_TEX, color: 0xc8f4ff, transparent: true, opacity: .26,
  depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending
}));
hoverRing.visible = false;
selectRing.visible = false;
hoverRing.renderOrder = 20;
selectRing.renderOrder = 21;

const LEVEL_OF = { earth: 'earth', moon: 'earth', sun: 'solar' };
PLANETS.forEach(p => { LEVEL_OF[p.id] = p.id === 'earth' ? 'earth' : 'solar'; });
['galaxy', 'sgrA', 'sunPosition'].forEach(id => { LEVEL_OF[id] = 'galaxy'; });
DB.sgrA && (LEVEL_OF.sgrA = 'deep');
CONSTELLATIONS.forEach(c => { LEVEL_OF[c.id] = 'deep'; });
STARS.forEach(s => { LEVEL_OF[s.key] = 'deep'; });
['m31', 'm42', 'm1', 'cygnusX1'].forEach(id => { LEVEL_OF[id] = 'deep'; });

function addLabel(level, entry) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'obj-label ' + (entry.className || '');
  if (entry.id) el.dataset.object = entry.id;
  el.innerHTML = `<span class="label-dot"></span><span class="label-text"><b>${entry.text}</b>${entry.sub ? `<i>${entry.sub}</i>` : ''}</span>`;
  if (!entry.onClick) {
    el.classList.add('is-static');
    el.tabIndex = -1;
  } else {
    el.addEventListener('click', e => {
      e.stopPropagation();
      entry.onClick();
    });
  }
  entry.el = el;
  level.labels.push(entry);
  return entry;
}

const _labelWorld = new THREE.Vector3();
const _labelView = new THREE.Vector3();
function updateLabels() {
  if (!activeLevel) return;
  const w = window.innerWidth, h = window.innerHeight;
  const cam = activeLevel.camera;
  const placed = [];
  activeLevel.labels.forEach(l => {
    const el = l.el;
    if (!state.labels) { el.classList.add('is-hidden'); return; }
    if (activeLevel.id === 'deep' && l.className === 'is-star') {
      const con = activeLevel.activeCon;
      const keep = con ? DB[l.id]?.coords?.con === con : ['sirius', 'vega', 'polaris'].includes(l.id);
      if (!keep) { el.classList.add('is-hidden'); return; }
    }
    const p = l.getPos();
    _labelView.copy(p).applyMatrix4(cam.matrixWorldInverse);
    if (_labelView.z > -0.2) { el.classList.add('is-hidden'); return; }
    _labelWorld.copy(p).project(cam);
    if (Math.abs(_labelWorld.x) > 1.12 || Math.abs(_labelWorld.y) > 1.12) {
      el.classList.add('is-hidden');
      return;
    }
    const x = (_labelWorld.x * .5 + .5) * w + (l.offsetX ?? 12);
    const projectedRadius = l.radius
      ? l.radius * h / (2 * Math.max(.01, -_labelView.z) * Math.tan(cam.fov * DEG * .5))
      : 0;
    const lift = l.radius ? Math.min(h * .15, 118, projectedRadius + 10) : 0;
    const y = (-_labelWorld.y * .5 + .5) * h + (l.offsetY ?? 0) - lift;
    // 避开顶部工具栏与底部 HUD，防止文字互相压叠
    if (y < 78 || y > h - 92 || x < 46 || x > w - 46) {
      el.classList.add('is-hidden');
      return;
    }
    // 标签去重：后出现且与已放置标签重叠的自动隐藏，避免相互遮挡
    const bw = (l.w || (l.w = el.offsetWidth || 84)) + 10;
    const bh = (l.h || (l.h = el.offsetHeight || 22)) + 8;
    const box = { x0: x - bw / 2, x1: x + bw / 2, y0: y - bh / 2, y1: y + bh / 2 };
    const hit = placed.some(b => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0);
    if (hit) { el.classList.add('is-hidden'); return; }
    placed.push(box);
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    el.classList.remove('is-hidden');
  });
}

function refreshLabelSet() {
  if (!activeLevel) return;
  labelsRoot.replaceChildren(...activeLevel.labels.map(l => l.el));
}

/* ---------- 相机动画 ---------- */
let cameraTweenActive = false;
let cameraTweenToken = 0;
function flyCamera(level, toPos, toTarget, duration = 1400, done) {
  if (!level || !level.controls) return;
  const token = ++cameraTweenToken;
  cameraTweenActive = true;
  level.controls.enabled = false;
  const fromPos = level.camera.position.clone();
  const fromTarget = level.controls.target.clone();
  const start = performance.now();
  const dur = REDUCED ? 1 : duration;
  const step = now => {
    if (token !== cameraTweenToken) return;
    const k = clamp((now - start) / dur, 0, 1);
    const e = easeInOutCubic(k);
    level.camera.position.lerpVectors(fromPos, toPos, e);
    level.controls.target.lerpVectors(fromTarget, toTarget, e);
    level.camera.updateMatrixWorld();
    if (k < 1) {
      requestAnimationFrame(step);
    } else {
      cameraTweenActive = false;
      level.controls.enabled = true;
      level.controls.update();
      if (done) done();
    }
  };
  requestAnimationFrame(step);
}

function setFollow(obj) {
  if (!obj) { followTarget = null; return; }
  followTarget = obj;
  followLast.copy(obj.getWorldPosition(new THREE.Vector3()));
}

function updateFollow() {
  if (!followTarget || !activeLevel || !activeLevel.controls) return;
  const p = followTarget.getWorldPosition(new THREE.Vector3());
  const delta = p.clone().sub(followLast);
  activeLevel.camera.position.add(delta);
  activeLevel.controls.target.add(delta);
  followLast.copy(p);
}

/* ---------- 选择环 ---------- */
function updateRings() {
  if (!activeLevel) return;
  if (state.hoveredObject && state.hoveredId && state.hoveredRadius > 0) {
    const p = state.hoveredObject.getWorldPosition(new THREE.Vector3());
    hoverRing.position.copy(p);
    hoverRing.scale.setScalar(Math.max(.6, state.hoveredRadius * 2.9));
    hoverRing.visible = true;
  } else {
    hoverRing.visible = false;
  }
  if (state.selectedObject) {
    const p = state.selectedObject.getWorldPosition(new THREE.Vector3());
    selectRing.position.copy(p);
    const r = state.selectedObject.userData.focusRadius || 1;
    selectRing.scale.setScalar(Math.max(.7, r * 2.85));
    selectRing.visible = true;
  } else {
    selectRing.visible = false;
  }
}

/* ---------- 面板 ---------- */
function setKind(text) { $('#objKind').textContent = text; }

function openPanel() {
  panel.classList.add('is-open');
  panelReopen.classList.remove('is-visible');
  state.panelOpen = true;
  panelScroll.scrollTop = 0;
  syncPanelFraming();
}
function closePanel() {
  panel.classList.remove('is-open');
  panelReopen.classList.add('is-visible');
  state.panelOpen = false;
  state.selectedId = null;
  state.selectedObject = null;
  followTarget = null;
  syncPanelFraming();
  if (activeLevel?.highlightCon) activeLevel.highlightCon(null);
  activeLevel?.labels.forEach(l => l.el.classList.remove('is-active'));
}
// 窄屏下面板改为底部抽屉：把取景中心上移，保证天体不被抽屉完全遮住
function syncPanelFraming() {
  if (!activeLevel) return;
  const cam = activeLevel.camera;
  const w = window.innerWidth, h = window.innerHeight;
  if (w <= 860 && state.panelOpen) {
    cam.setViewOffset(w, h, 0, Math.round(h * .18), w, h);
  } else if (state.panelOpen) {
    cam.setViewOffset(w, h, Math.round(w * .09), 0, w, h);
  } else if (cam.view && cam.view.enabled) {
    cam.clearViewOffset();
  }
}
function toggleAccordion(head) {
  const acc = head.closest('.acc');
  const open = !acc.classList.contains('is-open');
  acc.classList.toggle('is-open', open);
  head.setAttribute('aria-expanded', String(open));
}
function attachAccordion() {
  $$('.acc-head', accordion).forEach(head => {
    head.addEventListener('click', () => toggleAccordion(head));
  });
  $$('button.stat', accordion).forEach(btn => {
    btn.addEventListener('click', () => btn.classList.toggle('is-open'));
  });
  $$('.chip[data-object]', accordion).forEach(chip => {
    chip.addEventListener('click', () => openObject(chip.dataset.object, { focus: true }));
  });
}
function attachActions() {
  $$('#panelActions button').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.act;
      if (act === 'focus') {
        if (state.selectedId) activeLevel?.focus?.(state.selectedId);
      } else if (act === 'reset') {
        activeLevel?.reset?.();
        closePanel();
      } else if (act === 'close') {
        closePanel();
      } else if (act === 'science') {
        openModal();
      } else if (act === 'jump') {
        const a = DB[state.selectedId]?.action;
        if (a) {
          if (a.target === state.level) openObject(a.object, { focus: true });
          else switchLevel(a.target, { openObject: a.object });
        }
      }
    });
  });
}

function renderOverview(levelId) {
  const meta = LEVEL_META[levelId];
  if (!meta) return;
  setKind(meta.kind);
  $('#objName').textContent = meta.name;
  $('#objEn').textContent = meta.en;
  $('#objTagline').textContent = meta.tagline;
  liveStrip.style.display = '';
  liveStrip.innerHTML = meta.stats.slice(0, 3).map(s => `
    <div class="live-cell"><span class="lk">${s.k}</span><span class="lv">${s.v}</span></div>
  `).join('');
  accordion.innerHTML = `
    <div class="acc is-open">
      <button class="acc-head" type="button" aria-expanded="true"><span>尺度概览</span><i>＋</i></button>
      <div class="acc-body"><div class="acc-inner">
        <div class="notes">
          <div class="note">${meta.desc}</div>
          ${meta.notes.map(n => `<div class="note">${n}</div>`).join('')}
        </div>
      </div></div>
    </div>
    <div class="acc is-open">
      <button class="acc-head" type="button" aria-expanded="true"><span>可探索目标</span><i>＋</i></button>
      <div class="acc-body"><div class="acc-inner">
        <div class="chips">${meta.catalog.map(id => `<button class="chip" type="button" data-object="${id}">${DB[id]?.name || id}</button>`).join('')}</div>
      </div></div>
    </div>`;
  panelActions.innerHTML = `
    <button class="btn primary" type="button" data-act="close">继续漫游</button>
    <button class="btn ghost" type="button" data-act="science">科学说明</button>`;
  $('#objSource').textContent = `数据与可视化 · ${meta.source}`;
  currentLive = null;
  attachAccordion();
  attachActions();
  openPanel();
}

function liveCellsFor(id) {
  const d = DB[id];
  if (!d) return [];
  if (d.live === 'planet') {
    const rt = levels.solar?.runtime.get(id);
    const rAU = rt?.rAU ?? PLANETS.find(p => p.id === id)?.aAU ?? 1;
    const speed = rt?.speed ?? 0;
    return [
      { k: '日心距', v: `${rAU.toFixed(3)} AU` },
      { k: '轨道速度', v: `${speed.toFixed(2)} km/s` },
      { k: '轨道相位', v: `${(rt?.phase ?? 0).toFixed(1)}°` }
    ];
  }
  if (id === 'moon') {
    const synodic = 29.530588853;
    const newMoon = Date.UTC(2000, 0, 6, 18, 14);
    const ph = (((sim.date.getTime() - newMoon) / 86400000) % synodic + synodic) % synodic / synodic;
    const illum = (1 - Math.cos(ph * TAU)) / 2 * 100;
    return [
      { k: '月地距离', v: '384,400 km' },
      { k: '月面照亮', v: `${illum.toFixed(0)}%` },
      { k: '模拟日期', v: formatSimDate() }
    ];
  }
  if (d.live === 'star' && d.coords) {
    return [
      { k: '赤经', v: raText(d.coords.ra) },
      { k: '赤纬', v: decText(d.coords.dec) },
      { k: '距离', v: `${d.coords.dist.toLocaleString('en-US')} ly` }
    ];
  }
  if (d.live === 'constellation') {
    const c = CONSTELLATIONS.find(x => x.id === id);
    const center = c ? c.stars.reduce((acc, k) => {
      const v = makeDir(DB[k].coords.ra, DB[k].coords.dec);
      acc.add(v);
      return acc;
    }, new THREE.Vector3()).normalize() : null;
    return [
      { k: '面积', v: d.stats[0]?.v || '—' },
      { k: '最佳观测', v: d.stats.find(s => s.k === '最佳观测')?.v || '—' },
      { k: '天区中心', v: center ? `${raText((Math.atan2(-center.z, center.x) / TAU * 24 + 24) % 24)}` : '—' }
    ];
  }
  if (d.live === 'deepObject' && d.coords) {
    return [
      { k: '赤经', v: raText(d.coords.ra) },
      { k: '赤纬', v: decText(d.coords.dec) },
      { k: '类型', v: d.stats[0]?.v || '—' }
    ];
  }
  if (id === 'galaxy') {
    return [
      { k: '恒星数量', v: '1–4 × 10¹¹' },
      { k: '太阳公转', v: '220 km/s' },
      { k: '银河年', v: '2.3 亿年' }
    ];
  }
  if (id === 'sgrA') {
    return [
      { k: '质量', v: '4.297 × 10⁶ M☉' },
      { k: '史瓦西半径', v: '1.27 × 10⁷ km' },
      { k: '距离', v: '26,996 ly' }
    ];
  }
  if (id === 'sun') {
    return [
      { k: '模拟日期', v: formatSimDate() },
      { k: '自转周期', v: '25.4 天' },
      { k: '活动周期', v: '约 11 年' }
    ];
  }
  if (id === 'sunPosition') {
    return [
      { k: '距银心', v: '26,000 ly' },
      { k: '公转速度', v: '220 km/s' },
      { k: '银河年', v: '2.3 亿年' }
    ];
  }
  return [];
}

function renderObject(id) {
  const d = DB[id];
  if (!d) return;
  state.selectedId = id;
  state.selectedObject = activeLevel?.pickables.find(o => o.userData.pickId === id) || null;
  setKind(d.kind);
  $('#objName').textContent = d.name;
  $('#objEn').textContent = d.en;
  $('#objTagline').textContent = d.tagline;

  const cells = liveCellsFor(id);
  if (cells.length) {
    liveStrip.style.display = '';
    liveStrip.innerHTML = cells.map(c => `<div class="live-cell"><span class="lk">${c.k}</span><span class="lv">${c.v}</span></div>`).join('');
    currentLive = { id, cells };
  } else {
    liveStrip.style.display = 'none';
    liveStrip.innerHTML = '';
    currentLive = null;
  }

  let html = '';
  if (d.stats?.length) {
    html += `<div class="acc is-open">
      <button class="acc-head" type="button" aria-expanded="true"><span>物理档案</span><i>＋</i></button>
      <div class="acc-body"><div class="acc-inner"><div class="stat-grid">
        ${d.stats.map(s => s.n
          ? `<button class="stat" type="button" title="点击展开注释"><span class="k">${s.k}</span><span class="v">${s.v}</span><span class="n">${s.n}</span></button>`
          : `<div class="stat"><span class="k">${s.k}</span><span class="v">${s.v}</span></div>`).join('')}
      </div></div></div>
    </div>`;
  }
  if (d.orbit?.length) {
    html += `<div class="acc is-open">
      <button class="acc-head" type="button" aria-expanded="true"><span>轨道与运动</span><i>＋</i></button>
      <div class="acc-body"><div class="acc-inner"><div class="rows">
        ${d.orbit.map(r => `<div class="row" title="${r.n || ''}"><span class="rk">${r.k}</span><span class="rv">${r.v}</span></div>`).join('')}
      </div></div></div>
    </div>`;
  }
  if (d.notes?.length) {
    html += `<div class="acc is-open">
      <button class="acc-head" type="button" aria-expanded="true"><span>观测笔记</span><i>＋</i></button>
      <div class="acc-body"><div class="acc-inner"><div class="notes">
        ${d.notes.map(n => `<div class="note">${n}</div>`).join('')}
      </div></div></div>
    </div>`;
  }
  accordion.innerHTML = html;

  const hasFocus = canFocus(id);
  const crossAction = d.action && d.action.target !== state.level ? d.action : null;
  let actions = '';
  if (crossAction) {
    actions += `<button class="btn primary" type="button" data-act="jump">${crossAction.label}</button>`;
    if (hasFocus) actions += `<button class="btn ghost" type="button" data-act="focus">定位</button>`;
  } else {
    if (hasFocus) actions += `<button class="btn primary" type="button" data-act="focus">定位此天体</button>`;
    actions += `<button class="btn ghost" type="button" data-act="reset">返回全景</button>`;
  }
  panelActions.innerHTML = actions;
  $('#objSource').textContent = `数据来源 · ${d.source}`;
  attachAccordion();
  attachActions();
  openPanel();

  activeLevel?.labels.forEach(l => {
    l.el.classList.toggle('is-active', l.id === id);
    l.el.classList.toggle('is-hovered', l.id === id);
  });
}

function canFocus(id) {
  if (!activeLevel) return false;
  if (activeLevel.id === 'earth') return id === 'earth' || id === 'moon';
  if (activeLevel.id === 'solar') return id === 'sun' || !!levels.solar?.planetObjects[id];
  if (activeLevel.id === 'galaxy') return ['galaxy', 'sgrA', 'sunPosition'].includes(id);
  if (activeLevel.id === 'deep') return true;
  return false;
}

function openObject(id, opts = {}) {
  if (!DB[id]) return;
  const target = LEVEL_OF[id] || state.level;
  if (target !== state.level) {
    switchLevel(target, { openObject: id, focusObject: opts.focus !== false });
    return;
  }
  renderObject(id);
  if (opts.focus !== false) {
    activeLevel?.focus?.(id);
  }
  if (isMobile() && !opts.silent) {
    // 移动端保持底部抽屉，便于继续操作
  }
}

function updateLiveStrip() {
  if (!state.panelOpen || !currentLive) return;
  const d = DB[currentLive.id];
  if (d && d.live === 'planet') {
    const rt = levels.solar?.runtime.get(currentLive.id);
    const rAU = rt?.rAU ?? 0;
    const speed = rt?.speed ?? 0;
    const vals = [
      `${rAU.toFixed(3)} AU`,
      `${speed.toFixed(2)} km/s`,
      `${(rt?.phase ?? 0).toFixed(1)}°`
    ];
    const cells = $$('.live-cell .lv', liveStrip);
    cells.forEach((el, i) => { if (vals[i] != null) el.textContent = vals[i]; });
  }
  if (currentLive.id === 'moon') {
    const synodic = 29.530588853;
    const newMoon = Date.UTC(2000, 0, 6, 18, 14);
    const ph = (((sim.date.getTime() - newMoon) / 86400000) % synodic + synodic) % synodic / synodic;
    const illum = (1 - Math.cos(ph * TAU)) / 2 * 100;
    const cells = $$('.live-cell .lv', liveStrip);
    if (cells[1]) cells[1].textContent = `${illum.toFixed(0)}%`;
    if (cells[2]) cells[2].textContent = formatSimDate();
  }
  if (currentLive.id === 'sun') {
    const cells = $$('.live-cell .lv', liveStrip);
    if (cells[0]) cells[0].textContent = formatSimDate();
  }
}

/* ============================================================
   10. 尺度切换
   ============================================================ */
const LEVEL_HINTS = {
  earth: '<span><b>拖拽</b> 旋转</span><span class="hint-sep"></span><span><b>滚轮</b> 穿越尺度</span><span class="hint-sep"></span><span><b>点击</b> 展开档案</span>',
  solar: '<span><b>拖拽</b> 环绕太阳</span><span class="hint-sep"></span><span><b>滚轮</b> 缩放 / 穿越</span><span class="hint-sep"></span><span><b>点击行星</b> 聚焦</span>',
  galaxy: '<span><b>拖拽</b> 俯视银盘</span><span class="hint-sep"></span><span><b>滚轮</b> 穿越尺度</span><span class="hint-sep"></span><span><b>点击标记</b> 读取位置</span>',
  deep: '<span><b>拖拽</b> 环顾天球</span><span class="hint-sep"></span><span><b>点击星座</b> 连线</span><span class="hint-sep"></span><span><b>滚轮上滚</b> 返回银河系</span>'
};

let lastWheelAt = 0;
let wheelBurstAt = 0;

function updateChrome(levelId) {
  const meta = LEVEL_META[levelId];
  document.body.dataset.level = levelId;
  $$('.rail-item').forEach(btn => btn.classList.toggle('active', btn.dataset.level === levelId));
  $('#breadcrumb').innerHTML = `<span>${meta.en}</span><span class="crumb-dot"></span><b>${meta.name}</b>`;
  $('#scaleValue').textContent = meta.scale;
  const hint = $('.hint');
  if (hint) hint.innerHTML = LEVEL_HINTS[levelId];
  $('#simRate').textContent = `×${sim.rate} 天/秒`;
}

function updateBloom(levelId) {
  const cfg = {
    earth: [.58, .9, .55],
    solar: [.72, .84, .58],
    galaxy: [.52, .82, .46],
    deep: [.58, .84, .44]
  }[levelId] || [.8, .8, .6];
  bloomPass.strength = cfg[0];
  bloomPass.threshold = cfg[1];
  bloomPass.radius = cfg[2];
}

function switchLevel(target, opts = {}) {
  if (!levels[target]) return;
  if (state.transitioning) return;
  if (target === state.level) {
    if (opts.openObject) openObject(opts.openObject, { focus: opts.focusObject !== false });
    return;
  }

  state.transitioning = true;
  state.hoveredId = null;
  state.hoveredObject = null;
  state.hoveredRadius = 0;
  hoverRing.visible = false;
  hoverTag.classList.remove('show');
  document.body.classList.remove('is-hovering');

  const meta = LEVEL_META[target];
  const warp = $('#warp');
  $('#warpScale').textContent = meta.scale;
  $('#warpLabel').textContent = meta.name;
  warp.classList.add('active');

  const swap = () => {
    closePanel();
    state.level = target;
    activeLevel = levels[target];
    const scene = activeLevel.scene;
    scene.add(hoverRing, selectRing);
    hoverRing.visible = false;
    selectRing.visible = false;
    renderPass.scene = scene;
    renderPass.camera = activeLevel.camera;
    activeLevel.camera.aspect = window.innerWidth / window.innerHeight;
    activeLevel.camera.updateProjectionMatrix();

    updateChrome(target);
    updateBloom(target);
    refreshLabelSet();
    Object.values(levels.solar?.orbitLines || {}).forEach(l => { l.visible = state.orbits; });
    activeLevel.enter && activeLevel.enter();

    if (opts.openObject) {
      setTimeout(() => {
        openObject(opts.openObject, { focus: opts.focusObject !== false });
      }, REDUCED ? 20 : 820);
    } else {
      setTimeout(() => {
        if (!state.transitioning) return;
        renderOverview(target);
      }, REDUCED ? 20 : 620);
    }
  };

  if (REDUCED) {
    swap();
    warp.classList.remove('active');
    state.transitioning = false;
  } else {
    setTimeout(swap, 360);
    setTimeout(() => {
      warp.classList.remove('active');
      state.transitioning = false;
    }, 1260);
  }
}

/* ============================================================
   11. 拾取与交互
   ============================================================ */
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const canvas = renderer.domElement;
let pointerDirty = false;
let pointerDown = null;
let lastPointer = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
let deepDrag = null;

function pickAt(clientX, clientY) {
  if (!activeLevel) return null;
  pointerNdc.set(
    (clientX / window.innerWidth) * 2 - 1,
    -(clientY / window.innerHeight) * 2 + 1
  );
  const cam = activeLevel.camera;
  cam.updateMatrixWorld();
  activeLevel.scene.updateMatrixWorld();
  raycaster.setFromCamera(pointerNdc, cam);
  raycaster.params.Points.threshold = activeLevel.id === 'deep' ? 3.4 : .02;

  let best = null;
  const hits = raycaster.intersectObjects(activeLevel.pickables, false);
  for (const h of hits) {
    const id = h.object.userData.pickId;
    if (!id) continue;
    if (!best || h.distance < best.distance) {
      best = {
        id,
        object: h.object,
        radius: h.object.userData.focusRadius || 0,
        distance: h.distance,
        point: h.point
      };
    }
  }

  if (activeLevel.id === 'deep') {
    const sh = raycaster.intersectObject(activeLevel.brightStars, false);
    if (sh.length) {
      const hit = sh[0];
      const key = activeLevel.starKeys[hit.index];
      if (key && (!best || hit.distance < best.distance)) {
        best = {
          id: key, object: activeLevel.brightStars, radius: 0,
          distance: hit.distance, point: hit.point
        };
      }
    }
  }
  return best;
}

function setHover(pick, x = lastPointer.x, y = lastPointer.y) {
  const id = pick?.id || null;
  if (id === state.hoveredId && (!pick || pick.object === state.hoveredObject)) {
    return;
  }
  state.hoveredId = id;
  state.hoveredObject = pick?.object || null;
  state.hoveredRadius = pick?.radius || 0;
  document.body.classList.toggle('is-hovering', !!id);
  if (id) {
    const d = DB[id];
    hoverTag.querySelector('span').textContent = d?.name || id;
    hoverTag.querySelector('em').textContent = d?.kind || '';
    hoverTag.style.left = `${x}px`;
    hoverTag.style.top = `${y}px`;
    hoverTag.classList.add('show');
  } else {
    hoverTag.classList.remove('show');
  }
  if (activeLevel) {
    activeLevel.labels.forEach(l => {
      l.el.classList.toggle('is-hovered', !!id && l.id === id);
    });
  }
}

function clearHover() {
  setHover(null);
}

canvas.addEventListener('pointermove', e => {
  lastPointer.x = e.clientX;
  lastPointer.y = e.clientY;
  pointerDirty = true;
  if (deepDrag && activeLevel?.id === 'deep') {
    const dx = e.clientX - deepDrag.x;
    const dy = e.clientY - deepDrag.y;
    deepDrag.moved += Math.abs(dx) + Math.abs(dy);
    deepDrag.x = e.clientX;
    deepDrag.y = e.clientY;
    if (deepDrag.moved > 5) {
      const sky = activeLevel.sky;
      sky.yaw -= dx * .0021;
      sky.pitch = clamp(sky.pitch - dy * .0021, -1.45, 1.45);
      sky.tYaw = sky.yaw;
      sky.tPitch = sky.pitch;
    }
  }
});

canvas.addEventListener('pointerdown', e => {
  if (!state.started || state.transitioning) return;
  pointerDown = { x: e.clientX, y: e.clientY, moved: 0 };
  if (activeLevel?.id === 'deep') {
    deepDrag = { x: e.clientX, y: e.clientY, moved: 0 };
    activeLevel.sky.dragging = true;
    activeLevel.sky.tYaw = activeLevel.sky.yaw;
    activeLevel.sky.tPitch = activeLevel.sky.pitch;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
  }
});

window.addEventListener('pointermove', e => {
  lastPointer.x = e.clientX;
  lastPointer.y = e.clientY;
  if (pointerDown) {
    pointerDown.moved += Math.abs(e.clientX - pointerDown.x) + Math.abs(e.clientY - pointerDown.y);
    pointerDown.x = e.clientX;
    pointerDown.y = e.clientY;
  }
  const glow = $('#cursorGlow');
  glow.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
  if (hoverTag.classList.contains('show')) {
    hoverTag.style.left = `${e.clientX}px`;
    hoverTag.style.top = `${e.clientY}px`;
  }
});

window.addEventListener('pointerup', e => {
  const wasDown = pointerDown;
  pointerDown = null;
  if (deepDrag && activeLevel?.id === 'deep') {
    activeLevel.sky.dragging = false;
    if (deepDrag.moved <= 6 && wasDown) {
      const pick = pickAt(e.clientX, e.clientY);
      if (pick) openObject(pick.id, { focus: true });
    }
    deepDrag = null;
    return;
  }
  if (wasDown && wasDown.moved <= 6 && state.started && !state.transitioning) {
    const pick = pickAt(e.clientX, e.clientY);
    if (pick) openObject(pick.id, { focus: true });
  }
});

canvas.addEventListener('pointerleave', () => {
  clearHover();
  pointerDirty = false;
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearHover();
});

/* ---------- 滚轮穿越 ---------- */
canvas.addEventListener('wheel', e => {
  if (!state.started || state.transitioning) return;
  const now = performance.now();
  if (now - wheelBurstAt > 200) state.wheelAccum = 0;
  wheelBurstAt = now;

  if (activeLevel.id === 'deep') {
    if (now - lastWheelAt < 1600) return;
    if (e.deltaY < 0) {
      lastWheelAt = now;
      switchLevel('galaxy');
    } else if (e.deltaY > 0) {
      lastWheelAt = now;
      showToast('已到达最外层尺度 · 拖拽可环顾天球');
    }
    return;
  }

  if (!activeLevel.controls || followTarget) return;
  const dist = activeLevel.controls.getDistance();
  const wantOut = e.deltaY > 0;

  if (wantOut && dist > activeLevel.controls.maxDistance * .93) {
    state.wheelAccum += Math.abs(e.deltaY);
    if (state.wheelAccum > 110 && now - lastWheelAt > 1600) {
      lastWheelAt = now;
      state.wheelAccum = 0;
      const i = LEVEL_ORDER.indexOf(state.level);
      if (i < LEVEL_ORDER.length - 1) switchLevel(LEVEL_ORDER[i + 1]);
    }
  } else if (!wantOut && dist < activeLevel.controls.minDistance * 1.10) {
    state.wheelAccum += Math.abs(e.deltaY);
    if (state.wheelAccum > 110 && now - lastWheelAt > 1600) {
      lastWheelAt = now;
      state.wheelAccum = 0;
      const i = LEVEL_ORDER.indexOf(state.level);
      if (i > 0) switchLevel(LEVEL_ORDER[i - 1]);
      else showToast('已到达最内层尺度 · 点击天体查看档案');
    }
  } else {
    state.wheelAccum = 0;
  }
}, { passive: true });

/* ============================================================
   12. 模拟时钟与 UI 事件
   ============================================================ */
function updateSimHUD() {
  $('#simDate').textContent = formatSimDate();
  $('#simRate').textContent = `×${sim.rate} 天/秒`;
  $('#simToggle').textContent = sim.paused ? '继续' : '暂停';
}
function toggleSim() {
  sim.paused = !sim.paused;
  updateSimHUD();
  showToast(sim.paused ? '模拟时间已暂停' : '模拟时间继续推进');
}
function cycleRate() {
  const rates = [1, 5, 15, 60];
  const i = rates.indexOf(sim.rate);
  sim.rate = rates[(i + 1) % rates.length];
  updateSimHUD();
  showToast(`时间流速 ×${sim.rate} 天/秒`);
}

function openModal() {
  $('#modal').classList.add('is-open');
  $('#modal').setAttribute('aria-hidden', 'false');
}
function closeModal() {
  $('#modal').classList.remove('is-open');
  $('#modal').setAttribute('aria-hidden', 'true');
}

function initUI() {
  $('#enterBtn').addEventListener('click', () => {
    $('#intro').classList.add('hidden');
    state.started = true;
    activeLevel?.enter?.();
    setTimeout(() => openObject('earth', { focus: false }), REDUCED ? 30 : 1450);
  });

  $$('.rail-item').forEach(btn => {
    btn.addEventListener('click', () => switchLevel(btn.dataset.level));
  });

  $('#panelClose').addEventListener('click', closePanel);
  panelReopen.addEventListener('click', () => renderOverview(state.level));

  $('#simToggle').addEventListener('click', toggleSim);
  $('#simRate').addEventListener('click', cycleRate);
  $('#simRate').addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cycleRate(); }
  });

  $('#scienceBtn').addEventListener('click', openModal);
  $('#modalClose').addEventListener('click', closeModal);
  $('#modal').addEventListener('click', e => {
    if (e.target.dataset.close) closeModal();
  });

  $('#fullscreenBtn').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (_) { showToast('当前浏览器不支持全屏'); }
  });

  $('#toggleOrbits').addEventListener('click', () => {
    state.orbits = !state.orbits;
    $('#toggleOrbits').classList.toggle('on', state.orbits);
    Object.values(levels.solar?.orbitLines || {}).forEach(l => { l.visible = state.orbits; });
    showToast(state.orbits ? '轨道线已显示' : '轨道线已隐藏');
  });
  $('#toggleLabels').addEventListener('click', () => {
    state.labels = !state.labels;
    $('#toggleLabels').classList.toggle('on', state.labels);
    document.body.classList.toggle('labels-off', !state.labels);
    showToast(state.labels ? '标签已显示' : '标签已隐藏');
  });
  $('#toggleMotion').addEventListener('click', () => {
    state.motion = !state.motion;
    $('#toggleMotion').classList.toggle('on', state.motion);
    showToast(state.motion ? '动态模拟已开启' : '动态模拟已冻结');
  });

  document.addEventListener('keydown', e => {
    if (e.target.matches('input, textarea, select')) return;
    if (e.key === 'Escape') {
      if ($('#modal').classList.contains('is-open')) closeModal();
      else if (state.panelOpen) closePanel();
      return;
    }
    if (e.key >= '1' && e.key <= '4') {
      const target = LEVEL_ORDER[Number(e.key) - 1];
      if (target) switchLevel(target);
    }
  });

  window.addEventListener('resize', onResize);
  updateSimHUD();
  $('#toggleMotion').classList.toggle('on', state.motion);
  if (!state.motion) document.body.classList.add('motion-off');
  const glow = $('#cursorGlow');
  glow.style.transform = `translate3d(${window.innerWidth / 2}px, ${window.innerHeight / 2}px, 0)`;
}

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  composer.setSize(w, h);
  const px = Math.min(window.devicePixelRatio || 1, 1.8);
  renderer.setPixelRatio(px);
  composer.setPixelRatio(px);
  Object.values(levels).forEach(level => {
    level.camera.aspect = w / h;
    level.camera.updateProjectionMatrix();
  });
  syncPanelFraming();
  starMaterials.forEach(m => { m.uniforms.uPixelRatio.value = px; });
}

/* ============================================================
   13. 渲染循环与启动
   ============================================================ */
const clock = new THREE.Clock();
let hudAcc = 0;
let liveAcc = 0;
let loopTime = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), .06);
  loopTime += dt;

  const liveMotion = state.motion && !sim.paused;
  const animDt = liveMotion ? dt : 0;

  if (liveMotion) {
    const rate = state.level === 'solar' ? sim.rate : 1;
    sim.date = new Date(sim.date.getTime() + animDt * rate * 86400000);
    sim.days = (sim.date.getTime() - J2000_MS) / 86400000;
  }

  if (activeLevel) {
    activeLevel.update(dt, animDt, loopTime);
    if (activeLevel.controls && !cameraTweenActive) activeLevel.controls.update();
    if (state.motion) {
      starMaterials.forEach(m => { m.uniforms.uTime.value += dt; });
    }
    updateFollow();
    updateRings();
    updateLabels();

    if (pointerDirty && !state.transitioning && state.started) {
      pointerDirty = false;
      const pick = pickAt(lastPointer.x, lastPointer.y);
      setHover(pick);
    }

    hudAcc += dt;
    if (hudAcc > .25) { hudAcc = 0; updateSimHUD(); }
    liveAcc += dt;
    if (liveAcc > .4) { liveAcc = 0; updateLiveStrip(); }

    renderPass.scene = activeLevel.scene;
    renderPass.camera = activeLevel.camera;
    composer.render();
  }
}

function setLoad(pct, text) {
  $('#loadBar').style.width = pct + '%';
  $('#loadStatus').textContent = text;
}
const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));

async function boot() {
  try {
    setLoad(8, '初始化物理光照与星场…');
    await nextFrame();

    setLoad(22, '构建近地轨道与云层…');
    levels.earth = createEarthLevel();
    await nextFrame();

    setLoad(44, '计算太阳系 J2000 轨道…');
    levels.solar = createSolarLevel();
    await nextFrame();

    setLoad(68, '生成银河旋臂与核球…');
    levels.galaxy = createGalaxyLevel();
    await nextFrame();

    setLoad(88, '校准星座天球与黑洞…');
    levels.deep = createDeepLevel();
    await nextFrame();

    activeLevel = levels.earth;
    updateChrome('earth');
    updateBloom('earth');
    activeLevel.scene.add(hoverRing, selectRing);
    refreshLabelSet();
    renderPass.scene = activeLevel.scene;
    renderPass.camera = activeLevel.camera;
    sim.days = (sim.date.getTime() - J2000_MS) / 86400000;
    window.__COSMOS = {
      state, sim, levels, DB,
      get active() { return activeLevel; }
    };

    initUI();
    updateSimHUD();
    setLoad(100, '星图已就绪');
    requestAnimationFrame(animate);

    setTimeout(() => {
      $('#loader').classList.add('hidden');
    }, 550);
  } catch (err) {
    console.error(err);
    $('#loadStatus').textContent = `初始化失败：${err.message}`;
    $('#loadBar').style.background = '#ff7a59';
  }
}

boot();



