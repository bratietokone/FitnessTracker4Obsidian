import { label as l, type FieldDefinition, type OptionDefinition } from './model';

const mass = ['kg','g','lb'];
const length = ['mm','cm','m','in','ft'];
const resistance = ['kg','lb','n','kgf','lbf','level'];
const speed = ['km-h','m-s','mph'];
const incline = ['deg','percent-grade'];
const option = (id: string, en: string, es: string, ru: string, zh: string): OptionDefinition =>
  ({ id, label: l(en,es,ru,zh) });
const when = (fieldId: string, equals: string) => [{fieldId,equals}];

export const GLOBAL_FIELD_IDS = ['quantity','brand','model','notes'] as const;
export const WEIGHT_FIELDS = ['weight-mode','unit-weight','weight-stock','weight-range','weight-steps','weight-list'] as const;
export const RESISTANCE_FIELDS = ['resistance-mechanism','resistance-mode','resistance-value','resistance-stock','resistance-range','resistance-steps','resistance-list','limb-use','adjustments'] as const;
export const SPEED_FIELDS = ['speed-mode','speed-range','speed-steps','speed-list'] as const;
export const INCLINE_FIELDS = ['incline-mode','incline-range','incline-steps','incline-list'] as const;
export const LOCATION_FIELD_IDS = ['space-length','space-width','ceiling-height','noise-limit','jumping-allowed','time-limit','weather','notes'] as const;
const valueModes = [
  option('continuous','Continuous range','Rango continuo','Непрерывный диапазон','连续范围'),
  option('stepped','Range with step','Rango con incremento','Диапазон с шагом','等步长范围'),
  option('list','Discrete values','Valores discretos','Фиксированные значения','离散数值')
];

export const EQUIPMENT_FIELDS: readonly FieldDefinition[] = [
  { id:'quantity', kind:'integer', minimum:1, unitIds:['piece'], label:l('Quantity','Cantidad','Количество','数量'),
    description:l('Number of individual units; leave blank if unknown.','Número de unidades individuales; deja vacío si no lo sabes.','Количество отдельных единиц. Оставь пустым, если неизвестно.','单件数量；未知时留空。') },
  { id:'brand', kind:'text', label:l('Brand','Marca','Бренд','品牌') },
  { id:'model', kind:'text', label:l('Model','Modelo','Модель','型号') },
  { id:'notes', kind:'multiline', label:l('Notes','Notas','Примечания','备注') },
  { id:'weight-mode', kind:'select', label:l('Weight configuration','Configuración de peso','Конфигурация веса','重量配置'), options:[
    option('fixed','Fixed weight','Peso fijo','Фиксированный вес','固定重量'),
    option('set','Fixed-weight set','Juego de pesos fijos','Набор фиксированных весов','固定重量套装'),
    ...valueModes
  ] },
  { id:'unit-weight', kind:'number', minimum:0, unitIds:mass, visibleWhen:when('weight-mode','fixed'),
    label:l('Weight per unit','Peso por unidad','Вес одной единицы','单件重量') },
  { id:'weight-stock', kind:'value-quantity', minimum:0, unitIds:mass, visibleWhen:when('weight-mode','set'),
    label:l('Weight and quantity per weight','Peso y cantidad por peso','Вес одной единицы и количество','单件重量与对应数量') },
  { id:'weight-range', kind:'range', minimum:0, unitIds:mass, visibleWhen:when('weight-mode','continuous'),
    label:l('Weight range per unit','Rango de peso por unidad','Диапазон веса одной единицы','单件重量范围') },
  { id:'weight-steps', kind:'range-step', minimum:0, unitIds:mass, visibleWhen:when('weight-mode','stepped'),
    label:l('Weight range and step per unit','Rango e incremento por unidad','Диапазон и шаг веса одной единицы','单件重量范围与步长') },
  { id:'weight-list', kind:'number-list', minimum:0, unitIds:mass, visibleWhen:when('weight-mode','list'),
    label:l('Available weights per unit','Pesos disponibles por unidad','Доступные веса одной единицы','单件可用重量') },
  { id:'resistance-mechanism', kind:'select', label:l('Resistance mechanism','Mecanismo de resistencia','Механизм сопротивления','阻力机制'), options:[
    option('selectorized','Weight stack','Bloque de pesas','Весовой стек','配重块'),
    option('plate-loaded','Plate loaded','Carga con discos','Нагрузка дисками','杠铃片加载'),
    option('elastic','Elastic','Elástico','Эластичный','弹性阻力'),
    option('hydraulic','Hydraulic','Hidráulico','Гидравлический','液压'),
    option('pneumatic','Pneumatic','Neumático','Пневматический','气压'),
    option('bodyweight','Body weight','Peso corporal','Собственный вес','自身体重'),
    option('magnetic','Magnetic','Magnético','Магнитный','磁阻'),
    option('air','Air','Aire','Воздушный','风阻'),
    option('water','Water','Agua','Водяной','水阻'),
    option('friction','Friction','Fricción','Фрикционный','摩擦阻力'),
    option('other','Other','Otro','Другой','其他')
  ] },
  { id:'resistance-mode', kind:'select', label:l('Resistance settings','Ajustes de resistencia','Настройки сопротивления','阻力设置'), options:[
    option('fixed','Fixed resistance','Resistencia fija','Фиксированное сопротивление','固定阻力'),
    option('set','Fixed-resistance set','Juego de resistencias fijas','Набор фиксированных сопротивлений','固定阻力套装'),
    ...valueModes
  ] },
  { id:'resistance-value', kind:'number', minimum:0, unitIds:resistance, visibleWhen:when('resistance-mode','fixed'),label:l('Resistance per unit','Resistencia por unidad','Сопротивление одной единицы','单件阻力') },
  { id:'resistance-stock', kind:'value-quantity', minimum:0, unitIds:resistance, visibleWhen:when('resistance-mode','set'),label:l('Resistance and quantity per value','Resistencia y cantidad por valor','Сопротивление и количество единиц','阻力值与对应数量') },
  { id:'resistance-range', kind:'range', minimum:0, unitIds:resistance, visibleWhen:when('resistance-mode','continuous'),label:l('Resistance range','Rango de resistencia','Диапазон сопротивления','阻力范围') },
  { id:'resistance-steps', kind:'range-step', minimum:0, unitIds:resistance, visibleWhen:when('resistance-mode','stepped'),label:l('Resistance range and step','Rango e incremento de resistencia','Диапазон и шаг сопротивления','阻力范围与步长') },
  { id:'resistance-list', kind:'number-list', minimum:0, unitIds:resistance, visibleWhen:when('resistance-mode','list'),label:l('Available resistance values','Valores de resistencia disponibles','Доступные значения сопротивления','可用阻力值') },
  { id:'limb-use', kind:'multi-select', label:l('Supported limb use','Uso de extremidades','Работа конечностей','肢体使用方式'), options:[
    option('unilateral','One at a time','Una a la vez','По одной','单侧'),
    option('bilateral','Both together','Ambas a la vez','Одновременно две','双侧'),
    option('independent','Independent movement','Movimiento independiente','Независимое движение','独立运动')
  ] },
  { id:'adjustments', kind:'multiline', label:l('Equipment adjustments','Ajustes del equipo','Регулировки оборудования','器械调节') },
  { id:'speed-mode', kind:'select', label:l('Speed settings','Ajustes de velocidad','Настройки скорости','速度设置'), options:valueModes },
  { id:'speed-range', kind:'range', minimum:0, unitIds:speed, visibleWhen:when('speed-mode','continuous'),label:l('Speed range','Rango de velocidad','Диапазон скорости','速度范围') },
  { id:'speed-steps', kind:'range-step', minimum:0, unitIds:speed, visibleWhen:when('speed-mode','stepped'),label:l('Speed range and step','Rango e incremento de velocidad','Диапазон и шаг скорости','速度范围与步长') },
  { id:'speed-list', kind:'number-list', minimum:0, unitIds:speed, visibleWhen:when('speed-mode','list'),label:l('Available speeds','Velocidades disponibles','Доступные скорости','可用速度') },
  { id:'incline-mode', kind:'select', label:l('Incline settings','Ajustes de inclinación','Настройки наклона','坡度设置'), options:valueModes },
  { id:'incline-range', kind:'range', unitIds:incline, visibleWhen:when('incline-mode','continuous'),label:l('Incline range','Rango de inclinación','Диапазон наклона','坡度范围') },
  { id:'incline-steps', kind:'range-step', unitIds:incline, visibleWhen:when('incline-mode','stepped'),label:l('Incline range and step','Rango e incremento de inclinación','Диапазон и шаг наклона','坡度范围与步长') },
  { id:'incline-list', kind:'number-list', unitIds:incline, visibleWhen:when('incline-mode','list'),label:l('Available inclines','Inclinaciones disponibles','Доступные наклоны','可用坡度') },
  { id:'power', kind:'range', minimum:0, unitIds:['w'], label:l('Power range','Rango de potencia','Диапазон мощности','功率范围') },
  { id:'length', kind:'number', minimum:0, unitIds:length, label:l('Length','Longitud','Длина','长度') },
  { id:'width', kind:'number', minimum:0, unitIds:length, label:l('Width','Anchura','Ширина','宽度') },
  { id:'height', kind:'number', minimum:0, unitIds:length, label:l('Height','Altura','Высота','高度') },
  { id:'diameter', kind:'number', minimum:0, unitIds:length, label:l('Diameter','Diámetro','Диаметр','直径') },
  { id:'load-limit', kind:'number', minimum:0, unitIds:mass, label:l('Maximum supported load','Carga máxima admitida','Максимальная допустимая нагрузка','最大承重') },
  { id:'space-length', kind:'number', minimum:0, unitIds:length, label:l('Available space length','Longitud del espacio disponible','Длина свободного пространства','可用空间长度') },
  { id:'space-width', kind:'number', minimum:0, unitIds:length, label:l('Available space width','Anchura del espacio disponible','Ширина свободного пространства','可用空间宽度') },
  { id:'ceiling-height', kind:'number', minimum:0, unitIds:length, label:l('Ceiling height','Altura del techo','Высота потолка','天花板高度') },
  { id:'noise-limit', kind:'multiline', label:l('Noise restrictions','Restricciones de ruido','Ограничения по шуму','噪音限制') },
  { id:'jumping-allowed', kind:'boolean', label:l('Jumping allowed','Se permiten saltos','Прыжки допустимы','允许跳跃') },
  { id:'time-limit', kind:'number', minimum:0, unitIds:['min','h'], label:l('Time available per session','Tiempo disponible por sesión','Доступное время на тренировку','每次训练可用时间') },
  { id:'weather', kind:'multiline', label:l('Weather conditions','Condiciones meteorológicas','Погодные условия','天气条件') }
];
