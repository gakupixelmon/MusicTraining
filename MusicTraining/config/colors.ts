export type PitchClass = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11
export const PITCH_NAMES = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'] as const
export const JAPANESE_FIXED = ['ド','ド♯','レ','レ♯','ミ','ファ','ファ♯','ソ','ソ♯','ラ','ラ♯','シ'] as const
export const JAPANESE_HANIHO = ['ハ','嬰ハ','ニ','嬰ニ','ホ','ヘ','嬰ヘ','ト','嬰ト','イ','嬰イ','ロ'] as const
export const BLACK_KEY_PITCH_CLASSES = [1,3,6,8,10] as const
export const COLOR_PALETTES = {
  synesthete: ['#E53935','#CC5545','#FDD835','#C8A72F','#43A047','#FB8C00','#8D9A47','#1E88E5','#554B98','#8E24AA','#B74387','#F06292'],
  cvdSafe: ['#D55E00','#C47A16','#F0E442','#BDAF2A','#009E73','#E69F00','#548B80','#0072B2','#4D7199','#CC79A7','#826EA5','#56B4E9'],
} as const
export const DEFAULT_KEYBOARD_MAP = ['a','w','s','e','d','f','t','g','y','h','u','j'] as const
