import { ItemView, MarkdownRenderer, Modal, Notice, setIcon, TFile, WorkspaceLeaf } from 'obsidian';
import type FitnessTrackerPlugin from '../main';
import type { TrainingProgram, Workout, Block, Prescription, WorkoutStatus, SessionResult } from '../domain/types';
import { describePrescription } from '../domain/validation';
import { identifier, localDateKey } from '../domain/types';
import { calendarOrdinal, cycleDayIndex } from '../domain/schedule';
import { FitnessRepository } from '../domain/repository';
import { createSessionResult, withSessionOutcome } from '../domain/session';
import { loadProgramMarkdown } from '../domain/markdown';
import { validateProgram } from '../domain/validation';
import { MAX_IMPORT_BYTES, exportAiPackage, exportAiContext, importAiPreview, type ImportedPreview } from '../ai-exchange/ai';
import { type UiLocale, resolveLocale } from '../locales';
import { getLanguage } from 'obsidian';

export const FITNESS_VIEW_TYPE = 'fitness-tracker-view';
type Tab = 'training' | 'programs' | 'progress' | 'ai' | 'profile';
const LANG: Record<UiLocale, Record<string, string>> = {
en: {
 invalidStorage:"One or more storage folders are invalid. Correct them in the plugin settings, then reopen this view.",
 training:'Training',programs:'Programs',progress:'Progress',ai:'Work with AI',profile:'My AI context',settings:'Settings',
 day:'Training day',plan:'Plan',done:'All done',deviation:'Not as planned',partial:'Partially completed',skipped:'Skipped',modified:'Modified',
 reason:'Reason (optional)',comment:'Comment (optional)',save:'Save result',status:'Result',previous:'Existing result',optional:"Additional workout",required:"Main workout",
 optionalHint:'Optional blocks do not affect completion of the required plan.',requiredHint:'Required part of the plan.',
 exerciseHint:'Select an exercise name to open its instructions.',storageHint:'Results are stored as Markdown in your selected folder. Changing the plan will not alter past records.',
 choose:'Select a program',newProgram:'New program',example:'Create sample program',edit:'Edit program',addDay:'Add day',addBlock:'Add block',addExercise:'Add exercise',
 remove:'Remove',name:'Name',description:'Description',sets:'Sets',reps:'Repetitions',duration:'Minutes',cancel:'Cancel',confirm:'Confirm',active:'Active',
 history:'Workout journal',empty:'No results yet',open:'Open note',totals:'Completed / changed / skipped',chooseDay:'Choose a workout',recovery:'Recovery day',
 aiCreate:'Create new program',aiUpdate:'Update existing program',exportAi:'Prepare AI package',importAi:'Import AI response',prompt:'Request for AI (editable)',
 language:'Language of AI material and response',includeProfile:'Include my context',includeHealth:'Include health information once',importText:'Paste AI Markdown here',
 review:'Review program',apply:'Import program',replace:'Apply as new version',newCopy:'Import as a separate program',file:'Source Markdown file',
 goal:'Goal',experience:'Experience',equipment:'Equipment',schedule:'Schedule and available time',preferences:'Preferences and avoided exercises',health:'Health details I wish to disclose',
 exportContext:'Export context Markdown',saved:'Saved',invalid:'Invalid program',programTitle:'Program title',dayTitle:'Day title',blockTitle:'Block title',
 noPrograms:'No programs yet. Create a sample program or add one manually.',programSaved:'Program saved',resultSaved:'Result saved',
  deleteConfirmTitle:"Delete program",
 deleteConfirm:"Delete “{title}”? The Markdown program file will be moved to the Obsidian trash. Previous workout results will remain.",
 activeDeleteHint:"Select another active program before deleting this one.",
 editExercise:"Edit note",
 exerciseMissing:"No instructions yet. You can add a description and images by editing the note.",
 newRecord:"Record another workout",
 cancelNewRecord:"Cancel another workout",
 newRecordHint:"The next saved result will be a separate record, leaving earlier sessions unchanged.",
 sameDayTitle:"Existing workout result",
 sameDayQuestion:"You already saved this workout today. How should this result be stored?",
 sameDayUpdate:"Update latest",
 sameDayCreate:"Create separate",
 reasonSelect:"Select a reason (optional)",
 reasonOther:"Other — add your own",
 reasonCustom:"Your reason",
 reasonWillSave:"Custom reasons are saved for reuse after recording the workout.",
 reasonTime:"Not enough time",
 reasonFatigue:"Tired / low energy",
 reasonUnwell:"Feeling unwell",
 reasonPain:"Pain / discomfort",
 reasonEquipment:"Equipment unavailable",
 reasonChanged:"Changed due to circumstances",
   resultDone:"Completed",
  programDays:"Workout days",
  profileGoalHint:"e.g. strength, endurance or better fitness",
  profileExperienceHint:"e.g. beginner or intermediate, years of experience",
  profileEquipmentHint:"e.g. dumbbells, pull-up bar, bands or treadmill",
  profileScheduleHint:"e.g. shifts and 20–30 minutes per day",
  profilePreferencesHint:"Exercises you enjoy, avoid or cannot perform",
  profileHealthHint:"Only what you are comfortable sharing; optional",
    cycleStart:"Cycle day 1",
  cycleHelp:"The cycle uses every day listed in the program, including recovery days. Change this date to align with your schedule.",
  cycleFuture:"The cycle starts on a future date; showing day 1 for preview.",
  cycleConfigure:"Edit cycle start",
  reset:'New attempt',main:"Main workout",editJson:'Advanced Markdown',measured:'Measurements (optional)',notes:'Notes'
},
ru: {
 invalidStorage:"Одна или несколько папок хранения недопустимы. Исправь их в настройках плагина и открой этот раздел снова.",
 training:'Тренировки',programs:'Программы',progress:'Прогресс',ai:'Работа с ИИ',profile:'Мои данные для ИИ',settings:'Настройки',
 day:'День тренировки',plan:'План',done:'Всё выполнено',deviation:'Не по плану',partial:'Частично выполнено',skipped:'Пропущено',modified:'Изменил план',
 reason:'Причина (необязательно)',comment:'Комментарий (необязательно)',save:'Сохранить результат',status:'Результат',previous:'Результат уже сохранён',optional:"Дополнительная тренировка",required:"Основная тренировка",
 optionalHint:'Дополнительные блоки выполняются по желанию и не влияют на выполнение основного плана.',requiredHint:'Обязательная часть плана.',
 exerciseHint:'Нажми название упражнения в плане, чтобы открыть инструкцию.',storageHint:'Результаты хранятся локально в выбранной папке. Изменение программы не меняет старые результаты.',
 choose:'Выбери программу',newProgram:'Создать программу',example:'Пример программы',edit:'Редактировать',addDay:'Добавить день',addBlock:'Добавить блок',addExercise:'Добавить упражнение',
 remove:'Удалить',name:'Название',description:'Описание',sets:'Подходов',reps:'Повторения',duration:'Минуты',cancel:'Отмена',confirm:'Подтвердить',active:'Активная',
 history:'Журнал тренировок',empty:'Записей пока нет',open:'Открыть заметку',totals:'Выполнено / изменено / пропущено',chooseDay:'Выбери тренировку',recovery:'День восстановления',
 aiCreate:'Новая программа',aiUpdate:'Изменить существующую',exportAi:'Подготовить пакет для ИИ',importAi:'Импортировать ответ ИИ',prompt:'Запрос к ИИ (можно изменить)',
 language:'Язык материалов и ответа ИИ',includeProfile:'Включить мои данные',includeHealth:'Разово включить данные о здоровье',importText:'Вставь Markdown-ответ ИИ',
 review:'Проверить программу',apply:'Импортировать',replace:'Применить как новую версию',newCopy:'Импортировать как отдельную программу',file:'Markdown-файл',
 goal:'Цель',experience:'Опыт занятий',equipment:'Доступное оборудование',schedule:'Расписание и время',preferences:'Предпочтения и нежелательные упражнения',health:'Сведения о здоровье, которые хочу сообщить',
 exportContext:'Экспортировать профиль',saved:'Сохранено',invalid:'Ошибка программы',programTitle:'Название программы',dayTitle:'Название дня',blockTitle:'Название блока',
 noPrograms:'Пока нет программ. Создай пример или новую программу.',programSaved:'Программа сохранена',resultSaved:'Результат сохранён',
  deleteConfirmTitle:"Удалить программу",
 deleteConfirm:"Удалить «{title}»? Файл программы будет перемещён в корзину Obsidian. Старые результаты тренировок сохранятся.",
 activeDeleteHint:"Чтобы удалить программу, сначала выбери другую активную программу.",
 editExercise:"Редактировать заметку",
 exerciseMissing:"Инструкция пока не добавлена. Можно открыть заметку для редактирования и добавить описание с картинками.",
 newRecord:"Записать ещё одну тренировку",
 cancelNewRecord:"Отменить повторную запись",
 newRecordHint:"Следующий результат сохранится отдельной записью и не изменит предыдущие тренировки.",
 sameDayTitle:"За сегодня уже есть результат",
 sameDayQuestion:"Результат этой тренировки уже записан сегодня. Как его сохранить?",
 sameDayUpdate:"Обновить последнюю",
 sameDayCreate:"Создать отдельную",
 reasonSelect:"Выбери причину (необязательно)",
 reasonOther:"Другое — добавить свою",
 reasonCustom:"Своя причина",
 reasonWillSave:"После сохранения тренировки своя причина появится в списке для повторного выбора.",
 reasonTime:"Не хватило времени",
 reasonFatigue:"Устал / не было сил",
 reasonUnwell:"Плохое самочувствие",
 reasonPain:"Боль / дискомфорт",
 reasonEquipment:"Нет доступа к оборудованию",
 reasonChanged:"Изменил по ситуации",
   resultDone:"Выполнено",
  programDays:"Дни тренировок",
  profileGoalHint:"Например: сила, выносливость, улучшение формы",
  profileExperienceHint:"Например: новичок, средний; сколько времени занимаетесь",
  profileEquipmentHint:"Например: гантели, турник, резинки, беговая дорожка",
  profileScheduleHint:"Например: рабочие смены, удобные дни, 20–30 минут",
  profilePreferencesHint:"Какие упражнения нравятся или не подходят",
  profileHealthHint:"Только чем готовы поделиться; необязательное поле",
    cycleStart:"День 1 цикла",
  cycleHelp:"Цикл повторяет все дни программы, включая восстановление. Измени дату для привязки к своему расписанию.",
  cycleFuture:"Цикл начинается в будущем; пока показан первый день для ознакомления.",
  cycleConfigure:"Настроить дату начала",
  reset:'Новая тренировка',main:"Основная тренировка",editJson:'Редактировать Markdown',measured:'Замеры (необязательно)',notes:'Примечания'
},
es:{
 invalidStorage:"Una o más carpetas no son válidas. Corrígelas en los ajustes del plugin y vuelve a abrir esta vista.",
 training:'Entrenamientos',programs:'Programas',progress:'Progreso',ai:'Trabajar con IA',profile:'Mis datos para IA',settings:'Ajustes',
 day:'Día de entrenamiento',plan:'Plan',done:'Todo completado',deviation:'No según el plan',partial:'Completado parcialmente',skipped:'Omitido',modified:'Plan modificado',
 reason:'Motivo (opcional)',comment:'Comentario (opcional)',save:'Guardar resultado',status:'Resultado',previous:'Resultado guardado',optional:"Entrenamiento adicional",required:"Entrenamiento principal",
 optionalHint:'Los bloques opcionales no afectan al cumplimiento del plan principal.',requiredHint:'Parte obligatoria del plan.',
 exerciseHint:'Pulsa el nombre del ejercicio para abrir sus instrucciones.',storageHint:'Los resultados se guardan en Markdown local. Los cambios en el plan no modifican el historial.',
 choose:'Seleccionar programa',newProgram:'Crear programa',example:'Programa de ejemplo',edit:'Editar programa',addDay:'Añadir día',addBlock:'Añadir bloque',addExercise:'Añadir ejercicio',
 remove:'Eliminar',name:'Nombre',description:'Descripción',sets:'Series',reps:'Repeticiones',duration:'Minutos',cancel:'Cancelar',confirm:'Confirmar',active:'Activo',
 history:'Historial de entrenamientos',empty:'No hay resultados',open:'Abrir nota',totals:'Completado / modificado / omitido',chooseDay:'Seleccionar sesión',recovery:'Día de recuperación',
 aiCreate:'Crear programa',aiUpdate:'Actualizar programa',exportAi:'Preparar paquete para IA',importAi:'Importar respuesta de IA',prompt:'Solicitud a la IA (editable)',
 language:'Idioma del paquete y de la respuesta',includeProfile:'Incluir mis datos',includeHealth:'Incluir información de salud una vez',importText:'Pega la respuesta Markdown',
 review:'Revisar programa',apply:'Importar programa',replace:'Aplicar nueva versión',newCopy:'Importar por separado',file:'Archivo Markdown',
 goal:'Objetivo',experience:'Experiencia',equipment:'Equipamiento',schedule:'Horario y tiempo disponible',preferences:'Preferencias y ejercicios no deseados',health:'Datos de salud que deseo compartir',
 exportContext:'Exportar perfil',saved:'Guardado',invalid:'Programa no válido',programTitle:'Nombre del programa',dayTitle:'Título del día',blockTitle:'Título del bloque',
 noPrograms:'No hay programas. Crea uno de ejemplo o nuevo.',programSaved:'Programa guardado',resultSaved:'Resultado guardado',
  deleteConfirmTitle:"Eliminar programa",
 deleteConfirm:"¿Eliminar «{title}»? El archivo del programa irá a la papelera de Obsidian. Se conservarán los resultados anteriores.",
 activeDeleteHint:"Selecciona otro programa activo antes de eliminar este.",
 editExercise:"Editar nota",
 exerciseMissing:"Todavía no hay instrucciones. Puedes añadir texto e imágenes editando la nota.",
 newRecord:"Registrar otro entrenamiento",
 cancelNewRecord:"Cancelar el nuevo registro",
 newRecordHint:"El siguiente resultado se guardará por separado sin modificar los anteriores.",
 sameDayTitle:"Ya hay un resultado hoy",
 sameDayQuestion:"Ya has registrado esta sesión hoy. ¿Cómo deseas guardarla?",
 sameDayUpdate:"Actualizar el último",
 sameDayCreate:"Crear otro registro",
 reasonSelect:"Selecciona un motivo (opcional)",
 reasonOther:"Otro — añadir motivo",
 reasonCustom:"Tu motivo",
 reasonWillSave:"Los motivos personalizados quedarán disponibles para usos futuros.",
 reasonTime:"Falta de tiempo",
 reasonFatigue:"Cansancio / poca energía",
 reasonUnwell:"Malestar",
 reasonPain:"Dolor / molestias",
 reasonEquipment:"Sin acceso al equipo",
 reasonChanged:"Cambio por circunstancias",
   resultDone:"Completado",
  programDays:"Días de entrenamiento",
  profileGoalHint:"Por ejemplo: fuerza, resistencia, mejorar la forma",
  profileExperienceHint:"Por ejemplo: principiante o nivel intermedio",
  profileEquipmentHint:"Por ejemplo: mancuernas, barra, bandas y cinta",
  profileScheduleHint:"Por ejemplo: turnos y 20–30 minutos disponibles",
  profilePreferencesHint:"Ejercicios preferidos y ejercicios que quieres evitar",
  profileHealthHint:"Solo lo que desees compartir; opcional",
    cycleStart:"Día 1 del ciclo",
  cycleHelp:"El ciclo repite todos los días del programa, incluidos los días de recuperación. Ajusta la fecha a tu horario.",
  cycleFuture:"El ciclo empieza más adelante; se muestra el primer día como vista previa.",
  cycleConfigure:"Configurar inicio del ciclo",
  reset:'Nueva sesión',main:"Entrenamiento principal",editJson:'Editar Markdown',measured:'Mediciones (opcional)',notes:'Notas'
},
'zh-CN':{
 invalidStorage:"一个或多个存储文件夹无效。请在插件设置中更正后重新打开此视图。",
 training:'训练',programs:'训练计划',progress:'进度',ai:'AI 资料交换',profile:'我的 AI 资料',settings:'设置',
 day:'训练日',plan:'计划',done:'全部完成',deviation:'未按计划',partial:'部分完成',skipped:'跳过',modified:'调整计划',
 reason:'原因（可选）',comment:'备注（可选）',save:'保存结果',status:'结果',previous:'已有记录',optional:"附加训练",required:"主要训练",
 optionalHint:'可选部分不影响主要计划的完成状态。',requiredHint:'计划的必做部分。',
 exerciseHint:'点击动作名称查看说明。',storageHint:'结果保存在所选本地 Markdown 文件夹中，修改计划不会改变旧记录。',
 choose:'选择训练计划',newProgram:'新建计划',example:'示例计划',edit:'编辑计划',addDay:'添加训练日',addBlock:'添加部分',addExercise:'添加动作',
 remove:'删除',name:'名称',description:'描述',sets:'组数',reps:'次数',duration:'分钟',cancel:'取消',confirm:'确认',active:'当前',
 history:'训练日志',empty:'暂无记录',open:'打开笔记',totals:'完成 / 修改 / 跳过',chooseDay:'选择训练日',recovery:'恢复日',
 aiCreate:'创建新计划',aiUpdate:'更新现有计划',exportAi:'生成 AI 资料包',importAi:'导入 AI 回复',prompt:'AI 请求（可编辑）',
 language:'资料及回复语言',includeProfile:'包含我的信息',includeHealth:'本次包含健康信息',importText:'粘贴 AI Markdown 回复',
 review:'预览计划',apply:'导入计划',replace:'作为新版本应用',newCopy:'导入为独立计划',file:'Markdown 文件',
 goal:'目标',experience:'训练经验',equipment:'可用器材',schedule:'时间安排',preferences:'偏好及不喜欢的动作',health:'愿意提供的健康信息',
 exportContext:'导出资料',saved:'已保存',invalid:'计划无效',programTitle:'计划名称',dayTitle:'训练日名称',blockTitle:'部分名称',
 noPrograms:'还没有训练计划，请创建示例或新计划。',programSaved:'计划已保存',resultSaved:'结果已保存',
  deleteConfirmTitle:"删除训练计划",
 deleteConfirm:"删除“{title}”？计划文件将移入 Obsidian 回收站，之前的训练结果不会删除。",
 activeDeleteHint:"请先选择另一个当前训练计划，才能删除此计划。",
 editExercise:"编辑笔记",
 exerciseMissing:"暂无动作说明，可以通过编辑笔记添加文字和图片。",
 newRecord:"再记录一次训练",
 cancelNewRecord:"取消新增记录",
 newRecordHint:"下次保存将新建独立记录，不修改已有结果。",
 sameDayTitle:"今天已有训练记录",
 sameDayQuestion:"今天已经记录过此训练。如何保存本次结果？",
 sameDayUpdate:"更新最近记录",
 sameDayCreate:"创建独立记录",
 reasonSelect:"选择原因（可选）",
 reasonOther:"其他 — 添加自定义原因",
 reasonCustom:"自定义原因",
 reasonWillSave:"保存训练后，自定义原因可再次选择。",
 reasonTime:"时间不足",
 reasonFatigue:"疲劳 / 精力不足",
 reasonUnwell:"身体不适",
 reasonPain:"疼痛 / 不舒服",
 reasonEquipment:"无法使用器材",
 reasonChanged:"根据实际情况调整",
   resultDone:"已完成",
  programDays:"训练日",
  profileGoalHint:"例如：力量、耐力、改善体能",
  profileExperienceHint:"例如：新手、中级及训练经历",
  profileEquipmentHint:"例如：哑铃、单杠、弹力带、跑步机",
  profileScheduleHint:"例如：轮班时间和每次训练时长",
  profilePreferencesHint:"喜欢或希望避免的动作",
  profileHealthHint:"仅填写愿意分享的内容；可留空",
    cycleStart:"周期第 1 天",
  cycleHelp:"周期按照计划中全部天数重复，包括恢复日。可修改日期以匹配日程。",
  cycleFuture:"周期尚未开始；当前仅预览第 1 天。",
  cycleConfigure:"设置周期开始日期",
  reset:'新训练',main:"主要训练",editJson:'编辑 Markdown',measured:'测量（可选）',notes:'备注'
}};
export class FitnessView extends ItemView {
  private tab: Tab = 'training';
  private repo: FitnessRepository;
  private chosenProgramId: string | null = null;
  private manualWorkoutSelection: {programId:string;date:string;workoutId:string} | null = null;
  private dayTilesObserver: ResizeObserver | null = null;
  private deviation: 'partial' | 'skipped' | 'modified' | null = null;
  private reason = '';
  private comment = '';
  private newSessionDraft = false;
  private aiMode: 'create' | 'update' = 'create';
  private aiLanguage: UiLocale | 'auto' = 'auto';
  private aiPrompt = '';
  private includeProfile = false;
  private includeHealth = false;
  private importText = '';
  private importPreview: ImportedPreview | null = null;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: FitnessTrackerPlugin) {
    super(leaf);
    this.repo = new FitnessRepository(this.app, () => this.plugin.settings);
  }
  getViewType(): string { return FITNESS_VIEW_TYPE; }
  getDisplayText(): string { return 'Fitness Tracker'; }
  getIcon(): string { return 'dumbbell'; }
  private get locale(): UiLocale { return resolveLocale(this.plugin.settings.language, getLanguage()); }
  private t(key: string): string { return LANG[this.locale][key] || LANG.en[key] || key; }
  async onOpen(): Promise<void> { await this.draw(); }
  async onClose(): Promise<void> {
    this.dayTilesObserver?.disconnect();
    this.dayTilesObserver=null;
  }
  async refresh(): Promise<void> { await this.draw(); }

  private button(parent: HTMLElement, label: string, onClick: () => void | Promise<void>, className = ''): HTMLButtonElement {
    const b = parent.createEl('button',{text:label,cls:'fitness-btn '+className});
    b.addEventListener('click', () => { void Promise.resolve(onClick()).catch(error => new Notice(String(error))); });
    return b;
  }
  private field(parent: HTMLElement, label: string, initial: string, changed: (value: string) => void, multiline = false): HTMLInputElement | HTMLTextAreaElement {
    const holder=parent.createDiv({cls:'fitness-field'});
    holder.createEl('label',{text:label});
    const input = multiline ? holder.createEl('textarea') : holder.createEl('input');
    input.value=initial;
    input.addEventListener('input',()=>changed(input.value));
    return input;
  }
  private choose(parent: HTMLElement, items: {value:string;label:string}[], value:string, changed:(value:string)=>void): HTMLSelectElement {
    const select=parent.createEl('select',{cls:'fitness-select'});
    for(const item of items) select.createEl('option',{value:item.value,text:item.label});
    select.value=value;
    select.addEventListener('change',()=>changed(select.value));
    return select;
  }
  private section(parent: HTMLElement,title:string): HTMLElement {
    const section=parent.createDiv({cls:'fitness-panel'});
    section.createEl('h3',{text:title});
    return section;
  }
  private async draw(): Promise<void> {
    this.dayTilesObserver?.disconnect();
    this.dayTilesObserver=null;
    const root=this.containerEl.children[1] as HTMLElement;
    root.empty(); root.addClass('fitness-root');
    const shell=root.createDiv({cls:'fitness-shell'});
    shell.createEl('h2',{text:'Fitness Tracker'});
    const nav=shell.createDiv({cls:'fitness-tabs'});
    const tabs: Tab[]=['training','programs','progress','ai','profile'];
    for(const tab of tabs)this.button(nav,this.t(tab),async()=>{this.tab=tab;this.importPreview=null;await this.draw();},this.tab===tab?'is-selected':'');
    const content=shell.createDiv({cls:'fitness-content'});
    if (!this.repo.storageReady()) {
      content.createEl('p',{text:this.t('invalidStorage'),cls:'fitness-storage-error'});
      return;
    }
    if(this.tab==='training') await this.renderTraining(content);
    if(this.tab==='programs') await this.renderPrograms(content);
    if(this.tab==='progress') await this.renderProgress(content);
    if(this.tab==='ai') await this.renderAI(content);
    if(this.tab==='profile') await this.renderProfile(content);
    shell.createEl('p',{text:this.t('storageHint'),cls:'fitness-footer'});
  }
  private async allPrograms() { return this.repo.readPrograms(); }
  private async activeProgram() {
    const programs=await this.allPrograms();
    const chosen=programs.find(e=>e.program.id===this.plugin.settings.activeProgramId) ||
      programs.find(e=>e.program.id===this.chosenProgramId) || programs[0];
    if(chosen) {
      this.chosenProgramId=chosen.program.id;
      if(this.plugin.settings.activeProgramId!==chosen.program.id){
        this.plugin.settings.activeProgramId=chosen.program.id;
        await this.plugin.saveSettings();
      }
    }
    return {chosen,programs};
  }
  private choosePrograms(parent:HTMLElement,programs:{program:TrainingProgram;file:TFile}[],chosen:string|undefined):void {
    this.choose(parent,programs.map(p=>({value:p.program.id,label:p.program.title})),chosen||'',
      id=>{this.chosenProgramId=id;this.manualWorkoutSelection=null;this.newSessionDraft=false;this.deviation=null;this.plugin.settings.activeProgramId=id;
        void this.plugin.saveSettings().then(()=>this.draw());});
  }
  private async renderTraining(root:HTMLElement): Promise<void> {
    const {chosen,programs}=await this.activeProgram();
    if(!chosen) {
      this.section(root,this.t('noPrograms'));
      this.button(root,this.t('example'),async()=>{await this.repo.createExampleProgram();await this.draw();});
      return;
    }
    const top=this.section(root,this.t('choose'));
    this.choosePrograms(top,programs,chosen.program.id);
    const program=chosen.program;
    const today=localDateKey();
    const anchors=this.plugin.settings.programCycleStartDates||{};
    let startDate=anchors[program.id];
    if(calendarOrdinal(startDate||'')===null) {
      // A newly selected program starts at day 1 on its first opened local day.
      startDate=today;
      this.plugin.settings.programCycleStartDates={...anchors,[program.id]:startDate};
      await this.plugin.saveSettings();
    }
    const index=cycleDayIndex(startDate,today,program.days.length);
    const scheduledWorkout=program.days[index??0];
    const manual=this.manualWorkoutSelection;
    const manualWorkout=manual?.programId===program.id&&manual.date===today?
      program.days.find(d=>d.id===manual.workoutId):undefined;
    const workout=manualWorkout||scheduledWorkout;
    const select=this.section(root,this.t('chooseDay'));
    const tiles=select.createDiv({cls:'fitness-day-tiles'});
    program.days.forEach((day,index)=>{
      const tile=this.button(tiles,'',()=>{
        this.manualWorkoutSelection={programId:program.id,date:today,workoutId:day.id};
        this.newSessionDraft=false;this.deviation=null;
        void this.draw();
      },'fitness-day-tile'+(day.id===workout.id?' is-selected':''));
      tile.setAttribute('aria-pressed',String(day.id===workout.id));
      tile.setAttribute('aria-label',(index+1)+'. '+day.title);
      tile.title=(index+1)+'. '+day.title;
      tile.createSpan({text:String(index+1),cls:'fitness-day-index'});
      tile.createSpan({text:day.title,cls:'fitness-day-name'});
    });
    this.dayTilesObserver=new ResizeObserver(entries=>{
      const width=entries[0]?.contentRect.width??tiles.clientWidth;
      tiles.toggleClass('fitness-day-tiles-compact',width/program.days.length<116);
    });
    this.dayTilesObserver.observe(tiles);
    if(index===null){
      select.createEl('p',{text:this.t('cycleFuture'),cls:'fitness-hint'});
    }
    const heading=root.createDiv({cls:'fitness-page-heading'});heading.createEl('h3',{text:workout.title});
    if(workout.notes)heading.createEl('p',{text:workout.notes,cls:'fitness-muted'});
    for(const block of workout.blocks) this.renderBlock(root,block);
    const latest=(await this.repo.readResults()).find(e=>e.result.programId===program.id&&e.result.workoutId===workout.id&&
      localDateKey(new Date(e.result.occurredAt))===localDateKey());
    const old=this.newSessionDraft?undefined:latest;
    const result=this.section(root,this.t('status'));
    if (this.newSessionDraft) result.createEl('p',{text:this.t('newRecordHint'),cls:'fitness-muted'});
    if (old) {
      result.createEl('p',{text:this.t('previous')+': '+(old.result.status==='done'?this.t('resultDone'):this.t(old.result.status)),cls:'fitness-muted'});
      this.button(result,this.t('open'),()=>this.app.workspace.getLeaf('tab').openFile(old.file));
    }
    const actions=result.createDiv({cls:'fitness-result-buttons'});
    const yes=this.button(actions,'',async()=>{
      this.deviation=null;
      await this.saveSession(program,workout,workout.kind==='recovery'?'recovery':'done',old?.file,old?.result);
    },old && (old.result.status==='done'||old.result.status==='recovery')?'fitness-done':'');
    yes.addClass('fitness-result-button');
    const yesIcon=yes.createSpan({cls:'fitness-result-icon'});
    setIcon(yesIcon,'check-circle');
    yes.createSpan({text:this.t('done'),cls:'fitness-result-label'});
    const no=this.button(actions,'',()=>{
      this.deviation=old?.result.deviationType||'partial';
      this.reason=old?.result.reason||'';
      this.comment=old?.result.comment||'';
      yes.removeClass('fitness-done');
      no.addClass('fitness-deviated');
      this.drawDeviation(result,program,workout,old?.file,old?.result);
    },old && ['partial','skipped','modified'].includes(old.result.status)?'fitness-deviated':'');
    no.addClass('fitness-result-button');
    const noIcon=no.createSpan({cls:'fitness-result-icon'});
    setIcon(noIcon,'alert-circle');
    no.createSpan({text:this.t('deviation'),cls:'fitness-result-label'});
    if (this.deviation) this.drawDeviation(result,program,workout,old?.file,old?.result);
    if(latest) this.button(result,this.t(this.newSessionDraft?'cancelNewRecord':'newRecord'),async()=>{
      this.newSessionDraft=!this.newSessionDraft;
      this.deviation=null;this.reason='';this.comment='';
      await this.draw();
    },'fitness-secondary');
  }
  private renderBlock(root:HTMLElement, block:Block):void {
    const details=root.createEl('details',{cls:'fitness-block '+(block.required?'fitness-required':'fitness-optional')});
    if(block.required)details.open=true;
    const summary=details.createEl('summary');
    const isDefaultName=/^(main|optional|основной|дополнительный)$/i.test(block.title.trim());
    summary.createSpan({text:isDefaultName?this.t(block.required?'required':'optional'):block.title+' — '+this.t(block.required?'required':'optional')});
    const inner=details.createDiv({cls:'fitness-block-inner'});
    inner.createEl('p',{text:this.t(block.required?'requiredHint':'optionalHint'),cls:'fitness-hint'});
    for(const ex of block.exercises) {
      const row=inner.createDiv({cls:'fitness-exercise'});
      const link=row.createEl('button',{cls:'fitness-exercise-link'});
      const icon=link.createSpan({cls:'fitness-exercise-link-icon'});setIcon(icon,'info');
      link.createSpan({text:ex.name});
      link.addEventListener('click',()=>{void this.openExercise(ex);});
      row.createSpan({text:describePrescription(ex),cls:'fitness-muted'});
    }
    inner.createEl('p',{text:this.t('exerciseHint'),cls:'fitness-hint'});
  }
  private drawDeviation(parent:HTMLElement,program:TrainingProgram,workout:Workout,file?:TFile,old?:SessionResult):void {
    parent.querySelector('.fitness-deviation-form')?.remove();
    const form=parent.createDiv({cls:'fitness-deviation-form'});
    this.choose(form,['partial','skipped','modified'].map(v=>({value:v,label:this.t(v)})),this.deviation||'partial',
      value=>{this.deviation=value as 'partial'|'skipped'|'modified';});
    const predefined=['time','fatigue','unwell','pain','equipment','changed'] as const;
    const reasons=[
      {value:'',label:this.t('reasonSelect')},
      ...predefined.map(code=>({value:code,label:this.t('reason'+code[0].toUpperCase()+code.slice(1))})),
      ...(this.plugin.settings.customReasons||[]).map(text=>({value:text,label:text})),
      {value:'other',label:this.t('reasonOther')}
    ];
    const selected=this.reason === ''?'':reasons.some(item=>item.value===this.reason)?this.reason:'other';
    const reasonWrap=form.createDiv({cls:'fitness-field'});
    reasonWrap.createEl('label',{text:this.t('reason')});
    const dropdown=this.choose(reasonWrap,reasons,selected,value=>{
      this.reason=value==='other'?'':value;
      customWrap.toggleClass('fitness-hidden',value!=='other');
      if(value==='other')customInput.focus();
    });
    dropdown.setAttribute('aria-label',this.t('reason'));
    const customWrap=form.createDiv({cls:'fitness-custom-reason'});
    const customInput=this.field(customWrap,this.t('reasonCustom'),selected==='other'?this.reason:'',value=>this.reason=value);
    customWrap.toggleClass('fitness-hidden',selected!=='other');
    customWrap.createEl('p',{text:this.t('reasonWillSave'),cls:'fitness-hint'});
    this.field(form,this.t('comment'),this.comment,value=>this.comment=value,true);
    this.button(form,this.t('save'),async()=>this.saveSession(program,workout,this.deviation||'partial',file,old),'fitness-primary');
  }

  private async resolveSessionTarget(file?:TFile,old?:SessionResult):Promise<{file?:TFile;old?:SessionResult}|null> {
    if(this.newSessionDraft || !file || !old || this.plugin.settings.sameDayPolicy==='create')return {};
    if(this.plugin.settings.sameDayPolicy==='update')return {file,old};
    return new Promise(resolve=>{
      const modal=new Modal(this.app);
      modal.setTitle(this.t('sameDayTitle'));
      modal.contentEl.createEl('p',{text:this.t('sameDayQuestion')});
      const actions=modal.contentEl.createDiv({cls:'fitness-row fitness-dialog-actions'});
      let chosen=false;
      const finish=(choice:{file?:TFile;old?:SessionResult}|null)=>{
        if(chosen)return;
        chosen=true;
        modal.close();
        resolve(choice);
      };
      this.button(actions,this.t('sameDayUpdate'),()=>finish({file,old}),'fitness-primary');
      this.button(actions,this.t('sameDayCreate'),()=>finish({}));
      this.button(actions,this.t('cancel'),()=>finish(null));
      modal.onClose=()=>{modal.contentEl.empty();if(!chosen){chosen=true;resolve(null);}};
      modal.open();
    });
  }

  private async saveSession(program:TrainingProgram,workout:Workout,status:WorkoutStatus,file?:TFile,old?:SessionResult):Promise<void> {
    const target=await this.resolveSessionTarget(file,old);
    if(!target){this.deviation=null;await this.draw();return;}
    const outcome={status,reason:this.reason,comment:this.comment};
    const result=target.old ? withSessionOutcome(target.old,outcome) : createSessionResult(program,workout,outcome);
    await this.repo.saveResult(result,target.file);
    if(result.reason && !['time','fatigue','unwell','pain','equipment','changed'].includes(result.reason)) {
      const known=this.plugin.settings.customReasons||[];
      if(!known.includes(result.reason)) {
        this.plugin.settings.customReasons=[...known,result.reason];
        await this.plugin.saveSettings();
      }
    }
    this.deviation=null;this.newSessionDraft=false;this.reason='';this.comment='';
    new Notice(this.t('resultSaved'));await this.draw();
  }

  private async openExercise(ex:Prescription):Promise<void> {
    const exerciseId=ex.exerciseId||ex.id;
    const dir=this.repo.getFolder('exercisesFolder');
    const path=this.repo.exercisePath(exerciseId);
    const filename=path.slice(dir.length+1,-3);
    const current=this.app.vault.getAbstractFileByPath(path);
    if(current && !(current instanceof TFile))throw new Error('Exercise path is not a Markdown file');
    const file=current instanceof TFile?current:undefined;
    const modal=new Modal(this.app);
    modal.modalEl.addClass('fitness-exercise-dialog');
    modal.setTitle(ex.name);
    const preview=modal.contentEl.createDiv({cls:'fitness-exercise-preview markdown-rendered'});
    if(file){
      this.repo.assertFileInFolder(file,'exercisesFolder');
      const markdown=await this.app.vault.read(file);
      const body=markdown.replace(/^---\s*\n[\s\S]*?\n---\s*\n/,'');
      await MarkdownRenderer.render(this.app,body,preview,file.path,this);
    } else {
      preview.createEl('p',{text:this.t('exerciseMissing'),cls:'fitness-muted'});
    }
    const actions=modal.contentEl.createDiv({cls:'fitness-row fitness-dialog-actions'});
    this.button(actions,this.t('editExercise'),async()=>{
      if(this.repo.exercisePath(exerciseId)!==path)throw new Error('Exercise storage folder changed');
      let target=file;
      if(target){
        this.repo.assertFileInFolder(target,'exercisesFolder');
        if(target.path!==path)throw new Error('Exercise file moved');
      }
      if(!target){
        await this.repo.ensureFolder(dir);
        target=await this.app.vault.create(path,[
          '---','type: fitness-exercise','exercise_id: '+JSON.stringify(filename),
          'title: '+JSON.stringify(ex.name),'---','',
          '# '+ex.name,'','## Instructions','','','## Images','',''
        ].join('\n'));
      }
      modal.close();
      await this.app.workspace.getLeaf('tab').openFile(target);
    },'fitness-primary');
    this.button(actions,this.t('cancel'),()=>modal.close());
    modal.open();
  }
  private async renderPrograms(root:HTMLElement):Promise<void> {
    const list=await this.allPrograms();
    const panel=this.section(root,this.t('programs'));
    const actions=panel.createDiv({cls:'fitness-row'});
    this.button(actions,this.t('newProgram'),async()=>{
      const title=await this.askText(this.t('programTitle'),'New program');
      if(!title)return;
      const program:TrainingProgram={format:'fitness-plan',schemaVersion:1,id:identifier('program'),version:1,title,days:[{
        id:'day-1',title:this.t('day')+' 1',blocks:[{id:'main',title:this.t('main'),required:true,exercises:[]}]}]};
      await this.repo.saveProgram(program);this.chosenProgramId=program.id;this.plugin.settings.activeProgramId=program.id;await this.plugin.saveSettings();await this.draw();
    },'fitness-primary');
    this.button(actions,this.t('example'),async()=>{const file=await this.repo.createExampleProgram();const p=loadProgramMarkdown(await this.app.vault.read(file));this.chosenProgramId=p.id;this.plugin.settings.activeProgramId=p.id;await this.plugin.saveSettings();await this.draw();});
    this.button(actions,this.t('ai'),async()=>{this.tab='ai';await this.draw();});
    const activeId=this.plugin.settings.activeProgramId||this.chosenProgramId||list[0]?.program.id;
    for(const entry of list){
      const row=panel.createDiv({cls:'fitness-program-entry'});
      const heading=row.createDiv({cls:'fitness-program-heading'});
      heading.createEl('strong',{text:entry.program.title});
      heading.createSpan({text:' · '+entry.program.days.length+' '+this.t('day')+' · v'+entry.program.version,cls:'fitness-muted'});
      const buttons=row.createDiv({cls:'fitness-row fitness-program-actions'});
      const active=entry.program.id===activeId;
      this.button(buttons,this.t('active'),async()=>{
        this.chosenProgramId=entry.program.id;
        this.manualWorkoutSelection=null;this.newSessionDraft=false;
        this.plugin.settings.activeProgramId=entry.program.id;
        await this.plugin.saveSettings();await this.draw();
      },active?'is-selected':'');
      this.button(buttons,this.t('edit'),async()=>this.openProgramEditor(entry.program,entry.file));
      this.button(buttons,this.t('editJson'),()=>this.app.workspace.getLeaf('tab').openFile(entry.file));
      const remove=this.button(buttons,this.t('remove'),()=>this.confirmDeleteProgram(entry.program,entry.file),'fitness-danger-action');
      remove.disabled=active;
      if(active)remove.title=this.t('activeDeleteHint');
      const anchorBox=row.createEl('details',{cls:'fitness-cycle-options'});
      const current=(this.plugin.settings.programCycleStartDates||{})[entry.program.id]||localDateKey();
      anchorBox.createEl('summary',{text:this.t('cycleConfigure')+' · '+this.t('cycleStart')+': '+current});
      const holder=anchorBox.createDiv({cls:'fitness-cycle-input-row'});
      const label=holder.createEl('label',{text:this.t('cycleStart')});
      const input=holder.createEl('input',{type:'date'});
      input.value=current;
      input.setAttribute('aria-label',this.t('cycleStart'));
      label.htmlFor='fitness-anchor-'+entry.program.id;
      input.id='fitness-anchor-'+entry.program.id;
      input.addEventListener('change',()=>{
        const value=input.value;
        if(calendarOrdinal(value)===null){
          new Notice(this.t('cycleStart')+': invalid date');
          input.value=(this.plugin.settings.programCycleStartDates||{})[entry.program.id]||localDateKey();
          return;
        }
        this.plugin.settings.programCycleStartDates={...this.plugin.settings.programCycleStartDates,[entry.program.id]:value};
        this.manualWorkoutSelection=null;
        void this.plugin.saveSettings().then(()=>this.draw());
      });
      anchorBox.createEl('p',{text:this.t('cycleHelp'),cls:'fitness-hint'});
    }
  }

  private async confirmDeleteProgram(program:TrainingProgram,file:TFile):Promise<void> {
    const active=this.plugin.settings.activeProgramId||this.chosenProgramId;
    if(program.id===active){
      new Notice(this.t('activeDeleteHint'));
      return;
    }
    const modal=new Modal(this.app);
    modal.setTitle(this.t('deleteConfirmTitle'));
    modal.contentEl.createEl('p',{text:this.t('deleteConfirm').replace('{title}',program.title)});
    const actions=modal.contentEl.createDiv({cls:'fitness-row fitness-dialog-actions'});
    this.button(actions,this.t('remove'),async()=>{
      const nowActive=this.plugin.settings.activeProgramId||this.chosenProgramId;
      if(program.id===nowActive){new Notice(this.t('activeDeleteHint'));modal.close();return;}
      await this.repo.deleteProgram(program,file);
      modal.close();await this.draw();
    },'fitness-danger-action');
    this.button(actions,this.t('cancel'),()=>modal.close());
    modal.open();
  }
  private async askText(title:string,value:string):Promise<string|null> {
    const cancelLabel=this.t('cancel');
    return new Promise(resolve=>{
      const modal=new class extends Modal {
        private accepted=false;
        onOpen():void{
          this.contentEl.createEl('h3',{text:title});
          const input=this.contentEl.createEl('input',{cls:'fitness-modal-input'});input.value=value;
          input.focus();
          const actions=this.contentEl.createDiv({cls:'fitness-row fitness-dialog-actions'});
          const ok=actions.createEl('button',{text:'OK'});
          const commit=()=>{this.accepted=true;resolve(input.value.trim());this.close();};
          ok.addEventListener('click',commit);
          const cancel=actions.createEl('button',{text:cancelLabel});
          cancel.addEventListener('click',()=>this.close());
          input.addEventListener('keydown',e=>{if(e.key==='Enter')commit();});
        }
        onClose():void {this.contentEl.empty();if(!this.accepted)resolve(null);}
      }(this.app);
      modal.open();
    });
  }
  private async openProgramEditor(program:TrainingProgram,file:TFile):Promise<void>{
    const draft:TrainingProgram=JSON.parse(JSON.stringify(program));
    const modal=new Modal(this.app);
    modal.modalEl.addClass('fitness-editor-dialog');
    modal.setTitle(this.t('edit')+': '+program.title);
    const container=modal.contentEl;
    container.addClass('fitness-editor-modal');
    const draw=()=>{
      container.empty();container.createEl('h3',{text:this.t('edit')+': '+draft.title});
      this.field(container,this.t('programTitle'),draft.title,v=>draft.title=v);
      this.field(container,this.t('description'),draft.description||'',v=>draft.description=v,true);
      for(const day of draft.days){
        const card=container.createDiv({cls:'fitness-panel'});
        this.field(card,this.t('dayTitle'),day.title,v=>day.title=v);
        for(const block of day.blocks){
          const b=card.createDiv({cls:'fitness-editor-block'});
          this.field(b,this.t('blockTitle'),block.title,v=>block.title=v);
          const label=b.createEl('label',{text:this.t('required')});
          const box=label.createEl('input',{type:'checkbox'});box.checked=block.required;
          box.addEventListener('change',()=>block.required=box.checked);
          for(const ex of block.exercises){
            const exRow=b.createDiv({cls:'fitness-editor-exercise'});
            this.field(exRow,this.t('name'),ex.name,v=>ex.name=v);
            this.field(exRow,this.t('sets'),String(ex.sets||''),v=>{ex.sets=Number(v)||undefined;});
            this.field(exRow,this.t('reps'),ex.reps||'',v=>ex.reps=v);
            this.field(exRow,this.t('duration'),String(ex.durationMinutes||''),v=>{ex.durationMinutes=Number(v)||undefined;});
            this.button(exRow,this.t('remove'),()=>{block.exercises=block.exercises.filter(e=>e!==ex);draw();});
          }
          this.button(b,this.t('addExercise'),()=>{block.exercises.push({id:identifier('exercise'),name:'Exercise'});draw();});
          this.button(b,this.t('remove'),()=>{day.blocks=day.blocks.filter(it=>it!==block);draw();});
        }
        this.button(card,this.t('addBlock'),()=>{day.blocks.push({id:identifier('block'),title:this.t('main'),required:true,exercises:[]});draw();});
        this.button(card,this.t('remove'),()=>{draft.days=draft.days.filter(d=>d!==day);draw();});
      }
      this.button(container,this.t('addDay'),()=>{draft.days.push({id:identifier('day'),title:this.t('day'),blocks:[]});draw();});
      const footer=container.createDiv({cls:'fitness-row fitness-dialog-actions'});
      this.button(footer,this.t('save'),async()=>{
        const check=validateProgram(draft);
        if(!check.ok) {new Notice(check.errors.join('; '));return;}
        draft.version=program.version+1;
        await this.repo.saveProgram(draft,file);
        modal.close();new Notice(this.t('programSaved'));await this.draw();
      },'fitness-primary');
      this.button(footer,this.t('cancel'),()=>modal.close());
    };
    draw();modal.open();
  }
  private async renderProgress(root:HTMLElement):Promise<void> {
    const {chosen,programs}=await this.activeProgram();
    if(!chosen) {this.section(root,this.t('noPrograms'));return;}
    const top=this.section(root,this.t('choose'));this.choosePrograms(top,programs,chosen.program.id);
    const results=(await this.repo.readResults()).filter(e=>e.result.programId===chosen.program.id);
    const counts={done:0,changed:0,skipped:0,recovery:0};
    for(const r of results) {
      if(r.result.status==='done')counts.done++;
      else if(r.result.status==='recovery')counts.recovery++;
      else if(r.result.status==='skipped')counts.skipped++;
      else counts.changed++;
    }
    const summary=this.section(root,this.t('totals'));
    summary.createEl('p',{text:counts.done+' / '+counts.changed+' / '+counts.skipped+'  ('+counts.recovery+' '+this.t('recovery')+')'});
    const details=root.createEl('details',{cls:'fitness-panel fitness-journal'});
    details.createEl('summary',{text:this.t('history')+' · '+results.length});
    const rows=details.createDiv();
    if(!results.length)rows.createEl('p',{text:this.t('empty')});
    for(const entry of results) {
      const row=rows.createDiv({cls:'fitness-program-entry'});
      row.createEl('span',{text:localDateKey(new Date(entry.result.occurredAt))+' · '+entry.result.workoutTitle+' · '+(entry.result.status==='done'?this.t('resultDone'):this.t(entry.result.status))});
      this.button(row,this.t('open'),()=>this.app.workspace.getLeaf('tab').openFile(entry.file));
    }
    const foot=root.createEl('p',{cls:'fitness-muted'});
    foot.setText('Charts: use Obsidian Bases / Bases Chart Views with type = fitness-result and observed measurement fields. Planned reps are never counted as measured results.');
  }
  private async renderAI(root:HTMLElement):Promise<void> {
    const panel=this.section(root,this.t('ai'));
    this.choose(panel,[{value:'create',label:this.t('aiCreate')},{value:'update',label:this.t('aiUpdate')}],this.aiMode,
      value=>{this.aiMode=value as 'create'|'update';void this.draw();});
    const languages:[UiLocale,string][]=[['en','English'],['es','Español'],['ru','Русский'],['zh-CN','简体中文']];
    this.choose(panel,[{value:'auto',label:'Auto' },...languages.map(([value,label])=>({value,label}))],this.aiLanguage,
      value=>{this.aiLanguage=value as UiLocale|'auto';});
    const profileLabel=panel.createEl('label',{cls:'fitness-checkbox'});
    const check=profileLabel.createEl('input',{type:'checkbox'});check.checked=this.includeProfile;
    check.addEventListener('change',()=>{
      this.includeProfile=check.checked;
      h.disabled=!check.checked;
      if(!check.checked){h.checked=false;this.includeHealth=false;}
    });
    profileLabel.appendText(' '+this.t('includeProfile'));
    const healthLabel=panel.createEl('label',{cls:'fitness-checkbox'});
    const h=healthLabel.createEl('input',{type:'checkbox'});h.checked=this.includeHealth;h.disabled=!this.includeProfile;
    h.addEventListener('change',()=>{this.includeHealth=h.checked;});
    healthLabel.appendText(' '+this.t('includeHealth'));
    this.field(panel,this.t('prompt'),this.aiPrompt,v=>this.aiPrompt=v,true);
    this.button(panel,this.t('exportAi'),async()=>{
      const {chosen}=await this.activeProgram();
      const lang=this.aiLanguage==='auto'?this.locale:this.aiLanguage;
      if(this.aiMode==='update'&&!chosen){new Notice(this.t('choose'));return;}
      await exportAiPackage(lang,this.aiMode,this.aiPrompt,this.includeProfile,this.includeHealth,
        this.plugin.settings.aiContext,chosen?.program);
      this.includeHealth=false;this.aiPrompt='';await this.draw();
    },'fitness-primary');
    const importing=this.section(root,this.t('importAi'));
    this.field(importing,this.t('importText'),this.importText,v=>this.importText=v,true);
    const input=importing.createEl('input',{type:'file'});input.accept='.md,.txt';
    input.addEventListener('change',()=>{
      const file=input.files?.[0];if(!file)return;
      if(file.size>MAX_IMPORT_BYTES){new Notice('Maximum import size: 1 MiB');return;}
      void file.text().then(text=>{this.importText=text;this.importPreview=null;void this.draw();});
    });
    this.button(importing,this.t('review'),async()=>{
      try{const {programs}=await this.activeProgram();this.importPreview=importAiPreview(this.importText,programs);await this.draw();}
      catch(error){new Notice(this.t('invalid')+': '+String(error));}
    });
    if(this.importPreview)this.renderImportReview(importing,this.importPreview);
  }
  private renderImportReview(root:HTMLElement,preview:ImportedPreview):void {
    const panel=root.createDiv({cls:'fitness-review'});
    panel.createEl('h4',{text:preview.program.title});
    panel.createEl('p',{text:'ID: '+preview.program.id+' · '+preview.program.days.length+' days · '+preview.countExercises+' exercises'});
    if(preview.existing)panel.createEl('p',{text:'Existing: '+preview.existing.program.title+' · v'+preview.existing.program.version});
    for(const d of preview.program.days)panel.createEl('p',{text:d.title+': '+d.blocks.map(b=>b.title+' ('+b.exercises.length+')').join(', ')});
    const changes=panel.createEl('details');changes.open=true;
    changes.createEl('summary',{text:'Changes to review: '+preview.changes.length});
    const list=changes.createEl('ul');
    for(const item of preview.changes)list.createEl('li',{text:item});
    const actions=panel.createDiv({cls:'fitness-row'});
    this.button(actions,this.t('newCopy'),async()=>{
      const clone:TrainingProgram=JSON.parse(JSON.stringify(preview.program));
      clone.id=identifier('program');clone.version=1;
      await this.repo.saveProgram(clone);
      this.importPreview=null;this.importText='';this.tab='programs';await this.draw();
    });
    if(preview.existing)this.button(actions,this.t('replace'),async()=>{
      const current=preview.existing!;
      const updated={...preview.program,id:current.program.id,version:current.program.version+1};
      await this.repo.saveProgram(updated,current.file);
      this.importPreview=null;this.importText='';this.tab='programs';await this.draw();
    },'fitness-primary');
    else this.button(actions,this.t('apply'),async()=>{
      await this.repo.saveProgram(preview.program);
      this.importPreview=null;this.importText='';this.tab='programs';await this.draw();
    },'fitness-primary');
  }
  private async renderProfile(root:HTMLElement):Promise<void> {
    const panel=this.section(root,this.t('profile'));
    const context=this.plugin.settings.aiContext;
    const hints={goal:'profileGoalHint',experience:'profileExperienceHint',
      equipment:'profileEquipmentHint',schedule:'profileScheduleHint',
      preferences:'profilePreferencesHint',health:'profileHealthHint'};
    for(const key of ['goal','experience','equipment','schedule','preferences','health'] as const) {
      const input=this.field(panel,this.t(key),context[key],value=>{context[key]=value;void this.plugin.saveSettings();},true);
      input.placeholder=this.t(hints[key]);
      input.setAttribute('aria-label',this.t(key));
    }
    this.button(panel,this.t('exportContext'),async()=>{
      const lang=this.locale;
      await exportAiContext(lang,context);
    },'fitness-primary');
  }
}
