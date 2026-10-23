function imageData(bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > 10 * 1024 * 1024)
    throw new Error('参考图片为空或超过10MB');
  const mime = bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? 'image/png' :
    bytes[0] === 255 && bytes[1] === 216 ? 'image/jpeg' :
    bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP' ? 'image/webp' : '';
  if (!mime) throw new Error('图片格式不受支持');
  return `data:${mime};base64,${bytes.toString('base64')}`;
}

module.exports={imageData};
