import { label as l, type Catalog, type EquipmentCategory, type EquipmentType, type LocalizedLabel } from './model';
import { EQUIPMENT_FIELDS, GLOBAL_FIELD_IDS, IDENTIFICATION_FIELD_IDS, WEIGHT_FIELDS, RESISTANCE_FIELDS, SPEED_FIELDS, INCLINE_FIELDS, LOCATION_FIELD_IDS } from './fields';
import { EQUIPMENT_UNITS } from './units';

type TypeRow = readonly [id:string, en:string, es:string, ru:string, zh:string, fieldIds?:readonly string[]];
interface Group {
  id: string;
  label: LocalizedLabel;
  defaults: readonly string[];
  types: readonly TypeRow[];
}
const dimensions = ['length','width','height'];
const support = [...dimensions,'load-limit','adjustments'];
const cardio = [...RESISTANCE_FIELDS,'power'];
const groups: readonly Group[] = [
  { id:'free-weights', label:l('Free weights','Pesos libres','Свободные веса','自由重量'), defaults:WEIGHT_FIELDS, types:[
    ['dumbbell','Dumbbells','Mancuernas','Гантели','哑铃'],
    ['kettlebell','Kettlebells','Pesas rusas','Гири','壶铃'],
    ['barbell','Barbell','Barra con pesas','Штанга','杠铃'],
    ['bar','Bar','Barra','Гриф','杠铃杆',[...WEIGHT_FIELDS,'length','diameter','load-limit']],
    ['plate','Weight plates','Discos de peso','Диски для штанги','杠铃片',[...WEIGHT_FIELDS,'diameter']],
    ['weighted-vest','Weighted vest','Chaleco lastrado','Утяжелительный жилет','负重背心'],
    ['limb-weight','Wrist / ankle weights','Pesas de muñeca / tobillo','Утяжелители для рук и ног','腕踝负重'],
    ['medicine-ball','Medicine ball','Balón medicinal','Медбол','药球',[...WEIGHT_FIELDS,'diameter']],
    ['slam-ball','Slam ball','Balón de golpeo','Слэмбол','砸球',[...WEIGHT_FIELDS,'diameter']],
    ['sandbag','Sandbag','Saco de arena','Сэндбэг','训练沙袋'],
    ['body-bar','Body bar','Barra lastrada','Бодибар','健身加重杆',[...WEIGHT_FIELDS,'length']],
    ['weighted-club','Weighted club','Maza de entrenamiento','Булавы для тренировок','健身训练棒',[...WEIGHT_FIELDS,'length']]
  ] },
  { id:'cardio', label:l('Cardio equipment','Equipos de cardio','Кардиооборудование','有氧器械'), defaults:cardio, types:[
    ['treadmill','Treadmill','Cinta de correr','Беговая дорожка','跑步机',[...SPEED_FIELDS,...INCLINE_FIELDS,'length','width','load-limit']],
    ['exercise-bike','Exercise bike','Bicicleta estática','Велотренажёр','健身车'],
    ['spin-bike','Indoor cycling bike','Bicicleta de ciclo indoor','Сайкл-тренажёр','动感单车'],
    ['air-bike','Air bike','Bicicleta de aire','Эйрбайк','风阻健身车'],
    ['elliptical','Elliptical','Elíptica','Эллиптический тренажёр','椭圆机',[...cardio,...INCLINE_FIELDS]],
    ['rowing-machine','Rowing machine','Máquina de remo','Гребной тренажёр','划船机'],
    ['stepper','Stepper','Stepper','Степпер','踏步机'],
    ['stair-climber','Stair climber','Máquina de escaleras','Лестничный тренажёр','登楼机'],
    ['ski-erg','Ski ergometer','Ergómetro de esquí','Лыжный тренажёр','滑雪测功仪'],
    ['arm-ergometer','Arm ergometer','Ergómetro de brazos','Ручной эргометр','上肢测功仪'],
    ['bicycle','Bicycle','Bicicleta','Велосипед','自行车',['adjustments']],
    ['bike-trainer','Bicycle trainer','Rodillo de entrenamiento','Велостанок','自行车骑行台']
  ] },
  { id:'racks-benches', label:l('Racks and benches','Soportes y bancos','Стойки и скамьи','训练架与卧推凳'), defaults:support, types:[
    ['training-bench','Training bench','Banco de entrenamiento','Тренировочная скамья','训练凳',[...support,...INCLINE_FIELDS]],
    ['bench-press-bench','Bench press bench','Banco de press','Скамья для жима','卧推架',[...support,...INCLINE_FIELDS]],
    ['preacher-bench','Preacher bench','Banco Scott','Скамья Скотта','牧师凳'],
    ['ab-bench','Ab bench','Banco de abdominales','Скамья для пресса','腹肌训练凳',[...support,...INCLINE_FIELDS]],
    ['power-rack','Power rack','Jaula de potencia','Силовая рама','深蹲训练架'],
    ['barbell-stands','Barbell stands','Soportes para barra','Стойки для штанги','杠铃支架'],
    ['smith-machine','Smith machine','Máquina Smith','Машина Смита','史密斯机',[...support,...WEIGHT_FIELDS,...RESISTANCE_FIELDS.filter(id=>id!=='adjustments')]],
    ['lifting-platform','Lifting platform','Plataforma de halterofilia','Помост для тяжёлой атлетики','举重平台'],
    ['landmine','Landmine attachment','Anclaje landmine','Упор для грифа (лендмайн)','地雷架']
  ] },
  { id:'strength-machines', label:l('Strength machines','Máquinas de fuerza','Силовые тренажёры','力量训练器械'), defaults:RESISTANCE_FIELDS, types:[
    ['chest-press','Chest press','Press de pecho','Жим от груди','坐姿推胸机'],
    ['incline-press','Incline press','Press inclinado','Наклонный жим','上斜推胸机'],
    ['pec-deck','Pec deck','Contractora de pecho','Бабочка','夹胸机'],
    ['lat-pulldown','Lat pulldown','Jalón al pecho','Вертикальная тяга','高位下拉机'],
    ['seated-row','Seated row','Remo sentado','Горизонтальная тяга сидя','坐姿划船机'],
    ['lever-row','Lever row','Remo de palancas','Рычажная тяга','杠杆划船机'],
    ['t-bar-row','T-bar row','Remo en barra T','Тяга Т-грифа','T 杆划船机'],
    ['back-extension','Back extension machine','Máquina de extensión lumbar','Тренажёр разгибания спины','背部伸展机'],
    ['hyperextension','Hyperextension bench','Banco de hiperextensión','Скамья для гиперэкстензии','罗马椅',support],
    ['shoulder-press','Shoulder press','Press de hombros','Жим на плечи','肩部推举机'],
    ['lateral-raise','Lateral raise','Elevación lateral','Разведение рук в стороны','侧平举机'],
    ['reverse-fly','Reverse fly','Aperturas inversas','Обратная бабочка','反向飞鸟机'],
    ['leg-press','Leg press','Prensa de piernas','Жим ногами','腿举机'],
    ['hack-squat','Hack squat','Sentadilla hack','Гакк-тренажёр','哈克深蹲机'],
    ['pendulum-squat','Pendulum squat','Sentadilla pendular','Маятниковый присед','摆动式深蹲机'],
    ['leg-extension','Leg extension','Extensión de piernas','Разгибание ног','腿屈伸机'],
    ['leg-curl','Leg curl','Curl femoral','Сгибание ног','腿弯举机'],
    ['hip-adduction','Hip adduction','Aducción de cadera','Сведение ног','髋内收机'],
    ['hip-abduction','Hip abduction','Abducción de cadera','Разведение ног','髋外展机'],
    ['calf-raise','Calf raise','Elevación de gemelos','Подъём на носки','提踵机'],
    ['hip-thrust','Hip thrust','Empuje de cadera','Ягодичный мост','臀推机'],
    ['kickback','Glute kickback','Patada de glúteo','Отведение ноги назад','臀部后踢机'],
    ['belt-squat','Belt squat','Sentadilla con cinturón','Присед с поясом','腰带深蹲机'],
    ['biceps-curl','Biceps curl','Curl de bíceps','Сгибание рук на бицепс','二头弯举机'],
    ['triceps-extension','Triceps extension','Extensión de tríceps','Разгибание рук на трицепс','三头伸展机'],
    ['dip-machine','Dip machine','Máquina de fondos','Тренажёр для отжиманий','双杠下压机'],
    ['ab-crunch','Ab crunch','Máquina de abdominales','Скручивания на пресс','卷腹机'],
    ['torso-rotation','Torso rotation','Rotación de torso','Вращение корпуса','躯干旋转机'],
    ['cable-crossover','Cable crossover','Cruce de poleas','Кроссовер','龙门架'],
    ['cable-station','Cable station','Estación de poleas','Блочная станция','滑轮训练站'],
    ['multi-gym','Multi-gym','Estación multifunción','Многофункциональный тренажёр','综合力量训练器'],
    ['assisted-pullup-dip','Assisted pull-up / dip','Dominadas y fondos asistidos','Гравитрон','辅助引体向上及双杠机']
  ] },
  { id:'bodyweight', label:l('Bodyweight equipment','Equipos de peso corporal','С собственным весом','自重训练器械'), defaults:support, types:[
    ['pullup-bar','Pull-up bar','Barra de dominadas','Турник','引体向上杆'],
    ['parallel-bars','Parallel bars','Barras paralelas','Брусья','双杠'],
    ['parallettes','Parallettes','Paralelas bajas','Паралетсы','低双杠'],
    ['pushup-handles','Push-up handles','Soportes para flexiones','Упоры для отжиманий','俯卧撑支架'],
    ['gym-rings','Gymnastic rings','Anillas de gimnasia','Гимнастические кольца','体操吊环'],
    ['wall-bars','Wall bars','Espaldera','Шведская стенка','肋木架'],
    ['monkey-bars','Monkey bars','Escalera horizontal','Рукоход','水平攀爬架'],
    ['suspension-trainer','Suspension trainer','Entrenador en suspensión','Подвесные петли','悬挂训练带'],
    ['climbing-rope','Climbing rope','Cuerda de trepa','Канат для лазания','攀爬绳',['length','diameter','load-limit']],
    ['power-tower','Power tower','Torre de entrenamiento','Турник-брусья (стойка)','多功能单杠架']
  ] },
  { id:'elastic', label:l('Bands and expanders','Bandas y expansores','Резинки и эспандеры','弹力带与拉力器'), defaults:[...RESISTANCE_FIELDS,'length','width'], types:[
    ['tube-band','Resistance tube','Tubo de resistencia','Трубчатый эспандер','弹力管'],
    ['loop-band','Loop band','Banda cerrada','Петлевая резинка','环形弹力带'],
    ['mini-loop','Mini loop band','Minibanda','Мини-резинка','迷你弹力圈'],
    ['flat-band','Flat resistance band','Banda plana','Ленточный эспандер','扁平弹力带'],
    ['spring-expander','Spring expander','Expansor de muelles','Пружинный эспандер','弹簧拉力器'],
    ['hand-gripper','Hand gripper','Ejercitador de agarre','Кистевой эспандер','握力器']
  ] },
  { id:'functional', label:l('Functional training','Entrenamiento funcional','Функциональное оборудование','功能训练器械'), defaults:dimensions, types:[
    ['jump-rope','Jump rope','Comba','Скакалка','跳绳',['length',...WEIGHT_FIELDS]],
    ['battle-ropes','Battle ropes','Cuerdas de batalla','Тренировочные канаты','战绳',['length','diameter',...WEIGHT_FIELDS]],
    ['plyo-box','Plyometric box','Cajón pliométrico','Плиобокс','跳箱',support],
    ['step-platform','Step platform','Plataforma de step','Степ-платформа','踏板',support],
    ['ab-wheel','Ab wheel','Rueda abdominal','Ролик для пресса','健腹轮',['diameter','load-limit']],
    ['agility-ladder','Agility ladder','Escalera de agilidad','Координационная лестница','敏捷梯',['length','width']],
    ['cones','Training cones','Conos de entrenamiento','Тренировочные конусы','训练标志桶'],
    ['sled','Training sled','Trineo de entrenamiento','Тренировочные сани','训练雪橇',[...WEIGHT_FIELDS,'load-limit']],
    ['sliders','Exercise sliders','Discos deslizantes','Диски для скольжения','健身滑盘',['diameter']],
    ['punching-bag','Punching bag','Saco de boxeo','Боксёрский мешок','拳击沙袋',[...WEIGHT_FIELDS,'length','diameter']],
    ['speed-bag','Speed bag','Pera de velocidad','Скоростная боксёрская груша','速度球'],
    ['focus-mitts','Focus mitts','Manoplas de boxeo','Боксёрские лапы','拳击手靶',[]]
  ] },
  { id:'balance', label:l('Balance equipment','Equipos de equilibrio','Оборудование для баланса','平衡训练器械'), defaults:['diameter','load-limit'], types:[
    ['stability-ball','Stability ball','Balón de estabilidad','Фитбол','健身球'],
    ['balance-half-ball','Balance half ball','Semiesfera de equilibrio','Балансировочная полусфера','半圆平衡球'],
    ['balance-board','Balance board','Tabla de equilibrio','Балансировочная доска','平衡板',[...dimensions,'load-limit']],
    ['balance-cushion','Balance cushion','Cojín de equilibrio','Балансировочная подушка','平衡垫'],
    ['balance-disc','Balance disc','Disco de equilibrio','Балансировочный диск','平衡盘'],
    ['slackline','Slackline','Cinta de equilibrio','Слэклайн','走扁带',['length','width','load-limit']]
  ] },
  { id:'mobility', label:l('Yoga, Pilates and stretching','Yoga, pilates y estiramientos','Йога, пилатес и растяжка','瑜伽、普拉提与拉伸'), defaults:dimensions, types:[
    ['mat','Exercise mat','Esterilla','Коврик','训练垫'],
    ['yoga-block','Yoga block','Bloque de yoga','Блок для йоги','瑜伽砖'],
    ['yoga-strap','Stretching strap','Correa de estiramiento','Ремень для растяжки','拉伸带',['length','width']],
    ['gym-stick','Gymnastics stick','Pica de gimnasia','Гимнастическая палка','体操棒',['length','diameter']],
    ['pilates-ring','Pilates ring','Aro de pilates','Кольцо для пилатеса','普拉提圈',['diameter',...RESISTANCE_FIELDS]],
    ['reformer','Pilates reformer','Reformer de pilates','Пилатес-реформер','普拉提核心床',[...support,...RESISTANCE_FIELDS.filter(id=>id!=='adjustments')]],
    ['bolster','Yoga bolster','Cojín cilíndrico','Болстер','瑜伽抱枕'],
    ['yoga-wheel','Yoga wheel','Rueda de yoga','Колесо для йоги','瑜伽轮',['diameter','width','load-limit']],
    ['stretch-machine','Stretching machine','Máquina de estiramiento','Тренажёр для растяжки','拉伸机',support]
  ] },
  { id:'recovery', label:l('Recovery equipment','Equipos de recuperación','Оборудование для восстановления','恢复器械'), defaults:['length','diameter'], types:[
    ['foam-roller','Foam roller','Rodillo de masaje','Массажный ролик','泡沫轴'],
    ['massage-ball','Massage ball','Pelota de masaje','Массажный мяч','按摩球',['diameter']],
    ['double-massage-ball','Double massage ball','Pelota doble de masaje','Двойной массажный мяч','双头按摩球'],
    ['massage-gun','Massage gun','Pistola de masaje','Массажный пистолет','筋膜枪',['adjustments']],
    ['massage-stick','Massage stick','Barra de masaje','Массажная палка','按摩棒']
  ] },
  { id:'accessories', label:l('Accessories','Accesorios','Вспомогательное оборудование','辅助配件'), defaults:[], types:[
    ['cable-handle','Cable handle','Agarre para polea','Рукоять для блока','拉力器手柄',['width','load-limit']],
    ['rope-attachment','Cable rope attachment','Cuerda para polea','Канатная рукоять','绳索手柄',['length','load-limit']],
    ['cable-cuff','Cable cuff','Tobillera para polea','Манжета для блока','拉力器踝带'],
    ['dip-belt','Dip belt','Cinturón de lastre','Пояс для отягощений','负重腰带',['load-limit']],
    ['lifting-belt','Lifting belt','Cinturón de levantamiento','Атлетический пояс','举重腰带'],
    ['lifting-straps','Lifting straps','Correas de agarre','Кистевые лямки','助力带'],
    ['wrist-wraps','Wrist wraps','Muñequeras','Кистевые бинты','护腕'],
    ['knee-sleeves','Knee sleeves','Rodilleras','Наколенники','护膝'],
    ['elbow-sleeves','Elbow sleeves','Coderas','Налокотники','护肘'],
    ['training-gloves','Training gloves','Guantes de entrenamiento','Тренировочные перчатки','训练手套']
  ] }
];

export const BUILTIN_EQUIPMENT_CATALOG: Catalog = {
  categories:groups.map(({id,label})=>({id,label})),
  types:groups.flatMap(group=>group.types.map(([id,en,es,ru,zh,fieldIds]):EquipmentType=>({
    id,categoryId:group.id,label:l(en,es,ru,zh),fieldIds:[...((group.id==='cardio'||(group.id==='strength-machines'&&id!=='hyperextension')||
      ['smith-machine','reformer','stretch-machine','massage-gun'].includes(id))?IDENTIFICATION_FIELD_IDS:[]),...(fieldIds??group.defaults)]
  }))),
  fields:EQUIPMENT_FIELDS,
  globalFieldIds:GLOBAL_FIELD_IDS,
  units:EQUIPMENT_UNITS
};

/** Suggestions are catalog data, not automatically created locations. */
export const LOCATION_CATEGORIES: readonly EquipmentCategory[] = [
  { id:'home', label:l('Home','Casa','Дом','家中') },
  { id:'gym', label:l('Gym','Gimnasio','Тренажёрный зал','健身房') },
  { id:'outdoors', label:l('Outdoors','Al aire libre','На улице','户外') },
  { id:'sport-facility', label:l('Sports facility','Instalación deportiva','Спортивный объект','体育场馆') },
  { id:'other', label:l('Other','Otro','Другое','其他') }
];
export const BUILTIN_LOCATION_FIELD_IDS = LOCATION_FIELD_IDS;

export const AVAILABILITY_OPTIONS = [
  { id:'stationary', label:l('Stationary','Fijo','Стационарное','固定式') },
  { id:'portable', label:l('Portable','Portátil','Переносное','便携式') },
  { id:'public', label:l('Public access','Acceso público','Общедоступное','公共使用') },
  { id:'conditional', label:l('Conditional access','Acceso condicionado','Условно доступное','有条件使用') }
] as const;
