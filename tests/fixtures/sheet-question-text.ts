import type {Grid} from '../../apps/server/src/sheets/import'

export function textGrid(grouped = false): Grid {
  const cells: Grid['cells'] = { A1:'題號', B1:'題目內容', D1:'作答', A2:1, B2:'題文第一行\n第二行' }
  if (!grouped) return {sheetId:1,cells,merges:[]}
  return {sheetId:1,cells:{...cells,D2:'（1）',D3:'（2）'},merges:['A2:A3','B2:B3','D1:E1']}
}
