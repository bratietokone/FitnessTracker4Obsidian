import { label, type UnitDefinition } from './model';

export const EQUIPMENT_UNITS: readonly UnitDefinition[] = [
  { id: 'kg', dimension: 'mass', label: label('kg','kg','кг','千克') },
  { id: 'g', dimension: 'mass', label: label('g','g','г','克') },
  { id: 'lb', dimension: 'mass', label: label('lb','lb','фунт','磅') },
  { id: 'mm', dimension: 'length', label: label('mm','mm','мм','毫米') },
  { id: 'cm', dimension: 'length', label: label('cm','cm','см','厘米') },
  { id: 'm', dimension: 'length', label: label('m','m','м','米') },
  { id: 'in', dimension: 'length', label: label('in','in','дюйм','英寸') },
  { id: 'ft', dimension: 'length', label: label('ft','ft','фут','英尺') },
  { id: 'km-h', dimension: 'speed', label: label('km/h','km/h','км/ч','千米/小时') },
  { id: 'm-s', dimension: 'speed', label: label('m/s','m/s','м/с','米/秒') },
  { id: 'mph', dimension: 'speed', label: label('mph','mph','миль/ч','英里/小时') },
  { id: 'n', dimension: 'force', label: label('N','N','Н','牛顿') },
  { id: 'kgf', dimension: 'force', label: label('kgf','kgf','кгс','千克力') },
  { id: 'lbf', dimension: 'force', label: label('lbf','lbf','фунт-сила','磅力') },
  { id: 'deg', dimension: 'angle', label: label('°','°','°','°') },
  { id: 'percent-grade', dimension: 'grade', label: '%' },
  { id: 'w', dimension: 'power', label: label('W','W','Вт','瓦') },
  { id: 's', dimension: 'time', label: label('s','s','с','秒') },
  { id: 'min', dimension: 'time', label: label('min','min','мин','分钟') },
  { id: 'h', dimension: 'time', label: label('h','h','ч','小时') },
  { id: 'piece', dimension: 'count', label: label('pc','ud.','шт.','件') },
  { id: 'level', dimension: 'resistance', label: label('level','nivel','уровень','档') }
];
