import { ItemView, Modal, Notice, Setting, TFile, WorkspaceLeaf } from 'obsidian';
import type FitnessTrackerPlugin from '../main';
import type { TrainingProgram, Workout, Block, Prescription, WorkoutStatus, SessionResult } from '../domain/types';
import { cloneWorkout, describePrescription } from '../domain/validation';
import { identifier, localDateKey, localTimestamp } from '../domain/types';
import { FitnessRepository } from '../domain/repository';
import { loadProgramMarkdown } from '../domain/markdown';
import { validateProgram } from '../domain/validation';
import { MAX_IMPORT_BYTES, exportAiPackage, exportAiContext, importAiPreview, type ImportedPreview } from '../ai-exchange/ai';
import { type UiLocale, resolveLocale } from '../locales';
import { getLanguage } from 'obsidian';

export const FITNESS_VIEW_TYPE = 'fitness-tracker-view';
type Tab = 'training' | 'programs' | 'progress' | 'ai' | 'profile';
const LANG: Record<UiLocale, Record<string, string>> = {
en: {
 training:'Training',programs:'Programs',progress:'Progress',ai:'Work with AI',profile:'My AI context',settings:'Settings',
 day:'Training day',plan:'Plan',done:'All done',deviation:'Not as planned',partial:'Partially completed',skipped:'Skipped',modified:'Modified',
 reason:'Reason (optional)',comment:'Comment (optional)',save:'Save result',status:'Result',previous:'Existing result',optional:'Optional',required:'Required',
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
 reset:'New attempt',main:'Main',editJson:'Advanced Markdown',measured:'Measurements (optional)',notes:'Notes'
},
ru: {
 training:'Тренировки',programs:'Программы',progress:'Прогресс',ai:'Работа с ИИ',profile:'Мои данные для ИИ',settings:'Настройки',
 day:'День тренировки',plan:'План',done:'Всё выполнено',deviation:'Не по плану',partial:'Частично выполнено',skipped:'Пропущено',modified:'Изменил план',
 reason:'Причина (необязательно)',comment:'Комментарий (необязательно)',save:'Сохранить результат',status:'Результат',previous:'Результат уже сохранён',optional:'Дополнительный',required:'Основной',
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
 reset:'Новая тренировка',main:'Основной',editJson:'Редактировать Markdown',measured:'Замеры (необязательно)',notes:'Примечания'
},
es:{
 training:'Entrenamientos',programs:'Programas',progress:'Progreso',ai:'Trabajar con IA',profile:'Mis datos para IA',settings:'Ajustes',
 day:'Día de entrenamiento',plan:'Plan',done:'Todo completado',deviation:'No según el plan',partial:'Completado parcialmente',skipped:'Omitido',modified:'Plan modificado',
 reason:'Motivo (opcional)',comment:'Comentario (opcional)',save:'Guardar resultado',status:'Resultado',previous:'Resultado guardado',optional:'Opcional',required:'Principal',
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
 reset:'Nueva sesión',main:'Principal',editJson:'Editar Markdown',measured:'Mediciones (opcional)',notes:'Notas'
},
'zh-CN':{
 training:'训练',programs:'训练计划',progress:'进度',ai:'AI 资料交换',profile:'我的 AI 资料',settings:'设置',
 day:'训练日',plan:'计划',done:'全部完成',deviation:'未按计划',partial:'部分完成',skipped:'跳过',modified:'调整计划',
 reason:'原因（可选）',comment:'备注（可选）',save:'保存结果',status:'结果',previous:'已有记录',optional:'可选',required:'主要',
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
 reset:'新训练',main:'主要',editJson:'编辑 Markdown',measured:'测量（可选）',notes:'备注'
}};
export class FitnessView extends ItemView {
  private tab: Tab = 'training';
  private repo: FitnessRepository;
  private chosenProgramId: string | null = null;
  private chosenWorkoutId: string | null = null;
  private deviation: 'partial' | 'skipped' | 'modified' | null = null;
  private reason = '';
  private comment = '';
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
  async refresh(): Promise<void> { await this.draw(); }

  private button(parent: HTMLElement, label: string, onClick: () => void | Promise<void>, className = ''): HTMLButtonElement {
    const b = parent.createEl('button',{text:label,cls:'fitness-btn '+className});
    b.addEventListener('click', () => { void Promise.resolve(onClick()).catch(error => new Notice(String(error))); });
    return b;
  }
  private field(parent: HTMLElement, label: string, initial: string, changed: (value: string) => void, multiline = false): HTMLElement {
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
    const root=this.containerEl.children[1] as HTMLElement;
    root.empty(); root.addClass('fitness-root');
    const shell=root.createDiv({cls:'fitness-shell'});
    shell.createEl('h2',{text:'Fitness Tracker'});
    const nav=shell.createDiv({cls:'fitness-tabs'});
    const tabs: Tab[]=['training','programs','progress','ai','profile'];
    for(const tab of tabs)this.button(nav,this.t(tab),async()=>{this.tab=tab;this.importPreview=null;await this.draw();},this.tab===tab?'is-selected':'');
    const content=shell.createDiv({cls:'fitness-content'});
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
    const chosen=programs.find(e=>e.program.id===this.chosenProgramId) ||
      programs.find(e=>e.program.id===this.plugin.settings.activeProgramId) || programs[0];
    if(chosen) this.chosenProgramId=chosen.program.id;
    return {chosen,programs};
  }
  private choosePrograms(parent:HTMLElement,programs:{program:TrainingProgram;file:TFile}[],chosen:string|undefined):void {
    this.choose(parent,programs.map(p=>({value:p.program.id,label:p.program.title})),chosen||'',
      id=>{this.chosenProgramId=id;this.chosenWorkoutId=null;this.plugin.settings.activeProgramId=id;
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
    const workout=program.days.find(d=>d.id===this.chosenWorkoutId)||program.days[0];
    this.chosenWorkoutId=workout.id;
    const select=this.section(root,this.t('chooseDay'));
    this.choose(select,program.days.map((d,i)=>({value:d.id,label:(i+1)+'. '+d.title})),workout.id,id=>{this.chosenWorkoutId=id;this.deviation=null;void this.draw();});
    const heading=root.createDiv({cls:'fitness-page-heading'});heading.createEl('h3',{text:workout.title});
    if(workout.notes)heading.createEl('p',{text:workout.notes,cls:'fitness-muted'});
    for(const block of workout.blocks) this.renderBlock(root,block);
    const old=(await this.repo.readResults()).find(e=>e.result.programId===program.id&&e.result.workoutId===workout.id&&
      localDateKey(new Date(e.result.occurredAt))===localDateKey());
    const result=this.section(root,this.t('status'));
    if(old) {
      result.createEl('p',{text:this.t('previous')+': '+old.result.status,cls:'fitness-muted'});
      this.button(result,this.t('open'),()=>this.app.workspace.getLeaf('tab').openFile(old.file));
    }
    const actions=result.createDiv({cls:'fitness-result-buttons'});
    const yes=this.button(actions,'✓ '+this.t('done'),async()=>{
      this.deviation=null;
      await this.saveSession(program,workout,workout.kind==='recovery'?'recovery':'done',old?.file,old?.result);
    },old?.result.status==='done'||old?.result.status==='recovery'?'fitness-done':'');
    yes.addClass('fitness-result-button');
    const no=this.button(actions,'! '+this.t('deviation'),()=>{
      this.deviation=old?.result.deviationType||'partial';this.reason=old?.result.reason||'';this.comment=old?.result.comment||'';yes.removeClass('fitness-done');no.addClass('fitness-deviated');
      this.drawDeviation(result,program,workout,old?.file,old?.result);
    },old && ['partial','skipped','modified'].includes(old.result.status)?'fitness-deviated':'');
    no.addClass('fitness-result-button');
    if(this.deviation)this.drawDeviation(result,program,workout,old?.file,old?.result);
    this.button(result,this.t('reset'),async()=>{this.deviation=null;await this.saveSession(program,workout,workout.kind==='recovery'?'recovery':'done');},'fitness-secondary');
  }
  private renderBlock(root:HTMLElement, block:Block):void {
    const details=root.createEl('details',{cls:'fitness-block '+(block.required?'fitness-required':'fitness-optional')});
    if(block.required)details.open=true;
    const summary=details.createEl('summary');
    summary.createSpan({text:block.title+' — '+this.t(block.required?'required':'optional')});
    const inner=details.createDiv({cls:'fitness-block-inner'});
    inner.createEl('p',{text:this.t(block.required?'requiredHint':'optionalHint'),cls:'fitness-hint'});
    for(const ex of block.exercises) {
      const row=inner.createDiv({cls:'fitness-exercise'});
      const link=row.createEl('button',{text:'ⓘ '+ex.name,cls:'fitness-exercise-link'});
      link.addEventListener('click',()=>{void this.openExercise(ex);});
      row.createSpan({text:describePrescription(ex),cls:'fitness-muted'});
    }
    inner.createEl('p',{text:this.t('exerciseHint'),cls:'fitness-hint'});
  }
  private drawDeviation(parent:HTMLElement,program:TrainingProgram,workout:Workout,file?:TFile,old?:SessionResult):void {
    parent.querySelector('.fitness-deviation-form')?.remove();
    const form=parent.createDiv({cls:'fitness-deviation-form'});
    this.choose(form,['partial','skipped','modified'].map(v=>({value:v,label:this.t(v)})),this.deviation||'partial',
      v=>{this.deviation=v as 'partial'|'skipped'|'modified';});
    this.field(form,this.t('reason'),this.reason,v=>this.reason=v);
    this.field(form,this.t('comment'),this.comment,v=>this.comment=v,true);
    this.button(form,this.t('save'),async()=>this.saveSession(program,workout,this.deviation||'partial',file,old),'fitness-primary');
  }
  private async saveSession(program:TrainingProgram,workout:Workout,status:WorkoutStatus,file?:TFile,old?:SessionResult):Promise<void>{
    const result:SessionResult={format:'fitness-result',schemaVersion:1,id:old?.id||identifier('session'),programId:program.id,
      programVersion:program.version,workoutId:workout.id,workoutTitle:workout.title,
      occurredAt:old?.occurredAt||localTimestamp(),status,planSnapshot:cloneWorkout(workout)};
    if(status==='partial'||status==='modified'||status==='skipped'){
      result.deviationType=status;result.reason=this.reason;result.comment=this.comment;
    }
    await this.repo.saveResult(result,file);
    this.deviation=null;new Notice(this.t('resultSaved'));await this.draw();
  }
  private async openExercise(ex:Prescription):Promise<void> {
    const dir=this.plugin.settings.exercisesFolder;
    await this.repo.ensureFolder(dir);
    const filename=(ex.exerciseId||ex.id).replace(/[^a-zA-Z0-9_-]/g,'-').toLowerCase();
    const path=dir+'/'+filename+'.md';
    let file=this.app.vault.getAbstractFileByPath(path);
    if(!file) file=await this.app.vault.create(path,
      ['---','type: fitness-exercise','exercise_id: '+JSON.stringify(filename),'title: '+JSON.stringify(ex.name),'---',
      '', '# '+ex.name, '', '## Instructions', '', 'Describe the exercise technique here.', '', '## Images', '', 'Add a local Obsidian image embed here.', ''].join('\n'));
    if(file instanceof TFile) await this.app.workspace.getLeaf('tab').openFile(file);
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
      await this.repo.saveProgram(program);this.chosenProgramId=program.id;await this.draw();
    },'fitness-primary');
    this.button(actions,this.t('example'),async()=>{const file=await this.repo.createExampleProgram();const p=loadProgramMarkdown(await this.app.vault.read(file));this.chosenProgramId=p.id;await this.draw();});
    this.button(actions,this.t('ai'),async()=>{this.tab='ai';await this.draw();});
    for(const entry of list){
      const row=panel.createDiv({cls:'fitness-program-entry'});
      const heading=row.createDiv();
      heading.createEl('strong',{text:entry.program.title});
      heading.createEl('span',{text:' · '+entry.program.days.length+' '+this.t('day')+' · v'+entry.program.version,cls:'fitness-muted'});
      const buttons=row.createDiv({cls:'fitness-row'});
      this.button(buttons,this.t('active'),async()=>{this.chosenProgramId=entry.program.id;this.plugin.settings.activeProgramId=entry.program.id;await this.plugin.saveSettings();await this.draw();},entry.program.id===this.chosenProgramId?'is-selected':'');
      this.button(buttons,this.t('edit'),async()=>this.openProgramEditor(entry.program,entry.file));
      this.button(buttons,this.t('editJson'),()=>this.app.workspace.getLeaf('tab').openFile(entry.file));
    }
  }
  private async askText(title:string,value:string):Promise<string|null> {
    return new Promise(resolve=>{
      const modal=new class extends Modal {
        private accepted=false;
        onOpen():void{
          this.contentEl.createEl('h3',{text:title});
          const input=this.contentEl.createEl('input',{cls:'fitness-modal-input'});input.value=value;
          input.focus();
          const ok=this.contentEl.createEl('button',{text:'OK'});
          const commit=()=>{this.accepted=true;resolve(input.value.trim());this.close();};
          ok.addEventListener('click',commit);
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
      this.button(container,this.t('save'),async()=>{
        const check=validateProgram(draft);
        if(!check.ok) {new Notice(check.errors.join('; '));return;}
        draft.version=program.version+1;
        await this.repo.saveProgram(draft,file);
        modal.close();new Notice(this.t('programSaved'));await this.draw();
      },'fitness-primary');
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
      row.createEl('span',{text:localDateKey(new Date(entry.result.occurredAt))+' · '+entry.result.workoutTitle+' · '+entry.result.status});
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
    for(const key of ['goal','experience','equipment','schedule','preferences','health'] as const)
      this.field(panel,this.t(key),context[key],value=>{context[key]=value;void this.plugin.saveSettings();},true);
    this.button(panel,this.t('exportContext'),async()=>{
      const lang=this.locale;
      await exportAiContext(lang,context);
    },'fitness-primary');
  }
}
