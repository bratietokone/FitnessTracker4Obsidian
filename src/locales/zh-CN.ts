import type { TranslationKey } from './en';
export const ZH_CN: Record<TranslationKey, string> = {
  language: '界面语言',
  languageHelp: '可独立于 Obsidian 选择插件语言。',
  auto: '自动（跟随 Obsidian）',
  english: 'English', spanish: 'Español', russian: 'Русский', chinese: '简体中文',
  folders: '存储文件夹',
  programs: '训练计划', results: '训练结果', exercises: '动作',
  folderHelp: '相对于仓库根目录的文件夹，不允许向上遍历。',
  invalidFolder: '文件夹路径无效。',
  sameDayPolicy: '同一天重复保存训练',
  sameDayPolicyDesc: '如果今天已经有该训练的记录，该如何处理。',
  sameDayAsk: '每次询问（推荐）',
  sameDayUpdate: '更新今天的最新记录',
  sameDayCreate: '始终创建独立记录',
  statusCommand: '显示开发状态',
  statusMessage: 'Fitness Tracker 尚未发布，训练功能尚未实现。'
};
