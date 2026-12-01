import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const manifest=JSON.parse(await readFile(resolve(root,'config/sample-manifest.json'),'utf8'))
const errors=[]
for(const sample of manifest){
  if(typeof sample.id!=='string'||typeof sample.file!=='string')errors.push('Each sample requires an id and file path')
  if(sample.recordedMidi!==sample.presentedMidi)errors.push(`${sample.id}: recorded MIDI ${sample.recordedMidi} differs from presented MIDI ${sample.presentedMidi}`)
  if(sample.loudnessNormalized!==true)errors.push(`${sample.id}: loudness normalization is required`)
  if(!sample.license)errors.push(`${sample.id}: source license is required`)
}
if(errors.length){for(const error of errors)console.error(error);process.exitCode=1}
else console.log(`Validated ${manifest.length} bundled audio samples.`)
