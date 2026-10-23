(function(root,factory){
  const model=factory();
  if(typeof module==='object' && module.exports) module.exports=model;
  else root.TemplateLibraryModel=model;
})(typeof window==='undefined'?{}:window,function(){
  const recordKind=record=>record.publication?.status==='published'?'published':record.publication?.status==='draft'?'offline':record.kind;
  function selectRecords(records,filters={}) {
    const query=String(filters.q||'').trim().toLocaleLowerCase();
    return records.filter(r =>
      (!filters.type || filters.type==='all' || r.type===filters.type) &&
      (!filters.source || filters.source==='all' || r.source.group===filters.source) &&
      (!filters.kind || filters.kind==='all' || recordKind(r)===filters.kind) &&
      (!query || [r.name,r.id,r.planId,r.category,r.description,...(r.tags||[]),r.source.label].join(' ').toLocaleLowerCase().includes(query))
    );
  }
  function imageCountLabel(record) {
    return record.production ? (record.planId ? record.planId+' · ' : '')+'标准图 '+record.production.generated+'/'+record.production.expected : (record.assets||[]).length+' 张图片';
  }
  function missingContent(record) {
    const missing=[];
    if(!(record.assets||[]).length) missing.push('参考图片');
    if(!(record.parameters||[]).length) missing.push('结构化参数');
    if(record.type!=='portrait' && !(record.steps||[]).length) missing.push('操作步骤');
    if(!record.requirements) missing.push('输入要求');
    if(!record.output) missing.push('交付规格');
    return missing;
  }
  return { recordKind,selectRecords,imageCountLabel,missingContent,typeNames:{portrait:'写真',makeup:'妆容',hair:'发型'} };
});
