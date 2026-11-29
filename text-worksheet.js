/* Shared measured geometry for the asymmetric text worksheet preview and PDF. */
(function(root){
 'use strict';
 const T=root.PlecTexts||(typeof module!=='undefined'?require('./text-dictations.js'):null);
 const Brand=root.PlecBrand||(typeof module!=='undefined'?require('./brand.js'):null);
 const QR=root.PlecWorksheetQR||(typeof module!=='undefined'?require('./worksheet-qr.js'):null);
 const Pdf=root.PlecPdf||(typeof module!=='undefined'?require('./pdf.js'):null);
 const printDefaults=root.OrtografiPrintDefaults??(typeof module!=='undefined'?require('./ortografi-base/print-defaults.js'):null);
 const mm=25.4/72,ink='#233a33',muted='#65736a';
 async function prepare(entry,input={},library=root.PDFLib){
  if(!entry||!['ca','es'].includes(entry.language))throw Error('Aquest dictat no està disponible en aquesta llengua.');
  const labels=entry.language==='es'?{'Model de correcció':'Modelo de corrección','Focus de pràctica: ':'Focos de práctica: ','Plega el model cap enrere. En acabar, desplega i revisa.':'Pliega el modelo hacia atrás. Al terminar, despliega y revisa.','Escric i reviso':'Escribo y reviso','Nom: __________________':'Nombre: __________________','Data: __________________':'Fecha: __________________'}:{};
  const tr=value=>labels[value]||value;
  const settings=T.options(input),doc=await library.PDFDocument.create(),font=await doc.embedFont(library.StandardFonts.Helvetica),bold=await doc.embedFont(library.StandardFonts.HelveticaBold);
  const shapes=[],vertical=settings.fold==='vertical',modelFirst=settings.side==='start';
  // The smaller model folds behind the larger writing panel.
  const model=vertical?{x:modelFirst?0:125,y:0,w:85,h:297}:{x:0,y:modelFirst?0:170,w:210,h:127};
  const writing=vertical?{x:modelFirst?85:0,y:0,w:125,h:297}:{x:0,y:modelFirst?127:0,w:210,h:170};
  const crease=vertical?(modelFirst?85:125):(modelFirst?127:170);
  const margin=printDefaults.margin;
  const usable=area=>{
   // Give the extra space at the outer edge back to the text next to the fold.
   const foldGutter=5;
   const left=area.x===0?margin:area.x+foldGutter;
   const right=area.x+area.w===210?210-margin:area.x+area.w-foldGutter;
   const bottom=area.y+area.h===297?297-margin:area.y+area.h-10;
   return {left,right,bottom,width:right-left};
  };
  const modelInk=usable(model),writingInk=usable(writing);
  const text=(value,x,y,size=11,weight=false,color=ink,extra={})=>shapes.push({type:'text',value,x,y,size,weight,color,...extra});
  function lines(value,width,size,weight=false){
   const face=weight?bold:font,out=[''];
   for(const word of Pdf.printable(value).split(/\s+/u)){
    const last=out.length-1,next=out[last]?(out[last]+' '+word):word;
    if(face.widthOfTextAtSize(next,size)*mm>width&&out[last])out.push(word);else out[last]=next;
   }
   return out;
  }
  function paragraph(value,x,y,width,size=12,lineHeight=5.6){const rows=lines(value,width,size);rows.forEach((row,i)=>text(row,x,y+i*lineHeight,size));return y+rows.length*lineHeight;}
  const line=(x,y,x2,y2,color='#ccd4ce',dash=false,extra={})=>shapes.push({type:'line',x,y,x2,y2,color,width:.2,...(dash?{dash:true}:{}),...extra});
  if(vertical)line(crease,margin,crease,297-margin,muted,true);else line(margin,crease,210-margin,crease,muted,true);
  for(const area of [model,writing])shapes.push(...Brand.shapes(usable(area).left,area.y===0?margin:area.y+10,30));
  const fontSize=settings.fontSize,rowHeight=settings.lineSpacing;
  const modelRowHeight=vertical?rowHeight:Math.max(6,rowHeight*.65),paragraphGap=vertical?rowHeight:modelRowHeight;
  text(tr('Model de correcció'),modelInk.left,model.y+30,12,true);
  paragraph(entry.title,modelInk.left,model.y+38,modelInk.width,12,5);
  const focusEnd=paragraph(tr('Focus de pràctica: ')+entry.focusLabels.join(' · '),modelInk.left,model.y+46,modelInk.width,10,4.3);
  const footer=lines(tr('Plega el model cap enrere. En acabar, desplega i revisa.'),modelInk.width,8);
  const footerTop=modelInk.bottom-1-(footer.length-1)*3.4;
  const modelLimit=footerTop-5-model.y;
  const paragraphs=entry.paragraphs.map(value=>lines(value,modelInk.width,fontSize));
  const earlierRows=paragraphs.slice(0,-1).reduce((rows,part)=>rows+part.length+2,0);
  const writingOffset=(earlierRows+paragraphs.at(-1).length)*rowHeight;
  // Keep existing font and ruling settings by using the available header space first.
  const bodyTop=vertical?Math.min(80,writingInk.bottom-writing.y-writingOffset,modelLimit-writingOffset+rowHeight):80;
  const modelBodyTop=vertical?bodyTop:55;
  if(vertical&&bodyTop<Math.max(61,focusEnd-model.y+2))throw Error('Amb aquesta mida i aquest interlineat, el dictat no cap al full. Redueix la mida del model o l’interlineat.');
  let y=Math.max(modelBodyTop,focusEnd-model.y+2);
  const paragraphRows=paragraphs.map((rows,index)=>{
   const start=y;
   rows.forEach((row,i)=>text(row,modelInk.left,model.y+start+i*modelRowHeight,fontSize,false,ink,{role:'text-model-line',paragraph:index}));
   const writingRows=vertical?rows.length+1:0;
   if(vertical)for(let i=0;i<writingRows;i++)line(writingInk.left,writing.y+start+i*rowHeight,writingInk.right,writing.y+start+i*rowHeight,'#ccd4ce',false,{role:'text-writing-rule',paragraph:index});
   y+=(vertical?writingRows:rows.length)*modelRowHeight+paragraphGap;
   return {start,rows:rows.length,writingRows};
  });
  const last=paragraphRows.at(-1),lastModelBaseline=last.start+(last.rows-1)*modelRowHeight;
  const lastWritingBaseline=vertical?last.start+(last.writingRows-1)*rowHeight:0;
  if(lastModelBaseline>modelLimit||writing.y+lastWritingBaseline>writingInk.bottom)throw Error('Amb aquesta mida i aquest interlineat, el dictat no cap al full. Redueix la mida del model o l’interlineat.');
  footer.forEach((row,i)=>text(row,modelInk.left,footerTop+i*3.4,8));
  const url=T.url(entry,settings,true);
  const qrRight=writingInk.right,qrTop=writing.y===0?margin:writing.y+9;
  shapes.push(...QR.shapes(url,qrRight-25,qrTop,25));
  text(entry.code,qrRight,qrTop+29,8,true,ink,{align:'right'});
  // Keep the address below the QR, away from the name/date fields. The QR
  // retains the full URL even if a future address needs visual truncation.
  const visible=url.replace('https://',''),limit=Math.min(52,qrRight-writing.x-63),rows=[''];
  for(const char of visible){
   const last=rows.length-1;
   if(font.widthOfTextAtSize(rows[last]+char,6.8)*mm<=limit){rows[last]+=char;continue;}
   if(rows.length<2){rows.push(char);continue;}
   while(font.widthOfTextAtSize(rows[last]+'...',6.8)*mm>limit)rows[last]=rows[last].slice(0,-1);
   rows[last]+='...';break;
  }
  rows.forEach((row,i)=>text(row,qrRight,qrTop+35+i*3,6.8,false,muted,{align:'right',role:'text-dictation-url'}));
  text(tr('Escric i reviso'),writingInk.left,writing.y+30,12,true);
  text(tr('Nom: __________________'),writingInk.left,writing.y+40,10);
  text(tr('Data: __________________'),writingInk.left,writing.y+48,10);
  if(!vertical)for(let row=bodyTop;writing.y+row<=writingInk.bottom;row+=rowHeight)line(writingInk.left,writing.y+row,writingInk.right,writing.y+row,'#ccd4ce',false,{role:'text-writing-rule'});
  const bytes=await Pdf.build({title:entry.title,seedCode:entry.code},library,{worksheet:()=>shapes});
  return {bytes,shapes,settings,url,layout:{model,writing,crease,bodyTop,modelBodyTop,fontSize,rowHeight,modelRowHeight,paragraphGap,paragraphRows}};
 }
 function svg(shapes){
  const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const nodes=shapes.map(s=>{
   if(s.type==='line')return `<line x1="${s.x}" y1="${s.y}" x2="${s.x2}" y2="${s.y2}" stroke="${s.color}" stroke-width="${s.width}" ${s.dash?'stroke-dasharray="1.5 1.4"':''}/>`;
   if(s.type==='rect')return `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="${s.color}"/>`;
   if(s.type==='path')return `<path d="${s.d}" transform="translate(${s.x} ${s.y}) scale(${s.scale})" fill="${s.fill?s.color:'none'}" stroke="${s.fill?'none':s.color}" stroke-width="${s.width}" stroke-linecap="round" stroke-linejoin="round"/>`;
   return `<text x="${s.x}" y="${s.y}" font-family="Arial,Helvetica,sans-serif" font-size="${s.size*mm}" font-weight="${s.weight?700:400}" fill="${s.color}" text-anchor="${s.align==='right'?'end':'start'}">${escape(s.value)}</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 297" role="img" aria-label="Dictat normal: full A4 amb més espai per escriure"><rect width="210" height="297" fill="white"/>${nodes.join('')}</svg>`;
 }
 const api={prepare,svg};root.PlecTextWorksheet=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
