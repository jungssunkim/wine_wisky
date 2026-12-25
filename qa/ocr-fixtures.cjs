// Synthetic labels only: no personal photographs or collection data.
const cases=[
 {id:'wine-front',side:'front',lines:['ALMA DE CHILE','GRAN RESERVA','CABERNET SAUVIGNON','2024','MAULE VALLEY'],expected:{name:'Alma De Chile Gran Reserva Cabernet Sauvignon',brand:'Alma De Chile',category:'wine',style:'레드',ingredients:'Cabernet Sauvignon',vintage:2024,country:'Chile',region:'Maule Valley'}},
 {id:'wine-back',side:'back',lines:['PRODUCT OF CHILE','ALCOHOL 13.5% VOL','750 ML'],expected:{abv:13.5,volumeMl:750}},
 {id:'whisky-front',side:'front',lines:['HIGHLAND EXAMPLE','SINGLE MALT SCOTCH WHISKY','12 YEARS OLD','43% VOL','700 ML'],expected:{name:'HIGHLAND EXAMPLE',category:'whisky',style:'싱글몰트',ageYears:12,abv:43,volumeMl:700,country:'Scotland'}}
];
// Keep baseline fixtures unchanged for comparison. These deliberately
// degraded variants represent small images, uneven lighting and camera tilt;
// they are not real-bottle photographs or a population accuracy estimate.
const stressCases=[
 {...cases[0],id:'wine-front-small',degradation:'small',mustRead:['ALMA','CABERNET SAUVIGNON','2024','MAULE VALLEY']},
 {...cases[1],id:'wine-back-shadow',degradation:'shadow',mustRead:['13.5%','750 ML']},
 {...cases[2],id:'whisky-front-tilted',degradation:'tilt',mustRead:['HIGHLAND EXAMPLE','SINGLE MALT SCOTCH WHISKY','12 YEARS OLD','43%','700 ML']}
];
function renderLabel({lines,id,degradation}){
 const c=document.createElement('canvas');c.width=1400;c.height=1800;
 const x=c.getContext('2d');
 x.fillStyle='#39342e';x.fillRect(0,0,c.width,c.height);
 const shade=x.createLinearGradient(0,0,c.width,0);
 shade.addColorStop(0,'#bbab8f');shade.addColorStop(.5,'#f5e9cd');shade.addColorStop(1,'#c6b89b');
 x.fillStyle=shade;x.fillRect(140,100,1120,1600);
 x.save();x.translate(700,900);x.rotate(degradation==='tilt'?0.055:id==='whisky-front'?-0.025:0);
 x.textAlign='center';x.textBaseline='middle';x.fillStyle='#4d2920';
 x.font='bold italic 82px Georgia, serif';x.fillText(lines[0],0,-575,1020);
 x.strokeStyle='#9c8061';x.lineWidth=4;x.beginPath();x.ellipse(0,-320,135,100,0,0,Math.PI*2);x.stroke();
 x.fillStyle='#34261b';
 lines.slice(1).forEach((line,i)=>{
  x.font=(i===0?'bold 71px':'bold 65px')+' Georgia, serif';
  x.fillText(line,0,-100+i*170,1020);
 });
 x.restore();
 if(degradation==='shadow'){
  const shadow=x.createLinearGradient(140,0,1260,0);
  shadow.addColorStop(0,'rgba(36,23,12,.42)');shadow.addColorStop(.52,'rgba(36,23,12,.06)');shadow.addColorStop(1,'rgba(255,249,231,.20)');
  x.fillStyle=shadow;x.fillRect(140,100,1120,1600);
 }
 if(degradation==='small'){
  const small=document.createElement('canvas');small.width=700;small.height=900;
  const ctx=small.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(c,0,0,700,900);
  return small.toDataURL('image/jpeg',.78);
 }
 return c.toDataURL('image/jpeg',id==='wine-back'||degradation==='shadow'?.75:.92);
}
module.exports={cases,stressCases,renderLabel};
