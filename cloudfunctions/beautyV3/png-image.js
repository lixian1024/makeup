const {inflateSync}=require('zlib');
const SIGNATURE=Buffer.from([137,80,78,71,13,10,26,10]);
const table=Array.from({length:256},(_,i)=>{
  let c=i;for(let n=0;n<8;n++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;
});
function crc32(bytes) {
  let c=0xffffffff;for(const b of bytes)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;
}
function validatePNG(bytes) {
  const bad=()=>{throw new Error('模型没有返回完整可解码PNG图片');};
  if(!Buffer.isBuffer(bytes)||bytes.length<57||bytes.length>20*1024*1024||!bytes.subarray(0,8).equals(SIGNATURE))bad();
  let offset=8,width,height,depth,color,interlace,ended=false,palette=false,idatEnded=false;
  const compressed=[];
  while(offset<bytes.length) {
    if(offset+12>bytes.length)bad();
    const length=bytes.readUInt32BE(offset),end=offset+12+length;
    if(end>bytes.length)bad();
    const kind=bytes.toString('ascii',offset+4,offset+8),data=bytes.subarray(offset+8,end-4);
    if(!/^[A-Za-z]{4}$/.test(kind)||crc32(bytes.subarray(offset+4,end-4))!==bytes.readUInt32BE(end-4))bad();
    if(offset===8 && kind!=='IHDR')bad();
    if(kind==='IHDR') {
      if(offset!==8||length!==13)bad();
      width=data.readUInt32BE(0);height=data.readUInt32BE(4);depth=data[8];color=data[9];interlace=data[12];
      const validDepths={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};
      if(!width||!height||width>8192||height>8192||width*height>32*1024*1024||!validDepths[color]?.includes(depth)||data[10]!==0||data[11]!==0||interlace>1)bad();
    } else if(kind==='PLTE') {
      if(palette||compressed.length||!length||length%3||length>768)bad();palette=true;
    } else if(kind==='IDAT') {
      if(idatEnded||(color===3&&!palette))bad();compressed.push(data);
    } else if(kind==='IEND') {
      if(length||!compressed.length||end!==bytes.length)bad();ended=true;
    } else if(kind[0]===kind[0].toUpperCase())bad();
    if(compressed.length&&kind!=='IDAT')idatEnded=true;
    offset=end;
  }
  if(!ended)bad();
  const channels={0:1,2:3,3:1,4:2,6:4}[color];
  const passes=interlace?[[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]]:[[0,0,1,1]];
  const rows=passes.map(([x,y,dx,dy])=>{
    const w=Math.max(0,Math.ceil((width-x)/dx)),h=Math.max(0,Math.ceil((height-y)/dy));
    return {h:w?h:0,row:Math.ceil(w*channels*depth/8)+1};
  });
  const expected=rows.reduce((sum,p)=>sum+p.h*p.row,0);
  let pixels;try {pixels=inflateSync(Buffer.concat(compressed),{maxOutputLength:expected});}catch(_){bad();}
  if(pixels.length!==expected)bad();
  let pos=0;for(const p of rows)for(let row=0;row<p.h;row++){if(pixels[pos]>4)bad();pos+=p.row;}
  return bytes;
}
module.exports={validatePNG};
