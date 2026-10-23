// Already released pages only render completed results. Keep the persisted
// stage and settlement unchanged while allowing those pages to see the image.
function presentForClient(value, imageFirst) {
  if (imageFirst || !value) return value;
  if (Array.isArray(value.items)) return {...value, items:value.items.map(item=>presentForClient(item,false))};
  if (value.result?.imageFileID && (value.status === 'image_ready' || (value.status === 'failed' && value.tutorial?.status === 'failed')))
    return {...value, status:'completed', tutorialPending:value.status === 'image_ready',
      result:{...value.result, note:[value.result.note, value.status === 'image_ready' ? '教程正在准备，稍后返回此任务查看。' : value.error].filter(Boolean).join('\n')}};
  return value;
}
module.exports={presentForClient};
