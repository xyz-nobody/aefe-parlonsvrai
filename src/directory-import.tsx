import { useState } from 'react';
import { Field,useMutation,type Row } from './common';

function parseCsv(csv:string) {
  const records:string[][]=[];
  let cells:string[]=[],value='',quoted=false;
  const endLine=()=>{cells.push(value);if(cells.some(Boolean)) records.push(cells);cells=[];value='';};
  const source=csv.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  const separator=source.split('\n',1)[0].includes(';')?';':',';
  for(let i=0;i<source.length;i++) {
    const ch=source[i];
    if(ch==='"') {
      if(quoted&&source[i+1]==='"'){value+='"';i++;}
      else quoted=!quoted;
    } else if(!quoted&&ch===separator) {cells.push(value);value='';}
    else if(!quoted&&ch==='\n') endLine();
    else value+=ch;
  }
  if(quoted) throw new Error('Une cellule entre guillemets reste ouverte.');
  endLine();
  const headers=records.shift()?.map(h=>h.trim())??[];
  if(!['source_key','name','country','city','status','source'].every(h=>headers.includes(h))||new Set(headers).size!==headers.length) throw new Error('Le CSV doit contenir source_key, name, country, city, status et source.');
  if(!records.length||records.length>60) throw new Error('Chargez de 1 à 60 lignes. Pour les imports massifs, utilisez le script documenté.');
  return records.map((r,i)=>{
    if(r.length!==headers.length) throw new Error('Vérifiez le nombre de colonnes de la ligne '+(i+2)+'.');
    const row:Row=Object.fromEntries(headers.map((h,j)=>[h,r[j].trim()]));
    if(row.active) {
      if(!['0','1'].includes(row.active)) throw new Error('La colonne active attend 0 ou 1.');
      row.active=row.active==='1';
    } else delete row.active;
    return row;
  });
}
const labels:Row={new:'Nouvelle implantation',changed:'Mise à jour',locked:'Correction administrative conservée',conflict:'Clé différente pour une implantation existante',same:'Identique'};
export function DirectoryImport({done}:{done:()=>void}) {
  const [rows,setRows]=useState<Row[]>([]),[preview,show]=useState<Row|null>(null),[error,setError]=useState('');
  const mutation=useMutation();
  return <details className="record"><summary>Importer un CSV d’établissements</summary>
    <div className="form">
      <p>Prévisualisez jusqu’à 60 lignes. Une clé source stable permet de retrouver chaque implantation et de conserver les liens vers les dossiers.</p>
      <Field label="Fichier CSV"><input type="file" accept=".csv,text/csv" onChange={async e=>{
        setRows([]);show(null);setError('');
        const file=e.target.files?.[0];
        if(!file)return;
        try {
          if(file.size>125000) throw new Error('Le fichier dépasse 125 ko.');
          setRows(parseCsv(await file.text()));
        } catch(err) {setError((err as Error).message);}
      }}/></Field>
      {error&&<p className="error" role="alert">{error}</p>}
      <button className="secondary" disabled={mutation.busy||!rows.length} onClick={()=>void mutation.send('/admin/import-preview',{rows},show)}>Prévisualiser l’import</button>
      {preview&&<><p>{preview.report.rows} lignes · {preview.report.countries} pays ou territoires · {preview.report.changes} modification(s) · {preview.report.conflicts} conflit(s)</p>
      <ul>{preview.preview.map((r:Row)=><li key={r.key}>{r.name} · {r.city} · {labels[r.change]}</li>)}</ul>
      <button className="primary" disabled={mutation.busy||!!preview.report.conflicts} onClick={()=>void mutation.send('/admin/import-apply',{rows,confirmation:preview.confirmation},()=>{show(null);done();})}>Appliquer l’import</button></>}
      {mutation.status}
    </div>
  </details>;
}
