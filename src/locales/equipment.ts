import type { UiLocale } from './index';
import { label, type LocalizedLabel } from '../domain/equipment/model';

const messages={
  title:label('Equipment','Equipamiento','Оборудование','训练设备'),
  empty:label('No equipment added yet.','Todavía no has añadido equipamiento.','Оборудование пока не добавлено.','尚未添加训练设备。'),
  add:label('Add equipment','Añadir equipamiento','Добавить оборудование','添加设备'),
  edit:label('Edit equipment','Editar equipamiento','Редактировать оборудование','编辑设备'),
  category:label('Category','Categoría','Категория','类别'),
  type:label('Equipment type','Tipo de equipamiento','Тип оборудования','设备类型'),
  name:label('Name','Nombre','Название','名称'),
  nameDesc:label('A name that identifies your specific item.','Nombre que identifica tu equipo concreto.','Название конкретного оборудования.','用于识别具体设备的名称。'),
  choose:label('Choose…','Elegir…','Выбрать…','选择…'),
  next:label('Continue','Continuar','Продолжить','继续'),
  characteristics:label('Characteristics','Características','Характеристики','设备参数'),
  optional:label('All characteristics are optional. Leave unknown values blank.','Todas las características son opcionales. Deja en blanco los valores desconocidos.','Все характеристики необязательны. Неизвестные значения оставь пустыми.','所有参数均为可选，未知值请留空。'),
  none:label('Not specified','Sin especificar','Не указано','未指定'),
  yes:label('Yes','Sí','Да','是'),
  no:label('No','No','Нет','否'),
  unit:label('Unit','Unidad','Единица измерения','单位'),
  unitShort:label('Unit','Unidad','Ед.','单位'),
  unitHint:label('Changing the unit does not convert the entered numbers.','Cambiar la unidad no convierte los números introducidos.','При смене единицы введённые значения не пересчитываются.','更改单位不会换算已输入的数值。'),
  min:label('Minimum','Mínimo','Минимум','最小值'),
  max:label('Maximum','Máximo','Максимум','最大值'),
  step:label('Step','Incremento','Шаг','步长'),
  value:label('Value','Valor','Значение','数值'),
  quantity:label('Quantity','Cantidad','Количество','数量'),
  addValue:label('Add value','Añadir valor','Добавить значение','添加数值'),
  removeValue:label('Remove value','Eliminar valor','Удалить значение','移除数值'),
  clear:label('Clear','Borrar','Очистить','清空'),
  hidden:label('Values from other configurations are retained.','Se conservan los valores de otras configuraciones.','Значения других конфигураций сохраняются.','其他配置中的数值将保留。'),
  hiddenInvalid:label('This field is hidden by the current configuration; correct or clear it.','Este campo está oculto por la configuración actual; corrígelo o bórralo.','Поле скрыто текущей конфигурацией. Исправь или очисти его.','此字段被当前配置隐藏，请修正或清空。'),
  invalidNumber:label('Enter a valid number.','Introduce un número válido.','Укажи корректное число.','请输入有效数字。'),
  incomplete:label('Complete the entered values or clear them.','Completa los valores introducidos o bórralos.','Заполни введённые значения или очисти их.','请补全已输入的数值或清空。'),
  invalidUnit:label('Choose a unit.','Elige una unidad.','Выбери единицу измерения.','请选择单位。'),
  invalidValue:label('Check the values, limits and duplicates.','Comprueba valores, límites y duplicados.','Проверь значения, допустимый диапазон и повторы.','请检查数值、范围及重复项。'),
  stockMismatch:label('Quantity must match the total of the active set rows.','La cantidad debe coincidir con la suma del juego activo.','Количество должно совпадать с суммой по строкам активного набора.','数量必须与当前套装各行数量之和一致。'),
  save:label('Save','Guardar','Сохранить','保存'),
  cancel:label('Cancel','Cancelar','Отмена','取消'),
  loading:label('Loading equipment…','Cargando equipamiento…','Загрузка оборудования…','正在加载设备…'),
  saving:label('Saving…','Guardando…','Сохранение…','正在保存…'),
  saved:label('Equipment saved.','Equipamiento guardado.','Оборудование сохранено.','设备已保存。'),
  failed:label('Could not load or save equipment. Check storage and reopen before retrying.','No se pudo cargar o guardar el equipamiento. Comprueba el almacenamiento y vuelve a abrirlo.','Не удалось загрузить или сохранить оборудование. Проверь хранилище и открой раздел заново.','无法加载或保存设备。请检查存储并重新打开后重试。'),
  retry:label('Reload','Recargar','Перезагрузить','重新加载'),
  unsaved:label('Unsaved changes','Cambios sin guardar','Есть несохранённые изменения','有未保存的更改'),
  invalidName:label('Enter a name.','Introduce un nombre.','Укажи название.','请输入名称。'),
  checkFields:label('Check the highlighted fields.','Revisa los campos resaltados.','Проверь отмеченные поля.','请检查标记的字段。')
} satisfies Record<string,LocalizedLabel>;
export type EquipmentText=Record<keyof typeof messages,string>;
export function equipmentText(locale:UiLocale):EquipmentText {
  return Object.fromEntries(Object.entries(messages).map(([key,value])=>[key,value[locale]])) as EquipmentText;
}
