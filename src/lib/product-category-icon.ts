import {
  BatteryCharging,
  Cpu,
  Fan,
  Flame,
  Gauge,
  Lightbulb,
  PlugZap,
  RadioTower,
  Snowflake,
  Speaker,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react'

export type ProductCategoryId =
  | 'dinamo'
  | 'kapasitor'
  | 'baterai'
  | 'antena'
  | 'audio'
  | 'alat-ukur'
  | 'kelistrikan'
  | 'power'
  | 'pendingin'
  | 'kompor'
  | 'lampu'
  | 'umum'

export type ProductCategoryMeta = {
  id: ProductCategoryId
  label: string
  Icon: LucideIcon
  toneClass: string
}

const CATEGORIES: Record<ProductCategoryId, ProductCategoryMeta> = {
  dinamo: {
    id: 'dinamo',
    label: 'Dinamo & Kipas',
    Icon: Fan,
    toneClass: 'cat-tone-sky',
  },
  kapasitor: {
    id: 'kapasitor',
    label: 'Kapasitor & IC',
    Icon: Cpu,
    toneClass: 'cat-tone-indigo',
  },
  baterai: {
    id: 'baterai',
    label: 'Aki & Baterai',
    Icon: BatteryCharging,
    toneClass: 'cat-tone-emerald',
  },
  antena: {
    id: 'antena',
    label: 'Antena & TV',
    Icon: RadioTower,
    toneClass: 'cat-tone-blue',
  },
  audio: {
    id: 'audio',
    label: 'Audio & Konektor',
    Icon: Speaker,
    toneClass: 'cat-tone-violet',
  },
  'alat-ukur': {
    id: 'alat-ukur',
    label: 'Alat Ukur & Perkakas',
    Icon: Gauge,
    toneClass: 'cat-tone-amber',
  },
  kelistrikan: {
    id: 'kelistrikan',
    label: 'Kelistrikan & MCB',
    Icon: Zap,
    toneClass: 'cat-tone-orange',
  },
  power: {
    id: 'power',
    label: 'Adaptor & Power',
    Icon: PlugZap,
    toneClass: 'cat-tone-cyan',
  },
  pendingin: {
    id: 'pendingin',
    label: 'Pendingin & Kulkas',
    Icon: Snowflake,
    toneClass: 'cat-tone-teal',
  },
  kompor: {
    id: 'kompor',
    label: 'Kompor & Pemanas',
    Icon: Flame,
    toneClass: 'cat-tone-rose',
  },
  lampu: {
    id: 'lampu',
    label: 'Lampu & LED',
    Icon: Lightbulb,
    toneClass: 'cat-tone-yellow',
  },
  umum: {
    id: 'umum',
    label: 'Sparepart Umum',
    Icon: Wrench,
    toneClass: 'cat-tone-slate',
  },
}

const MATCHERS: Array<{ id: ProductCategoryId; pattern: RegExp }> = [
  {
    id: 'dinamo',
    pattern: /\b(dinamo|kipas|bearing|bosing|bushing|gearbox|vanbelt|v-?belt|baling|mesin cuci|spin|wash|showcase|tamia|harkes|motor|pompa|fan|exhaust|blower)\b/i,
  },
  {
    id: 'pendingin',
    pattern: /\b(depros|defrost|bimetal|kulkas|freon|thermostat|overload|relay kulkas|timer kulkas|kompresor|ac|evaporator|freezer|chiller|ptc)\b/i,
  },
  {
    id: 'kompor',
    pattern: /\b(burner|kompor|regulator|selang gas|pemantik|elemen|magic ?com|rice cooker|setrika|blender|dispenser|pemanas|heater|oven|microwave)\b/i,
  },
  {
    id: 'antena',
    pattern: /\b(antena|ant\b|balun|braket|breket|bracket|stb|set top box|remote|remot|booster|parabola|tv\b|hdmi|uhf|vhf|digital|galaxy|kotak)\b/i,
  },
  {
    id: 'audio',
    pattern: /\b(speaker|spiker|cross\s?over|canon|xlr|akai|binding|bending|biding|post|bluetoot|bluetooth|earphone|tws|headset|mic|mikrofon|rca|jack|aux|amplifier|ampli|tweeter|woofer|subwoofer|audio|sound|musik|jbl|soundcore)\b/i,
  },
  {
    id: 'alat-ukur',
    pattern: /\b(avo|avometer|multimeter|multitester|tester|tespen|solder|timah|tenol|obeng|tang|kunci|meteran|ukur|yx-?1000|desoldering|attractor|flux)\b/i,
  },
  {
    id: 'baterai',
    pattern: /\b(aki|accu|batrei|baterai|batre|battery|powerbank|power bank|capit aki|a2|a3|aa|aaa|9v|18650|lithium|cr2032|alkaline)\b/i,
  },
  {
    id: 'kapasitor',
    pattern: /\b(caps|capasitor|kapasitor|elco|elko|dioda|diode|ic\b|an\s?5522|resistor|transistor|mosfet|potensio|potensiometer|triac|thyristor|pcb|komponen|uf|mikro|microfarad|kaki|smd)\b|🔵|🟦/iu,
  },
  {
    id: 'power',
    pattern: /\b(adaptor|adapter|charger|casan|trafo|transformator|power\s?supply|psu|inverter|step\s?down|step\s?up|dc\s?\d+v|usb-?c|fast charging|anker|baseus)\b/i,
  },
  {
    id: 'lampu',
    pattern: /\b(lampu|led|bohlam|bulb|downlight|neon|fitting|senter|emergency|philips|hannochs|provi|watt|terang)\b/i,
  },
  {
    id: 'kelistrikan',
    pattern: /\b(box\s?mcb|mcb|saklar|stop\s?kontak|steker|colokan|kabel|sekring|fuse|capit buaya|terminal|fitting|klem|contactor|kontaktor|timer|extension|roll|krisbow|eterna|broco|schneider|vention)\b/i,
  },
]

export function getProductCategoryMeta(namaBarang?: string | null, brand?: string | null): ProductCategoryMeta {
  const haystack = `${namaBarang ?? ''} ${brand ?? ''}`.trim()
  if (!haystack) return CATEGORIES.umum
  for (const matcher of MATCHERS) {
    if (matcher.pattern.test(haystack)) {
      return CATEGORIES[matcher.id]
    }
  }
  return CATEGORIES.umum
}

export const ALL_PRODUCT_CATEGORIES = Object.values(CATEGORIES)
