import type { UiLocale } from './index';
import { label, type LocalizedLabel } from '../domain/equipment/model';

const messages={
  search:label('Search equipment','Buscar equipamiento','Поиск оборудования','搜索设备'),
  allCategories:label('All categories','Todas las categorías','Все категории','所有类别'),
  noMatches:label('No matching equipment.','No hay equipamiento que coincida.','Нет подходящего оборудования.','没有匹配的设备。'),
  remove:label('Delete','Eliminar','Удалить','删除'),
  confirmDelete:label('Delete this item? This does not delete related equipment.','¿Eliminar este equipo? No se eliminarán los equipos relacionados.','Удалить оборудование? Связанное оборудование останется.','删除此设备？关联设备不会被删除。'),
  usedBy:label('Remove links from these items before deleting:','Elimina los vínculos de estos equipos antes de eliminarlo:','Перед удалением убери связи из следующего оборудования:','删除前请移除以下设备中的关联：'),
  deleted:label('Equipment deleted.','Equipamiento eliminado.','Оборудование удалено.','设备已删除。'),
  advanced:label('Additional characteristics and links','Características y vínculos adicionales','Дополнительные характеристики и связи','附加参数与关联'),
  individual:label('Individual characteristics','Características individuales','Индивидуальные характеристики','单独参数'),
  individualHelp:label('Add characteristics only to this item.','Añade características solo a este equipo.','Добавь характеристики только этому экземпляру.','仅为此设备添加参数。'),
  capabilities:label('Additional equipment types','Tipos adicionales de equipamiento','Дополнительные типы оборудования','附加设备类型'),
  capabilityHelp:label('Functions of the same item, not extra equipment.','Funciones del mismo equipo, no equipos adicionales.','Возможности этого же оборудования, без создания новых экземпляров.','同一设备的其他功能，不代表额外设备。'),
  resources:label('Shared equipment','Equipamiento compartido','Общие ресурсы','共享设备'),
  resourceHelp:label('Link existing items used together, such as weight plates.','Vincula equipos existentes utilizados juntos, como discos de peso.','Свяжи существующее оборудование, например общий набор блинов.','关联共同使用的现有设备，例如杠铃片。'),
  locations:label('Training locations','Lugares de entrenamiento','Места тренировок','训练地点'),
  noLocations:label('No training locations available yet.','Todavía no hay lugares de entrenamiento.','Места тренировок пока не добавлены.','尚无训练地点。'),
  availability:label('Availability','Disponibilidad','Доступность','可用性'),
  stationary:label('Stationary','Fijo','Стационарное','固定'),
  portable:label('Portable','Portátil','Переносное','便携'),
  public:label('Public access','Acceso público','Общедоступное','公共使用'),
  conditional:label('Conditional access','Acceso condicionado','Доступ по условиям','有条件使用'),
  clearValues:label('Clear the affected characteristic values first:','Borra primero los valores de las características afectadas:','Сначала очисти значения затронутых характеристик:','请先清除受影响的参数值：'),
  dependentFields:label('Remove dependent characteristics first. Required controllers:','Elimina primero las características dependientes. Controles necesarios:','Сначала убери зависимые характеристики. Необходимые управляющие поля:','请先移除依赖参数。必需的控制参数：'),
  incompatible:label('This change is incompatible with the current inventory.','Este cambio no es compatible con el inventario actual.','Изменение несовместимо с текущим оборудованием.','此更改与当前设备清单不兼容。'),
  reviewLegacy:label('Review equipment from profile','Revisar equipamiento del perfil','Перенос из профиля','核对个人资料中的设备'),
  reviewHelp:label('Review the original text. Add missing items manually; existing equipment and the profile text are preserved. Nothing is written until you confirm.','Revisa el texto original. Añade manualmente los equipos que faltan; se conservan el equipamiento existente y el texto del perfil. No se guarda nada hasta confirmar.','Сверь исходный текст. Добавь недостающее оборудование вручную. Существующее оборудование и текст профиля сохранятся. Запись произойдёт только после подтверждения.','核对原始文本，手动添加缺少的设备。现有设备和个人资料文本将保留，确认前不会写入。'),
  noLegacy:label('There is no new equipment text to review.','No hay texto nuevo de equipamiento que revisar.','Нет нового текста об оборудовании для переноса.','没有新的设备文本需要核对。'),
  existing:label('Already in inventory','Ya en el inventario','Уже в списке','已在清单中'),
  pending:label('To be added','Pendiente de añadir','Будет добавлено','待添加'),
  pendingSaved:label('Added to review draft.','Añadido al borrador de revisión.','Добавлено в черновик переноса.','已添加到核对草稿。'),
  reviewConfirm:label('Confirm review','Confirmar revisión','Подтвердить перенос','确认核对'),
  reviewNone:label('No new items will be added. Confirm only if the original text has been reviewed.','No se añadirán equipos nuevos. Confirma solo si has revisado el texto original.','Новые экземпляры не будут добавлены. Подтверди, только если исходный текст уже проверен.','不会添加新设备。仅在已核对原始文本后确认。'),
  reviewSaved:label('Equipment review saved. The original profile remains unchanged.','Revisión guardada. El perfil original no cambia.','Перенос подтверждён. Исходный профиль не изменён.','设备核对已保存，原始个人资料保持不变。'),
  reviewFailed:label('Could not confirm the review. Cancel and reopen to check the latest profile and inventory.','No se pudo confirmar la revisión. Cancela y vuelve a abrir para comprobar el perfil y el inventario actuales.','Не удалось подтвердить перенос. Отмени и открой заново, чтобы сверить актуальные данные.','无法确认核对。请取消并重新打开以核对最新资料和清单。')
} satisfies Record<string,LocalizedLabel>;
export type InventoryText=Record<keyof typeof messages,string>;
export function inventoryText(locale:UiLocale):InventoryText {
  return Object.fromEntries(Object.entries(messages).map(([key,value])=>[key,value[locale]])) as InventoryText;
}
